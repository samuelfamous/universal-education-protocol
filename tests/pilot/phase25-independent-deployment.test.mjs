import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  registerProvisionalInstitutionSqlite,
  advancePilotInstitutionOnboardingSqlite,
  bindInstitutionAdministratorSqlite,
} from "../../src/pilot/phase24-institutional-onboarding.mjs";
import { SIS_INTEGRATION_CONTRACT_VERSION } from "../../src/pilot/phase24-sis-adapter.mjs";
import {
  validateExternalIntegrationDeploymentSqlite,
  evaluateProductionPilotSecurityBoundarySqlite,
  measureInstitutionalPilotValue,
  evaluateIndependentAcceptanceSignoff,
} from "../../src/pilot/phase25-independent-deployment.mjs";

describe("Phase 25 independent institutional deployment foundation", () => {
  it("validates external integration deployment, security posture, value metrics, and independent signoff", () => {
    const db = new DatabaseSync(":memory:");
    registerProvisionalInstitutionSqlite(db, {
      institutionId: "inst-ind-01",
      tenantId: "tenant-ind-01",
      legalName: "Independent Pilot Institute",
      requestedBy: "ind-req-01",
      requestedAt: "2026-12-11T19:00:00.000Z",
    });
    advancePilotInstitutionOnboardingSqlite(db, "inst-ind-01", {
      targetStatus: "VERIFIED",
      actorId: "rev-01",
      at: "2026-12-11T19:01:00.000Z",
      evidenceRef: "ev-ver-01",
    });
    advancePilotInstitutionOnboardingSqlite(db, "inst-ind-01", {
      targetStatus: "ACTIVE",
      actorId: "act-01",
      at: "2026-12-11T19:02:00.000Z",
      evidenceRef: "ev-act-01",
      lawfulnessConfirmed: true,
    });
    bindInstitutionAdministratorSqlite(db, {
      institutionId: "inst-ind-01",
      tenantId: "tenant-ind-01",
      actorId: "ind-admin-01",
      oidcIssuer: "https://idp.ind-pilot.edu",
      oidcSubject: "subj-ind-admin-01",
      permissions: ["record.issue"],
      boundBy: "act-01",
      boundAt: "2026-12-11T19:03:00.000Z",
      evidenceRef: "ev-bind-01",
    });

    const integration = validateExternalIntegrationDeploymentSqlite(db, {
      tenantId: "tenant-ind-01",
      institutionId: "inst-ind-01",
      contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
      oidcIssuer: "https://idp.ind-pilot.edu",
      oidcSubject: "subj-ind-admin-01",
      requiredPermission: "record.issue",
      sisEndpointUrl: "https://sis.ind-pilot.edu/v1/exchange",
      connectivityVerified: true,
      lawfulBasisDocumented: true,
    });
    assert.equal(integration.ready, true);
    assert.equal(integration.blockers.length, 0);

    const security = evaluateProductionPilotSecurityBoundarySqlite(db, {
      backupOffDirectoryVerified: true,
      filePermissionsHardened: true,
      networkAllowlistEnforced: true,
      suspensionRecoveryDrillPassed: true,
      crossTenantIsolationVerified: true,
      independentSecurityReviewCompleted: true,
    });
    assert.equal(security.passed, true);
    assert.equal(security.enforcedAuditTriggerCount, 6);

    const metrics = measureInstitutionalPilotValue({
      manualVerificationMinutes: 2880,
      pilotVerificationMinutes: 2,
      manualStepsBefore: 6,
      manualStepsAfter: 1,
      integrationEffortHours: 8,
      totalExchanges: 20,
      successfulExchanges: 20,
      manualCostPerVerificationUsd: 25,
      pilotCostPerVerificationUsd: 2,
      adminHoursSavedPerWeek: 5,
      satisfactionScoreOutOf5: 4.8,
    });
    assert.equal(metrics.turnaround.minutesSaved, 2878);
    assert.equal(metrics.manualStepsEliminated, 5);
    assert.equal(metrics.exchangeSuccessRatePercent, 100);
    assert.equal(metrics.costPerSuccessfulVerification.costSavingsPerVerificationUsd, 23);

    const pendingSignoff = evaluateIndependentAcceptanceSignoff({
      onboardingCompleted: true,
      externalIntegrationVerified: true,
    });
    assert.equal(pendingSignoff.status, "PENDING_INDEPENDENT_EVIDENCE");

    const acceptedSignoff = evaluateIndependentAcceptanceSignoff({
      independentInstitutionId: "inst-ind-01",
      institutionalSignatory: "Dr. Morgan Vance, VP of Academic Affairs",
      signedAt: "2026-12-11T19:30:00.000Z",
      evidenceBundleRef: "pilot-bundle-ind-01-2026-12-11",
      onboardingCompleted: true,
      externalIntegrationVerified: true,
      authorizedExchangesValidated: true,
      operationalAndSecurityVerified: true,
      measurableValueConfirmed: true,
    });
    assert.equal(acceptedSignoff.status, "INDEPENDENT_PILOT_ACCEPTED");
  });
});
