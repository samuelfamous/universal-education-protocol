import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  createAiDataGovernance,
  createDataMigrationService,
  createDataPortabilityService,
  verifyPortableExport,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createSafeguardingAndTransportationSlice,
} from "../../src/domain/index.mjs";

// Stage 10.5 (item 37): adversarial checks across the Stage 8–10 services.
// Each test plays an attacker: another tenant or institution, a forged or
// unauthenticated identity, a broken authorization provider, a replay, a
// background job acting as a person, or malformed evidence.

const permitAll = { authorization: { async authorizeOperation() { return { permitted: true, evidence_ref: "ev" }; } } };
const broken = { authorization: { async authorizeOperation() { throw new Error("provider timeout"); } } };
const ctx = (tenant_id, institution_id, actor_ref, extra = {}) => ({ tenant_id, institution_id, actor_ref, ...extra });
const A = (who) => ctx("t1", "i1", who);
const otherTenant = (who) => ctx("t2", "i1", who);
const otherInstitution = (who) => ctx("t1", "i2", who);
const digest = (s) => `sha256:${createHash("sha256").update(s).digest("hex")}`;
const CODED = /^[A-Z][A-Z0-9_]+:/;

async function rejectsCoded(promise, re) {
  await assert.rejects(promise, (err) => {
    assert.match(err.message, CODED, `uncoded error: ${err.message}`);
    assert.doesNotMatch(err.message, /constraint failed/i);
    if (re) assert.match(err.message, re);
    return true;
  });
}

// ---- AI data governance -------------------------------------------------------
const aiPurpose = { purpose_id: "p1", description: "d", use_case: "u", lawful_basis: "l", risk_tier: "t", data_category: "C", allowed_fields: ["f"], ai_systems: ["ai:tutor"] };
async function aiWorld(sharedServices = permitAll) {
  const gov = createAiDataGovernance({ sharedServices });
  await gov.proposeAiPurpose({ context: A("staff:a"), purpose: aiPurpose });
  await gov.decideAiPurpose({ context: A("staff:b"), purposeId: "p1", approve: true, note: "ok" });
  await gov.registerAiSystem({ context: A("staff:a"), system: { system_ref: "ai:tutor", provider_ref: "prov", description: "d" } });
  await gov.proposeAiSystemVersion({ context: A("staff:a"), systemRef: "ai:tutor", version: { model_id: "m", model_version: "1", configuration_profile_ref: "c", risk_tier: "t", change_summary: "s" } });
  await gov.recordAiSystemEvaluation({ context: A("staff:b"), systemRef: "ai:tutor", versionNo: 1, evaluationRef: "e", outcome: "PASSED", note: "n" });
  const ai = { ...A("ai:tutor"), actor_type: "AI" };
  await gov.prepareAiInput({ context: ai, accessId: "acc1", purposeId: "p1", dataCategory: "C", records: [{ record_ref: "r1", fields: { f: 1, secret: 2 } }] });
  await gov.recordAiOutput({ context: ai, outputId: "o1", accessIds: ["acc1"], outputKind: "SUMMARY", outputDigest: digest("x"), uncertaintyStatement: "u" });
  return gov;
}

test("AI governance: other tenants and institutions see nothing and cannot use another's purpose or output", async () => {
  const gov = await aiWorld();
  for (const mk of [otherTenant, otherInstitution]) {
    assert.equal(await gov.getAiOutput({ context: mk("staff:x"), outputId: "o1" }), null);
    await rejectsCoded(gov.prepareAiInput({ context: { ...mk("ai:tutor"), actor_type: "AI" }, accessId: "z", purposeId: "p1", dataCategory: "C", records: [{ record_ref: "r", fields: {} }] }), /AI_PURPOSE_NOT_FOUND/);
    await rejectsCoded(gov.recordAiOutput({ context: { ...mk("ai:tutor"), actor_type: "AI" }, outputId: "o9", accessIds: ["acc1"], outputKind: "SUMMARY", outputDigest: digest("x"), uncertaintyStatement: "u" }), /AI_ACCESS_NOT_FOUND/);
    await rejectsCoded(gov.decideOnAiOutput({ context: mk("staff:x"), outputId: "o1", disposition: "REJECTED", reason: "r" }), /AI_OUTPUT_NOT_FOUND/);
  }
});

test("AI governance: replays, forged identities and a broken provider are refused with coded errors", async () => {
  const gov = await aiWorld();
  const ai = { ...A("ai:tutor"), actor_type: "AI" };
  await rejectsCoded(gov.prepareAiInput({ context: ai, accessId: "acc1", purposeId: "p1", dataCategory: "C", records: [{ record_ref: "r1", fields: {} }] }), /AI_ACCESS_ID_EXISTS/);
  await rejectsCoded(gov.recordAiOutput({ context: ai, outputId: "o1", accessIds: ["acc1"], outputKind: "SUMMARY", outputDigest: digest("x"), uncertaintyStatement: "u" }), /AI_OUTPUT_ID_EXISTS/);
  // An AI posing as a person by dropping its actor type is still caught by its reference.
  await rejectsCoded(gov.decideOnAiOutput({ context: A("ai:tutor"), outputId: "o1", disposition: "ADOPTED", reason: "r", decisionRef: "d" }), /HUMAN_AUTHORITY_REQUIRED/);
  await rejectsCoded(gov.getAiOutput({ context: { ...A("staff:x"), authenticated: false }, outputId: "o1" }), /UNAUTHENTICATED/);
  await rejectsCoded(gov.getAiOutput({ context: A(""), outputId: "o1" }), /INVALID_FIELD/);
  const down = createAiDataGovernance({ sharedServices: broken });
  await rejectsCoded(down.proposeAiPurpose({ context: A("staff:a"), purpose: aiPurpose }), /UEP_AUTHORIZATION_DENIED.*provider timeout/);
});

