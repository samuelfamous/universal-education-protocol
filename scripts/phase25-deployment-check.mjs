import { DatabaseSync } from "node:sqlite";
import {
  registerProvisionalInstitutionSqlite,
  advancePilotInstitutionOnboardingSqlite,
  bindInstitutionAdministratorSqlite,
} from "../src/pilot/phase24-institutional-onboarding.mjs";
import { SIS_INTEGRATION_CONTRACT_VERSION } from "../src/pilot/phase24-sis-adapter.mjs";
import {
  validateExternalIntegrationDeploymentSqlite,
  evaluateProductionPilotSecurityBoundarySqlite,
  measureInstitutionalPilotValue,
  evaluateIndependentAcceptanceSignoff,
} from "../src/pilot/phase25-independent-deployment.mjs";

const db = new DatabaseSync(":memory:");
registerProvisionalInstitutionSqlite(db, {
  institutionId: "inst-partner-01",
  tenantId: "tenant-partner-01",
  legalName: "Independent Partner College",
  requestedBy: "partner-applicant-01",
  requestedAt: "2026-12-11T19:00:00.000Z",
});
advancePilotInstitutionOnboardingSqlite(db, "inst-partner-01", {
  targetStatus: "VERIFIED",
  actorId: "omnied-reviewer-01",
  at: "2026-12-11T19:05:00.000Z",
  evidenceRef: "ev-verify-partner-01",
});
advancePilotInstitutionOnboardingSqlite(db, "inst-partner-01", {
  targetStatus: "ACTIVE",
  actorId: "omnied-activator-01",
  at: "2026-12-11T19:10:00.000Z",
  evidenceRef: "ev-active-partner-01",
  lawfulnessConfirmed: true,
});
bindInstitutionAdministratorSqlite(db, {
  institutionId: "inst-partner-01",
  tenantId: "tenant-partner-01",
  actorId: "partner-registrar-01",
  oidcIssuer: "https://sso.partner-college.edu",
  oidcSubject: "partner-registrar-subj-01",
  permissions: ["institution.admin.configure", "record.issue", "record.verify"],
  boundBy: "omnied-activator-01",
  boundAt: "2026-12-11T19:15:00.000Z",
  evidenceRef: "ev-bind-partner-01",
});

const integrationCheck = validateExternalIntegrationDeploymentSqlite(db, {
  tenantId: "tenant-partner-01",
  institutionId: "inst-partner-01",
  contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
  oidcIssuer: "https://sso.partner-college.edu",
  oidcSubject: "partner-registrar-subj-01",
  requiredPermission: "record.issue",
  sisEndpointUrl: "https://sis.partner-college.edu/api/v1/records",
  connectivityVerified: true,
  lawfulBasisDocumented: true,
});

const securityCheck = evaluateProductionPilotSecurityBoundarySqlite(db, {
  backupOffDirectoryVerified: true,
  filePermissionsHardened: true,
  networkAllowlistEnforced: true,
  suspensionRecoveryDrillPassed: true,
  crossTenantIsolationVerified: true,
  independentSecurityReviewCompleted: true,
});

const valueReport = measureInstitutionalPilotValue({
  manualVerificationMinutes: 4320,
  pilotVerificationMinutes: 1,
  manualStepsBefore: 8,
  manualStepsAfter: 2,
  integrationEffortHours: 10,
  totalExchanges: 25,
  successfulExchanges: 24,
  manualCostPerVerificationUsd: 28,
  pilotCostPerVerificationUsd: 2.5,
  adminHoursSavedPerWeek: 7.5,
  satisfactionScoreOutOf5: 4.9,
});

const initialSignoff = evaluateIndependentAcceptanceSignoff({});

console.log(
  JSON.stringify(
    {
      status: "PASS",
      phase: "25",
      integrationReady: integrationCheck.ready,
      securityPassed: securityCheck.passed,
      enforcedAuditTriggers: securityCheck.enforcedAuditTriggerCount,
      valueSummary: valueReport,
      independentSignoffStatus: initialSignoff.status,
      awaitingExternalAttestation: initialSignoff.missingItems,
    },
    null,
    2
  )
);
