import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDegradedModeRegistry, PROTECTED_CONTROLS } from "../../src/runtime/degraded-mode-registry.mjs";

// Item 44: degraded modes approved in advance, never weakening protected
// controls (UEP-ADR-015 5.11, proposed).

const permit = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", actor_ref, ...extra });
const owner = as("staff:service-owner");
const risk = as("staff:risk-owner");
const monitor = as("system:health-monitor", { actor_type: "SYSTEM" });
const mode = {
  mode_id: "reports-cached", service_id: "reporting", workflows: ["cohort_dashboard"],
  relaxes: ["DATA_FRESHNESS"], description: "Serve last approved snapshot while the warehouse is down.",
  risk_acceptance_ref: "risk:accept-2027-01",
};

async function approved(reg, m = mode) {
  await reg.defineDegradedMode({ context: owner, mode: m });
  await reg.decideDegradedMode({ context: risk, modeId: m.mode_id, approve: true, note: "Acceptable for dashboards." });
}

test("a mode that relaxes authorization, safeguarding, audit, isolation or human authority is refused", async () => {
  const reg = createDegradedModeRegistry({ sharedServices: permit });
  for (const c of PROTECTED_CONTROLS) {
    await assert.rejects(reg.defineDegradedMode({ context: owner, mode: { ...mode, mode_id: `bad-${c}`, relaxes: ["DATA_FRESHNESS", c.toLowerCase()] } }), /DEGRADED_MODE_WEAKENS_PROTECTED_CONTROL/);
  }
  await assert.rejects(reg.defineDegradedMode({ context: owner, mode: { ...mode, risk_acceptance_ref: "" } }), /INVALID_FIELD/);
  await assert.rejects(reg.defineDegradedMode({ context: owner, mode: { ...mode, workflows: [] } }), /INVALID_FIELD/);
  await assert.rejects(reg.defineDegradedMode({ context: monitor, mode }), /HUMAN_AUTHORITY_REQUIRED/);
});

test("only an approved mode can be activated, and its author cannot approve it", async () => {
  const reg = createDegradedModeRegistry({ sharedServices: permit });
  await reg.defineDegradedMode({ context: owner, mode });
  await assert.rejects(reg.activateDegradedMode({ context: owner, modeId: "reports-cached", reason: "warehouse down" }), /DEGRADED_MODE_NOT_APPROVED/);
  await assert.rejects(reg.decideDegradedMode({ context: owner, modeId: "reports-cached", approve: true, note: "mine" }), /INDEPENDENT_APPROVAL_REQUIRED/);
  await reg.decideDegradedMode({ context: risk, modeId: "reports-cached", approve: true, note: "ok" });
  await reg.activateDegradedMode({ context: owner, modeId: "reports-cached", reason: "Warehouse outage", triggerRef: "inc-9" });
  await assert.rejects(reg.activateDegradedMode({ context: owner, modeId: "reports-cached", reason: "again" }), /ALREADY_ACTIVE/);
  const d = await reg.getWorkflowDegradation({ context: owner, serviceId: "reporting", workflow: "cohort_dashboard" });
  assert.equal(d.degraded, true);
  assert.deepEqual(d.relaxed, ["DATA_FRESHNESS"]);
  assert.ok(d.protected_controls_unchanged.includes("SAFEGUARDING_ALERTING"));
  assert.equal((await reg.getWorkflowDegradation({ context: owner, serviceId: "reporting", workflow: "transcript_issue" })).degraded, false);
  await reg.endDegradedMode({ context: owner, modeId: "reports-cached", reason: "Warehouse back." });
  assert.equal((await reg.getWorkflowDegradation({ context: owner, serviceId: "reporting", workflow: "cohort_dashboard" })).degraded, false);
  assert.deepEqual((await reg.listDegradedModeEvents({ context: owner, modeId: "reports-cached" })).map((e) => e.event_type), ["DEFINED", "APPROVED", "ACTIVATED", "ENDED"]);
});

test("automation activates a mode only when its approval allowed that", async () => {
  const reg = createDegradedModeRegistry({ sharedServices: permit });
  await approved(reg);
  await assert.rejects(reg.activateDegradedMode({ context: monitor, modeId: "reports-cached", reason: "probe failed" }), /HUMAN_AUTHORITY_REQUIRED/);
  await approved(reg, { ...mode, mode_id: "reports-auto", allow_automatic_activation: true });
  const a = await reg.activateDegradedMode({ context: monitor, modeId: "reports-auto", reason: "Warehouse probe failed 3 times", triggerRef: "probe:warehouse" });
  assert.equal(a.active, true);
  const ev = await reg.listDegradedModeEvents({ context: owner, modeId: "reports-auto" });
  assert.equal(ev.at(-1).detail.automatic, true);
});

test("mode terms and history cannot be altered in storage, and authorization fails closed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dmr-"));
  const dbPath = path.join(dir, "d.db");
  const reg = createDegradedModeRegistry({ dbPath, sharedServices: permit });
  await approved(reg);
  reg.close();
  const db = new DatabaseSync(dbPath);
  for (const sql of ["UPDATE degraded_modes SET relaxes_json = '[\"AUTHORIZATION\"]'", "UPDATE degraded_modes SET allow_automatic_activation = 1", "UPDATE degraded_mode_events SET actor_ref = 'x'", "DELETE FROM degraded_mode_events"]) {
    assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  }
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
  await assert.rejects(createDegradedModeRegistry({}).defineDegradedMode({ context: owner, mode }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
});
