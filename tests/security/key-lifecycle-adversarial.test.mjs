import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, CompactSign } from "jose";
import canonicalize from "canonicalize";
import { openSqliteDatabase } from "../../src/persistence/sqlite-connection.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import {
  createSqliteKeyLifecycleRepository,
  computePublicJwkThumbprint,
  KEY_ROLES,
  KEY_STATUS
} from "../../src/persistence/sqlite-key-lifecycle.mjs";
import {
  createSigningKeyLifecycleService,
  KEY_LIFECYCLE_ACTIONS
} from "../../src/security/signing-key-lifecycle-service.mjs";
import { ENFORCEMENT_STATUS } from "../../src/authorization/policy-enforcement-point.mjs";
import {
  verifySignedPolicyPublication,
  verifySignedPolicyApprovals,
  CRYPTO_TRUST_FAILURE
} from "../../src/security/cryptographic-trust-verifier.mjs";

async function createEd25519KeyMaterial(kid) {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = kid;
  return { publicJwk, privateKey };
}

async function signDetached({ privateKey, kid, authorityRef, signedAt, payload }) {
  const canonicalPayload = canonicalize(payload);
  const jws = await new CompactSign(new TextEncoder().encode(canonicalPayload))
    .setProtectedHeader({ alg: "EdDSA", kid })
    .sign(privateKey);
  const [header, , signature] = jws.split(".");
  return {
    key_id: kid,
    algorithm: "EdDSA",
    authority_ref: authorityRef,
    signed_at: signedAt,
    payload,
    detached_jws: `${header}..${signature}`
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

function setupRepo() {
  const db = openSqliteDatabase({ driver: "sqlite", databasePath: ":memory:", busyTimeoutMs: 5000 });
  runSqliteMigrations(db, SQLITE_MIGRATIONS);
  db.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
  ).run("tenant-1", "Tenant One", "2026-12-07T00:00:00.000Z", "2026-12-07T00:00:00.000Z");
  const bumpTenant1 = db.prepare(
    "UPDATE tenant_authority_revisions SET revision = revision + 1, updated_at = ? WHERE tenant_id = ?"
  );
  bumpTenant1.run("2026-12-07T00:00:00.000Z", "tenant-1");
  bumpTenant1.run("2026-12-07T00:00:00.000Z", "tenant-1");
  bumpTenant1.run("2026-12-07T00:00:00.000Z", "tenant-1");

  db.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
  ).run("t-1", "Tenant T1", "2026-12-07T00:00:00.000Z", "2026-12-07T00:00:00.000Z");

  return {
    db,
    repo: createSqliteKeyLifecycleRepository(db),
    tenant1Revision: db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("tenant-1").revision,
    t1Revision: db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("t-1").revision
  };
}

