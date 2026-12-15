import crypto from "node:crypto";
import { canonicalJson } from "./generate-phase42-partner-handoff.mjs";

export const PHASE42_EVIDENCE_SCHEMA = "omnied.phase42-evidence-attestation.v1";
export const PHASE42_EVIDENCE_STAGES = Object.freeze([
  "ENGINEERING_FOUNDATION",
  "DEPLOYMENT",
  "EXTERNAL_CONNECTIVITY",
  "OPERATIONAL_RESILIENCE",
]);

const ALLOWED_KEY_STAGES = new Set([
  ...PHASE42_EVIDENCE_STAGES,
  "INSTITUTIONAL_JOURNEY",
]);

const STRICT_BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const ED25519_SIGNATURE_BYTES = 64;
const PUBLIC_KEY_PEM_PATTERN = /^-----BEGIN PUBLIC KEY-----\r?\n[\s\S]+\r?\n-----END PUBLIC KEY-----\s*$/;
const PRIVATE_KEY_PEM_PATTERN = /^-----BEGIN (?:ENCRYPTED )?PRIVATE KEY-----\r?\n[\s\S]+\r?\n-----END (?:ENCRYPTED )?PRIVATE KEY-----\s*$/;

const RESERVED_CLAIM_KEYS = new Set([
  "valid",
  "independentlyAccepted",
  "approved",
]);

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function unsignedRecord(record) {
  const { signature: _signature, ...payload } = record;
  return payload;
}

function decodeEd25519Signature(value) {
  if (typeof value !== "string" || value.length === 0 || !STRICT_BASE64.test(value)) {
    return null;
  }
  const decoded = Buffer.from(value, "base64");
  if (
    decoded.length !== ED25519_SIGNATURE_BYTES ||
    decoded.toString("base64") !== value
  ) {
    return null;
  }
  return decoded;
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

  if (new Date(parsed).toISOString() !== value) return null;

  return parsed;
}

function isJsonSafeValue(value, seen) {
  if (value === null) return true;
  const kind = typeof value;
  if (kind === "string" || kind === "boolean") return true;
  if (kind === "number") return Number.isFinite(value);
  if (kind !== "object") return false;

  if (seen.has(value)) return false;
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      if (Object.getOwnPropertySymbols(value).length > 0) {
        return false;
      }
      const ownNames = Object.getOwnPropertyNames(value);
      if (ownNames.length !== value.length + 1) {
        return false;
      }
      const allowedNames = new Set(["length"]);
      for (let i = 0; i < value.length; i += 1) {
        allowedNames.add(String(i));
      }
      for (const name of ownNames) {
        if (!allowedNames.has(name)) {
          return false;
        }
      }
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !desc.enumerable || !("value" in desc) || !isJsonSafeValue(desc.value, seen)) {
          return false;
        }
      }
      return true;
    }

    if (!isPlainObject(value)) {
      return false;
    }

    if (Object.getOwnPropertySymbols(value).length > 0) {
      return false;
    }

    for (const key of Object.getOwnPropertyNames(value)) {
      if (key === "__proto__") {
        return false;
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (
        !desc ||
        !desc.enumerable ||
        !("value" in desc) ||
        !isJsonSafeValue(desc.value, seen)
      ) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  } finally {
    seen.delete(value);
  }
}

export function isPhase42EvidenceTrustStoreJsonSafe(value) {
  return isPlainObject(value) && isJsonSafeValue(value, new Set());
}

function validateClaimsShape(claims) {
  try {
    if (!isPlainObject(claims)) return false;
    if (Object.getOwnPropertySymbols(claims).length > 0) return false;
    for (const key of Object.getOwnPropertyNames(claims)) {
      if (RESERVED_CLAIM_KEYS.has(key) || key === "__proto__") return false;
    }
    return isJsonSafeValue(claims, new Set());
  } catch {
    return false;
  }
}

