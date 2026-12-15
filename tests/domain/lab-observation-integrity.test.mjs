import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createWave2AcademicFinanceCollabSlice,
} from "../../src/domain/index.mjs";

// Item 68: a lab observation was written with INSERT OR REPLACE, and its
// default id is one per learner per session. A later observation silently
// replaced an earlier one, so a refused safety clearance could disappear.

async function build() {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  return createWave2AcademicFinanceCollabSlice({ sharedServices });
}

const ctx = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:faculty-01" };
const refused = { lab_session_id: "lab-1", learner_ref: "learner:ada", safety_cleared: false, notes: "No goggles" };

test("a later observation with different content cannot replace an earlier one", async () => {
  const slice = await build();
  await slice.recordLabObservation({ context: ctx, observation: refused });
  await assert.rejects(
    slice.recordLabObservation({ context: ctx, observation: { ...refused, safety_cleared: true, notes: "Cleared" } }),
    /LAB_OBSERVATION_CONFLICT/
  );
  const again = await slice.recordLabObservation({ context: ctx, observation: refused });
  assert.equal(again.replayed, true);
  assert.equal(again.safety_cleared, false);
});

test("a second observation with its own id is recorded alongside the first", async () => {
  const slice = await build();
  await slice.recordLabObservation({ context: ctx, observation: refused });
  const second = await slice.recordLabObservation({ context: ctx, observation: { ...refused, observation_id: "obs-2", safety_cleared: true, notes: "Cleared after fitting goggles" } });
  assert.equal(second.replayed, false);
  assert.equal(second.safety_cleared, true);
});

test("two concurrent different observations under one id: one lands, one is refused", async () => {
  const slice = await build();
  const results = await Promise.allSettled([
    slice.recordLabObservation({ context: ctx, observation: refused }),
    slice.recordLabObservation({ context: ctx, observation: { ...refused, safety_cleared: true, notes: "Cleared" } }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(String(results.find((r) => r.status === "rejected").reason), /LAB_OBSERVATION_CONFLICT/);
});
