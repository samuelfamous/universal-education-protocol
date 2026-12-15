import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createSafeguardingAndTransportationSlice,
} from "../../src/domain/index.mjs";
import { createSecurityIncidentManagement } from "../../src/security/security-incident-management.mjs";
import { createEvidenceCheckpointService, CHECKPOINT_FINDING } from "../../src/security/evidence-checkpoints.mjs";

// Item 48: evidence checkpoints for hash-chained records (threat model G-03).

const allow = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const sec = (actor_ref) => ({ tenant_id: "t1", actor_ref });
const sg = (actor_ref) => ({ tenant_id: "t1", institution_id: "i1", actor_ref, actor_type: "HUMAN" });
const auditor = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:evidence-auditor", actor_type: "HUMAN" };

async function buildSafeguarding({ dbPath, permit = () => true }) {
  const decide = async ({ action, actor_context }) =>
    permit(action, actor_context?.actor_ref) ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` } : { permitted: false, decision: "DENY", reason: "denied" };
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide });
  return createSafeguardingAndTransportationSlice({ dbPath, sharedServices, dataBoundary: platform.dataBoundary });
}

async function setup({ anchor = null, sgPermit } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-ckpt-"));
  const sgPath = path.join(dir, "sg.db");
  const secPath = path.join(dir, "sec.db");
  const safeguarding = await buildSafeguarding({ dbPath: sgPath, permit: sgPermit });
  await safeguarding.reportConcern({ context: sg("staff:teacher-1"), concern: { case_id: "case-1", learner_ref: "learner-1", category: "CONCERN_ABOUT_ADULT", summary: "Disclosure at break.", subject_refs: ["staff:named-1"] } });
  await safeguarding.assignCaseOwner({ context: sg("staff:deputy"), caseId: "case-1", ownerRef: "staff:dsl-1" });
  const incidents = createSecurityIncidentManagement({ dbPath: secPath, sharedServices: allow, severityTaxonomy: ["SEV_TEST_LOW"] });
  await incidents.reportIncident({ context: sec("staff:teacher"), incidentId: "inc-1", title: "Odd access", description: "Night-time reads." });
  await incidents.transitionIncident({ context: sec("staff:triage"), incidentId: "inc-1", toStatus: "TRIAGE", note: "Looking." });
  const service = createEvidenceCheckpointService({
    sources: [{ chain_class: "safeguarding_case", service: safeguarding }, { chain_class: "security_incident", service: incidents }],
    anchor,
    now: () => Date.parse("2027-06-01T09:00:00Z"),
  });
  return { service, safeguarding, incidents, sgPath, secPath };
}

test("a checkpoint records every chain head and nothing about content; a later append stays consistent", async () => {
  const { service, safeguarding, incidents } = await setup();
  const cp = await service.createCheckpoint({ context: auditor, checkpointId: "cp-1" });
  assert.equal(cp.anchored, false);
  assert.deepEqual(cp.chains.map((c) => `${c.chain_class}/${c.chain_id}/${c.length}`), ["safeguarding_case/case-1/2", "security_incident/inc-1/2"]);
  const text = JSON.stringify(cp);
  for (const secret of ["Disclosure", "learner-1", "staff:named-1", "Night-time", "staff:teacher"]) assert.ok(!text.includes(secret), secret);
  await incidents.classifyIncident({ context: sec("staff:triage"), incidentId: "inc-1", classification: { severity: "SEV_TEST_LOW", category: "UNAUTHORIZED_ACCESS", scope: "One institution", confidence: "LOW", affected_assets: [], affected_institutions: ["i1"], personal_data_involved: false, learner_safety_at_risk: false, compromise_ongoing: false } });
  await safeguarding.reportConcern({ context: sg("staff:teacher-2"), concern: { case_id: "case-2", learner_ref: "learner-2", category: "CONCERN_ABOUT_ADULT", summary: "x", subject_refs: ["staff:named-2"] } });
  const heads = await incidents.listEvidenceChainHeads({ context: auditor });
  assert.equal(heads[0].length, 3);
  const v = await service.verifyAgainstCheckpoint({ context: auditor, checkpoint: cp });
  assert.equal(v.status, "CONSISTENT");
  assert.deepEqual(v.not_covered.map((c) => c.chain_id), ["case-2"]);
  assert.match(v.note, /outside the data store/);
});

test("rewriting a whole chain with recomputed hashes, or truncating it, is caught against the checkpoint", async () => {
  const { service, safeguarding, incidents, sgPath, secPath } = await setup();
  const cp = await service.createCheckpoint({ context: auditor, checkpointId: "cp-1" });

  // An attacker with database access rewrites the incident's first entry and
  // recomputes the chain, so the chain itself still verifies.
  const db = new DatabaseSync(secPath);
  db.exec("DROP TRIGGER IF EXISTS trg_sec_incident_entries_no_update; DROP TRIGGER IF EXISTS trg_sec_incident_entries_no_delete;");
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'sec_incident_entries'").all()) db.exec(`DROP TRIGGER ${t.name}`);
  const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v ?? null);
  let prev = "0".repeat(64);
  for (const e of db.prepare("SELECT * FROM sec_incident_entries WHERE incident_id = 'inc-1' ORDER BY sequence").all()) {
    const detail = e.sequence === 1 ? { ...JSON.parse(e.detail_json), description: "Nothing happened." } : JSON.parse(e.detail_json);
    const body = { incident_id: e.incident_id, sequence: e.sequence, entry_type: e.entry_type, actor_ref: e.actor_ref, recorded_at: e.recorded_at, detail };
    const hash = createHash("sha256").update(prev).update(canonical(body)).digest("hex");
    db.prepare("UPDATE sec_incident_entries SET detail_json = ?, prev_hash = ?, entry_hash = ? WHERE incident_id = 'inc-1' AND sequence = ?").run(JSON.stringify(detail), prev, hash, e.sequence);
    prev = hash;
  }
  db.close();
  assert.equal((await incidents.verifyIncidentEvidence({ context: sec("staff:teacher"), incidentId: "inc-1" })).intact, true);

  // And truncates the safeguarding case to its first event.
  const sdb = new DatabaseSync(sgPath);
  for (const t of sdb.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'safeguarding_case_events'").all()) sdb.exec(`DROP TRIGGER ${t.name}`);
  sdb.prepare("DELETE FROM safeguarding_case_events WHERE case_id = 'case-1' AND sequence > 1").run();
  sdb.close();

  const v = await service.verifyAgainstCheckpoint({ context: auditor, checkpoint: cp });
  assert.equal(v.status, "INCONSISTENT");
  const kinds = v.findings.map((f) => `${f.chain_class}:${f.finding}`).sort();
  assert.deepEqual(kinds, [`safeguarding_case:${CHECKPOINT_FINDING.CHAIN_TRUNCATED}`, `security_incident:${CHECKPOINT_FINDING.CHAIN_REWRITTEN}`]);
});

test("a broken chain is never checkpointed, and an edited checkpoint is refused", async () => {
  const { service, sgPath } = await setup();
  const cp = await service.createCheckpoint({ context: auditor, checkpointId: "cp-1" });
  const forged = { ...cp, chains: cp.chains.map((c) => ({ ...c, length: c.length + 1 })) };
  assert.equal((await service.verifyAgainstCheckpoint({ context: auditor, checkpoint: forged })).status, "CHECKPOINT_TAMPERED");
  assert.equal((await service.verifyAgainstCheckpoint({ context: auditor, checkpoint: { nonsense: true } })).status, "CHECKPOINT_TAMPERED");
  await assert.rejects(service.publishCheckpoint({ checkpoint: forged }), /CHECKPOINT_TAMPERED/);

  const sdb = new DatabaseSync(sgPath);
  for (const t of sdb.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'safeguarding_case_events'").all()) sdb.exec(`DROP TRIGGER ${t.name}`);
  sdb.prepare("UPDATE safeguarding_case_events SET detail_json = '{}' WHERE case_id = 'case-1' AND sequence = 1").run();
  sdb.close();
  await assert.rejects(service.createCheckpoint({ context: auditor, checkpointId: "cp-2" }), /EVIDENCE_CHAIN_BROKEN: safeguarding_case\/case-1@1/);
  const v = await service.verifyAgainstCheckpoint({ context: auditor, checkpoint: cp });
  assert.ok(v.findings.some((f) => f.finding === CHECKPOINT_FINDING.CHAIN_BROKEN && f.at_sequence === 1));
});

test("publishing needs a configured anchoring authority; an unknown outcome is INDETERMINATE, never anchored", async () => {
  const { service } = await setup();
  const cp = await service.createCheckpoint({ context: auditor, checkpointId: "cp-1" });
  await assert.rejects(service.publishCheckpoint({ checkpoint: cp }), /ANCHOR_AUTHORITY_NOT_CONFIGURED/);

  let calls = 0;
  const flaky = await setup({ anchor: { authority_ref: "anchor:test-witness", async publish() { calls += 1; throw new Error("timeout"); } } });
  const cp2 = await flaky.service.createCheckpoint({ context: auditor, checkpointId: "cp-2" });
  const r = await flaky.service.publishCheckpoint({ checkpoint: cp2 });
  assert.deepEqual([r.status, r.anchored, calls], ["INDETERMINATE", false, 1]);

  const wrong = await setup({ anchor: { authority_ref: "anchor:test-witness", async publish() { return { receipt_ref: "r-1", digest: "0".repeat(64) }; } } });
  const cp3 = await wrong.service.createCheckpoint({ context: auditor, checkpointId: "cp-3" });
  assert.equal((await wrong.service.publishCheckpoint({ checkpoint: cp3 })).status, "INDETERMINATE");

  const held = [];
  const ok = await setup({ anchor: { authority_ref: "anchor:test-witness", async publish({ digest, body }) { held.push(body); return { receipt_ref: "r-2", digest }; } } });
  const cp4 = await ok.service.createCheckpoint({ context: auditor, checkpointId: "cp-4" });
  const done = await ok.service.publishCheckpoint({ checkpoint: cp4 });
  assert.deepEqual([done.status, done.anchored, done.receipt_ref], ["ANCHORED", true, "r-2"]);
  assert.equal(held[0].checkpoint_id, "cp-4");
});

test("listing chain heads is an authorized operation in each source", async () => {
  const denied = await setup({ sgPermit: (action) => action !== "safeguarding.checkpoint_evidence" });
  await assert.rejects(denied.service.createCheckpoint({ context: auditor, checkpointId: "cp-1" }), /DENIED|denied/);
  const incidents = createSecurityIncidentManagement({ sharedServices: { authorization: { async authorizeOperation({ action }) { return { permitted: action !== "security.checkpoint_evidence" }; } } } });
  await assert.rejects(incidents.listEvidenceChainHeads({ context: sec("staff:x") }), /UEP_AUTHORIZATION_DENIED/);
  assert.throws(() => createEvidenceCheckpointService({ sources: [] }), /INVALID_INPUT/);
  assert.throws(() => createEvidenceCheckpointService({ sources: [{ chain_class: "x", service: {} }] }), /cannot list/);
});