test("Finding 1 & Trust-Anchor Bootstrap: rejects unauthorized actors, stale revisions, and self-elevation, while permitting governed lifecycle operations", async () => {
  const { db, repo, tenant1Revision } = setupRepo();
  try {
    const key1 = await createEd25519KeyMaterial("key-root-1");
    const key2 = await createEd25519KeyMaterial("key-root-2");

    const service = createSigningKeyLifecycleService({
      keyRepository: repo,
      trustedClock: () => "2026-12-07T08:00:00.000Z",
      resolveTenantAuthorityRevision: async (tenantId) => currentTenantRevision(db, tenantId),
      resolveTrustedContext: async ({ authenticatedIdentity, tenantId, institutionId }) => {
        if (authenticatedIdentity.actor_ref === "actor:attacker") {
          return { resolved: false };
        }
        return {
          resolved: true,
          actor: { actor_ref: authenticatedIdentity.actor_ref, type: "person" },
          tenant: { tenant_id: tenantId },
          institution: institutionId ? { institution_id: institutionId } : null
        };
      },
      evaluatePolicy: async ({ trustedContext, operationContext }) => ({
        outcome: trustedContext.actor.actor_ref === "actor:security-officer" ? "PERMIT" : "DENY",
        operationContext
      }),
      enforceDecision: async ({ decisionEvidence, execute }) => {
        if (decisionEvidence.outcome !== "PERMIT") {
          return { status: ENFORCEMENT_STATUS.DENIED, reason: "policy_denied", executed: false };
        }
        const value = await execute();
        return { status: ENFORCEMENT_STATUS.EXECUTED, executed: true, value };
      },
      verifyGovernanceBootstrap: async ({ governanceAttestation }) => ({
        verified: true,
        approved: true,
        approver_actor_refs: governanceAttestation.approvers
      })
    });

    await assert.rejects(
      () =>
        service.enrollKey({
          authenticatedIdentity: { verified: false, actor_ref: "actor:security-officer" },
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorityRef: "auth:inst-1",
          expectedAuthorityRevision: 4,
          keySpec: {
            keyId: "key-root-1",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            algorithm: "EdDSA",
            publicJwk: key1.publicJwk,
            validFrom: "2026-12-07T00:00:00.000Z",
            validUntil: "2027-12-07T00:00:00.000Z"
          }
        }),
      /Unauthenticated caller/
    );

    await assert.rejects(
      () =>
        service.enrollKey({
          authenticatedIdentity: { verified: true, actor_ref: "actor:regular-user" },
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorityRef: "auth:inst-1",
          expectedAuthorityRevision: 4,
          keySpec: {
            keyId: "key-root-1",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            algorithm: "EdDSA",
            publicJwk: key1.publicJwk,
            validFrom: "2026-12-07T00:00:00.000Z",
            validUntil: "2027-12-07T00:00:00.000Z"
          }
        }),
      /denied by policy enforcement/
    );

    await assert.rejects(
      () =>
        service.enrollKey({
          authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorityRef: "auth:inst-1",
          expectedAuthorityRevision: 3,
          keySpec: {
            keyId: "key-root-1",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            algorithm: "EdDSA",
            publicJwk: key1.publicJwk,
            validFrom: "2026-12-07T00:00:00.000Z",
            validUntil: "2027-12-07T00:00:00.000Z"
          }
        }),
      /Stale or invalid tenant authority revision/
    );

    await assert.rejects(
      () =>
        service.bootstrapTrustAnchor({
          authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorityRef: "auth:inst-1",
          expectedAuthorityRevision: 4,
          governanceAttestation: { approvers: ["actor:security-officer", "actor:dean-2"] },
          keySpec: {
            keyId: "key-root-1",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            algorithm: "EdDSA",
            publicJwk: key1.publicJwk,
            validFrom: "2026-12-07T00:00:00.000Z",
            validUntil: "2027-12-07T00:00:00.000Z"
          }
        }),
      /forbids self-elevation/
    );
    assert.equal(repo.getSigningKey("key-root-1"), null);

    const bootstrapped = await service.bootstrapTrustAnchor({
      authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      governanceAttestation: { approvers: ["actor:dean-1", "actor:dean-2"] },
      keySpec: {
        keyId: "key-root-1",
        ownerActorRef: "actor:pub-1",
        keyRole: KEY_ROLES.POLICY_PUBLICATION,
        scopeType: "institution",
        algorithm: "EdDSA",
        publicJwk: key1.publicJwk,
        validFrom: "2026-12-07T00:00:00.000Z",
        validUntil: "2027-12-07T00:00:00.000Z"
      }
    });
    assert.equal(bootstrapped.action, KEY_LIFECYCLE_ACTIONS.BOOTSTRAP_TRUST_ANCHOR);
    assert.equal(bootstrapped.result.status, KEY_STATUS.ACTIVE);

    const rotated = await service.rotateKey({
      authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      currentKeyId: "key-root-1",
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      replacementKey: {
        keyId: "key-root-2",
        ownerActorRef: "actor:pub-1",
        keyRole: KEY_ROLES.POLICY_PUBLICATION,
        scopeType: "institution",
        algorithm: "EdDSA",
        publicJwk: key2.publicJwk,
        validFrom: "2026-12-07T08:00:00.000Z",
        validUntil: "2027-12-07T00:00:00.000Z"
      }
    });
    assert.equal(rotated.result.previousKey.status, KEY_STATUS.ROTATED);
    assert.equal(rotated.result.activeKey.status, KEY_STATUS.ACTIVE);
  } finally {
    db.close();
  }
});

