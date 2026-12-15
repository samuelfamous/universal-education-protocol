import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
} from "../../src/domain/index.mjs";

// Item 61: an authoritative membership change (granting, suspending,
// reinstating, ending or revoking access) is timed by the server. Before this
// item the caller's occurred_at became the recorded change time, so a
// revocation or a grant could be backdated.

async function build() {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  const clock = { t: Date.parse("2031-03-01T08:00:00.000Z") };
  const captured = [];
  const offlineBridge = { async captureOfflineCommand(c) { captured.push(c); return { local_action_id: `l-${captured.length}` }; } };
  const slice = createIdentityAndInstitutionsSlice({ sharedServices, dataBoundary: platform.dataBoundary, offlineBridge, now: () => clock.t });
  return { slice, clock, captured };
}

const actor = { actor_ref: "admin-01", tenant_id: "t-1", institution_id: "inst-1", roles: ["INSTITUTION_ADMIN"] };
const scope = { actor, tenant_id: "t-1", institution_id: "inst-1" };
const past = "2020-01-01T00:00:00Z";

test("online membership changes refuse a caller-supplied time", async () => {
  const { slice } = await build();
  await assert.rejects(slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "EDUCATOR", occurred_at: past }), /CALLER_TIMESTAMP_REFUSED/);
  await slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "EDUCATOR" });
  for (const call of ["suspendMembership", "endMembership", "revokeMembership"]) {
    await assert.rejects(slice[call]({ ...scope, target_actor_id: "teacher-07", reason: "r", occurred_at: past }), /CALLER_TIMESTAMP_REFUSED/);
  }
  const history = await slice.listMembershipHistory({ ...scope, target_actor_id: "teacher-07" });
  assert.equal(history.length, 1, "a refused change records nothing");
});

test("each recorded change carries the server's time", async () => {
  const { slice, clock } = await build();
  await slice.registerMembership({ ...scope, target_actor_id: "teacher-07", role: "EDUCATOR" });
  clock.t = Date.parse("2031-03-02T09:00:00.000Z");
  await slice.suspendMembership({ ...scope, target_actor_id: "teacher-07", reason: "Investigation" });
  clock.t = Date.parse("2031-03-03T10:00:00.000Z");
  await slice.revokeMembership({ ...scope, target_actor_id: "teacher-07", reason: "Dismissed" });
  const history = await slice.listMembershipHistory({ ...scope, target_actor_id: "teacher-07" });
  assert.deepEqual(history.map((h) => h.changed_at), ["2031-03-01T08:00:00.000Z", "2031-03-02T09:00:00.000Z", "2031-03-03T10:00:00.000Z"]);
});

test("an offline capture keeps the device's time in its payload and is not authoritative", async () => {
  const { slice, captured } = await build();
  const res = await slice.registerMembership({ ...scope, target_actor_id: "learner-01", role: "LEARNER", mode: "OFFLINE", occurred_at: "2031-02-28T07:30:00Z" });
  assert.equal(res.authoritative_acceptance, false);
  assert.equal(captured.at(-1).payload.occurred_at, "2031-02-28T07:30:00Z");
});
