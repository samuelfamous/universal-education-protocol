import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createAssessmentAndRecordsSlice,
  createLearningAndTeachingSlice,
} from "../../src/domain/index.mjs";

// Item 67: grades, assessment definitions, submissions, curriculum units and
// mastery checkpoints check their revision before an authorization await and
// wrote after it. Two concurrent writes at the same revision both passed the
// check and the second silently replaced the first.

async function build() {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  return {
    records: createAssessmentAndRecordsSlice({ sharedServices, dataBoundary: platform.dataBoundary }),
    teaching: createLearningAndTeachingSlice({ sharedServices, dataBoundary: platform.dataBoundary }),
  };
}

const educator = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:educator-01", actor_type: "HUMAN" };
const educator2 = { ...educator, actor_ref: "actor:educator-02" };
const registrar = { ...educator, actor_ref: "actor:registrar-01" };
const evaluation = { evaluation_id: "ev-1", learner_ref: "learner:ada", course_code: "BIO-101", score: 70, max_score: 100 };

function oneWins(results, code) {
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, "exactly one write lands");
  assert.match(String(results.find((r) => r.status === "rejected").reason), code);
}

test("two markers changing the same grade at the same revision: one wins, one is told", async () => {
  const { records } = await build();
  await records.recordAssessmentEvaluation({ context: educator, evaluation });
  const results = await Promise.allSettled([
    records.recordAssessmentEvaluation({ context: educator, evaluation: { ...evaluation, score: 80, expected_revision: 1 } }),
    records.recordAssessmentEvaluation({ context: educator2, evaluation: { ...evaluation, score: 40, expected_revision: 1 } }),
  ]);
  oneWins(results, /ASSESSMENT_REVISION_CONFLICT/);
});

test("two first grades for the same evaluation id: one wins", async () => {
  const { records } = await build();
  const results = await Promise.allSettled([
    records.recordAssessmentEvaluation({ context: educator, evaluation }),
    records.recordAssessmentEvaluation({ context: educator2, evaluation: { ...evaluation, score: 10 } }),
  ]);
  oneWins(results, /ASSESSMENT_REVISION_CONFLICT/);
});

test("a grade change racing an approval cannot alter the approved result", async () => {
  const { records } = await build();
  await records.recordAssessmentEvaluation({ context: educator, evaluation });
  const [change, approval] = await Promise.allSettled([
    records.recordAssessmentEvaluation({ context: educator, evaluation: { ...evaluation, score: 99, expected_revision: 1 } }),
    records.approveAssessmentResult({ context: registrar, evaluationId: "ev-1", expectedRevision: 1 }),
  ]);
  if (approval.status === "fulfilled") {
    assert.equal(change.status, "rejected");
    assert.equal(approval.value.score, 70);
  } else {
    assert.equal(change.status, "fulfilled");
  }
});

test("two assessment definition edits at the same version: one wins", async () => {
  const { records } = await build();
  const def = { assessment_id: "asm-1", course_code: "BIO-101", title: "Mid", max_score: 100 };
  await records.defineAssessment({ context: educator, assessment: def });
  const results = await Promise.allSettled([
    records.defineAssessment({ context: educator, assessment: { ...def, title: "A", expected_version: 1 } }),
    records.defineAssessment({ context: educator2, assessment: { ...def, title: "B", expected_version: 1 } }),
  ]);
  oneWins(results, /ASSESSMENT_DEFINITION_CONFLICT/);
});

test("two submissions of the same work at the same version: one wins", async () => {
  const { teaching } = await build();
  const learner = { ...educator, actor_ref: "learner:ada" };
  const sub = { submission_id: "sub-1", assignment_id: "as-1", learner_ref: "learner:ada", artifact_digest: "sha256:a" };
  const results = await Promise.allSettled([
    teaching.submitLearnerActivity({ context: learner, submission: sub }),
    teaching.submitLearnerActivity({ context: learner, submission: { ...sub, artifact_digest: "sha256:b" } }),
  ]);
  oneWins(results, /SUBMISSION_VERSION_CONFLICT/);
});

test("two curriculum unit edits and two mastery checkpoints at the same revision: one of each wins", async () => {
  const { teaching } = await build();
  const unit = { unit_id: "u-1", subject_code: "BIO", grade_band: "G7", title: "Cells" };
  const units = await Promise.allSettled([
    teaching.defineCurriculumUnit({ context: educator, unit }),
    teaching.defineCurriculumUnit({ context: educator2, unit: { ...unit, title: "Cells and tissues" } }),
  ]);
  oneWins(units, /CURRICULUM_REVISION_CONFLICT/);
  const checkpoint = { checkpoint_id: "cp-1", learner_ref: "learner:ada", lesson_id: "l-1", mastery_score: 0.5 };
  const checkpoints = await Promise.allSettled([
    teaching.recordMasteryCheckpoint({ context: educator, checkpoint }),
    teaching.recordMasteryCheckpoint({ context: educator2, checkpoint: { ...checkpoint, mastery_score: 0.9 } }),
  ]);
  oneWins(checkpoints, /MASTERY_REVISION_CONFLICT/);
});