test("Finding 2 & 3: rotation is atomic on partial failure and transitions enforce optimistic state predicate", async () => {
  const { db, repo, t1Revision } = setupRepo();
  try {
    const k1 = await createEd25519KeyMaterial("k-1");
    const k2 = await createEd25519KeyMaterial("k-2");

    repo.registerSigningKey({
      keyId: "k-1",
      authorityRef: "auth:1",
      ownerActorRef: "actor:1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      scopeType: "tenant",
      tenantId: "t-1",
      expectedAuthorityRevision: currentTenantRevision(db, "t-1"),
      algorithm: "EdDSA",
      publicJwk: k1.publicJwk,
      validFrom: "2026-12-07T00:00:00.000Z",
      validUntil: "2027-12-07T00:00:00.000Z",
      actorRef: "actor:admin",
      occurredAt: "2026-12-07T01:00:00.000Z"
    });
    repo.transitionSigningKey({
      keyId: "k-1",
      tenantId: "t-1",
      expectedAuthorityRevision: currentTenantRevision(db, "t-1"),
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:admin",
      authorityRef: "auth:1",
      reason: "activate",
      occurredAt: "2026-12-07T01:05:00.000Z"
    });

    db.exec(`
      CREATE TEMP TRIGGER test_fail_key_rotation_event
      BEFORE INSERT ON authority_signing_key_events
      WHEN NEW.key_id = 'k-1' AND NEW.event_type = 'rotated'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated database audit write failure during rotation');
      END;
    `);
    try {
      assert.throws(
        () =>
          repo.rotateSigningKey({
            tenantId: "t-1",
            expectedAuthorityRevision: currentTenantRevision(db, "t-1"),
            currentKeyId: "k-1",
            replacementKey: {
              keyId: "k-2",
              ownerActorRef: "actor:1",
              keyRole: KEY_ROLES.POLICY_PUBLICATION,
              scopeType: "tenant",
              tenantId: "t-1",
              algorithm: "EdDSA",
              publicJwk: k2.publicJwk,
              validFrom: "2026-12-07T02:00:00.000Z",
              validUntil: "2027-12-07T00:00:00.000Z"
            },
            actorRef: "actor:admin",
            authorityRef: "auth:1",
            occurredAt: "2026-12-07T02:00:00.000Z"
          }),
        /Simulated database audit write failure during rotation/
      );
    } finally {
      db.exec("DROP TRIGGER IF EXISTS temp.test_fail_key_rotation_event;");
    }

    assert.equal(repo.getSigningKey("k-2"), null);
    assert.equal(repo.getSigningKey("k-1").status, KEY_STATUS.ACTIVE);
    assert.equal(repo.listKeyLifecycleEvents("k-1").length, 2);

    const jwkWithoutKid = { kty: k1.publicJwk.kty, crv: k1.publicJwk.crv, x: k1.publicJwk.x };
    assert.equal(computePublicJwkThumbprint(k1.publicJwk), computePublicJwkThumbprint(jwkWithoutKid));
  } finally {
    db.close();
  }
});