function validateExactScopes(scopes) {
  if (!Array.isArray(scopes) || scopes.length === 0) {
    return false;
  }

  for (let i = 0; i < scopes.length; i += 1) {
    const scope = scopes[i];
    if (!isPlainObject(scope)) return false;
    const keys = Object.keys(scope);
    if (
      keys.length !== 2 ||
      !keys.includes("tenantId") ||
      !keys.includes("institutionId")
    ) {
      return false;
    }
    if (
      typeof scope.tenantId !== "string" ||
      !scope.tenantId.trim() ||
      typeof scope.institutionId !== "string" ||
      !scope.institutionId.trim()
    ) {
      return false;
    }
    for (let j = 0; j < i; j += 1) {
      if (
        scopes[j].tenantId === scope.tenantId &&
        scopes[j].institutionId === scope.institutionId
      ) {
        return false;
      }
    }
  }

  return true;
}

export function createPhase42EvidenceAttestation({
  stage, tenantId, institutionId, verificationRunId, artifactDigest,
  issuedAt, expiresAt, verifierId, keyId, privateKeyPem, claims = {},
}) {
  if (!PHASE42_EVIDENCE_STAGES.includes(stage)) {
    throw new Error("Unsupported Phase 42 evidence stage");
  }
  if (
    ![tenantId, institutionId, verificationRunId, artifactDigest, issuedAt, expiresAt, verifierId, keyId, privateKeyPem].every(
      (v) => typeof v === "string" && v.trim().length > 0,
    )
  ) {
    throw new Error("All evidence identity, digest, validity, verifier, and signing-key fields are required");
  }
  if (!/^[a-f0-9]{64}$/i.test(artifactDigest)) {
    throw new Error("artifactDigest must be a SHA-256 hex digest");
  }
  const issuedAtMs = parseStrictUtcTimestamp(issuedAt);
  const expiresAtMs = parseStrictUtcTimestamp(expiresAt);
  if (!Number.isFinite(issuedAtMs) || !Number.isFinite(expiresAtMs) || expiresAtMs <= issuedAtMs) {
    throw new Error("issuedAt and expiresAt must be valid strict UTC timestamps with expiresAt after issuedAt");
  }
  if (!validateClaimsShape(claims)) {
    throw new Error("claims must be a JSON-safe plain object without reserved protocol fields");
  }
  if (!PRIVATE_KEY_PEM_PATTERN.test(privateKeyPem)) {
    throw new Error("privateKeyPem must be a PEM-encoded private key");
  }
  let signingKey;
  try {
    signingKey = crypto.createPrivateKey(privateKeyPem);
  } catch {
    throw new Error("privateKeyPem must be a valid private key");
  }
  if (signingKey.type !== "private" || signingKey.asymmetricKeyType !== "ed25519") {
    throw new Error("privateKeyPem must use Ed25519");
  }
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
    signatureAlgorithm: "Ed25519",
    claims,
  };
  const signature = crypto.sign(null, Buffer.from(canonicalJson(record)), signingKey).toString("base64");
  return Object.freeze({ ...record, signature });
}

