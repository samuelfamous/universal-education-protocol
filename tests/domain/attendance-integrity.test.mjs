import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createLearningAndTeachingSlice,
} from "../../src/domain/index.mjs";

async function buildSlice({ permit = () => true } = {}) {
  const decide = async ({ domain_id, action }) =>
    permit(action)
      ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` }
      : { permitted: false, decision: "DENY", reason: "denied" };
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: decide,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide });
  return createLearningAndTeachingSlice({ sharedServices, dataBoundary: platform.dataBoundary });
}

const context = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:educator-01" };
const mark = { mark_id: "m-1", session_id: "s-1", learner_ref: "learner:ada", status: "PRESENT" };

test("an attendance status outside the shared vocabulary is rejected", async () => {
  const slice = await buildSlice();
  await assert.rejects(() => slice.recordAttendanceMark({ context, mark: { ...mark, status: "MAYBE" } }), /INVALID_ATTENDANCE_STATUS/);
  const ok = await slice.recordAttendanceMark({ context, mark: { ...mark, status: "late" } });
  assert.equal(ok.sync_status, "ACCEPTED");
});

test("re-sending the same mark is idempotent, not an error", async () => {
  const slice = await buildSlice();
  await slice.recordAttendanceMark({ context, mark });
  const again = await slice.recordAttendanceMark({ context, mark });
  assert.equal(again.replayed, true);
  assert.equal(again.authoritative_acceptance, true);
});

test("the same mark id with different content is refused", async () => {
  const slice = await buildSlice();
  await slice.recordAttendanceMark({ context, mark });
  await assert.rejects(() => slice.recordAttendanceMark({ context, mark: { ...mark, status: "ABSENT" } }), /ATTENDANCE_MARK_ID_CONFLICT/);
});

test("a second mark for the same learner and session is refused", async () => {
  const slice = await buildSlice();
  await slice.recordAttendanceMark({ context, mark });
  await assert.rejects(
    () => slice.recordAttendanceMark({ context, mark: { ...mark, mark_id: "m-2", status: "ABSENT" } }),
    /ATTENDANCE_ALREADY_RECORDED/
  );
});

test("a correction keeps history and refuses a stale expected status", async () => {
  const slice = await buildSlice();
  await slice.recordAttendanceMark({ context, mark });
  const res = await slice.correctAttendanceMark({
    context,
    correction: { mark_id: "m-1", expected_status: "present", status: "LATE", reason: "Arrived after register" },
  });
  assert.equal(res.correction_seq, 1);
  assert.equal(res.previous_status, "PRESENT");
  await assert.rejects(
    () => slice.correctAttendanceMark({ context, correction: { mark_id: "m-1", expected_status: "PRESENT", status: "ABSENT", reason: "x" } }),
    /ATTENDANCE_CORRECTION_CONFLICT/
  );
  const history = await slice.listAttendanceCorrections({ context, mark_id: "m-1" });
  assert.equal(history.length, 1);
  assert.equal(history[0].corrected_by, "actor:educator-01");
  assert.equal(history[0].reason, "Arrived after register");
});

test("corrections require a reason and an existing mark in the caller's institution", async () => {
  const slice = await buildSlice();
  await slice.recordAttendanceMark({ context, mark });
  await assert.rejects(
    () => slice.correctAttendanceMark({ context, correction: { mark_id: "m-1", expected_status: "PRESENT", status: "LATE" } }),
    /INVALID_FIELD/
  );
  await assert.rejects(
    () =>
      slice.correctAttendanceMark({
        context: { ...context, institution_id: "inst-2" },
        correction: { mark_id: "m-1", expected_status: "PRESENT", status: "LATE", reason: "x" },
      }),
    /ATTENDANCE_MARK_NOT_FOUND/
  );
});

test("correction history is not readable without authorization", async () => {
  const slice = await buildSlice({ permit: (action) => action !== "attendance.list_corrections" });
  await slice.recordAttendanceMark({ context, mark });
  await assert.rejects(() => slice.listAttendanceCorrections({ context, mark_id: "m-1" }), /UEP_AUTHORIZATION_DENIED/);
});
