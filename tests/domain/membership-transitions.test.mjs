import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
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
  return createIdentityAndInstitutionsSlice({ sharedServices, dataBoundary: platform.dataBoundary });
}

const actor = { actor_ref: "admin-01", tenant_id: "t-1", institution_id: "inst-1", roles: ["INSTITUTION_ADMIN"] };
const scope = { actor, tenant_id: "t-1", institution_id: "inst-1" };

test("every membership change is recorded with what it was before and who changed it", async () => {
  const slice = await buildSlice();
  await slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "EDUCATOR", occurred_at: "2026-09-01T00:00:00Z" });
  await slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "HEAD_OF_DEPARTMENT", occurred_at: "2026-10-01T00:00:00Z" });
  const history = await slice.listMembershipHistory({ ...scope, target_actor_id: "teacher-07" });
  assert.equal(history.length, 2);
  assert.equal(history[0].change_type, "REGISTERED");
  assert.equal(history[0].previous_role, null);
  assert.equal(history[1].change_type, "UPDATED");
  assert.equal(history[1].previous_role, "EDUCATOR");
  assert.equal(history[1].role, "HEAD_OF_DEPARTMENT");
  assert.equal(history[1].changed_by, "admin-01");
  assert.ok(history[1].evidence_ref);
});

test("revoking a membership needs a reason, keeps the role, and is recorded", async () => {
  const slice = await buildSlice();
  await slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "EDUCATOR" });
  await assert.rejects(() => slice.revokeMembership({ ...scope, target_actor_id: "teacher-07" }), /INVALID_SLICE_INPUT|reason/);
  const res = await slice.revokeMembership({ ...scope, target_actor_id: "teacher-07", reason: "Contract ended" });
  assert.equal(res.membership.status, "REVOKED");
  assert.equal(res.membership.role, "EDUCATOR");
  const history = await slice.listMembershipHistory({ ...scope, target_actor_id: "teacher-07" });
  assert.equal(history.at(-1).change_type, "REVOKED");
  assert.equal(history.at(-1).previous_status, "ACTIVE");
  assert.equal(history.at(-1).reason, "Contract ended");
});

test("revocation fails closed for unknown, already revoked, or offline requests", async () => {
  const slice = await buildSlice();
  await assert.rejects(() => slice.revokeMembership({ ...scope, target_actor_id: "nobody", reason: "x" }), /MEMBERSHIP_NOT_FOUND/);
  await slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "EDUCATOR" });
  await assert.rejects(
    () => slice.revokeMembership({ ...scope, target_actor_id: "teacher-07", reason: "x", mode: "OFFLINE" }),
    /OFFLINE_REVOCATION_FORBIDDEN/
  );
  await slice.revokeMembership({ ...scope, target_actor_id: "teacher-07", reason: "x" });
  await assert.rejects(() => slice.revokeMembership({ ...scope, target_actor_id: "teacher-07", reason: "x" }), /MEMBERSHIP_ALREADY_REVOKED/);
});

test("revocation and history reads are authorized", async () => {
  const slice = await buildSlice({ permit: (a) => a !== "revoke_membership" && a !== "list_membership_history" });
  await slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "EDUCATOR" });
  await assert.rejects(() => slice.revokeMembership({ ...scope, target_actor_id: "teacher-07", reason: "x" }), /DENIED|denied/);
  await assert.rejects(() => slice.listMembershipHistory({ ...scope, target_actor_id: "teacher-07" }), /DENIED|denied/);
  const m = await slice.getActorMembership({ ...scope, target_actor_id: "teacher-07" });
  assert.equal(m.membership.status, "ACTIVE");
});
