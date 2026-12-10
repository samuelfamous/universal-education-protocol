import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, CompactSign } from "jose";
import canonicalize from "canonicalize";
import { openSqliteDatabase } from "../../src/persistence/sqlite-connection.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import {
  createSqliteKeyLifecycleRepository,
  KEY_ROLES
} from "../../src/persistence/sqlite-key-lifecycle.mjs";
import {
  createGovernanceEnvelopeAuthoringService,
  GOVERNANCE_ENVELOPE_ACTIONS
} from "../../src/security/governance-envelope-authoring-service.mjs";
import { ENFORCEMENT_STATUS } from "../../src/authorization/policy-enforcement-point.mjs";
import { getProductionProvenance, PROVENANCE_KIND } from "../../src/security/production-provenance.mjs";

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
  const row = database.prepare(
    "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
  ).get(tenantId);
  if (!row) throw new Error(`Missing tenant revision: ${tenantId}`);
  return row.revision;
}

function registerAndActivateKey({ db, repo, keyId, tenantId, institutionId, authorityRef, ownerActorRef, keyRole, publicJwk }) {
  repo.registerSigningKey({
    keyId,
    tenantId,
    institutionId,
    authorityRef,
    ownerActorRef,
    keyRole,
    scopeType: "institution",
    algorithm: "EdDSA",
    publicJwk,
    validFrom: "2026-12-07T00:00:00.000Z",
    validUntil: "2027-12-07T00:00:00.000Z",
    expectedAuthorityRevision: currentTenantRevision(db, tenantId),
    actorRef: "actor:admin",
    occurredAt: "2026-12-07T01:00:00.000Z"
  });
  repo.transitionSigningKey({
    keyId,
    tenantId,
    targetStatus: "active",
    actorRef: "actor:admin",
    authorityRef,
    reason: "Activate signing key",
    occurredAt: "2026-12-07T01:05:00.000Z",
    expectedAuthorityRevision: currentTenantRevision(db, tenantId)
  });
}

function setupEnvironment() {
  const db = openSqliteDatabase({ driver: "sqlite", databasePath: ":memory:", busyTimeoutMs: 5000 });
  runSqliteMigrations(db, SQLITE_MIGRATIONS);

  db.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
  ).run("tenant-1", "Tenant One", "2026-12-07T00:00:00.000Z", "2026-12-07T00:00:00.000Z");
  db.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
  ).run("tenant-2", "Tenant Two", "2026-12-07T00:00:00.000Z", "2026-12-07T00:00:00.000Z");

  const repo = createSqliteKeyLifecycleRepository(db);
  return { db, repo };
}

function buildAuthoringService({ db, repo, allowPolicy = true }) {
  return createGovernanceEnvelopeAuthoringService({
    keyRepository: repo,
    trustedClock: () => "2026-12-07T03:00:00.000Z",
    resolveTenantAuthorityRevision: async (tenantId) => currentTenantRevision(db, tenantId),
    resolveTrustedContext: async ({ authenticatedIdentity, tenantId, institutionId, platformSystemScope }) => ({
      resolved: true,
      actor: { actor_ref: authenticatedIdentity.actor_ref, type: "person" },
      tenant: { tenant_id: tenantId },
      institution: institutionId ? { institution_id: institutionId } : null,
      platformSystemScope
    }),
    evaluatePolicy: async ({ trustedContext, operationContext }) => ({
      outcome: allowPolicy && trustedContext.actor.actor_ref === "actor:gov-author" ? "PERMIT" : "DENY",
      operationContext
    }),
    enforceDecision: async ({ decisionEvidence, execute }) => {
      if (decisionEvidence.outcome !== "PERMIT") {
        return { status: ENFORCEMENT_STATUS.DENIED, reason: "policy_denied", executed: false };
      }
      const value = await execute();
      return { status: ENFORCEMENT_STATUS.EXECUTED, executed: true, value };
    }
  });
}

