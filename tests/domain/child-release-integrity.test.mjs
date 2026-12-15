import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createSafeguardingAndTransportationSlice,
} from "../../src/domain/index.mjs";

// Item 60: who may collect a child, and the record of the release, must not be
// overwritten, backdated or assumed. Before this item a custody record could be
// silently replaced (even from another tenant), times were caller-supplied, an
// unreadable pass expiry never expired, and leaving out staff acknowledgment
// counted as acknowledging.

async function build({ clock = { t: Date.parse("2026-12-15T08:00:00.000Z") } } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: authorize });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: authorize, requireVerifiedIdentity: false });
  const slice = createSafeguardingAndTransportationSlice({ sharedServices, dataBoundary: platform.dataBoundary, now: () => clock.t });
  return { slice, clock };
}

const lead = Object.freeze({ tenant_id: "t1", institution_id: "i1", actor_ref: "staff:dsl", actor_type: "HUMAN" });
const otherTenant = Object.freeze({ tenant_id: "t2", institution_id: "i9", actor_ref: "staff:other", actor_type: "HUMAN" });
const custody = Object.freeze({ custody_id: "cus-1", learner_ref: "learner:1", guardian_ref: "guardian:1", relationship: "MOTHER", custody_restrictions: "NO_COLLECTION_BY:guardian:9" });

test("an identical custody registration is a replay; a different one under the same id is refused", async () => {
  const { slice } = await build();
  assert.equal((await slice.registerAuthorizedGuardian({ context: lead, custody })).replayed, false);
  assert.equal((await slice.registerAuthorizedGuardian({ context: lead, custody })).replayed, true);
  await assert.rejects(slice.registerAuthorizedGuardian({ context: lead, custody: { ...custody, custody_restrictions: "" } }), /CUSTODY_ID_CONFLICT/);
  await assert.rejects(slice.registerAuthorizedGuardian({ context: lead, custody: { ...custody, guardian_ref: "guardian:9" } }), /CUSTODY_ID_CONFLICT/);
  await assert.rejects(slice.registerAuthorizedGuardian({ context: otherTenant, custody }), /CUSTODY_ID_CONFLICT/);
  // The restriction is still the original one, and guardian:9 still cannot collect.
  await assert.rejects(
    slice.verifyAndRecordHandover({ context: lead, handover: { handover_id: "ho-x", learner_ref: "learner:1", guardian_ref: "guardian:9", staff_acknowledged: true } }),
    /UNAUTHORIZED_CUSTODY_GUARDIAN/
  );
});

test("custody, pass and handover times come from the server, never the caller", async () => {
  const { slice } = await build();
  await assert.rejects(slice.registerAuthorizedGuardian({ context: lead, custody: { ...custody, authorized_at: "2020-01-01T00:00:00Z" } }), /CALLER_TIMESTAMP_REFUSED/);
  await slice.registerAuthorizedGuardian({ context: lead, custody });
  await assert.rejects(
    slice.issueSingleUsePickupPass({ context: lead, pass: { pass_id: "p-1", learner_ref: "learner:1", collector_ref: "guardian:1", expires_at: "2026-12-15T12:00:00Z", issued_at: "2020-01-01T00:00:00Z" } }),
    /CALLER_TIMESTAMP_REFUSED/
  );
  await assert.rejects(
    slice.verifyAndRecordHandover({ context: lead, handover: { handover_id: "ho-1", learner_ref: "learner:1", guardian_ref: "guardian:1", staff_acknowledged: true, recorded_at: "2020-01-01T00:00:00Z" } }),
    /CALLER_TIMESTAMP_REFUSED/
  );
});

