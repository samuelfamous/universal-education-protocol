
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import {
  canonicalJson,
  sha256Hex,
} from "./generate-phase42-partner-handoff.mjs";

import {
  verifyPhase42EvidenceAttestation,
} from "./phase42-evidence-attestation.mjs";
import {
  verifyPhase42StageArtifactBundles,
} from "./verify-phase42-stage-artifact-bundles.mjs";

import {
  verifyPhase42PartnerHandoffPacket,
} from "./verify-phase42-partner-handoff.mjs";

const REQUIRED_DOMAIN_COUNT = 15;
const REQUIRED_CAPABILITY_AREA_COUNT = 12;

const REQUIRED_REVIEW_DOCUMENTS = Object.freeze([
  "architectureAndSecurityDocs",
  "deploymentInstructions",
  "protocolConformanceEvidence",
  "dataGovernanceAndPrivacyDocs",
  "operationalAndSafeguardingProcedures",
]);

const REQUIRED_SECURITY_CONTROLS = Object.freeze([
  "independentAuthorizationReviewed",
  "tenantAndInstitutionIsolated",
  "privacyAndDataOwnershipVerified",
  "auditAndEvidenceIntegrityVerified",
  "childSafeguardingVerified",
  "failureAndRecoveryVerified",
]);

const REQUIRED_OFFLINE_CONTROLS = Object.freeze([
  "realDevicesVerified",
  "realNetworkConstraintsVerified",
  "disconnectedWorkflowsVerified",
  "simulatedEvidenceExcluded",
]);

const EVIDENCE_STAGES = Object.freeze([
  {
    stage: "ENGINEERING_FOUNDATION",
    inputKey: "engineeringEvidenceRecord",
    digestKey: "engineering",
  },
  {
    stage: "DEPLOYMENT",
    inputKey: "deploymentEvidenceRecord",
    digestKey: "deployment",
  },
  {
    stage: "EXTERNAL_CONNECTIVITY",
    inputKey: "liveConnectivityRecord",
    digestKey: "externalConnectivity",
  },
  {
    stage: "OPERATIONAL_RESILIENCE",
    inputKey: "operationalResilienceRecord",
    digestKey: "operationalResilience",
  },
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function addPrefixedReasons(reasons, prefix, verificationReasons) {
  for (const reason of verificationReasons ?? []) {
    reasons.push(`${prefix}_${reason}`);
  }
}

function verifyStageEvidence({
  record,
  stage,
  expectedDigest,
  tenantId,
  institutionId,
  nowMs,
  trustStore,
  reasons,
}) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    reasons.push(`${stage.toLowerCase()}_evidence_record_missing`);
    return false;
  }

  const result = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: stage,
    tenantId,
    institutionId,
    nowMs,
    trustStore,
    expectedArtifactDigest: expectedDigest ?? null,
  });

  if (!result.valid) {
    addPrefixedReasons(
      reasons,
      stage.toLowerCase(),
      result.reasons,
    );
  }

  return result.valid === true;
}

function validateEvidenceRunUniqueness(records, reasons) {
  const seen = new Set();

  for (const { stage, record } of records) {
    const runId = record?.verificationRunId;

    if (!isNonEmptyString(runId)) {
      reasons.push(
        `${stage.toLowerCase()}_verification_run_id_missing`,
      );
      continue;
    }

    if (seen.has(runId)) {
      reasons.push("evidence_verification_run_reused_across_stages");
      continue;
    }

    seen.add(runId);
  }
}

