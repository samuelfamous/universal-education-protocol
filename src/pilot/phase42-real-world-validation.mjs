import { verifyDeploymentReproducibility } from "../runtime/deployment-assurance.mjs";
import {
  PHASE41_READINESS_TIERS,
  evaluatePhase41InstitutionalDeployment,
} from "./phase41-institutional-deployment-layer.mjs";

export const PHASE42_VALIDATION_STATES = Object.freeze({
  ENGINEERING_AND_SIMULATION_VERIFIED: "ENGINEERING_AND_SIMULATION_VERIFIED",
  FIELD_PILOT_READY_AWAITING_EXTERNAL_EVIDENCE: "FIELD_PILOT_READY_AWAITING_EXTERNAL_EVIDENCE",
  INDEPENDENTLY_VALIDATED_REAL_WORLD_OPERATION: "INDEPENDENTLY_VALIDATED_REAL_WORLD_OPERATION",
});

export const PHASE42_PILLARS = Object.freeze([
  "42.1_deployment_reproducibility",
  "42.2_complete_institutional_journey",
  "42.3_real_device_validation",
  "42.4_institutional_integration",
  "42.5_operational_resilience",
  "42.6_independent_acceptance",
  "42.7_low_data_safeguarding_acceptance",
]);

const DISALLOWED_HOSTS = [
  "example.com", "example.edu", "example.org", "localhost", "127.0.0.1", "0.0.0.0", "placeholder", "changeme", "tbd"
];

function isRealPublicHttpsUrl(value) {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  try {
    const host = new URL(value).hostname.toLowerCase();
    if (!host.includes(".")) return false;
    return !DISALLOWED_HOSTS.some((p) => host === p || host.endsWith(`.${p}`) || host.includes(p));
  } catch {
    return false;
  }
}

function isIndependentSignatory(email) {
  if (typeof email !== "string" || !email.includes("@")) return false;
  const domain = email.split("@")[1].toLowerCase().trim();
  if (!domain || DISALLOWED_HOSTS.some((p) => domain === p || domain.endsWith(`.${p}`))) return false;
  const internalDomains = ["omnied.io", "omnied.local", "uep.local", "platform.local"];
  return !internalDomains.includes(domain) && !email.toLowerCase().includes("platform-admin");
}