export function verifyPhase42EvidenceAttestation({
  record, expectedStage, tenantId, institutionId, nowMs = Date.now(), trustStore,
  expectedArtifactDigest = null, maxClockSkewMs = 60_000,
}) {
  const reasons = [];
  if (!isPlainObject(record)) {
    return Object.freeze({ valid: false, reasons: Object.freeze(["evidence_missing_or_invalid_shape"]) });
  }
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    reasons.push("evidence_evaluation_time_invalid");
  }
  if (!Number.isFinite(maxClockSkewMs) || maxClockSkewMs < 0) {
    reasons.push("evidence_clock_skew_tolerance_invalid");
  }
  if (record.schemaVersion !== PHASE42_EVIDENCE_SCHEMA) reasons.push("evidence_schema_unsupported");
  if (record.stage !== expectedStage) reasons.push("evidence_stage_mismatch");
  if (record.tenantId !== tenantId || record.institutionId !== institutionId) reasons.push("evidence_scope_mismatch");
  if (typeof record.verificationRunId !== "string" || !record.verificationRunId.trim()) reasons.push("evidence_verification_run_missing");
  if (record.signatureAlgorithm !== undefined && record.signatureAlgorithm !== "Ed25519") {
    reasons.push("evidence_signature_algorithm_invalid");
  }
  if (!validateClaimsShape(record.claims)) reasons.push("evidence_claims_invalid");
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
  } else if (Number.isFinite(nowMs) && nowMs >= 0 && Number.isFinite(maxClockSkewMs) && maxClockSkewMs >= 0) {
    if (issuedAtMs > nowMs + maxClockSkewMs) reasons.push("evidence_issued_in_future");
    if (expiresAtMs <= nowMs) reasons.push("evidence_expired");
    if (expiresAtMs <= issuedAtMs) reasons.push("evidence_validity_window_invalid");
  }

  const trustKeys = isPlainObject(trustStore) ? trustStore.keys : null;

  if (!Array.isArray(trustKeys) || trustKeys.length === 0) {
    reasons.push("evidence_trust_store_invalid");
  } else {
    const seenKeyIds = new Set();
    let trustStoreDuplicateKeyId = false;
    let trustStoreMalformedEntry = false;

    for (const entry of trustKeys) {
      if (!isPlainObject(entry) || typeof entry.keyId !== "string" || !entry.keyId.trim()) {
        trustStoreMalformedEntry = true;
        continue;
      }
      if (seenKeyIds.has(entry.keyId)) {
        trustStoreDuplicateKeyId = true;
      }
      seenKeyIds.add(entry.keyId);
    }

    if (trustStoreMalformedEntry) {
      reasons.push("evidence_trust_store_invalid");
    }
    if (trustStoreDuplicateKeyId) {
      reasons.push("evidence_trust_store_duplicate_key_id");
    }

    const matchingKeys = trustKeys.filter(
      (entry) => isPlainObject(entry) && entry.keyId === record.keyId,
    );

    if (matchingKeys.length === 0) {
      reasons.push("evidence_signing_key_untrusted");
    } else if (matchingKeys.length === 1) {
      const key = matchingKeys[0];

      if (typeof key.verifierId !== "string" || !key.verifierId.trim() || key.verifierId !== record.verifierId) {
        reasons.push("evidence_verifier_identity_mismatch");
      }

      if (
        !Array.isArray(key.allowedStages) ||
        key.allowedStages.length === 0 ||
        new Set(key.allowedStages).size !== key.allowedStages.length ||
        key.allowedStages.some((s) => typeof s !== "string" || !ALLOWED_KEY_STAGES.has(s))
      ) {
        reasons.push("evidence_trust_key_stages_invalid");
      } else if (!key.allowedStages.includes(expectedStage)) {
        reasons.push("evidence_signer_not_authorized_for_stage");
      }

      if (!validateExactScopes(key.scopes)) {
        reasons.push("evidence_trust_key_scopes_invalid");
      } else if (
        !key.scopes.some(
          (scope) =>
            scope.tenantId === tenantId &&
            scope.institutionId === institutionId,
        )
      ) {
        reasons.push("evidence_signer_scope_not_authorized");
      }

      const validity = {};

      for (const field of ["revokedAt", "notBefore", "notAfter"]) {
        if (key[field] !== undefined && key[field] !== null) {
          validity[field] = parseStrictUtcTimestamp(key[field]);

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

      if (Number.isFinite(nowMs) && nowMs >= 0) {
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
      }

      let parsedPublicKey = null;
      if (
        typeof key.publicKeyPem !== "string" ||
        !PUBLIC_KEY_PEM_PATTERN.test(key.publicKeyPem)
      ) {
        reasons.push("evidence_trust_key_malformed");
      } else {
        try {
          const candidateKey = crypto.createPublicKey(key.publicKeyPem);
          if (candidateKey.type !== "public" || candidateKey.asymmetricKeyType !== "ed25519") {
            reasons.push("evidence_trust_key_unsupported_algorithm");
          } else {
            parsedPublicKey = candidateKey;
          }
        } catch {
          reasons.push("evidence_trust_key_malformed");
        }
      }

      if (typeof record.signature !== "string") {
        reasons.push("evidence_signature_missing");
      } else if (parsedPublicKey !== null) {
        const signatureBytes = decodeEd25519Signature(record.signature);
        if (!signatureBytes) {
          reasons.push("evidence_signature_invalid");
        } else if (!reasons.includes("evidence_claims_invalid")) {
          try {
            const valid = crypto.verify(
              null,
              Buffer.from(canonicalJson(unsignedRecord(record))),
              parsedPublicKey,
              signatureBytes,
            );

            if (!valid) reasons.push("evidence_signature_invalid");
          } catch {
            reasons.push("evidence_signature_invalid");
          }
        }
      }
    }
  }
  return Object.freeze({ valid: reasons.length === 0, reasons: Object.freeze(reasons) });
}
