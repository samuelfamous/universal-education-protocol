import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import { evaluatePhase42Acceptance } from "../../scripts/verify-phase42-acceptance.mjs";
import {
  createPhase42EvidenceAttestation,
  PHASE42_EVIDENCE_STAGES,
} from "../../scripts/phase42-evidence-attestation.mjs";
import {
  createPhase42ArtifactManifest,
} from "../../scripts/phase42-artifact-manifest.mjs";
import {
  getPhase42StageArtifactInventory,
} from "../../scripts/phase42-stage-inventory.mjs";

const tenantId = "tenant-classification-test";
const institutionId = "institution-classification-test";
const nowMs = Date.parse("2026-12-14T12:00:00.000Z");

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");

const publicKeyPem = publicKey.export({
  type: "spki",
  format: "pem",
});

const privateKeyPem = privateKey.export({
  type: "pkcs8",
  format: "pem",
});

const keyId = "phase42-classification-test-key";
const verifierId = "phase42-classification-test-verifier";

const evidenceTrustStore = {
  keys: [
    {
      keyId,
      verifierId,
      publicKeyPem,
      allowedStages: [...PHASE42_EVIDENCE_STAGES],
      scopes: [{ tenantId, institutionId }],
    },
  ],
};

const STAGE_MAP = Object.freeze([
  { stage: "ENGINEERING_FOUNDATION", bundleKey: "engineering", recordKey: "engineeringEvidenceRecord" },
  { stage: "DEPLOYMENT", bundleKey: "deployment", recordKey: "deploymentEvidenceRecord" },
  { stage: "EXTERNAL_CONNECTIVITY", bundleKey: "externalConnectivity", recordKey: "liveConnectivityRecord" },
  { stage: "OPERATIONAL_RESILIENCE", bundleKey: "operationalResilience", recordKey: "operationalResilienceRecord" },
]);

let fixtureSequence = 0;

function createStageFixtureSet() {
  fixtureSequence += 1;
  const stageArtifactBundles = {};
  const records = {};

  for (const { stage, bundleKey, recordKey } of STAGE_MAP) {
    const verificationRunId = `classification-run-${fixtureSequence}-${bundleKey}`;
    const artifactContents = Object.fromEntries(
      getPhase42StageArtifactInventory(stage).map((artifactId) => [
        artifactId,
        Buffer.from(
          JSON.stringify({
            artifactId,
            stage,
            tenantId,
            institutionId,
            verificationRunId,
          }),
        ),
      ]),
    );

    const manifest = createPhase42ArtifactManifest({
      stage,
      tenantId,
      institutionId,
      runId: verificationRunId,
      createdAt: new Date(nowMs - 2000).toISOString(),
      artifacts: Object.entries(artifactContents).map(([artifactId, content]) => ({
        artifactId,
        mediaType: "application/json",
        content,
      })),
    });

    stageArtifactBundles[bundleKey] = {
      manifest,
      artifactContents,
    };

    records[recordKey] = createPhase42EvidenceAttestation({
      stage,
      tenantId,
      institutionId,
      verificationRunId,
      artifactDigest: manifest.manifestDigest,
      issuedAt: new Date(nowMs - 1000).toISOString(),
      expiresAt: new Date(nowMs + 60 * 60 * 1000).toISOString(),
      verifierId,
      keyId,
      privateKeyPem,
      claims: {
        testFixture: true,
        stage,
      },
    });
  }

  return { stageArtifactBundles, records };
}

async function evaluate(overrides = {}) {
  return evaluatePhase42Acceptance(
    {
      tenantId,
      institutionId,
      nowMs,
      ...overrides,
    },
    {
      evidenceTrustStore,
    },
  );
}