export function evaluatePhase42RealWorldValidation(input = {}) {
  const {
    phase41Input = {},
    cleanInstall = {},
    institutionalJourney = {},
    realDevices = {},
    liveIntegration = {},
    resilienceDrills = {},
    independentAcceptance = {},
    lowDataSafeguarding = {},
  } = input;

  const evidenceGaps = [];
  const integrityViolations = [];

  // Evaluate Phase 41 baseline foundation first
  const phase41Result = evaluatePhase41InstitutionalDeployment({
    ...phase41Input,
    invariants: {
      offlineAuthorityPreserved: true,
      safeguardingPreemptionEnforced: true,
      piiRedactionEnforced: true,
      ...(phase41Input.invariants ?? {}),
    },
  });

  // 42.1 Deployment Reproducibility (no dev shortcuts)
  const pkgRepro = verifyDeploymentReproducibility();
  const p42_1 =
    Boolean(pkgRepro?.nodeVersion) &&
    cleanInstall.fromDocumentedRunbook === true &&
    cleanInstall.devShortcutsDisabled === true &&
    cleanInstall.productionEnvVerified === true;
  if (!p42_1) evidenceGaps.push("42.1: Clean production installation without dev shortcuts not yet evidenced");

  // 42.2 Complete Institutional Journey (all 15 canonical domains in single tenant flow)
  const p42_2 =
    phase41Result.workstreams["41.3.4_domain_readiness"] === true &&
    institutionalJourney.all15DomainsExercised === true &&
    institutionalJourney.sharedAuthorityVerified === true &&
    institutionalJourney.reportingReconciled === true;
  if (!p42_2) evidenceGaps.push("42.2: End-to-end 15-domain institutional journey in live environment pending");

  // 42.3 Real-Device Validation (Android & Desktop native hardware keystore/enclave)
  const android = realDevices.android ?? {};
  const desktop = realDevices.desktop ?? {};
  if (android.isEmulatorOrSimulated === true || desktop.isSimulatedBridge === true) {
    if (android.claimedPhysicalValidation === true || desktop.claimedPhysicalValidation === true) {
      integrityViolations.push("42.3_INTEGRITY: Emulated or simulated device bridge claimed as physical hardware");
    }
  }
  const p42_3 =
    android.hardwareKeystoreVerified === true &&
    android.isEmulatorOrSimulated === false &&
    android.offlineKeyRecoveryVerified === true &&
    desktop.nativeKeyStorageVerified === true &&
    desktop.isSimulatedBridge === false &&
    desktop.offlineKeyRecoveryVerified === true;
  if (!p42_3) evidenceGaps.push("42.3: Physical Android Keystore and Desktop hardware-backed offline validation pending");

  // 42.4 Real Institutional Integration (live HTTPS OIDC IdP + live SIS/UEP endpoint)
  const hasValidUrls =
    isRealPublicHttpsUrl(liveIntegration.oidcIssuer) &&
    isRealPublicHttpsUrl(liveIntegration.sisEndpointUrl);
  if (liveIntegration.claimedLiveIntegration === true && !hasValidUrls) {
    integrityViolations.push("42.4_INTEGRITY: Localhost or placeholder URL claimed as live institutional integration");
  }
  const p42_4 =
    hasValidUrls &&
    liveIntegration.oidcTokenExchangeVerified === true &&
    liveIntegration.liveRecordExchangeVerified === true &&
    liveIntegration.zeroUnapprovedPiiLeakage === true;
  if (!p42_4) evidenceGaps.push("42.4: Live external OIDC IdP and SIS endpoint exchange pending");

  // 42.5 Operational Resilience (backup, restore, schema upgrade, incident drill)
  const p42_5 =
    resilienceDrills.backupAndRestoreVerified === true &&
    resilienceDrills.schemaUpgradeAndRollbackVerified === true &&
    resilienceDrills.incidentContainmentDrillPassed === true &&
    resilienceDrills.monitoringAlertsVerified === true;
  if (!p42_5) evidenceGaps.push("42.5: Independent backup, restore, upgrade, and incident drill evidence pending");

  // 42.6 Independent Acceptance (external institution signoff, zero self-approval)
  if (independentAcceptance.approved === true && !isIndependentSignatory(independentAcceptance.attestedBy)) {
    integrityViolations.push("42.6_INTEGRITY: Self-approval by internal or placeholder signatory is prohibited");
  }
  const p42_6 =
    independentAcceptance.approved === true &&
    isIndependentSignatory(independentAcceptance.attestedBy) &&
    typeof independentAcceptance.attestationRole === "string" &&
    independentAcceptance.attestationRole.trim().length > 0 &&
    /^[a-f0-9]{64}$/i.test(String(independentAcceptance.signoffDigest ?? ""));
  if (!p42_6) evidenceGaps.push("42.6: External institutional sign-off attestation pending");

  // 42.7 Low-Data & Disconnected Safeguarding Acceptance
  const p42_7 =
    lowDataSafeguarding.disconnectedCaptureVerified === true &&
    lowDataSafeguarding.meteredBandwidthDeferralVerified === true &&
    lowDataSafeguarding.safeguardingPriorityPreemptionVerified === true &&
    lowDataSafeguarding.blockedOfflineCustodyRelease === true &&
    lowDataSafeguarding.reconciledAfterReconnect === true;
  if (!p42_7) evidenceGaps.push("42.7: Field trial of metered-network and disconnected safeguarding constraints pending");

  const pillars = Object.freeze({
    "42.1_deployment_reproducibility": p42_1,
    "42.2_complete_institutional_journey": p42_2,
    "42.3_real_device_validation": p42_3,
    "42.4_institutional_integration": p42_4,
    "42.5_operational_resilience": p42_5,
    "42.6_independent_acceptance": p42_6,
    "42.7_low_data_safeguarding_acceptance": p42_7,
  });

  let validationState = PHASE42_VALIDATION_STATES.ENGINEERING_AND_SIMULATION_VERIFIED;
  if (integrityViolations.length === 0 && p42_1 && p42_4 && p42_5 && p42_7) {
    validationState = p42_2 && p42_3 && p42_6
      ? PHASE42_VALIDATION_STATES.INDEPENDENTLY_VALIDATED_REAL_WORLD_OPERATION
      : PHASE42_VALIDATION_STATES.FIELD_PILOT_READY_AWAITING_EXTERNAL_EVIDENCE;
  }

  return Object.freeze({
    phase: "42",
    validationState,
    phase41BaselineClassification: phase41Result.classification,
    pillars,
    integrityViolations: Object.freeze(integrityViolations),
    evidenceGaps: Object.freeze(evidenceGaps),
    evaluatedAt: new Date().toISOString(),
  });
}
