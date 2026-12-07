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

function setupRepo() {
  const db = openSqliteDatabase({ driver: "sqlite", databasePath: ":memory:", busyTimeoutMs: 5000 });
  runSqliteMigrations(db, SQLITE_MIGRATIONS);
  return { db, repo: createSqliteKeyLifecycleRepository(db) };
}

test("Finding 1 & Trust-Anchor Bootstrap: rejects unauthorized actors, stale revisions, and self-elevation, while permitting governed lifecycle operations", async () => {
  const { db, repo } = setupRepo();
  try {
    let currentRevision = 4;
    const key1 = await createEd25519KeyMaterial("key-root-1");
    const key2 = await createEd25519KeyMaterial("key-root-2");

    const service = createSigningKeyLifecycleService({
      keyRepository: repo,
      trustedClock: () => "2026-12-07T08:00:00.000Z",
      resolveTenantAuthorityRevision: async () => currentRevision,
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
      expectedAuthorityRevision: 4,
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
      expectedAuthorityRevision: 4,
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
  const { db, repo } = setupRepo();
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
      algorithm: "EdDSA",
      publicJwk: k1.publicJwk,
      validFrom: "2026-12-07T00:00:00.000Z",
      validUntil: "2027-12-07T00:00:00.000Z",
      actorRef: "actor:admin",
      occurredAt: "2026-12-07T01:00:00.000Z"
    });
    repo.transitionSigningKey({
      keyId: "k-1",
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:admin",
      authorityRef: "auth:1",
      reason: "activate",
      occurredAt: "2026-12-07T01:05:00.000Z"
    });

    assert.throws(
      () =>
        repo.rotateSigningKey({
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
          occurredAt: "2026-12-07T02:00:00.000Z",
          beforeCommitHook: () => {
            throw new Error("Simulated mid-rotation power loss");
          }
        }),
      /Simulated mid-rotation power loss/
    );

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
  const { db, repo } = setupRepo();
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
