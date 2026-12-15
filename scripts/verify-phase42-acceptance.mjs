
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  canonicalJson,
  sha256Hex,
} from "./generate-phase42-partner-handoff.mjs";

import {
  verifyPhase42EvidenceAttestation,
  isPhase42EvidenceTrustStoreJsonSafe,
} from "./phase42-evidence-attestation.mjs";
import {
  verifyPhase42StageArtifactBundles,
} from "./verify-phase42-stage-artifact-bundles.mjs";
import {
  verifyPhase42InstitutionalJourneyEvidence,
} from "./verify-phase42-institutional-journey.mjs";

import {
  verifyPhase42PartnerHandoffPacket,
} from "./verify-phase42-partner-handoff.mjs";
import { createDatabaseLifecycle } from "../src/persistence/database-lifecycle.mjs";
import { SQLITE_MIGRATIONS } from "../src/persistence/migrations.mjs";
import { createSqliteKeyLifecycleRepository } from "../src/persistence/sqlite-key-lifecycle.mjs";
import {
  createSqliteInstitutionalEvidenceAuthorizationRepository,
} from "../src/persistence/sqlite-institutional-evidence-authorization.mjs";
import {
  resolvePhase42InstitutionalEvidenceTrustStore,
} from "../src/security/phase42-institutional-evidence-trust-store.mjs";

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

function snapshotEvidenceTrustStore(trustStore) {
  if (trustStore === null) return null;

  if (!isPhase42EvidenceTrustStoreJsonSafe(trustStore)) {
    throw new TypeError("acceptance_evidence_trust_store_invalid");
  }

  let snapshot;

  try {
    const serialized = JSON.stringify(trustStore);

    if (typeof serialized !== "string") {
      throw new TypeError("trust_store_not_serializable");
    }

    snapshot = JSON.parse(serialized);
  } catch {
    throw new TypeError("acceptance_evidence_trust_store_invalid");
  }

  function freezeRecursively(value) {
    if (!value || typeof value !== "object" || Object.isFrozen(value)) {
      return value;
    }

    for (const child of Object.values(value)) {
      freezeRecursively(child);
    }

    return Object.freeze(value);
  }

  return freezeRecursively(snapshot);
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


export function computePhase42AcceptanceEvidenceDigest({
  input,
  tenantId,
  institutionId,
  evidenceTrustStore = null,
  handoffTrustAuthority = null,
} = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("acceptance_evidence_input_invalid");
  }
  if (!isNonEmptyString(tenantId) || !isNonEmptyString(institutionId)) {
    throw new TypeError("acceptance_evidence_scope_invalid");
  }

  const artifactBundles = {};
  const suppliedBundles = input.stageArtifactBundles ?? {};
  for (const definition of EVIDENCE_STAGES) {
    const bundle = suppliedBundles?.[definition.digestKey];
    const contents = bundle?.artifactContents;
    const contentDigests = {};
    if (contents && typeof contents === "object" && !Array.isArray(contents)) {
      for (const artifactId of Object.keys(contents).sort()) {
        const content = contents[artifactId];
        if (Buffer.isBuffer(content) || content instanceof Uint8Array) {
          const bytes = Buffer.from(content);
          contentDigests[artifactId] = {
            sizeBytes: bytes.byteLength,
            sha256: sha256Hex(bytes.toString("base64")),
          };
        } else {
          contentDigests[artifactId] = null;
        }
      }
    }
    artifactBundles[definition.digestKey] = {
      manifest: bundle?.manifest ?? null,
      contentDigests,
    };
  }

  const evidence = {
    schemaVersion: "omnied.phase42-acceptance-evidence.v1",
    tenantId,
    institutionId,
    trustStoreDigest: evidenceTrustStore === null
      ? null
      : sha256Hex(canonicalJson(evidenceTrustStore)),
    handoffTrustAuthorityDigest: handoffTrustAuthority === null
      ? null
      : sha256Hex(canonicalJson(handoffTrustAuthority)),
    stageEvidence: {
      engineeringEvidenceRecord: input.engineeringEvidenceRecord ?? null,
      deploymentEvidenceRecord: input.deploymentEvidenceRecord ?? null,
      liveConnectivityRecord: input.liveConnectivityRecord ?? null,
      operationalResilienceRecord: input.operationalResilienceRecord ?? null,
    },
    stageArtifactBundles: artifactBundles,
    institutionalJourneyEvidence: input.institutionalJourneyEvidence ?? null,
    reviewPackage: input.reviewPackage ?? {},
    workflowAcceptance: input.workflowAcceptance ?? {},
    securityAndGovernanceAcceptance: input.securityAndGovernanceAcceptance ?? {},
    offlineAndLowDataAcceptance: input.offlineAndLowDataAcceptance ?? {},
    readinessDecision: input.readinessDecision ?? {},
  };

  if (
    !isPhase42EvidenceTrustStoreJsonSafe(evidence) ||
    (evidenceTrustStore !== null && !isPhase42EvidenceTrustStoreJsonSafe(evidenceTrustStore)) ||
    (handoffTrustAuthority !== null && !isPhase42EvidenceTrustStoreJsonSafe(handoffTrustAuthority))
  ) {
    throw new TypeError("acceptance_evidence_not_canonical_json_safe");
  }

  return sha256Hex(canonicalJson(evidence));
}

