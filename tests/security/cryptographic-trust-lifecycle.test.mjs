import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import canonicalize from "canonicalize";

import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import {
  createSqliteKeyLifecycleRepository,
  KEY_ROLES,
  KEY_STATUS
} from "../../src/persistence/sqlite-key-lifecycle.mjs";
import {
  CRYPTO_TRUST_FAILURE,
  createCryptographicAuthorityVerifiers,
  verifySignedArtifact,
  verifySignedPolicyApprovals,
  verifySignedPolicyPublication,
  verifySignedServiceIdentity
} from "../../src/security/cryptographic-trust-verifier.mjs";
import {
  DECISION_EVIDENCE_STATUS,
  verifyAuthorizationDecisionEvidence
} from "../../src/authorization/decision-evidence-verifier.mjs";

function generateRsaKey(kid) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicJwk = {
    ...publicKey.export({ format: "jwk" }),
    kid,
    use: "sig",
    alg: "RS256"
  };
  return { publicJwk, privateKey };
}

function createDetachedEnvelope({ keyId, authorityRef, signedAt, payload, privateKey, alg = "RS256" }) {
  const header = { alg, typ: "JWS", kid: keyId };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const canonicalPayload = canonicalize(payload);
  const encodedPayload = Buffer.from(canonicalPayload, "utf8").toString("base64url");
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return {
    key_id: keyId,
    algorithm: alg,
    authority_ref: authorityRef,
    signed_at: signedAt,
    detached_jws: `${encodedHeader}..${signature}`,
    payload
  };
}

function currentTenantRevision(database, tenantId) {
  const row = database.prepare(`
    SELECT revision
    FROM tenant_authority_revisions
    WHERE tenant_id = ?
  `).get(tenantId);

  if (!row) {
    throw new Error(`Missing tenant authority revision: ${tenantId}`);
  }

  return row.revision;
}

async function setupKeyRepo(t) {
  const lifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: ":memory:" },
    migrations: SQLITE_MIGRATIONS
  });
  await lifecycle.start();
  t.after(() => lifecycle.close());
  const db = lifecycle.getDatabase();
  db.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
  ).run("tenant-1", "Tenant One", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  return {
    db,
    repo: createSqliteKeyLifecycleRepository(db)
  };
}

test("rejects private key material at both repository validation and SQLite CHECK constraint boundaries", async (t) => {
  const { db, repo } = await setupKeyRepo(t);
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privateJwk = privateKey.export({ format: "jwk" });
  const publicJwk = publicKey.export({ format: "jwk" });

  assert.throws(
    () =>
      repo.registerSigningKey({
        keyId: "key-priv-1",
        authorityRef: "auth-inst-1",
        ownerActorRef: "actor-sec-1",
        keyRole: KEY_ROLES.POLICY_PUBLICATION,
        scopeType: "institution",
        tenantId: "tenant-1",
        institutionId: "inst-1",
        expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
        algorithm: "RS256",
        publicJwk: privateJwk,
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2027-01-01T00:00:00.000Z",
        actorRef: "actor-sec-1",
        occurredAt: "2026-01-01T00:00:00.000Z"
      }),
    /Private JWK parameter "d" is prohibited/
  );

  assert.throws(() => {
    db.prepare(`
      INSERT INTO authority_signing_keys (
        key_id, authority_ref, owner_actor_ref, key_role,
        scope_type, tenant_id, institution_id, platform_system_scope,
        algorithm, public_jwk_json, public_key_thumbprint,
        status, compromise_revoked, valid_from, valid_until,
        registered_at, updated_at
      ) VALUES (?, ?, ?, ?, 'institution', ?, ?, NULL, 'RS256', ?, 'sha256:bad', 'pending', 0, ?, ?, ?, ?)
    `).run(
      "key-sql-priv",
      "auth-inst-1",
      "actor-sec-1",
      "policy_publication",
      "tenant-1",
      "inst-1",
      JSON.stringify({ ...publicJwk, d: "secret-exponent" }),
      "2026-01-01T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      "2026-01-01T00:00:00.000Z",
      "2026-01-01T00:00:00.000Z"
    );
  }, /CHECK constraint failed/);
});

