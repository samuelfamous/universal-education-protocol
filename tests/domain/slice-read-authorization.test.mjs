import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createAssessmentAndRecordsSlice,
  createLearningAndTeachingSlice,
  createSafeguardingAndTransportationSlice,
  createWave1SchoolOperationsSlice,
  createWave2AcademicFinanceCollabSlice,
  createWave3AiAndIntegrationsSlice,
  createUniversalExperienceOrchestrator,
} from "../../src/domain/index.mjs";

async function buildSlices({ permit }) {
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
  const env = { sharedServices, dataBoundary: platform.dataBoundary };
  return {
    records: createAssessmentAndRecordsSlice(env),
    learning: createLearningAndTeachingSlice(env),
    safeguarding: createSafeguardingAndTransportationSlice(env),
    wave1: createWave1SchoolOperationsSlice(env),
    wave2: createWave2AcademicFinanceCollabSlice(env),
    wave3: createWave3AiAndIntegrationsSlice(env),
  };
}

const context = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:staff-01", actor_type: "HUMAN" };

const READS = [
  ["records", "getLearnerAcademicHistory", { learnerRef: "l-1" }],
  ["records", "buildRecordsExchangePackage", { learnerRef: "l-1", recipientInstitutionId: "inst-2" }],
  ["learning", "listLearnerSubmissions", { learnerRef: "l-1" }],
  ["learning", "buildAssessmentHandoffEnvelope", { learnerRef: "l-1" }],
  ["learning", "buildFamilyProgressDigest", { learnerRef: "l-1" }],
  ["learning", "listCurriculumUnits", {}],
  ["learning", "listLessonPlans", {}],
  ["safeguarding", "listGuardianNotifications", { learnerRef: "l-1" }],
  ["wave1", "listContentBundles", {}],
  ["wave1", "listOperationsTasks", { facilityRef: "f-1" }],
  ["wave1", "listFamilyNotices", { learnerRef: "l-1" }],
  ["wave1", "listParentalConsents", { learnerRef: "l-1" }],
  ["wave1", "listCaregiverConferences", { learnerRef: "l-1" }],
  ["wave2", "getLabSession", { labSessionId: "lab-1" }],
  ["wave2", "getLearnerFeeBalance", { learnerRef: "l-1" }],
  ["wave2", "listThreadNotes", { threadId: "thr-1" }],
  ["wave2", "getCohortIndicators", { cohortId: "c-1" }],
  ["records", "getTranscript", { learnerRef: "l-1" }],
  ["records", "verifyCredential", { credentialId: "cred-1" }],
  ["learning", "listLearnerProgress", { learnerRef: "l-1" }],
  ["safeguarding", "listHandoverEvents", { learnerRef: "l-1" }],
  ["wave1", "getContentBundle", { bundleId: "b-1" }],
  ["wave1", "listInventoryAssets", { facilityRef: "f-1" }],
  ["wave3", "getAiSessionSummary", { sessionId: "ai-1" }],
  ["wave3", "getExternalConnector", { connectorId: "conn-1" }],
];

test("25 learner, family and institutional reads are refused when authorization denies", async () => {
  const slices = await buildSlices({ permit: () => false });
  for (const [slice, method, args] of READS) {
    await assert.rejects(() => slices[slice][method]({ context, ...args }), /UEP_AUTHORIZATION_DENIED/, `${slice}.${method}`);
  }
});

test("the same reads are refused for an unauthenticated caller or without a context", async () => {
  const slices = await buildSlices({ permit: () => true });
  for (const [slice, method, args] of READS) {
    await assert.rejects(() => slices[slice][method]({ context: { ...context, authenticated: false }, ...args }), /UNAUTHENTICATED/, `${slice}.${method}`);
    await assert.rejects(() => slices[slice][method]({ ...args }), /INVALID_CONTEXT|INVALID_FIELD|context/, `${slice}.${method} without context`);
  }
});

test("permitted reads return data scoped to the caller's own institution", async () => {
  const slices = await buildSlices({ permit: () => true });
  await slices.learning.recordAttendanceMark({ context, mark: { mark_id: "m-1", session_id: "s-1", learner_ref: "l-1", status: "PRESENT" } });
  const own = await slices.learning.buildFamilyProgressDigest({ context, learnerRef: "l-1" });
  assert.equal(own.attendance_marks_recorded, 1);
  assert.equal(own.institution_id, "inst-1");
  const other = await slices.learning.buildFamilyProgressDigest({ context: { ...context, institution_id: "inst-2" }, learnerRef: "l-1" });
  assert.equal(other.attendance_marks_recorded, 0);
  for (const [slice, method, args] of READS) {
    await slices[slice][method]({ context, ...args });
  }
});

test("the unified learner summary reads each part through its domain's authorization", async () => {
  const denyTranscript = (action) => action !== "records.read_transcript";
  const slices = await buildSlices({ permit: denyTranscript });
  const orchestrator = createUniversalExperienceOrchestrator({
    identityAndInstitutions: {},
    learningAndTeaching: slices.learning,
    assessmentAndRecords: slices.records,
    safeguardingAndTransportation: slices.safeguarding,
  });
  await assert.rejects(() => orchestrator.getLearnerUnifiedSummary({ context, learnerRef: "l-1" }), /UEP_AUTHORIZATION_DENIED/);

  const allowed = await buildSlices({ permit: () => true });
  const ok = createUniversalExperienceOrchestrator({
    identityAndInstitutions: {},
    learningAndTeaching: allowed.learning,
    assessmentAndRecords: allowed.records,
    safeguardingAndTransportation: allowed.safeguarding,
  });
  const summary = await ok.getLearnerUnifiedSummary({ context, learnerRef: "l-1" });
  assert.equal(summary.learner_ref, "l-1");
  assert.deepEqual([...summary.transcript_entries], []);
});
