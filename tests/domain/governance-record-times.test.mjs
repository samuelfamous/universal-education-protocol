import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
} from "../../src/domain/index.mjs";

// Item 65: institutional policy revisions and academic terms are timed by the
// server, and a policy cannot take effect before it was published. Before this
// item the caller chose published_at and effective_from freely, so a policy
// could be backdated to cover decisions already made under another one.

const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
const actor = { actor_ref: "admin-01", tenant_id: "t-1", institution_id: "inst-1", roles: ["INSTITUTION_ADMIN"] };
const scope = { actor, tenant_id: "t-1", institution_id: "inst-1" };

async function build() {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: permit });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: permit, requireVerifiedIdentity: false });
  const clock = { t: Date.parse("2031-03-01T08:00:00.000Z") };
  const slice = createIdentityAndInstitutionsSlice({ sharedServices, dataBoundary: platform.dataBoundary, now: () => clock.t });
  for (const [target_actor_id, role] of [["p-1", "PRINCIPAL"], ["p-2", "GOVERNOR"]]) {
    await slice.registerMembership({ ...scope, target_actor_id, role });
  }
  return { slice, clock };
}

const approvers = { policy_key: "governance.policy_approvers", revision: 1, quorum_approvals: ["p-1", "p-2"], rules: { approver_roles: ["PRINCIPAL", "GOVERNOR"], safeguarding_lead_roles: ["GOVERNOR"] } };

test("a caller cannot choose a policy's publication time", async () => {
  const { slice } = await build();
  await assert.rejects(slice.publishPolicyRevision({ ...scope, ...approvers, published_at: "2020-01-01T00:00:00Z" }), /CALLER_TIMESTAMP_REFUSED/);
});

test("a policy cannot take effect before it was published", async () => {
  const { slice } = await build();
  await assert.rejects(slice.publishPolicyRevision({ ...scope, ...approvers, effective_from: "2031-02-01T00:00:00Z" }), /POLICY_RETROACTIVE_EFFECT_FORBIDDEN/);
  const later = await slice.publishPolicyRevision({ ...scope, ...approvers, effective_from: "2031-04-01T00:00:00Z" });
  assert.equal(later.policy.revision, 1);
});

test("the publication time is the slice's clock and is the default effective date", async () => {
  const { slice, clock } = await build();
  clock.t = Date.parse("2031-03-02T09:00:00.000Z");
  await slice.publishPolicyRevision({ ...scope, ...approvers });
  const active = await slice.getActivePolicyRevision({ ...scope, policy_key: "governance.policy_approvers", as_of: "2031-03-02T09:00:00.000Z" });
  assert.equal(active.found, true);
  assert.equal(active.policy.effective_from, "2031-03-02T09:00:00.000Z");
  const before = await slice.getActivePolicyRevision({ ...scope, policy_key: "governance.policy_approvers", as_of: "2031-03-02T08:59:59.000Z" });
  assert.equal(before.found, false);
});

test("a caller cannot choose an academic term's update time", async () => {
  const { slice } = await build();
  await assert.rejects(
    slice.configureAcademicTerm({ ...scope, term_id: "T1", label: "Term 1", starts_on: "2031-01-10", ends_on: "2031-04-01", updated_at: "2020-01-01T00:00:00Z" }),
    /CALLER_TIMESTAMP_REFUSED/
  );
});
