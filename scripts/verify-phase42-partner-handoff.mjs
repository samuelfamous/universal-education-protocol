import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  canonicalJson,
  sha256Hex,
  validateExternalHttpsUrl,
} from "./generate-phase42-partner-handoff.mjs";
import {
  isPhase42EvidenceTrustStoreJsonSafe,
} from "./phase42-evidence-attestation.mjs";

const MAX_PACKET_FILE_BYTES = 2 * 1024 * 1024;
const MAX_OIDC_RESPONSE_BYTES = 1024 * 1024;
const OIDC_FETCH_TIMEOUT_MS = 8_000;
const OIDC_MAX_TOKEN_AGE_MS = 10 * 60_000;
const OIDC_MAX_TOKEN_LIFETIME_MS = 60 * 60_000;
const OIDC_ALLOWED_ALGORITHMS = Object.freeze(["RS256", "ES256", "EdDSA"]);

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function strictBase64(value, expectedBytes = null) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return null;
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.toString("base64") !== value) return null;
  if (expectedBytes !== null && decoded.length !== expectedBytes) return null;
  return decoded;
}

function parseTimestamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value) return null;
  return parsed;
}

function isTimestampExpired(value, nowMs) {
  const parsed = parseTimestamp(value);
  return parsed === null || parsed <= nowMs;
}

function verifyProof(payload, proof, publicKeyPem, expectedKeyId = null) {
  if (!isPlainObject(proof) || proof.algorithm !== "Ed25519") return false;
  if (typeof proof.keyId !== "string" || !proof.keyId.trim()) return false;
  if (expectedKeyId !== null && proof.keyId !== expectedKeyId) return false;
  if (typeof proof.payloadDigest !== "string" || !/^[a-f0-9]{64}$/.test(proof.payloadDigest)) return false;
  if (!publicKeyPem) return false;

  const signature = strictBase64(proof.signature, 64);
  if (!signature) return false;
  const expectedDigest = sha256Hex(canonicalJson(payload));
  if (proof.payloadDigest !== expectedDigest) return false;

  try {
    const publicKey = crypto.createPublicKey(publicKeyPem);
    if (publicKey.type !== "public" || publicKey.asymmetricKeyType !== "ed25519") return false;
    return crypto.verify(null, Buffer.from(expectedDigest, "utf8"), publicKey, signature);
  } catch {
    return false;
  }
}

