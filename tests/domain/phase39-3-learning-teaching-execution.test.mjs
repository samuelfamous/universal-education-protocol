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
} from "../../src/domain/index.mjs";

async function buildLearningEnv({ permitUep = true } = {}) {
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
      return { local_action_id: `local-39-3-${offlineQueue.length}`, authoritative_acceptance: false };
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
};

const learnerCtx = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  actor_ref: "learner:ada-01",
};

test("Phase 39.3.1 & 39.3.2: Curriculum foundation and Teaching execution persist units, lessons, sessions, assignments, and attendance across SQLite restarts", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-3-exec-"));
  const dbPath = path.join(tmpDir, "learning.sqlite");
  const env = await buildLearningEnv({ permitUep: true });

  const slice1 = createLearningAndTeachingSlice({ dbPath, ...env });

  // 39.3.1 Curriculum Unit
  const unit = await slice1.defineCurriculumUnit({
    context: educatorCtx,
    unit: {
      unit_id: "unit-bio-cells",
      subject_code: "BIO-101",
      grade_band: "SS1",
      title: "Cellular Organization & Transport",
      outcomes: ["Compare prokaryotic and eukaryotic cells", "Model osmosis across membranes"],
    },
  });
  assert.equal(unit.revision, 1);
  assert.equal(unit.authoritative_acceptance, true);

  // Conflict check: stale revision rejected (no last-write-wins)
  await assert.rejects(
    () =>
      slice1.defineCurriculumUnit({
        context: educatorCtx,
        unit: {
          unit_id: "unit-bio-cells",
          subject_code: "BIO-101",
          grade_band: "SS1",
          title: "Conflicting Overwrite",
          expected_revision: 0,
        },
      }),
    /CURRICULUM_REVISION_CONFLICT/
  );

  // 39.3.2 Lesson, Session, Assignment, Attendance
  const lesson = await slice1.publishLessonPlan({
    context: educatorCtx,
    lesson: {
      lesson_id: "les-bio-01",
      unit_id: "unit-bio-cells",
      course_code: "BIO-101",
      title: "Eukaryotic Organelles Lab Prep",
      objectives: ["Identify nucleus, mitochondria, and ribosomes"],
      resource_refs: ["oer://bio-101/cell-diagram-v1"],
    },
  });
  assert.equal(lesson.sync_status, "ACCEPTED");

  const session = await slice1.scheduleInstructionalSession({
    context: educatorCtx,
    session: {
      session_id: "sess-bio-01",
      lesson_id: "les-bio-01",
      cohort_id: "cohort-ss1-a",
      scheduled_date: "2026-12-14",
    },
  });
  assert.equal(session.sync_status, "ACCEPTED");

  const assignment = await slice1.publishAssignment({
    context: educatorCtx,
    assignment: {
      assignment_id: "asg-bio-01",
      lesson_id: "les-bio-01",
      title: "Organelle Function Concept Map",
      instructions_summary: "Draw and label 6 eukaryotic organelles with one physiological function each.",
      due_date: "2026-12-18",
    },
  });
  assert.equal(assignment.sync_status, "ACCEPTED");

  const mark = await slice1.recordAttendanceMark({
    context: educatorCtx,
    mark: {
      mark_id: "att-bio-01",
      session_id: "sess-bio-01",
      learner_ref: "learner:ada-01",
      status: "PRESENT",
    },
  });
  assert.equal(mark.sync_status, "ACCEPTED");
  slice1.close();

  // Reopen SQLite and verify tenant isolation
  const slice2 = createLearningAndTeachingSlice({ dbPath, ...env });
  const otherTenantProgress = slice2.listLearnerProgress({
    tenantId: "tenant-other-99",
    institutionId: "inst-lagos-01",
    learnerRef: "learner:ada-01",
  });
  assert.equal(otherTenantProgress.length, 0);
  slice2.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 39.3.3–39.3.6: Learner drafts, submissions, formative feedback, offline capture, low-data bounds, and cross-domain handoffs", async () => {
  const env = await buildLearningEnv({ permitUep: true });
  const slice = createLearningAndTeachingSlice({ dbPath: ":memory:", ...env });

  // Offline learner draft -> submitted iteration
  const draft = await slice.submitLearnerActivity({
    context: learnerCtx,
    mode: "OFFLINE",
    submission: {
      submission_id: "sub-ada-01",
      assignment_id: "asg-bio-01",
      learner_ref: "learner:ada-01",
      submission_state: "DRAFT",
      artifact_digest: "sha256:draft111",
      summary_notes: "Initial organelle sketch",
    },
  });
  assert.equal(draft.version, 1);
  assert.equal(draft.sync_status, "PROVISIONAL_OFFLINE");
  assert.equal(draft.official_grade_created, false);
  assert.equal(draft.authoritative_acceptance, false);

  const submitted = await slice.submitLearnerActivity({
    context: learnerCtx,
    mode: "OFFLINE",
    submission: {
      submission_id: "sub-ada-01",
      assignment_id: "asg-bio-01",
      learner_ref: "learner:ada-01",
      submission_state: "SUBMITTED",
      artifact_digest: "sha256:final222",
      summary_notes: "Completed concept map with energy conversion notes",
      expected_version: 1,
    },
  });
  assert.equal(submitted.version, 2);
  assert.equal(submitted.official_grade_created, false);

  // Formative educator feedback never grants official grade
  const feedback = await slice.recordEducatorFeedback({
    context: educatorCtx,
    mode: "ONLINE",
    feedback: {
      feedback_id: "fb-ada-01",
      submission_id: "sub-ada-01",
      learner_ref: "learner:ada-01",
      guidance_notes: "Strong explanation of mitochondrial ATP synthesis; expand on Golgi packaging.",
      mastery_signal: "PROFICIENT",
    },
  });
  assert.equal(feedback.official_grade_created, false);

  await slice.recordMasteryCheckpoint({
    context: learnerCtx,
    mode: "OFFLINE",
    checkpoint: {
      checkpoint_id: "chk-ada-bio-01",
      learner_ref: "learner:ada-01",
      lesson_id: "les-bio-01",
      mastery_score: 0.88,
    },
  });

  // Low-data bound enforcement (> 4KB rejected)
  await assert.rejects(
    () =>
      slice.publishLessonPlan({
        context: educatorCtx,
        lesson: {
          lesson_id: "les-oversized",
          course_code: "BIO-101",
          title: "Oversized Lesson",
          objectives: ["x".repeat(5000)],
        },
      }),
    /LOW_DATA_BOUND_EXCEEDED/
  );

  // Cross-domain governed handoff envelopes
  const assessmentEnvelope = slice.buildAssessmentHandoffEnvelope({
    tenantId: educatorCtx.tenant_id,
    institutionId: educatorCtx.institution_id,
    learnerRef: "learner:ada-01",
  });
  assert.equal(assessmentEnvelope.authoritative_grade_granted, false);
  assert.equal(assessmentEnvelope.requires_assessment_domain_moderation, true);
  assert.equal(assessmentEnvelope.activity_submissions.length, 1);
  assert.equal(assessmentEnvelope.mastery_checkpoints.length, 1);

  const familyDigest = slice.buildFamilyProgressDigest({
    tenantId: educatorCtx.tenant_id,
    institutionId: educatorCtx.institution_id,
    learnerRef: "learner:ada-01",
  });
  assert.equal(familyDigest.target_domain, "family_communication");
  assert.equal(familyDigest.formative_feedback.length, 1);

  slice.close();
});

