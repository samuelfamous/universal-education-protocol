import fs from "node:fs";
import crypto from "node:crypto";
import { canonicalJson, sha256Hex, validateExternalHttpsUrl } from "./generate-phase42-partner-handoff.mjs";
import { verifyLiveOidcFederation } from "./verify-phase42-partner-handoff.mjs";
import { computeRetryBackoff } from "../src/offline/synchronization-conflict-assurance.mjs";

const SENSITIVE_KEY_PATTERN = /(secret|token|password|credential|authorization|private_?key|api_?key)/i;
const SENSITIVE_QUERY_PATTERN = /(secret|token|password|credential|api_?key|client_secret)/i;

function verifyInstitutionalAttestationSignature(attestation, nowMs) {
  if (!attestation || typeof attestation !== "object") {
    return { valid: false, reason: "institutional_attestation_missing" };
  }
  const {
    signature,
    signerPublicKeyPem,
    keyId,
    signedAt,
    expiresAt,
    tenantId,
    institutionId,
    canonicalRecordId,
    idempotencyKey,
    ...unsignedPayload
  } = attestation;
  if (typeof signature !== "string" || !signature.trim()) {
    return { valid: false, reason: "institutional_attestation_unsigned" };
  }
  if (typeof signerPublicKeyPem !== "string" || !signerPublicKeyPem.includes("BEGIN PUBLIC KEY")) {
    return { valid: false, reason: "institutional_attestation_missing_signer_key" };
  }
  const signedMs = typeof signedAt === "string" ? Date.parse(signedAt) : NaN;
  const expiresMs = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
  if (!Number.isFinite(signedMs) || signedMs > nowMs + 60_000) {
    return { valid: false, reason: "institutional_attestation_invalid_signed_at" };
  }
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return { valid: false, reason: "institutional_attestation_expired" };
  }
  const digest = sha256Hex(canonicalJson({
    keyId: keyId ?? null,
    signedAt,
    expiresAt,
    tenantId,
    institutionId,
    canonicalRecordId: canonicalRecordId ?? null,
    idempotencyKey: idempotencyKey ?? null,
    ...unsignedPayload,
  }));
  try {
    const ok = crypto.verify(
      null,
      Buffer.from(digest, "utf8"),
      signerPublicKeyPem,
      Buffer.from(signature, "base64")
    );
    return ok ? { valid: true } : { valid: false, reason: "institutional_attestation_signature_invalid" };
  } catch {
    return { valid: false, reason: "institutional_attestation_signature_malformed" };
  }
}

function hasVerifiedResilienceProof(entry) {
  if (!entry || typeof entry !== "object") return false;
  return (
    entry.verified === true &&
    typeof entry.method === "string" && entry.method.trim().length > 0 &&
    typeof entry.artifactRef === "string" && entry.artifactRef.trim().length > 0 &&
    typeof entry.evidenceDigest === "string" && /^[a-f0-9]{64}$/i.test(entry.evidenceDigest.trim()) &&
    typeof entry.verifiedAt === "string" && Number.isFinite(Date.parse(entry.verifiedAt))
  );
}

export const PHASE42_5_CONNECTION_MODES = Object.freeze({
  SIMULATED_HARNESS: "SIMULATED_HARNESS",
  CONFIGURED_PENDING_EXTERNAL_EVIDENCE: "CONFIGURED_PENDING_EXTERNAL_EVIDENCE",
  PENDING_LIVE_INSTITUTIONAL_ENDPOINT: "PENDING_LIVE_INSTITUTIONAL_ENDPOINT",
  VERIFIED_LIVE_CONNECTIVITY: "VERIFIED_LIVE_CONNECTIVITY",
  FAILED_CLOSED: "FAILED_CLOSED",
});

export function redactConnectionEvidence(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(redactConnectionEvidence);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SENSITIVE_KEY_PATTERN.test(k) ? "[REDACTED]" : redactConnectionEvidence(v);
  }
  return out;
}

