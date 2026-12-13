import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
} from "../../src/domain/index.mjs";

async function buildEnv({ permitUep = true } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: async ({ domain_id, action }) => {
      if (!permitUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-ev-${domain_id}-${action}`,
      };
    },
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: async ({ domain_id, action }) => {
      if (!permitUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-ev-${domain_id}-${action}`,
      };
    },
  });

  const offlineQueue = [];
  const offlineBridge = {
    async captureOfflineCommand(entry) {
      offlineQueue.push(entry);
      return { local_action_id: `local-39-4-${offlineQueue.length}`, authoritative_acceptance: false };
    },
  };

  return {
    sharedServices,
    dataBoundary: platform.dataBoundary,
    offlineBridge,
    offlineQueue,
  };
}

const educatorCtx = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  actor_ref: "actor:educator-01",
  actor_type: "HUMAN",
};

const registrarCtx = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  actor_ref: "actor:registrar-01",
  actor_type: "HUMAN",
};

const learnerCtx = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  actor_ref: "learner:ada-01",
  actor_type: "HUMAN",
};

test("Phase 39.4.1–39.4.4: Assessment design, rubrics, versioned attempts, moderation approval, append-only transcript corrections, and academic history", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-4-full-"));
  const dbPath = path.join(tmpDir, "assessment-records.sqlite");
  const env = await buildEnv({ permitUep: true });

  const slice1 = createAssessmentAndRecordsSlice({ dbPath, ...env });

  // 39.4.1 Define versioned assessment with rubric criteria
  const defV1 = await slice1.defineAssessment({
    context: educatorCtx,
    assessment: {
      assessment_id: "asm-bio-midterm",
      course_code: "BIO-101",
      unit_id: "unit-bio-cells",
      pathway_id: "path-stem-foundations",
      title: "Cellular Biology Midterm",
      max_score: 100,
      rubric_criteria: [
        { criterion_id: "crit-1", label: "Organelle Structure", max_points: 50 },
        { criterion_id: "crit-2", label: "Membrane Transport", max_points: 50 },
      ],
    },
  });
  assert.equal(defV1.version, 1);
  assert.equal(defV1.official_academic_result_created, false);

  // Stale assessment definition version is rejected (no last-write-wins)
  await assert.rejects(
    () =>
      slice1.defineAssessment({
        context: educatorCtx,
        assessment: {
          assessment_id: "asm-bio-midterm",
          course_code: "BIO-101",
          title: "Silent Overwrite Attempt",
          max_score: 100,
          expected_version: 0,
        },
      }),
    /ASSESSMENT_DEFINITION_CONFLICT/
  );

  // Submit attempt bound to assessment version 1
  const attempt = await slice1.submitAssessmentAttempt({
    context: learnerCtx,
    attempt: {
      attempt_id: "att-ada-midterm-1",
      assessment_id: "asm-bio-midterm",
      learner_ref: "learner:ada-01",
      artifact_digest: "sha256:attempt-digest-01",
    },
  });
  assert.equal(attempt.assessment_version, 1);
  assert.equal(attempt.official_academic_result_created, false);

  // 39.4.2 Educator marks evaluation -> PROVISIONAL_MARKED (not yet official result)
  const evalRes = await slice1.recordAssessmentEvaluation({
    context: educatorCtx,
    evaluation: {
      evaluation_id: "eval-ada-midterm-1",
      assessment_id: "asm-bio-midterm",
      attempt_id: "att-ada-midterm-1",
      learner_ref: "learner:ada-01",
      course_code: "BIO-101",
      score: 88,
      max_score: 100,
      rubric_breakdown: [
        { criterion_id: "crit-1", awarded: 45 },
        { criterion_id: "crit-2", awarded: 43 },
      ],
      feedback_summary: "Strong cellular modeling.",
    },
  });
  assert.equal(evalRes.approval_status, "PROVISIONAL_MARKED");
  assert.equal(evalRes.official_result_approved, false);

  // Cannot append transcript referencing unapproved source_evaluation_id
  await assert.rejects(
    () =>
      slice1.appendTranscriptEntry({
        context: registrarCtx,
        entry: {
          entry_id: "tr-bio-01",
          learner_ref: "learner:ada-01",
          term_id: "2026-FALL",
          course_code: "BIO-101",
          source_evaluation_id: "eval-ada-midterm-1",
          grade: "B+",
          credits: 4,
        },
      }),
    /UNAPPROVED_SOURCE_EVALUATION/
  );

  // 39.4.3 Institutional moderation approves official result
  const approved = await slice1.approveAssessmentResult({
    context: registrarCtx,
    evaluationId: "eval-ada-midterm-1",
    moderationNotes: "Verified rubric alignment and moderation check.",
  });
  assert.equal(approved.approval_status, "APPROVED_OFFICIAL_RESULT");
  assert.equal(approved.official_result_approved, true);

  // Approved evaluation is immutable against overwrites
  await assert.rejects(
    () =>
      slice1.recordAssessmentEvaluation({
        context: educatorCtx,
        evaluation: {
          evaluation_id: "eval-ada-midterm-1",
          learner_ref: "learner:ada-01",
          course_code: "BIO-101",
          score: 99,
          max_score: 100,
          expected_revision: 1,
        },
      }),
    /APPROVED_RESULT_IMMUTABLE/
  );

  // Append official transcript entry
  await slice1.appendTranscriptEntry({
    context: registrarCtx,
    entry: {
      entry_id: "tr-bio-01",
      learner_ref: "learner:ada-01",
      term_id: "2026-FALL",
      course_code: "BIO-101",
      pathway_id: "path-stem-foundations",
      source_evaluation_id: "eval-ada-midterm-1",
      grade: "B+",
      credits: 4,
    },
  });

  // 39.4.4 Append-only transcript correction preserves superseded entry in history
  const corrected = await slice1.correctTranscriptEntry({
    context: registrarCtx,
    correction: {
      new_entry_id: "tr-bio-01-corr1",
      supersedes_entry_id: "tr-bio-01",
      grade: "A-",
      reason: "Re-totaled laboratory rubric points under departmental appeal #14",
    },
  });
  assert.equal(corrected.grade, "A-");
  assert.equal(corrected.supersedes_entry_id, "tr-bio-01");

  const activeTranscript = slice1.getTranscript({
    tenantId: registrarCtx.tenant_id,
    institutionId: registrarCtx.institution_id,
    learnerRef: "learner:ada-01",
  });
  assert.equal(activeTranscript.length, 1);
  assert.equal(activeTranscript[0].entry_id, "tr-bio-01-corr1");

  const fullHistory = slice1.getLearnerAcademicHistory({
    tenantId: registrarCtx.tenant_id,
    institutionId: registrarCtx.institution_id,
    learnerRef: "learner:ada-01",
  });
  assert.equal(fullHistory.transcript_history.length, 2);
  assert.equal(fullHistory.transcript_history[0].record_status, "SUPERSEDED");
  assert.equal(fullHistory.transcript_history[1].record_status, "ACTIVE");
  assert.equal(fullHistory.total_active_credits, 4);

  // Cross-institution records exchange package (no automatic transfer credit granted)
  const exchangePkg = slice1.buildRecordsExchangePackage({
    tenantId: registrarCtx.tenant_id,
    institutionId: registrarCtx.institution_id,
    recipientInstitutionId: "inst-abuja-02",
    learnerRef: "learner:ada-01",
  });
  assert.equal(exchangePkg.automatic_credit_transfer_granted, false);
  assert.equal(exchangePkg.requires_recipient_reconciliation, true);
  assert.equal(exchangePkg.transcriptEntries.length, 1);

  slice1.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 39.4.5 & 39.4.6: Cross-domain handoff intake, offline capture/conflict handling, AI academic decision prohibition, and PII guards", async () => {
  const env = await buildEnv({ permitUep: true });
  const learningSlice = createLearningAndTeachingSlice({ dbPath: ":memory:", ...env });
  const assessmentSlice = createAssessmentAndRecordsSlice({ dbPath: ":memory:", ...env });

  // 39.3 -> 39.4 governed handoff envelope intake
  await learningSlice.submitLearnerActivity({
    context: learnerCtx,
    mode: "ONLINE",
    submission: {
      submission_id: "sub-hand-01",
      assignment_id: "asg-01",
      learner_ref: "learner:ada-01",
      submission_state: "SUBMITTED",
      artifact_digest: "sha256:sub-hand-digest",
    },
  });

  const handoffEnvelope = learningSlice.buildAssessmentHandoffEnvelope({
    tenantId: educatorCtx.tenant_id,
    institutionId: educatorCtx.institution_id,
    learnerRef: "learner:ada-01",
  });

  const ingested = await assessmentSlice.ingestLearningHandoffEnvelope({
    context: educatorCtx,
    handoffId: "hoff-ada-01",
    envelope: handoffEnvelope,
  });
  assert.equal(ingested.moderation_status, "PENDING_ASSESSMENT_MODERATION");
  assert.equal(ingested.official_grade_created, false);

  // 39.4.5 Offline evaluation capture + optimistic revision conflict detection
  const offlineEval = await assessmentSlice.recordAssessmentEvaluation({
    context: educatorCtx,
    mode: "OFFLINE",
    evaluation: {
      evaluation_id: "eval-offline-01",
      learner_ref: "learner:ada-01",
      course_code: "MTH-101",
      score: 82,
      max_score: 100,
    },
  });
  assert.equal(offlineEval.authoritative_acceptance, false);
  assert.equal(offlineEval.sync_status, "PROVISIONAL_OFFLINE");

  // Approving an unsynchronized offline evaluation is forbidden
  await assert.rejects(
    () =>
      assessmentSlice.approveAssessmentResult({
        context: registrarCtx,
        evaluationId: "eval-offline-01",
      }),
    /UNSYNCHRONIZED_EVALUATION_APPROVAL_FORBIDDEN/
  );

  // Stale revision overwrite is rejected
  await assert.rejects(
    () =>
      assessmentSlice.recordAssessmentEvaluation({
        context: educatorCtx,
        mode: "ONLINE",
        evaluation: {
          evaluation_id: "eval-offline-01",
          learner_ref: "learner:ada-01",
          course_code: "MTH-101",
          score: 95,
          max_score: 100,
          expected_revision: 0,
        },
      }),
    /ASSESSMENT_REVISION_CONFLICT/
  );

  // 39.4.6 AI actor forbidden from approving results, writing transcripts, or issuing credentials
  const aiContext = {
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    actor_ref: "ai:grading-assistant-v2",
    actor_type: "AI_MODEL",
  };

  await assert.rejects(
    () =>
      assessmentSlice.appendTranscriptEntry({
        context: aiContext,
        entry: {
          entry_id: "tr-ai-illegal",
          learner_ref: "learner:ada-01",
          term_id: "2026-FALL",
          course_code: "MTH-101",
          grade: "A",
          credits: 3,
        },
      }),
    /AI_ACADEMIC_DECISION_FORBIDDEN/
  );

  await assert.rejects(
    () =>
      assessmentSlice.issueCredential({
        context: aiContext,
        credential: {
          credential_id: "cred-ai-illegal",
          learner_ref: "learner:ada-01",
          credential_type: "AI_AWARDED_DIPLOMA",
        },
      }),
    /AI_ACADEMIC_DECISION_FORBIDDEN/
  );

  // Prohibited PII fields rejected
  await assert.rejects(
    () =>
      assessmentSlice.defineAssessment({
        context: educatorCtx,
        assessment: {
          assessment_id: "asm-pii-leak",
          course_code: "MTH-101",
          title: "Math Quiz",
          max_score: 20,
          rubric_criteria: [{ studentName: "Ada Lovelace" }],
        },
      }),
    /PROHIBITED_PII_FIELD/
  );

  learningSlice.close();
  assessmentSlice.close();
});