test("Finding 4 & 5: rejects substituted publication events, governance authority mismatch, and envelope metadata poisoning", async () => {
  const { db, repo, tenant1Revision } = setupRepo();
  try {
    const pubKey = await createEd25519KeyMaterial("pub-key-1");
    const appKey = await createEd25519KeyMaterial("app-key-1");

    repo.registerSigningKey({
      keyId: "pub-key-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:pub-1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      scopeType: "institution",
      tenantId: "tenant-1",
        expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: pubKey.publicJwk,
      validFrom: "2026-12-07T00:00:00.000Z",
      validUntil: "2027-12-07T00:00:00.000Z",
      actorRef: "actor:admin",
      occurredAt: "2026-12-07T01:00:00.000Z"
    });
    repo.transitionSigningKey({
      keyId: "pub-key-1",
      tenantId: "tenant-1",
        expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:admin",
      authorityRef: "auth:inst-1",
      reason: "activate pub key",
      occurredAt: "2026-12-07T01:01:00.000Z"
    });

    repo.registerSigningKey({
      keyId: "app-key-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:reviewer-1",
      keyRole: KEY_ROLES.POLICY_APPROVAL,
      scopeType: "institution",
      tenantId: "tenant-1",
        expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: appKey.publicJwk,
      validFrom: "2026-12-07T00:00:00.000Z",
      validUntil: "2027-12-07T00:00:00.000Z",
      actorRef: "actor:admin",
      occurredAt: "2026-12-07T01:00:00.000Z"
    });
    repo.transitionSigningKey({
      keyId: "app-key-1",
      tenantId: "tenant-1",
        expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:admin",
      authorityRef: "auth:inst-1",
      reason: "activate app key",
      occurredAt: "2026-12-07T01:01:00.000Z"
    });

    const signedPub1 = await signDetached({
      privateKey: pubKey.privateKey,
      kid: "pub-key-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:00:00.000Z",
      payload: {
        publication_event_ref: "pub-evt-1",
        policy_version_ref: "pol-ver-1",
        policy_set_ref: "pol-set-1",
        tenant_id: "tenant-1"
      }
    });

    const policySet = {
      policy_set_ref: "pol-set-1",
      tenant_id: "tenant-1",
      scope_type: "institution",
      institution_id: "inst-1",
      authority_ref: "auth:inst-1"
    };

    const substitutedCheck = await verifySignedPolicyPublication({
      publicationEnvelope: signedPub1,
      expectedPublicationEvent: {
        publication_event_ref: "pub-evt-2",
        policy_version_ref: "pol-ver-2",
        policy_set_ref: "pol-set-1",
        tenant_id: "tenant-1",
        authority_ref: "auth:inst-1"
      },
      policySet,
      keyRepository: repo,
      now: () => new Date("2026-12-07T03:00:00.000Z")
    });
    assert.equal(substitutedCheck.verified, false);
    assert.equal(substitutedCheck.reason, CRYPTO_TRUST_FAILURE.PUBLICATION_EVENT_MISMATCH);

    const wrongAuthorityApproval = await signDetached({
      privateKey: appKey.privateKey,
      kid: "app-key-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:00:00.000Z",
      payload: {
        approval_ref: "app-1",
        policy_version_ref: "pol-ver-1",
        decision: "approved",
        reviewer_actor_ref: "actor:reviewer-1"
      }
    });
    const wrongAuthResult = await verifySignedPolicyApprovals({
      approvalEnvelopes: [wrongAuthorityApproval],
      policySet: { ...policySet, authority_ref: "auth:other-inst" },
      policyVersion: { policy_version_ref: "pol-ver-1", created_by_actor_ref: "actor:author-1" },
      keyRepository: repo,
      now: () => new Date("2026-12-07T03:00:00.000Z")
    });
    assert.equal(wrongAuthResult.verified, false);
    assert.equal(wrongAuthResult.reason, CRYPTO_TRUST_FAILURE.GOVERNANCE_AUTHORITY_MISMATCH);

    assert.throws(
      () =>
        repo.recordSignedGovernanceEnvelope({
          envelopeRef: "env-poison",
          artifactType: "policy_publication",
          targetRef: "pub-evt-99",
          tenantId: "tenant-1",
          envelope: signedPub1,
          recordedAt: "2026-12-07T02:05:00.000Z"
        }),
      /does not match targetRef/
    );

    assert.throws(
      () =>
        repo.recordSignedGovernanceEnvelope({
          envelopeRef: "env-wrong-role",
          artifactType: "policy_approval",
          targetRef: "pub-evt-1",
          tenantId: "tenant-1",
          envelope: signedPub1,
          recordedAt: "2026-12-07T02:05:00.000Z"
        }),
      /cannot sign artifact type/
    );
  } finally {
    db.close();
  }
});

test("Commit-time authority fence: rejects key mutation when tenant authority revision advances after PEP evaluation before repository commit", async () => {
  const { db, repo, tenant1Revision } = setupRepo();
  try {
    const keyRace = await createEd25519KeyMaterial("key-race-1");
    let currentRevision = tenant1Revision;

    const service = createSigningKeyLifecycleService({
      keyRepository: repo,
      trustedClock: () => "2026-12-07T09:00:00.000Z",
      resolveTenantAuthorityRevision: async () => currentRevision,
      resolveTrustedContext: async ({ authenticatedIdentity, tenantId, institutionId }) => ({
        resolved: true,
        actor: { actor_ref: authenticatedIdentity.actor_ref, type: "person" },
        tenant: { tenant_id: tenantId },
        institution: institutionId ? { institution_id: institutionId } : null
      }),
      evaluatePolicy: async ({ operationContext }) => ({
        outcome: "PERMIT",
        operationContext
      }),
      enforceDecision: async ({ execute }) => {
        // Simulate a concurrent authority change occurring after PEP evaluation
        // and immediately before the protected repository transaction opens.
        db.prepare(
          "UPDATE tenant_authority_revisions SET revision = revision + 1, updated_at = ? WHERE tenant_id = ?"
        ).run("2026-12-07T09:00:00.500Z", "tenant-1");
        const value = await execute();
        return { status: ENFORCEMENT_STATUS.EXECUTED, executed: true, value };
      }
    });

    await assert.rejects(
      () =>
        service.enrollKey({
          authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorityRef: "auth:inst-1",
              keySpec: {
            keyId: "key-race-1",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            algorithm: "EdDSA",
            publicJwk: keyRace.publicJwk,
            validFrom: "2026-12-07T00:00:00.000Z",
            validUntil: "2027-12-07T00:00:00.000Z"
          }
        }),
      /Stale or invalid tenant authority revision/
    );

    // No key row or lifecycle audit event may be persisted on fence rejection.
    assert.equal(repo.getSigningKey("key-race-1"), null);
    assert.equal(repo.listKeyLifecycleEvents("key-race-1").length, 0);
  } finally {
    db.close();
  }
});

