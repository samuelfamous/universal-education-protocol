#!/usr/bin/env node
/**
 * Phase 42 sign-off REHEARSAL.
 *
 * Runs the real Phase 42 evidence verifiers end to end against a clearly
 * labelled TEST institution with Ed25519 keys generated in memory for this run.
 *
 * What this proves:
 *   - each stage's signed evidence and artifact bundle verifies with the
 *     production verifiers, and the evidence ladder climbs one level at a time;
 *   - the independent institutional journey record verifies;
 *   - tampering, an unconfigured trust store and a synthetic handoff packet
 *     are all refused;
 *   - with every other control satisfied, the 42.7 decision still HOLDS because
 *     only a real institution can supply the signed partner handoff packet.
 *
 * What this is NOT:
 *   - It is not independent sign-off, and nothing it produces may be submitted
 *     as evidence. Private keys exist only in memory and are discarded when the
 *     process exits, so no output can be re-signed or extended later.
 *   - It never writes to the institutional evidence workspace, the trust store,
 *     PHASE42_EVIDENCE_TRUST_STORE, or the database.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createPhase42AcceptanceEvaluator } from "./verify-phase42-acceptance.mjs";
import {
  createPhase42EvidenceAttestation,
  PHASE42_EVIDENCE_STAGES,
} from "./phase42-evidence-attestation.mjs";
import { createPhase42ArtifactManifest } from "./phase42-artifact-manifest.mjs";
import { getPhase42StageArtifactInventory } from "./phase42-stage-inventory.mjs";
import {
  PHASE42_INSTITUTIONAL_JOURNEY_SCHEMA,
  PHASE42_CANONICAL_DOMAIN_IDS,
  computeInstitutionalJourneyDigest,
  verifyPhase42InstitutionalJourneyEvidence,
} from "./verify-phase42-institutional-journey.mjs";
import {
  generatePhase42PartnerHandoffPacket,
  sha256Hex,
} from "./generate-phase42-partner-handoff.mjs";
import { verifyPhase42PartnerHandoffPacket } from "./verify-phase42-partner-handoff.mjs";

export const REHEARSAL_SCHEMA = "omnied.phase42-signoff-rehearsal.v1";
export const REHEARSAL_BANNER =
  "REHEARSAL ONLY - TEST INSTITUTION AND TEST KEYS - NOT INDEPENDENT SIGN-OFF - NOT EVIDENCE";

export const REHEARSAL_SCOPE = Object.freeze({
  tenantId: "REHEARSAL_TEST_TENANT_000",
  institutionId: "REHEARSAL_TEST_INSTITUTION_000",
  institutionName: "REHEARSAL ONLY - Test Institution (not a real partner)",
});

const STAGE_MAP = Object.freeze([
  { stage: "ENGINEERING_FOUNDATION", bundleKey: "engineering", recordKey: "engineeringEvidenceRecord" },
  { stage: "DEPLOYMENT", bundleKey: "deployment", recordKey: "deploymentEvidenceRecord" },
  { stage: "EXTERNAL_CONNECTIVITY", bundleKey: "externalConnectivity", recordKey: "liveConnectivityRecord" },
  { stage: "OPERATIONAL_RESILIENCE", bundleKey: "operationalResilience", recordKey: "operationalResilienceRecord" },
]);

const ALL_42_7_CONTROLS = Object.freeze({
  reviewPackage: {
    architectureAndSecurityDocs: true,
    deploymentInstructions: true,
    protocolConformanceEvidence: true,
    dataGovernanceAndPrivacyDocs: true,
    operationalAndSafeguardingProcedures: true,
  },
  workflowAcceptance: {
    verifiedDomainCount: 15,
    verifiedCapabilityAreaCount: 12,
    crossDomainWorkflowsVerified: true,
  },
  securityAndGovernanceAcceptance: {
    independentAuthorizationReviewed: true,
    tenantAndInstitutionIsolated: true,
    privacyAndDataOwnershipVerified: true,
    auditAndEvidenceIntegrityVerified: true,
    childSafeguardingVerified: true,
    failureAndRecoveryVerified: true,
  },
  offlineAndLowDataAcceptance: {
    realDevicesVerified: true,
    realNetworkConstraintsVerified: true,
    disconnectedWorkflowsVerified: true,
    simulatedEvidenceExcluded: true,
  },
  readinessDecision: {
    acceptedScope: "REHEARSAL ONLY - no pilot scope is accepted",
    operationalOwner: "REHEARSAL ONLY - no operational owner",
    limitationsAndConditions: ["Rehearsal run with test keys; not valid for any decision"],
    residualRisks: ["Real independent sign-off remains PENDING_INDEPENDENT_EVIDENCE"],
  },
});

function generateEphemeralKey(label) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" });
  return {
    keyId: `REHEARSAL-${label}-${crypto.randomBytes(6).toString("hex")}`,
    publicKeyPem,
    publicKeyFingerprint: sha256Hex(publicKeyPem),
    // Never exported to disk; discarded when the process exits.
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
}

function buildStageEvidence({ stage, bundleKey, runId, signer, verifierId, nowMs }) {
  const { tenantId, institutionId } = REHEARSAL_SCOPE;
  const artifactContents = Object.fromEntries(
    getPhase42StageArtifactInventory(stage).map((artifactId) => [
      artifactId,
      Buffer.from(JSON.stringify({
        rehearsalOnly: true,
        notice: REHEARSAL_BANNER,
        artifactId,
        stage,
        tenantId,
        institutionId,
        verificationRunId: runId,
      })),
    ]),
  );
  const manifest = createPhase42ArtifactManifest({
    stage,
    tenantId,
    institutionId,
    runId,
    createdAt: new Date(nowMs - 2000).toISOString(),
    artifacts: Object.entries(artifactContents).map(([artifactId, content]) => ({
      artifactId,
      mediaType: "application/json",
      content,
    })),
  });
  const record = createPhase42EvidenceAttestation({
    stage,
    tenantId,
    institutionId,
    verificationRunId: runId,
    artifactDigest: manifest.manifestDigest,
    issuedAt: new Date(nowMs - 1000).toISOString(),
    expiresAt: new Date(nowMs + 30 * 60 * 1000).toISOString(),
    verifierId,
    keyId: signer.keyId,
    privateKeyPem: signer.privateKeyPem,
    claims: { rehearsalOnly: true, notice: REHEARSAL_BANNER, stage, bundleKey },
  });
  return { bundle: { manifest, artifactContents }, record };
}

function buildJourneyRecord({ signer, verifierId, runId, nowMs }) {
  const { tenantId, institutionId } = REHEARSAL_SCOPE;
  const unsigned = {
    schemaVersion: PHASE42_INSTITUTIONAL_JOURNEY_SCHEMA,
    tenantId,
    institutionId,
    runId,
    issuedAt: new Date(nowMs - 60_000).toISOString(),
    expiresAt: new Date(nowMs + 30 * 60 * 1000).toISOString(),
    verifier: {
      verifierId,
      organization: "REHEARSAL ONLY - test verifier",
      role: "REHEARSAL ONLY - test auditor",
      independence: "INDEPENDENT_EXTERNAL",
    },
    domains: PHASE42_CANONICAL_DOMAIN_IDS.map((domainId) => ({
      domainId,
      verified: true,
      evidenceRef: `rehearsal/domains/${domainId.toLowerCase()}.json`,
      evidenceDigest: sha256Hex(`rehearsal-domain:${domainId}:${runId}`),
    })),
    capabilityAreas: Array.from({ length: 12 }, (_, idx) => {
      const capabilityAreaId = `CAP-${String(idx + 1).padStart(2, "0")}`;
      return {
        capabilityAreaId,
        verified: true,
        evidenceRef: `rehearsal/capabilities/${capabilityAreaId.toLowerCase()}.json`,
        evidenceDigest: sha256Hex(`rehearsal-capability:${capabilityAreaId}:${runId}`),
      };
    }),
    crossDomainWorkflows: Array.from({ length: 7 }, (_, idx) => {
      const workflowId = `WF-${String(idx + 1).padStart(2, "0")}`;
      return {
        workflowId,
        sourceDomainId: PHASE42_CANONICAL_DOMAIN_IDS[idx],
        targetDomainId: PHASE42_CANONICAL_DOMAIN_IDS[idx + 1],
        verified: true,
        evidenceRef: `rehearsal/workflows/${workflowId.toLowerCase()}.json`,
        evidenceDigest: sha256Hex(`rehearsal-workflow:${workflowId}:${runId}`),
      };
    }),
    sharedAuthority: {
      verified: true,
      tenantAuthorityVerified: true,
      institutionAuthorityVerified: true,
      evidenceRef: "rehearsal/shared-authority.json",
      evidenceDigest: sha256Hex(`rehearsal-shared-authority:${runId}`),
    },
    tenantInstitutionIsolation: {
      verified: true,
      crossTenantAccessDenied: true,
      crossInstitutionAccessDenied: true,
      evidenceRef: "rehearsal/isolation.json",
      evidenceDigest: sha256Hex(`rehearsal-isolation:${runId}`),
    },
    reporting: {
      verified: true,
      reconciled: true,
      discrepancyCount: 0,
      evidenceRef: "rehearsal/reporting.json",
      evidenceDigest: sha256Hex(`rehearsal-reporting:${runId}`),
    },
  };
  const payloadDigest = computeInstitutionalJourneyDigest(unsigned);
  return {
    ...unsigned,
    payloadDigest,
    signature: {
      algorithm: "Ed25519",
      keyId: signer.keyId,
      value: crypto.sign(null, Buffer.from(payloadDigest, "utf8"), signer.privateKeyPem).toString("base64"),
    },
  };
}

function summarize(result) {
  return {
    releaseClassification: result.releaseClassification,
    decision: result.decision,
    independentAcceptanceStatus: result.independentAcceptanceStatus,
    evidenceLadder: result.evidenceLadder,
    reasons: [...result.reasons],
  };
}

export async function runPhase42SignoffRehearsal({ nowMs = Date.now(), scratchDir } = {}) {
  const { tenantId, institutionId } = REHEARSAL_SCOPE;
  const runTag = `${new Date(nowMs).toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(3).toString("hex")}`;
  const stageSigner = generateEphemeralKey("STAGE-VERIFIER");
  const journeySigner = generateEphemeralKey("JOURNEY-VERIFIER");
  const stageVerifierId = "REHEARSAL-test-stage-verifier";
  const journeyVerifierId = "REHEARSAL-test-journey-verifier";

  const rehearsalTrustStore = {
    keys: [
      {
        keyId: stageSigner.keyId,
        verifierId: stageVerifierId,
        publicKeyPem: stageSigner.publicKeyPem,
        allowedStages: [...PHASE42_EVIDENCE_STAGES],
        scopes: [{ tenantId, institutionId }],
      },
      {
        keyId: journeySigner.keyId,
        verifierId: journeyVerifierId,
        organization: "REHEARSAL ONLY - test verifier",
        publicKeyPem: journeySigner.publicKeyPem,
        allowedStages: ["INSTITUTIONAL_JOURNEY"],
        scopes: [{ tenantId, institutionId }],
      },
    ],
  };

  const evaluate = createPhase42AcceptanceEvaluator({
    authorizedScope: { tenantId, institutionId },
    clock: () => nowMs,
    evidenceTrustStore: rehearsalTrustStore,
  });

  const stageArtifactBundles = {};
  const records = {};
  for (const entry of STAGE_MAP) {
    const { bundle, record } = buildStageEvidence({
      ...entry,
      runId: `rehearsal-${runTag}-${entry.bundleKey}`,
      signer: stageSigner,
      verifierId: stageVerifierId,
      nowMs,
    });
    stageArtifactBundles[entry.bundleKey] = bundle;
    records[entry.recordKey] = record;
  }

  const checks = [];
  const check = (name, passed, detail) => {
    checks.push({ name, passed: Boolean(passed), ...(detail === undefined ? {} : { detail }) });
  };

  // 1. Evidence ladder climbs one stage at a time.
  const expectedLadder = [
    "ENGINEERING_FOUNDATION_VERIFIED",
    "DEPLOYMENT_VERIFIED_PENDING_EXTERNAL_CONNECTIVITY",
    "EXTERNAL_CONNECTIVITY_VERIFIED_PENDING_OPERATIONAL_VERIFICATION",
    "OPERATIONALLY_VERIFIED_PENDING_INDEPENDENT_ACCEPTANCE",
  ];
  const ladder = [];
  for (let i = 0; i < STAGE_MAP.length; i += 1) {
    const subset = Object.fromEntries(STAGE_MAP.slice(0, i + 1).map(({ recordKey }) => [recordKey, records[recordKey]]));
    const result = await evaluate({ stageArtifactBundles, ...subset });
    ladder.push({ stagesSupplied: STAGE_MAP.slice(0, i + 1).map(({ stage }) => stage), ...summarize(result) });
    check(`ladder_${STAGE_MAP[i].stage}`, result.releaseClassification === expectedLadder[i] && result.decision === "HOLD_PENDING_INDEPENDENT_EVIDENCE", result.releaseClassification);
  }

  // 2. Institutional journey evidence verifies with the journey verifier key.
  const institutionalJourneyEvidence = buildJourneyRecord({
    signer: journeySigner,
    verifierId: journeyVerifierId,
    runId: `rehearsal-${runTag}-journey`,
    nowMs,
  });
  const journey = verifyPhase42InstitutionalJourneyEvidence({
    record: institutionalJourneyEvidence,
    tenantId,
    institutionId,
    trustStore: rehearsalTrustStore,
    nowMs,
  });
  check("institutional_journey_verifies", journey.valid === true, journey.valid ? undefined : journey.reasons);

  // 3. Full 42.7 evaluation with every control satisfied but no partner packet.
  const full = await evaluate({
    stageArtifactBundles,
    ...records,
    institutionalJourneyEvidence,
    ...structuredClone(ALL_42_7_CONTROLS),
  });
  const fullSummary = summarize(full);
  check(
    "final_decision_holds_only_for_partner_signoff",
    full.decision === "HOLD_PENDING_INDEPENDENT_EVIDENCE" &&
      full.independentAcceptanceStatus === "PENDING_INDEPENDENT_EVIDENCE" &&
      full.evidenceLadder.operationallyVerified === true &&
      full.reasons.length === 1 &&
      full.reasons[0] === "42_7_2_handoff_packet_missing",
    fullSummary.reasons,
  );

  // 4. Negative controls.
  const tampered = structuredClone(stageArtifactBundles);
  for (const key of Object.keys(tampered)) {
    tampered[key].artifactContents = Object.fromEntries(
      Object.entries(stageArtifactBundles[key].artifactContents).map(([id, bytes]) => [id, Buffer.from(bytes)]),
    );
  }
  const firstId = Object.keys(tampered.engineering.artifactContents)[0];
  tampered.engineering.artifactContents[firstId] = Buffer.from("tampered rehearsal artifact");
  const tamperedResult = await evaluate({ stageArtifactBundles: tampered, ...records });
  check("tampered_artifact_rejected", tamperedResult.evidenceLadder.engineeringVerified === false, tamperedResult.releaseClassification);

  const unconfigured = createPhase42AcceptanceEvaluator({
    authorizedScope: { tenantId, institutionId },
    clock: () => nowMs,
    evidenceTrustStore: null,
  });
  const unconfiguredResult = await unconfigured({ stageArtifactBundles, ...records, institutionalJourneyEvidence, ...structuredClone(ALL_42_7_CONTROLS) });
  check("rehearsal_keys_rejected_without_rehearsal_trust_store", unconfiguredResult.evidenceLadder.engineeringVerified === false && unconfiguredResult.decision === "HOLD_PENDING_INDEPENDENT_EVIDENCE", unconfiguredResult.releaseClassification);

  const otherScope = createPhase42AcceptanceEvaluator({
    authorizedScope: { tenantId: "tenant-other", institutionId: "institution-other" },
    clock: () => nowMs,
    evidenceTrustStore: rehearsalTrustStore,
  });
  const otherScopeResult = await otherScope({ stageArtifactBundles, ...records });
  check("rehearsal_evidence_rejected_for_other_institution", otherScopeResult.evidenceLadder.engineeringVerified === false, otherScopeResult.releaseClassification);

  const expiredResult = await createPhase42AcceptanceEvaluator({
    authorizedScope: { tenantId, institutionId },
    clock: () => nowMs + 31 * 60 * 1000,
    evidenceTrustStore: rehearsalTrustStore,
  })({ stageArtifactBundles, ...records });
  check("rehearsal_evidence_expires_after_30_minutes", expiredResult.evidenceLadder.engineeringVerified === false, expiredResult.releaseClassification);

  // 5. The real partner handoff verifier refuses a synthetic packet.
  const packetDir = fs.mkdtempSync(path.join(scratchDir ?? os.tmpdir(), "phase42-rehearsal-packet-"));
  generatePhase42PartnerHandoffPacket({ outDir: packetDir, demonstration: true, generatedAt: new Date(nowMs).toISOString() });
  const handoff = await verifyPhase42PartnerHandoffPacket(packetDir, { nowMs });
  check(
    "synthetic_handoff_packet_refused",
    handoff.valid === false && handoff.promoted === false && handoff.reasons.includes("synthetic_or_non_institution_packet_prohibited"),
    handoff.reasons.slice(0, 5),
  );

  const passed = checks.every((entry) => entry.passed);

  return {
    schemaVersion: REHEARSAL_SCHEMA,
    notice: REHEARSAL_BANNER,
    rehearsalOnly: true,
    countsAsIndependentSignoff: false,
    usableAsEvidence: false,
    realIndependentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
    rehearsalStatus: passed ? "REHEARSAL_PASSED" : "REHEARSAL_FAILED",
    ranAt: new Date(nowMs).toISOString(),
    scope: REHEARSAL_SCOPE,
    ephemeralTestKeys: [stageSigner, journeySigner].map(({ keyId, publicKeyFingerprint }) => ({
      keyId,
      publicKeyFingerprint,
      privateKeyPersisted: false,
    })),
    checks,
    evidenceLadder: ladder,
    institutionalJourney: {
      valid: journey.valid,
      verifiedDomainCount: journey.verifiedDomainCount,
      verifiedCapabilityAreaCount: journey.verifiedCapabilityAreaCount,
      verifiedWorkflowCount: journey.verifiedWorkflowCount,
    },
    final42_7Evaluation: fullSummary,
    stillRequiredForRealSignoff: [
      "A real partner institution's tenant and institution ids",
      "An INSTITUTION_SPECIFIC handoff packet generated with npm run handoff:generate when the partner is ready",
      "Ed25519 public keys from the institution's officer and the independent verifier, entered in the trust store",
      "Real stage evidence produced at the institution and signed by those external keys",
      "The officer's signature over 04-external-institutional-signoff-attestation.json, verified server-side with live OIDC and replay protection",
    ],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out-dir");
  const outRoot = outIdx !== -1 && process.argv[outIdx + 1] ? process.argv[outIdx + 1] : "artifacts/phase42-rehearsal";
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "phase42-rehearsal-"));
  const report = await runPhase42SignoffRehearsal({ scratchDir: scratch });
  fs.mkdirSync(outRoot, { recursive: true, mode: 0o700 });
  const outFile = path.join(outRoot, `REHEARSAL-ONLY-report-${report.ranAt.replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
  console.log(JSON.stringify({
    notice: report.notice,
    rehearsalStatus: report.rehearsalStatus,
    realIndependentAcceptanceStatus: report.realIndependentAcceptanceStatus,
    checks: report.checks.map(({ name, passed }) => `${passed ? "PASS" : "FAIL"} ${name}`),
    final42_7Decision: report.final42_7Evaluation.decision,
    report: outFile,
  }, null, 2));
  if (report.rehearsalStatus !== "REHEARSAL_PASSED") process.exitCode = 1;
}