// ---- Data migration -------------------------------------------------------------
const migPlan = {
  plan_id: "m1", source_system_ref: "legacy", source_assessment_ref: "doc:a", recovery_plan_ref: "doc:r", owning_institution_id: "i1",
  classes: [{ source_class: "s", target_domain_id: "d", target_record_class: "c", classification: "X", field_map: { n: "name" } }],
};
const migRecords = [{ source_ref: "r1", source_class: "s", owner_ref: "i1", fields: { n: "A" } }];
async function migWorld(sharedServices = permitAll) {
  const store = new Map();
  const svc = createDataMigrationService({
    sharedServices,
    targetWriters: { d: async ({ idempotency_key, record }) => { store.set(idempotency_key, record); return { target_ref: idempotency_key }; } },
  });
  await svc.proposeMigrationPlan({ context: A("staff:a"), plan: migPlan });
  await svc.decideMigrationPlan({ context: A("staff:b"), planId: "m1", approve: true, note: "ok" });
  await svc.runMigration({ context: A("staff:a"), planId: "m1", runId: "dry", mode: "DRY_RUN", records: migRecords });
  return { svc, store };
}

test("migration: other tenants and institutions cannot see, run, exclude or verify another's migration", async () => {
  const { svc } = await migWorld();
  for (const mk of [otherTenant, otherInstitution]) {
    await rejectsCoded(svc.getMigrationReport({ context: mk("staff:x"), runId: "dry" }), /MIGRATION_RUN_NOT_FOUND/);
    await rejectsCoded(svc.runMigration({ context: mk("staff:x"), planId: "m1", runId: "a", mode: "APPLY", records: migRecords }), /MIGRATION_PLAN_NOT_FOUND/);
    await rejectsCoded(svc.excludeSourceRecord({ context: mk("staff:x"), runId: "dry", sourceRef: "r1", reason: "r" }), /MIGRATION_RUN_NOT_FOUND/);
    await rejectsCoded(svc.verifyMigrationRun({ context: mk("staff:x"), runId: "dry" }), /MIGRATION_RUN_NOT_FOUND/);
  }
  // A plan cannot claim another institution's records.
  await rejectsCoded(svc.proposeMigrationPlan({ context: A("staff:a"), plan: { ...migPlan, plan_id: "m2", owning_institution_id: "i2" } }), /OWNERSHIP_REASSIGNMENT_FORBIDDEN/);
});

test("migration: replays and background jobs are refused, and a duplicate exclusion is a coded refusal", async () => {
  const { svc, store } = await migWorld();
  await svc.runMigration({ context: A("staff:a"), planId: "m1", runId: "apply", mode: "APPLY", records: migRecords });
  await rejectsCoded(svc.runMigration({ context: A("staff:a"), planId: "m1", runId: "apply2", mode: "APPLY", records: migRecords }), /MIGRATION_ALREADY_APPLIED/);
  await rejectsCoded(svc.runMigration({ context: A("staff:a"), planId: "m1", runId: "apply", mode: "DRY_RUN", records: migRecords }), /MIGRATION_RUN_EXISTS/);
  assert.equal(store.size, 1);
  await rejectsCoded(svc.runMigration({ context: { ...A("system:nightly"), actor_type: "SYSTEM" }, planId: "m1", runId: "job", mode: "DRY_RUN", records: migRecords }), /HUMAN_AUTHORITY_REQUIRED/);
  const bad = [...migRecords, { source_ref: "r2", source_class: "nope", owner_ref: "i1", fields: {} }];
  await svc.runMigration({ context: A("staff:a"), planId: "m1", runId: "dry2", mode: "DRY_RUN", records: bad });
  await svc.excludeSourceRecord({ context: A("staff:a"), runId: "dry2", sourceRef: "r2", reason: "Out of scope." });
  await rejectsCoded(svc.excludeSourceRecord({ context: A("staff:b"), runId: "dry2", sourceRef: "r2", reason: "Again." }), /MIGRATION_RECORD_ALREADY_EXCLUDED/);
  const down = createDataMigrationService({ sharedServices: broken });
  await rejectsCoded(down.proposeMigrationPlan({ context: A("staff:a"), plan: migPlan }), /UEP_AUTHORIZATION_DENIED/);
});