test("Task 18.1: governance envelope authoring service verifies signature, key status, scope, policy, and advances revision on commit", async () => {
  const { db, repo } = setupEnvironment();
  try {
    const pubKey = await createEd25519KeyMaterial("key-pub-auth-1");
    registerAndActivateKey({
      db,
      repo,
      keyId: "key-pub-auth-1",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:publisher-1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      publicJwk: pubKey.publicJwk
    });

    const authoringService = buildAuthoringService({ db, repo });
    const provenance = getProductionProvenance(authoringService);
    assert.equal(provenance.kind, PROVENANCE_KIND.GOVERNANCE_ENVELOPE_AUTHORING_SERVICE);
    assert.equal(GOVERNANCE_ENVELOPE_ACTIONS.RECORD, "governance.envelope.record");

    const validEnvelope = await signDetached({
      privateKey: pubKey.privateKey,
      kid: "key-pub-auth-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:30:00.000Z",
      payload: {
        publication_event_ref: "pub-evt-auth-1",
        policy_version_ref: "pol-ver-1",
        policy_set_ref: "pol-set-1",
        tenant_id: "tenant-1"
      }
    });

    const beforeRev = currentTenantRevision(db, "tenant-1");
    const beforeTenant2Rev = currentTenantRevision(db, "tenant-2");

    const persisted = await authoringService.recordGovernanceEnvelope({
      authenticatedIdentity: { verified: true, actor_ref: "actor:gov-author" },
      envelopeRef: "env-auth-1",
      artifactType: "policy_publication",
      targetRef: "pub-evt-auth-1",
      tenantId: "tenant-1",
      scopeType: "institution",
      institutionId: "inst-1",
      expectedAuthorityRef: "auth:inst-1",
      expectedAuthorityRevision: beforeRev,
      envelope: validEnvelope
    });

    assert.equal(persisted.envelope_ref, "env-auth-1");
    assert.equal(persisted.key_id, "key-pub-auth-1");
    assert.equal(currentTenantRevision(db, "tenant-1"), beforeRev + 1);
    assert.equal(currentTenantRevision(db, "tenant-2"), beforeTenant2Rev);
  } finally {
    db.close();
  }
});