test("Cross-tenant and cross-scope rotation fence: rejects tenant, institution, platform-system scope, and key role changes without partial writes", async () => {
  const { db, repo, tenant1Revision, t1Revision } = setupRepo();
  try {
    const instOrig = await createEd25519KeyMaterial("key-inst-orig");
    const instReplBadTenant = await createEd25519KeyMaterial("key-inst-bad-tenant");
    const instReplBadInst = await createEd25519KeyMaterial("key-inst-bad-inst");
    const instReplBadRole = await createEd25519KeyMaterial("key-inst-bad-role");
      const instReplBadOwner = await createEd25519KeyMaterial("key-inst-bad-owner");
    const instReplServiceBypass = await createEd25519KeyMaterial("key-inst-svc-bypass");

    const platOrig = await createEd25519KeyMaterial("key-plat-orig");
    const platReplBadScope = await createEd25519KeyMaterial("key-plat-bad-scope");

    // Seed active institution-scoped key on tenant-1 / inst-1
    repo.registerSigningKey({
      keyId: "key-inst-orig",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:pub-1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      scopeType: "institution",
      tenantId: "tenant-1",
        expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: instOrig.publicJwk,
      validFrom: "2026-12-07T00:00:00.000Z",
      validUntil: "2027-12-07T00:00:00.000Z",
      actorRef: "actor:admin",
      occurredAt: "2026-12-07T01:00:00.000Z"
    });
    repo.transitionSigningKey({
      keyId: "key-inst-orig",
      tenantId: "tenant-1",
        expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:admin",
      authorityRef: "auth:inst-1",
      reason: "activate institution key",
      occurredAt: "2026-12-07T01:05:00.000Z"
    });

    // Seed active platform-scoped key on t-1 / platform_audit
    repo.registerSigningKey({
      keyId: "key-plat-orig",
      authorityRef: "auth:plat-1",
      ownerActorRef: "actor:plat-1",
      keyRole: KEY_ROLES.DECISION_AUTHORITY,
      scopeType: "platform_system",
      tenantId: "t-1",
      platformSystemScope: "platform_audit",
      expectedAuthorityRevision: currentTenantRevision(db, "t-1"),
      algorithm: "EdDSA",
      publicJwk: platOrig.publicJwk,
      validFrom: "2026-12-07T00:00:00.000Z",
      validUntil: "2027-12-07T00:00:00.000Z",
      actorRef: "actor:admin",
      occurredAt: "2026-12-07T01:00:00.000Z"
    });
    repo.transitionSigningKey({
      keyId: "key-plat-orig",
      tenantId: "t-1",
      expectedAuthorityRevision: currentTenantRevision(db, "t-1"),
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:admin",
      authorityRef: "auth:plat-1",
      reason: "activate platform key",
      occurredAt: "2026-12-07T01:05:00.000Z"
    });

    const assertRejectedRotationUnchanged = ({
      fn,
      expectedError,
      originalKeyId,
      rejectedKeyId,
      expectedOriginalEventCount
    }) => {
      assert.throws(fn, expectedError);
      assert.equal(repo.getSigningKey(rejectedKeyId), null);
      assert.equal(repo.listKeyLifecycleEvents(rejectedKeyId).length, 0);
      assert.equal(repo.getSigningKey(originalKeyId).status, KEY_STATUS.ACTIVE);
      assert.equal(repo.listKeyLifecycleEvents(originalKeyId).length, expectedOriginalEventCount);
    };

    // 1. Replacement key uses another tenant ID (direct repository call)
    assertRejectedRotationUnchanged({
      fn: () =>
        repo.rotateSigningKey({
          tenantId: "tenant-1",
            expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
              currentKeyId: "key-inst-orig",
          replacementKey: {
            keyId: "key-inst-bad-tenant",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            tenantId: "t-1",
            institutionId: "inst-1",
            algorithm: "EdDSA",
            publicJwk: instReplBadTenant.publicJwk,
            validFrom: "2026-12-07T02:00:00.000Z",
            validUntil: "2027-12-07T02:00:00.000Z"
          },
          actorRef: "actor:admin",
          authorityRef: "auth:inst-1",
          occurredAt: "2026-12-07T02:00:00.000Z"
        }),
      expectedError: /Replacement signing key must belong to the fenced tenant/,
      originalKeyId: "key-inst-orig",
      rejectedKeyId: "key-inst-bad-tenant",
      expectedOriginalEventCount: 2
    });

    // 2. Replacement key uses a different institution (direct repository call)
    assertRejectedRotationUnchanged({
      fn: () =>
        repo.rotateSigningKey({
          tenantId: "tenant-1",
            expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
              currentKeyId: "key-inst-orig",
          replacementKey: {
            keyId: "key-inst-bad-inst",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            tenantId: "tenant-1",
            institutionId: "inst-2",
            algorithm: "EdDSA",
            publicJwk: instReplBadInst.publicJwk,
            validFrom: "2026-12-07T02:00:00.000Z",
            validUntil: "2027-12-07T02:00:00.000Z"
          },
          actorRef: "actor:admin",
          authorityRef: "auth:inst-1",
          occurredAt: "2026-12-07T02:00:00.000Z"
        }),
      expectedError: /Replacement signing key must preserve the existing institution scope/,
      originalKeyId: "key-inst-orig",
      rejectedKeyId: "key-inst-bad-inst",
      expectedOriginalEventCount: 2
    });

    // 3. Replacement key uses a different platform-system scope (direct repository call)
    assertRejectedRotationUnchanged({
      fn: () =>
        repo.rotateSigningKey({
          tenantId: "t-1",
          expectedAuthorityRevision: currentTenantRevision(db, "t-1"),
          currentKeyId: "key-plat-orig",
          replacementKey: {
            keyId: "key-plat-bad-scope",
            ownerActorRef: "actor:plat-1",
            keyRole: KEY_ROLES.DECISION_AUTHORITY,
            scopeType: "platform_system",
            tenantId: "t-1",
            platformSystemScope: "platform_billing",
            algorithm: "EdDSA",
            publicJwk: platReplBadScope.publicJwk,
            validFrom: "2026-12-07T02:00:00.000Z",
            validUntil: "2027-12-07T02:00:00.000Z"
          },
          actorRef: "actor:admin",
          authorityRef: "auth:plat-1",
          occurredAt: "2026-12-07T02:00:00.000Z"
        }),
      expectedError: /Replacement signing key must preserve the existing platform-system scope/,
      originalKeyId: "key-plat-orig",
      rejectedKeyId: "key-plat-bad-scope",
      expectedOriginalEventCount: 2
    });

    // 4. Replacement key changes its key role (direct repository call)
    assertRejectedRotationUnchanged({
      fn: () =>
        repo.rotateSigningKey({
          tenantId: "tenant-1",
            expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
              currentKeyId: "key-inst-orig",
          replacementKey: {
            keyId: "key-inst-bad-role",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_APPROVAL,
            scopeType: "institution",
            tenantId: "tenant-1",
            institutionId: "inst-1",
            algorithm: "EdDSA",
            publicJwk: instReplBadRole.publicJwk,
            validFrom: "2026-12-07T02:00:00.000Z",
            validUntil: "2027-12-07T02:00:00.000Z"
          },
          actorRef: "actor:admin",
          authorityRef: "auth:inst-1",
          occurredAt: "2026-12-07T02:00:00.000Z"
        }),
      expectedError: /Replacement signing key must preserve the existing key role/,
      originalKeyId: "key-inst-orig",
      rejectedKeyId: "key-inst-bad-role",
      expectedOriginalEventCount: 2
    });

      // 4b. Replacement key attempts to substitute ownerActorRef (direct repository call)
      assertRejectedRotationUnchanged({
        fn: () =>
          repo.rotateSigningKey({
            tenantId: "tenant-1",
            expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
            currentKeyId: "key-inst-orig",
            replacementKey: {
              keyId: "key-inst-bad-owner",
              ownerActorRef: "actor:other-owner",
              keyRole: KEY_ROLES.POLICY_PUBLICATION,
              scopeType: "institution",
              tenantId: "tenant-1",
              institutionId: "inst-1",
              algorithm: "EdDSA",
              publicJwk: instReplBadOwner.publicJwk,
              validFrom: "2026-12-07T02:00:00.000Z",
              validUntil: "2027-12-07T02:00:00.000Z"
            },
            actorRef: "actor:admin",
            authorityRef: "auth:inst-1",
            occurredAt: "2026-12-07T02:00:00.000Z"
          }),
        expectedError: /Replacement signing key must preserve the existing key owner/,
        originalKeyId: "key-inst-orig",
        rejectedKeyId: "key-inst-bad-owner",
        expectedOriginalEventCount: 2
      });

    // 5. Service boundary cannot rotate into a different institution or role either
    const service = createSigningKeyLifecycleService({
      keyRepository: repo,
      trustedClock: () => "2026-12-07T09:30:00.000Z",
      resolveTenantAuthorityRevision: async () => currentTenantRevision(db, "tenant-1"),
      resolveTrustedContext: async ({ authenticatedIdentity, tenantId, institutionId }) => ({
        resolved: true,
        actor: { actor_ref: authenticatedIdentity.actor_ref, type: "person" },
        tenant: { tenant_id: tenantId },
        institution: institutionId ? { institution_id: institutionId } : null
      }),
      evaluatePolicy: async ({ operationContext }) => ({
        outcome: "PERMIT",
        operationContext
      }),
      enforceDecision: async ({ execute }) => {
        const value = await execute();
        return { status: ENFORCEMENT_STATUS.EXECUTED, executed: true, value };
      }
    });

    // 5a. Service boundary rejects a replacement key that attempts to change keyRole
    await assert.rejects(
      () =>
        service.rotateKey({
          authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
          tenantId: "tenant-1",
            expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
          institutionId: "inst-1",
          authorityRef: "auth:inst-1",
          currentKeyId: "key-inst-orig",
              replacementKey: {
            keyId: "key-inst-svc-bypass",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_APPROVAL,
            scopeType: "institution",
            institutionId: "inst-1",
            algorithm: "EdDSA",
            publicJwk: instReplServiceBypass.publicJwk,
            validFrom: "2026-12-07T02:00:00.000Z",
            validUntil: "2027-12-07T02:00:00.000Z"
          }
        }),
      /Replacement signing key must preserve the existing key role/
    );

    // 5b. Service boundary rejects cross-institution rotation when invoked under inst-2
    await assert.rejects(
      () =>
        service.rotateKey({
          authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
          tenantId: "tenant-1",
            expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
          institutionId: "inst-2",
          authorityRef: "auth:inst-1",
          currentKeyId: "key-inst-orig",
              replacementKey: {
            keyId: "key-inst-svc-bypass",
            ownerActorRef: "actor:pub-1",
            keyRole: KEY_ROLES.POLICY_PUBLICATION,
            scopeType: "institution",
            institutionId: "inst-2",
            algorithm: "EdDSA",
            publicJwk: instReplServiceBypass.publicJwk,
            validFrom: "2026-12-07T02:00:00.000Z",
            validUntil: "2027-12-07T02:00:00.000Z"
          }
        }),
      /Replacement signing key must preserve the existing institution scope/
    );

      // 5c. Service boundary rejects a replacement key that attempts to change ownerActorRef
      await assert.rejects(
        () =>
          service.rotateKey({
            authenticatedIdentity: { verified: true, actor_ref: "actor:security-officer" },
            tenantId: "tenant-1",
            institutionId: "inst-1",
            authorityRef: "auth:inst-1",
            currentKeyId: "key-inst-orig",
            expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
            replacementKey: {
              keyId: "key-inst-svc-bypass",
              ownerActorRef: "actor:other-owner",
              keyRole: KEY_ROLES.POLICY_PUBLICATION,
              scopeType: "institution",
              institutionId: "inst-1",
              algorithm: "EdDSA",
              publicJwk: instReplServiceBypass.publicJwk,
              validFrom: "2026-12-07T02:00:00.000Z",
              validUntil: "2027-12-07T02:00:00.000Z"
            }
          }),
        /Replacement signing key must preserve the existing key owner/
      );

    assert.equal(repo.getSigningKey("key-inst-svc-bypass"), null);
    assert.equal(repo.listKeyLifecycleEvents("key-inst-svc-bypass").length, 0);
    assert.equal(repo.getSigningKey("key-inst-orig").status, KEY_STATUS.ACTIVE);
    assert.equal(repo.listKeyLifecycleEvents("key-inst-orig").length, 2);
  } finally {
    db.close();
  }
});