test("enforces append-only audit trail on authority_signing_key_events", async (t) => {
  const { db, repo } = await setupKeyRepo(t);
  const { publicJwk } = generateRsaKey("key-audit-1");

  repo.registerSigningKey({
    keyId: "key-audit-1",
    authorityRef: "auth-inst-1",
    ownerActorRef: "actor-sec-1",
    keyRole: KEY_ROLES.POLICY_PUBLICATION,
    scopeType: "institution",
    tenantId: "tenant-1",
    institutionId: "inst-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    algorithm: "RS256",
    publicJwk,
    validFrom: "2026-01-01T00:00:00.000Z",
    validUntil: "2027-01-01T00:00:00.000Z",
    actorRef: "actor-sec-1",
    occurredAt: "2026-01-01T00:00:00.000Z"
  });

  const events = repo.listKeyLifecycleEvents("key-audit-1");
  assert.equal(events.length, 1);
  assert.equal(events[0].event_type, "registered");

  assert.throws(() => {
    db.prepare("UPDATE authority_signing_key_events SET reason = 'tampered' WHERE key_id = ?").run("key-audit-1");
  }, /append-only/);

  assert.throws(() => {
    db.prepare("DELETE FROM authority_signing_key_events WHERE key_id = ?").run("key-audit-1");
  }, /append-only/);
});