test("Phase 42.7 does not label an unverified engineering foundation as verified", async () => {
  const result = await evaluate();

  assert.equal(result.evidenceLadder.engineeringVerified, false);
  assert.equal(result.releaseClassification, "ENGINEERING_FOUNDATION_UNVERIFIED");
  assert.equal(result.independentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");
  assert.equal(result.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
  assert.ok(result.reasons.includes("evidence_ladder_engineering_unverified"));
});

test("Phase 42.7 recognizes signed engineering evidence with verified bundles without implying deployment", async () => {
  const { stageArtifactBundles, records } = createStageFixtureSet();
  const result = await evaluate({
    stageArtifactBundles,
    engineeringEvidenceRecord: records.engineeringEvidenceRecord,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, true);
  assert.equal(result.evidenceLadder.deploymentVerified, false);
  assert.equal(result.releaseClassification, "ENGINEERING_FOUNDATION_VERIFIED");
  assert.equal(result.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
});

test("Phase 42.7 does not promote deployment evidence past an unverified engineering prerequisite", async () => {
  const { stageArtifactBundles, records } = createStageFixtureSet();
  const result = await evaluate({
    stageArtifactBundles,
    deploymentEvidenceRecord: records.deploymentEvidenceRecord,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, false);
  assert.equal(result.evidenceLadder.deploymentVerified, false);
  assert.equal(result.releaseClassification, "ENGINEERING_FOUNDATION_UNVERIFIED");
});

test("Phase 42.7 recognizes signed deployment evidence but holds for external connectivity", async () => {
  const { stageArtifactBundles, records } = createStageFixtureSet();
  const result = await evaluate({
    stageArtifactBundles,
    engineeringEvidenceRecord: records.engineeringEvidenceRecord,
    deploymentEvidenceRecord: records.deploymentEvidenceRecord,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, true);
  assert.equal(result.evidenceLadder.deploymentVerified, true);
  assert.equal(result.evidenceLadder.externalConnectivityVerified, false);
  assert.equal(
    result.releaseClassification,
    "DEPLOYMENT_VERIFIED_PENDING_EXTERNAL_CONNECTIVITY",
  );
});

test("Phase 42.7 requires deployment before recognizing external connectivity", async () => {
  const { stageArtifactBundles, records } = createStageFixtureSet();
  const result = await evaluate({
    stageArtifactBundles,
    engineeringEvidenceRecord: records.engineeringEvidenceRecord,
    liveConnectivityRecord: records.liveConnectivityRecord,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, true);
  assert.equal(result.evidenceLadder.deploymentVerified, false);
  assert.equal(result.evidenceLadder.externalConnectivityVerified, false);
  assert.equal(
    result.releaseClassification,
    "ENGINEERING_FOUNDATION_VERIFIED",
  );
});

test("Phase 42.7 recognizes signed external connectivity but holds for operational verification", async () => {
  const { stageArtifactBundles, records } = createStageFixtureSet();
  const result = await evaluate({
    stageArtifactBundles,
    engineeringEvidenceRecord: records.engineeringEvidenceRecord,
    deploymentEvidenceRecord: records.deploymentEvidenceRecord,
    liveConnectivityRecord: records.liveConnectivityRecord,
  });

  assert.equal(result.evidenceLadder.externalConnectivityVerified, true);
  assert.equal(result.evidenceLadder.operationallyVerified, false);
  assert.equal(
    result.releaseClassification,
    "EXTERNAL_CONNECTIVITY_VERIFIED_PENDING_OPERATIONAL_VERIFICATION",
  );
});

test("Phase 42.7 recognizes signed operational evidence without implying independent acceptance", async () => {
  const { stageArtifactBundles, records } = createStageFixtureSet();
  const result = await evaluate({
    stageArtifactBundles,
    ...records,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, true);
  assert.equal(result.evidenceLadder.deploymentVerified, true);
  assert.equal(result.evidenceLadder.externalConnectivityVerified, true);
  assert.equal(result.evidenceLadder.operationallyVerified, true);
  assert.equal(result.evidenceLadder.independentlyAccepted, false);
  assert.equal(
    result.releaseClassification,
    "OPERATIONALLY_VERIFIED_PENDING_INDEPENDENT_ACCEPTANCE",
  );
  assert.equal(
    result.independentAcceptanceStatus,
    "PENDING_INDEPENDENT_EVIDENCE",
  );
  assert.equal(result.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
});

test("Phase 42.7 ignores legacy mutable engineering and deployment booleans", async () => {
  const result = await evaluate({
    engineeringVerified: true,
    deploymentVerified: true,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, false);
  assert.equal(result.evidenceLadder.deploymentVerified, false);
  assert.equal(result.releaseClassification, "ENGINEERING_FOUNDATION_UNVERIFIED");
});

test("Phase 42.7 fails closed when stage artifact bundles are missing", async () => {
  const { records } = createStageFixtureSet();
  const result = await evaluate({
    engineeringEvidenceRecord: records.engineeringEvidenceRecord,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, false);
  assert.equal(result.releaseClassification, "ENGINEERING_FOUNDATION_UNVERIFIED");
  assert.ok(
    result.reasons.includes(
      "engineering_foundation_evidence_expected_artifact_digest_missing_or_invalid"
    ),
  );
});

test("Phase 42.7 fails closed when artifact bytes are tampered after manifest signing", async () => {
  const { stageArtifactBundles, records } = createStageFixtureSet();
  const firstArtifactId = Object.keys(
    stageArtifactBundles.engineering.artifactContents,
  )[0];
  stageArtifactBundles.engineering.artifactContents[firstArtifactId] = Buffer.from(
    "tampered-engineering-artifact",
  );

  const result = await evaluate({
    stageArtifactBundles,
    engineeringEvidenceRecord: records.engineeringEvidenceRecord,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, false);
  assert.equal(result.releaseClassification, "ENGINEERING_FOUNDATION_UNVERIFIED");
  assert.ok(
    result.reasons.some((reason) =>
      reason.startsWith("42_8_artifact_bundle:engineering_foundation_manifest_artifact_digest_mismatch:")
    ),
  );
});

test("Phase 42.7 ignores caller-supplied expectedArtifactDigests overrides", async () => {
  const { records } = createStageFixtureSet();
  const result = await evaluate({
    expectedArtifactDigests: {
      engineering: records.engineeringEvidenceRecord.artifactDigest,
    },
    engineeringEvidenceRecord: records.engineeringEvidenceRecord,
  });

  assert.equal(result.evidenceLadder.engineeringVerified, false);
  assert.equal(result.releaseClassification, "ENGINEERING_FOUNDATION_UNVERIFIED");
});
