import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  MATURITY_LEVELS,
  PHASE_39_VERIFIED_RUNTIME_DOMAINS,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
  createSafeguardingAndTransportationSlice,
  createUniversalExperienceOrchestrator,
  createPhase39VerifiedMaturityRegistry,
} from "../../src/domain/index.mjs";

async function buildIntegratedEnv() {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: async ({ domain_id, action }) => ({
      permitted: true,
      decision: "PERMIT",
      evidence_ref: `uep-ev-${domain_id}-${action}`,
    }),
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: async ({ domain_id, action }) => ({
      permitted: true,
      decision: "PERMIT",
      evidence_ref: `uep-ev-${domain_id}-${action}`,
    }),
  });

  const offlineQueue = [];
  const offlineBridge = {
    async captureOfflineCommand(entry) {
      offlineQueue.push(entry);
      return { local_action_id: `local-${offlineQueue.length}`, authoritative_acceptance: false };
    },
  };

  return {
    sharedServices,
    dataBoundary: platform.dataBoundary,
    offlineBridge,
    offlineQueue,
  };
}

test("Phase 39.6: Universal Experience Integration executes end-to-end onboarding, educator, offline learner, grading/credentialing, and family safeguarding workflows", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-6-"));
  const env = await buildIntegratedEnv();

  const identityAndInstitutions = createIdentityAndInstitutionsSlice({
    dbPath: path.join(tmpDir, "identity.sqlite"),
    ...env,
  });
  const learningAndTeaching = createLearningAndTeachingSlice({
    dbPath: path.join(tmpDir, "learning.sqlite"),
    ...env,
  });
  const assessmentAndRecords = createAssessmentAndRecordsSlice({
    dbPath: path.join(tmpDir, "records.sqlite"),
    ...env,
  });
  const safeguardingAndTransportation = createSafeguardingAndTransportationSlice({
    dbPath: path.join(tmpDir, "safeguarding.sqlite"),
    ...env,
  });

  const orchestrator = createUniversalExperienceOrchestrator({
    identityAndInstitutions,
    learningAndTeaching,
    assessmentAndRecords,
    safeguardingAndTransportation,
  });

  const tenantId = "tenant-lagos-01";
  const institutionId = "school-yaba-01";
  const adminActor = {
    actor_ref: "actor:principal-01",
    tenant_id: tenantId,
    institution_id: institutionId,
    roles: ["INSTITUTION_ADMIN"],
    authenticated: true,
  };
  const educatorContext = {
    tenant_id: tenantId,
    institution_id: institutionId,
    actor_ref: "actor:teacher-01",
  };

  // 1. Institutional onboarding
  const onboard = await orchestrator.executeInstitutionalOnboarding({
    adminActor,
    tenantId,
    institutionId,
    term: {
      term_id: "2026-TERM-1",
      label: "First Term 2026/2027",
      starts_on: "2026-09-07",
      ends_on: "2026-12-18",
    },
    educatorMember: { actor_id: "actor:teacher-01", role: "EDUCATOR" },
    learnerMember: { actor_id: "learner:chidi-01", role: "LEARNER" },
    authorizedGuardian: {
      custody_id: "cust-chidi-01",
      guardian_ref: "guardian:mrs-okafor-01",
      relationship: "MOTHER",
    },
  });
  assert.equal(onboard.guardian.status, "ACTIVE");

  // 2. Educator daily workflow
  const daily = await orchestrator.executeEducatorDailyWorkflow({
    context: educatorContext,
    lesson: {
      lesson_id: "les-math-01",
      course_code: "MTH-101",
      title: "Linear Equations & Modeling",
      objectives: ["Solve single-variable linear systems"],
    },
    attendanceMarks: [
      {
        mark_id: "att-chidi-01",
        session_id: "sess-2026-12-13",
        learner_ref: "learner:chidi-01",
        status: "PRESENT",
      },
    ],
  });
  assert.equal(daily.authoritative_acceptance, true);
  assert.equal(daily.attendance_marks.length, 1);

  // 3. Learner offline progress & assessment (provisional only)
  const offlineWork = await orchestrator.executeLearnerOfflineProgressAndAssessment({
    context: educatorContext,
    checkpoint: {
      checkpoint_id: "chk-chidi-01",
      learner_ref: "learner:chidi-01",
      lesson_id: "les-math-01",
      mastery_score: 0.95,
    },
    evaluation: {
      evaluation_id: "eval-chidi-01",
      learner_ref: "learner:chidi-01",
      course_code: "MTH-101",
      score: 96,
      max_score: 100,
    },
  });
  assert.equal(offlineWork.authoritative_acceptance, false);
  assert.equal(offlineWork.mastery.sync_status, "PROVISIONAL_OFFLINE");
  assert.equal(offlineWork.assessment.sync_status, "PROVISIONAL_OFFLINE");
  assert.equal(env.offlineQueue.length, 2);

  // 4. Online official grading & credential issuance
  const official = await orchestrator.executeOfficialGradingAndCredentialing({
    context: educatorContext,
    transcriptEntry: {
      entry_id: "tr-chidi-01",
      learner_ref: "learner:chidi-01",
      term_id: "2026-TERM-1",
      course_code: "MTH-101",
      grade: "A",
      credits: 4,
    },
    credential: {
      credential_id: "cred-chidi-math-2026",
      learner_ref: "learner:chidi-01",
      credential_type: "MATHEMATICS_DISTINCTION",
    },
  });
  assert.equal(official.authoritative_acceptance, true);
  assert.equal(official.credential.status, "ACTIVE");

  // 5. Family dismissal handover (verified guardian)
  const handover = await orchestrator.executeFamilyDismissalHandover({
    context: educatorContext,
    mode: "ONLINE",
    handover: {
      handover_id: "ho-chidi-01",
      learner_ref: "learner:chidi-01",
      guardian_ref: "guardian:mrs-okafor-01",
    },
  });
  assert.equal(handover.disposition, "RELEASE_AUTHORIZED");
  assert.equal(handover.release_authorized, true);

  // 6. Unified learner summary across all slices
  const summary = orchestrator.getLearnerUnifiedSummary({
    tenantId,
    institutionId,
    learnerRef: "learner:chidi-01",
    credentialId: "cred-chidi-math-2026",
  });
  assert.equal(summary.progress_checkpoints.length, 1);
  assert.equal(summary.transcript_entries.length, 1);
  assert.equal(summary.handover_events.length, 1);
  assert.equal(summary.credential_verification.verified, true);

  learningAndTeaching.close();
  assessmentAndRecords.close();
  safeguardingAndTransportation.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 39.6: Implementation Maturity Registry reflects 9 WORKFLOW_VERIFIED runtime modules without claiming pilot readiness until external signoff", () => {
  const registry = createPhase39VerifiedMaturityRegistry();
  const report = registry.generateHonestReadinessReport();

  assert.equal(report.summary.by_maturity.WORKFLOW_VERIFIED, PHASE_39_VERIFIED_RUNTIME_DOMAINS.length);
  assert.equal(report.summary.by_maturity.INSTITUTION_PILOT_READY, 0);
  assert.equal(report.summary.any_pilot_ready, false);

  for (const domainId of PHASE_39_VERIFIED_RUNTIME_DOMAINS) {
    const mod = registry.evaluateRuntimeModule(domainId);
    assert.equal(mod.achieved_maturity, MATURITY_LEVELS.WORKFLOW_VERIFIED);
    assert.equal(mod.pilot_ready, false);
    assert.deepEqual(mod.missing_evidence_for_next, ["external_institution_signoff"]);
  }

  // Unimplemented contract domains remain honestly CONTRACT_ONLY
  const labs = registry.evaluateRuntimeModule("laboratories_and_practical_learning");
  assert.equal(labs.achieved_maturity, MATURITY_LEVELS.CONTRACT_ONLY);
  assert.equal(labs.pilot_ready, false);
});