test("verifies valid signatures and rejects tampered payloads, wrong algorithms, ownership mismatch, and cross-tenant/institution/role misuse", async (t) => {
  const { db, repo } = await setupKeyRepo(t);
  const { publicJwk, privateKey } = generateRsaKey("key-pub-1");

  repo.registerSigningKey({
    keyId: "key-pub-1",
    authorityRef: "auth-inst-1",
    ownerActorRef: "actor-pub-1",
    keyRole: KEY_ROLES.POLICY_PUBLICATION,
    scopeType: "institution",
    tenantId: "tenant-1",
    institutionId: "inst-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    algorithm: "RS256",
    publicJwk,
    validFrom: "2026-01-01T00:00:00.000Z",
    validUntil: "2027-01-01T00:00:00.000Z",
    actorRef: "actor-sec-1",
    occurredAt: "2026-01-01T00:00:00.000Z"
  });

  const payload = { publication_event_ref: "pub-1", policy_set_ref: "pset-1", policy_version_ref: "pver-1", tenant_id: "tenant-1" };
  const envelope = createDetachedEnvelope({
    keyId: "key-pub-1",
    authorityRef: "auth-inst-1",
    signedAt: "2026-06-01T12:00:00.000Z",
    payload,
    privateKey
  });

  const beforeActivation = await verifySignedArtifact({
    envelope,
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope: { tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(beforeActivation.verified, false);
  assert.equal(beforeActivation.reason, CRYPTO_TRUST_FAILURE.KEY_NOT_YET_VALID);

  repo.transitionSigningKey({
    tenantId: "tenant-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    keyId: "key-pub-1",
    targetStatus: KEY_STATUS.ACTIVE,
    actorRef: "actor-sec-1",
    authorityRef: "auth-inst-1",
    reason: "Approved activation",
    occurredAt: "2026-01-01T00:05:00.000Z"
  });

  const validRes = await verifySignedArtifact({
    envelope,
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope: { tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(validRes.verified, true);
  assert.equal(validRes.key_id, "key-pub-1");

  const tamperedRes = await verifySignedArtifact({
    envelope: { ...envelope, payload: { ...payload, policy_version_ref: "pver-evil" } },
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope: { tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(tamperedRes.verified, false);
  assert.equal(tamperedRes.reason, CRYPTO_TRUST_FAILURE.SIGNATURE_INVALID);

  const algRes = await verifySignedArtifact({
    envelope: { ...envelope, algorithm: "none" },
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope: { tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(algRes.verified, false);
  assert.equal(algRes.reason, CRYPTO_TRUST_FAILURE.UNSUPPORTED_ALGORITHM);

  const ownerMismatchRes = await verifySignedArtifact({
    envelope: { ...envelope, authority_ref: "auth-other" },
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope: { tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(ownerMismatchRes.verified, false);
  assert.equal(ownerMismatchRes.reason, CRYPTO_TRUST_FAILURE.KEY_OWNERSHIP_MISMATCH);

  const crossTenantRes = await verifySignedArtifact({
    envelope,
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope: { tenantId: "tenant-2", scopeType: "institution", institutionId: "inst-1" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(crossTenantRes.verified, false);
  assert.equal(crossTenantRes.reason, CRYPTO_TRUST_FAILURE.KEY_SCOPE_MISMATCH);

  const crossInstRes = await verifySignedArtifact({
    envelope,
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope: { tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-2" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(crossInstRes.verified, false);
  assert.equal(crossInstRes.reason, CRYPTO_TRUST_FAILURE.KEY_SCOPE_MISMATCH);

  const crossRoleRes = await verifySignedArtifact({
    envelope,
    expectedRole: KEY_ROLES.DECISION_AUTHORITY,
    expectedScope: { tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" },
    keyRepository: repo,
    now: () => new Date("2026-06-01T12:05:00.000Z")
  });
  assert.equal(crossRoleRes.verified, false);
  assert.equal(crossRoleRes.reason, CRYPTO_TRUST_FAILURE.KEY_ROLE_MISMATCH);
});

test("supports historical verification after non-compromise rotation and invalidates everything upon emergency compromise revocation", async (t) => {
  const { db, repo } = await setupKeyRepo(t);
  const keyV1 = generateRsaKey("key-rot-v1");
  const keyV2 = generateRsaKey("key-rot-v2");

  repo.registerSigningKey({
    keyId: "key-rot-v1",
    authorityRef: "auth-inst-1",
    ownerActorRef: "actor-pub-1",
    keyRole: KEY_ROLES.POLICY_PUBLICATION,
    scopeType: "institution",
    tenantId: "tenant-1",
    institutionId: "inst-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    algorithm: "RS256",
    publicJwk: keyV1.publicJwk,
    validFrom: "2026-01-01T00:00:00.000Z",
    validUntil: "2027-01-01T00:00:00.000Z",
    actorRef: "actor-sec-1",
    occurredAt: "2026-01-01T00:00:00.000Z"
  });

  repo.transitionSigningKey({
    tenantId: "tenant-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    keyId: "key-rot-v1",
    targetStatus: KEY_STATUS.ACTIVE,
    actorRef: "actor-sec-1",
    authorityRef: "auth-inst-1",
    reason: "Activate v1",
    occurredAt: "2026-01-01T00:01:00.000Z"
  });

  const policySet = {
    policy_set_ref: "pset-1",
    tenant_id: "tenant-1",
    scope_type: "institution",
    institution_id: "inst-1"
  };

  const historicalEnvelope = createDetachedEnvelope({
    keyId: "key-rot-v1",
    authorityRef: "auth-inst-1",
    signedAt: "2026-03-15T10:00:00.000Z",
    payload: {
      publication_event_ref: "pub-1",
      policy_set_ref: "pset-1",
      policy_version_ref: "pver-1",
      tenant_id: "tenant-1"
    },
    privateKey: keyV1.privateKey
  });

  repo.rotateSigningKey({
    tenantId: "tenant-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    currentKeyId: "key-rot-v1",
    replacementKey: {
      keyId: "key-rot-v2",
      ownerActorRef: "actor-pub-1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      scopeType: "institution",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      algorithm: "RS256",
      publicJwk: keyV2.publicJwk,
      validFrom: "2026-06-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z"
    },
    actorRef: "actor-sec-1",
    authorityRef: "auth-inst-1",
    reason: "Routine 6-month rotation",
    occurredAt: "2026-06-01T00:00:00.000Z"
  });

  const histResult = await verifySignedPolicyPublication({
    publicationEnvelope: historicalEnvelope,
    policySet,
    keyRepository: repo,
    now: () => new Date("2026-07-01T00:00:00.000Z"),
    historicalVerification: true
  });
  assert.equal(histResult.verified, true);
  assert.equal(histResult.historical, true);

  const postRotationEnvelope = createDetachedEnvelope({
    keyId: "key-rot-v1",
    authorityRef: "auth-inst-1",
    signedAt: "2026-06-02T00:00:00.000Z",
    payload: {
      publication_event_ref: "pub-2",
      policy_set_ref: "pset-1",
      policy_version_ref: "pver-2",
      tenant_id: "tenant-1"
    },
    privateKey: keyV1.privateKey
  });
  const postRotResult = await verifySignedPolicyPublication({
    publicationEnvelope: postRotationEnvelope,
    policySet,
    keyRepository: repo,
    now: () => new Date("2026-07-01T00:00:00.000Z"),
    historicalVerification: true
  });
  assert.equal(postRotResult.verified, false);
  assert.equal(postRotResult.reason, CRYPTO_TRUST_FAILURE.KEY_EXPIRED);

  repo.transitionSigningKey({
    tenantId: "tenant-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    keyId: "key-rot-v1",
    targetStatus: KEY_STATUS.REVOKED,
    actorRef: "actor-sec-1",
    authorityRef: "auth-inst-1",
    reason: "Suspected HSM key exfiltration",
    occurredAt: "2026-07-02T00:00:00.000Z",
    compromise: true
  });

  const afterCompromise = await verifySignedPolicyPublication({
    publicationEnvelope: historicalEnvelope,
    policySet,
    keyRepository: repo,
    now: () => new Date("2026-07-03T00:00:00.000Z"),
    historicalVerification: true
  });
  assert.equal(afterCompromise.verified, false);
  assert.equal(afterCompromise.reason, CRYPTO_TRUST_FAILURE.KEY_COMPROMISED);

  assert.throws(() => {
    repo.transitionSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      keyId: "key-rot-v1",
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor-sec-1",
      authorityRef: "auth-inst-1",
      reason: "Attempted reactivation",
      occurredAt: "2026-07-04T00:00:00.000Z"
    });
  }, /Compromised key .* cannot be reactivated/);
});

test("verifies multi-reviewer policy approvals, service identities, decision evidence, and fails closed on trust-provider outage", async (t) => {
  const { db, repo } = await setupKeyRepo(t);
  const rev1 = generateRsaKey("key-rev-1");
  const rev2 = generateRsaKey("key-rev-2");
  const svcKey = generateRsaKey("key-svc-1");
  const decKey = generateRsaKey("key-dec-1");
  const revocAuthKey = generateRsaKey("key-revoc-1");

  const registerAndActivate = (params) => {
    repo.registerSigningKey({
      ...params,
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      validFrom: "2026-01-01T00:00:00.000Z",
      validUntil: "2027-01-01T00:00:00.000Z",
      actorRef: "actor-sec-1",
      occurredAt: "2026-01-01T00:00:00.000Z"
    });
    repo.transitionSigningKey({
      tenantId: params.tenantId,
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      keyId: params.keyId,
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor-sec-1",
      authorityRef: params.authorityRef,
      reason: "Activate",
      occurredAt: "2026-01-01T00:01:00.000Z"
    });
  };

  registerAndActivate({
    keyId: "key-rev-1",
    authorityRef: "gov-auth-1",
    ownerActorRef: "actor-reviewer-1",
    keyRole: KEY_ROLES.POLICY_APPROVAL,
    scopeType: "institution",
    tenantId: "tenant-1",
    institutionId: "inst-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    algorithm: "RS256",
    publicJwk: rev1.publicJwk
  });
  registerAndActivate({
    keyId: "key-rev-2",
    authorityRef: "gov-auth-1",
    ownerActorRef: "actor-reviewer-2",
    keyRole: KEY_ROLES.POLICY_APPROVAL,
    scopeType: "institution",
    tenantId: "tenant-1",
    institutionId: "inst-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    algorithm: "RS256",
    publicJwk: rev2.publicJwk
  });
  registerAndActivate({
    keyId: "key-svc-1",
    authorityRef: "platform-auth-1",
    ownerActorRef: "actor-platform-owner-1",
    keyRole: KEY_ROLES.SERVICE_IDENTITY,
    scopeType: "platform_system",
    tenantId: "tenant-1",
    platformSystemScope: "ingestion-gateway",
    algorithm: "RS256",
    publicJwk: svcKey.publicJwk
  });
  registerAndActivate({
    keyId: "key-dec-1",
    authorityRef: "pdp-auth-1",
    ownerActorRef: "actor-pdp-service-1",
    keyRole: KEY_ROLES.DECISION_AUTHORITY,
    scopeType: "institution",
    tenantId: "tenant-1",
    institutionId: "inst-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    algorithm: "RS256",
    publicJwk: decKey.publicJwk
  });
  registerAndActivate({
    keyId: "key-revoc-1",
    authorityRef: "revoc-auth-1",
    ownerActorRef: "actor-revoc-service-1",
    keyRole: KEY_ROLES.REVOCATION_ATTESTATION,
    scopeType: "institution",
    tenantId: "tenant-1",
    institutionId: "inst-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    algorithm: "RS256",
    publicJwk: revocAuthKey.publicJwk
  });

  const now = () => new Date("2026-06-01T12:05:00.000Z");
  const policySet = { policy_set_ref: "pset-1", tenant_id: "tenant-1", scope_type: "institution", institution_id: "inst-1" };
  const policyVersion = { policy_version_ref: "pver-1" };

  const app1 = createDetachedEnvelope({
    keyId: "key-rev-1",
    authorityRef: "gov-auth-1",
    signedAt: "2026-06-01T10:00:00.000Z",
    payload: { approval_ref: "app-1", policy_version_ref: "pver-1", reviewer_actor_ref: "actor-reviewer-1", decision: "approved" },
    privateKey: rev1.privateKey
  });
  const app2 = createDetachedEnvelope({
    keyId: "key-rev-2",
    authorityRef: "gov-auth-1",
    signedAt: "2026-06-01T10:05:00.000Z",
    payload: { approval_ref: "app-2", policy_version_ref: "pver-1", reviewer_actor_ref: "actor-reviewer-2", decision: "approved" },
    privateKey: rev2.privateKey
  });

  const quorumOk = await verifySignedPolicyApprovals({
    approvalEnvelopes: [app1, app2],
    policySet,
    policyVersion,
    requiredQuorum: 2,
    keyRepository: repo,
    now
  });
  assert.equal(quorumOk.verified, true);
  assert.equal(quorumOk.reviewer_count, 2);

  const quorumDup = await verifySignedPolicyApprovals({
    approvalEnvelopes: [app1, app1],
    policySet,
    policyVersion,
    requiredQuorum: 2,
    keyRepository: repo,
    now
  });
  assert.equal(quorumDup.verified, false);
  assert.equal(quorumDup.reason, CRYPTO_TRUST_FAILURE.GOVERNANCE_QUORUM_UNSATISFIED);

  const svcEnv = createDetachedEnvelope({
    keyId: "key-svc-1",
    authorityRef: "platform-auth-1",
    signedAt: "2026-06-01T12:00:00.000Z",
    payload: {
      service_principal_ref: "sp-ingestion-1",
      accountable_owner_ref: "actor-platform-owner-1",
      tenant_id: "tenant-1"
    },
    privateKey: svcKey.privateKey
  });
  const svcRes = await verifySignedServiceIdentity({
    serviceIdentityEnvelope: svcEnv,
    expectedScope: { tenantId: "tenant-1", scopeType: "platform_system", platformSystemScope: "ingestion-gateway" },
    keyRepository: repo,
    now
  });
  assert.equal(svcRes.verified, true);
  assert.equal(svcRes.accountable_owner_ref, "actor-platform-owner-1");

  const decisionEvidence = {
    decision_id: "dec-crypto-1",
    decision_request_id: "req-crypto-1",
    actor_ref: "actor-001",
    action: "event.submission.create",
    resource_ref: "resource-001",
    tenant_scope: "tenant-1",
    institution_scope: "inst-1",
    resource_owner_institution_scope: "inst-1",
    outcome: "PERMIT",
    evaluated_at: "2026-06-01T12:00:00.000Z",
    policy_references: ["policy-ref-1"],
    policy_version: "1.0.0",
    evidence_references: ["pa-1"],
    enforcement_point_ref: "pep-001",
    obligations: [],
    validity: {
      valid_from: "2026-06-01T12:00:00.000Z",
      valid_until: "2026-06-01T12:30:00.000Z"
    },
    reason_code: "POLICY_PERMITTED"
  };

  const decEnv = createDetachedEnvelope({
    keyId: "key-dec-1",
    authorityRef: "pdp-auth-1",
    signedAt: "2026-06-01T12:00:00.000Z",
    payload: { decision_id: "dec-crypto-1", outcome: "PERMIT" },
    privateKey: decKey.privateKey
  });
  const revocEnv = createDetachedEnvelope({
    keyId: "key-revoc-1",
    authorityRef: "revoc-auth-1",
    signedAt: "2026-06-01T12:04:00.000Z",
    payload: { target_ref: "dec-crypto-1", revoked: false },
    privateKey: revocAuthKey.privateKey
  });

  const verifiers = createCryptographicAuthorityVerifiers({
    authority: "institution-trust-authority",
    keyRepository: repo,
    resolveScope: async () => ({ tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" }),
    resolveDecisionEnvelope: async () => decEnv,
    resolveDecisionRevocationEnvelope: async () => revocEnv,
    now
  });

  const verifiedDecision = await verifyAuthorizationDecisionEvidence({
    evidence: decisionEvidence,
    verifyAuthenticity: verifiers.verifyAuthenticity,
    checkRevocation: verifiers.checkRevocation,
    now
  });
  assert.equal(verifiedDecision.status, DECISION_EVIDENCE_STATUS.VERIFIED);

  const outageVerifiers = createCryptographicAuthorityVerifiers({
    authority: "institution-trust-authority",
    keyRepository: {
      getSigningKey: async () => {
        throw new Error("HSM/KMS trust store unreachable");
      }
    },
    resolveScope: async () => ({ tenantId: "tenant-1", scopeType: "institution", institutionId: "inst-1" }),
    resolveDecisionEnvelope: async () => decEnv,
    resolveDecisionRevocationEnvelope: async () => revocEnv,
    now
  });

  const outageResult = await verifyAuthorizationDecisionEvidence({
    evidence: decisionEvidence,
    verifyAuthenticity: outageVerifiers.verifyAuthenticity,
    checkRevocation: outageVerifiers.checkRevocation,
    now
  });
  assert.equal(outageResult.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
  assert.equal(outageResult.verified, false);
});