function validateTrustedAuthority(authority, tenantId, institutionId, institutionDomain, nowMs, reasons) {
  if (!isPlainObject(authority)) {
    reasons.push("missing_trusted_institutional_authority");
    return null;
  }

  if (authority.tenantId !== tenantId) reasons.push("cross_tenant_authority_mismatch");
  if (authority.institutionId !== institutionId) reasons.push("cross_institution_authority_mismatch");
  if (authority.institutionDomain !== institutionDomain) reasons.push("cross_institution_domain_authority_mismatch");
  if (typeof authority.oidcIssuerUrl !== "string" || typeof authority.oidcAudience !== "string" || !authority.oidcAudience.trim()) reasons.push("trusted_oidc_configuration_missing");
  try {
    if (validateExternalHttpsUrl(authority.oidcIssuerUrl, "trusted_oidc_issuer") !== authority.oidcIssuerUrl) reasons.push("trusted_oidc_issuer_not_canonical");
  } catch {
    reasons.push("trusted_oidc_issuer_invalid");
  }
  if (typeof authority.keyId !== "string" || !authority.keyId.trim()) reasons.push("trusted_authority_key_id_missing");
  if (!Array.isArray(authority.allowedRoles) || authority.allowedRoles.length === 0 || authority.allowedRoles.some((role) => typeof role !== "string" || !role.trim()) || new Set(authority.allowedRoles).size !== authority.allowedRoles.length) {
    reasons.push("trusted_authority_roles_invalid");
  }
  if (
    !Array.isArray(authority.revokedKeyIds ?? []) ||
    (authority.revokedKeyIds ?? []).some((id) => typeof id !== "string" || !id.trim()) ||
    !Array.isArray(authority.revokedOfficerIds ?? []) ||
    (authority.revokedOfficerIds ?? []).some((id) => typeof id !== "string" || !id.trim()) ||
    !Array.isArray(authority.allowedOfficerIds) ||
    authority.allowedOfficerIds.length === 0 ||
    authority.allowedOfficerIds.some((id) => typeof id !== "string" || !id.trim()) ||
    new Set(authority.allowedOfficerIds).size !== authority.allowedOfficerIds.length
  ) {
    reasons.push("trusted_authority_officer_or_revocation_lists_invalid");
  }

  let publicKey;
  try {
    publicKey = crypto.createPublicKey(authority.publicKeyPem);
    if (publicKey.type !== "public" || publicKey.asymmetricKeyType !== "ed25519") throw new Error("wrong_key_type");
  } catch {
    reasons.push("trusted_authority_public_key_invalid");
    return null;
  }

  const notBefore = authority.notBefore == null ? null : parseTimestamp(authority.notBefore);
  const notAfter = authority.notAfter == null ? null : parseTimestamp(authority.notAfter);
  const revokedAt = authority.revokedAt == null ? null : parseTimestamp(authority.revokedAt);
  if ((authority.notBefore != null && notBefore === null) || (authority.notAfter != null && notAfter === null) || (authority.revokedAt != null && revokedAt === null)) {
    reasons.push("trusted_authority_validity_invalid");
  }
  if (notBefore !== null && nowMs < notBefore) reasons.push("trusted_authority_not_yet_valid");
  if (notAfter !== null && nowMs >= notAfter) reasons.push("trusted_authority_expired");
  if (revokedAt !== null && revokedAt <= nowMs) reasons.push("trusted_authority_revoked");
  if ((authority.revokedKeyIds ?? []).includes(authority.keyId)) reasons.push("revoked_institutional_signing_key");

  let receiptPublicKey;
  try {
    receiptPublicKey = crypto.createPublicKey(authority.receiptPublicKeyPem);
    if (receiptPublicKey.type !== "public" || receiptPublicKey.asymmetricKeyType !== "ed25519") throw new Error("wrong_receipt_key_type");
  } catch {
    reasons.push("trusted_receipt_public_key_invalid");
  }
  if (typeof authority.receiptKeyId !== "string" || !authority.receiptKeyId.trim() || authority.receiptKeyId === authority.keyId) reasons.push("trusted_receipt_key_id_invalid");
  if (authority.receiptKeyId && (authority.revokedKeyIds ?? []).includes(authority.receiptKeyId)) reasons.push("revoked_receipt_signing_key");

  return { publicKeyPem: authority.publicKeyPem, keyId: authority.keyId, receiptPublicKeyPem: authority.receiptPublicKeyPem, receiptKeyId: authority.receiptKeyId };
}

async function readBoundedJsonResponse(response, label) {
  if (!response || response.ok !== true) throw new Error(`${label}_http_failure`);
  if (response.redirected === true) throw new Error(`${label}_redirect_prohibited`);
  const contentType = response.headers?.get?.("content-type") ?? "";
  if (!/^application\/(?:[a-z0-9.+-]*\+)?json(?:\s*;|$)/i.test(contentType)) throw new Error(`${label}_content_type_invalid`);
  const contentLength = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_OIDC_RESPONSE_BYTES) throw new Error(`${label}_response_too_large`);
  if (typeof response.arrayBuffer !== "function") throw new Error(`${label}_response_body_unavailable`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_OIDC_RESPONSE_BYTES) throw new Error(`${label}_response_too_large`);
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error(`${label}_json_invalid`);
  }
}

async function fetchOidcJson(fetchImpl, url, label) {
  const response = await fetchImpl(url, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(OIDC_FETCH_TIMEOUT_MS),
    headers: { accept: "application/json" },
  });
  return readBoundedJsonResponse(response, label);
}

