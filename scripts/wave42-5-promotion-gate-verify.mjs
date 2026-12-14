import {
  aggregateIsolatedCohortTelemetry,
  evaluateWave42Point5PilotOperationalReadiness,
  evaluatePhase42FinalPromotionGate,
} from "../src/governance/wave42-5-pilot-readiness-and-promotion-gate.mjs";

const telemetry = aggregateIsolatedCohortTelemetry([
  {
    tenantId: "tenant-pilot-alpha",
    institutionId: "inst-alpha-01",
    institutionStatus: "ACTIVE_INDEPENDENT_PILOT",
    offlineActionsSynced: 42,
    recordsExchangesCompleted: 6,
    safeguardingExceptionsResolved: 1,
    backupVerified: true,
    sqlitePermissions0600: true,
    criticalSecurityAlerts: 0,
    studentEmail: "leak-attempt@school.edu",
    authorization: "Bearer secret-token",
  },
  {
    tenantId: "tenant-suspended-beta",
    institutionId: "inst-beta-02",
    institutionStatus: "SUSPENDED",
    offlineActionsSynced: 999,
  },
]);

const readiness = evaluateWave42Point5PilotOperationalReadiness({
  tenantId: "tenant-pilot-alpha",
  institutionId: "inst-alpha-01",
  institutionStatus: "ACTIVE_INDEPENDENT_PILOT",
  sqlitePosture: {
    singleAuthoritativeProfile: true,
    permissions0600: true,
    triggersActive: true,
  },
  backupAssurance: {
    assuredBackupVerified: true,
    restoreDrillVerified: true,
  },
  safeguardingControls: {
    dualReviewerEnforced: true,
    unverifiedOfflineHandoverBlocked: true,
  },
  academicGovernanceControls: {
    humanReviewRequired: true,
    automatedCreditDecisionBlocked: true,
  },
  criticalSecurityAlerts: 0,
});

const baselineGate = evaluatePhase42FinalPromotionGate({
  wave42Point1: { passed: true },
  wave42Point2: { passed: true },
  wave42Point3: { classification: "SIMULATED", verifiedRealDevice: false },
  wave42Point4: { classification: "SIMULATED_PROVIDER", verifiedExternalInstitution: false },
  wave42Point5Readiness: readiness,
  externalInstitutionalSignoff: null,
});

console.log(JSON.stringify({
  wave: "42.5",
  cohortTelemetryIsolation: {
    activeInstitutions: telemetry.activeInstitutionCount,
    isolatedInstitutions: telemetry.isolatedInstitutionCount,
    piiStripped: telemetry.activeCohort[0].studentEmail === undefined,
    tokenStripped: telemetry.activeCohort[0].authorization === undefined,
  },
  operationalReadiness: readiness.ready,
  baselinePromotionGate: {
    decision: baselineGate.decision,
    classification: baselineGate.classification,
    promoted: baselineGate.promoted,
    blockingReasons: baselineGate.blockingReasons,
  },
}, null, 2));