test("Task 18.1 adversarial: rejects unauthenticated callers, policy denials, tampered signatures, wrong scope/role, and non-active keys before persistence", async () => {
  const { db, repo } = setupEnvironment();
  try {
    const pubKey = await createEd25519KeyMaterial("key-pub-adv-1");
    const appKey = await createEd25519KeyMaterial("key-app-adv-1");
    const suspKey = await createEd25519KeyMaterial("key-pub-susp-1");

    registerAndActivateKey({
      db,
      repo,
      keyId: "key-pub-adv-1",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:publisher-1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      publicJwk: pubKey.publicJwk
    });

    registerAndActivateKey({
      db,
      repo,
      keyId: "key-app-adv-1",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:approver-1",
      keyRole: KEY_ROLES.POLICY_APPROVAL,
      publicJwk: appKey.publicJwk
    });

    registerAndActivateKey({
      db,
      repo,
      keyId: "key-pub-susp-1",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:publisher-2",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      publicJwk: suspKey.publicJwk
    });

    repo.transitionSigningKey({
      keyId: "key-pub-susp-1",
      tenantId: "tenant-1",
      targetStatus: "suspended",
      actorRef: "actor:admin",
      authorityRef: "auth:inst-1",
      reason: "Routine suspension check",
      occurredAt: "2026-12-07T01:30:00.000Z",
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1")
    });

    const authoringService = buildAuthoringService({ db, repo });
    const baselineRev = currentTenantRevision(db, "tenant-1");

    const validPubEnvelope = await signDetached({
      privateKey: pubKey.privateKey,
      kid: "key-pub-adv-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:30:00.000Z",
      payload: {
        publication_event_ref: "pub-evt-adv-1",
        policy_version_ref: "pol-ver-1",
        policy_set_ref: "pol-set-1",
        tenant_id: "tenant-1"
      }
    });

    // 1. Unauthenticated caller rejected
    await assert.rejects(
      () =>
        authoringService.recordGovernanceEnvelope({
          authenticatedIdentity: { verified: false, actor_ref: "actor:gov-author" },
          envelopeRef: "env-unauth",
          artifactType: "policy_publication",
          targetRef: "pub-evt-adv-1",
          tenantId: "tenant-1",
          scopeType: "institution",
          institutionId: "inst-1",
          expectedAuthorityRevision: baselineRev,
          envelope: validPubEnvelope
        }),
      /Unauthenticated caller/
    );

    // 2. Policy denial rejected
    await assert.rejects(
      () =>
        authoringService.recordGovernanceEnvelope({
          authenticatedIdentity: { verified: true, actor_ref: "actor:unauthorized-user" },
          envelopeRef: "env-denied",
          artifactType: "policy_publication",
          targetRef: "pub-evt-adv-1",
          tenantId: "tenant-1",
          scopeType: "institution",
          institutionId: "inst-1",
          expectedAuthorityRevision: baselineRev,
          envelope: validPubEnvelope
        }),
      /policy_denied/
    );

    // 3. Tampered payload signature rejected
    const tamperedEnvelope = {
      ...validPubEnvelope,
      payload: {
        ...validPubEnvelope.payload,
        policy_version_ref: "pol-ver-tampered"
      }
    };
    await assert.rejects(
      () =>
        authoringService.recordGovernanceEnvelope({
          authenticatedIdentity: { verified: true, actor_ref: "actor:gov-author" },
          envelopeRef: "env-tampered",
          artifactType: "policy_publication",
          targetRef: "pub-evt-adv-1",
          tenantId: "tenant-1",
          scopeType: "institution",
          institutionId: "inst-1",
          expectedAuthorityRevision: baselineRev,
          envelope: tamperedEnvelope
        }),
      /signature_verification_failed/
    );

    // 4. Wrong institution scope rejected
    await assert.rejects(
      () =>
        authoringService.recordGovernanceEnvelope({
          authenticatedIdentity: { verified: true, actor_ref: "actor:gov-author" },
          envelopeRef: "env-wrong-inst",
          artifactType: "policy_publication",
          targetRef: "pub-evt-adv-1",
          tenantId: "tenant-1",
          scopeType: "institution",
          institutionId: "inst-other",
          expectedAuthorityRevision: baselineRev,
          envelope: validPubEnvelope
        }),
      /key_scope_mismatch/
    );

    // 5. Wrong key role rejected
    const wrongRoleEnvelope = await signDetached({
      privateKey: appKey.privateKey,
      kid: "key-app-adv-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:30:00.000Z",
      payload: {
        publication_event_ref: "pub-evt-adv-1",
        policy_version_ref: "pol-ver-1",
        policy_set_ref: "pol-set-1",
        tenant_id: "tenant-1"
      }
    });
    await assert.rejects(
      () =>
        authoringService.recordGovernanceEnvelope({
          authenticatedIdentity: { verified: true, actor_ref: "actor:gov-author" },
          envelopeRef: "env-wrong-role",
          artifactType: "policy_publication",
          targetRef: "pub-evt-adv-1",
          tenantId: "tenant-1",
          scopeType: "institution",
          institutionId: "inst-1",
          expectedAuthorityRevision: baselineRev,
          envelope: wrongRoleEnvelope
        }),
      /key_role_mismatch/
    );

    // 6. Suspended signing key rejected
    const suspendedKeyEnvelope = await signDetached({
      privateKey: suspKey.privateKey,
      kid: "key-pub-susp-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:30:00.000Z",
      payload: {
        publication_event_ref: "pub-evt-adv-1",
        policy_version_ref: "pol-ver-1",
        policy_set_ref: "pol-set-1",
        tenant_id: "tenant-1"
      }
    });
    await assert.rejects(
      () =>
        authoringService.recordGovernanceEnvelope({
          authenticatedIdentity: { verified: true, actor_ref: "actor:gov-author" },
          envelopeRef: "env-suspended-key",
          artifactType: "policy_publication",
          targetRef: "pub-evt-adv-1",
          tenantId: "tenant-1",
          scopeType: "institution",
          institutionId: "inst-1",
          expectedAuthorityRevision: baselineRev,
          envelope: suspendedKeyEnvelope
        }),
      /key_suspended/
    );

    assert.equal(
      repo.getSignedGovernanceEnvelope({
        tenantId: "tenant-1",
        artifactType: "policy_publication",
        targetRef: "pub-evt-adv-1"
      }),
      null
    );
    assert.equal(currentTenantRevision(db, "tenant-1"), baselineRev);
  } finally {
    db.close();
  }
});

