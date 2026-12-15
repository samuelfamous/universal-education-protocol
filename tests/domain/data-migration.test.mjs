import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createDataMigrationService } from "../../src/domain/index.mjs";

// Stage 9.3 (item 34): data migration with no silent loss, no ownership
// reassignment and no assumption that transport means reconciliation.

function build({ permit = () => true, dbPath = ":memory:", matcher, writerFails = new Set(), noVerifier = false, noRollback = false } = {}) {
  const store = new Map();
  const target = {
    async learner_records({ record, provenance, idempotency_key }) {
      if (writerFails.has(provenance.source_ref)) throw new Error("target unavailable");
      const ref = `rec:${idempotency_key}`;
      store.set(ref, { record, provenance });
      return { target_ref: ref };
    },
  };
  const verifiers = noVerifier ? {} : {
    async learner_records({ target_ref }) {
      const hit = store.get(target_ref);
      return hit ? { present: true, record_digest: digest(hit.record) } : { present: false };
    },
  };
  const rollbacks = noRollback ? {} : {
    async learner_records({ target_ref }) {
      store.delete(target_ref);
      return { rolled_back: true, evidence_ref: `removed:${target_ref}` };
    },
  };
  const people = { "N-1": ["person:ada"], "N-2": ["person:ben"], "N-3": ["person:cy", "person:cy2"] };
  const identityMatcher = matcher === undefined ? async ({ keys }) => {
    const hits = people[keys.national_ref] ?? [];
    if (hits.length === 1) return { status: "MATCHED", subject_ref: hits[0] };
    return hits.length > 1 ? { status: "AMBIGUOUS" } : { status: "NO_MATCH" };
  } : matcher;
  const sharedServices = { authorization: { async authorizeOperation(req) { return permit(req) ? { permitted: true } : { permitted: false, reason: "denied" }; } } };
  const svc = createDataMigrationService({ dbPath, sharedServices, identityMatcher, targetWriters: target, targetVerifiers: verifiers, rollbackHandlers: rollbacks, now: () => Date.parse("2027-03-01T08:00:00Z") });
  return { svc, store };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}
const digest = (v) => `sha256:${createHash("sha256").update(canonical(v)).digest("hex")}`;

