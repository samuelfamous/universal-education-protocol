import test from "node:test";
import assert from "node:assert/strict";
import {
  PHASE42_FINAL_CLASSIFICATIONS,
  aggregateIsolatedCohortTelemetry,
  evaluateWave42Point5PilotOperationalReadiness,
  evaluatePhase42FinalPromotionGate,
} from "../../src/governance/wave42-5-pilot-readiness-and-promotion-gate.mjs";

test("Wave 42.5.1: isolates suspended/unverified institutions and strips PII and credentials from cohort telemetry", () => {
  const summary = aggregateIsolatedCohortTelemetry([
    {
      tenantId: "tenant-1",
      institutionId: "inst-1",
      institutionStatus: "ACTIVE_INDEPENDENT_PILOT",
      offlineActionsSynced: 25,
      recordsExchangesCompleted: 4,
      safeguardingExceptionsResolved: 1,
      backupVerified: true,
      sqlitePermissions0600: true,
      criticalSecurityAlerts: 0,
      email: "registrar@school.edu",
      accessToken: "secret-jwt-value",
      nested: { contact: "admin@school.edu" },
    },
    {
      tenantId: "tenant-2",
      institutionId: "inst-2",
      institutionStatus: "SUSPENDED",
      offlineActionsSynced: 500,
    },
    {
      tenantId: "tenant-3",
      institutionId: "inst-3",
      institutionStatus: "PROVISIONAL",
      offlineActionsSynced: 300,
    },
  ]);

  assert.equal(summary.activeInstitutionCount, 1);
  assert.equal(summary.isolatedInstitutionCount, 2);
  assert.equal(summary.totalSyncedActions, 25);
  assert.equal(summary.activeCohort[0].email, undefined);
  assert.equal(summary.activeCohort[0].accessToken, undefined);
  assert.equal(summary.activeCohort[0].nested, undefined);
  assert.equal(JSON.stringify(summary).includes("registrar@school.edu"), false);
  assert.equal(JSON.stringify(summary).includes("secret-jwt-value"), false);
});

test("Wave 42.5.2: evaluates pilot operational readiness and fails closed on missing backup, safeguarding, or academic review boundaries", () => {
  const incomplete = evaluateWave42Point5PilotOperationalReadiness({
    tenantId: "tenant-1",
    institutionId: "inst-1",
    institutionStatus: "ACTIVE_INDEPENDENT_PILOT",
    sqlitePosture: { singleAuthoritativeProfile: true, permissions0600: false, triggersActive: true },
    backupAssurance: { assuredBackupVerified: false, restoreDrillVerified: true },
    safeguardingControls: { dualReviewerEnforced: true, unverifiedOfflineHandoverBlocked: false },
    academicGovernanceControls: { humanReviewRequired: true, automatedCreditDecisionBlocked: false },
    criticalSecurityAlerts: 1,
  });

  assert.equal(incomplete.ready, false);
  assert.ok(incomplete.blockers.includes("sqlite_production_posture_incomplete"));
  assert.ok(incomplete.blockers.includes("assured_backup_or_restore_drill_unverified"));
  assert.ok(incomplete.blockers.includes("child_safeguarding_controls_incomplete"));
  assert.ok(incomplete.blockers.includes("human_academic_governance_boundary_violated"));
  assert.ok(incomplete.blockers.includes("unresolved_critical_security_alerts"));
});

