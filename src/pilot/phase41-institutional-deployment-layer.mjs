import { verifyDeploymentReproducibility } from "../runtime/deployment-assurance.mjs";
import {
  validateExternalIntegrationDeploymentSqlite,
  evaluateProductionPilotSecurityBoundarySqlite,
} from "./phase25-independent-deployment.mjs";
import { evaluatePhase26Pilot, PHASE26_DECISIONS } from "./phase26-independent-pilot.mjs";
import {
  MATURITY_LEVELS,
  createPhase40VerifiedMaturityRegistry,
} from "../domain/omnied-implementation-maturity.mjs";

export const PHASE41_READINESS_TIERS = Object.freeze({
  ENGINEERING_READINESS_VERIFIED: "ENGINEERING_READINESS_VERIFIED",
  PRODUCTION_PILOT_READY_PENDING_SIGNOFF: "PRODUCTION_PILOT_READY_PENDING_SIGNOFF",
  INDEPENDENTLY_VALIDATED_INSTITUTIONAL_OPERATION: "INDEPENDENTLY_VALIDATED_INSTITUTIONAL_OPERATION",
});

const DISALLOWED_PLACEHOLDERS = [
  "example.com", "example.edu", "example.org", "localhost", "127.0.0.1", "placeholder", "changeme", "tbd"
];

function hasPlaceholderHost(urlStr) {
  if (typeof urlStr !== "string" || !urlStr.startsWith("https://")) return true;
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return !host.includes(".") || DISALLOWED_PLACEHOLDERS.some((p) => host === p || host.endsWith(`.${p}`) || host.includes(p));
  } catch {
    return true;
  }
}

export function evaluatePhase41InstitutionalDeployment(input = {}) {
  const {
    db,
    integrationConfig = {},
    securityCheck = {},
    operationalContinuity = {},
    pilotDossier = null,
    hardwareEvidence = {},
    invariants = {},
    externalDomainSignoffs = {},
  } = input;

  const boundaryViolations = [];

  // Boundary 1: No weakening of offline-first, security, privacy, or safeguarding invariants
  if (
    invariants.offlineAuthorityPreserved !== true ||
    invariants.safeguardingPreemptionEnforced !== true ||
    invariants.piiRedactionEnforced !== true
  ) {
    boundaryViolations.push("BOUNDARY_WEAKENED_CORE_INVARIANTS");
  }

  // Boundary 2: No simulated hardware test presented as physical-device validation
  const physicalHardwareValidated =
    hardwareEvidence.verifiedPhysicalDevice === true &&
    hardwareEvidence.isSimulatedBridge !== true;
  if (hardwareEvidence.claimedPhysicalValidation === true && hardwareEvidence.isSimulatedBridge === true) {
    boundaryViolations.push("BOUNDARY_SIMULATED_HARDWARE_CLAIMED_AS_PHYSICAL");
  }

  // Boundary 3: No placeholder configuration presented as a working integration
  const nonPlaceholderIntegration =
    !hasPlaceholderHost(integrationConfig.oidcIssuer) &&
    !hasPlaceholderHost(integrationConfig.sisEndpointUrl);
  if (integrationConfig.claimedProductionReady === true && !nonPlaceholderIntegration) {
    boundaryViolations.push("BOUNDARY_PLACEHOLDER_INTEGRATION_CONFIG");
  }

  // Workstream 1: Deployment Reproducibility (Phase 21)
  const packaging = verifyDeploymentReproducibility();
  const w1_deploymentReproducibility =
    Boolean(packaging?.nodeVersion) &&
    operationalContinuity.cleanInstallVerified === true &&
    operationalContinuity.upgradeAndRollbackVerified === true;

  // Workstream 2: Institutional Onboarding (Phase 24/25)
  let onboardingEval = { ready: false, blockers: ["db_not_provided"] };
  if (db && integrationConfig.tenantId && integrationConfig.institutionId) {
    onboardingEval = validateExternalIntegrationDeploymentSqlite(db, integrationConfig);
  }
  const w2_institutionalOnboarding = onboardingEval.ready === true && nonPlaceholderIntegration;

  // Workstream 3: Operational Continuity & Security Boundary (Phase 21/25)
  let secBoundary = { passed: false, gaps: ["db_not_provided"] };
  if (db) {
    secBoundary = evaluateProductionPilotSecurityBoundarySqlite(db, securityCheck);
  }
  const w3_operationalContinuity =
    secBoundary.passed === true &&
    operationalContinuity.backupVerified === true &&
    operationalContinuity.restoreExercisePassed === true &&
    operationalContinuity.incidentMonitoringVerified === true;

  // Workstream 4: 15-Domain Readiness (Phase 40/41 Honest Maturity Registry)
  const maturityRegistry = createPhase40VerifiedMaturityRegistry({
    externalSignoffs: externalDomainSignoffs,
  });
  const readinessReport = maturityRegistry.generateHonestReadinessReport();
  const allDomainsWorkflowVerified =
    readinessReport.summary.total_canonical_domains === 15 &&
    readinessReport.summary.by_maturity.CONTRACT_ONLY === 0 &&
    readinessReport.summary.by_maturity.PERSISTENCE_BACKED === 0;
  const allDomainsPilotReady =
    readinessReport.summary.by_maturity.INSTITUTION_PILOT_READY === 19;
  const w4_domainReadiness = allDomainsWorkflowVerified;

  // Workstream 5: Independent Institutional Evidence (Phase 26)
  let pilotEval = null;
  if (pilotDossier) {
    pilotEval = evaluatePhase26Pilot(pilotDossier);
    if (pilotEval.blockingIssues.some((i) => i.includes("Self-approval"))) {
      boundaryViolations.push("BOUNDARY_SELF_APPROVAL_PROHIBITED");
    }
  }
  const w5_independentEvidence =
    pilotEval !== null &&
    pilotEval.decision === PHASE26_DECISIONS.GO &&
    allDomainsPilotReady;

  // Strict 3-Tier Classification
  let classification = PHASE41_READINESS_TIERS.ENGINEERING_READINESS_VERIFIED;
  if (
    boundaryViolations.length === 0 &&
    w1_deploymentReproducibility &&
    w2_institutionalOnboarding &&
    w3_operationalContinuity &&
    w4_domainReadiness
  ) {
    classification = w5_independentEvidence
      ? PHASE41_READINESS_TIERS.INDEPENDENTLY_VALIDATED_INSTITUTIONAL_OPERATION
      : PHASE41_READINESS_TIERS.PRODUCTION_PILOT_READY_PENDING_SIGNOFF;
  }

  return Object.freeze({
    phase: "41.3",
    classification,
    boundaryViolations: Object.freeze(boundaryViolations),
    physicalHardwareValidated,
    workstreams: Object.freeze({
      "41.3.1_deployment_reproducibility": w1_deploymentReproducibility,
      "41.3.2_institutional_onboarding": w2_institutionalOnboarding,
      "41.3.3_operational_continuity": w3_operationalContinuity,
      "41.3.4_domain_readiness": w4_domainReadiness,
      "41.3.5_independent_evidence": w5_independentEvidence,
    }),
    domainSummary: readinessReport.summary,
    onboardingBlockers: onboardingEval.blockers,
    securityGaps: secBoundary.gaps,
    pilotDecision: pilotEval?.decision ?? null,
    pilotOutstandingEvidence: pilotEval?.outstandingEvidence ?? Object.freeze(["external_institution_signoff"]),
  });
}
