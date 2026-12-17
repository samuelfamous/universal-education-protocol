import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  STAND_IN_MARKER,
  REHEARSAL_CLASSIFICATION,
  assertStandInsAllowed,
  createStandInAnchor,
  isStandIn,
  loadPilotValues,
} from "../../src/pilot-rehearsal/stand-in-values.mjs";
import { runPilotRehearsal } from "../../src/pilot-rehearsal/pilot-rehearsal.mjs";

// Item 85: Samuel asked for test stand-ins for values only a pilot
// institution can supply, so the system can be exercised end to end now and
// the real values swapped in later. Stand-ins must be labelled, kept in one
// place, refused in production, and never count as evidence or sign-off.

const root = path.resolve(import.meta.dirname, "../..");
const prod = { NODE_ENV: "production" };

test("stand-ins are labelled, kept in one module, and refused in production", () => {
  const v = loadPilotValues({ env: {} });
  assert.equal(isStandIn(v), true);
  assert.equal(v.marker, STAND_IN_MARKER);
  assert.match(v.banner, /NOT REAL/);
  assert.ok(Object.isFrozen(v.people) && Object.isFrozen(v.reliability.objectives[0]));
  for (const ref of Object.values(v.people)) assert.match(ref, /^rehearsal:/);
  assert.throws(() => loadPilotValues({ env: prod }), /PILOT_VALUES_NOT_SUPPLIED/);
  assert.throws(() => assertStandInsAllowed(prod), /STAND_IN_VALUES_FORBIDDEN_IN_PRODUCTION/);
  assert.throws(() => createStandInAnchor({ env: prod }), /STAND_IN_VALUES_FORBIDDEN_IN_PRODUCTION/);
});

test("real values replace the stand-ins, and stand-ins cannot be passed off as real", () => {
  const real = { tenant_id: "tenant-real", institution_id: "inst-real", people: { security_lead: "staff:named-person" } };
  const loaded = loadPilotValues({ env: prod, realValues: real });
  assert.equal(isStandIn(loaded), false);
  assert.equal(loaded.people.security_lead, "staff:named-person");
  assert.throws(() => loadPilotValues({ env: prod, realValues: loadPilotValues({ env: {} }) }), /PILOT_VALUES_INVALID/);
  assert.throws(() => loadPilotValues({ env: {}, realValues: { ...real, people: { security_lead: "rehearsal:person/x" } } }), /PILOT_VALUES_INVALID/);
});

test("the rehearsal runs end to end and is never evidence or sign-off", async () => {
  const report = await runPilotRehearsal({ env: {} });
  assert.equal(report.classification, REHEARSAL_CLASSIFICATION);
  assert.equal(report.counts_as_evidence, false);
  assert.equal(report.counts_as_sign_off, false);
  assert.equal(report.values_used, "STAND_IN");
  const step = (name) => report.steps.find((s) => s.step === name);
  for (const w of ["classroom_attendance/record_attendance_mark", "child_safeguarding/log_safeguarding_incident", "child_safeguarding/record_pickup_handoff"]) {
    assert.equal(step(`offline:${w}`).without_grant, "OFFLINE_GRANT_REQUIRED");
    assert.equal(step(`offline:${w}`).with_stand_in_grant, "PERMITTED");
  }
  assert.equal(step("offline:unlisted-workflow-stays-online").offline_decision, "UNCLASSIFIED_TREATED_AS_ONLINE_REQUIRED");
  assert.equal(report.steps.filter((s) => s.step.startsWith("reliability:")).length, 4);
  assert.equal(step("checkpoint:publish").authority_ref, "rehearsal:anchor/test-witness");
  assert.equal(step("privacy:same-jurisdiction").decision, "NOT_CROSS_BORDER");
  assert.equal(step("privacy:other-jurisdiction-without-authority").decision, "REFUSED");
  await assert.rejects(runPilotRehearsal({ env: prod }), /STAND_IN_VALUES_FORBIDDEN_IN_PRODUCTION/);
});

test("the rehearsal script refuses to run in production", () => {
  const run = spawnSync(process.execPath, [path.join(root, "scripts/pilot-rehearsal.mjs")], { cwd: root, env: { ...process.env, NODE_ENV: "production" }, encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /STAND_IN_VALUES_FORBIDDEN_IN_PRODUCTION/);
});

test("stand-in values are not written into the threat model", async () => {
  const fs = await import("node:fs");
  const doc = fs.readFileSync(path.join(root, "docs/security/OMNIED-THREAT-MODEL-001.md"), "utf8");
  assert.doesNotMatch(doc, /STAND_IN_/);
  assert.doesNotMatch(doc, /rehearsal:person/);
});
