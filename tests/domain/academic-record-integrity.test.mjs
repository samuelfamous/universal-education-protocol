import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createAssessmentAndRecordsSlice,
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
  return createAssessmentAndRecordsSlice({ sharedServices, dataBoundary: platform.dataBoundary });
}

const educator = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:educator-01", actor_type: "HUMAN" };
const registrar = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:registrar-01", actor_type: "HUMAN" };
const evaluation = { evaluation_id: "ev-1", learner_ref: "learner:ada", course_code: "BIO-101", score: 70, max_score: 100 };

async function approvedEntry(slice) {
  await slice.recordAssessmentEvaluation({ context: educator, evaluation });
  await slice.approveAssessmentResult({ context: registrar, evaluationId: "ev-1" });
  await slice.appendTranscriptEntry({
    context: registrar,
    entry: { entry_id: "tr-1", learner_ref: "learner:ada", term_id: "2026-T1", course_code: "BIO-101", source_evaluation_id: "ev-1", grade: "B", credits: 4 },
  });
}

test("an approved result cannot be approved again or re-stamped", async () => {
  const slice = await buildSlice();
  await slice.recordAssessmentEvaluation({ context: educator, evaluation });
  const first = await slice.approveAssessmentResult({ context: registrar, evaluationId: "ev-1" });
  await assert.rejects(
    () => slice.approveAssessmentResult({ context: { ...registrar, actor_ref: "actor:other" }, evaluationId: "ev-1" }),
    /RESULT_ALREADY_APPROVED/
  );
  assert.equal(first.approved_by, "actor:registrar-01");
});

test("an approval bound to a revision is refused once the score has changed", async () => {
  const slice = await buildSlice();
  await slice.recordAssessmentEvaluation({ context: educator, evaluation });
  await slice.recordAssessmentEvaluation({ context: educator, evaluation: { ...evaluation, score: 95, expected_revision: 1 } });
  await assert.rejects(
    () => slice.approveAssessmentResult({ context: registrar, evaluationId: "ev-1", expectedRevision: 1 }),
    /ASSESSMENT_REVISION_CONFLICT/
  );
  const ok = await slice.approveAssessmentResult({ context: registrar, evaluationId: "ev-1", expectedRevision: 2 });
  assert.equal(ok.score, 95);
});

test("a failed transcript correction leaves the original entry active", async () => {
  const slice = await buildSlice();
  await approvedEntry(slice);
  // Reusing an existing entry id makes the replacement insert fail.
  await assert.rejects(() =>
    slice.correctTranscriptEntry({
      context: registrar,
      correction: { new_entry_id: "tr-1", supersedes_entry_id: "tr-1", grade: "A", reason: "Appeal upheld" },
    })
  );
  const transcript = slice.getTranscript({ tenantId: "t-1", institutionId: "inst-1", learnerRef: "learner:ada" });
  assert.equal(transcript.length, 1);
  assert.equal(transcript[0].entry_id, "tr-1");
  assert.equal(transcript[0].grade, "B");
});

test("unauthorized callers learn nothing about which records exist", async () => {
  const slice = await buildSlice({ permit: (a) => a !== "assessment.approve_result" && a !== "records.correct_transcript" });
  await assert.rejects(
    () => slice.approveAssessmentResult({ context: registrar, evaluationId: "does-not-exist" }),
    /UEP_AUTHORIZATION_DENIED/
  );
  await assert.rejects(
    () =>
      slice.correctTranscriptEntry({
        context: registrar,
        correction: { new_entry_id: "tr-2", supersedes_entry_id: "does-not-exist", grade: "A", reason: "x" },
      }),
    /UEP_AUTHORIZATION_DENIED/
  );
});

test("correction credits must be a non-negative number", async () => {
  const slice = await buildSlice();
  await approvedEntry(slice);
  await assert.rejects(
    () =>
      slice.correctTranscriptEntry({
        context: registrar,
        correction: { new_entry_id: "tr-2", supersedes_entry_id: "tr-1", grade: "A", credits: -4, reason: "x" },
      }),
    /INVALID_FIELD/
  );
});
