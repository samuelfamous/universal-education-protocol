import crypto from "node:crypto";
import { canonicalJson } from "./generate-phase42-partner-handoff.mjs";

export const PHASE42_EVIDENCE_SCHEMA = "omnied.phase42-evidence-attestation.v1";
export const PHASE42_EVIDENCE_STAGES = Object.freeze([
  "ENGINEERING_FOUNDATION",
  "DEPLOYMENT",
  "EXTERNAL_CONNECTIVITY",
  "OPERATIONAL_RESILIENCE",
]);

function unsignedRecord(record) {
  const { signature: _signature, ...payload } = record;
  return payload;
}

function parseStrictUtcTimestamp(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  ) {
    return null;
  }

  const parsed = Date.parse(value);

  if (!Number.isFinite(parsed)) return null;

  // Reject impossible dates that Date.parse might normalize.
  if (new Date(parsed).toISOString() !== value) return null;

  return parsed;
}

export function createPhase42EvidenceAttestation({
  stage, tenantId, institutionId, verificationRunId, artifactDigest,
  issuedAt, expiresAt, verifierId, keyId, privateKeyPem, claims = {},
}) {
  if (!PHASE42_EVIDENCE_STAGES.includes(stage)) throw new Error("Unsupported Phase 42 evidence stage");
  if (![tenantId, institutionId, verificationRunId, artifactDigest, issuedAt, expiresAt, verifierId, keyId, privateKeyPem].every(Boolean)) {
    throw new Error("All evidence identity, digest, validity, verifier, and signing-key fields are required");
  }
  if (!/^[a-f0-9]{64}$/i.test(artifactDigest)) throw new Error("artifactDigest must be a SHA-256 hex digest");
  const record = {
    schemaVersion: PHASE42_EVIDENCE_SCHEMA,
    stage,
    tenantId,
    institutionId,
    verificationRunId,
    artifactDigest: artifactDigest.toLowerCase(),
    issuedAt,
    expiresAt,
    verifierId,
    keyId,
    claims,
  };
  const signature = crypto.sign(null, Buffer.from(canonicalJson(record)), privateKeyPem).toString("base64");
  return Object.freeze({ ...record, signature });
}

export function verifyPhase42EvidenceAttestation({
  record, expectedStage, tenantId, institutionId, nowMs = Date.now(), trustStore,
  expectedArtifactDigest = null, maxClockSkewMs = 60_000,
}) {
  const reasons = [];
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return Object.freeze({ valid: false, reasons: Object.freeze(["evidence_missing_or_invalid_shape"]) });
  }
  if (record.schemaVersion !== PHASE42_EVIDENCE_SCHEMA) reasons.push("evidence_schema_unsupported");
  if (record.stage !== expectedStage) reasons.push("evidence_stage_mismatch");
  if (record.tenantId !== tenantId || record.institutionId !== institutionId) reasons.push("evidence_scope_mismatch");
  if (typeof record.verificationRunId !== "string" || !record.verificationRunId.trim()) reasons.push("evidence_verification_run_missing");
  const validExpectedDigest =
    typeof expectedArtifactDigest === "string" &&
    /^[a-f0-9]{64}$/i.test(expectedArtifactDigest);

  const validRecordDigest =
    typeof record.artifactDigest === "string" &&
    /^[a-f0-9]{64}$/i.test(record.artifactDigest);

  if (!validExpectedDigest) {
    reasons.push("evidence_expected_artifact_digest_missing_or_invalid");
  }

  if (!validRecordDigest) {
    reasons.push("evidence_artifact_digest_invalid");
  } else if (
    validExpectedDigest &&
    record.artifactDigest.toLowerCase() !== expectedArtifactDigest.toLowerCase()
  ) {
    reasons.push("evidence_artifact_digest_mismatch");
  }

  const issuedAtMs = parseStrictUtcTimestamp(record.issuedAt);
  const expiresAtMs = parseStrictUtcTimestamp(record.expiresAt);
  if (!Number.isFinite(issuedAtMs) || !Number.isFinite(expiresAtMs)) {
    reasons.push("evidence_validity_window_invalid");
  } else {
    if (issuedAtMs > nowMs + maxClockSkewMs) reasons.push("evidence_issued_in_future");
    if (expiresAtMs <= nowMs) reasons.push("evidence_expired");
    if (expiresAtMs <= issuedAtMs) reasons.push("evidence_validity_window_invalid");
  }

  const trustKeys = trustStore?.keys;

  if (!Array.isArray(trustKeys)) {
    reasons.push("evidence_trust_store_invalid");
  } else {
    const matchingKeys = trustKeys.filter(
      (entry) => entry?.keyId === record.keyId
    );

    if (matchingKeys.length !== 1) {
      reasons.push(
        matchingKeys.length === 0
          ? "evidence_signing_key_untrusted"
          : "evidence_trust_store_duplicate_key_id"
      );
    } else {
      const key = matchingKeys[0];

      const parseStrictTimestamp = parseStrictUtcTimestamp;

      if (key.verifierId !== record.verifierId) {
        reasons.push("evidence_verifier_identity_mismatch");
      }

      if (
        !Array.isArray(key.allowedStages) ||
        !key.allowedStages.includes(expectedStage)
      ) {
        reasons.push("evidence_signer_not_authorized_for_stage");
      }

      if (
        !Array.isArray(key.scopes) ||
        !key.scopes.some(
          (scope) =>
            scope.tenantId === tenantId &&
            scope.institutionId === institutionId
        )
      ) {
        reasons.push("evidence_signer_scope_not_authorized");
      }

      const validity = {};

      for (const field of ["revokedAt", "notBefore", "notAfter"]) {
        if (key[field] !== undefined && key[field] !== null) {
          validity[field] = parseStrictTimestamp(key[field]);

          if (validity[field] === null) {
            reasons.push("evidence_trust_key_validity_invalid");
          }
        }
      }

      if (
        validity.notBefore !== undefined &&
        validity.notAfter !== undefined &&
        validity.notBefore !== null &&
        validity.notAfter !== null &&
        validity.notAfter <= validity.notBefore
      ) {
        reasons.push("evidence_trust_key_validity_invalid");
      }

      if (
        validity.revokedAt !== undefined &&
        validity.revokedAt !== null &&
        validity.revokedAt <= nowMs
      ) {
        reasons.push("evidence_signing_key_revoked");
      }

      if (
        validity.notBefore !== undefined &&
        validity.notBefore !== null &&
        validity.notBefore > nowMs
      ) {
        reasons.push("evidence_signing_key_not_yet_valid");
      }

      if (
        validity.notAfter !== undefined &&
        validity.notAfter !== null &&
        validity.notAfter <= nowMs
      ) {
        reasons.push("evidence_signing_key_expired");
      }

      if (
        typeof key.publicKeyPem !== "string" ||
        !key.publicKeyPem.includes("BEGIN PUBLIC KEY")
      ) {
        reasons.push("evidence_trust_key_malformed");
      } else if (typeof record.signature !== "string") {
        reasons.push("evidence_signature_missing");
      } else {
        try {
          const valid = crypto.verify(
            null,
            Buffer.from(canonicalJson(unsignedRecord(record))),
            key.publicKeyPem,
            Buffer.from(record.signature, "base64")
          );

          if (!valid) reasons.push("evidence_signature_invalid");
        } catch {
          reasons.push("evidence_signature_invalid");
        }
      }
    }
  }
  return Object.freeze({ valid: reasons.length === 0, reasons: Object.freeze(reasons) });
}
