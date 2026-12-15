import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createSafeguardingAndTransportationSlice,
  TERMINAL_STATUS,
  ROOM_COVERAGE_STATUS,
} from "../../src/domain/index.mjs";

// Stage 7.7 (item 25): Classroom Safeguarding Terminal lifecycle and coverage,
// following the verification scenarios of UEP-ADR-011 (proposed, not approved).

async function buildSlice({ permit = () => true, dbPath = ":memory:" } = {}) {
  const decide = async ({ action, actor_context }) =>
    permit(action, actor_context?.actor_ref)
      ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` }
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
  return createSafeguardingAndTransportationSlice({ dbPath, sharedServices, dataBoundary: platform.dataBoundary });
}

const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", institution_id: "i1", actor_ref, actor_type: "HUMAN", ...extra });
const admin = as("staff:it-admin");
const lead = as("staff:dsl-1");
const device = as("device:cst-101");
const STALE_MS = 60_000; // test value standing in for an institution profile value
const cst = { terminal_id: "cst-101", room_id: "room-101", device_id: "dev-101" };

test("scenario 1: a room with no terminal leaves coverage incomplete until someone owns a fallback", async () => {
  const slice = await buildSlice();
  await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  const coverage = await slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101", "room-102"], staleAfterMs: STALE_MS });
  assert.equal(coverage.coverage_complete, false);
  assert.deepEqual(coverage.rooms_without_coverage, ["room-102"]);
  assert.deepEqual(coverage.rooms_needing_action, ["room-102"]);
  assert.equal(coverage.rooms[1].status, ROOM_COVERAGE_STATUS.NO_TERMINAL);

  await slice.declareRoomFallback({ context: lead, fallbackId: "fb-1", roomId: "room-102", fallbackPlan: "Staff member stationed at the door with a radio.", reason: "Terminal on order." });
  const after = await slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101", "room-102"], staleAfterMs: STALE_MS });
  assert.equal(after.coverage_complete, false, "a fallback never counts as coverage");
  assert.deepEqual(after.rooms_needing_action, []);
  assert.equal(after.rooms[1].active_fallbacks[0].declared_by, lead.actor_ref);

  await assert.rejects(slice.endRoomFallback({ context: lead, fallbackId: "fb-1", reason: "" }), /INVALID_FIELD/);
  await slice.endRoomFallback({ context: lead, fallbackId: "fb-1", reason: "Terminal installed." });
  await assert.rejects(slice.endRoomFallback({ context: lead, fallbackId: "fb-1", reason: "again" }), /FALLBACK_NOT_ACTIVE/);
});

test("scenario 2: moving a terminal closes the old binding, keeps history, and needs independent review", async () => {
  const slice = await buildSlice();
  await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  await assert.rejects(slice.enrollSafeguardingTerminal({ context: admin, terminal: { ...cst, room_id: "room-202" } }), /TERMINAL_REASSIGNMENT_REQUIRED/);
  await assert.rejects(slice.reassignTerminal({ context: admin, terminalId: "cst-101", toRoomId: "room-202", reason: "" }), /INVALID_FIELD/);
  const moved = await slice.reassignTerminal({ context: admin, terminalId: "cst-101", toRoomId: "room-202", reason: "Room 101 refurbished." });
  assert.equal(moved.health_status, TERMINAL_STATUS.REVIEW_REQUIRED);
  assert.equal(moved.room_id, "room-202");

  const cov = await slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101", "room-202"], staleAfterMs: STALE_MS });
  assert.deepEqual(cov.rooms.map((r) => r.status), [ROOM_COVERAGE_STATUS.NO_TERMINAL, ROOM_COVERAGE_STATUS.NOT_OPERATIONAL]);

  await assert.rejects(slice.approveTerminalResumption({ context: admin, terminalId: "cst-101", note: "ok" }), /TERMINAL_INDEPENDENT_REVIEW_REQUIRED/);
  const resumed = await slice.approveTerminalResumption({ context: lead, terminalId: "cst-101", note: "Checked mounting and room label." });
  assert.equal(resumed.health_status, TERMINAL_STATUS.OPERATIONAL);
  await assert.rejects(slice.approveTerminalResumption({ context: lead, terminalId: "cst-101", note: "again" }), /TERMINAL_REVIEW_NOT_PENDING/);

  const history = await slice.listTerminalHistory({ context: lead, terminalId: "cst-101" });
  assert.deepEqual(history.bindings.map((b) => [b.room_id, b.unbound_at !== null]), [["room-101", true], ["room-202", false]]);
  assert.equal(history.bindings[1].bind_reason, "Room 101 refurbished.");
  assert.deepEqual(history.events.map((e) => e.event_type), ["ENROLLED", "REASSIGNED", "RESUMPTION_APPROVED"]);
});

test("scenario 3: acknowledging an alert is not completion, and alerts are never dropped", async () => {
  const slice = await buildSlice();
  await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  const alert = await slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a1", room_id: "room-101", terminal_id: "cst-101", alert_type: "PICKUP", details: "Collector waiting." } });
  assert.equal(alert.terminal_verified, true);
  const ack = await slice.acknowledgeSafeguardingAlert({ context: lead, alertId: "a1" });
  assert.equal(ack.acknowledgment_is_completion, false);
  const wrongRoom = await slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a2", room_id: "room-999", terminal_id: "cst-101", alert_type: "PICKUP", details: "x" } });
  assert.equal(wrongRoom.terminal_verified, false, "a terminal speaking for another room is not trusted");
  const unknown = await slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a3", terminal_id: "cst-unknown", alert_type: "PICKUP", details: "x" } });
  assert.equal(unknown.terminal_verified, false);
  assert.equal(unknown.status, "ACTIVE_UNACKNOWLEDGED");
});

test("scenario 5: outages and stale terminals show as gaps; reports from the bound device restore coverage", async () => {
  const slice = await buildSlice();
  await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  const later = new Date(Date.now() + 2 * STALE_MS).toISOString();
  const stale = await slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101"], staleAfterMs: STALE_MS, asOf: later });
  assert.equal(stale.rooms[0].status, ROOM_COVERAGE_STATUS.STALE);
  assert.equal(stale.coverage_complete, false);

  const down = await slice.reportTerminalHealth({ context: device, terminalId: "cst-101", deviceId: "dev-101", healthStatus: "DISCONNECTED", diagnostics: { link: "lost" } });
  assert.equal(down.health_status, TERMINAL_STATUS.DISCONNECTED);
  const gap = await slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101"], staleAfterMs: STALE_MS });
  assert.equal(gap.rooms[0].status, ROOM_COVERAGE_STATUS.NOT_OPERATIONAL);
  assert.deepEqual(gap.rooms_needing_action, ["room-101"]);

  await slice.reportTerminalHealth({ context: device, terminalId: "cst-101", deviceId: "dev-101", healthStatus: "OPERATIONAL" });
  const back = await slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101"], staleAfterMs: STALE_MS });
  assert.equal(back.coverage_complete, true);

  await assert.rejects(slice.reportTerminalHealth({ context: device, terminalId: "cst-101", deviceId: "dev-101", healthStatus: "REVOKED" }), /INVALID_FIELD/, "a device cannot revoke or clear review on itself");
  await assert.rejects(slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101"] }), /INVALID_FIELD: staleAfterMs/, "no default staleness is assumed");
});

test("scenario 6: a revoked terminal is not trusted until re-enrolled and reviewed", async () => {
  const slice = await buildSlice();
  await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  await assert.rejects(slice.revokeTerminal({ context: lead, terminalId: "cst-101", reason: "" }), /INVALID_FIELD/);
  await slice.revokeTerminal({ context: lead, terminalId: "cst-101", reason: "Credential exposed." });
  const report = await slice.reportTerminalHealth({ context: device, terminalId: "cst-101", deviceId: "dev-101", healthStatus: "OPERATIONAL" });
  assert.equal(report.report_accepted, false);
  assert.equal(report.health_status, TERMINAL_STATUS.REVOKED);
  const alert = await slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a1", room_id: "room-101", terminal_id: "cst-101", alert_type: "PICKUP", details: "x" } });
  assert.equal(alert.terminal_verified, false);
  await assert.rejects(slice.reassignTerminal({ context: admin, terminalId: "cst-101", toRoomId: "room-2", reason: "r" }), /TERMINAL_REVOKED/);

  const re = await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  assert.equal(re.health_status, TERMINAL_STATUS.REVIEW_REQUIRED);
  await slice.approveTerminalResumption({ context: lead, terminalId: "cst-101", note: "New credential issued." });
  const ok = await slice.raiseSafeguardingAlert({ context: lead, alert: { alert_id: "a2", room_id: "room-101", terminal_id: "cst-101", alert_type: "PICKUP", details: "x" } });
  assert.equal(ok.terminal_verified, true);
});

test("tamper: a report from another device or a replacement device sends the terminal to review", async () => {
  const slice = await buildSlice();
  await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  await assert.rejects(
    slice.reportTerminalHealth({ context: device, terminalId: "cst-101", deviceId: "dev-imposter", healthStatus: "OPERATIONAL" }),
    /TERMINAL_DEVICE_MISMATCH/
  );
  const history = await slice.listTerminalHistory({ context: lead, terminalId: "cst-101" });
  assert.equal(history.events.at(-1).event_type, "DEVICE_MISMATCH");
  const cov = await slice.getSafeguardingCoverage({ context: lead, roomIds: ["room-101"], staleAfterMs: STALE_MS });
  assert.equal(cov.rooms[0].terminals[0].health_status, TERMINAL_STATUS.REVIEW_REQUIRED);
  const held = await slice.reportTerminalHealth({ context: device, terminalId: "cst-101", deviceId: "dev-101", healthStatus: "OPERATIONAL" });
  assert.equal(held.report_accepted, false, "a terminal under review cannot clear itself");

  const replacement = await buildSlice();
  await replacement.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  const swapped = await replacement.enrollSafeguardingTerminal({ context: admin, terminal: { ...cst, device_id: "dev-102" } });
  assert.equal(swapped.health_status, TERMINAL_STATUS.REVIEW_REQUIRED);
  const again = await replacement.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  assert.equal(again.health_status, TERMINAL_STATUS.REVIEW_REQUIRED);
});

test("terminal changes are human, online and authorized; history cannot be rewritten", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-cst-"));
  const dbPath = path.join(dir, "cst.sqlite");
  const slice = await buildSlice({ dbPath });
  await slice.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  await assert.rejects(slice.reassignTerminal({ context: as("ai:ops", { actor_type: "AI" }), terminalId: "cst-101", toRoomId: "r2", reason: "r" }), /AI_SAFEGUARDING_DECISION_FORBIDDEN/);
  await assert.rejects(slice.revokeTerminal({ context: lead, terminalId: "cst-101", reason: "r", mode: "OFFLINE" }), /OFFLINE_TERMINAL_CHANGE_FORBIDDEN/);
  await slice.reassignTerminal({ context: admin, terminalId: "cst-101", toRoomId: "room-202", reason: "Move." });
  const db = new DatabaseSync(dbPath);
  assert.throws(() => db.exec("DELETE FROM safeguarding_terminal_events"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("DELETE FROM safeguarding_terminal_bindings"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("UPDATE safeguarding_terminal_bindings SET room_id = 'x' WHERE binding_seq = 1"), /APPEND_ONLY_VIOLATION/);
  db.close();

  const denied = await buildSlice({ permit: (action) => action !== "safeguarding.read_terminal_coverage" });
  await assert.rejects(denied.getSafeguardingCoverage({ context: lead, roomIds: ["room-101"], staleAfterMs: STALE_MS }), /UEP_AUTHORIZATION_DENIED/);
  const noReassign = await buildSlice({ permit: (action) => action !== "safeguarding.reassign_terminal" });
  await noReassign.enrollSafeguardingTerminal({ context: admin, terminal: cst });
  await assert.rejects(noReassign.reassignTerminal({ context: admin, terminalId: "cst-101", toRoomId: "r2", reason: "r" }), /UEP_AUTHORIZATION_DENIED/);
});
