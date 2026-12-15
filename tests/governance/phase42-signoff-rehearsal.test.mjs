import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  runPhase42SignoffRehearsal,
  REHEARSAL_BANNER,
} from "../../scripts/phase42-signoff-rehearsal.mjs";

test("Phase 42 sign-off rehearsal passes every check and never reaches independent acceptance", async () => {
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "phase42-rehearsal-test-"));
  try {
    const report = await runPhase42SignoffRehearsal({ scratchDir });

    for (const entry of report.checks) {
      assert.equal(entry.passed, true, `${entry.name}: ${JSON.stringify(entry.detail)}`);
    }
    assert.equal(report.rehearsalStatus, "REHEARSAL_PASSED");

    assert.equal(report.notice, REHEARSAL_BANNER);
    assert.equal(report.rehearsalOnly, true);
    assert.equal(report.countsAsIndependentSignoff, false);
    assert.equal(report.usableAsEvidence, false);
    assert.equal(report.realIndependentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");
    assert.match(report.scope.tenantId, /^REHEARSAL_TEST_/);
    assert.match(report.scope.institutionId, /^REHEARSAL_TEST_/);

    assert.equal(report.final42_7Evaluation.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
    assert.equal(report.final42_7Evaluation.evidenceLadder.independentlyAccepted, false);
    assert.deepEqual(report.final42_7Evaluation.reasons, ["42_7_2_handoff_packet_missing"]);

    const serialized = JSON.stringify(report);
    assert.doesNotMatch(serialized, /PRIVATE KEY/);
    assert.ok(report.ephemeralTestKeys.every((key) => key.privateKeyPersisted === false));
  } finally {
    fs.rmSync(scratchDir, { recursive: true, force: true });
  }
});
