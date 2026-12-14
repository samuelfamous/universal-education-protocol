import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  PHASE42_5_CONNECTION_MODES,
  assertCleanSecretFreeUrl,
  createTestKeyPairAndJwt,
  redactConnectionEvidence,
  runPhase42LiveConnectivityCheck,
} from "../../scripts/verify-phase42-live-connectivity.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInstitutionalIdentityFederationService } from "../../src/pilot/institutional-identity-federation.mjs";
import { dispatchAuthenticatedSisExchange } from "../../src/integration/wave42-4-sis-records-exchange.mjs";
import { fetchAndVerifyOidcDiscovery } from "../../src/integration/wave42-4-institutional-oidc-verifier.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";


const localSha256Hex = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");
const localCanonicalJson = (value) => JSON.stringify(value, Object.keys(value ?? {}).sort());

function buildStructuredResilienceProofs(nowMs) {
  const verifiedAt = new Date(nowMs - 10_000).toISOString();
  const makeEntry = (method, artifactRef) => ({
    verified: true,
    method,
    artifactRef,
    evidenceDigest: localSha256Hex(localCanonicalJson({ method, artifactRef, verifiedAt })),
    verifiedAt,
  });
  return {
    providerOutageHandled: makeEntry("oidc_jwks_timeout_fail_closed", "probe:oidc-outage-01"),
    keyRotationVerified: makeEntry("jwks_active_key_accepted_retired_rejected", "probe:oidc-rotation-01"),
    expiredCredentialRejected: makeEntry("exp_claim_and_revoked_status_rejected", "probe:cred-expiry-01"),
    interruptedTransferRecovered: makeEntry("sis_lease_and_backoff_checkpoint_recovery", "probe:sis-transfer-01"),
    credentialIsolationVerified: makeEntry("tenant_institution_scope_and_secret_redaction", "probe:scope-isolation-01"),
  };
}