export async function verifyLiveOidcFederation({
  issuerUrl,
  expectedAudience,
  expectedNonce,
  idTokenJwt,
  jwksPayload,
  discoveryPayload,
  fetchImpl = fetch,
  nowMs = Date.now(),
}) {
  if (!Number.isFinite(nowMs) || nowMs < 0) throw new TypeError("oidc_evaluation_time_invalid");
  if (typeof expectedAudience !== "string" || !expectedAudience.trim()) throw new TypeError("oidc_expected_audience_required");
  if (typeof expectedNonce !== "string" || expectedNonce.length < 16) throw new TypeError("oidc_expected_nonce_required");
  if (typeof fetchImpl !== "function") throw new TypeError("oidc_fetch_implementation_invalid");

  const normalizedIssuer = validateExternalHttpsUrl(issuerUrl, "oidcIssuerUrl");
  const issuer = new URL(normalizedIssuer);
  const discovery = discoveryPayload ?? await fetchOidcJson(fetchImpl, `${normalizedIssuer}/.well-known/openid-configuration`, "oidc_discovery");

  if (!isPlainObject(discovery) || discovery.issuer !== normalizedIssuer) throw new Error("oidc_discovery_issuer_mismatch");
  if (typeof discovery.jwks_uri !== "string") throw new Error("oidc_discovery_jwks_uri_missing");
  const normalizedJwksUrl = validateExternalHttpsUrl(discovery.jwks_uri, "jwks_uri");
  const jwksUrl = new URL(normalizedJwksUrl);
  if (jwksUrl.origin !== issuer.origin) throw new Error("oidc_jwks_origin_not_trusted");

  const jwks = jwksPayload ?? await fetchOidcJson(fetchImpl, normalizedJwksUrl, "oidc_jwks");
  if (!isPlainObject(jwks) || !Array.isArray(jwks.keys) || jwks.keys.length === 0) throw new Error("oidc_jwks_invalid");

  if (typeof idTokenJwt !== "string" || idTokenJwt.length > 32_768) throw new Error("oidc_id_token_invalid");
  const parts = idTokenJwt.split(".");
  if (parts.length !== 3 || parts.some((part) => !part || !/^[A-Za-z0-9_-]+$/.test(part))) throw new Error("oidc_compact_jwt_invalid");

  let header;
  let claims;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("oidc_jwt_json_invalid");
  }
  if (!isPlainObject(header) || !isPlainObject(claims)) throw new Error("oidc_jwt_shape_invalid");
  if (!OIDC_ALLOWED_ALGORITHMS.includes(header.alg)) throw new Error("oidc_jwt_algorithm_invalid");
  if (header.crit !== undefined || header.b64 === false || header.jku !== undefined || header.x5u !== undefined || header.jwk !== undefined) throw new Error("oidc_jwt_critical_or_remote_key_header_prohibited");
  if (typeof header.kid !== "string" || !header.kid.trim()) throw new Error("oidc_jwt_kid_required");

  const matchingKeys = jwks.keys.filter((key) => key?.kid === header.kid);
  if (matchingKeys.length !== 1) throw new Error("oidc_jwks_key_missing_or_ambiguous");
  const jwk = matchingKeys[0];
  const expectedKty = header.alg === "RS256" ? "RSA" : header.alg === "ES256" ? "EC" : "OKP";
  if (jwk.kty !== expectedKty) throw new Error("oidc_jwk_key_type_mismatch");
  if (jwk.use !== undefined && jwk.use !== "sig") throw new Error("oidc_jwk_use_invalid");
  if (jwk.alg !== undefined && jwk.alg !== header.alg) throw new Error("oidc_jwk_algorithm_mismatch");
  if (jwk.key_ops !== undefined && (!Array.isArray(jwk.key_ops) || !jwk.key_ops.includes("verify"))) throw new Error("oidc_jwk_key_ops_invalid");
  if (header.alg === "ES256" && (jwk.crv !== "P-256" || !jwk.x || !jwk.y)) throw new Error("oidc_es256_jwk_invalid");
  if (header.alg === "EdDSA" && jwk.crv !== "Ed25519") throw new Error("oidc_eddsa_jwk_invalid");

  let publicKey;
  try {
    publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  } catch {
    throw new Error("oidc_jwk_public_key_invalid");
  }
  if (header.alg === "RS256" && (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error("oidc_rsa_key_too_small");
  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, "utf8");
  const signature = Buffer.from(parts[2], "base64url");
  let signatureValid = false;
  try {
    if (header.alg === "EdDSA") signatureValid = crypto.verify(null, signingInput, publicKey, signature);
    else if (header.alg === "RS256") signatureValid = crypto.verify("RSA-SHA256", signingInput, publicKey, signature);
    else signatureValid = signature.length === 64 && crypto.verify("sha256", signingInput, { key: publicKey, dsaEncoding: "ieee-p1363" }, signature);
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) throw new Error("oidc_jwt_signature_invalid");

  if (claims.iss !== normalizedIssuer) throw new Error("oidc_jwt_issuer_mismatch");
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(expectedAudience)) throw new Error("oidc_jwt_audience_mismatch");
  if (audiences.length > 1 && claims.azp !== expectedAudience) throw new Error("oidc_jwt_authorized_party_mismatch");
  if (typeof claims.sub !== "string" || !claims.sub.trim()) throw new Error("oidc_jwt_subject_missing");
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp * 1000 <= nowMs) throw new Error("oidc_jwt_expired_or_exp_missing");
  if (typeof claims.iat !== "number" || !Number.isFinite(claims.iat) || claims.iat * 1000 > nowMs + 60_000 || nowMs - claims.iat * 1000 > OIDC_MAX_TOKEN_AGE_MS || claims.exp * 1000 - claims.iat * 1000 > OIDC_MAX_TOKEN_LIFETIME_MS) throw new Error("oidc_jwt_issued_at_invalid");
  if (claims.nbf !== undefined && (typeof claims.nbf !== "number" || !Number.isFinite(claims.nbf) || claims.nbf * 1000 > nowMs)) throw new Error("oidc_jwt_not_yet_valid");
  if (claims.nonce !== expectedNonce) throw new Error("oidc_jwt_nonce_mismatch");

  return Object.freeze({ verified: true, issuer: normalizedIssuer, audience: expectedAudience, subject: claims.sub, nonce: claims.nonce });
}