const registrar = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:registrar" };
const dpo = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:data-protection-officer" };
const robot = { ...registrar, actor_ref: "service:migrator", actor_type: "SERVICE" };
// Test values only, standing in for what the institution's plan would say.
const plan = {
  plan_id: "sis-2027",
  source_system_ref: "legacy-sis",
  source_assessment_ref: "doc:source-assessment-2027",
  recovery_plan_ref: "doc:backup-before-migration",
  owning_institution_id: "i1",
  classes: [{
    source_class: "student",
    target_domain_id: "learner_records",
    target_record_class: "learner_profile",
    classification: "INSTITUTION_CONFIDENTIAL",
    field_map: { national_ref: "national_ref", full_name: "display_name", grade: "year_group" },
    excluded_fields: { legacy_locker_no: "Not carried into OmniEd per the source assessment." },
    required_target_fields: ["display_name"],
    identity_keys: ["national_ref"],
  }],
};
const good = [
  { source_ref: "s-1", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-1", full_name: "Ada", grade: "7", legacy_locker_no: "12" } },
  { source_ref: "s-2", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-2", full_name: "Ben" } },
];

async function approved(svc, p = plan) {
  await svc.proposeMigrationPlan({ context: registrar, plan: p });
  await svc.decideMigrationPlan({ context: dpo, planId: p.plan_id, approve: true, note: "Matches the source assessment." });
}

test("a plan is complete, owned by the running institution and approved by a second person", async () => {
  const { svc } = build();
  await assert.rejects(svc.proposeMigrationPlan({ context: registrar, plan: { ...plan, recovery_plan_ref: "" } }), /INVALID_FIELD/);
  await assert.rejects(svc.proposeMigrationPlan({ context: registrar, plan: { ...plan, owning_institution_id: "i2" } }), /MIGRATION_OWNERSHIP_REASSIGNMENT_FORBIDDEN/);
  await assert.rejects(svc.proposeMigrationPlan({ context: registrar, plan: { ...plan, classes: [{ ...plan.classes[0], excluded_fields: { grade: "dup" } }] } }), /both mapped and excluded/);
  await assert.rejects(svc.proposeMigrationPlan({ context: registrar, plan: { ...plan, classes: [{ ...plan.classes[0], excluded_fields: { x: "" } }] } }), /INVALID_FIELD/);
  await assert.rejects(svc.proposeMigrationPlan({ context: registrar, plan: { ...plan, classes: [{ ...plan.classes[0], required_target_fields: ["nope"] }] } }), /not produced by the field map/);
  await assert.rejects(svc.proposeMigrationPlan({ context: robot, plan }), /HUMAN_AUTHORITY_REQUIRED/);
  await svc.proposeMigrationPlan({ context: registrar, plan });
  await assert.rejects(svc.runMigration({ context: registrar, planId: "sis-2027", runId: "r0", mode: "DRY_RUN", records: good }), /MIGRATION_PLAN_NOT_APPROVED/);
  await assert.rejects(svc.decideMigrationPlan({ context: registrar, planId: "sis-2027", approve: true, note: "mine" }), /INDEPENDENT_APPROVAL_REQUIRED/);
  assert.equal((await svc.decideMigrationPlan({ context: dpo, planId: "sis-2027", approve: true, note: "ok" })).status, "APPROVED");
});

test("a dry run writes nothing and gives every source record exactly one outcome", async () => {
  const { svc, store } = build();
  await approved(svc);
  const records = [
    ...good,
    { source_ref: "s-3", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-3", full_name: "Cy" } },
    { source_ref: "s-4", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-9", full_name: "Di" } },
    { source_ref: "s-5", source_class: "student", owner_ref: "i9", fields: { national_ref: "N-1", full_name: "Ada" } },
    { source_ref: "s-6", source_class: "student", fields: { national_ref: "N-1", full_name: "Ada" } },
    { source_ref: "s-7", source_class: "staff", owner_ref: "i1", fields: {} },
    { source_ref: "s-8", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-1", full_name: "Ada", shoe_size: "5" } },
    { source_ref: "s-9", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-2" } },
  ];
  const r = await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records });
  assert.equal(r.status, "DRY_RUN_COMPLETE");
  assert.equal(store.size, 0);
  assert.equal(r.all_records_accounted_for, true);
  assert.equal(r.counts.WOULD_WRITE + r.counts.EXCEPTION, records.length);
  const codes = Object.fromEntries(r.exceptions.map((e) => [e.source_ref, e.exception_code]));
  assert.deepEqual(codes, {
    "s-3": "IDENTITY_AMBIGUOUS",
    "s-4": "IDENTITY_UNMATCHED",
    "s-5": "OWNERSHIP_MISMATCH",
    "s-6": "OWNERSHIP_UNKNOWN",
    "s-7": "UNMAPPED_SOURCE_CLASS",
    "s-8": "UNMAPPED_SOURCE_FIELDS",
    "s-9": "DATA_QUALITY_REQUIRED_FIELD_MISSING",
  });
  await assert.rejects(svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-x", mode: "DRY_RUN", records: [good[0], good[0]] }), /MIGRATION_SOURCE_REF_DUPLICATE/);
});

test("applying needs a dry run of the same data with every exception fixed or excluded by a person", async () => {
  const { svc, store } = build();
  await approved(svc);
  const bad = { source_ref: "s-4", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-9", full_name: "Di" } };
  await assert.rejects(svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a0", mode: "APPLY", records: good }), /MIGRATION_DRY_RUN_REQUIRED/);
  await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: [...good, bad] });
  // Different source data needs its own dry run.
  await assert.rejects(svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a0", mode: "APPLY", records: good }), /MIGRATION_DRY_RUN_REQUIRED/);
  await assert.rejects(svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: [...good, bad] }), /MIGRATION_EXCEPTIONS_UNRESOLVED/);
  await assert.rejects(svc.excludeSourceRecord({ context: robot, runId: "dry-1", sourceRef: "s-4", reason: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
  await assert.rejects(svc.excludeSourceRecord({ context: registrar, runId: "dry-1", sourceRef: "s-1", reason: "x" }), /MIGRATION_EXCEPTION_NOT_FOUND/);
  await assert.rejects(svc.excludeSourceRecord({ context: registrar, runId: "dry-1", sourceRef: "s-4", reason: " " }), /INVALID_FIELD/);
  await svc.excludeSourceRecord({ context: registrar, runId: "dry-1", sourceRef: "s-4", reason: "Left the school before the cut-over; kept in the legacy archive." });
  await assert.rejects(svc.runMigration({ context: robot, planId: "sis-2027", runId: "a1", mode: "APPLY", records: [...good, bad] }), /HUMAN_AUTHORITY_REQUIRED/);
  const r = await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: [...good, bad] });
  assert.equal(r.status, "APPLIED");
  assert.deepEqual(r.counts, { WOULD_WRITE: 0, WRITTEN: 2, EXCLUDED: 1, EXCEPTION: 0 });
  assert.equal(store.size, 2);
  const written = store.get("rec:sis-2027:s-1");
  assert.equal(written.record.owner_institution_id, "i1");
  assert.equal(written.record.subject_ref, "person:ada");
  assert.equal(written.record.classification, "INSTITUTION_CONFIDENTIAL");
  assert.deepEqual(written.record.fields, { national_ref: "N-1", display_name: "Ada", year_group: "7" });
  assert.equal(written.provenance.source_system_ref, "legacy-sis");
  assert.match(written.provenance.source_record_digest, /^sha256:[0-9a-f]{64}$/);
  await assert.rejects(svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a2", mode: "APPLY", records: [...good, bad] }), /MIGRATION_ALREADY_APPLIED/);
});

test("transport is not reconciliation: only verification against the target marks a run VERIFIED", async () => {
  const { svc, store } = build({ writerFails: new Set(["s-2"]) });
  await approved(svc);
  await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: good });
  const r = await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: good });
  assert.equal(r.status, "APPLIED_WITH_EXCEPTIONS");
  assert.equal(r.exceptions[0].exception_code, "TARGET_WRITE_FAILED");
  // Tamper with what landed in the target.
  store.get("rec:sis-2027:s-1").record = { ...store.get("rec:sis-2027:s-1").record, fields: { display_name: "Changed" } };
  const v = await svc.verifyMigrationRun({ context: dpo, runId: "a1" });
  assert.equal(v.status, "RECONCILIATION_FAILED");
  assert.deepEqual(v.problems.map((p) => p.problem).sort(), ["CONTENT_MISMATCH", "UNRESOLVED_EXCEPTION"]);

  const ok = build();
  await approved(ok.svc);
  await ok.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: good });
  await ok.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: good });
  assert.equal((await ok.svc.getMigrationReport({ context: dpo, runId: "a1" })).status, "APPLIED");
  ok.store.delete("rec:sis-2027:s-2");
  assert.deepEqual((await ok.svc.verifyMigrationRun({ context: dpo, runId: "a1" })).problems.map((p) => p.problem), ["MISSING_IN_TARGET"]);

  const clean = build();
  await approved(clean.svc);
  await clean.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: good });
  await clean.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: good });
  const done = await clean.svc.verifyMigrationRun({ context: dpo, runId: "a1" });
  assert.equal(done.status, "VERIFIED");
  assert.equal(done.checked, 2);
  await assert.rejects(clean.svc.verifyMigrationRun({ context: dpo, runId: "dry-1" }), /MIGRATION_RUN_NOT_VERIFIABLE/);
});

