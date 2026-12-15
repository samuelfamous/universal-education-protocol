import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
  createSafeguardingAndTransportationSlice,
  createWave2AcademicFinanceCollabSlice,
} from "../../src/domain/index.mjs";
import { isAutomatedActor, assertHumanAuthority } from "../../src/authorization/human-authority.mjs";
import { createOfflineConflictRegistry, OFFLINE_CONFLICT_CLASSIFICATION, CONFLICT_RESOLUTION_DISPOSITION } from "../../src/offline/synchronization-conflict-assurance.mjs";

// Stage 8.4 (item 32): AI and other automated actors never make a decision that
// needs human or institutional authority, whichever way they identify themselves.

const AUTOMATED = [
  { actor_ref: "ai:tutor-model" },
  { actor_ref: "model:grader-v2" },
  { actor_ref: "bot:helper" },
  { actor_ref: "extension:acme#inst-1" },
  { actor_ref: "service:sync-worker" },
  { actor_ref: "system:scheduler" },
  { actor_ref: "staff:looks-human", actor_type: "AI" },
  { actor_ref: "staff:looks-human", actor_type: "EXTENSION" },
];

test("one shared definition recognises every kind of automated actor", () => {
  for (const actor of AUTOMATED) assert.equal(isAutomatedActor(actor), true, JSON.stringify(actor));
  for (const ref of ["ai:x", "Model:x", "EXTENSION:x", "auto:x"]) assert.equal(isAutomatedActor(ref), true, ref);
  for (const human of [{ actor_ref: "staff:teacher-1" }, { actor_id: "actor-admin" }, { actor_ref: "staff:x", actor_type: "HUMAN" }, "staff:dsl"]) {
    assert.equal(isAutomatedActor(human), false, JSON.stringify(human));
  }
  assert.throws(() => assertHumanAuthority({ actor_ref: "ai:x" }, "demo.action"), /HUMAN_AUTHORITY_REQUIRED: .*demo.action/);
});

async function env() {
  const decide = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: decide,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide });
  return { sharedServices, dataBoundary: platform.dataBoundary };
}

const scope = { tenant_id: "t1", institution_id: "i1" };

test("access, membership and policy decisions refuse automated actors", async () => {
  const identity = createIdentityAndInstitutionsSlice(await env());
  for (const a of AUTOMATED) {
    const actor = { ...a, ...scope, authenticated: true };
    await assert.rejects(identity.registerMembership({ actor, ...scope, target_actor_id: "learner-1", role: "LEARNER" }), /HUMAN_AUTHORITY_REQUIRED/, JSON.stringify(a));
    await assert.rejects(identity.revokeMembership({ actor, ...scope, target_actor_id: "learner-1", reason: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
    await assert.rejects(identity.suspendMembership({ actor, ...scope, target_actor_id: "learner-1", reason: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
    await assert.rejects(
      identity.publishPolicyRevision({ actor, ...scope, policy_key: "p", revision: 1, quorum_approvals: ["staff:a", "staff:b"], rules: {} }),
      /HUMAN_AUTHORITY_REQUIRED/
    );
  }
  const human = { actor_ref: "staff:principal", ...scope, authenticated: true };
  await assert.rejects(
    identity.publishPolicyRevision({ actor: human, ...scope, policy_key: "p", revision: 1, quorum_approvals: ["staff:a", "ai:assistant"], rules: {} }),
    /GOVERNANCE_APPROVER_NOT_HUMAN: ai:assistant/
  );
});

test("attendance corrections and fee schedules refuse automated actors", async () => {
  const e = await env();
  const learning = createLearningAndTeachingSlice(e);
  const finance = createWave2AcademicFinanceCollabSlice(e);
  for (const a of AUTOMATED) {
    const context = { ...a, ...scope };
    await assert.rejects(
      learning.correctAttendanceMark({ context, correction: { mark_id: "m1", expected_status: "ABSENT", status: "PRESENT", reason: "x" } }),
      /HUMAN_AUTHORITY_REQUIRED/, JSON.stringify(a)
    );
    await assert.rejects(
      finance.configureLearnerFeeSchedule({ context, schedule: { learner_ref: "l1", currency: "NGN", assessed_minor: 1000 } }),
      /HUMAN_AUTHORITY_REQUIRED/
    );
  }
});

test("grades, transcripts, credentials and safeguarding refuse extensions and services too", async () => {
  const e = await env();
  const records = createAssessmentAndRecordsSlice(e);
  const safeguarding = createSafeguardingAndTransportationSlice(e);
  for (const a of [{ actor_ref: "extension:acme#inst-1" }, { actor_ref: "service:sync" }, { actor_ref: "system:batch" }]) {
    const context = { ...a, ...scope };
    await assert.rejects(records.approveAssessmentResult({ context, resultId: "r1" }), /AI_ACADEMIC_DECISION_FORBIDDEN/, JSON.stringify(a));
    await assert.rejects(records.issueCredential({ context, credential: { credential_id: "c1", learner_ref: "l1" } }), /AI_ACADEMIC_DECISION_FORBIDDEN/);
    await assert.rejects(safeguarding.clearWelfareHold({ context, holdId: "h1", reviewerIds: ["staff:a", "staff:b"] }), /AI_SAFEGUARDING_DECISION_FORBIDDEN/);
    await assert.rejects(safeguarding.reviewCaseClosure({ context, caseId: "c1", approve: true, note: "ok" }), /AI_SAFEGUARDING_DECISION_FORBIDDEN/);
  }
});

test("quarantined offline conflicts are released only by a person, including when the actor is an AI model", () => {
  const registry = createOfflineConflictRegistry();
  const localScope = { tenant_id: "t1", institution_id: "i1", device_id: "d1" };
  registry.recordConflict({
    conflict_id: "c1",
    localScope,
    action: { action_id: "a1", event_id: "e1", idempotency_key: "k1", payload_digest: "d", payload: {} },
    classification: OFFLINE_CONFLICT_CLASSIFICATION.DUPLICATE_IDENTITY,
    reason: "Duplicate submission.",
  });
  for (const ref of ["ai:triage", "model:resolver", "extension:acme#1", "service:sync"]) {
    assert.throws(
      () => registry.resolveConflict({ conflict_id: "c1", localScope, reviewer_actor_ref: ref, reviewer_role: "registrar", disposition: CONFLICT_RESOLUTION_DISPOSITION.ACCEPT_SERVER_CANONICAL, rationale: "x" }),
      /human reviewer required/,
      ref
    );
  }
  const resolved = registry.resolveConflict({ conflict_id: "c1", localScope, reviewer_actor_ref: "staff:registrar", reviewer_role: "registrar", disposition: CONFLICT_RESOLUTION_DISPOSITION.ACCEPT_SERVER_CANONICAL, rationale: "Server copy is canonical." });
  assert.ok(resolved);
});
