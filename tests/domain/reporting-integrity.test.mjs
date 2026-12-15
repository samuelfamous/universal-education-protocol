import test from "node:test";
import assert from "node:assert/strict";
import { createWave2AcademicFinanceCollabSlice } from "../../src/domain/index.mjs";

// Item 56: reporting integrity (Stage 5.6): reports are never silently
// overwritten, missing data is never shown as a perfect score, and small
// counts are suppressed under the institution's disclosure-control policy.

const permit = { authorization: { async authorizeOperation({ action }) { return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` }; } } };
const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:analyst" };
const build = (extra = {}) => createWave2AcademicFinanceCollabSlice({ sharedServices: permit, ...extra });
const note = (slice, seq) => slice.postCollaborationNote({ context: ctx, note: { thread_id: "thr-1", contributor_ref: "staff:t", note_seq: seq, summary: `Note ${seq}` } });

test("a generated report is never overwritten with different figures", async () => {
  const slice = build();
  await note(slice, 1);
  const first = await slice.generateComplianceReport({ context: ctx, report: { report_code: "TERM", period_ref: "2027-T1" } });
  const again = await slice.generateComplianceReport({ context: ctx, report: { report_code: "TERM", period_ref: "2027-T1" } });
  assert.equal(again.replayed, true);
  assert.equal(again.report_digest, first.report_digest);
  await note(slice, 2);
  await assert.rejects(slice.generateComplianceReport({ context: ctx, report: { report_code: "TERM", period_ref: "2027-T1" } }), /REPORT_ALREADY_GENERATED/);
  const revised = await slice.generateComplianceReport({ context: ctx, report: { report_id: "TERM-2027-T1-r2", report_code: "TERM", period_ref: "2027-T1" } });
  assert.equal(revised.metrics.collaboration_notes_total, 2);
});

test("with no lab observations the clearance rate is missing, not 100%", async () => {
  const ind = await build().getCohortIndicators({ context: ctx, cohortId: "c1" });
  assert.equal(ind.lab_safety_clearance_rate, null);
  assert.equal(ind.lab_observations_count, 0);
  assert.equal(ind.computed_over, "INSTITUTION");
  assert.equal(ind.privacy_scoped, false);
});

test("counts below the policy's minimum cell size are suppressed, and the policy is required to be complete", async () => {
  assert.throws(() => build({ reportingPolicy: { minimum_cell_size: 0, policy_ref: "p" } }), /minimum_cell_size/);
  assert.throws(() => build({ reportingPolicy: { minimum_cell_size: 3 } }), /policy_ref/);
  // Test value only, standing in for the institution's disclosure-control policy.
  const slice = build({ reportingPolicy: { minimum_cell_size: 3, policy_ref: "policy:test-disclosure" } });
  await note(slice, 1);
  await note(slice, 2);
  const ind = await slice.getCohortIndicators({ context: ctx, cohortId: "c1" });
  assert.equal(ind.collaboration_notes_count, null);
  assert.deepEqual(ind.suppressed_fields, ["collaboration_notes_count"]);
  assert.equal(ind.privacy_scoped, true);
  assert.deepEqual(ind.disclosure_control, { policy_ref: "policy:test-disclosure", minimum_cell_size: 3 });
  await note(slice, 3);
  assert.equal((await slice.getCohortIndicators({ context: ctx, cohortId: "c1" })).collaboration_notes_count, 3);
});
