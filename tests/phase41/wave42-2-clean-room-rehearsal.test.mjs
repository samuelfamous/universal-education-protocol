import test from "node:test";
import assert from "node:assert/strict";
import { runWave42Point2Rehearsal } from "../../scripts/wave42-2-clean-room-rehearsal.mjs";

test("Wave 42.2: clean-room SQLite deployment rehearsal verifies config, DB lifecycle, restart, and honest boundary", async () => {
  const report = await runWave42Point2Rehearsal({ runNpmCi: false });
  assert.equal(report.status, "PASS");
  assert.equal(report.validationState, "ENGINEERING_AND_SIMULATION_VERIFIED");
  assert.equal(report.independentInstitutionalAcceptance, "PENDING_INDEPENDENT_EVIDENCE");
  assert.equal(report.workstreams.cleanInstallation.reproducibilityStatus, "reproducible");
  assert.equal(report.workstreams.productionConfiguration.nodeEnv, true);
  assert.equal(report.workstreams.databaseLifecycle.dbPermissions, "600");
  assert.equal(report.workstreams.databaseLifecycle.assuredBackupValid, true);
  assert.equal(report.workstreams.operationalLifecycle.firstStartReady, true);
  assert.equal(report.workstreams.operationalLifecycle.unauthenticatedFailClosed, true);
  assert.equal(report.workstreams.operationalLifecycle.postStopReady, false);
  assert.equal(report.workstreams.operationalLifecycle.restartReady, true);
  assert.equal(report.workstreams.operationalLifecycle.interruptedStartupBlocked, true);
});
