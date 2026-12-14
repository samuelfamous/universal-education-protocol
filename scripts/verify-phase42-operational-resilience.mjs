import fs from "node:fs";
import { canonicalJson, sha256Hex } from "./generate-phase42-partner-handoff.mjs";

export function evaluatePhase42OperationalResilience(input = {}) {
  const {
    tenantId,
    institutionId,
    backupAndRecovery = {}, // 42.6.1
    upgradeAndMigration = {}, // 42.6.2
    incidentManagement = {}, // 42.6.3
    monitoringAndObservability = {}, // 42.6.4
    realOfflineAcceptance = {}, // 42.6.5
    lowDataAndDeviceAcceptance = {}, // 42.6.6
    operationalExercise = {}, // 42.6.7
    nowMs = Date.now(),
  } = input;

  if (!tenantId || !institutionId) {
    throw new Error("tenantId and institutionId are required");
  }

  const reasons = [];

  // 42.6.1 Backup and Recovery
  if (backupAndRecovery.consistentBackupVerified !== true) reasons.push("42_6_1_backup_unverified");
  if (backupAndRecovery.restorationVerified !== true) reasons.push("42_6_1_restore_unverified");
  if (backupAndRecovery.postRestoreTriggersIntact !== true) reasons.push("42_6_1_triggers_compromised");
  if (
    typeof backupAndRecovery.measuredRpoSeconds !== "number" ||
    typeof backupAndRecovery.maxRpoSeconds !== "number" ||
    backupAndRecovery.measuredRpoSeconds > backupAndRecovery.maxRpoSeconds
  ) {
    reasons.push("42_6_1_rpo_exceeded_or_missing");
  }
  if (
    typeof backupAndRecovery.measuredRtoSeconds !== "number" ||
    typeof backupAndRecovery.maxRtoSeconds !== "number" ||
    backupAndRecovery.measuredRtoSeconds > backupAndRecovery.maxRtoSeconds
  ) {
    reasons.push("42_6_1_rto_exceeded_or_missing");
  }

  // 42.6.2 Upgrade and Migration Resilience
  if (upgradeAndMigration.cleanUpgradeVerified !== true) reasons.push("42_6_2_clean_upgrade_unverified");
  if (upgradeAndMigration.migrationChecksumVerified !== true) reasons.push("42_6_2_migration_checksum_unverified");
  if (upgradeAndMigration.interruptedUpgradeRecovered !== true) reasons.push("42_6_2_interrupted_upgrade_unverified");
  if (upgradeAndMigration.rollbackOrForwardRecoveryVerified !== true) reasons.push("42_6_2_recovery_procedure_unverified");

  // 42.6.3 Incident Management
  if (incidentManagement.escalationWorkflowVerified !== true) reasons.push("42_6_3_escalation_unverified");
  if (incidentManagement.evidencePreserved !== true) reasons.push("42_6_3_evidence_not_preserved");
  if (incidentManagement.appendOnlyAuditHistory !== true) reasons.push("42_6_3_audit_history_mutable");

  // 42.6.4 Monitoring and Observability
  if (monitoringAndObservability.healthEndpointsVerified !== true) reasons.push("42_6_4_health_endpoints_unverified");
  if (monitoringAndObservability.authFailureMetricsRecorded !== true) reasons.push("42_6_4_auth_metrics_missing");
  if (monitoringAndObservability.syncStatusTracked !== true) reasons.push("42_6_4_sync_status_missing");
  if (monitoringAndObservability.piiRedactedInDiagnostics !== true) reasons.push("42_6_4_pii_leak_risk");

  // 42.6.5 Real Offline Acceptance
  if (realOfflineAcceptance.disconnectedCaptureVerified !== true) reasons.push("42_6_5_disconnected_capture_unverified");
  if (realOfflineAcceptance.interruptedSyncResumed !== true) reasons.push("42_6_5_interrupted_sync_unverified");
  if (realOfflineAcceptance.multiDeviceContinuityVerified !== true) reasons.push("42_6_5_multi_device_unverified");
  if (realOfflineAcceptance.conflictEscalatedToHuman !== true) reasons.push("42_6_5_conflict_auto_resolved");
  if (realOfflineAcceptance.offlineAuthorityDriftBlocked !== true) reasons.push("42_6_5_offline_authority_drift_unblocked");
  if (realOfflineAcceptance.safeguardingDualReviewEnforced !== true) reasons.push("42_6_5_safeguarding_unprotected");

  // 42.6.6 Low-Data and Affordable Device Acceptance
  if (lowDataAndDeviceAcceptance.meteredNetworkTested !== true) reasons.push("42_6_6_metered_network_untested");
  if (lowDataAndDeviceAcceptance.bandwidthBudgetEnforced !== true) reasons.push("42_6_6_bandwidth_budget_unenforced");
  if (lowDataAndDeviceAcceptance.incrementalDeltaSyncVerified !== true) reasons.push("42_6_6_delta_sync_unverified");
  if (lowDataAndDeviceAcceptance.affordableAndroidDeviceVerified !== true) reasons.push("42_6_6_affordable_android_unverified");
  if (lowDataAndDeviceAcceptance.batteryAndStorageWithinBudget !== true) reasons.push("42_6_6_device_resource_budget_exceeded");

  // 42.6.7 Institutional Operational Exercise
  if (operationalExercise.fullWorkflowExecuted !== true) reasons.push("42_6_7_full_workflow_unexecuted");
  if (operationalExercise.outageAndRecoveryExercised !== true) reasons.push("42_6_7_outage_drill_unexecuted");
  if (operationalExercise.independentReviewableEvidenceProduced !== true) reasons.push("42_6_7_reviewable_evidence_missing");

  const verified = reasons.length === 0;
  const record = {
    schemaVersion: "omnied.phase42-6-operational-resilience.v1",
    stage: "42.6",
    evaluatedAt: new Date(nowMs).toISOString(),
    tenantId,
    institutionId,
    evidenceLevel: verified ? "OPERATIONALLY_VERIFIED" : "OPERATIONAL_VERIFICATION_PENDING",
    verified,
    reasons: Object.freeze(reasons),
  };
  record.evidenceDigest = sha256Hex(canonicalJson(record));
  return Object.freeze(record);
}
import { fileURLToPath as __fileURLToPath } from "node:url";
if (process.argv[1] === __fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf("--input");
  const payload = inputIdx !== -1 && args[inputIdx + 1]
    ? JSON.parse(fs.readFileSync(args[inputIdx + 1], "utf8"))
    : { tenantId: "pending-tenant", institutionId: "pending-institution" };
  const result = await evaluatePhase42OperationalResilience(payload);
  console.log(JSON.stringify(result, null, 2));
  if (result?.status === "FAIL" || result?.overallStatus === "NO_GO") process.exit(1);
}
