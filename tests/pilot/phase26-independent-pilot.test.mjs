import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePhase26Pilot,
  PHASE26_DECISIONS,
} from "../../src/pilot/phase26-independent-pilot.mjs";

function buildCompleteDossier() {
  return {
    institutionId: "inst-chesapeake-cc",
    tenantId: "tenant-chesapeake-cc",
    partnerAcquisition: {
      institutionName: "Chesapeake Community College",
      institutionType: "university",
      primaryContactEmail: "registrar@chesapeake.edu",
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
      oidcIssuer: "https://idp.chesapeake.edu",
      oidcDiscoveryVerified: true,
      sisEndpointUrl: "https://sis.chesapeake.edu/api/uep/v1/records",
      sisContractConformancePassed: true,
    },
    liveExchange: {
      authorizedRecordsExchanged: 25,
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
      manualMinutesSaved: 480,
      manualStepsEliminated: 6,
      integrationHours: 14,
      reliabilityPercent: 99.95,
      institutionalSatisfactionScore: 4.7,
    },
    independentAcceptance: {
      approved: true,
      attestedBy: "registrar@chesapeake.edu",
      attestationRole: "Chief Registrar & Institutional Data Steward",
      attestedAt: "2026-12-11T19:30:00.000Z",
      signoffDigest: "a".repeat(64),
    },
  };
}

describe("Phase 26 independent institutional pilot evaluation", () => {
  it("returns GO when an independent institution completes all 7 workstreams and validates value and safety", () => {
    const result = evaluatePhase26Pilot(buildCompleteDossier());
    assert.equal(result.decision, PHASE26_DECISIONS.GO);
    assert.equal(result.blockingIssues.length, 0);
    assert.equal(result.outstandingEvidence.length, 0);
    assert.equal(result.workstreams["26.7_independent_acceptance"], true);
  });

  it("returns CONDITIONAL_GO when deployment, integration, exchange, and security pass but signoff is pending", () => {
    const dossier = buildCompleteDossier();
    dossier.independentAcceptance = { approved: false };
    const result = evaluatePhase26Pilot(dossier);
    assert.equal(result.decision, PHASE26_DECISIONS.CONDITIONAL_GO);
    assert.equal(result.blockingIssues.length, 0);
    assert.equal(result.outstandingEvidence.length, 1);
  });

  it("returns NO_GO on self-approval, tenant isolation failure, or unmet value threshold", () => {
    const selfApproved = buildCompleteDossier();
    selfApproved.independentAcceptance.attestedBy = "admin@omnied.io";
    const r1 = evaluatePhase26Pilot(selfApproved);
    assert.equal(r1.decision, PHASE26_DECISIONS.NO_GO);

    const securityFailed = buildCompleteDossier();
    securityFailed.securityValidation.tenantIsolationVerified = false;
    const r2 = evaluatePhase26Pilot(securityFailed);
    assert.equal(r2.decision, PHASE26_DECISIONS.NO_GO);

    const lowValue = buildCompleteDossier();
    lowValue.valueMeasurement.manualMinutesSaved = 0;
    const r3 = evaluatePhase26Pilot(lowValue);
    assert.equal(r3.decision, PHASE26_DECISIONS.NO_GO);
  });
});
