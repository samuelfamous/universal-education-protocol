import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
  createAssessmentAndRecordsSlice,
  MEMBERSHIP_STATUS,
} from "../../src/domain/index.mjs";

async function buildEnv() {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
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

const actor = { actor_ref: "admin-01", tenant_id: "t-1", institution_id: "inst-1" };
const scope = { actor, tenant_id: "t-1", institution_id: "inst-1", target_actor_id: "teacher-07" };

test("the five membership statuses are defined", () => {
  assert.deepEqual(Object.keys(MEMBERSHIP_STATUS), ["INVITED", "ACTIVE", "SUSPENDED", "ENDED", "REVOKED"]);
});

test("invite, activate, suspend, reinstate and end follow the lifecycle and keep history", async () => {
  const slice = createIdentityAndInstitutionsSlice(await buildEnv());
  await slice.registerMembership({ ...scope, role: "EDUCATOR", status: "INVITED" });
  await slice.registerMembership({ ...scope, role: "EDUCATOR", status: "ACTIVE" });
  await assert.rejects(() => slice.suspendMembership({ ...scope }), /reason/);
  await slice.suspendMembership({ ...scope, reason: "Pending investigation" });
  await slice.reinstateMembership({ ...scope, reason: "Cleared" });
  const ended = await slice.endMembership({ ...scope, reason: "Contract finished" });
  assert.equal(ended.membership.status, "ENDED");
  const history = await slice.listMembershipHistory({ ...scope });
  assert.deepEqual(history.map((h) => h.status), ["INVITED", "ACTIVE", "SUSPENDED", "ACTIVE", "ENDED"]);
  assert.equal(history[2].reason, "Pending investigation");
});

test("an ended member can be re-admitted, a revoked member cannot", async () => {
  const slice = createIdentityAndInstitutionsSlice(await buildEnv());
  await slice.registerMembership({ ...scope, role: "EDUCATOR" });
  await slice.endMembership({ ...scope, reason: "Moved away" });
  const back = await slice.registerMembership({ ...scope, role: "EDUCATOR" });
  assert.equal(back.membership.status, "ACTIVE");
  await slice.revokeMembership({ ...scope, reason: "Misconduct" });
  await assert.rejects(() => slice.registerMembership({ ...scope, role: "EDUCATOR" }), /MEMBERSHIP_TRANSITION_FORBIDDEN/);
  await assert.rejects(() => slice.reinstateMembership({ ...scope, reason: "x" }), /MEMBERSHIP_TRANSITION_FORBIDDEN/);
});

test("invalid statuses and transitions are refused", async () => {
  const slice = createIdentityAndInstitutionsSlice(await buildEnv());
  await assert.rejects(() => slice.registerMembership({ ...scope, role: "EDUCATOR", status: "SUSPENDED" }), /INVALID_SLICE_INPUT/);
  await slice.registerMembership({ ...scope, role: "EDUCATOR", status: "INVITED" });
  await assert.rejects(() => slice.suspendMembership({ ...scope, reason: "x" }), /MEMBERSHIP_TRANSITION_FORBIDDEN/);
  await assert.rejects(() => slice.suspendMembership({ ...scope, reason: "x", mode: "OFFLINE" }), /OFFLINE_MEMBERSHIP_CHANGE_FORBIDDEN/);
});

test("a suspended member cannot approve institutional policy", async () => {
  const slice = createIdentityAndInstitutionsSlice(await buildEnv());
  for (const [id, role] of [["p-1", "PRINCIPAL"], ["p-2", "GOVERNOR"]]) {
    await slice.registerMembership({ ...scope, target_actor_id: id, role });
  }
  await slice.suspendMembership({ ...scope, target_actor_id: "p-2", reason: "Leave" });
  await assert.rejects(
    () =>
      slice.publishPolicyRevision({
        actor, tenant_id: "t-1", institution_id: "inst-1", policy_key: "governance.policy_approvers", revision: 1,
        quorum_approvals: ["p-1", "p-2"], rules: { approver_roles: ["PRINCIPAL", "GOVERNOR"] },
      }),
    /GOVERNANCE_APPROVER_NOT_ACTIVE_MEMBER/
  );
});

test("the teacher who graded a result cannot approve it; a second person can", async () => {
  const records = createAssessmentAndRecordsSlice(await buildEnv());
  const teacher = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:teacher-01", actor_type: "HUMAN" };
  await records.recordAssessmentEvaluation({ context: teacher, evaluation: { evaluation_id: "ev-1", learner_ref: "l-1", course_code: "C-1", score: 70, max_score: 100 } });
  await assert.rejects(() => records.approveAssessmentResult({ context: teacher, evaluationId: "ev-1" }), /RESULT_SELF_APPROVAL_FORBIDDEN/);
  const ok = await records.approveAssessmentResult({ context: { ...teacher, actor_ref: "actor:head-of-dept" }, evaluationId: "ev-1" });
  assert.equal(ok.approved_by, "actor:head-of-dept");
});