async function evaluatePhase42AcceptanceWithContext(
  input = {},
  trustedContext = {},
) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("acceptance_input_invalid");
  }

  if (
    !trustedContext ||
    typeof trustedContext !== "object" ||
    Array.isArray(trustedContext)
  ) {
    throw new TypeError("acceptance_trusted_context_invalid");
  }

  const {
    tenantId,
    institutionId,
    nowMs,
    evidenceTrustStore = null,
    handoffPacketDir = null,
    handoffVerificationOptions = Object.freeze({}),
  } = trustedContext;

  if (!isNonEmptyString(tenantId) || !isNonEmptyString(institutionId)) {
    throw new TypeError("authorized_tenant_and_institution_scope_required");
  }

  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new TypeError("acceptance_evaluation_time_invalid");
  }

  const {
    engineeringEvidenceRecord = null,
    deploymentEvidenceRecord = null,
    liveConnectivityRecord = null,
    operationalResilienceRecord = null,

    stageArtifactBundles = {},
    institutionalJourneyEvidence = null,

    reviewPackage = {},
    workflowAcceptance = {},
    securityAndGovernanceAcceptance = {},
    offlineAndLowDataAcceptance = {},
    readinessDecision = {},
  } = input;

  const reasons = [];
  let acceptanceEvidenceDigest = null;
  try {
    acceptanceEvidenceDigest = computePhase42AcceptanceEvidenceDigest({
      input,
      tenantId,
      institutionId,
      evidenceTrustStore,
      handoffTrustAuthority: handoffVerificationOptions?.trustedAuthority ?? null,
    });
  } catch {
    reasons.push("42_7_6_acceptance_evidence_digest_invalid");
  }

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
        ...handoffVerificationOptions,
        expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
        nowMs,
      },
    );

    if (handoffResult.valid !== true) {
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
  const allowedArtifactBundleKeys = new Set(EVIDENCE_STAGES.map((entry) => entry.digestKey));
  if (
    !stageArtifactBundles ||
    typeof stageArtifactBundles !== "object" ||
    Array.isArray(stageArtifactBundles) ||
    Object.keys(stageArtifactBundles).some((key) => !allowedArtifactBundleKeys.has(key))
  ) {
    reasons.push("42_8_artifact_bundle:stage_artifact_bundle_keys_invalid");
  }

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

  const institutionalJourneyVerification =
    verifyPhase42InstitutionalJourneyEvidence({
      record: institutionalJourneyEvidence,
      tenantId,
      institutionId,
      trustStore: evidenceTrustStore,
      nowMs,
    });

  if (!institutionalJourneyVerification.valid) {
    reasons.push(
      ...institutionalJourneyVerification.reasons.map(
        (reason) => `42_7_3_institutional_journey:${reason}`,
      ),
    );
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

    institutionalJourney: Object.freeze({
      valid: institutionalJourneyVerification.valid,
      evidenceDigest: institutionalJourneyVerification.evidenceDigest,
      verifiedDomainCount: institutionalJourneyVerification.verifiedDomainCount,
      verifiedCapabilityAreaCount:
        institutionalJourneyVerification.verifiedCapabilityAreaCount,
      verifiedWorkflowCount:
        institutionalJourneyVerification.verifiedWorkflowCount,
      signatureVerified: institutionalJourneyVerification.signatureVerified,
    }),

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

/**
 * Creates an evaluator bound to an authorized institutional scope.
 *
 * Call this only from a trusted application composition root after
 * authentication and authorization have established the scope.
 * Evidence input cannot override the bound scope or evaluation clock.
 */
export function createPhase42AcceptanceEvaluator({
  authorizedScope,
  clock = () => Date.now(),
  evidenceTrustStore = null,
  handoffPacketDir = null,
  handoffVerificationOptions = {},
} = {}) {
  if (
    !authorizedScope ||
    typeof authorizedScope !== "object" ||
    Array.isArray(authorizedScope) ||
    !isNonEmptyString(authorizedScope.tenantId) ||
    !isNonEmptyString(authorizedScope.institutionId)
  ) {
    throw new TypeError("authorized_tenant_and_institution_scope_required");
  }

  if (typeof clock !== "function") {
    throw new TypeError("trusted_acceptance_clock_required");
  }

  const boundScope = Object.freeze({
    tenantId: authorizedScope.tenantId.trim(),
    institutionId: authorizedScope.institutionId.trim(),
  });

  const boundEvidenceTrustStore =
    snapshotEvidenceTrustStore(evidenceTrustStore);

  if (handoffPacketDir !== null && !isNonEmptyString(handoffPacketDir)) {
    throw new TypeError("acceptance_handoff_packet_path_invalid");
  }
  if (!handoffVerificationOptions || typeof handoffVerificationOptions !== "object" || Array.isArray(handoffVerificationOptions)) {
    throw new TypeError("acceptance_handoff_verification_context_invalid");
  }
  const allowedHandoffOptionKeys = new Set([
    "trustedAuthority",
    "consumeChallenge",
    "oidcVerifier",
  ]);
  if (Object.keys(handoffVerificationOptions).some((key) => !allowedHandoffOptionKeys.has(key))) {
    throw new TypeError("acceptance_handoff_verification_context_invalid");
  }
  const trustedHandoffAuthority = handoffVerificationOptions.trustedAuthority ?? null;
  const boundHandoffAuthority = trustedHandoffAuthority === null
    ? null
    : snapshotEvidenceTrustStore(trustedHandoffAuthority);
  const consumeChallenge = handoffVerificationOptions.consumeChallenge ?? null;
  const oidcVerifier = handoffVerificationOptions.oidcVerifier ?? null;
  if (consumeChallenge !== null && typeof consumeChallenge !== "function") {
    throw new TypeError("acceptance_handoff_replay_store_invalid");
  }
  if (oidcVerifier !== null && typeof oidcVerifier !== "function") {
    throw new TypeError("acceptance_handoff_oidc_verifier_invalid");
  }
  if (handoffPacketDir !== null && (!boundHandoffAuthority || !consumeChallenge || !oidcVerifier)) {
    throw new TypeError("acceptance_handoff_trusted_verification_dependencies_required");
  }
  const boundHandoffVerificationOptions = Object.freeze({
    trustedAuthority: boundHandoffAuthority,
    consumeChallenge,
    oidcVerifier,
  });

  return async function evaluate(input = {}) {
    const nowMs = clock();

    if (!Number.isFinite(nowMs) || nowMs < 0) {
      throw new TypeError("acceptance_evaluation_time_invalid");
    }

    return evaluatePhase42AcceptanceWithContext(input, {
      ...boundScope,
      nowMs,
      evidenceTrustStore: boundEvidenceTrustStore,
      handoffPacketDir,
      handoffVerificationOptions: boundHandoffVerificationOptions,
    });
  };
}

export function createPhase42InstitutionalAcceptanceEvaluator({
  authorizedScope,
  authorizationRepository,
  keyRepository,
  clock = () => Date.now(),
  handoffPacketDir = null,
  handoffVerificationOptions = {},
} = {}) {
  if (
    !authorizedScope ||
    typeof authorizedScope !== "object" ||
    Array.isArray(authorizedScope) ||
    !isNonEmptyString(authorizedScope.tenantId) ||
    !isNonEmptyString(authorizedScope.institutionId)
  ) {
    throw new TypeError("authorized_tenant_and_institution_scope_required");
  }

  if (
    !authorizationRepository ||
    typeof authorizationRepository.listAuthorizations !== "function" ||
    !keyRepository ||
    typeof keyRepository.getSigningKey !== "function"
  ) {
    throw new TypeError("institutional_evidence_trust_repositories_required");
  }

  if (typeof clock !== "function") {
    throw new TypeError("trusted_acceptance_clock_required");
  }

  const boundScope = Object.freeze({
    tenantId: authorizedScope.tenantId.trim(),
    institutionId: authorizedScope.institutionId.trim(),
  });

  if (handoffPacketDir !== null && !isNonEmptyString(handoffPacketDir)) {
    throw new TypeError("acceptance_handoff_packet_path_invalid");
  }
  if (!handoffVerificationOptions || typeof handoffVerificationOptions !== "object" || Array.isArray(handoffVerificationOptions)) {
    throw new TypeError("acceptance_handoff_verification_context_invalid");
  }
  const allowedHandoffOptionKeys = new Set([
    "trustedAuthority",
    "consumeChallenge",
    "oidcVerifier",
  ]);
  if (Object.keys(handoffVerificationOptions).some((key) => !allowedHandoffOptionKeys.has(key))) {
    throw new TypeError("acceptance_handoff_verification_context_invalid");
  }
  const trustedHandoffAuthority = handoffVerificationOptions.trustedAuthority ?? null;
  const boundHandoffAuthority = trustedHandoffAuthority === null
    ? null
    : snapshotEvidenceTrustStore(trustedHandoffAuthority);
  const consumeChallenge = handoffVerificationOptions.consumeChallenge ?? null;
  const oidcVerifier = handoffVerificationOptions.oidcVerifier ?? null;
  if (consumeChallenge !== null && typeof consumeChallenge !== "function") {
    throw new TypeError("acceptance_handoff_replay_store_invalid");
  }
  if (oidcVerifier !== null && typeof oidcVerifier !== "function") {
    throw new TypeError("acceptance_handoff_oidc_verifier_invalid");
  }
  if (handoffPacketDir !== null && (!boundHandoffAuthority || !consumeChallenge || !oidcVerifier)) {
    throw new TypeError("acceptance_handoff_trusted_verification_dependencies_required");
  }
  const boundHandoffVerificationOptions = Object.freeze({
    trustedAuthority: boundHandoffAuthority,
    consumeChallenge,
    oidcVerifier,
  });

  return async function evaluate(input = {}) {
    const nowMs = clock();

    if (!Number.isFinite(nowMs) || nowMs < 0) {
      throw new TypeError("acceptance_evaluation_time_invalid");
    }

    const evidenceTrustStore =
      await resolvePhase42InstitutionalEvidenceTrustStore({
        ...boundScope,
        authorizationRepository,
        keyRepository,
        now: () => new Date(nowMs),
      });

    return evaluatePhase42AcceptanceWithContext(input, {
      ...boundScope,
      nowMs,
      evidenceTrustStore,
      handoffPacketDir,
      handoffVerificationOptions: boundHandoffVerificationOptions,
    });
  };
}

// Single guarded CLI entry point.
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
) {
  let databaseLifecycle = null;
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
        : {};

    const tenantId = process.env.PHASE42_TENANT_ID;
    const institutionId = process.env.PHASE42_INSTITUTION_ID;

    if (!isNonEmptyString(tenantId) || !isNonEmptyString(institutionId)) {
      throw new TypeError("authorized_tenant_and_institution_scope_required");
    }

    databaseLifecycle = createDatabaseLifecycle({
      env: process.env,
      migrations: SQLITE_MIGRATIONS,
    });

    const lifecycleState = await databaseLifecycle.start();
    if (lifecycleState?.state !== "ready" || lifecycleState.ready !== true) {
      throw new Error("acceptance_database_lifecycle_not_ready");
    }

    const database = databaseLifecycle.getDatabase();
    const keyRepository = createSqliteKeyLifecycleRepository(database);
    const authorizationRepository =
      createSqliteInstitutionalEvidenceAuthorizationRepository(database);

    const evaluate = createPhase42InstitutionalAcceptanceEvaluator({
      authorizedScope: {
        tenantId,
        institutionId,
      },
      authorizationRepository,
      keyRepository,
      clock: () => Date.now(),
    });

    const result = await evaluate(payload);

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
  } finally {
    if (databaseLifecycle !== null) {
      try {
        await databaseLifecycle.close();
      } catch {
        // Preserve evaluation outcome or primary error on cleanup.
      }
    }
  }
}
