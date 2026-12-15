import test from "node:test";
import assert from "node:assert/strict";
import { runPhase42Point2Verification } from "../../scripts/phase42-2-domain-journey-verify.mjs";
import { PHASE42_VALIDATION_STATES } from "../../src/pilot/phase42-real-world-validation.mjs";

test("Phase 42.2: verifies 15-domain single-tenant institutional journey while keeping external signoff gated", async () => {
  const report = await runPhase42Point2Verification();
  assert.equal(report.status, "PASS");
  assert.equal(report.canonicalDomainCount, 15);
  assert.equal(report.crossDomainFlowsVerified.length, 7);
  assert.equal(report.institutionalJourney.all15DomainsExercised, true);
  assert.equal(report.institutionalJourney.sharedAuthorityVerified, true);
  assert.equal(report.institutionalJourney.reportingReconciled, true);
  assert.equal(report.safetyInvariants.unauthenticatedDenied, true);
  assert.equal(report.safetyInvariants.crossTenantDenied, true);
  assert.equal(report.safetyInvariants.aiProtectedDecisionBlocked, true);
  assert.equal(report.safetyInvariants.offlineCustodyGrantBlocked, true);
  assert.equal(report.safetyInvariants.all15DomainsGatedPendingExternalSignoff, true);
  assert.equal(report.phase42PillarStatus.pillar_42_2_complete_institutional_journey, false);
  assert.equal(report.phase42PillarStatus.pillar_42_6_independent_acceptance, false);
  assert.equal(report.phase42PillarStatus.validationState, PHASE42_VALIDATION_STATES.ENGINEERING_AND_SIMULATION_VERIFIED);
});