export function assertCleanSecretFreeUrl(rawUrl, label) {
  const normalized = validateExternalHttpsUrl(rawUrl, label);
  const parsed = new URL(rawUrl);
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must not embed credentials in URL userinfo`);
  }
  for (const paramKey of parsed.searchParams.keys()) {
    if (SENSITIVE_QUERY_PATTERN.test(paramKey)) {
      throw new Error(`${label} must not pass secrets or tokens in query parameter: ${paramKey}`);
    }
  }
  return normalized;
}

export async function runPhase42LiveConnectivityCheck(input = {}) {
  const {
    tenantId,
    institutionId,
    institutionDomain,
    oidcIssuerUrl = process.env.UEP_LIVE_OIDC_ISSUER_URL,
    oidcAudience = process.env.UEP_LIVE_OIDC_AUDIENCE || "omnied-institutional-api",
    expectedNonce,
    expectedState,
    receivedState,
    idTokenJwt,
    jwksPayload,
    discoveryPayload,
    keyRotationEvidence = null,
    identityMapping = null,
    sisEndpointUrl = process.env.UEP_LIVE_SIS_ENDPOINT_URL,
    sisAuthToken,
    sisExchangePayload,
    idempotencyKey,
    institutionalAttestation = null,
    seenIdempotencyKeys = new Set(),
    seenNonces = new Set(),
    resilienceChecks = {},
    simulatedHarness = false,
    fetchImpl = fetch,
    nowMs = Date.now(),
  } = input;

  if (!tenantId || !institutionId || !institutionDomain) {
    throw new Error("tenantId, institutionId, and institutionDomain are required");
  }

  const hasConfiguredEndpoints = Boolean(oidcIssuerUrl && sisEndpointUrl);
  const isLocalOrInjectedHarness = Boolean(
    simulatedHarness ||
    fetchImpl !== globalThis.fetch ||
    Boolean(discoveryPayload) ||
    Boolean(jwksPayload)
  );
  let configuredIssuerClean = null;
  let configuredSisClean = null;
  const configReasons = [];

  if (oidcIssuerUrl) {
    try {
      configuredIssuerClean = assertCleanSecretFreeUrl(oidcIssuerUrl, "oidcIssuerUrl");
    } catch (err) {
      configReasons.push(`invalid_oidc_issuer_url:${err.message}`);
    }
  }
  if (sisEndpointUrl) {
    try {
      configuredSisClean = assertCleanSecretFreeUrl(sisEndpointUrl, "sisEndpointUrl");
    } catch (err) {
      configReasons.push(`invalid_sis_endpoint_url:${err.message}`);
    }
  }

  const missingLiveInputs = [];
  if (!oidcIssuerUrl) missingLiveInputs.push("oidcIssuerUrl");
  if (!idTokenJwt) missingLiveInputs.push("idTokenJwt");
  if (!sisEndpointUrl) missingLiveInputs.push("sisEndpointUrl");
  if (!sisExchangePayload) missingLiveInputs.push("sisExchangePayload");

  if (missingLiveInputs.length > 0) {
    const isConfiguredOnly = hasConfiguredEndpoints && configReasons.length === 0;
    const status = simulatedHarness
      ? PHASE42_5_CONNECTION_MODES.SIMULATED_HARNESS
      : isConfiguredOnly
        ? PHASE42_5_CONNECTION_MODES.CONFIGURED_PENDING_EXTERNAL_EVIDENCE
        : PHASE42_5_CONNECTION_MODES.PENDING_LIVE_INSTITUTIONAL_ENDPOINT;
    const pendingRecord = redactConnectionEvidence({
      schemaVersion: "omnied.phase42-5-live-connectivity.v2",
      stage: "42.5",
      evaluatedAt: new Date(nowMs).toISOString(),
      tenantId,
      institutionId,
      institutionDomain,
      connectionClassification: status,
      evidenceLevel: isConfiguredOnly ? "CONFIGURED_PENDING_EXTERNAL_EVIDENCE" : "EXTERNAL_CONNECTIVITY_PENDING",
      engineeringFoundationStatus: "ENGINEERING_FOUNDATION_VERIFIED",
      independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
      liveConnectivityStatus: status,
      verified: false,
      configuredEndpoints: {
        oidcIssuerUrl: configuredIssuerClean,
        sisEndpointUrl: configuredSisClean,
      },
      missingLiveInputs,
      reasons: configReasons,
      sections: {
        oidcProviderIntegration_42_5_1: isConfiguredOnly ? "CONFIGURED" : "PENDING",
        institutionalIdentityFederation_42_5_2: "PENDING",
        liveSisIntegration_42_5_3: isConfiguredOnly ? "CONFIGURED" : "PENDING",
        integrationSecurity_42_5_4: configReasons.length === 0 ? "CONFIGURED" : "FAILED",
        integrationResilience_42_5_5: "PENDING",
        independentConnectivityEvidence_42_5_6: "PENDING",
      },
    });
    pendingRecord.evidenceDigest = sha256Hex(canonicalJson(pendingRecord));
    return Object.freeze(pendingRecord);
  }

  const reasons = [...configReasons];

  if (simulatedHarness) {
    reasons.push("simulated_harness_cannot_claim_live_connectivity");
  }

  // 42.5.1 OIDC Provider Integration (discovery, HTTPS, JWKS, signature, audience, expiry, nonce, state, rotation)
  if (expectedState && receivedState !== expectedState) {
    reasons.push("oidc_state_mismatch");
  }
  if (expectedNonce && seenNonces.has(expectedNonce)) {
    reasons.push("oidc_nonce_replay_detected");
  }

  let oidcResult = { verified: false, subject: null, issuer: null };
  if (configuredIssuerClean) {
    try {
      oidcResult = await verifyLiveOidcFederation({
        issuerUrl: configuredIssuerClean,
        expectedAudience: oidcAudience,
        expectedNonce,
        idTokenJwt,
        jwksPayload,
        discoveryPayload,
        fetchImpl,
        nowMs,
      });
    } catch (err) {
      reasons.push(`oidc_verification_failed:${err.message}`);
    }
  }

  if (keyRotationEvidence) {
    const { activeKeyId, retiredKeyId, retiredKeyRejected } = keyRotationEvidence;
    if (!activeKeyId || !retiredKeyId || activeKeyId === retiredKeyId || retiredKeyRejected !== true) {
      reasons.push("oidc_key_rotation_verification_failed");
    }
  }

  // 42.5.2 Institutional Identity Federation (mapping, scope boundaries, suspension/revocation)
  if (!identityMapping || typeof identityMapping !== "object") {
    reasons.push("identity_mapping_missing");
  } else {
    if (!identityMapping.canonicalActorId || !identityMapping.externalSub) {
      reasons.push("identity_mapping_incomplete");
    }
    if (oidcResult.subject && identityMapping.externalSub !== oidcResult.subject) {
      reasons.push("identity_mapping_subject_mismatch");
    }
    if (identityMapping.tenantId !== tenantId || identityMapping.institutionId !== institutionId) {
      reasons.push("identity_mapping_scope_mismatch");
    }
    if (identityMapping.ambiguousMatch === true) {
      reasons.push("identity_mapping_ambiguous");
    }
    if (identityMapping.status !== "ACTIVE") {
      reasons.push(`identity_mapping_inactive:${identityMapping.status ?? "UNKNOWN"}`);
    }
    if (identityMapping.platformSystemAuthority === true) {
      reasons.push("identity_mapping_least_privilege_violated");
    }
  }

  // 42.5.3 Live SIS Integration (authenticated exchange, provenance, idempotency, conflict handling)
  if (idempotencyKey && seenIdempotencyKeys.has(idempotencyKey)) {
    reasons.push("sis_idempotency_key_replay");
  }
  if (
    sisExchangePayload.tenantId !== tenantId ||
    sisExchangePayload.issuerInstitutionId !== institutionId
  ) {
    reasons.push("sis_tenant_or_institution_mismatch");
  }
  if (
    !sisExchangePayload.recipientInstitutionId ||
    !sisExchangePayload.pseudonymousLearnerRef ||
    !sisExchangePayload.canonicalRecordId
  ) {
    reasons.push("sis_payload_schema_nonconformant");
  }
  if (!sisAuthToken || typeof sisAuthToken !== "string" || !sisAuthToken.trim()) {
    reasons.push("sis_authentication_missing");
  }
  if (sisExchangePayload.hasUnresolvedConflict === true) {
    reasons.push("sis_record_conflict_requires_human_review");
  }

  let sisResult = { status: "FAILED", httpStatus: null, responseDigest: null };
  const hasTrimmedSisToken = typeof sisAuthToken === "string" && sisAuthToken.trim().length > 0;
    if (configuredSisClean && hasTrimmedSisToken) {
    try {
      const headers = {
        "content-type": "application/json",
        "x-omnied-tenant-id": tenantId,
        "x-omnied-institution-id": institutionId,
      };
      if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
      if (sisAuthToken) headers["authorization"] = `Bearer ${sisAuthToken}`;

      const res = await fetchImpl(configuredSisClean, {
        method: "POST",
        headers,
        body: JSON.stringify(redactConnectionEvidence(sisExchangePayload)),
      });
      const bodyText = typeof res.text === "function" ? await res.text() : JSON.stringify(await res.json());
      if (!res.ok) {
        reasons.push(`sis_exchange_http_${res.status}`);
      } else {
        sisResult = {
          status: "VERIFIED",
          httpStatus: res.status,
          responseDigest: sha256Hex(bodyText),
        };
      }
    } catch (err) {
      reasons.push(`sis_exchange_error:${err.message}`);
    }
  }

  // 42.5.4 & 42.5.5 Integration Security & Bounded Retry / Quarantine Resilience
  const retrySample = computeRetryBackoff({
    attemptCount: 2,
    idempotencyKey: idempotencyKey || "phase42-5-retry-probe",
    nowIso: new Date(nowMs).toISOString(),
  });
  const boundedRetryVerified = Number.isFinite(retrySample.backoff_ms) && retrySample.backoff_ms > 0 && retrySample.backoff_ms <= 300_000 && Date.parse(retrySample.next_retry_at) > nowMs;
  if (!boundedRetryVerified) {
    reasons.push("bounded_retry_backoff_invalid");
  }

  const requiredResilience = [
    "providerOutageHandled",
    "keyRotationVerified",
    "expiredCredentialRejected",
    "interruptedTransferRecovered",
    "credentialIsolationVerified",
  ];
  for (const key of requiredResilience) {
    if (!hasVerifiedResilienceProof(resilienceChecks[key])) {
      reasons.push(`resilience_or_security_evidence_unverified:${key}`);
    }
  }

  const attestationCheck = verifyInstitutionalAttestationSignature(institutionalAttestation, nowMs);
  if (!attestationCheck.valid) {
    reasons.push(attestationCheck.reason);
  } else {
    if (institutionalAttestation.tenantId !== tenantId || institutionalAttestation.institutionId !== institutionId) {
      reasons.push("institutional_attestation_scope_mismatch");
    }
    if (
      sisExchangePayload?.canonicalRecordId &&
      institutionalAttestation.canonicalRecordId !== sisExchangePayload.canonicalRecordId
    ) {
      reasons.push("institutional_attestation_record_mismatch");
    }
    if (idempotencyKey && institutionalAttestation.idempotencyKey !== idempotencyKey) {
      reasons.push("institutional_attestation_idempotency_mismatch");
    }
  }

  const verified = reasons.length === 0 && !isLocalOrInjectedHarness;
  if (reasons.length === 0) {
    if (expectedNonce) seenNonces.add(expectedNonce);
    if (idempotencyKey) seenIdempotencyKeys.add(idempotencyKey);
  }

  const classification = isLocalOrInjectedHarness
    ? PHASE42_5_CONNECTION_MODES.SIMULATED_HARNESS
    : verified
      ? PHASE42_5_CONNECTION_MODES.VERIFIED_LIVE_CONNECTIVITY
      : PHASE42_5_CONNECTION_MODES.FAILED_CLOSED;

  // 42.5.6 Independent Connectivity Evidence (credential-free)
  const record = redactConnectionEvidence({
    schemaVersion: "omnied.phase42-5-live-connectivity.v2",
    stage: "42.5",
    evaluatedAt: new Date(nowMs).toISOString(),
    tenantId,
    institutionId,
    institutionDomain,
    connectionClassification: classification,
    evidenceLevel: isLocalOrInjectedHarness
      ? "SIMULATED_HARNESS_EVIDENCE"
      : verified
        ? "EXTERNAL_CONNECTIVITY_VERIFIED"
        : "EXTERNAL_CONNECTIVITY_FAILED",
    engineeringFoundationStatus: "ENGINEERING_FOUNDATION_VERIFIED",
    independentAcceptanceStatus: verified ? "LIVE_CONNECTIVITY_EVIDENCE_RECORDED" : "PENDING_INDEPENDENT_EVIDENCE",
    liveConnectivityStatus: classification,
    verified,
    oidc: {
      verified: Boolean(oidcResult.verified),
      issuer: oidcResult.issuer ?? configuredIssuerClean,
      audience: oidcAudience,
      mappedActorId: identityMapping?.canonicalActorId ?? null,
      nonceDigest: expectedNonce ? sha256Hex(expectedNonce) : null,
      keyRotationVerified: Boolean(keyRotationEvidence?.retiredKeyRejected ?? resilienceChecks.keyRotationVerified),
    },
    sis: {
      endpoint: configuredSisClean,
      ...sisResult,
      authenticatedTransport: Boolean(typeof sisAuthToken === "string" && sisAuthToken.trim()),
      payloadDigest: sha256Hex(canonicalJson(sisExchangePayload)),
    },
    resilience: {
      boundedRetryBackoffVerified: boundedRetryVerified,
      sampleBackoffMs: retrySample.backoff_ms,
      providerOutageHandled: resilienceChecks.providerOutageHandled === true,
      keyRotationVerified: resilienceChecks.keyRotationVerified === true,
      expiredCredentialRejected: resilienceChecks.expiredCredentialRejected === true,
      interruptedTransferRecovered: resilienceChecks.interruptedTransferRecovered === true,
      credentialIsolationVerified: resilienceChecks.credentialIsolationVerified === true,
    },
    reasons,
  });

  record.evidenceDigest = sha256Hex(canonicalJson(record));
  return Object.freeze(record);
}

export function createTestKeyPairAndJwt({ issuerUrl, audience, nonce, sub, nowMs, expiresInSec = 300, kid = "phase42-5-key-1" }) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  jwk.kid = kid;
  jwk.alg = "RS256";
  jwk.use = "sig";

  const headerB64 = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: jwk.kid })).toString("base64url");
  const payloadB64 = Buffer.from(
    JSON.stringify({
      iss: issuerUrl,
      aud: audience,
      sub,
      nonce,
      exp: Math.floor((nowMs + expiresInSec * 1000) / 1000),
    })
  ).toString("base64url");
  const sigB64 = crypto
    .sign("RSA-SHA256", Buffer.from(`${headerB64}.${payloadB64}`), privateKey)
    .toString("base64url");

  return {
    jwt: `${headerB64}.${payloadB64}.${sigB64}`,
    jwksPayload: { keys: [jwk] },
    jwk,
  };
}
import { fileURLToPath as __fileURLToPath } from "node:url";
if (process.argv[1] === __fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf("--input");
  const payload = inputIdx !== -1 && args[inputIdx + 1]
    ? JSON.parse(fs.readFileSync(args[inputIdx + 1], "utf8"))
    : { tenantId: "pending-tenant", institutionId: "pending-institution", institutionDomain: "pending.example.edu" };
  const result = await runPhase42LiveConnectivityCheck(payload);
  console.log(JSON.stringify(result, null, 2));
  if (result?.status === "FAIL" || result?.overallStatus === "NO_GO") process.exit(1);
}
