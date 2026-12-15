import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createLearningAndTeachingSlice,
} from "../../src/domain/index.mjs";

// Item 63: authoritative teaching records (curriculum units, lesson plans,
// sessions, assignments, attendance and its corrections, submissions, feedback,
// mastery checkpoints, pathways) are timed by the server. Before this item the
// caller's time was stored, so attendance could be backdated and a late
// submission recorded as on time.

async function build() {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  const clock = { t: Date.parse("2031-03-01T08:00:00.000Z") };
  const slice = createLearningAndTeachingSlice({ sharedServices, dataBoundary: platform.dataBoundary, offlineBridge: { async captureOfflineCommand() { return { local_action_id: "l-1" }; } }, now: () => clock.t });
  return { slice, clock };
}

const context = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:educator-01" };
const past = "2020-01-01T00:00:00Z";
const mark = { mark_id: "m-1", session_id: "s-1", learner_ref: "learner:ada", status: "PRESENT" };
const submission = { submission_id: "sub-1", assignment_id: "as-1", learner_ref: "learner:ada", artifact_digest: "sha256:abc" };

test("online teaching writes refuse a caller-supplied time", async () => {
  const { slice } = await build();
  await assert.rejects(slice.recordAttendanceMark({ context, mark: { ...mark, recorded_at: past } }), /CALLER_TIMESTAMP_REFUSED/);
  await assert.rejects(slice.submitLearnerActivity({ context, submission: { ...submission, submitted_at: past } }), /CALLER_TIMESTAMP_REFUSED/);
  await assert.rejects(slice.recordEducatorFeedback({ context, feedback: { feedback_id: "f-1", submission_id: "sub-1", learner_ref: "learner:ada", comment: "Good", recorded_at: past } }), /CALLER_TIMESTAMP_REFUSED/);
  await slice.recordAttendanceMark({ context, mark });
  await assert.rejects(
    slice.correctAttendanceMark({ context, correction: { mark_id: "m-1", expected_status: "PRESENT", status: "LATE", reason: "Arrived late", corrected_at: past } }),
    /CALLER_TIMESTAMP_REFUSED/
  );
});

test("an attendance correction carries the slice's clock", async () => {
  const { slice, clock } = await build();
  await slice.recordAttendanceMark({ context, mark });
  clock.t = Date.parse("2031-03-01T09:15:00.000Z");
  await slice.correctAttendanceMark({ context, correction: { mark_id: "m-1", expected_status: "PRESENT", status: "LATE", reason: "Arrived late" } });
  const history = await slice.listAttendanceCorrections({ context, mark_id: "m-1" });
  assert.equal(history[0].corrected_at, "2031-03-01T09:15:00.000Z");
});

test("an offline mark may carry the device's time, stays provisional, and must be a real time", async () => {
  const { slice } = await build();
  const res = await slice.recordAttendanceMark({ context, mark: { ...mark, recorded_at: "2031-02-28T07:30:00Z" }, mode: "OFFLINE" });
  assert.equal(res.authoritative_acceptance, false);
  await assert.rejects(
    slice.recordAttendanceMark({ context, mark: { ...mark, mark_id: "m-2", learner_ref: "learner:bo", recorded_at: "this morning" }, mode: "OFFLINE" }),
    /INVALID_SLICE_INPUT/
  );
});
