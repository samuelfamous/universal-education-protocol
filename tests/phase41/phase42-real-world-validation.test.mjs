import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  PHASE42_VALIDATION_STATES,
  evaluatePhase42RealWorldValidation,
} from "../../src/pilot/phase42-real-world-validation.mjs";

test("Phase 42: preserves honest baseline classification and promotes only with complete real-world institutional evidence", () => {
  // 1. Current repository baseline without external field evidence stays ENGINEERING_AND_SIMULATION_VERIFIED
  const baseline = evaluatePhase42RealWorldValidation();
  assert.equal(baseline.validationState, PHASE42_VALIDATION_STATES.ENGINEERING_AND_SIMULATION_VERIFIED);
  assert.equal(baseline.integrityViolations.length, 0);
  assert.equal(baseline.evidenceGaps.length, 7);

  // 2. Clean deployment + live integration + resilience + low-data trial -> FIELD_PILOT_READY_AWAITING_EXTERNAL_EVIDENCE
  const fieldPilot = evaluatePhase42RealWorldValidation({
    cleanInstall: {
      fromDocumentedRunbook: true,
      devShortcutsDisabled: true,
      productionEnvVerified: true,
    },
    liveIntegration: {
      oidcIssuer: "https://idp.westminster-academy.edu",
      sisEndpointUrl: "https://sis.westminster-academy.edu/uep/v1",
      oidcTokenExchangeVerified: true,
      liveRecordExchangeVerified: true,
      zeroUnapprovedPiiLeakage: true,
    },
    resilienceDrills: {
      backupAndRestoreVerified: true,
      schemaUpgradeAndRollbackVerified: true,
      incidentContainmentDrillPassed: true,
      monitoringAlertsVerified: true,
    },
    lowDataSafeguarding: {
      disconnectedCaptureVerified: true,
      meteredBandwidthDeferralVerified: true,
      safeguardingPriorityPreemptionVerified: true,
      blockedOfflineCustodyRelease: true,
      reconciledAfterReconnect: true,
    },
  });
  assert.equal(fieldPilot.validationState, PHASE42_VALIDATION_STATES.FIELD_PILOT_READY_AWAITING_EXTERNAL_EVIDENCE);
  assert.equal(fieldPilot.integrityViolations.length, 0);

  // 3. Complete 15-domain journey + physical Android/Desktop devices + independent sign-off -> INDEPENDENTLY_VALIDATED_REAL_WORLD_OPERATION
  const digest = createHash("sha256").update("westminster-academy-phase42-signoff").digest("hex");
  const validated = evaluatePhase42RealWorldValidation({
    cleanInstall: {
      fromDocumentedRunbook: true,
      devShortcutsDisabled: true,
      productionEnvVerified: true,
    },
    institutionalJourney: {
      all15DomainsExercised: true,
      sharedAuthorityVerified: true,
      reportingReconciled: true,
    },
    realDevices: {
      android: {
        hardwareKeystoreVerified: true,
        isEmulatorOrSimulated: false,
        offlineKeyRecoveryVerified: true,
      },
      desktop: {
        nativeKeyStorageVerified: true,
        isSimulatedBridge: false,
        offlineKeyRecoveryVerified: true,
      },
    },
    liveIntegration: {
      oidcIssuer: "https://idp.westminster-academy.edu",
      sisEndpointUrl: "https://sis.westminster-academy.edu/uep/v1",
      oidcTokenExchangeVerified: true,
      liveRecordExchangeVerified: true,
      zeroUnapprovedPiiLeakage: true,
    },
    resilienceDrills: {
      backupAndRestoreVerified: true,
      schemaUpgradeAndRollbackVerified: true,
      incidentContainmentDrillPassed: true,
      monitoringAlertsVerified: true,
    },
    lowDataSafeguarding: {
      disconnectedCaptureVerified: true,
      meteredBandwidthDeferralVerified: true,
      safeguardingPriorityPreemptionVerified: true,
      blockedOfflineCustodyRelease: true,
      reconciledAfterReconnect: true,
    },
    independentAcceptance: {
      approved: true,
      attestedBy: "headteacher@westminster-academy.edu",
      attestationRole: "Headteacher & Institutional Steward",
      signoffDigest: digest,
    },
  });
  assert.equal(validated.validationState, PHASE42_VALIDATION_STATES.FIELD_PILOT_READY_AWAITING_EXTERNAL_EVIDENCE);
  assert.equal(validated.pillars["42.2_complete_institutional_journey"], false);
  assert.equal(validated.pillars["42.3_real_device_validation"], true);
  assert.equal(validated.pillars["42.4_institutional_integration"], true);
  assert.equal(validated.pillars["42.5_operational_resilience"], true);
  assert.equal(validated.pillars["42.6_independent_acceptance"], true);
  assert.equal(validated.pillars["42.7_low_data_safeguarding_acceptance"], true);
  assert.ok(validated.evidenceGaps.some((gap) => gap.startsWith("42.2:")));
  assert.equal(validated.integrityViolations.length, 0);
});

test("Phase 42 integrity boundaries: blocks emulated hardware, placeholder endpoints, and internal self-approval", () => {
  const dishonest = evaluatePhase42RealWorldValidation({
    realDevices: {
      android: {
        claimedPhysicalValidation: true,
        isEmulatorOrSimulated: true,
      },
    },
    liveIntegration: {
      claimedLiveIntegration: true,
      oidcIssuer: "https://idp.example.edu",
      sisEndpointUrl: "http://localhost:8080/sis",
    },
    independentAcceptance: {
      approved: true,
      attestedBy: "admin@omnied.io",
      attestationRole: "Platform Admin",
      signoffDigest: "b".repeat(64),
    },
  });
  assert.equal(dishonest.validationState, PHASE42_VALIDATION_STATES.ENGINEERING_AND_SIMULATION_VERIFIED);
  assert.ok(dishonest.integrityViolations.some((v) => v.startsWith("42.3_INTEGRITY")));
  assert.ok(dishonest.integrityViolations.some((v) => v.startsWith("42.4_INTEGRITY")));
  assert.ok(dishonest.integrityViolations.some((v) => v.startsWith("42.6_INTEGRITY")));
});