function readPacketFile(filePath) {
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("packet_artifact_not_regular_file");
  if (stat.size > MAX_PACKET_FILE_BYTES) throw new Error("packet_artifact_too_large");
  return fs.readFileSync(filePath, "utf8");
}

export async function verifyPhase42PartnerHandoffPacket(packetDir, options = {}) {
  const {
    trustedAuthority = null,
    consumeChallenge = null,
    oidcVerifier = null,
    expectedAcceptanceEvidenceDigest = null,
    nowMs = Date.now(),
  } = options;
  const reasons = [];
  if (!Number.isFinite(nowMs) || nowMs < 0) throw new TypeError("handoff_evaluation_time_invalid");
  if (typeof packetDir !== "string" || !packetDir.trim()) throw new TypeError("handoff_packet_directory_required");

  const filenames = [
    "01-institutional-onboarding-manifest.json",
    "02-canonical-sis-sample-payload.json",
    "03-phase42-pilot-deployment-checklist.md",
    "04-external-institutional-signoff-attestation.json",
  ];
  let raw;
  try {
    raw = filenames.map((name) => readPacketFile(path.join(packetDir, name)));
  } catch (error) {
    return Object.freeze({ valid: false, bundleDigestValid: false, handoffVerified: false, promoted: false, decision: "HOLD_PENDING_EXTERNAL_EVIDENCE", reasons: Object.freeze([`packet_artifact_unavailable:${error.message}`]) });
  }

  let manifest;
  let attestation;
  try {
    manifest = JSON.parse(raw[0]);
    attestation = JSON.parse(raw[3]);
  } catch {
    return Object.freeze({ valid: false, bundleDigestValid: false, handoffVerified: false, promoted: false, decision: "HOLD_PENDING_EXTERNAL_EVIDENCE", reasons: Object.freeze(["packet_json_invalid"]) });
  }

  if (!isPlainObject(manifest) || !isPlainObject(attestation)) reasons.push("packet_document_shape_invalid");
  if (manifest?.schemaVersion !== "omnied.phase42-partner-onboarding.v2") reasons.push("manifest_schema_invalid");
  if (attestation?.schemaVersion !== "omnied.phase42-external-signoff.v2") reasons.push("attestation_schema_invalid");
  const expectedDigest = sha256Hex(raw[0] + raw[1] + raw[2]);
  const bundleDigestValid = attestation?.evidenceBundleDigest === expectedDigest;
  if (!bundleDigestValid) reasons.push("evidence_bundle_digest_mismatch");
  if (typeof expectedAcceptanceEvidenceDigest !== "string" || !/^[a-f0-9]{64}$/.test(expectedAcceptanceEvidenceDigest)) {
    reasons.push("expected_acceptance_evidence_digest_missing_or_invalid");
  } else if (attestation?.acceptanceEvidenceDigest !== expectedAcceptanceEvidenceDigest) {
    reasons.push("acceptance_evidence_digest_mismatch");
  }

  const institution = manifest?.institution;
  const manifestTenantId = institution?.tenantId;
  const manifestInstitutionId = institution?.institutionId;
  const manifestDomain = institution?.institutionDomain;
  const manifestChallenge = manifest?.challenge;
  if (manifest?.packetMode !== "INSTITUTION_SPECIFIC" || manifest?.syntheticDemonstrationOnly !== false) reasons.push("synthetic_or_non_institution_packet_prohibited");
  if (![manifestTenantId, manifestInstitutionId, manifestDomain].every((value) => typeof value === "string" && value.trim())) reasons.push("manifest_institution_identity_invalid");
  const challengeIssuedAt = parseTimestamp(manifestChallenge?.issuedAt);
  const challengeExpiresAt = parseTimestamp(manifestChallenge?.expiresAt);
  if (!isPlainObject(manifestChallenge) || typeof manifestChallenge.nonce !== "string" || manifestChallenge.nonce.length < 16 || challengeIssuedAt === null || challengeIssuedAt > nowMs + 60_000 || challengeExpiresAt === null || challengeExpiresAt <= nowMs || challengeExpiresAt <= challengeIssuedAt) reasons.push("manifest_challenge_invalid_or_expired");

  if (attestation?.tenantId !== manifestTenantId || attestation?.institutionId !== manifestInstitutionId || attestation?.institutionDomain !== manifestDomain) reasons.push("manifest_and_attestation_identity_mismatch");
  if (attestation?.packetMode !== "INSTITUTION_SPECIFIC" || attestation?.syntheticDemonstrationOnly !== false) reasons.push("synthetic_attestation_prohibited");
  if (attestation?.selfApproved === true || attestation?.internalAuthorSignoff === true) reasons.push("internal_self_approval_prohibited");
  if (attestation?.status !== "ATTESTED_EXTERNAL_INSTITUTION") reasons.push("pending_external_institutional_attestation");

  const officerId = typeof attestation?.authorizedOfficerId === "string" ? attestation.authorizedOfficerId.trim() : "";
  const officerRole = typeof attestation?.authorizedOfficerRole === "string" ? attestation.authorizedOfficerRole.trim() : "";
  if (!officerId) reasons.push("missing_authorized_officer_id");
  if (!officerRole) reasons.push("missing_authorized_officer_role");
  const attestedAt = parseTimestamp(attestation?.attestedAt);
  const expiresAt = parseTimestamp(attestation?.expiresAt);
  if (attestedAt === null || attestedAt > nowMs + 60_000 || (challengeIssuedAt !== null && attestedAt < challengeIssuedAt)) reasons.push("missing_or_invalid_attested_timestamp");
  if (expiresAt === null || expiresAt <= nowMs || (attestedAt !== null && expiresAt <= attestedAt)) reasons.push("attestation_expired_or_missing_expiry");

  const challengeNonce = attestation?.challenge?.nonce;
  if (!manifestChallenge || challengeNonce !== manifestChallenge.nonce || canonicalJson(attestation?.challenge) !== canonicalJson(manifestChallenge)) reasons.push("challenge_nonce_mismatch");
  if (isTimestampExpired(attestation?.challenge?.expiresAt, nowMs)) reasons.push("challenge_expired");

  let authoritySnapshot = null;
  if (trustedAuthority !== null) {
    try {
      if (!isPhase42EvidenceTrustStoreJsonSafe(trustedAuthority)) throw new Error("not_json_safe");
      const serializedAuthority = JSON.stringify(trustedAuthority);
      if (typeof serializedAuthority !== "string") throw new Error("not_serializable");
      authoritySnapshot = JSON.parse(serializedAuthority);
    } catch {
      reasons.push("trusted_authority_document_invalid");
    }
  }
  const authority = validateTrustedAuthority(authoritySnapshot, manifestTenantId, manifestInstitutionId, manifestDomain, nowMs, reasons);
  if (manifest?.identityFederation?.oidcIssuerUrl !== authoritySnapshot?.oidcIssuerUrl) reasons.push("manifest_oidc_issuer_not_trusted");
  if (manifest?.identityFederation?.expectedAudience !== authoritySnapshot?.oidcAudience) reasons.push("manifest_oidc_audience_not_trusted");
  const signatureProof = attestation?.institutionalSignature;
  if (authority && !reasons.includes("trusted_authority_roles_invalid")) {
    if (!authoritySnapshot.allowedRoles.includes(officerRole)) reasons.push("unauthorized_officer_role");
    if (!authoritySnapshot.allowedOfficerIds.includes(officerId)) reasons.push("unauthorized_institutional_officer");
    if ((authoritySnapshot.revokedOfficerIds ?? []).includes(officerId)) reasons.push("revoked_institutional_officer");
    if (!verifyProof(Object.fromEntries(Object.entries(attestation).filter(([key]) => key !== "institutionalSignature")), signatureProof, authority.publicKeyPem, authority.keyId)) reasons.push("invalid_institutional_signature");
  } else {
    reasons.push("missing_trusted_institutional_authority");
  }

  const receipts = attestation?.wave42VerificationReceipts;
  const expectedReceipts = [
    ["wave42_1_cleanConfigVerified", "42.1"],
    ["wave42_2_sqliteRehearsalVerified", "42.2"],
    ["wave42_3_realDeviceAttestationReceipt", "42.3"],
    ["wave42_4_externalOidcAndSisReceipt", "42.4"],
    ["wave42_5_restoreDrillReceipt", "42.5"],
  ];
  const receiptKey = authority?.receiptPublicKeyPem;
  const receiptKeyId = authority?.receiptKeyId ?? null;
  if (!receiptKey) reasons.push("trusted_receipt_signing_authority_missing");
  for (const [key, expectedWave] of expectedReceipts) {
    const receipt = receipts?.[key];
    if (!isPlainObject(receipt) || !isPlainObject(receipt.proof)) {
      reasons.push(`${key}_unsigned_or_missing`);
      continue;
    }
    if (receipt.wave !== expectedWave || receipt.tenantId !== manifestTenantId || receipt.institutionId !== manifestInstitutionId || receipt.institutionDomain !== manifestDomain) reasons.push(`${key}_identity_or_wave_mismatch`);
    if (!isPlainObject(receipt.claim)) reasons.push(`${key}_claim_invalid`);
    const claimValid = expectedWave === "42.1"
      ? receipt.claim?.cleanStaging === true && receipt.claim?.productionFailClosed === true
      : expectedWave === "42.2"
        ? receipt.claim?.sqliteMode === "0600" && receipt.claim?.dirMode === "0700" && receipt.claim?.restartVerified === true
        : expectedWave === "42.3"
          ? receipt.claim?.classification === "VERIFIED_REAL_DEVICE" && /^[a-f0-9]{64}$/.test(receipt.claim?.digest ?? "")
          : expectedWave === "42.4"
            ? receipt.claim?.oidcIssuer === authoritySnapshot?.oidcIssuerUrl && receipt.claim?.sisPseudonymousOnly === true
            : receipt.claim?.backupVerified === true && receipt.claim?.restoreVerified === true && receipt.claim?.rpoMet === true && receipt.claim?.rtoMet === true;
    if (!claimValid) reasons.push(`${key}_claim_requirements_unmet`);
    if (receipt.evidenceBundleDigest !== expectedDigest) reasons.push(`${key}_bundle_digest_mismatch`);
    if (receipt.challenge?.nonce !== challengeNonce || canonicalJson(receipt.challenge) !== canonicalJson(manifestChallenge)) reasons.push(`${key}_challenge_mismatch`);
    const receiptSignedAt = parseTimestamp(receipt.signedAt);
    const receiptExpiresAt = parseTimestamp(receipt.expiresAt);
    if (receiptSignedAt === null || receiptSignedAt > nowMs + 60_000 || (challengeIssuedAt !== null && receiptSignedAt < challengeIssuedAt) || (attestedAt !== null && receiptSignedAt > attestedAt) || receiptExpiresAt === null || receiptExpiresAt <= nowMs || (receiptSignedAt !== null && receiptExpiresAt <= receiptSignedAt)) reasons.push(`${key}_expired_or_invalid_time`);
    const { proof, ...unsignedReceipt } = receipt;
    if (!verifyProof(unsignedReceipt, proof, receiptKey, receiptKeyId)) reasons.push(`${key}_invalid_signature`);
  }

  if (typeof oidcVerifier !== "function") {
    reasons.push("live_oidc_verifier_required");
  } else {
    try {
      const oidcResult = await oidcVerifier({
        manifest,
        attestation,
        receipt: receipts?.wave42_4_externalOidcAndSisReceipt,
        expectedIssuer: authoritySnapshot?.oidcIssuerUrl,
        expectedAudience: authoritySnapshot?.oidcAudience,
        expectedNonce: challengeNonce,
        nowMs,
      });
      if (
        oidcResult?.verified !== true ||
        oidcResult.issuer !== authoritySnapshot?.oidcIssuerUrl ||
        oidcResult.audience !== authoritySnapshot?.oidcAudience ||
        oidcResult.nonce !== challengeNonce
      ) reasons.push("live_oidc_verification_not_confirmed");
    } catch {
      reasons.push("live_oidc_verification_failed");
    }
  }

  if (typeof consumeChallenge !== "function") {
    reasons.push("durable_challenge_replay_store_required");
  } else if (reasons.length === 0) {
    try {
      const consumed = await consumeChallenge({ tenantId: manifestTenantId, institutionId: manifestInstitutionId, nonce: challengeNonce, expiresAt: manifestChallenge.expiresAt });
      if (consumed !== true) reasons.push("challenge_replay_detected");
    } catch {
      reasons.push("challenge_replay_store_unavailable");
    }
  }

  const handoffVerified = reasons.length === 0 && bundleDigestValid;
  return Object.freeze({
    valid: handoffVerified,
    bundleDigestValid,
    handoffVerified,
    promoted: false,
    decision: handoffVerified ? "HANDOFF_VERIFIED_PENDING_PHASE42_ACCEPTANCE" : "HOLD_PENDING_EXTERNAL_EVIDENCE",
    evidenceBundleDigest: expectedDigest,
    reasons: Object.freeze(reasons),
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dirFlagIdx = process.argv.indexOf("--dir");
  const packetDir = dirFlagIdx !== -1 ? process.argv[dirFlagIdx + 1] : "artifacts/phase42-partner-handoff";
  const result = await verifyPhase42PartnerHandoffPacket(packetDir);
  console.log(JSON.stringify(result, null, 2));
  if (process.argv.includes("--require-verified") && result.valid !== true) process.exitCode = 1;
}