test("Phase 39.3.5 & 39.3.6: Learning pathways, scoped catalog reads, and UEP authorization denial enforcement", async () => {
  const deniedEnv = await buildLearningEnv({ permitUep: false });
  const deniedSlice = createLearningAndTeachingSlice({ dbPath: ":memory:", ...deniedEnv });

  await assert.rejects(
    () =>
      deniedSlice.defineCurriculumUnit({
        context: educatorCtx,
        unit: {
          unit_id: "unit-denied-01",
          subject_code: "MTH-101",
          grade_band: "JSS3",
          title: "Denied Unit",
        },
      }),
    /UEP_AUTHORIZATION_DENIED/
  );
  deniedSlice.close();

  const allowedEnv = await buildLearningEnv({ permitUep: true });
  const slice = createLearningAndTeachingSlice({ dbPath: ":memory:", ...allowedEnv });

  await slice.defineCurriculumUnit({
    context: educatorCtx,
    unit: {
      unit_id: "unit-alg-01",
      subject_code: "MTH-101",
      grade_band: "SS1",
      title: "Linear Functions & Graphs",
      outcomes: ["Interpret slope and intercept"],
    },
  });

  const pathway = await slice.defineLearningPathway({
    context: educatorCtx,
    pathway: {
      pathway_id: "path-stem-foundations",
      title: "Foundational Quantitative Reasoning",
      unit_ids: ["unit-alg-01"],
    },
  });
  assert.equal(pathway.institutional_curriculum_approval, false);
  assert.equal(pathway.authoritative_acceptance, true);

  const units = slice.listCurriculumUnits({
    tenantId: educatorCtx.tenant_id,
    institutionId: educatorCtx.institution_id,
  });
  assert.equal(units.length, 1);
  assert.equal(units[0].outcomes[0], "Interpret slope and intercept");

  slice.close();
});