test("Wave 42.5.3: keeps classification at ENGINEERING_AND_SIMULATION_VERIFIED when Wave 42.3/42.4 are simulated or external signoff is pending", () => {
  const readiness = evaluateWave42Point5PilotOperationalReadiness({
    tenantId: "tenant-1",
    institutionId: "inst-1",
    institutionStatus: "ACTIVE_INDEPENDENT_PILOT",
    sqlitePosture: { singleAuthoritativeProfile: true, permissions0600: true, triggersActive: true },
    backupAssurance: { assuredBackupVerified: true, restoreDrillVerified: true },
    safeguardingControls: { dualReviewerEnforced: true, unverifiedOfflineHandoverBlocked: true },
    academicGovernanceControls: { humanReviewRequired: true, automatedCreditDecisionBlocked: true },
    criticalSecurityAlerts: 0,
  });

  const holdResult = evaluatePhase42FinalPromotionGate({
    wave42Point1: { passed: true },
    wave42Point2: { passed: true },
    wave42Point3: { classification: "SIMULATED", verifiedRealDevice: false },
    wave42Point4: { classification: "SIMULATED_PROVIDER", verifiedExternalInstitution: false },
    wave42Point5Readiness: readiness,
    externalInstitutionalSignoff: null,
  });

  assert.equal(holdResult.decision, "HOLD");
  assert.equal(holdResult.promoted, false);
  assert.equal(holdResult.classification, PHASE42_FINAL_CLASSIFICATIONS.ENGINEERING_AND_SIMULATION_VERIFIED);
  assert.ok(holdResult.blockingReasons.includes("wave42_3_simulated_device_evidence_cannot_promote"));
  assert.ok(holdResult.blockingReasons.includes("wave42_4_simulated_oidc_provider_cannot_promote"));
  assert.ok(holdResult.blockingReasons.includes("external_institutional_signoff_pending"));
});

test("Wave 42.5.3: blocks internal self-approval with HOLD_POLICY_OR_INTEGRITY_VIOLATION and promotes only with complete independent external evidence", () => {
  const readiness = evaluateWave42Point5PilotOperationalReadiness({
    tenantId: "tenant-1",
    institutionId: "inst-1",
    institutionStatus: "ACTIVE_INDEPENDENT_PILOT",
    sqlitePosture: { singleAuthoritativeProfile: true, permissions0600: true, triggersActive: true },
    backupAssurance: { assuredBackupVerified: true, restoreDrillVerified: true },
    safeguardingControls: { dualReviewerEnforced: true, unverifiedOfflineHandoverBlocked: true },
    academicGovernanceControls: { humanReviewRequired: true, automatedCreditDecisionBlocked: true },
    criticalSecurityAlerts: 0,
  });

  const selfApprovalAttempt = evaluatePhase42FinalPromotionGate({
    wave42Point1: { passed: true },
    wave42Point2: { passed: true },
    wave42Point3: { classification: "VERIFIED_REAL_DEVICE", verifiedRealDevice: true },
    wave42Point4: { classification: "VERIFIED_REAL_INSTITUTIONAL_INTEGRATION", verifiedExternalInstitution: true },
    wave42Point5Readiness: readiness,
    externalInstitutionalSignoff: {
      institutionDomain: "partner-university.edu",
      authorizedOfficerId: "internal-author",
      evidenceBundleDigest: "a".repeat(64),
      selfApproved: true,
    },
  });

  assert.equal(selfApprovalAttempt.decision, "HOLD");
  assert.equal(selfApprovalAttempt.promoted, false);
  assert.equal(selfApprovalAttempt.classification, PHASE42_FINAL_CLASSIFICATIONS.HOLD_POLICY_OR_INTEGRITY_VIOLATION);

  const validPromotion = evaluatePhase42FinalPromotionGate({
    wave42Point1: { passed: true },
    wave42Point2: { passed: true },
    wave42Point3: { classification: "VERIFIED_REAL_DEVICE", verifiedRealDevice: true },
    wave42Point4: { classification: "VERIFIED_REAL_INSTITUTIONAL_INTEGRATION", verifiedExternalInstitution: true },
    wave42Point5Readiness: readiness,
    externalInstitutionalSignoff: {
      institutionDomain: "partner-university.edu",
      authorizedOfficerId: "provost-registrar-officer-01",
      evidenceBundleDigest: "b".repeat(64),
    },
  });

  assert.equal(validPromotion.decision, "PROMOTE");
  assert.equal(validPromotion.promoted, true);
  assert.equal(
    validPromotion.classification,
    PHASE42_FINAL_CLASSIFICATIONS.INDEPENDENTLY_VALIDATED_PILOT_OPERATION
  );
  assert.ok(validPromotion.promotionReceiptId.startsWith("promo-42-"));
});
