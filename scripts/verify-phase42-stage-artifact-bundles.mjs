import {
  verifyPhase42ArtifactManifest,
} from "./phase42-artifact-manifest.mjs";
import {
  getPhase42StageArtifactInventory,
} from "./phase42-stage-inventory.mjs";

const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

const STAGES = Object.freeze([
  {
    stage: "ENGINEERING_FOUNDATION",
    key: "engineering",
  },
  {
    stage: "DEPLOYMENT",
    key: "deployment",
  },
  {
    stage: "EXTERNAL_CONNECTIVITY",
    key: "externalConnectivity",
  },
  {
    stage: "OPERATIONAL_RESILIENCE",
    key: "operationalResilience",
  },
]);

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function verifyPhase42StageArtifactBundles(input = {}) {
  const {
    tenantId,
    institutionId,
    expectedRunIds,
    stageArtifactBundles,
    stages = null,
  } = input;

  const reasons = [];
  let activeStages = STAGES;

  if (stages !== null) {
    if (
      !Array.isArray(stages) ||
      stages.length === 0 ||
      stages.some((stage) => typeof stage !== "string" || !STAGES.some((entry) => entry.stage === stage)) ||
      new Set(stages).size !== stages.length
    ) {
      return {
        valid: false,
        reasons: ["stage_artifact_stages_invalid"],
        expectedArtifactDigests: {},
      };
    }
    activeStages = STAGES.filter((entry) => stages.includes(entry.stage));
  }
  const expectedArtifactDigests = {};

  if (
    typeof tenantId !== "string" ||
    !tenantId.trim() ||
    typeof institutionId !== "string" ||
    !institutionId.trim()
  ) {
    return {
      valid: false,
      reasons: ["stage_artifact_bundle_scope_missing"],
      expectedArtifactDigests: {},
    };
  }

  if (!isPlainObject(expectedRunIds)) {
    return {
      valid: false,
      reasons: ["stage_artifact_expected_run_ids_missing"],
      expectedArtifactDigests: {},
    };
  }

  if (!isPlainObject(stageArtifactBundles)) {
    return {
      valid: false,
      reasons: ["stage_artifact_bundles_missing"],
      expectedArtifactDigests: {},
    };
  }

  const knownBundleKeys = new Set(STAGES.map((entry) => entry.key));
  if (Object.keys(stageArtifactBundles).some((key) => !knownBundleKeys.has(key))) {
    reasons.push("stage_artifact_bundle_keys_invalid");
  }
  if (Object.keys(expectedRunIds).some((key) => !knownBundleKeys.has(key))) {
    reasons.push("stage_artifact_expected_run_id_keys_invalid");
  }

  for (const { stage, key } of activeStages) {
    const bundle = stageArtifactBundles[key];
    const expectedRunId = expectedRunIds[key];

    if (typeof expectedRunId !== "string" || !expectedRunId.trim()) {
      reasons.push(`stage_artifact_expected_run_id_missing:${stage}`);
      continue;
    }

    if (!isPlainObject(bundle)) {
      reasons.push(`stage_artifact_bundle_missing:${stage}`);
      continue;
    }

    const { manifest, artifactContents } = bundle;

    if (!isPlainObject(manifest)) {
      reasons.push(`stage_artifact_manifest_missing:${stage}`);
      continue;
    }

    if (!isPlainObject(artifactContents)) {
      reasons.push(`stage_artifact_contents_invalid:${stage}`);
      continue;
    }

    if (manifest.stage !== stage) {
      reasons.push(`stage_artifact_manifest_stage_mismatch:${stage}`);
      continue;
    }

    let expectedArtifactIds;
    try {
      expectedArtifactIds = getPhase42StageArtifactInventory(stage);
    } catch {
      reasons.push(`stage_artifact_inventory_unavailable:${stage}`);
      continue;
    }

    if (!Array.isArray(expectedArtifactIds) || expectedArtifactIds.length === 0) {
      reasons.push(`stage_artifact_inventory_invalid:${stage}`);
      continue;
    }

    const verification = verifyPhase42ArtifactManifest({
      manifest,
      artifactContents,
      expectedScope: {
        stage,
        tenantId,
        institutionId,
        runId: expectedRunId,
      },
      expectedArtifactIds,
    });

    if (!verification.valid) {
      for (const reason of verification.reasons ?? []) {
        reasons.push(`${stage.toLowerCase()}_${reason}`);
      }
      continue;
    }

    if (
      typeof verification.manifestDigest !== "string" ||
      !SHA256_PATTERN.test(verification.manifestDigest)
    ) {
      reasons.push(`stage_artifact_manifest_digest_invalid:${stage}`);
      continue;
    }

    expectedArtifactDigests[key] = verification.manifestDigest.toLowerCase();
  }

  const allStagesVerified = activeStages.every(({ key }) =>
    SHA256_PATTERN.test(expectedArtifactDigests[key] ?? ""),
  );

  return Object.freeze({
    valid: reasons.length === 0 && allStagesVerified,
    reasons: Object.freeze(reasons),
    expectedArtifactDigests: Object.freeze(
      expectedArtifactDigests,
    ),
  });
}
