import test from "node:test";
import assert from "node:assert/strict";
import {
  createTestKeyPairAndJwt,
  redactConnectionEvidence,
  runPhase42LiveConnectivityCheck,
} from "../../scripts/verify-phase42-live-connectivity.mjs";

test("Phase 42.5 keeps unconfigured live endpoints explicitly PENDING and verifies authenticated OIDC + SIS flows", async () => {
  const nowMs = Date.parse("2026-12-14T03:00:00.000Z");

  const pendingResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-univ-01",
    institutionId: "inst-univ-01",
    institutionDomain: "partner-state.edu",
    nowMs,
  });

  assert.equal(pendingResult.verified, false);
  assert.equal(pendingResult.liveConnectivityStatus, "PENDING_LIVE_INSTITUTIONAL_ENDPOINT");
  assert.equal(pendingResult.engineeringFoundationStatus, "ENGINEERING_FOUNDATION_VERIFIED");
  assert.equal(pendingResult.independentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");

  const issuerUrl = "https://sso.partner-state.edu";
  const audience = "omnied-institutional-api";
  const nonce = "nonce-live-check-001";
  const { jwt, jwksPayload } = createTestKeyPairAndJwt({
    issuerUrl,
    audience,
    nonce,
    sub: "registrar-connector-01",
    nowMs,
  });

  const seenNonces = new Set();
  const seenIdempotencyKeys = new Set();

  const okResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-univ-01",
    institutionId: "inst-univ-01",
    institutionDomain: "partner-state.edu",
    oidcIssuerUrl: issuerUrl,
    oidcAudience: audience,
    expectedNonce: nonce,
    idTokenJwt: jwt,
    discoveryPayload: {
      issuer: issuerUrl,
      jwks_uri: `${issuerUrl}/jwks.json`,
    },
    jwksPayload,
    identityMapping: { externalSub: "registrar-connector-01", canonicalActorId: "actor-registrar-01", tenantId: "tenant-univ-01", institutionId: "inst-univ-01", status: "ACTIVE" },
    sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
    sisExchangePayload: {
      tenantId: "tenant-univ-01",
      issuerInstitutionId: "inst-univ-01",
      pseudonymousLearnerRef: "lrn-anon-001",
      canonicalRecordId: "rec-2026-001",
    },
    idempotencyKey: "idem-req-001",
    seenNonces,
    seenIdempotencyKeys,
    resilienceChecks: {
      providerOutageHandled: true,
      keyRotationVerified: true,
      expiredCredentialRejected: true,
      interruptedTransferRecovered: true,
      credentialIsolationVerified: true,
    },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ accepted: true, status: "PENDING" }),
    }),
    nowMs,
  });

  assert.equal(okResult.verified, true);
  assert.equal(okResult.liveConnectivityStatus, "VERIFIED_LIVE_CONNECTIVITY");
  assert.equal(typeof okResult.evidenceDigest, "string");

  // Replaying nonce or idempotency key fails closed
  const replayResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-univ-01",
    institutionId: "inst-univ-01",
    institutionDomain: "partner-state.edu",
    oidcIssuerUrl: issuerUrl,
    oidcAudience: audience,
    expectedNonce: nonce,
    idTokenJwt: jwt,
    discoveryPayload: {
      issuer: issuerUrl,
      jwks_uri: `${issuerUrl}/jwks.json`,
    },
    jwksPayload,
    identityMapping: { externalSub: "registrar-connector-01", canonicalActorId: "actor-registrar-01", tenantId: "tenant-univ-01", institutionId: "inst-univ-01", status: "ACTIVE" },
    sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
    sisExchangePayload: {
      tenantId: "tenant-univ-01",
      issuerInstitutionId: "inst-univ-01",
      pseudonymousLearnerRef: "lrn-anon-001",
      canonicalRecordId: "rec-2026-001",
    },
    idempotencyKey: "idem-req-001",
    seenNonces,
    seenIdempotencyKeys,
    resilienceChecks: {
      providerOutageHandled: true,
      keyRotationVerified: true,
      expiredCredentialRejected: true,
      interruptedTransferRecovered: true,
      credentialIsolationVerified: true,
    },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ accepted: true }),
    }),
    nowMs,
  });

  assert.equal(replayResult.verified, false);
  assert.ok(replayResult.reasons.includes("oidc_nonce_replay_detected"));
  assert.ok(replayResult.reasons.includes("sis_idempotency_key_replay"));

  const redacted = redactConnectionEvidence({
    clientSecret: "super-secret-value",
    bearerToken: "eyJ.secret.token",
    safeField: "public-value",
  });
  assert.equal(redacted.clientSecret, "[REDACTED]");
  assert.equal(redacted.bearerToken, "[REDACTED]");
  assert.equal(redacted.safeField, "public-value");
});