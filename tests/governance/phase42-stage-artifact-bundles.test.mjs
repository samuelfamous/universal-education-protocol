import test from "node:test";
import assert from "node:assert/strict";

import {
  createPhase42ArtifactManifest,
} from "../../scripts/phase42-artifact-manifest.mjs";
import {
  verifyPhase42StageArtifactBundles,
} from "../../scripts/verify-phase42-stage-artifact-bundles.mjs";
import {
  getPhase42StageArtifactInventory,
} from "../../scripts/phase42-stage-inventory.mjs";

const tenantId = "tenant-test";
const institutionId = "institution-test";

const stageDefinitions = [
  { stage: "ENGINEERING_FOUNDATION", key: "engineering" },
  { stage: "DEPLOYMENT", key: "deployment" },
  { stage: "EXTERNAL_CONNECTIVITY", key: "externalConnectivity" },
  { stage: "OPERATIONAL_RESILIENCE", key: "operationalResilience" },
];

const expectedRunIds = Object.freeze({
  engineering: "run-engineering",
  deployment: "run-deployment",
  externalConnectivity: "run-externalConnectivity",
  operationalResilience: "run-operationalResilience",
});

function createBundles() {
  return Object.fromEntries(
    stageDefinitions.map(({ stage, key }) => {
      const artifactContents = Object.fromEntries(
        getPhase42StageArtifactInventory(stage).map((artifactId) => [
          artifactId,
          Buffer.from(
            JSON.stringify({
              artifactId,
              stage,
              tenantId,
              institutionId,
              evidence: "test-fixture",
            }),
          ),
        ]),
      );

      const manifest = createPhase42ArtifactManifest({
        stage,
        tenantId,
        institutionId,
        runId: expectedRunIds[key],
        createdAt: "2026-12-14T12:00:00.000Z",
        artifacts: Object.entries(artifactContents).map(
          ([artifactId, content]) => ({
            artifactId,
            mediaType: "application/json",
            content,
          }),
        ),
      });

      return [
        key,
        {
          manifest,
          artifactContents,
        },
      ];
    }),
  );
}

test("verifies all four stage artifact bundles and derives manifest digests", () => {
  const result = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId,
    expectedRunIds,
    stageArtifactBundles: createBundles(),
  });

  assert.equal(
    result.valid,
    true,
    JSON.stringify(result, null, 2),
  );
  assert.deepEqual(result.reasons, []);

  for (const { key } of stageDefinitions) {
    assert.match(
      result.expectedArtifactDigests[key],
      /^[a-f0-9]{64}$/,
    );
  }
});

test("rejects missing stage artifact bundles", () => {
  const bundles = createBundles();
  delete bundles.deployment;

  const result = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId,
    expectedRunIds,
    stageArtifactBundles: bundles,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.some((reason) => reason.includes("DEPLOYMENT")),
  );
});

test("rejects artifact bytes changed after manifest creation", () => {
  const bundles = createBundles();
  const deployment = bundles.deployment;
  const artifactId = Object.keys(deployment.artifactContents)[0];

  deployment.artifactContents[artifactId] = Buffer.from(
    "tampered artifact",
  );

  const result = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId,
    expectedRunIds,
    stageArtifactBundles: bundles,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.some((reason) => reason.includes("digest_mismatch")),
  );
});

test("rejects manifests belonging to another institution", () => {
  const bundles = createBundles();

  const result = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId: "another-institution",
    expectedRunIds,
    stageArtifactBundles: bundles,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.some((reason) => reason.includes("scope_mismatch")),
  );
});

test("rejects manifests with mismatched runId", () => {
  const bundles = createBundles();

  const result = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId,
    expectedRunIds: {
      ...expectedRunIds,
      deployment: "run-unexpected",
    },
    stageArtifactBundles: bundles,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.some((reason) => reason.includes("runId_scope_mismatch")),
  );
});

test("rejects missing artifact contents", () => {
  const bundles = createBundles();
  bundles.engineering.artifactContents = {};

  const result = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId,
    expectedRunIds,
    stageArtifactBundles: bundles,
  });

  assert.equal(result.valid, false);
});


test("rejects unknown, duplicate, empty, and malformed stage selections", () => {
  for (const stages of [
    [],
    ["DEPLOYMENT", "DEPLOYMENT"],
    ["DEPLOYMENT", "UNKNOWN_STAGE"],
    "DEPLOYMENT",
  ]) {
    const result = verifyPhase42StageArtifactBundles({
      tenantId,
      institutionId,
      expectedRunIds,
      stageArtifactBundles: createBundles(),
      stages,
    });
    assert.equal(result.valid, false);
    assert.ok(result.reasons.includes("stage_artifact_stages_invalid"));
  }
});


test("rejects unknown bundle and expected-run identifiers", () => {
  const bundles = createBundles();
  bundles.unrecognized = bundles.engineering;
  const unknownBundle = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId,
    expectedRunIds,
    stageArtifactBundles: bundles,
  });
  assert.equal(unknownBundle.valid, false);
  assert.ok(unknownBundle.reasons.includes("stage_artifact_bundle_keys_invalid"));

  const unknownRun = verifyPhase42StageArtifactBundles({
    tenantId,
    institutionId,
    expectedRunIds: { ...expectedRunIds, unrecognized: "run-unknown" },
    stageArtifactBundles: createBundles(),
  });
  assert.equal(unknownRun.valid, false);
  assert.ok(unknownRun.reasons.includes("stage_artifact_expected_run_id_keys_invalid"));
});
