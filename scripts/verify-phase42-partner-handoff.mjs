import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { canonicalJson, sha256Hex, validateExternalHttpsUrl } from "./generate-phase42-partner-handoff.mjs";

function verifyProof(payload, proof, publicKeyPem) {
  if (!proof || typeof proof !== "object") return false;
  if (typeof proof.signature !== "string" || !proof.signature.trim()) return false;
  if (!publicKeyPem) return false;

  const expectedDigest = sha256Hex(canonicalJson(payload));
  if (proof.payloadDigest && proof.payloadDigest !== expectedDigest) {
    return false;
  }

  try {
    return crypto.verify(
      null,
      Buffer.from(expectedDigest, "utf8"),
      publicKeyPem,
      Buffer.from(proof.signature, "base64")
    );
  } catch {
    return false;
  }
}

function isTimestampExpired(isoString, nowMs) {
  if (!isoString || typeof isoString !== "string") return true;
  const parsed = Date.parse(isoString);
  if (Number.isNaN(parsed)) return true;
  return parsed <= nowMs;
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
  const normalizedIssuer = validateExternalHttpsUrl(issuerUrl, "oidcIssuerUrl");

  let discovery = discoveryPayload;
  if (!discovery) {
    const res = await fetchImpl(`${normalizedIssuer}/.well-known/openid-configuration`);
    if (!res.ok) {
      throw new Error(`OIDC discovery failed with status ${res.status}`);
    }
    discovery = await res.json();
  }

  if (discovery?.issuer !== normalizedIssuer) {
    throw new Error(`OIDC discovery issuer mismatch: expected ${normalizedIssuer}, got ${discovery?.issuer}`);
  }
  if (!discovery?.jwks_uri) {
    throw new Error("OIDC discovery missing jwks_uri");
  }
  validateExternalHttpsUrl(discovery.jwks_uri, "jwks_uri");

  let jwks = jwksPayload;
  if (!jwks) {
    const jwksRes = await fetchImpl(discovery.jwks_uri);
    if (!jwksRes.ok) {
      throw new Error(`OIDC JWKS fetch failed with status ${jwksRes.status}`);
    }
    jwks = await jwksRes.json();
  }

  if (!Array.isArray(jwks?.keys) || jwks.keys.length === 0) {
    throw new Error("OIDC JWKS contains no keys");
  }

  if (typeof idTokenJwt !== "string" || idTokenJwt.split(".").length !== 3) {
    throw new Error("OIDC verification requires a compact JWT id_token");
  }

  const [headerB64, payloadB64, sigB64] = idTokenJwt.split(".");
  const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
  const claims = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));

  const allowedAlgs = ["RS256", "ES256", "EdDSA"];
  if (!allowedAlgs.includes(header?.alg)) {
    throw new Error(`Unsupported or prohibited JWT algorithm: ${header?.alg}`);
  }

  const jwk = jwks.keys.find((k) => (!header.kid || k.kid === header.kid) && k.kty !== "oct");
  if (!jwk) {
    throw new Error("Matching asymmetric JWK not found in JWKS");
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
  const signature = Buffer.from(sigB64, "base64url");

  let sigValid = false;
  if (header.alg === "EdDSA") {
    sigValid = crypto.verify(null, signingInput, publicKey, signature);
  } else if (header.alg === "RS256") {
    sigValid = crypto.verify("RSA-SHA256", signingInput, publicKey, signature);
  } else if (header.alg === "ES256") {
    sigValid = crypto.verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, signingInput, crypto.createHash("sha256").digest(), signature) ||
      crypto.verify("SHA256", signingInput, { key: publicKey, dsaEncoding: "ieee-p1363" }, signature);
  }

  if (!sigValid) {
    throw new Error("OIDC JWT signature verification failed");
  }

  if (claims?.iss !== normalizedIssuer) {
    throw new Error(`JWT iss mismatch: expected ${normalizedIssuer}`);
  }
  const audMatches = Array.isArray(claims?.aud)
    ? claims.aud.includes(expectedAudience)
    : claims?.aud === expectedAudience;
  if (!audMatches) {
    throw new Error(`JWT aud mismatch: expected ${expectedAudience}`);
  }
  if (typeof claims?.exp !== "number" || claims.exp * 1000 <= nowMs) {
    throw new Error("OIDC JWT is expired or missing exp");
  }
  if (expectedNonce && claims?.nonce !== expectedNonce) {
    throw new Error("OIDC JWT nonce does not match active challenge");
  }

  return Object.freeze({
    verified: true,
    issuer: normalizedIssuer,
    audience: expectedAudience,
    subject: claims.sub ?? null,
    nonce: claims.nonce ?? null,
  });
}

