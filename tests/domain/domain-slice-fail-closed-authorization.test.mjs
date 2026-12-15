import test from "node:test";
import assert from "node:assert/strict";
import {
  createWave1SchoolOperationsSlice,
  createWave2AcademicFinanceCollabSlice,
  createWave3AiAndIntegrationsSlice,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
  createSafeguardingAndTransportationSlice,
} from "../../src/domain/index.mjs";

const ctx = Object.freeze({ tenant_id: "tenant-a", institution_id: "institution-a", actor_ref: "actor:educator-01" });

const permissiveBoundary = Object.freeze({
  async guardWrite() { return { permitted: true }; },
  async guardRead() { return { permitted: true }; },
});

function recordingService(response) {
  const calls = [];
  return {
    calls,
    sharedServices: {
      authorization: {
        async authorizeOperation(request) {
          calls.push(request);
          return typeof response === "function" ? response(request) : response;
        },
      },
    },
  };
}

// Each case performs one protected write on a slice built with the given shared services.
const CASES = [
  {
    name: "wave1 school operations",
    build: (sharedServices) => createWave1SchoolOperationsSlice({ sharedServices }),
    write: (slice, context) => slice.registerContentBundle({
      context,
      bundle: { bundle_id: "bnd-1", subject_code: "MTH-101", content_digest: "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", size_bytes: 3 },
    }),
  },
  {
    name: "wave2 academic finance collaboration",
    build: (sharedServices) => createWave2AcademicFinanceCollabSlice({ sharedServices }),
    write: (slice, context) => slice.recordLabObservation({
      context,
      observation: { lab_session_id: "lab-1", learner_ref: "learner:1", safety_cleared: true, notes: "ok" },
    }),
  },
  {
    name: "wave3 AI and integrations",
    build: (sharedServices) => createWave3AiAndIntegrationsSlice({ sharedServices }),
    write: (slice, context) => slice.recordAiInteraction({
      context,
      interaction: {
        session_id: "ai-1",
        actor_role: "LEARNER",
        interaction_type: "TUTORING_HINT",
        prompt_digest: "sha256:p",
        guidance_summary: "Try factoring first.",
      },
    }),
  },
  {
    name: "learning and teaching",
    build: (sharedServices) => createLearningAndTeachingSlice({ sharedServices, dataBoundary: permissiveBoundary }),
    write: (slice, context) => slice.defineCurriculumUnit({
      context,
      unit: { unit_id: "unit-1", subject_code: "STEM-101", title: "Inquiry", grade_band: "GRADE_9_10", status: "PUBLISHED" },
    }),
  },
  {
    name: "assessment and records",
    build: (sharedServices) => createAssessmentAndRecordsSlice({ sharedServices: sharedServices ?? {}, dataBoundary: permissiveBoundary }),
    write: (slice, context) => slice.defineAssessment({
      context,
      assessment: {
        assessment_id: "asm-1",
        course_code: "BIO-101",
        unit_id: "unit-1",
        pathway_id: "path-1",
        title: "Midterm",
        max_score: 100,
        rubric_criteria: [{ criterion_id: "c1", label: "Structure", max_points: 100 }],
      },
    }),
  },
  {
    name: "safeguarding and transportation",
    build: (sharedServices) => createSafeguardingAndTransportationSlice({ sharedServices: sharedServices ?? {}, dataBoundary: permissiveBoundary }),
    write: (slice, context) => slice.registerAuthorizedGuardian({
      context,
      custody: { custody_id: "cust-1", learner_ref: "learner:1", guardian_ref: "guardian:1", relationship: "MOTHER" },
    }),
  },
];

for (const c of CASES) {
  test(`${c.name}: missing authorization service denies the write`, async () => {
    const slice = c.build(null);
    await assert.rejects(() => c.write(slice, ctx), /UEP_AUTHORIZATION_DENIED.*AUTHORIZATION_SERVICE_UNAVAILABLE/);
  });

  test(`${c.name}: malformed or non-permit decisions deny the write`, async () => {
    for (const response of [undefined, null, {}, { permitted: "true" }, { permitted: 1 }, { permitted: false }]) {
      const { sharedServices } = recordingService(response);
      const slice = c.build(sharedServices);
      await assert.rejects(() => c.write(slice, ctx), /UEP_AUTHORIZATION_DENIED/, `response ${JSON.stringify(response)}`);
    }
  });

  test(`${c.name}: explicitly unauthenticated caller is denied without consulting the service`, async () => {
    const { sharedServices, calls } = recordingService({ permitted: true, decision: "PERMIT" });
    const slice = c.build(sharedServices);
    await assert.rejects(() => c.write(slice, { ...ctx, authenticated: false }), /UEP_AUTHORIZATION_DENIED.*UNAUTHENTICATED/);
    assert.equal(calls.length, 0);
  });

  test(`${c.name}: omitted roles are not replaced with privileged defaults`, async () => {
    const { sharedServices, calls } = recordingService({ permitted: false, reason: "probe" });
    const slice = c.build(sharedServices);
    await assert.rejects(() => c.write(slice, ctx), /UEP_AUTHORIZATION_DENIED/);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].actor_context.roles, []);
  });
}
