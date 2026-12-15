import test from "node:test";
import assert from "node:assert/strict";
import {
  createWave1SchoolOperationsSlice,
  createWave2AcademicFinanceCollabSlice,
  CONTENT_DISTRIBUTION_SCOPE,
} from "../../src/domain/index.mjs";

// Item 79: the school-operations, finance, collaboration, lab and content
// slices set record times on the server but silently ignored a caller's
// time. A caller could believe a backdated receipt, licence or consent had
// been stored as sent. Caller times are now refused by name, as in items
// 61 to 65, and nothing is written.

const sharedServices = {
  authorization: {
    async authorizeOperation({ action }) {
      return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
    },
  },
};
const offlineBridge = { async captureOfflineCommand() { return { authoritative_acceptance: false }; } };
const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:bursar" };
const backdated = "2020-01-01T00:00:00.000Z";

test("finance, collaboration, lab and report records refuse a caller's time", async () => {
  const w2 = createWave2AcademicFinanceCollabSlice({ sharedServices });
  const receipt = { receipt_ref: "r1", learner_ref: "l1", amount_minor: 5000, currency: "NGN" };
  const note = { thread_id: "th1", note_seq: 1, contributor_ref: "staff:t1", summary: "Plan agreed." };
  const obs = { observation_id: "o1", lab_session_id: "lab1", learner_ref: "l1", safety_cleared: true, bench_competency_recorded: true };
  const schedule = { learner_ref: "l1", assessed_minor: 10000, bursary_minor: 0, currency: "NGN" };
  for (const [call, field] of [
    [() => w2.recordFeeReceipt({ context: ctx, receipt: { ...receipt, recorded_at: backdated } }), "receipt.recorded_at"],
    [() => w2.recordFeeReceipt({ context: ctx, mode: "OFFLINE", receipt: { ...receipt, recorded_at: backdated } }), "receipt.recorded_at"],
    [() => w2.postCollaborationNote({ context: ctx, note: { ...note, recorded_at: backdated } }), "note.recorded_at"],
    [() => w2.recordLabObservation({ context: ctx, observation: { ...obs, recorded_at: backdated } }), "observation.recorded_at"],
    [() => w2.configureLearnerFeeSchedule({ context: ctx, schedule: { ...schedule, updated_at: backdated } }), "schedule.updated_at"],
    [() => w2.generateComplianceReport({ context: ctx, report: { report_id: "rep1", generated_at: backdated } }), "report.generated_at"],
  ]) {
    await assert.rejects(call(), new RegExp(`CALLER_TIMESTAMP_REFUSED: ${field.replace(".", "\\.")}`));
  }
  const balance = await w2.getLearnerFeeBalance({ context: ctx, learnerRef: "l1" });
  assert.equal(balance.receipt_count, 0);
  assert.equal(balance.schedule_revision, 0);
  // Without a caller time the same records are written with the server's time.
  const stored = await w2.recordFeeReceipt({ context: ctx, receipt });
  assert.notEqual(stored.recorded_at, backdated);
  assert.ok(Date.now() - Date.parse(stored.recorded_at) < 60_000);
});

test("content, operations and family records refuse a caller's time", async () => {
  const w1 = createWave1SchoolOperationsSlice({ sharedServices, offlineBridge });
  const bundle = { bundle_id: "b1", subject_code: "SCI-101", title: "Cells", content_digest: "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", size_bytes: 4 };
  await assert.rejects(w1.registerContentBundle({ context: ctx, bundle: { ...bundle, recorded_at: backdated } }), /CALLER_TIMESTAMP_REFUSED: bundle\.recorded_at/);
  await w1.registerContentBundle({ context: ctx, bundle });
  const license = { license_id: "CC-BY-4.0", rights_holder: "OSC", attribution_text: "Cells, CC BY 4.0", source_ref: "https://example.org/cells", distribution_scope: CONTENT_DISTRIBUTION_SCOPE.TENANT };
  await assert.rejects(w1.recordContentLicense({ context: ctx, bundleId: "b1", license: { ...license, recorded_at: backdated } }), /CALLER_TIMESTAMP_REFUSED: license\.recorded_at/);
  assert.equal((await w1.getContentBundle({ context: ctx, bundleId: "b1" })).license_status, "UNLICENSED");
  for (const [call, field] of [
    [() => w1.recordOperationsTask({ context: ctx, task: { recorded_at: backdated } }), "task.recorded_at"],
    [() => w1.recordInventoryAsset({ context: ctx, asset: { changed_at: backdated } }), "asset.changed_at"],
    [() => w1.bookResource({ context: ctx, booking: { booked_at: backdated } }), "booking.booked_at"],
    [() => w1.recordFamilyNotice({ context: ctx, notice: { acknowledged_at: backdated } }), "notice.acknowledged_at"],
    [() => w1.recordParentalConsent({ context: ctx, consent: { recorded_at: backdated } }), "consent.recorded_at"],
    [() => w1.logCaregiverConference({ context: ctx, conference: { recorded_at: backdated } }), "conference.recorded_at"],
  ]) {
    await assert.rejects(call(), new RegExp(`CALLER_TIMESTAMP_REFUSED: ${field.replace(".", "\\.")}`));
  }
});
