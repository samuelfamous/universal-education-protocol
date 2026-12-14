import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  PHASE42_5_CONNECTION_MODES,
  assertCleanSecretFreeUrl,
  createTestKeyPairAndJwt,
  redactConnectionEvidence,
  runPhase42LiveConnectivityCheck,
} from "../../scripts/verify-phase42-live-connectivity.mjs";
import { createInstitutionalIdentityFederationService } from "../../src/pilot/institutional-identity-federation.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";

test("Phase 42.5 keeps unconfigured live endpoints explicitly PENDING and verifies authenticated OIDC + SIS flows", async () => {
  const nowMs = Date.parse("2026-12-14T03:00:00.000Z");

  const pendingResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-univ-01",
    institutionId: "inst-univ-01",
    institutionDomain: "partner-state.edu",
    nowMs,
  });

  assert.equal(pendingResult.verified, false);
  assert.equal(pendingResult.liveConnectivityStatus, PHASE42_5_CONNECTION_MODES.PENDING_LIVE_INSTITUTIONAL_ENDPOINT);
  assert.equal(pendingResult.engineeringFoundationStatus, "ENGINEERING_FOUNDATION_VERIFIED");
  assert.equal(pendingResult.independentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");

  const configuredResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-univ-01",
    institutionId: "inst-univ-01",
    institutionDomain: "partner-state.edu",
    oidcIssuerUrl: "https://sso.partner-state.edu",
    sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
    nowMs,
  });
  assert.equal(configuredResult.verified, false);
  assert.equal(configuredResult.connectionClassification, PHASE42_5_CONNECTION_MODES.CONFIGURED_PENDING_EXTERNAL_EVIDENCE);

  assert.throws(() => assertCleanSecretFreeUrl("https://sso.partner-state.edu?client_secret=leaked", "oidcIssuerUrl"));
  assert.throws(() => assertCleanSecretFreeUrl("https://user:pass@sis.partner-state.edu/api", "sisEndpointUrl"));

  const issuerUrl = "https://sso.partner-state.edu";
  const audience = "omnied-institutional-api";
  const nonce = "nonce-live-check-001";
  const { jwt, jwksPayload } = createTestKeyPairAndJwt({
    issuerUrl,
    audience,
    nonce,
    sub: "registrar-connector-01",
    kid: "phase42-5-key-2",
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
    keyRotationEvidence: {
      activeKeyId: "phase42-5-key-2",
      retiredKeyId: "phase42-5-key-1",
      retiredKeyRejected: true,
    },
    identityMapping: { externalSub: "registrar-connector-01", canonicalActorId: "actor-registrar-01", tenantId: "tenant-univ-01", institutionId: "inst-univ-01", status: "ACTIVE" },
    sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
    sisAuthToken: "secret-sis-bearer-token",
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
  assert.equal(okResult.liveConnectivityStatus, PHASE42_5_CONNECTION_MODES.VERIFIED_LIVE_CONNECTIVITY);
  assert.equal(okResult.resilience.boundedRetryBackoffVerified, true);
  assert.equal(JSON.stringify(okResult).includes("secret-sis-bearer-token"), false);

  const simResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-univ-01",
    institutionId: "inst-univ-01",
    institutionDomain: "partner-state.edu",
    oidcIssuerUrl: issuerUrl,
    oidcAudience: audience,
    expectedNonce: "nonce-sim-001",
    idTokenJwt: createTestKeyPairAndJwt({ issuerUrl, audience, nonce: "nonce-sim-001", sub: "registrar-connector-01", nowMs }).jwt,
    discoveryPayload: { issuer: issuerUrl, jwks_uri: `${issuerUrl}/jwks.json` },
    jwksPayload,
    identityMapping: { externalSub: "registrar-connector-01", canonicalActorId: "actor-registrar-01", tenantId: "tenant-univ-01", institutionId: "inst-univ-01", status: "ACTIVE" },
    sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
    sisExchangePayload: { tenantId: "tenant-univ-01", issuerInstitutionId: "inst-univ-01", pseudonymousLearnerRef: "lrn-anon-001", canonicalRecordId: "rec-2026-001" },
    simulatedHarness: true,
    resilienceChecks: { providerOutageHandled: true, keyRotationVerified: true, expiredCredentialRejected: true, interruptedTransferRecovered: true, credentialIsolationVerified: true },
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => "{}" }),
    nowMs,
  });
  assert.equal(simResult.verified, false);
  assert.equal(simResult.connectionClassification, PHASE42_5_CONNECTION_MODES.SIMULATED_HARNESS);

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

test("Phase 42.5.2 enforces fenced revocation of institutional members and OIDC issuer bindings", () => {
  const db = new DatabaseSync(":memory:");
  runSqliteMigrations(db, SQLITE_MIGRATIONS);
  const fed = createInstitutionalIdentityFederationService(db, { now: () => "2026-12-14T03:00:00.000Z" });
  const ts = "2026-12-14T03:00:00.000Z";
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run("tenant-a", "Tenant A", "active", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run("inst-a", "Inst A", "active", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run("tenant-a", "inst-a", "active", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run("admin-a", "person", "active", ts, ts);
  db.prepare("INSERT INTO institutional_onboarding_records (tenant_id, institution_id, institution_type, jurisdiction_code, lifecycle_state, registered_by_actor_ref, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run("tenant-a", "inst-a", "university", "US-MD", "active", "admin-a", ts, ts);

  fed.bindInstitutionalOidcIssuer({
    tenantId: "tenant-a",
    institutionId: "inst-a",
    issuer: "https://idp.inst-a.edu",
    audience: "omnied-api",
    jwksUri: "https://idp.inst-a.edu/jwks.json",
    actorRef: "admin-a",
    authorityRef: "auth-1",
  });

  fed.provisionInstitutionalMember({
    tenantId: "tenant-a",
    institutionId: "inst-a",
    actorRef: "registrar-a",
    issuer: "https://idp.inst-a.edu",
    subject: "sub-reg-a",
    roleKey: "REGISTRAR",
    grantedByActorRef: "admin-a",
    authorityRef: "auth-1",
  });

  const activeCtx = fed.resolveFederatedContext({ tenantId: "tenant-a", institutionId: "inst-a", issuer: "https://idp.inst-a.edu", subject: "sub-reg-a" });
  assert.equal(activeCtx.verified, true);

  fed.revokeInstitutionalMember({ tenantId: "tenant-a", institutionId: "inst-a", actorRef: "registrar-a", issuer: "https://idp.inst-a.edu", subject: "sub-reg-a", revokedByActorRef: "admin-a", authorityRef: "auth-1" });
  const revokedMemberCtx = fed.resolveFederatedContext({ tenantId: "tenant-a", institutionId: "inst-a", issuer: "https://idp.inst-a.edu", subject: "sub-reg-a" });
  assert.equal(revokedMemberCtx.verified, false);
  assert.equal(revokedMemberCtx.reason, "unmapped_or_inactive_institutional_member");

  fed.revokeInstitutionalOidcBinding({ tenantId: "tenant-a", institutionId: "inst-a", issuer: "https://idp.inst-a.edu", revokedByActorRef: "admin-a", authorityRef: "auth-1" });
  const revokedBindingCtx = fed.resolveFederatedContext({ tenantId: "tenant-a", institutionId: "inst-a", issuer: "https://idp.inst-a.edu", subject: "sub-reg-a" });
  assert.equal(revokedBindingCtx.verified, false);
  assert.equal(revokedBindingCtx.reason, "inactive_or_unbound_institutional_issuer");
});