export async function verifyPhase42PartnerHandoffPacket(packetDir, options = {}) {
  const {
    trustedAuthority = null,
    receiptVerifierPublicKeyPem = null,
    usedChallenges = null,
    oidcVerifier = null,
    nowMs = Date.now(),
  } = options;

  const file01 = path.join(packetDir, "01-institutional-onboarding-manifest.json");
  const file02 = path.join(packetDir, "02-canonical-sis-sample-payload.json");
  const file03 = path.join(packetDir, "03-phase42-pilot-deployment-checklist.md");
  const file04 = path.join(packetDir, "04-external-institutional-signoff-attestation.json");

  for (const f of [file01, file02, file03, file04]) {
    if (!fs.existsSync(f)) {
      return Object.freeze({
        valid: false,
        promoted: false,
        decision: "HOLD_MISSING_ARTIFACT",
        reasons: Object.freeze([`missing_file:${path.basename(f)}`]),
      });
    }
  }

  const raw01 = fs.readFileSync(file01, "utf8");
  const raw02 = fs.readFileSync(file02, "utf8");
  const raw03 = fs.readFileSync(file03, "utf8");
  const raw04 = fs.readFileSync(file04, "utf8");

  const manifest = JSON.parse(raw01);
  const attestation = JSON.parse(raw04);
  const expectedDigest = sha256Hex(raw01 + raw02 + raw03);
  const bundleDigestValid = attestation.evidenceBundleDigest === expectedDigest;
  const reasons = [];

  if (!bundleDigestValid) {
    reasons.push("evidence_bundle_digest_mismatch");
  }

  const manifestTenantId = manifest.institution?.tenantId;
  const manifestInstitutionId = manifest.institution?.institutionId;
  const manifestInstitutionDomain = manifest.institution?.institutionDomain;
  const manifestNonce = manifest.challenge?.nonce;

  if (
    attestation.tenantId !== manifestTenantId ||
    attestation.institutionId !== manifestInstitutionId ||
    attestation.institutionDomain !== manifestInstitutionDomain
  ) {
    reasons.push("manifest_and_attestation_identity_mismatch");
  }

  if (attestation.selfApproved === true || attestation.internalAuthorSignoff === true) {
    reasons.push("internal_self_approval_prohibited");
  }

  if (attestation.status !== "ATTESTED_EXTERNAL_INSTITUTION") {
    reasons.push("pending_external_institutional_attestation");
  }

  const officerId = typeof attestation.authorizedOfficerId === "string" ? attestation.authorizedOfficerId.trim() : "";
  const officerRole = typeof attestation.authorizedOfficerRole === "string" ? attestation.authorizedOfficerRole.trim() : "";

  if (!officerId) {
    reasons.push("missing_authorized_officer_id");
  }
  if (!officerRole) {
    reasons.push("missing_authorized_officer_role");
  }
  if (!attestation.attestedAt || Number.isNaN(Date.parse(attestation.attestedAt))) {
    reasons.push("missing_or_invalid_attested_timestamp");
  }
  if (!attestation.expiresAt || isTimestampExpired(attestation.expiresAt, nowMs)) {
    reasons.push("attestation_expired_or_missing_expiry");
  }

  const challengeNonce = attestation.challenge?.nonce;
  if (!challengeNonce || challengeNonce !== manifestNonce) {
    reasons.push("challenge_nonce_mismatch");
  }
  if (!attestation.challenge?.expiresAt || isTimestampExpired(attestation.challenge?.expiresAt, nowMs)) {
    reasons.push("challenge_expired");
  }
  if (usedChallenges && challengeNonce) {
    if (usedChallenges.has(challengeNonce)) {
      reasons.push("challenge_replay_detected");
    }
  }

  // Independent institutional trust anchor verification
  const revokedKeys = new Set(trustedAuthority?.revokedKeyIds ?? []);
  const revokedOfficers = new Set(trustedAuthority?.revokedOfficerIds ?? []);
  const allowedRoles = Array.isArray(trustedAuthority?.allowedRoles) ? trustedAuthority.allowedRoles : [];

  if (!trustedAuthority || !trustedAuthority.publicKeyPem) {
    reasons.push("missing_trusted_institutional_authority");
  } else {
    if (trustedAuthority.institutionId && trustedAuthority.institutionId !== manifestInstitutionId) {
      reasons.push("cross_institution_authority_mismatch");
    }
    if (trustedAuthority.tenantId && trustedAuthority.tenantId !== manifestTenantId) {
      reasons.push("cross_tenant_authority_mismatch");
    }
    if (revokedOfficers.has(officerId)) {
      reasons.push("revoked_institutional_officer");
    }
    if (allowedRoles.length > 0 && !allowedRoles.includes(officerRole)) {
      reasons.push("unauthorized_officer_role");
    }

    const sigProof = attestation.institutionalSignature;
    const keyId = sigProof?.keyId ?? "";
    if (revokedKeys.has(keyId)) {
      reasons.push("revoked_institutional_signing_key");
    }

    const { institutionalSignature: _ignoredSig, ...unsignedAttestation } = attestation;
    if (!verifyProof(unsignedAttestation, sigProof, trustedAuthority.publicKeyPem)) {
      reasons.push("invalid_institutional_signature");
    }
  }

  // Cryptographically authenticated Wave 42 receipts (no raw string URLs or booleans accepted)
  const receipts = attestation.wave42VerificationReceipts ?? {};
  const receiptKeys = [
    "wave42_1_cleanConfigVerified",
    "wave42_2_sqliteRehearsalVerified",
    "wave42_3_realDeviceAttestationReceipt",
    "wave42_4_externalOidcAndSisReceipt",
    "wave42_5_restoreDrillReceipt",
  ];

  const receiptSignerKey = receiptVerifierPublicKeyPem ?? trustedAuthority?.receiptPublicKeyPem ?? trustedAuthority?.publicKeyPem;

  for (const key of receiptKeys) {
    const receipt = receipts[key];
    if (!receipt || typeof receipt !== "object" || !receipt.proof) {
      reasons.push(`${key}_unsigned_or_missing`);
      continue;
    }
    if (receipt.tenantId !== manifestTenantId || receipt.institutionId !== manifestInstitutionId) {
      reasons.push(`${key}_identity_mismatch`);
      continue;
    }
    if (receipt.evidenceBundleDigest !== expectedDigest) {
      reasons.push(`${key}_bundle_digest_mismatch`);
      continue;
    }
    if (receipt.challenge?.nonce !== challengeNonce) {
      reasons.push(`${key}_challenge_mismatch`);
      continue;
    }
    if (isTimestampExpired(receipt.expiresAt, nowMs)) {
      reasons.push(`${key}_expired`);
      continue;
    }
    const { proof, ...unsignedReceipt } = receipt;
    if (!verifyProof(unsignedReceipt, proof, receiptSignerKey)) {
      reasons.push(`${key}_invalid_signature`);
    }
  }

  if (typeof oidcVerifier === "function") {
    try {
      await oidcVerifier({
        manifest,
        attestation,
        receipt: receipts.wave42_4_externalOidcAndSisReceipt,
        nowMs,
      });
    } catch {
      reasons.push("live_oidc_verification_failed");
    }
  }

  const promoted = reasons.length === 0;
  if (promoted && usedChallenges && challengeNonce) {
    usedChallenges.add(challengeNonce);
  }

  return Object.freeze({
    valid: bundleDigestValid,
    promoted,
    decision: promoted ? "GO_INDEPENDENT_PILOT" : "HOLD_PENDING_EXTERNAL_EVIDENCE",
    evidenceBundleDigest: expectedDigest,
    reasons: Object.freeze(reasons),
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dirFlagIdx = process.argv.indexOf("--dir");
  const packetDir = dirFlagIdx !== -1 ? process.argv[dirFlagIdx + 1] : "artifacts/phase42-partner-handoff";
  const result = await verifyPhase42PartnerHandoffPacket(packetDir);
  console.log(JSON.stringify(result, null, 2));
  if (!result.promoted && process.argv.includes("--require-promoted")) {
    process.exit(1);
  }
}