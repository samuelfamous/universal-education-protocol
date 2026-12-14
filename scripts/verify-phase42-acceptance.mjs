import fs from "node:fs";
import { canonicalJson, sha256Hex } from "./generate-phase42-partner-handoff.mjs";
import { verifyPhase42PartnerHandoffPacket } from "./verify-phase42-partner-handoff.mjs";

const REQUIRED_DOMAIN_COUNT = 15;
const REQUIRED_CAPABILITY_AREA_COUNT = 12;

export async function evaluatePhase42Acceptance(input = {}) {
  const {
    tenantId,
    institutionId,
    engineeringVerified = false,
    deploymentVerified = false,
    liveConnectivityRecord = null, // from 42.5
    operationalResilienceRecord = null, // from 42.6
    handoffPacketDir = null, // 42.7.2 & 42.7.6
    handoffVerifyOptions = {},
    reviewPackage = {}, // 42.7.1
    workflowAcceptance = {}, // 42.7.3
    securityAndGovernanceAcceptance = {}, // 42.7.4
    offlineAndLowDataAcceptance = {}, // 42.7.5
    readinessDecision = {}, // 42.7.7
    nowMs = Date.now(),
  } = input;

  if (!tenantId || !institutionId) {
    throw new Error("tenantId and institutionId are required");
  }

  const reasons = [];

  // 42.7.1 Independent Review Package
  const requiredDocs = [
    "architectureAndSecurityDocs",
    "deploymentInstructions",
    "protocolConformanceEvidence",
    "dataGovernanceAndPrivacyDocs",
    "operationalAndSafeguardingProcedures",
  ];
  for (const docKey of requiredDocs) {
    if (reviewPackage[docKey] !== true) {
      reasons.push(`42_7_1_missing_review_doc:${docKey}`);
    }
  }

  // 42.7.2 Independent Deployment + 42.7.6 Cryptographic Institutional Signoff
  let handoffResult = { promoted: false, decision: "HOLD_PENDING_EXTERNAL_EVIDENCE", reasons: ["handoff_packet_missing"] };
  if (handoffPacketDir) {
    handoffResult = await verifyPhase42PartnerHandoffPacket(handoffPacketDir, {
      ...handoffVerifyOptions,
      nowMs,
    });
    if (!handoffResult.promoted) {
      reasons.push(...handoffResult.reasons.map((r) => `42_7_6_signoff:${r}`));
    }
  } else {
    reasons.push("42_7_2_handoff_packet_missing");
  }

  // 42.7.3 Institutional Workflow Acceptance (all 15 domains, all 12 capability areas)
  if (workflowAcceptance.verifiedDomainCount !== REQUIRED_DOMAIN_COUNT) {
    reasons.push(`42_7_3_incomplete_domains:${workflowAcceptance.verifiedDomainCount ?? 0}_of_${REQUIRED_DOMAIN_COUNT}`);
  }
  if (workflowAcceptance.verifiedCapabilityAreaCount !== REQUIRED_CAPABILITY_AREA_COUNT) {
    reasons.push(`42_7_3_incomplete_capabilities:${workflowAcceptance.verifiedCapabilityAreaCount ?? 0}_of_${REQUIRED_CAPABILITY_AREA_COUNT}`);
  }
  if (workflowAcceptance.crossDomainWorkflowsVerified !== true) {
    reasons.push("42_7_3_cross_domain_workflows_unverified");
  }

  // 42.7.4 Security and Governance Acceptance
  const secChecks = [
    "independentAuthorizationReviewed",
    "tenantAndInstitutionIsolated",
    "privacyAndDataOwnershipVerified",
    "auditAndEvidenceIntegrityVerified",
    "childSafeguardingVerified",
    "failureAndRecoveryVerified",
  ];
  for (const check of secChecks) {
    if (securityAndGovernanceAcceptance[check] !== true) {
      reasons.push(`42_7_4_security_governance_unverified:${check}`);
    }
  }

  // 42.7.5 Independent Offline and Low-Data Acceptance
  if (offlineAndLowDataAcceptance.realDevicesVerified !== true) reasons.push("42_7_5_real_devices_unverified");
  if (offlineAndLowDataAcceptance.realNetworkConstraintsVerified !== true) reasons.push("42_7_5_real_network_unverified");
  if (offlineAndLowDataAcceptance.disconnectedWorkflowsVerified !== true) reasons.push("42_7_5_disconnected_workflows_unverified");
  if (offlineAndLowDataAcceptance.simulatedEvidenceExcluded !== true) reasons.push("42_7_5_simulated_evidence_not_excluded");

  // 42.7.7 Final Readiness Decision & Residual Risks
  if (typeof readinessDecision.acceptedScope !== "string" || !readinessDecision.acceptedScope.trim()) {
    reasons.push("42_7_7_missing_accepted_scope");
  }
  if (typeof readinessDecision.operationalOwner !== "string" || !readinessDecision.operationalOwner.trim()) {
    reasons.push("42_7_7_missing_operational_owner");
  }
  if (!Array.isArray(readinessDecision.residualRisks)) {
    reasons.push("42_7_7_missing_residual_risks_list");
  }

  // Enforce the 5-level evidence ladder
  const externalConnectivityVerified =
    liveConnectivityRecord?.verified === true &&
    liveConnectivityRecord?.tenantId === tenantId &&
    liveConnectivityRecord?.institutionId === institutionId;

  const operationallyVerified =
    operationalResilienceRecord?.verified === true &&
    operationalResilienceRecord?.tenantId === tenantId &&
    operationalResilienceRecord?.institutionId === institutionId;

  if (!engineeringVerified) reasons.push("evidence_ladder_engineering_unverified");
  if (!deploymentVerified) reasons.push("evidence_ladder_deployment_unverified");
  if (!externalConnectivityVerified) reasons.push("evidence_ladder_external_connectivity_unverified");
  if (!operationallyVerified) reasons.push("evidence_ladder_operational_unverified");

  const independentlyAccepted = reasons.length === 0;

  const evidenceLadder = Object.freeze({
    engineeringVerified: Boolean(engineeringVerified),
    deploymentVerified: Boolean(deploymentVerified),
    externalConnectivityVerified,
    operationallyVerified,
    independentlyAccepted,
  });

  const record = {
    schemaVersion: "omnied.phase42-7-acceptance-decision.v1",
    stage: "42.7",
    evaluatedAt: new Date(nowMs).toISOString(),
    tenantId,
    institutionId,
    platformScope: {
      domainsRequired: REQUIRED_DOMAIN_COUNT,
      capabilityAreasRequired: REQUIRED_CAPABILITY_AREA_COUNT,
      universalInteroperability: true,
      offlineFirst: true,
    },
    evidenceLadder,
    releaseClassification: independentlyAccepted
      ? "INDEPENDENTLY_ACCEPTED_CONTROLLED_PILOT"
      : "ENGINEERING_FOUNDATION_VERIFIED",
    independentAcceptanceStatus: independentlyAccepted
      ? "INDEPENDENTLY_ACCEPTED"
      : "PENDING_INDEPENDENT_EVIDENCE",
    decision: independentlyAccepted ? "GO_CONTROLLED_PILOT" : "HOLD_PENDING_INDEPENDENT_EVIDENCE",
    acceptedScope: readinessDecision.acceptedScope ?? null,
    operationalOwner: readinessDecision.operationalOwner ?? null,
    limitationsAndConditions: readinessDecision.limitationsAndConditions ?? [],
    residualRisks: readinessDecision.residualRisks ?? [],
    reasons: Object.freeze(reasons),
  };

  record.evidenceDigest = sha256Hex(canonicalJson(record));
  return Object.freeze(record);
}
import { fileURLToPath as __fileURLToPath } from "node:url";
if (process.argv[1] === __fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf("--input");
  const payload = inputIdx !== -1 && args[inputIdx + 1]
    ? JSON.parse(fs.readFileSync(args[inputIdx + 1], "utf8"))
    : { tenantId: "pending-tenant", institutionId: "pending-institution" };
  const result = await evaluatePhase42Acceptance(payload);
  console.log(JSON.stringify(result, null, 2));
  if (result?.status === "FAIL" || result?.overallStatus === "NO_GO") process.exit(1);
}
