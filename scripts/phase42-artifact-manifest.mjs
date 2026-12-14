import { createHash } from "node:crypto";

export const PHASE42_ARTIFACT_MANIFEST_SCHEMA =
  "omnied.phase42-artifact-manifest.v1";

export const PHASE42_ARTIFACT_STAGES = Object.freeze([
  "ENGINEERING_FOUNDATION",
  "DEPLOYMENT",
  "EXTERNAL_CONNECTIVITY",
  "OPERATIONAL_RESILIENCE",
]);

const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ARTIFACT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

const SCOPE_FIELDS = Object.freeze([
  ["stage", "stage"],
  ["tenantId", "tenant_id"],
  ["institutionId", "institution_id"],
  ["runId", "run_id"],
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isStrictUtcTimestamp(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  ) {
    return false;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function canonicalJson(value) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return JSON.stringify(value);
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Canonical JSON does not support non-finite numbers.");
    }
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }

  if (typeof value === "object") {
    const keys = Object.keys(value).sort();

    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }

  throw new TypeError("Unsupported value in canonical JSON.");
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function getArtifactBytes(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  return null;
}

function manifestPayload(manifest) {
  const { manifestDigest, ...payload } = manifest;
  return payload;
}

function validateIdentity(input) {
  const reasons = [];

  if (!PHASE42_ARTIFACT_STAGES.includes(input.stage)) {
    reasons.push("manifest_stage_invalid");
  }

  for (const [field, code] of SCOPE_FIELDS.slice(1)) {
    if (!isNonEmptyString(input[field])) {
      reasons.push(`manifest_${code}_missing`);
    }
  }

  if (!isStrictUtcTimestamp(input.createdAt)) {
    reasons.push("manifest_created_at_invalid");
  }

  return reasons;
}

function validateExpectedScope(expectedScope) {
  const reasons = [];

  if (!expectedScope || typeof expectedScope !== "object") {
    return ["manifest_expected_scope_missing"];
  }

  for (const [field, code] of SCOPE_FIELDS) {
    if (!isNonEmptyString(expectedScope[field])) {
      reasons.push(`manifest_expected_scope_${code}_missing`);
    }
  }

  if (
    isNonEmptyString(expectedScope.stage) &&
    !PHASE42_ARTIFACT_STAGES.includes(expectedScope.stage)
  ) {
    reasons.push("manifest_expected_scope_stage_invalid");
  }

  return reasons;
}

function validateExpectedArtifactIds(expectedArtifactIds) {
  const reasons = [];

  if (
    !Array.isArray(expectedArtifactIds) ||
    expectedArtifactIds.length === 0
  ) {
    return {
      reasons: ["manifest_expected_artifact_inventory_missing"],
      ids: [],
    };
  }

  const seen = new Set();

  for (const id of expectedArtifactIds) {
    if (!isNonEmptyString(id) || !ARTIFACT_ID_PATTERN.test(id)) {
      reasons.push("manifest_expected_artifact_id_invalid");
      continue;
    }

    if (seen.has(id)) {
      reasons.push("manifest_expected_artifact_id_duplicate");
    }

    seen.add(id);
  }

  return {
    reasons,
    ids: [...seen].sort(),
  };
}

export function createPhase42ArtifactManifest(input = {}) {
  const identityReasons = validateIdentity(input);

  if (identityReasons.length > 0) {
    throw new TypeError(identityReasons.join(","));
  }

  if (!Array.isArray(input.artifacts) || input.artifacts.length === 0) {
    throw new TypeError("manifest_artifacts_missing");
  }

  const seen = new Set();

  const artifacts = input.artifacts.map((artifact) => {
    if (!artifact || typeof artifact !== "object") {
      throw new TypeError("manifest_artifact_invalid");
    }

    const { artifactId, mediaType, content } = artifact;
    const bytes = getArtifactBytes(content);

    if (
      !isNonEmptyString(artifactId) ||
      !ARTIFACT_ID_PATTERN.test(artifactId)
    ) {
      throw new TypeError("manifest_artifact_id_invalid");
    }

    if (seen.has(artifactId)) {
      throw new TypeError("manifest_artifact_id_duplicate");
    }
    seen.add(artifactId);

    if (!isNonEmptyString(mediaType)) {
      throw new TypeError("manifest_artifact_media_type_invalid");
    }

    if (!bytes) {
      throw new TypeError("manifest_artifact_content_invalid");
    }

    return {
      artifactId,
      mediaType,
      required: artifact.required !== false,
      sizeBytes: bytes.byteLength,
      sha256: sha256(bytes),
    };
  });

  artifacts.sort((a, b) => a.artifactId.localeCompare(b.artifactId));

  const payload = {
    schema: PHASE42_ARTIFACT_MANIFEST_SCHEMA,
    stage: input.stage,
    tenantId: input.tenantId,
    institutionId: input.institutionId,
    runId: input.runId,
    createdAt: input.createdAt,
    artifactCount: artifacts.length,
    artifacts,
  };

  return Object.freeze({
    ...payload,
    manifestDigest: sha256(canonicalJson(payload)),
  });
}

export function verifyPhase42ArtifactManifest(input = {}) {
  const {
    manifest,
    artifactContents,
    expectedScope,
    expectedArtifactIds,
  } = input;

  const reasons = [];

  if (!manifest || typeof manifest !== "object") {
    return {
      valid: false,
      reasons: ["manifest_missing"],
      manifestDigest: null,
    };
  }

  if (manifest.schema !== PHASE42_ARTIFACT_MANIFEST_SCHEMA) {
    reasons.push("manifest_schema_invalid");
  }

  reasons.push(...validateIdentity(manifest));
  reasons.push(...validateExpectedScope(expectedScope));

  const expectedInventory = validateExpectedArtifactIds(expectedArtifactIds);
  reasons.push(...expectedInventory.reasons);

  if (
    !Array.isArray(manifest.artifacts) ||
    manifest.artifacts.length === 0
  ) {
    reasons.push("manifest_artifacts_missing");
  }

  if (
    !Number.isSafeInteger(manifest.artifactCount) ||
    manifest.artifactCount !== manifest.artifacts?.length
  ) {
    reasons.push("manifest_artifact_count_mismatch");
  }

  if (
    !isNonEmptyString(manifest.manifestDigest) ||
    !SHA256_PATTERN.test(manifest.manifestDigest)
  ) {
    reasons.push("manifest_digest_invalid");
  }

  if (expectedScope && typeof expectedScope === "object") {
    for (const [field] of SCOPE_FIELDS) {
      if (
        isNonEmptyString(expectedScope[field]) &&
        manifest[field] !== expectedScope[field]
      ) {
        reasons.push(`manifest_${field}_scope_mismatch`);
      }
    }
  }

  if (!artifactContents || typeof artifactContents !== "object") {
    reasons.push("manifest_artifact_contents_missing");
  }

  const seen = new Set();
  let previousId = null;

  for (const artifact of manifest.artifacts ?? []) {
    if (!artifact || typeof artifact !== "object") {
      reasons.push("manifest_artifact_invalid");
      continue;
    }

    const {
      artifactId,
      mediaType,
      sizeBytes,
      sha256: expectedHash,
    } = artifact;

    if (
      !isNonEmptyString(artifactId) ||
      !ARTIFACT_ID_PATTERN.test(artifactId)
    ) {
      reasons.push("manifest_artifact_id_invalid");
      continue;
    }

    if (seen.has(artifactId)) {
      reasons.push(`manifest_artifact_id_duplicate:${artifactId}`);
      continue;
    }
    seen.add(artifactId);

    if (previousId !== null && previousId.localeCompare(artifactId) > 0) {
      reasons.push("manifest_artifact_order_invalid");
    }
    previousId = artifactId;

    if (!isNonEmptyString(mediaType)) {
      reasons.push(`manifest_artifact_media_type_invalid:${artifactId}`);
    }

    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
      reasons.push(`manifest_artifact_size_invalid:${artifactId}`);
    }

    if (!isNonEmptyString(expectedHash) || !SHA256_PATTERN.test(expectedHash)) {
      reasons.push(`manifest_artifact_digest_invalid:${artifactId}`);
    }

    const bytes = getArtifactBytes(artifactContents?.[artifactId]);

    if (!bytes) {
      reasons.push(`manifest_artifact_content_unavailable:${artifactId}`);
      continue;
    }

    if (bytes.byteLength !== sizeBytes) {
      reasons.push(`manifest_artifact_size_mismatch:${artifactId}`);
    }

    if (sha256(bytes) !== expectedHash) {
      reasons.push(`manifest_artifact_digest_mismatch:${artifactId}`);
    }
  }

  if (manifest.artifactCount !== seen.size) {
    reasons.push("manifest_artifact_count_mismatch");
  }

  const actualIds = [...seen].sort();
  const expectedIds = expectedInventory.ids;

  if (
    expectedIds.length > 0 &&
    canonicalJson(actualIds) !== canonicalJson(expectedIds)
  ) {
    reasons.push("manifest_required_artifact_inventory_mismatch");
  }

  if (artifactContents && typeof artifactContents === "object") {
    const suppliedIds = Object.keys(artifactContents).sort();

    if (
      expectedIds.length > 0 &&
      canonicalJson(suppliedIds) !== canonicalJson(expectedIds)
    ) {
      reasons.push("manifest_supplied_artifact_inventory_mismatch");
    }
  }

  try {
    const computedDigest = sha256(canonicalJson(manifestPayload(manifest)));

    if (
      SHA256_PATTERN.test(manifest.manifestDigest ?? "") &&
      computedDigest !== manifest.manifestDigest
    ) {
      reasons.push("manifest_digest_mismatch");
    }
  } catch {
    reasons.push("manifest_canonicalization_failed");
  }

  return {
    valid: reasons.length === 0,
    reasons: [...new Set(reasons)],
    manifestDigest: manifest.manifestDigest ?? null,
  };
}
