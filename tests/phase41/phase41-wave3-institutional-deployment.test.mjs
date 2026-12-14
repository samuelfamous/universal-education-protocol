import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  PHASE41_READINESS_TIERS,
  evaluatePhase41InstitutionalDeployment,
} from "../../src/pilot/phase41-institutional-deployment-layer.mjs";
import {
  registerProvisionalInstitutionSqlite,
  advancePilotInstitutionOnboardingSqlite,
  bindInstitutionAdministratorSqlite,
} from "../../src/pilot/phase24-institutional-onboarding.mjs";
import { ensurePilotExchangeSchema } from "../../src/pilot/phase24-record-exchange.mjs";
import { SIS_INTEGRATION_CONTRACT_VERSION } from "../../src/pilot/phase24-sis-adapter.mjs";
import { PHASE_40_VERIFIED_RUNTIME_DOMAINS } from "../../src/domain/omnied-implementation-maturity.mjs";

function setupActiveInstitutionDb() {
  const db = new DatabaseSync(":memory:");
  registerProvisionalInstitutionSqlite(db, {
    tenantId: "tenant-pilot-41",
    institutionId: "inst-pilot-41",
    legalName: "St. Jude Pilot Academy",
    requestedBy: "registrar@stjude-academy.edu",
    requestedAt: "2026-12-13T18:00:00.000Z",
  });
  advancePilotInstitutionOnboardingSqlite(db, "inst-pilot-41", {
    targetStatus: "VERIFIED",
    actorId: "governance-board@stjude-academy.edu",
    at: "2026-12-13T18:05:00.000Z",
    evidenceRef: "ev-charter-oidc-001",
    lawfulnessConfirmed: true,
  });
  advancePilotInstitutionOnboardingSqlite(db, "inst-pilot-41", {
    targetStatus: "ACTIVE",
    actorId: "governance-board@stjude-academy.edu",
    at: "2026-12-13T18:10:00.000Z",
    evidenceRef: "ev-activation-001",
    lawfulnessConfirmed: true,
  });
  bindInstitutionAdministratorSqlite(db, {
    tenantId: "tenant-pilot-41",
    institutionId: "inst-pilot-41",
    actorId: "actor-admin-41",
    oidcIssuer: "https://idp.stjude-academy.edu",
    oidcSubject: "admin-sub-41",
    boundBy: "governance-board@stjude-academy.edu",
    boundAt: "2026-12-13T18:15:00.000Z",
    evidenceRef: "ev-admin-binding-001",
    permissions: ["record.issue"],
  });
  ensurePilotExchangeSchema(db);
  return db;
}

const VALID_INVARIANTS = {
  offlineAuthorityPreserved: true,
  safeguardingPreemptionEnforced: true,
  piiRedactionEnforced: true,
};

const VALID_CONTINUITY = {
  cleanInstallVerified: true,
  upgradeAndRollbackVerified: true,
  backupVerified: true,
  restoreExercisePassed: true,
  incidentMonitoringVerified: true,
};

const VALID_SECURITY_CHECK = {
  backupOffDirectoryVerified: true,
  filePermissionsHardened: true,
  networkAllowlistEnforced: true,
  suspensionRecoveryDrillPassed: true,
  crossTenantIsolationVerified: true,
  independentSecurityReviewCompleted: true,
};

const VALID_CONFIG = {
  tenantId: "tenant-pilot-41",
  institutionId: "inst-pilot-41",
  contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
  oidcIssuer: "https://idp.stjude-academy.edu",
  oidcSubject: "admin-sub-41",
  sisEndpointUrl: "https://sis.stjude-academy.edu/api/uep",
  connectivityVerified: true,
  lawfulBasisDocumented: true,
};