test("Migration 17: governance_signed_envelopes insertion advances only target tenant revision, ignores rejected inserts, and remains append-only", async () => {
  const { db, repo } = setupRepo();
  try {
    const pubKey = await createEd25519KeyMaterial("key-env-rev-1");
    repo.registerSigningKey({
      keyId: "key-env-rev-1",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:pub-1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      scopeType: "institution",
      algorithm: "EdDSA",
      publicJwk: pubKey.publicJwk,
      validFrom: "2026-12-07T00:00:00.000Z",
      validUntil: "2027-12-07T00:00:00.000Z",
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      actorRef: "actor:admin",
      occurredAt: "2026-12-07T01:00:00.000Z"
    });

    const beforeTenant1 = currentTenantRevision(db, "tenant-1");
    const beforeOtherTenant = currentTenantRevision(db, "t-1");

    const signedPub = await signDetached({
      privateKey: pubKey.privateKey,
      kid: "key-env-rev-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:00:00.000Z",
      payload: {
        publication_event_ref: "pub-evt-rev-1",
        policy_version_ref: "pol-ver-rev-1",
        policy_set_ref: "pol-set-rev-1",
        tenant_id: "tenant-1"
      }
    });

    // 1. Recording a valid envelope increases the target tenant revision by exactly 1
    repo.recordSignedGovernanceEnvelope({
      envelopeRef: "env-rev-1",
      artifactType: "policy_publication",
      targetRef: "pub-evt-rev-1",
      tenantId: "tenant-1",
      envelope: signedPub,
      recordedAt: "2026-12-07T02:01:00.000Z"
    });

    const afterInsertTenant1 = currentTenantRevision(db, "tenant-1");
    const afterInsertOtherTenant = currentTenantRevision(db, "t-1");
    assert.equal(afterInsertTenant1, beforeTenant1 + 1);
    // 2. Another tenant revision remains unchanged
    assert.equal(afterInsertOtherTenant, beforeOtherTenant);

    // 3. A rejected envelope insertion does not change either tenant revision
    assert.throws(
      () =>
        repo.recordSignedGovernanceEnvelope({
          envelopeRef: "env-rev-rejected",
          artifactType: "policy_publication",
          targetRef: "pub-evt-mismatched",
          tenantId: "tenant-1",
          envelope: signedPub,
          recordedAt: "2026-12-07T02:02:00.000Z"
        }),
      /does not match targetRef/
    );
    assert.equal(currentTenantRevision(db, "tenant-1"), afterInsertTenant1);
    assert.equal(currentTenantRevision(db, "t-1"), beforeOtherTenant);

    // 4. Attempted update or deletion remains blocked, with original envelope preserved
    assert.throws(
      () =>
        db.prepare(
          "UPDATE governance_signed_envelopes SET envelope_json = ? WHERE envelope_ref = ?"
        ).run("{}", "env-rev-1"),
      /governance signed envelopes are append-only/
    );
    assert.throws(
      () =>
        db.prepare(
          "DELETE FROM governance_signed_envelopes WHERE envelope_ref = ?"
        ).run("env-rev-1"),
      /governance signed envelopes are append-only/
    );

    const preserved = repo.getSignedGovernanceEnvelope({
      tenantId: "tenant-1",
      artifactType: "policy_publication",
      targetRef: "pub-evt-rev-1"
    });
    assert.equal(preserved.envelope_ref, "env-rev-1");
    assert.equal(preserved.key_id, "key-env-rev-1");
    assert.equal(currentTenantRevision(db, "tenant-1"), afterInsertTenant1);
  } finally {
    db.close();
  }
});
