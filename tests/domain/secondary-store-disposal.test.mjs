import test from "node:test";
import assert from "node:assert/strict";
import { createDataGovernanceService } from "../../src/domain/index.mjs";

// Item 57: disposal reaches secondary copies such as search indexes and
// caches (Stage 5.5 deletion propagation; UEP-PRIVACY-001 section 13, proposed).

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse("2027-01-01T00:00:00Z");
const permit = { authorization: { async authorizeOperation() { return { permitted: true, evidence_ref: "ev" }; } } };
const registrar = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:registrar" };
const dpo = { ...registrar, actor_ref: "staff:dpo" };
// Test values only, standing in for an institution's retention decision.
const rule = { record_class: "exam_scripts", owning_domain_id: "learner_records", namespace: "records.transcripts", classification: "TEST_CLASS", accountable_owner_ref: "staff:registrar", retention_trigger: "RESULT_PUBLISHED", retention_days: 30, disposition_method: "DELETE", legal_basis: "test value" };

async function due(secondaryStores) {
  const clock = { t: T0 };
  const svc = createDataGovernanceService({
    sharedServices: permit, now: () => clock.t, secondaryStores,
    dispositionHandlers: { "records.transcripts": async ({ record_ref }) => ({ disposed: true, evidence_ref: `erase:${record_ref}` }) },
  });
  const p = await svc.proposeRetentionRule({ context: registrar, rule });
  await svc.decideRetentionRule({ context: dpo, recordClass: "exam_scripts", revision: p.revision, approve: true, note: "ok" });
  await svc.trackRecord({ context: registrar, recordRef: "s1", recordClass: "exam_scripts", subjectRef: "learner-1" });
  await svc.recordRetentionTrigger({ context: registrar, recordRef: "s1", triggeredAt: new Date(T0).toISOString() });
  clock.t = T0 + 31 * DAY;
  return svc;
}

test("a record counts as disposed only when every secondary store confirms removal", async () => {
  const index = new Set(["s1"]);
  const calls = [];
  const svc = await due({
    search_index: async ({ record_ref, namespace }) => { calls.push(["search_index", record_ref, namespace]); index.delete(record_ref); return { removed: true, evidence_ref: `index-delete:${record_ref}` }; },
    report_cache: async ({ record_ref }) => { calls.push(["report_cache", record_ref]); return { removed: true, evidence_ref: `cache-purge:${record_ref}` }; },
  });
  const r = await svc.disposeRecord({ context: dpo, recordRef: "s1" });
  assert.equal(r.state, "DISPOSED");
  assert.deepEqual(r.pending_stores, []);
  assert.deepEqual(calls, [["report_cache", "s1"], ["search_index", "s1", "records.transcripts"]]);
  assert.equal(index.has("s1"), false);
  const events = await svc.listDataGovernanceEvents({ context: dpo, subject: "s1" });
  assert.deepEqual(events.map((e) => e.event_type), ["TRIGGER_RECORDED", "DISPOSED", "SECONDARY_REMOVAL_COMPLETE"]);
});

test("a store that fails or gives no evidence keeps the record pending, with no automatic retry, until a person retries", async () => {
  let indexUp = false;
  let cacheCalls = 0;
  const svc = await due({
    search_index: async ({ record_ref }) => { if (!indexUp) throw new Error("index unavailable"); return { removed: true, evidence_ref: `index-delete:${record_ref}` }; },
    report_cache: async () => { cacheCalls += 1; return { removed: true, evidence_ref: "cache-purge" }; },
    analytics_copy: async () => ({ removed: true }),
  });
  const r = await svc.disposeRecord({ context: dpo, recordRef: "s1" });
  assert.equal(r.state, "SECONDARY_REMOVAL_PENDING");
  assert.deepEqual(r.pending_stores, ["analytics_copy", "search_index"]);
  const status = await svc.getRetentionStatus({ context: registrar });
  assert.deepEqual([status.records[0].state, status.records[0].pending_stores], ["SECONDARY_REMOVAL_PENDING", ["analytics_copy", "search_index"]]);
  await assert.rejects(svc.retrySecondaryRemoval({ context: { ...dpo, actor_ref: "system:cleaner", actor_type: "SYSTEM" }, recordRef: "s1" }), /HUMAN|human/);
  indexUp = true;
  const retry = await svc.retrySecondaryRemoval({ context: dpo, recordRef: "s1" });
  assert.deepEqual([retry.state, retry.pending_stores], ["SECONDARY_REMOVAL_PENDING", ["analytics_copy"]]);
  assert.equal(cacheCalls, 1, "stores that already confirmed are not called again");
  await assert.rejects(svc.disposeRecord({ context: dpo, recordRef: "s1" }), /DISPOSITION_NOT_PERMITTED: s1 is SECONDARY_REMOVAL_PENDING/);
});

test("retrying is refused for a record that is not disposed or has nothing pending", async () => {
  const svc = await due({ search_index: async () => ({ removed: true, evidence_ref: "ok" }) });
  await assert.rejects(svc.retrySecondaryRemoval({ context: dpo, recordRef: "s1" }), /RECORD_NOT_DISPOSED/);
  await svc.disposeRecord({ context: dpo, recordRef: "s1" });
  await assert.rejects(svc.retrySecondaryRemoval({ context: dpo, recordRef: "s1" }), /SECONDARY_REMOVAL_NOT_PENDING/);
});
