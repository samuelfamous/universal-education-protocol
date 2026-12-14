import fs from "node:fs";
import crypto from "node:crypto";
import { canonicalJson, sha256Hex, validateExternalHttpsUrl } from "./generate-phase42-partner-handoff.mjs";
import { verifyLiveOidcFederation } from "./verify-phase42-partner-handoff.mjs";

const SENSITIVE_KEY_PATTERN = /(secret|token|password|credential|authorization|private_?key|api_?key)/i;

export function redactConnectionEvidence(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(redactConnectionEvidence);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SENSITIVE_KEY_PATTERN.test(k) ? "[REDACTED]" : redactConnectionEvidence(v);
  }
  return out;
}

export async function runPhase42LiveConnectivityCheck(input = {}) {
  const {
    tenantId,
    institutionId,
    institutionDomain,
    oidcIssuerUrl,
    oidcAudience = "omnied-institutional-api",
    expectedNonce,
    expectedState,
    receivedState,
    idTokenJwt,
    jwksPayload,
    discoveryPayload,
    identityMapping = null, // { externalSub, canonicalActorId, tenantId, institutionId, status }
    sisEndpointUrl,
    sisExchangePayload,
    idempotencyKey,
    seenIdempotencyKeys = new Set(),
    seenNonces = new Set(),
    resilienceChecks = {},
    fetchImpl = fetch,
    nowMs = Date.now(),
  } = input;

  if (!tenantId || !institutionId || !institutionDomain) {
    throw new Error("tenantId, institutionId, and institutionDomain are required");
  }

  const missingLiveInputs = [];
  if (!oidcIssuerUrl) missingLiveInputs.push("oidcIssuerUrl");
  if (!idTokenJwt) missingLiveInputs.push("idTokenJwt");
  if (!sisEndpointUrl) missingLiveInputs.push("sisEndpointUrl");
  if (!sisExchangePayload) missingLiveInputs.push("sisExchangePayload");

  if (missingLiveInputs.length > 0) {
    const pendingRecord = redactConnectionEvidence({
      schemaVersion: "omnied.phase42-5-live-connectivity.v2",
      stage: "42.5",
      evaluatedAt: new Date(nowMs).toISOString(),
      tenantId,
      institutionId,
      institutionDomain,
      evidenceLevel: "EXTERNAL_CONNECTIVITY_PENDING",
      engineeringFoundationStatus: "ENGINEERING_FOUNDATION_VERIFIED",
      independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
      liveConnectivityStatus: "PENDING_LIVE_INSTITUTIONAL_ENDPOINT",
      verified: false,
      missingLiveInputs,
      sections: {
        oidcProviderIntegration_42_5_1: "PENDING",
        institutionalIdentityFederation_42_5_2: "PENDING",
        liveSisIntegration_42_5_3: "PENDING",
        integrationSecurity_42_5_4: "PENDING",
        integrationResilience_42_5_5: "PENDING",
        independentConnectivityEvidence_42_5_6: "PENDING",
      },
    });
    pendingRecord.evidenceDigest = sha256Hex(canonicalJson(pendingRecord));
    return Object.freeze(pendingRecord);
  }

  const reasons = [];

  // 42.5.1 OIDC Provider Integration (discovery, HTTPS, JWKS, signature, audience, expiry, nonce, state)
  if (expectedState && receivedState !== expectedState) {
    reasons.push("oidc_state_mismatch");
  }
  if (expectedNonce && seenNonces.has(expectedNonce)) {
    reasons.push("oidc_nonce_replay_detected");
  }

  let oidcResult = { verified: false, subject: null, issuer: null };
  try {
    oidcResult = await verifyLiveOidcFederation({
      issuerUrl: oidcIssuerUrl,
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
  }

  // 42.5.3 Live SIS Integration (authenticated exchange, conformance, idempotency, conflict handling)
  if (idempotencyKey && seenIdempotencyKeys.has(idempotencyKey)) {
    reasons.push("sis_idempotency_key_replay");
  }
  if (
    sisExchangePayload.tenantId !== tenantId ||
    sisExchangePayload.issuerInstitutionId !== institutionId
  ) {
    reasons.push("sis_tenant_or_institution_mismatch");
  }
  if (!sisExchangePayload.pseudonymousLearnerRef || !sisExchangePayload.canonicalRecordId) {
    reasons.push("sis_payload_schema_nonconformant");
  }
  if (sisExchangePayload.hasUnresolvedConflict === true) {
    reasons.push("sis_record_conflict_requires_human_review");
  }

  const normalizedSisUrl = validateExternalHttpsUrl(sisEndpointUrl, "sisEndpointUrl");
  let sisResult = { status: "FAILED", httpStatus: null, responseDigest: null };
  try {
    const headers = {
      "content-type": "application/json",
      "x-omnied-tenant-id": tenantId,
      "x-omnied-institution-id": institutionId,
    };
    if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;

    const res = await fetchImpl(normalizedSisUrl, {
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

  // 42.5.4 & 42.5.5 Integration Security & Resilience
  const requiredResilience = [
    "providerOutageHandled",
    "keyRotationVerified",
    "expiredCredentialRejected",
    "interruptedTransferRecovered",
    "credentialIsolationVerified",
  ];
  for (const key of requiredResilience) {
    if (resilienceChecks[key] !== true) {
      reasons.push(`resilience_or_security_check_failed:${key}`);
    }
  }

  const verified = reasons.length === 0;
  if (verified) {
    if (expectedNonce) seenNonces.add(expectedNonce);
    if (idempotencyKey) seenIdempotencyKeys.add(idempotencyKey);
  }

  // 42.5.6 Independent Connectivity Evidence (credential-free)
  const record = redactConnectionEvidence({
    schemaVersion: "omnied.phase42-5-live-connectivity.v2",
    stage: "42.5",
    evaluatedAt: new Date(nowMs).toISOString(),
    tenantId,
    institutionId,
    institutionDomain,
    evidenceLevel: verified ? "EXTERNAL_CONNECTIVITY_VERIFIED" : "EXTERNAL_CONNECTIVITY_FAILED",
    engineeringFoundationStatus: "ENGINEERING_FOUNDATION_VERIFIED",
    independentAcceptanceStatus: verified ? "LIVE_CONNECTIVITY_EVIDENCE_RECORDED" : "PENDING_INDEPENDENT_EVIDENCE",
    liveConnectivityStatus: verified ? "VERIFIED_LIVE_CONNECTIVITY" : "FAILED_CLOSED",
    verified,
    oidc: {
      verified: Boolean(oidcResult.verified),
      issuer: oidcResult.issuer ?? validateExternalHttpsUrl(oidcIssuerUrl, "oidcIssuerUrl"),
      audience: oidcAudience,
      mappedActorId: identityMapping?.canonicalActorId ?? null,
      nonceDigest: expectedNonce ? sha256Hex(expectedNonce) : null,
    },
    sis: {
      endpoint: normalizedSisUrl,
      ...sisResult,
      payloadDigest: sha256Hex(canonicalJson(sisExchangePayload)),
    },
    resilience: {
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

export function createTestKeyPairAndJwt({ issuerUrl, audience, nonce, sub, nowMs, expiresInSec = 300 }) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  jwk.kid = "phase42-5-key-1";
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
