
export const PHASE42_STAGE_ARTIFACT_INVENTORY = Object.freeze({
  ENGINEERING_FOUNDATION: Object.freeze([
    "engineering-baseline-evidence.json",
  ]),
  DEPLOYMENT: Object.freeze([
    "clean-install-evidence.json",
    "device-hardware-evidence.json",
  ]),
  EXTERNAL_CONNECTIVITY: Object.freeze([
    "live-integration-evidence.json",
  ]),
  OPERATIONAL_RESILIENCE: Object.freeze([
    "resilience-and-signoff-evidence.json",
  ]),
});

export const PHASE42_CROSS_CUTTING_ACCEPTANCE_ARTIFACTS =
  Object.freeze([
    "institutional-journey-evidence.json",
  ]);

export const PHASE42_REQUIRED_STAGES = Object.freeze(
  Object.keys(PHASE42_STAGE_ARTIFACT_INVENTORY),
);

export function getPhase42StageArtifactInventory(stage) {
  const inventory = PHASE42_STAGE_ARTIFACT_INVENTORY[stage];

  if (!inventory) {
    throw new Error(`Unknown Phase 42 evidence stage: ${stage}`);
  }

  return inventory;
}

export function validatePhase42StageInventory() {
  const reasons = [];
  const seen = new Set();

  for (const stage of PHASE42_REQUIRED_STAGES) {
    const artifacts = PHASE42_STAGE_ARTIFACT_INVENTORY[stage];

    if (!Array.isArray(artifacts) || artifacts.length === 0) {
      reasons.push(`stage_inventory_empty:${stage}`);
      continue;
    }

    for (const artifact of artifacts) {
      if (
        typeof artifact !== "string" ||
        !artifact.trim() ||
        artifact.includes("/") ||
        artifact.includes("\\")
      ) {
        reasons.push(`stage_inventory_invalid_artifact:${stage}`);
        continue;
      }

      if (seen.has(artifact)) {
        reasons.push(`stage_inventory_duplicate_artifact:${artifact}`);
      }

      seen.add(artifact);
    }
  }

  for (const artifact of PHASE42_CROSS_CUTTING_ACCEPTANCE_ARTIFACTS) {
    if (seen.has(artifact)) {
      reasons.push(`cross_cutting_artifact_misclassified:${artifact}`);
    }
  }

  return Object.freeze({
    valid: reasons.length === 0,
    stages: PHASE42_REQUIRED_STAGES,
    crossCuttingArtifacts:
      PHASE42_CROSS_CUTTING_ACCEPTANCE_ARTIFACTS,
    reasons: Object.freeze(reasons),
  });
}
