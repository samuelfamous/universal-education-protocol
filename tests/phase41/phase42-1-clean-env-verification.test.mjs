import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { runPhase42Point1Verification } from "../../scripts/phase42-1-clean-env-verify.mjs";

test("Phase 42.1: verifies clean staging, production fail-closed config, and honest evidence boundaries", () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-test-42-1-"));
  try {
    const res = runPhase42Point1Verification({
      outDir: tmpOut,
      runNpmCi: false
    });

    assert.equal(res.status, "PASS");
    assert.equal(res.report.validationState, "ENGINEERING_AND_SIMULATION_VERIFIED");
    assert.equal(res.report.independentInstitutionalAcceptance, "PENDING_INDEPENDENT_EVIDENCE");
    assert.equal(
      res.report.automatedChecks.configFailClosedChecks.every((c) => c.passed),
      true
    );
    assert.equal(res.report.automatedChecks.smokeTest.exitCode, 0);
    assert.equal(res.report.automatedChecks.smokeTest.parsedResult?.status, "PASS");
    assert.equal(fs.existsSync(res.jsonReportPath), true);
    assert.equal(fs.existsSync(res.mdReportPath), true);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