test("missing matchers, verifiers and rollback handlers fail closed before anything happens", async () => {
  const noMatcher = build({ matcher: null });
  await approved(noMatcher.svc);
  await assert.rejects(noMatcher.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: good }), /MIGRATION_IDENTITY_MATCHER_UNAVAILABLE/);
  await assert.rejects(noMatcher.svc.getMigrationReport({ context: registrar, runId: "dry-1" }), /MIGRATION_RUN_NOT_FOUND/);

  const noVerify = build({ noVerifier: true, noRollback: true });
  await approved(noVerify.svc);
  await noVerify.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: good });
  await noVerify.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: good });
  await assert.rejects(noVerify.svc.verifyMigrationRun({ context: dpo, runId: "a1" }), /MIGRATION_VERIFIER_UNAVAILABLE/);
  await assert.rejects(noVerify.svc.rollbackMigrationRun({ context: dpo, runId: "a1", reason: "x" }), /MIGRATION_ROLLBACK_HANDLER_MISSING/);
  assert.equal(noVerify.store.size, 2);
  assert.equal((await noVerify.svc.getMigrationReport({ context: dpo, runId: "a1" })).status, "APPLIED");
});

test("rollback goes through the target's handler with evidence, by a person, and allows a fresh apply", async () => {
  const { svc, store } = build();
  await approved(svc);
  await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: good });
  await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: good });
  await assert.rejects(svc.rollbackMigrationRun({ context: robot, runId: "a1", reason: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
  await assert.rejects(svc.rollbackMigrationRun({ context: dpo, runId: "a1", reason: "" }), /INVALID_FIELD/);
  await assert.rejects(svc.rollbackMigrationRun({ context: dpo, runId: "dry-1", reason: "x" }), /NOT_ROLLBACKABLE/);
  const rb = await svc.rollbackMigrationRun({ context: dpo, runId: "a1", reason: "Wrong term mapping found in review." });
  assert.equal(rb.status, "ROLLED_BACK");
  assert.equal(rb.evidence.length, 2);
  assert.equal(store.size, 0);
  const again = await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a2", mode: "APPLY", records: good });
  assert.equal(again.status, "APPLIED");
  const events = (await svc.listMigrationEvents({ context: dpo, runId: "a1" })).map((e) => e.event_type);
  assert.deepEqual(events, ["RUN_STARTED", "RUN_FINISHED", "ROLLED_BACK"]);
});

test("outcomes, exclusions and events are append-only, and authorization fails closed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dm-"));
  const dbPath = path.join(dir, "dm.db");
  const { svc } = build({ dbPath });
  await approved(svc);
  const bad = { source_ref: "s-4", source_class: "student", owner_ref: "i1", fields: { national_ref: "N-9", full_name: "Di" } };
  await svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: [...good, bad] });
  await svc.excludeSourceRecord({ context: registrar, runId: "dry-1", sourceRef: "s-4", reason: "Left before cut-over." });
  svc.close();
  const db = new DatabaseSync(dbPath);
  for (const sql of ["UPDATE dm_outcomes SET outcome = 'WRITTEN'", "DELETE FROM dm_outcomes", "UPDATE dm_exclusions SET reason = ''", "DELETE FROM dm_exclusions", "UPDATE dm_events SET actor_ref = 'x'", "DELETE FROM dm_events"]) {
    assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  }
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });

  const none = createDataMigrationService({});
  await assert.rejects(none.proposeMigrationPlan({ context: registrar, plan }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
  const denied = build({ permit: (r) => r.action !== "migration.apply" });
  await approved(denied.svc);
  await denied.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "dry-1", mode: "DRY_RUN", records: good });
  await assert.rejects(denied.svc.runMigration({ context: registrar, planId: "sis-2027", runId: "a1", mode: "APPLY", records: good }), /UEP_AUTHORIZATION_DENIED/);
  assert.equal(denied.store.size, 0);
});
