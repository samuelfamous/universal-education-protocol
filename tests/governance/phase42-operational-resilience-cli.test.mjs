import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scriptPath = "scripts/verify-phase42-operational-resilience.mjs";

function runEvaluation(payload) {
  const directory = mkdtempSync(join(tmpdir(), "phase42-operational-resilience-"));
  const inputPath = join(directory, "input.json");

  try {
    writeFileSync(inputPath, JSON.stringify(payload), "utf8");

    const result = spawnSync(
      process.execPath,
      [scriptPath, "--input", inputPath],
      {
        encoding: "utf8",
        timeout: 10_000,
      }
    );

    return {
      ...result,
      output: JSON.parse(result.stdout),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function completeEvidence() {
  return {
    tenantId: "tenant-test",
    institutionId: "institution-test",
    backupAndRecovery: {
      consistentBackupVerified: true,
      restorationVerified: true,
      postRestoreTriggersIntact: true,
      measuredRpoSeconds: 10,
      maxRpoSeconds: 60,
      measuredRtoSeconds: 20,
      maxRtoSeconds: 120,
    },
    upgradeAndMigration: {
      cleanUpgradeVerified: true,
      migrationChecksumVerified: true,
      interruptedUpgradeRecovered: true,
      rollbackOrForwardRecoveryVerified: true,
    },
    incidentManagement: {
      escalationWorkflowVerified: true,
      evidencePreserved: true,
      appendOnlyAuditHistory: true,
    },
    monitoringAndObservability: {
      healthEndpointsVerified: true,
      authFailureMetricsRecorded: true,
      syncStatusTracked: true,
      piiRedactedInDiagnostics: true,
    },
    realOfflineAcceptance: {
      disconnectedCaptureVerified: true,
      interruptedSyncResumed: true,
      multiDeviceContinuityVerified: true,
      conflictEscalatedToHuman: true,
      offlineAuthorityDriftBlocked: true,
      safeguardingDualReviewEnforced: true,
    },
    lowDataAndDeviceAcceptance: {
      meteredNetworkTested: true,
      bandwidthBudgetEnforced: true,
      incrementalDeltaSyncVerified: true,
      affordableAndroidDeviceVerified: true,
      batteryAndStorageWithinBudget: true,
    },
    operationalExercise: {
      fullWorkflowExecuted: true,
      outageAndRecoveryExercised: true,
      independentReviewableEvidenceProduced: true,
    },
  };
}

test("operational resilience CLI exits nonzero when evidence is incomplete", () => {
  const result = runEvaluation({
    tenantId: "tenant-test",
    institutionId: "institution-test",
  });

  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.output.verified, false);
  assert.ok(result.output.reasons.length > 0);
});

test("operational resilience CLI exits zero when all evaluator criteria pass", () => {
  const result = runEvaluation(completeEvidence());

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.output.verified, true);
  assert.deepEqual(result.output.reasons, []);
});