test("Task 18.1 TOCTOU fence: rejects persistence when signing key is revoked after cryptographic verification and before SQLite commit", async () => {
  const { db, repo } = setupEnvironment();
  try {
    const pubKey = await createEd25519KeyMaterial("key-pub-toctou-1");
    registerAndActivateKey({
      db,
      repo,
      keyId: "key-pub-toctou-1",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorityRef: "auth:inst-1",
      ownerActorRef: "actor:publisher-1",
      keyRole: KEY_ROLES.POLICY_PUBLICATION,
      publicJwk: pubKey.publicJwk
    });

    const validEnvelope = await signDetached({
      privateKey: pubKey.privateKey,
      kid: "key-pub-toctou-1",
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-07T02:30:00.000Z",
      payload: {
        publication_event_ref: "pub-evt-toctou-1",
        policy_version_ref: "pol-ver-1",
        policy_set_ref: "pol-set-1",
        tenant_id: "tenant-1"
      }
    });

    const staleRevisionBeforeRace = currentTenantRevision(db, "tenant-1");

    // Simulate a concurrent revocation occurring AFTER verifySignedArtifact completes
    // and right BEFORE recordSignedGovernanceEnvelope enters BEGIN IMMEDIATE.
    const racingRepoProxy = {
      getSigningKey: (kid) => repo.getSigningKey(kid),
      recordSignedGovernanceEnvelope: (args) => {
        repo.transitionSigningKey({
          keyId: "key-pub-toctou-1",
          tenantId: "tenant-1",
          targetStatus: "revoked",
          actorRef: "actor:security-officer",
          authorityRef: "auth:inst-1",
          reason: "Emergency key compromise right before persistence commit",
          occurredAt: "2026-12-07T02:59:59.000Z",
          expectedAuthorityRevision: currentTenantRevision(db, "tenant-1")
        });
        return repo.recordSignedGovernanceEnvelope(args);
      }
    };

    const racingService = buildAuthoringService({ db, repo: racingRepoProxy });

    await assert.rejects(
      () =>
        racingService.recordGovernanceEnvelope({
          authenticatedIdentity: { verified: true, actor_ref: "actor:gov-author" },
          envelopeRef: "env-toctou-1",
          artifactType: "policy_publication",
          targetRef: "pub-evt-toctou-1",
          tenantId: "tenant-1",
          scopeType: "institution",
          institutionId: "inst-1",
          expectedAuthorityRef: "auth:inst-1",
          expectedAuthorityRevision: staleRevisionBeforeRace,
          envelope: validEnvelope
        }),
      /Stale or invalid tenant authority revision/
    );

    assert.equal(
      repo.getSignedGovernanceEnvelope({
        tenantId: "tenant-1",
        artifactType: "policy_publication",
        targetRef: "pub-evt-toctou-1"
      }),
      null
    );
  } finally {
    db.close();
  }
});