export async function evaluatePhase42Acceptance(
  input = {},
  dependencies = {},
) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("acceptance_input_invalid");
  }

  if (!dependencies || typeof dependencies !== "object") {
    throw new TypeError("acceptance_dependencies_invalid");
  }

  const {
    tenantId,
    institutionId,

    engineeringEvidenceRecord = null,
    deploymentEvidenceRecord = null,
    liveConnectivityRecord = null,
    operationalResilienceRecord = null,

    stageArtifactBundles = {},

    handoffPacketDir = null,
    handoffVerifyOptions = {},

    reviewPackage = {},
    workflowAcceptance = {},
    securityAndGovernanceAcceptance = {},
    offlineAndLowDataAcceptance = {},
    readinessDecision = {},

    nowMs = Date.now(),
  } = input;

  const {
    evidenceTrustStore = null,
  } = dependencies;

  if (!isNonEmptyString(tenantId) || !isNonEmptyString(institutionId)) {
    throw new TypeError("tenantId and institutionId are required");
  }

  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new TypeError("acceptance_evaluation_time_invalid");
  }

  const reasons = [];

  // 42.7.1 — Required institutional review documentation.
  for (const key of REQUIRED_REVIEW_DOCUMENTS) {
    if (reviewPackage[key] !== true) {
      reasons.push(`42_7_1_missing_review_doc:${key}`);
    }
  }

  // 42.7.2 / 42.7.6 — Partner handoff and independent signoff.
  let handoffResult = {
    promoted: false,
    reasons: ["handoff_packet_missing"],
  };

  if (handoffPacketDir) {
    handoffResult = await verifyPhase42PartnerHandoffPacket(
      handoffPacketDir,
      {
        ...handoffVerifyOptions,
        nowMs,
      },
    );

    if (handoffResult.promoted !== true) {
      addPrefixedReasons(
        reasons,
        "42_7_6_signoff",
        handoffResult.reasons,
      );
    }
  } else {
    reasons.push("42_7_2_handoff_packet_missing");
  }

  // 42.7.3 — Universal institutional workflow coverage.
  if (
    workflowAcceptance.verifiedDomainCount !== REQUIRED_DOMAIN_COUNT
  ) {
    reasons.push(
      `42_7_3_incomplete_domains:${workflowAcceptance.verifiedDomainCount ?? 0}_of_${REQUIRED_DOMAIN_COUNT}`,
    );
  }

  if (
    workflowAcceptance.verifiedCapabilityAreaCount !==
    REQUIRED_CAPABILITY_AREA_COUNT
  ) {
    reasons.push(
      `42_7_3_incomplete_capabilities:${workflowAcceptance.verifiedCapabilityAreaCount ?? 0}_of_${REQUIRED_CAPABILITY_AREA_COUNT}`,
    );
  }

  if (workflowAcceptance.crossDomainWorkflowsVerified !== true) {
    reasons.push("42_7_3_cross_domain_workflows_unverified");
  }

  // 42.7.4 — Security, governance and safeguarding.
  for (const key of REQUIRED_SECURITY_CONTROLS) {
    if (securityAndGovernanceAcceptance[key] !== true) {
      reasons.push(
        `42_7_4_security_governance_unverified:${key}`,
      );
    }
  }

  // 42.7.5 — Real-device, offline and low-data validation.
  for (const key of REQUIRED_OFFLINE_CONTROLS) {
    if (offlineAndLowDataAcceptance[key] !== true) {
      const reasonKey = {
        realDevicesVerified: "real_devices_unverified",
        realNetworkConstraintsVerified: "real_network_unverified",
        disconnectedWorkflowsVerified: "disconnected_workflows_unverified",
        simulatedEvidenceExcluded: "simulated_evidence_not_excluded",
      }[key];

      reasons.push(`42_7_5_${reasonKey}`);
    }
  }

  // 42.7.7 — Explicit operational ownership and risk acceptance.
  if (!isNonEmptyString(readinessDecision.acceptedScope)) {
    reasons.push("42_7_7_missing_accepted_scope");
  }

  if (!isNonEmptyString(readinessDecision.operationalOwner)) {
    reasons.push("42_7_7_missing_operational_owner");
  }

  if (!Array.isArray(readinessDecision.residualRisks)) {
    reasons.push("42_7_7_missing_residual_risks_list");
  }

  if (
    readinessDecision.limitationsAndConditions !== undefined &&
    !Array.isArray(readinessDecision.limitationsAndConditions)
  ) {
    reasons.push("42_7_7_invalid_limitations_and_conditions");
  }

  // Bind each supplied stage artifact manifest to the verification run
  // recorded in its corresponding signed stage attestation.
  const expectedArtifactDigests = {};

  for (const definition of EVIDENCE_STAGES) {
    const record = input[definition.inputKey] ?? null;
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      continue;
    }

    const singleStageVerification = verifyPhase42StageArtifactBundles({
      tenantId,
      institutionId,
      expectedRunIds: {
        [definition.digestKey]: record.verificationRunId,
      },
      stageArtifactBundles: {
        [definition.digestKey]: stageArtifactBundles?.[definition.digestKey],
      },
      stages: [definition.stage],
    });

    if (!singleStageVerification.valid) {
      reasons.push(
        ...singleStageVerification.reasons.map(
          (reason) => `42_8_artifact_bundle:${reason}`,
        ),
      );
    } else {
      expectedArtifactDigests[definition.digestKey] =
        singleStageVerification.expectedArtifactDigests[definition.digestKey];
    }
  }

  // Signed stage evidence — no boolean verification shortcuts.
  const stageRecords = EVIDENCE_STAGES.map((definition) => ({
    ...definition,
    record: input[definition.inputKey] ?? null,
  }));

  const stageResults = {};

  for (const definition of stageRecords) {
    const expectedDigest =
      expectedArtifactDigests?.[definition.digestKey] ?? null;

    stageResults[definition.stage] = verifyStageEvidence({
      record: definition.record,
      stage: definition.stage,
      expectedDigest,
      tenantId,
      institutionId,
      nowMs,
      trustStore: evidenceTrustStore,
      reasons,
    });
  }

  validateEvidenceRunUniqueness(stageRecords, reasons);

  const engineeringFoundationVerified =
    stageResults.ENGINEERING_FOUNDATION === true;

  const deploymentEvidenceValid =
    stageResults.DEPLOYMENT === true;

  const deploymentStageVerified =
    engineeringFoundationVerified && deploymentEvidenceValid;

  const externalConnectivityEvidenceVerified =
    stageResults.EXTERNAL_CONNECTIVITY === true;

  const externalConnectivityVerified =
    deploymentStageVerified && externalConnectivityEvidenceVerified;

  const operationalEvidenceVerified =
    stageResults.OPERATIONAL_RESILIENCE === true;

  const operationallyVerified =
    externalConnectivityVerified && operationalEvidenceVerified;

  if (!engineeringFoundationVerified) {
    reasons.push("evidence_ladder_engineering_unverified");
  }

  if (!deploymentStageVerified) {
    reasons.push("evidence_ladder_deployment_unverified");
  }

  if (!externalConnectivityVerified) {
    reasons.push("evidence_ladder_external_connectivity_unverified");
  }

  if (!operationallyVerified) {
    reasons.push("evidence_ladder_operational_unverified");
  }

  // Independent acceptance requires every evidence stage and every
  // institutional, governance, safeguarding and operational condition.
  const independentlyAccepted =
    reasons.length === 0 &&
    engineeringFoundationVerified &&
    deploymentStageVerified &&
    externalConnectivityVerified &&
    operationallyVerified;

  const evidenceLadder = Object.freeze({
    engineeringVerified: engineeringFoundationVerified,
    deploymentVerified: deploymentStageVerified,
    externalConnectivityVerified,
    operationallyVerified,
    independentlyAccepted,
  });

  const releaseClassification = independentlyAccepted
    ? "INDEPENDENTLY_ACCEPTED_CONTROLLED_PILOT"
    : operationallyVerified
      ? "OPERATIONALLY_VERIFIED_PENDING_INDEPENDENT_ACCEPTANCE"
      : externalConnectivityVerified
        ? "EXTERNAL_CONNECTIVITY_VERIFIED_PENDING_OPERATIONAL_VERIFICATION"
        : deploymentStageVerified
          ? "DEPLOYMENT_VERIFIED_PENDING_EXTERNAL_CONNECTIVITY"
          : engineeringFoundationVerified
            ? "ENGINEERING_FOUNDATION_VERIFIED"
            : "ENGINEERING_FOUNDATION_UNVERIFIED";

  const record = {
    schemaVersion: "omnied.phase42-7-acceptance-decision.v2",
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

    releaseClassification,

    independentAcceptanceStatus: independentlyAccepted
      ? "INDEPENDENTLY_ACCEPTED"
      : "PENDING_INDEPENDENT_EVIDENCE",

    decision: independentlyAccepted
      ? "GO_CONTROLLED_PILOT"
      : "HOLD_PENDING_INDEPENDENT_EVIDENCE",

    acceptedScope: readinessDecision.acceptedScope ?? null,
    operationalOwner: readinessDecision.operationalOwner ?? null,

    limitationsAndConditions:
      readinessDecision.limitationsAndConditions ?? [],

    residualRisks: readinessDecision.residualRisks ?? [],

    reasons: Object.freeze(reasons),
  };

  record.evidenceDigest = sha256Hex(canonicalJson(record));

  return Object.freeze(record);
}

