import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
} from "../../src/domain/index.mjs";

// Item 97: in recorded mode, a policy revision is published only with
// approvals that the approvers recorded themselves, for the same policy key,
// revision and rules. Before this item the publisher typed in the approvers'
// names, and nothing showed that those people had approved.

const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
const at = (actor_ref) => ({ actor_ref, tenant_id: "t-1", institution_id: "inst-1", roles: ["STAFF"] });
const scopeAs = (actor_ref) => ({ actor: at(actor_ref), tenant_id: "t-1", institution_id: "inst-1" });
const admin = scopeAs("admin-01");
const approverRules = { approver_roles: ["PRINCIPAL", "GOVERNOR"], safeguarding_lead_roles: ["GOVERNOR"] };
const approvers = { policy_key: "governance.policy_approvers", revision: 1, rules: approverRules };

async function build({ recorded = true } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: permit });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: permit, requireVerifiedIdentity: false });
  const slice = createIdentityAndInstitutionsSlice({ sharedServices, dataBoundary: platform.dataBoundary, requireRecordedPolicyApprovals: recorded });
  for (const [target_actor_id, role] of [["p-1", "PRINCIPAL"], ["p-2", "GOVERNOR"], ["clerk-1", "CLERK"]]) {
    await slice.registerMembership({ ...admin, target_actor_id, role });
  }
  return slice;
}

test("approvals recorded by the approvers themselves publish the revision", async () => {
  const slice = await build();
  await slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers });
  await slice.recordPolicyApproval({ ...scopeAs("p-2"), ...approvers });
  const published = await slice.publishPolicyRevision({ ...admin, ...approvers });
  assert.equal(published.authoritative_acceptance ?? true, true);
  const active = await slice.getActivePolicyRevision({ ...admin, policy_key: "governance.policy_approvers" });
  assert.equal(active.found, true);
  assert.deepEqual(JSON.parse(active.policy.quorum_approvals_json ?? JSON.stringify(active.policy.quorum_approvals)), ["p-1", "p-2"]);
});

test("a publisher cannot name approvers; approvals must be recorded", async () => {
  const slice = await build();
  await assert.rejects(slice.publishPolicyRevision({ ...admin, ...approvers, quorum_approvals: ["p-1", "p-2"] }), /POLICY_APPROVALS_MUST_BE_RECORDED/);
  await assert.rejects(slice.publishPolicyRevision({ ...admin, ...approvers }), /GOVERNANCE_QUORUM_REQUIRED/);
});

test("an approval of different rules or another revision does not count", async () => {
  const slice = await build();
  await slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers });
  await slice.recordPolicyApproval({ ...scopeAs("p-2"), ...approvers, rules: { ...approverRules, approver_roles: ["PRINCIPAL", "GOVERNOR", "CLERK"] } });
  await assert.rejects(slice.publishPolicyRevision({ ...admin, ...approvers }), /GOVERNANCE_QUORUM_REQUIRED/);
  await slice.recordPolicyApproval({ ...scopeAs("p-2"), ...approvers, revision: 2 });
  await assert.rejects(slice.publishPolicyRevision({ ...admin, ...approvers }), /GOVERNANCE_QUORUM_REQUIRED/);
});

test("the same rules in a different key order are the same approval", async () => {
  const slice = await build();
  await slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers });
  await slice.recordPolicyApproval({ ...scopeAs("p-2"), ...approvers, rules: { safeguarding_lead_roles: ["GOVERNOR"], approver_roles: ["PRINCIPAL", "GOVERNOR"] } });
  await slice.publishPolicyRevision({ ...admin, ...approvers });
});

test("the publisher's own approval does not count, and an approver cannot change what they approved", async () => {
  const slice = await build();
  await slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers });
  await slice.recordPolicyApproval({ ...scopeAs("p-2"), ...approvers });
  await assert.rejects(slice.publishPolicyRevision({ ...scopeAs("p-1"), ...approvers }), /GOVERNANCE_SELF_APPROVAL_FORBIDDEN/);
  const replay = await slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers });
  assert.equal(replay.replayed, true);
  await assert.rejects(slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers, rules: { other: true } }), /POLICY_APPROVAL_CONFLICT/);
  await assert.rejects(slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers, approved_at: "2020-01-01T00:00:00Z" }), /CALLER_TIMESTAMP_REFUSED/);
});

test("recorded approvals from members without a permitted role do not make a quorum", async () => {
  const slice = await build();
  await slice.recordPolicyApproval({ ...scopeAs("p-1"), ...approvers });
  await slice.recordPolicyApproval({ ...scopeAs("p-2"), ...approvers });
  await slice.publishPolicyRevision({ ...admin, ...approvers });
  const attendance = { policy_key: "attendance.rules", revision: 1, rules: { mode: "x" } };
  await slice.recordPolicyApproval({ ...scopeAs("p-1"), ...attendance });
  await slice.recordPolicyApproval({ ...scopeAs("clerk-1"), ...attendance });
  await assert.rejects(slice.publishPolicyRevision({ ...admin, ...attendance }), /GOVERNANCE_APPROVER_ROLE_NOT_PERMITTED/);
});

test("without recorded mode the slice behaves as before", async () => {
  const slice = await build({ recorded: false });
  await slice.publishPolicyRevision({ ...admin, ...approvers, quorum_approvals: ["p-1", "p-2"] });
});
