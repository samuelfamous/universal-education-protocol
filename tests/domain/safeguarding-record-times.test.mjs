import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createSafeguardingAndTransportationSlice,
} from "../../src/domain/index.mjs";

// Item 64: welfare holds, safeguarding alerts, transport manifests and route
// events, terminal enrolment and case records are timed by the server. Before
// this item the caller's time was stored for holds, alerts, manifests, route
// events and terminal enrolment, and case management and terminal coverage
// used the machine clock instead of the slice's clock.

async function build() {
  const decide = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  const clock = { t: Date.parse("2031-03-01T08:00:00.000Z") };
  const slice = createSafeguardingAndTransportationSlice({ sharedServices, dataBoundary: platform.dataBoundary, offlineBridge: { async captureOfflineCommand() { return { local_action_id: "l-1" }; } }, now: () => clock.t });
  return { slice, clock };
}

const lead = Object.freeze({ tenant_id: "t1", institution_id: "i1", actor_ref: "staff:dsl", actor_type: "HUMAN" });
const past = "2020-01-01T00:00:00Z";

test("online safeguarding and transport writes refuse a caller-supplied time", async () => {
  const { slice } = await build();
  const cases = [
    () => slice.placeWelfareHold({ context: lead, hold: { hold_id: "h-1", learner_ref: "learner:1", reason: "Concern", placed_at: past } }),
    () => slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a-1", alert_type: "DISTRESS", details: "Room 4", raised_at: past } }),
    () => slice.createTransportManifest({ context: lead, manifest: { manifest_id: "mf-1", route_id: "r-1", vehicle_ref: "bus-1", service_date: "2031-03-01", learner_refs: ["learner:1"], created_at: past } }),
    () => slice.recordTransportRouteEvent({ context: lead, event: { event_id: "e-1", route_id: "r-1", event_type: "DEPARTED", recorded_at: past } }),
    () => slice.enrollSafeguardingTerminal({ context: lead, terminal: { terminal_id: "cst-1", room_id: "room-4", device_id: "dev-1", enrolled_at: past } }),
  ];
  for (const call of cases) await assert.rejects(call(), /CALLER_TIMESTAMP_REFUSED/);
});

test("a reported concern carries the slice's clock", async () => {
  const { slice, clock } = await build();
  clock.t = Date.parse("2031-03-01T10:30:00.000Z");
  const res = await slice.reportConcern({ context: lead, concern: { case_id: "case-1", learner_ref: "learner:1", category: "NEGLECT", summary: "Observed" } });
  assert.equal(res.reported_at, "2031-03-01T10:30:00.000Z");
});

test("an offline alert may carry the device's time, which must be a real time", async () => {
  const { slice } = await build();
  await slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a-1", alert_type: "DISTRESS", details: "Room 4", raised_at: "2031-03-01T07:59:00Z" }, mode: "OFFLINE" });
  await assert.rejects(
    slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a-2", alert_type: "DISTRESS", details: "Room 4", raised_at: "just now" }, mode: "OFFLINE" }),
    /INVALID_SLICE_INPUT/
  );
});
