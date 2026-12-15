import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createAssessmentAndRecordsSlice,
} from "../../src/domain/index.mjs";

// Item 62: authoritative academic records (assessment definitions, submissions,
// grades, transcript entries and corrections, credentials) are timed by the
// server. Before this item the caller's time was stored, so a late submission
// could be recorded as on time and a transcript entry or credential backdated.

async function build() {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  const clock = { t: Date.parse("2031-03-01T08:00:00.000Z") };
  const slice = createAssessmentAndRecordsSlice({ sharedServices, dataBoundary: platform.dataBoundary, offlineBridge: { async captureOfflineCommand() { return { local_action_id: "l-1" }; } }, now: () => clock.t });
  return { slice, clock };
}

const educator = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:educator-01", actor_type: "HUMAN" };
const registrar = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:registrar-01", actor_type: "HUMAN" };
const past = "2020-01-01T00:00:00Z";
const evaluation = { evaluation_id: "ev-1", learner_ref: "learner:ada", course_code: "BIO-101", score: 70, max_score: 100 };
const entry = { entry_id: "tr-1", learner_ref: "learner:ada", term_id: "2026-T1", course_code: "BIO-101", source_evaluation_id: "ev-1", grade: "B", credits: 4 };
const attempt = { attempt_id: "at-1", assessment_id: "asm-1", learner_ref: "learner:ada", artifact_digest: "sha256:abc" };

test("every online academic write refuses a caller-supplied time", async () => {
  const { slice } = await build();
  const cases = [
    () => slice.defineAssessment({ context: educator, assessment: { assessment_id: "asm-1", course_code: "BIO-101", title: "Mid", max_score: 100, updated_at: past } }),
    () => slice.submitAssessmentAttempt({ context: educator, attempt: { ...attempt, submitted_at: past } }),
    () => slice.recordAssessmentEvaluation({ context: educator, evaluation: { ...evaluation, graded_at: past } }),
    () => slice.appendTranscriptEntry({ context: registrar, entry: { ...entry, recorded_at: past } }),
    () => slice.correctTranscriptEntry({ context: registrar, correction: { entry_id: "tr-2", supersedes_entry_id: "tr-1", grade: "A", reason: "Remark", recorded_at: past } }),
    () => slice.issueCredential({ context: registrar, credential: { credential_id: "c-1", learner_ref: "learner:ada", credential_type: "CERT", issued_at: past } }),
  ];
  for (const call of cases) await assert.rejects(call(), /CALLER_TIMESTAMP_REFUSED/);
});

test("a transcript entry carries the slice's clock", async () => {
  const { slice, clock } = await build();
  await slice.recordAssessmentEvaluation({ context: educator, evaluation });
  await slice.approveAssessmentResult({ context: registrar, evaluationId: "ev-1" });
  clock.t = Date.parse("2031-03-02T10:00:00.000Z");
  await slice.appendTranscriptEntry({ context: registrar, entry });
  const rows = await slice.getTranscript({ context: registrar, learnerRef: "learner:ada" });
  assert.equal(rows[0].recorded_at, "2031-03-02T10:00:00.000Z");
});

test("an offline submission may carry the device's time, stays provisional, and must be a real time", async () => {
  const { slice } = await build();
  const res = await slice.submitAssessmentAttempt({ context: educator, attempt: { ...attempt, submitted_at: "2031-02-28T07:30:00Z" }, mode: "OFFLINE" });
  assert.equal(res.sync_status, "PROVISIONAL_OFFLINE");
  assert.equal(res.authoritative_acceptance, false);
  await assert.rejects(
    slice.submitAssessmentAttempt({ context: educator, attempt: { ...attempt, attempt_id: "at-2", submitted_at: "yesterday" }, mode: "OFFLINE" }),
    /INVALID_SLICE_INPUT/
  );
});