// ---- Data portability -------------------------------------------------------------
async function exportWorld() {
  const imports = [];
  const svc = createDataPortabilityService({
    sharedServices: permitAll,
    exportSources: { d: async () => ({ complete: true, contract_version: "d/1", records: [{ record_ref: "r1", record_class: "c", data_category: "C", record_owner_institution_id: "i1", subject_ref: "p1", version: 1, data: {}, provenance: { by: "x" } }] }) },
    importTargets: { d: async ({ record }) => { imports.push(record); return { target_ref: `t:${record.record_ref}` }; } },
  });
  await svc.requestExport({ context: A("staff:a"), exportId: "x1", scopeKind: "SUBJECT", subjectRef: "p1", domains: ["d"], dataCategories: ["C"], purpose: "transfer", recipientRef: "school:2" });
  return { svc, imports };
}

test("portability: exports cannot be approved, produced or read from another tenant or institution, or by the requester", async () => {
  const { svc } = await exportWorld();
  for (const mk of [otherTenant, otherInstitution]) {
    await rejectsCoded(svc.decideExport({ context: mk("staff:b"), exportId: "x1", approve: true, note: "ok" }), /EXPORT_NOT_FOUND/);
    await rejectsCoded(svc.produceExport({ context: mk("staff:b"), exportId: "x1" }), /EXPORT_NOT_FOUND/);
    assert.deepEqual(await svc.listDisclosures({ context: mk("staff:b") }), []);
  }
  await rejectsCoded(svc.decideExport({ context: A("staff:a"), exportId: "x1", approve: true, note: "mine" }), /EXPORT_INDEPENDENT_APPROVAL_REQUIRED/);
  await rejectsCoded(svc.decideExport({ context: { ...A("bot:approver"), actor_type: "BOT" }, exportId: "x1", approve: true, note: "auto" }), /HUMAN_AUTHORITY_REQUIRED/);
  await rejectsCoded(svc.produceExport({ context: A("staff:a"), exportId: "x1" }), /EXPORT_NOT_APPROVED/);
});

test("portability: malformed bundles are quarantined without a crash or a write, and replays are refused", async () => {
  const { svc, imports } = await exportWorld();
  await svc.decideExport({ context: A("staff:b"), exportId: "x1", approve: true, note: "ok" });
  const bundle = await svc.produceExport({ context: A("staff:a"), exportId: "x1" });
  const receiver = otherInstitution("staff:r");
  const malformed = [null, 7, "bundle", {}, { records: [null] }, { records: [{ relationships: 5 }] }, { records: [{ attachments: [null] }] }, { ...bundle, records: [...bundle.records, null] }];
  for (const b of malformed) {
    const v = verifyPortableExport(b);
    assert.equal(v.valid, false);
    const res = await svc.importBundle({ context: receiver, importId: `bad-${malformed.indexOf(b)}`, bundle: b });
    assert.equal(res.status, "QUARANTINED");
  }
  assert.equal(imports.length, 0);
  await svc.importBundle({ context: receiver, importId: "in-1", bundle });
  await rejectsCoded(svc.importBundle({ context: receiver, importId: "in-2", bundle }), /IMPORT_ALREADY_DONE/);
  await rejectsCoded(svc.importBundle({ context: receiver, importId: "in-1", bundle: { ...bundle } }), /IMPORT_ID_EXISTS/);
  assert.equal(imports.length, 1);
});

// ---- Safeguarding break-glass -----------------------------------------------------
async function safeguardingWorld() {
  const decide = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide });
  const slice = createSafeguardingAndTransportationSlice({ sharedServices, dataBoundary: platform.dataBoundary, breakGlassPolicy: { max_duration_ms: 600000, policy_ref: "policy:test" } });
  const h = (c) => ({ ...c, actor_type: "HUMAN" });
  await slice.reportConcern({ context: h(A("staff:teacher")), concern: { case_id: "case-1", learner_ref: "l1", category: "C", summary: "s", subject_refs: ["staff:named"] } });
  await slice.assignCaseOwner({ context: h(A("staff:deputy")), caseId: "case-1", ownerRef: "staff:dsl" });
  return { slice, h };
}

test("break-glass: no cross-tenant or cross-institution reach, no grant replay, no access for named people", async () => {
  const { slice, h } = await safeguardingWorld();
  const bg = (context, grantId = "g1") => slice.invokeBreakGlass({ context, grantId, caseId: "case-1", reason: "emergency", emergencyRef: "inc:1", durationMs: 60000 });
  for (const mk of [otherTenant, otherInstitution]) {
    await rejectsCoded(bg(h(mk("staff:nurse"))), /SAFEGUARDING_CASE_NOT_FOUND/);
  }
  await rejectsCoded(bg(h(A("staff:named"))), /SAFEGUARDING_CONFLICT_OF_INTEREST/);
  await bg(h(A("staff:nurse")));
  await rejectsCoded(bg(h(A("staff:nurse2"))), /BREAK_GLASS_GRANT_EXISTS/);
  // The grant is for one person and one case.
  await rejectsCoded(slice.getSafeguardingCase({ context: h(A("staff:nurse2")), caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  await rejectsCoded(slice.getSafeguardingCase({ context: h(otherInstitution("staff:nurse")), caseId: "case-1" }), /SAFEGUARDING_CASE_NOT_FOUND/);
});
