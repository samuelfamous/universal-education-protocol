import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePhase27Adoption,
  PHASE27_DECISIONS,
} from "../../src/adoption/phase27-real-adoption.mjs";

function buildCompleteAdoptionRecord() {
  return {
    scopeBoundary: {
      singleAuthoritativeSqlite: true,
      noNationwideDatabase: true,
      noSisReplacement: true,
      noPrematureMultiRegion: true,
    },
    partnerAcquisition: {
      institutionAgreed: true,
      institutionName: "Chesapeake Community College",
      legalIdentityRef: "EIN-52-0000001",
      sponsorEmail: "provost@chesapeake.edu",
    },
    pilotQualification: {
      recordsExchangeProblem: "Cross-institution transfer credit and transcript verification",
      authorizedDataOwner: "Office of the Registrar",
      technicalContactEmail: "sis-ops@chesapeake.edu",
      responsibilitiesAgreed: true,
      legalAndPrivacyBasisConfirmed: true,
    },
    independentDeployment: {
      independentlyControlled: true,
      controllingOperator: "Chesapeake Institutional IT",
      sqlitePermissionsHardened: true,
      walModeVerified: true,
      appendOnlyTriggersVerified: true,
    },
    realIntegration: {
      identityProviderUrl: "https://sso.chesapeake.edu",
      identityProviderConnected: true,
      sisEndpointUrl: "https://banner.chesapeake.edu/api/records",
      sisConnected: true,
    },
    liveExchange: {
      issuingInstitutionId: "inst-chesapeake-cc",
      verifyingInstitutionId: "inst-patapsco-univ",
      recordIssuedByInstitutionA: true,
      verificationCompletedByInstitutionB: true,
      provenanceAndAuthorityVerified: true,
      auditHistoryInspected: true,
    },
    independentAssurance: {
      tenantIsolationReviewed: true,
      authorityBoundariesReviewed: true,
      privacyControlsReviewed: true,
      operationalSafeguardsReviewed: true,
      unauthorizedAccessFailures: 0,
    },
    valueEvaluation: {
      baselineVerificationMinutes: 1440,
      actualVerificationMinutes: 12,
      baselineManualSteps: 9,
      actualManualSteps: 2,
      exchangeSuccessRatePercent: 100.0,
      dataCorrectnessVerified: true,
      institutionAccepted: true,
      acceptedBy: "registrar@chesapeake.edu",
      acceptedRole: "Registrar & Institutional Data Steward",
      acceptedAt: "2026-12-11T19:45:00.000Z",
    },
  };
}

describe("Phase 27 real institutional adoption evaluation", () => {
  it("returns GO when cross-institution verification succeeds with measured value and independent acceptance", () => {
    const report = evaluatePhase27Adoption(buildCompleteAdoptionRecord());
    assert.equal(report.decision, PHASE27_DECISIONS.GO);
    assert.equal(report.blockingIssues.length, 0);
    assert.equal(report.outstandingEvidence.length, 0);
    assert.equal(report.workstreams["27.7_value_evaluation"], true);
  });

  it("returns CONDITIONAL_GO when workstreams 27.1-27.6 pass but acceptance sign-off is pending", () => {
    const record = buildCompleteAdoptionRecord();
    record.valueEvaluation.institutionAccepted = false;
    const report = evaluatePhase27Adoption(record);
    assert.equal(report.decision, PHASE27_DECISIONS.CONDITIONAL_GO);
    assert.equal(report.blockingIssues.length, 0);
    assert.ok(report.outstandingEvidence.length >= 1);
  });

  it("returns NO_GO when scope boundary is violated or actuals fail to improve over baseline", () => {
    const noImprovement = buildCompleteAdoptionRecord();
    noImprovement.valueEvaluation.actualVerificationMinutes = 1440;
    const r1 = evaluatePhase27Adoption(noImprovement);
    assert.equal(r1.decision, PHASE27_DECISIONS.NO_GO);

    const scopeViolation = buildCompleteAdoptionRecord();
    scopeViolation.scopeBoundary.singleAuthoritativeSqlite = false;
    const r2 = evaluatePhase27Adoption(scopeViolation);
    assert.equal(r2.decision, PHASE27_DECISIONS.NO_GO);
  });
});