test("a pass with an unreadable or past expiry is not issued", async () => {
  const { slice } = await build();
  await slice.registerAuthorizedGuardian({ context: lead, custody });
  const pass = (expires_at) => ({ pass_id: `p-${expires_at}`, learner_ref: "learner:1", collector_ref: "guardian:1", expires_at });
  await assert.rejects(slice.issueSingleUsePickupPass({ context: lead, pass: pass("tomorrow") }), /PICKUP_PASS_EXPIRY_INVALID/);
  await assert.rejects(slice.issueSingleUsePickupPass({ context: lead, pass: pass("2026-12-15T07:00:00Z") }), /PICKUP_PASS_EXPIRY_INVALID/);
  await assert.rejects(slice.issueSingleUsePickupPass({ context: lead, pass: pass("2026-12-15T08:00:00Z") }), /PICKUP_PASS_EXPIRY_INVALID/);
});

test("pass expiry is judged on the slice's clock", async () => {
  // A clock years ahead of the real one, so the real clock cannot give the answer.
  const { slice, clock } = await build({ clock: { t: Date.parse("2031-03-01T08:00:00Z") } });
  await slice.registerAuthorizedGuardian({ context: lead, custody });
  await slice.issueSingleUsePickupPass({ context: lead, pass: { pass_id: "p-1", learner_ref: "learner:1", collector_ref: "guardian:1", expires_at: "2031-03-01T09:00:00Z" } });
  clock.t = Date.parse("2031-03-01T09:00:00Z");
  await assert.rejects(
    slice.verifyAndRecordHandover({ context: lead, handover: { handover_id: "ho-1", learner_ref: "learner:1", guardian_ref: "guardian:1", pass_id: "p-1", staff_acknowledged: true } }),
    /PICKUP_PASS_EXPIRED/
  );
});

test("leaving out staff acknowledgment is not acknowledging", async () => {
  const { slice } = await build();
  await slice.registerAuthorizedGuardian({ context: lead, custody });
  for (const staff_acknowledged of [undefined, "yes", 1]) {
    await assert.rejects(
      slice.verifyAndRecordHandover({ context: lead, handover: { handover_id: "ho-1", learner_ref: "learner:1", guardian_ref: "guardian:1", staff_acknowledged } }),
      /STAFF_ACKNOWLEDGMENT_REQUIRED/
    );
  }
});

test("a reused handover id is refused before the pass is consumed, and the pass stays usable", async () => {
  const { slice } = await build();
  await slice.registerAuthorizedGuardian({ context: lead, custody });
  const release = (handover_id, extra = {}) =>
    slice.verifyAndRecordHandover({ context: lead, handover: { handover_id, learner_ref: "learner:1", guardian_ref: "guardian:1", staff_acknowledged: true, ...extra } });
  const first = await release("ho-1");
  assert.equal(first.release_authorized, true);
  await slice.issueSingleUsePickupPass({ context: lead, pass: { pass_id: "p-1", learner_ref: "learner:1", collector_ref: "guardian:1", expires_at: "2026-12-15T12:00:00Z" } });
  await assert.rejects(release("ho-1", { pass_id: "p-1" }), /HANDOVER_ALREADY_RECORDED/);
  const second = await release("ho-2", { pass_id: "p-1" });
  assert.equal(second.pass_consumed, true);
  await assert.rejects(release("ho-3", { pass_id: "p-1" }), /PICKUP_PASS_ALREADY_CONSUMED/);
});

test("two concurrent handovers with one pass consume it once", async () => {
  const { slice } = await build();
  await slice.registerAuthorizedGuardian({ context: lead, custody });
  await slice.issueSingleUsePickupPass({ context: lead, pass: { pass_id: "p-1", learner_ref: "learner:1", collector_ref: "guardian:1", expires_at: "2026-12-15T12:00:00Z" } });
  const results = await Promise.allSettled(["ho-a", "ho-b"].map((handover_id) =>
    slice.verifyAndRecordHandover({ context: lead, handover: { handover_id, learner_ref: "learner:1", guardian_ref: "guardian:1", pass_id: "p-1", staff_acknowledged: true } })
  ));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(String(results.find((r) => r.status === "rejected").reason), /PICKUP_PASS_ALREADY_CONSUMED/);
});