test("Phase 41.3: distinguishes engineering readiness, pilot-ready pending signoff, and independently validated operation", () => {
  const engOnly = evaluatePhase41InstitutionalDeployment({
    invariants: VALID_INVARIANTS,
  });
  assert.equal(engOnly.classification, PHASE41_READINESS_TIERS.ENGINEERING_READINESS_VERIFIED);
  assert.equal(engOnly.workstreams["41.3.4_domain_readiness"], true);
  assert.equal(engOnly.workstreams["41.3.5_independent_evidence"], false);

  const db = setupActiveInstitutionDb();
  try {
    const pilotPending = evaluatePhase41InstitutionalDeployment({
      db,
      integrationConfig: VALID_CONFIG,
      securityCheck: VALID_SECURITY_CHECK,
      operationalContinuity: VALID_CONTINUITY,
      invariants: VALID_INVARIANTS,
    });
    assert.equal(pilotPending.classification, PHASE41_READINESS_TIERS.PRODUCTION_PILOT_READY_PENDING_SIGNOFF);
    assert.equal(pilotPending.workstreams["41.3.1_deployment_reproducibility"], true);
    assert.equal(pilotPending.workstreams["41.3.2_institutional_onboarding"], true);
    assert.equal(pilotPending.workstreams["41.3.3_operational_continuity"], true);
    assert.equal(pilotPending.workstreams["41.3.4_domain_readiness"], true);
    assert.equal(pilotPending.workstreams["41.3.5_independent_evidence"], false);

    const allSignoffs = Object.fromEntries(
      PHASE_40_VERIFIED_RUNTIME_DOMAINS.map((id) => [id, ["external_institution_signoff"]])
    );
    const signoffDigest = createHash("sha256").update("stjude-pilot-signoff-v1").digest("hex");
    const validated = evaluatePhase41InstitutionalDeployment({
      db,
      integrationConfig: VALID_CONFIG,
      securityCheck: VALID_SECURITY_CHECK,
      operationalContinuity: VALID_CONTINUITY,
      invariants: VALID_INVARIANTS,
      externalDomainSignoffs: allSignoffs,
      pilotDossier: {
        institutionId: "inst-pilot-41",
        tenantId: "tenant-pilot-41",
        partnerAcquisition: {
          institutionName: "St. Jude Pilot Academy",
          institutionType: "school",
          primaryContactEmail: "registrar@stjude-academy.edu",
          agreementSigned: true,
        },
        deployment: {
          independentlyControlled: true,
          operatorIsExternal: true,
          sqliteHardened: true,
          walModeEnabled: true,
          appendOnlyTriggersCount: 6,
          backupVerified: true,
        },
        integration: {
          oidcIssuer: "https://idp.stjude-academy.edu",
          oidcDiscoveryVerified: true,
          sisEndpointUrl: "https://sis.stjude-academy.edu/api/uep",
          sisContractConformancePassed: true,
        },
        liveExchange: {
          authorizedRecordsExchanged: 12,
          governanceRuleApplied: true,
          auditTrailVerified: true,
          unapprovedPiiLeakage: false,
        },
        securityValidation: {
          tenantIsolationVerified: true,
          authorityBoundariesVerified: true,
          suspensionDrillPassed: true,
          recoveryDrillPassed: true,
          incidentProcedureVerified: true,
          unauthorizedAccessIncidents: 0,
        },
        valueMeasurement: {
          manualMinutesSaved: 4200,
          manualStepsEliminated: 6,
          integrationHours: 8,
          reliabilityPercent: 99.9,
          institutionalSatisfactionScore: 4.8,
        },
        independentAcceptance: {
          approved: true,
          attestedBy: "principal@stjude-academy.edu",
          attestationRole: "Principal",
          attestedAt: "2026-12-13T19:00:00.000Z",
          signoffDigest,
        },
      },
    });
    assert.equal(validated.classification, PHASE41_READINESS_TIERS.INDEPENDENTLY_VALIDATED_INSTITUTIONAL_OPERATION);
    assert.equal(validated.workstreams["41.3.5_independent_evidence"], true);
  } finally {
    db.close();
  }
});

test("Phase 41.3 acceptance boundaries: blocks self-approval, placeholder config, simulated hardware, and weakened invariants", () => {
  const db = setupActiveInstitutionDb();
  try {
    const bad = evaluatePhase41InstitutionalDeployment({
      db,
      integrationConfig: {
        ...VALID_CONFIG,
        oidcIssuer: "https://idp.example.com",
        claimedProductionReady: true,
      },
      securityCheck: VALID_SECURITY_CHECK,
      operationalContinuity: VALID_CONTINUITY,
      hardwareEvidence: {
        claimedPhysicalValidation: true,
        isSimulatedBridge: true,
      },
      invariants: {
        offlineAuthorityPreserved: false,
        safeguardingPreemptionEnforced: true,
        piiRedactionEnforced: true,
      },
      pilotDossier: {
        institutionId: "inst-pilot-41",
        tenantId: "tenant-pilot-41",
        independentAcceptance: {
          approved: true,
          attestedBy: "admin@omnied.io",
          attestationRole: "Platform Admin",
          attestedAt: "2026-12-13T19:00:00.000Z",
          signoffDigest: "a".repeat(64),
        },
      },
    });
    assert.equal(bad.classification, PHASE41_READINESS_TIERS.ENGINEERING_READINESS_VERIFIED);
    assert.ok(bad.boundaryViolations.includes("BOUNDARY_WEAKENED_CORE_INVARIANTS"));
    assert.ok(bad.boundaryViolations.includes("BOUNDARY_SIMULATED_HARDWARE_CLAIMED_AS_PHYSICAL"));
    assert.ok(bad.boundaryViolations.includes("BOUNDARY_PLACEHOLDER_INTEGRATION_CONFIG"));
    assert.ok(bad.boundaryViolations.includes("BOUNDARY_SELF_APPROVAL_PROHIBITED"));
  } finally {
    db.close();
  }
});