// Single guarded CLI entry point.
if (
  process.argv[1] &&
  process.argv[1] === fileURLToPath(import.meta.url)
) {
  try {
    const args = process.argv.slice(2);
    const inputIdx = args.indexOf("--input");

    if (inputIdx !== -1 && !args[inputIdx + 1]) {
      throw new TypeError("acceptance_input_path_missing");
    }

    const payload =
      inputIdx !== -1
        ? JSON.parse(
            fs.readFileSync(args[inputIdx + 1], "utf8"),
          )
        : {
            tenantId: "pending-tenant",
            institutionId: "pending-institution",
          };

    const trustPath = process.env.PHASE42_EVIDENCE_TRUST_STORE;

    const evidenceTrustStore = trustPath
      ? JSON.parse(fs.readFileSync(trustPath, "utf8"))
      : null;

    const result = await evaluatePhase42Acceptance(
      payload,
      { evidenceTrustStore },
    );

    console.log(JSON.stringify(result, null, 2));

    if (result.decision !== "GO_CONTROLLED_PILOT") {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(
      JSON.stringify(
        {
          status: "FAIL",
          decision: "HOLD_PENDING_INDEPENDENT_EVIDENCE",
          error: error?.message ?? String(error),
        },
        null,
        2,
      ),
    );

    process.exitCode = 1;
  }
}