function buildSignedInstitutionalAttestation({
  signerKeyPair,
  keyId = "inst-attest-key-1",
  tenantId,
  institutionId,
  canonicalRecordId,
  idempotencyKey,
  nowMs,
}) {
  const signedAt = new Date(nowMs - 5_000).toISOString();
  const expiresAt = new Date(nowMs + 15 * 60 * 1000).toISOString();
  const unsigned = {
    keyId,
    signedAt,
    expiresAt,
    tenantId,
    institutionId,
    canonicalRecordId,
    idempotencyKey,
  };
  const digest = localSha256Hex(localCanonicalJson(unsigned));
  const signature = crypto.sign(null, Buffer.from(digest, "utf8"), signerKeyPair.privateKey).toString("base64");
  return {
    ...unsigned,
    signerPublicKeyPem: signerKeyPair.publicKey,
    signature,
  };
}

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

  const attestKeyPair = crypto.generateKeyPairSync("ed25519", { publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const seenNonces = new Set();
  const seenIdempotencyKeys = new Set();
  let transmittedSisBody = null;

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
      recipientInstitutionId: "inst-univ-02",
      pseudonymousLearnerRef: "lrn-anon-001",
      canonicalRecordId: "rec-2026-001",
    },
    idempotencyKey: "idem-req-001",
    seenNonces,
    seenIdempotencyKeys,
    trustedPublicKeyPem: attestKeyPair.publicKey,
    institutionalAttestation: buildSignedInstitutionalAttestation({
      signerKeyPair: attestKeyPair,
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      canonicalRecordId: "rec-2026-001",
      idempotencyKey: "idem-req-001",
      nowMs,
    }),
    resilienceChecks: buildStructuredResilienceProofs(nowMs),
    fetchImpl: async (_url, init) => {
      transmittedSisBody = init?.body ? JSON.parse(init.body) : null;
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ accepted: true, status: "PENDING" }),
      };
    },
    nowMs,
  });

  assert.equal(okResult.verified, false);
  assert.equal(okResult.independentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");
  assert.equal(okResult.liveConnectivityStatus, PHASE42_5_CONNECTION_MODES.SIMULATED_HARNESS);
  assert.equal(okResult.oidc.verified, true);
  assert.equal(okResult.sis.status, "VERIFIED");
  assert.equal(okResult.sis.authenticatedTransport, true);
  assert.equal(okResult.sis.attempts, 1);
  assert.equal(transmittedSisBody?.canonicalRecordId, "rec-2026-001");
  assert.equal(transmittedSisBody?.pseudonymousLearnerRef, "lrn-anon-001");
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
    sisAuthToken: "secret-sim-token",
    sisExchangePayload: { tenantId: "tenant-univ-01", issuerInstitutionId: "inst-univ-01", recipientInstitutionId: "inst-univ-02", pseudonymousLearnerRef: "lrn-anon-001", canonicalRecordId: "rec-2026-001" },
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
    trustedPublicKeyPem: attestKeyPair.publicKey,
    institutionalAttestation: buildSignedInstitutionalAttestation({
      signerKeyPair: attestKeyPair,
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      canonicalRecordId: "rec-2026-001",
      idempotencyKey: "idem-req-001",
      nowMs,
    }),
    resilienceChecks: buildStructuredResilienceProofs(nowMs),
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
  runSqliteMigrations(db, SQLITE_MIGRATIONS, { now: () => new Date("2026-12-14T03:00:00.000Z") });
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


test("Phase 42.5 SIS transport failures become UNKNOWN_OUTCOME and are not blindly retried", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-42-5-unknown-"));
  const dbPath = path.join(tmpDir, "sis-dispatch.sqlite");
  try {
    const result = await dispatchAuthenticatedSisExchange({
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "secret-sis-token",
      sisPayload: {
        tenantId: "tenant-univ-01",
        issuerInstitutionId: "inst-univ-01",
        recipientInstitutionId: "inst-univ-02",
        pseudonymousLearnerRef: "lrn-anon-001",
        canonicalRecordId: "rec-unknown-001",
      },
      idempotencyKey: "idem-unknown-001",
      dispatchDbPath: dbPath,
      nowMs: Date.parse("2026-12-14T03:00:00.000Z"),
      fetchImpl: async () => { throw new Error("socket closed after request; Bearer secret-sis-token"); },
    });
    assert.equal(result.status, "UNKNOWN_OUTCOME");
    assert.equal(result.delivered, false);
    assert.equal(result.reason, "sis_transport_outcome_requires_reconciliation");
    assert.equal(JSON.stringify(result).includes("secret-sis-token"), false);
    let retryCalls = 0;
    const replay = await dispatchAuthenticatedSisExchange({
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "secret-sis-token",
      sisPayload: {
        tenantId: "tenant-univ-01",
        issuerInstitutionId: "inst-univ-01",
        recipientInstitutionId: "inst-univ-02",
        pseudonymousLearnerRef: "lrn-anon-001",
        canonicalRecordId: "rec-unknown-001",
      },
      idempotencyKey: "idem-unknown-001",
      dispatchDbPath: dbPath,
      nowMs: Date.parse("2026-12-14T03:01:00.000Z"),
      fetchImpl: async () => { retryCalls += 1; return { ok: true, status: 200, text: async () => "{}" }; },
    });
    assert.equal(replay.status, "UNKNOWN_OUTCOME");
    assert.equal(retryCalls, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 42.5.1 & 42.5.5 enforce OIDC discovery timeout, durable SQLite restart recovery, idempotency replay, and quarantine", async (t) => {
  await assert.rejects(
    () => fetchAndVerifyOidcDiscovery({
      issuerUrl: "https://sso.partner-state.edu",
      timeoutMs: 25,
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        if (init?.signal) {
          if (init.signal.aborted) {
            reject(init.signal.reason ?? new Error("aborted"));
            return;
          }
          init.signal.addEventListener("abort", () => reject(init.signal.reason ?? new Error("aborted")), { once: true });
        }
      }),
    }),
    /OIDC discovery/
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-42-5-"));
  const dbPath = path.join(tmpDir, "sis-dispatch.sqlite");
  try {
    const sisPayload = {
      tenantId: "tenant-univ-01",
      issuerInstitutionId: "inst-univ-01",
      recipientInstitutionId: "inst-univ-02",
      pseudonymousLearnerRef: "lrn-anon-001",
      canonicalRecordId: "rec-2026-001",
    };

    // Attempt 1 fails transiently (503) with maxAttempts=3 -> persists RETRY_PENDING with nextRetryAt
    let calls = 0;
    const baseMs = Date.parse("2026-12-14T03:00:00.000Z");
    const retryPending = await dispatchAuthenticatedSisExchange({
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "secret-sis-token",
      sisPayload,
      idempotencyKey: "idem-durable-001",
      maxAttempts: 3,
      dispatchDbPath: dbPath,
      nowMs: baseMs,
      fetchImpl: async () => {
        calls += 1;
        return { ok: false, status: 503, text: async () => "busy" };
      },
    });
    assert.equal(retryPending.status, "RETRY_PENDING");
    assert.equal(retryPending.attempts, 1);
    assert.ok(retryPending.nextRetryAt);
    assert.equal(calls, 1);

    // Premature retry before nextRetryAt is blocked by schedule gate (RETRY_NOT_DUE)
    const tooEarly = await dispatchAuthenticatedSisExchange({
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "secret-sis-token",
      sisPayload,
      idempotencyKey: "idem-durable-001",
      maxAttempts: 3,
      dispatchDbPath: dbPath,
      nowMs: baseMs + 100,
      fetchImpl: async () => {
        calls += 1;
        return { ok: true, status: 200, text: async () => "{}" };
      },
    });
    assert.equal(tooEarly.status, "RETRY_NOT_DUE");
    assert.equal(calls, 1);

    // After backoff window elapses, attempt 2 succeeds and persists VERIFIED
    const recovered = await dispatchAuthenticatedSisExchange({
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "secret-sis-token",
      sisPayload,
      idempotencyKey: "idem-durable-001",
      maxAttempts: 3,
      dispatchDbPath: dbPath,
      nowMs: Date.parse(retryPending.nextRetryAt) + 1000,
      fetchImpl: async () => {
        calls += 1;
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
      },
    });

    assert.equal(recovered.delivered, true);
    assert.equal(recovered.status, "VERIFIED");
    assert.equal(recovered.attempts, 2);
    assert.equal(calls, 2);

    // Replay with identical idempotency key deduplicates without calling fetch again
    const deduped = await dispatchAuthenticatedSisExchange({
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "secret-sis-token",
      sisPayload,
      idempotencyKey: "idem-durable-001",
      dispatchDbPath: dbPath,
      fetchImpl: async () => {
        calls += 1;
        return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) };
      },
    });
    assert.equal(deduped.deduplicated, true);
    assert.equal(calls, 2);

    // Non-retryable 409 quarantines immediately and stays quarantined across restart
    const quarantined = await dispatchAuthenticatedSisExchange({
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "secret-sis-token",
      sisPayload: { ...sisPayload, canonicalRecordId: "rec-2026-conflict" },
      idempotencyKey: "idem-quarantine-001",
      maxAttempts: 3,
      dispatchDbPath: dbPath,
      fetchImpl: async () => ({ ok: false, status: 409, text: async () => "conflict" }),
    });
    assert.equal(quarantined.status, "QUARANTINED");
    assert.equal(quarantined.quarantined, true);
    assert.equal(quarantined.attempts, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 42.5.2 enforces commit-time revocation and authority revision fencing", async () => {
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
  const provisioned = fed.provisionInstitutionalMember({
    tenantId: "tenant-a",
    institutionId: "inst-a",
    actorRef: "registrar-a",
    issuer: "https://idp.inst-a.edu",
    subject: "sub-reg-a",
    roleKey: "REGISTRAR",
    grantedByActorRef: "admin-a",
    authorityRef: "auth-1",
  });

  const beforeRevoke = fed.verifyCommitTimeFederationActive({
    tenantId: "tenant-a",
    institutionId: "inst-a",
    issuer: "https://idp.inst-a.edu",
    subject: "sub-reg-a",
    expectedAuthorityRevision: provisioned.authorityRevision,
  });
  assert.equal(beforeRevoke.verified, true);

  fed.revokeInstitutionalMember({
    tenantId: "tenant-a",
    institutionId: "inst-a",
    actorRef: "registrar-a",
    issuer: "https://idp.inst-a.edu",
    subject: "sub-reg-a",
    revokedByActorRef: "admin-a",
    authorityRef: "auth-2",
  });

  const atCommitAfterRevoke = fed.verifyCommitTimeFederationActive({
    tenantId: "tenant-a",
    institutionId: "inst-a",
    issuer: "https://idp.inst-a.edu",
    subject: "sub-reg-a",
  });
  assert.equal(atCommitAfterRevoke.verified, false);
  assert.equal(atCommitAfterRevoke.reason, "unmapped_or_inactive_institutional_member");
});

test("Phase 42.5.2 enforces active tenant_memberships and role validity bounds", () => {
  const db = new DatabaseSync(":memory:");
  runSqliteMigrations(db, SQLITE_MIGRATIONS, { now: () => new Date("2026-12-14T01:30:00.000Z") });
  let currentIso = "2026-12-14T01:30:00.000Z";
  const fed = createInstitutionalIdentityFederationService(db, { now: () => currentIso });
  const ts = "2026-12-14T01:30:00.000Z";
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

  // Set bounded role assignment [01:00Z, 02:00Z)
  db.prepare("UPDATE authorization_role_assignments SET valid_from = ?, valid_until = ? WHERE actor_ref = ?").run(
    "2026-12-14T01:00:00.000Z",
    "2026-12-14T02:00:00.000Z",
    "registrar-a"
  );
  const activeRoleCtx = fed.resolveFederatedContext({ tenantId: "tenant-a", institutionId: "inst-a", issuer: "https://idp.inst-a.edu", subject: "sub-reg-a" });
  assert.equal(activeRoleCtx.verified, true);
  assert.deepEqual(activeRoleCtx.roles, ["REGISTRAR"]);

  // Advance clock past role valid_until (02:00Z) -> role is excluded while tenant membership remains active
  currentIso = "2026-12-14T02:15:00.000Z";
  const expiredRoleCtx = fed.resolveFederatedContext({ tenantId: "tenant-a", institutionId: "inst-a", issuer: "https://idp.inst-a.edu", subject: "sub-reg-a" });
  assert.equal(expiredRoleCtx.verified, true);
  assert.deepEqual(expiredRoleCtx.roles, []);

  // Set bounded tenant membership [01:00Z, 02:30Z), then advance past 02:30Z -> fails closed
  db.prepare("UPDATE tenant_memberships SET valid_from = ?, valid_until = ? WHERE tenant_id = ? AND actor_ref = ?").run(
    "2026-12-14T01:00:00.000Z",
    "2026-12-14T02:30:00.000Z",
    "tenant-a",
    "registrar-a"
  );
  currentIso = "2026-12-14T02:30:00.000Z";
  const expiredTenantCtx = fed.resolveFederatedContext({ tenantId: "tenant-a", institutionId: "inst-a", issuer: "https://idp.inst-a.edu", subject: "sub-reg-a" });
  assert.equal(expiredTenantCtx.verified, false);
  assert.equal(expiredTenantCtx.reason, "inactive_or_expired_tenant_membership");

  // Schema also blocks inverted valid_until <= valid_from
  assert.throws(
    () => db.prepare("UPDATE tenant_memberships SET valid_until = ? WHERE tenant_id = ? AND actor_ref = ?").run("2026-12-14T00:30:00.000Z", "tenant-a", "registrar-a"),
    /CHECK constraint failed/
  );
});

test("Phase 42.5 rejects bare boolean resilience claims and unsigned/mismatched institutional attestation", async () => {
  const nowMs = Date.parse("2026-12-14T00:00:00.000Z");
  const attestKeyPair = crypto.generateKeyPairSync("ed25519", { publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const untrustedAttestKeyPair = crypto.generateKeyPairSync("ed25519", { publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const keyPair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicJwk = keyPair.publicKey.export({ format: "jwk" });
  const kid = "live-oidc-kid-2";
  const issuer = "https://idp.partner-inst.example/realms/main";
  const audience = "omnied-institutional-api";
  const nonce = "nonce-strict-002";
  const state = "state-strict-002";

  const nowSec = Math.floor(nowMs / 1000);
  const headerB64 = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid })).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify({
    iss: issuer,
    sub: "registrar-sub-002",
    aud: audience,
    nonce,
    iat: nowSec - 30,
    exp: nowSec + 300,
  })).toString("base64url");
  const sigB64 = crypto.sign("RSA-SHA256", Buffer.from(`${headerB64}.${payloadB64}`), keyPair.privateKey).toString("base64url");
  const idTokenJwt = `${headerB64}.${payloadB64}.${sigB64}`;

  const fetchImpl = async (url) => {
    if (String(url).endsWith("/.well-known/openid-configuration")) {
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify({
            issuer,
            jwks_uri: "https://idp.partner-inst.example/realms/main/protocol/openid-connect/certs",
            id_token_signing_alg_values_supported: ["RS256"],
          });
        },
      };
    }
    if (String(url).includes("/certs")) {
      return {
        ok: true,
        status: 200,
        async text() {
          return JSON.stringify({ keys: [{ ...publicJwk, kid, alg: "RS256", use: "sig" }] });
        },
      };
    }
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({ accepted: true });
      },
    };
  };

  const bareBoolResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-live-1",
    institutionId: "inst-live-1",
    institutionDomain: "registrar.partner-inst.example",
    oidcIssuerUrl: issuer,
    oidcAudience: audience,
    expectedNonce: nonce,
    expectedState: state,
    receivedState: state,
    idTokenJwt,
    identityMapping: {
      canonicalActorId: "actor-registrar-2",
      externalSub: "registrar-sub-002",
      tenantId: "tenant-live-1",
      institutionId: "inst-live-1",
      status: "ACTIVE",
      platformSystemAuthority: false,
    },
    sisEndpointUrl: "https://sis.partner-inst.example/api/v1/records/exchange",
    sisAuthToken: "live-sis-token-secret",
    sisExchangePayload: {
      tenantId: "tenant-live-1",
      issuerInstitutionId: "inst-live-1",
      recipientInstitutionId: "inst-recipient-2",
      pseudonymousLearnerRef: "learner-hash-002",
      canonicalRecordId: "rec-live-002",
    },
    idempotencyKey: "sis-idem-002",
    resilienceChecks: {
      providerOutageHandled: true,
      keyRotationVerified: true,
      expiredCredentialRejected: true,
      interruptedTransferRecovered: true,
      credentialIsolationVerified: true,
    },
    fetchImpl,
    nowMs,
  });

  assert.equal(bareBoolResult.verified, false);
  assert.ok(bareBoolResult.reasons.some((r) => r.startsWith("resilience_or_security_evidence_unverified:")));
  assert.ok(bareBoolResult.reasons.includes("institutional_attestation_missing"));

  const untrustedSignerResult = await runPhase42LiveConnectivityCheck({
    tenantId: "tenant-live-1",
    institutionId: "inst-live-1",
    institutionDomain: "registrar.partner-inst.example",
    oidcIssuerUrl: issuer,
    oidcAudience: audience,
    expectedNonce: nonce,
    expectedState: state,
    receivedState: state,
    idTokenJwt,
    identityMapping: {
      canonicalActorId: "actor-registrar-2",
      externalSub: "registrar-sub-002",
      tenantId: "tenant-live-1",
      institutionId: "inst-live-1",
      status: "ACTIVE",
      platformSystemAuthority: false,
    },
    sisEndpointUrl: "https://sis.partner-inst.example/api/v1/records/exchange",
    sisAuthToken: "live-sis-token-secret",
    sisExchangePayload: {
      tenantId: "tenant-live-1",
      issuerInstitutionId: "inst-live-1",
      recipientInstitutionId: "inst-recipient-2",
      pseudonymousLearnerRef: "learner-hash-003",
      canonicalRecordId: "rec-live-003",
    },
    idempotencyKey: "sis-idem-003",
    trustedPublicKeyPem: attestKeyPair.publicKey,
    institutionalAttestation: buildSignedInstitutionalAttestation({
      signerKeyPair: untrustedAttestKeyPair,
      tenantId: "tenant-live-1",
      institutionId: "inst-live-1",
      canonicalRecordId: "rec-live-003",
      idempotencyKey: "sis-idem-003",
      nowMs,
    }),
    resilienceChecks: buildStructuredResilienceProofs(nowMs),
    fetchImpl,
    nowMs,
  });
  assert.equal(untrustedSignerResult.verified, false);
  assert.ok(untrustedSignerResult.reasons.includes("institutional_attestation_untrusted_signer_key"));
});
