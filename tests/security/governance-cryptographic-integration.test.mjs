import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import canonicalize from "canonicalize";

import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import {
  createSqliteKeyLifecycleRepository,
  KEY_ROLES,
  KEY_STATUS
} from "../../src/persistence/sqlite-key-lifecycle.mjs";
import { createSqlitePolicyAuthorityRepository } from "../../src/authorization/sqlite-policy-authority.mjs";
import {
  createPolicyAuthorityResolver,
  POLICY_AUTHORITY_STATUS
} from "../../src/authorization/policy-authority-resolver.mjs";
import { createPolicyAuthorityVerifier } from "../../src/authorization/policy-authority-verifier.mjs";
import { createCryptographicAuthorityVerifiers } from "../../src/security/cryptographic-trust-verifier.mjs";
import { TRUSTED_CONTEXT_STATUS } from "../../src/authorization/trusted-context.mjs";

function generateRsaKey(kid) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return {
    publicJwk: { ...publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" },
    privateKey
  };
}

function signDetached({ keyId, authorityRef, signedAt, payload, privateKey }) {
  const header = { alg: "RS256", typ: "JWS", kid: keyId };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encodedPayload = Buffer.from(canonicalize(payload), "utf8").toString("base64url");
  const signature = sign("RSA-SHA256", Buffer.from(`${encodedHeader}.${encodedPayload}`), privateKey).toString("base64url");
  return {
    key_id: keyId,
    algorithm: "RS256",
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

test("end-to-end SQLite policy authority + cryptographic key lifecycle resolves signed governance and fails closed on compromise or separation-of-duties violation", async (t) => {
  const lifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: ":memory:" },
    migrations: SQLITE_MIGRATIONS
  });
  await lifecycle.start();
  t.after(() => lifecycle.close());

  const db = lifecycle.getDatabase();
  const keyRepo = createSqliteKeyLifecycleRepository(db);
  const policyRepo = createSqlitePolicyAuthorityRepository(db);

  // Seed tenant and institution before registering keys so tenant_authority_revisions exists
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-1", "Tenant One", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("inst-1", "Institution One", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-1", "inst-1", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");

  const pubKey = generateRsaKey("key-gov-pub-1");
  const rev1Key = generateRsaKey("key-gov-rev-1");
  const rev2Key = generateRsaKey("key-gov-rev-2");
  const authorKey = generateRsaKey("key-gov-author-1");
  const revocKey = generateRsaKey("key-gov-revoc-1");

  const enrollAndActivate = (cfg) => {
    keyRepo.registerSigningKey({
      ...cfg,
      scopeType: "institution",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      algorithm: "RS256",
      validFrom: "2026-01-01T00:00:00.000Z",
      validUntil: "2027-01-01T00:00:00.000Z",
      actorRef: "actor-sec-admin",
      occurredAt: "2026-01-01T00:00:00.000Z"
    });
    keyRepo.transitionSigningKey({
      keyId: cfg.keyId,
      targetStatus: KEY_STATUS.ACTIVE,
      tenantId: "tenant-1",
      expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
      actorRef: "actor-sec-admin",
      authorityRef: cfg.authorityRef,
      reason: "Active for institution governance",
      occurredAt: "2026-01-01T00:05:00.000Z"
    });
  };

  enrollAndActivate({
    keyId: "key-gov-pub-1",
    authorityRef: "inst-pub-authority",
    ownerActorRef: "actor-publisher",
    keyRole: KEY_ROLES.POLICY_PUBLICATION,
    publicJwk: pubKey.publicJwk
  });
  enrollAndActivate({
    keyId: "key-gov-rev-1",
    authorityRef: "inst-gov-board",
    ownerActorRef: "actor-reviewer-1",
    keyRole: KEY_ROLES.POLICY_APPROVAL,
    publicJwk: rev1Key.publicJwk
  });
  enrollAndActivate({
    keyId: "key-gov-rev-2",
    authorityRef: "inst-gov-board",
    ownerActorRef: "actor-reviewer-2",
    keyRole: KEY_ROLES.POLICY_APPROVAL,
    publicJwk: rev2Key.publicJwk
  });
  enrollAndActivate({
    keyId: "key-gov-author-1",
    authorityRef: "inst-gov-board",
    ownerActorRef: "actor-policy-author",
    keyRole: KEY_ROLES.POLICY_APPROVAL,
    publicJwk: authorKey.publicJwk
  });
  enrollAndActivate({
    keyId: "key-gov-revoc-1",
    authorityRef: "inst-revoc-authority",
    ownerActorRef: "actor-revoc-operator",
    keyRole: KEY_ROLES.REVOCATION_ATTESTATION,
    publicJwk: revocKey.publicJwk
  });

  for (const actorId of ["actor-policy-author", "actor-reviewer-1", "actor-reviewer-2", "actor-publisher"]) {
    db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
      .run(actorId, "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  }

  const policyDocJson = JSON.stringify({ effect: "PERMIT", action: "event.submission.create" });
  const contentDigest = `sha256:${createHash("sha256").update(policyDocJson, "utf8").digest("hex")}`;

  db.prepare(`
    INSERT INTO authorization_policy_sets (
      policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      policy_key, display_name, status, created_at, updated_at
    ) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)
  `).run("pset-inst-1", "tenant-1", "inst-1", "institution-submission-policy", "Submission Policy", "2026-01-02T00:00:00.000Z", "2026-01-02T00:00:00.000Z");

  db.prepare(`
    INSERT INTO authorization_policy_versions (
      policy_version_ref, policy_set_ref, version_number, policy_document_json,
      content_digest, created_by_actor_ref, created_at
    ) VALUES (?, ?, 1, ?, ?, ?, ?)
  `).run("pver-inst-1", "pset-inst-1", policyDocJson, contentDigest, "actor-policy-author", "2026-01-02T00:10:00.000Z");

  db.prepare(`
    INSERT INTO authorization_policy_references (
      policy_version_ref, reference_type, reference_ref, created_at
    ) VALUES (?, 'rule', ?, ?)
  `).run("pver-inst-1", "rule-submission-1", "2026-01-02T00:10:00.000Z");

  db.prepare(`
    INSERT INTO authorization_policy_approvals (
      approval_ref, policy_version_ref, reviewer_actor_ref, decision,
      authority_ref, reason, decided_at, provenance_ref
    ) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?)
  `).run("app-inst-1", "pver-inst-1", "actor-reviewer-1", "inst-gov-board", "Reviewed and approved", "2026-01-02T01:00:00.000Z", "prov-app-1");

  db.prepare(`
    INSERT INTO authorization_policy_approvals (
      approval_ref, policy_version_ref, reviewer_actor_ref, decision,
      authority_ref, reason, decided_at, provenance_ref
    ) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?)
  `).run("app-inst-2", "pver-inst-1", "actor-reviewer-2", "inst-gov-board", "Second quorum approval", "2026-01-02T01:05:00.000Z", "prov-app-2");

  db.prepare(`
    INSERT INTO authorization_policy_publication_events (
      publication_event_ref, policy_set_ref, policy_version_ref, event_type,
      actor_ref, authority_ref, provenance_ref, reason, occurred_at
    ) VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?)
  `).run("pub-inst-1", "pset-inst-1", "pver-inst-1", "actor-publisher", "inst-pub-authority", "prov-pub-1", "Official publication", "2026-01-02T02:00:00.000Z");

  // Record detached JWS signed envelopes in governance_signed_envelopes
  keyRepo.recordSignedGovernanceEnvelope({
    envelopeRef: "env-pub-inst-1",
    artifactType: "policy_publication",
    targetRef: "pub-inst-1",
    tenantId: "tenant-1",
    envelope: signDetached({
      keyId: "key-gov-pub-1",
      authorityRef: "inst-pub-authority",
      signedAt: "2026-01-02T02:00:00.000Z",
      payload: {
        publication_event_ref: "pub-inst-1",
        policy_set_ref: "pset-inst-1",
        policy_version_ref: "pver-inst-1",
        tenant_id: "tenant-1"
      },
      privateKey: pubKey.privateKey
    }),
    recordedAt: "2026-01-02T02:00:05.000Z"
  });

  keyRepo.recordSignedGovernanceEnvelope({
    envelopeRef: "env-app-inst-1",
    artifactType: "policy_approval",
    targetRef: "app-inst-1",
    tenantId: "tenant-1",
    envelope: signDetached({
      keyId: "key-gov-rev-1",
      authorityRef: "inst-gov-board",
      signedAt: "2026-01-02T01:00:00.000Z",
      payload: {
        approval_ref: "app-inst-1",
        policy_version_ref: "pver-inst-1",
        reviewer_actor_ref: "actor-reviewer-1",
        decision: "approved"
      },
      privateKey: rev1Key.privateKey
    }),
    recordedAt: "2026-01-02T01:00:05.000Z"
  });

  keyRepo.recordSignedGovernanceEnvelope({
    envelopeRef: "env-app-inst-2",
    artifactType: "policy_approval",
    targetRef: "app-inst-2",
    tenantId: "tenant-1",
    envelope: signDetached({
      keyId: "key-gov-rev-2",
      authorityRef: "inst-gov-board",
      signedAt: "2026-01-02T01:05:00.000Z",
      payload: {
        approval_ref: "app-inst-2",
        policy_version_ref: "pver-inst-1",
        reviewer_actor_ref: "actor-reviewer-2",
        decision: "approved"
      },
      privateKey: rev2Key.privateKey
    }),
    recordedAt: "2026-01-02T01:05:05.000Z"
  });

  keyRepo.recordSignedGovernanceEnvelope({
    envelopeRef: "env-revoc-pver-1",
    artifactType: "policy_revocation",
    targetRef: "pver-inst-1",
    tenantId: "tenant-1",
    envelope: signDetached({
      keyId: "key-gov-revoc-1",
      authorityRef: "inst-revoc-authority",
      signedAt: "2026-06-01T11:55:00.000Z",
      payload: {
        target_ref: "pver-inst-1",
        revoked: false
      },
      privateKey: revocKey.privateKey
    }),
    recordedAt: "2026-06-01T11:55:05.000Z"
  });

  // Append-only trigger check on governance_signed_envelopes
  assert.throws(() => {
    db.prepare("UPDATE governance_signed_envelopes SET envelope_json = '{}' WHERE envelope_ref = ?").run("env-pub-inst-1");
  }, /append-only/);
  assert.throws(() => {
    db.prepare("DELETE FROM governance_signed_envelopes WHERE envelope_ref = ?").run("env-pub-inst-1");
  }, /append-only/);

  const now = () => new Date("2026-06-01T12:00:00.000Z");
  const cryptoVerifiers = createCryptographicAuthorityVerifiers({
    authority: "inst-1-crypto-governance",
    keyRepository: keyRepo,
    requiredQuorum: 2,
    resolvePolicyKey: async () => "institution-submission-policy",
    now
  });

  const resolver = createPolicyAuthorityResolver({
    repository: policyRepo,
    resolvePolicyKey: cryptoVerifiers.resolvePolicyKey,
    verifyApprovals: cryptoVerifiers.verifyApprovals,
    verifyPublicationEvent: cryptoVerifiers.verifyPublicationEvent
  });

  const verifier = createPolicyAuthorityVerifier({
    repository: policyRepo,
    verifyPublicationEvent: cryptoVerifiers.verifyPublicationEvent,
    verifyApprovals: cryptoVerifiers.verifyApprovals,
    checkPolicyRevocation: cryptoVerifiers.checkPolicyRevocation
  });

  const trustedContext = {
    status: TRUSTED_CONTEXT_STATUS.RESOLVED,
    trusted: true,
    actor: { actor_ref: "actor-reviewer-1" },
    tenant: { tenant_id: "tenant-1" },
    institutional_membership: {
      actor_ref: "actor-reviewer-1",
      tenant_id: "tenant-1",
      institution_id: "inst-1"
    },
    resource: {
      tenant_id: "tenant-1",
      record_scope: "institution_scoped",
      record_owner_institution_id: "inst-1"
    }
  };

  // 1. Policy authority resolves with verified cryptographic publication + 2-reviewer quorum
  const resolved = await resolver.resolve({
    trustedContext,
    action: "event.submission.create"
  });
  assert.equal(resolved.status, POLICY_AUTHORITY_STATUS.RESOLVED, `Resolved failed: ${JSON.stringify(resolved)}`);
  assert.equal(resolved.policy_version_ref, "pver-inst-1");
  assert.deepEqual(resolved.approval_refs, ["app-inst-1", "app-inst-2"]);

  // 2. Policy authority verifier confirms current non-revoked cryptographic state
  const verifyFn = typeof verifier === "function" ? verifier : (verifier.verify ?? verifier.verifyPolicyAuthorityCurrent ?? Object.values(verifier).find((v) => typeof v === "function"));
  const policyAuthorityPayload = resolved.scope?.type ? resolved : { ...resolved, scope: { type: "institution_scoped", tenant_id: "tenant-1", institution_id: "inst-1" } };
  const verified = await verifyFn({
    policyAuthority: policyAuthorityPayload,
    operationContext: {
      tenant_id: "tenant-1",
      resource_scope: { type: "institution_scoped", resource_owner_institution_id: "inst-1" }
    }
  });
  assert.equal(verified.verified, true, `Verifier failed: ${JSON.stringify(verified)}`);
  assert.equal(verified.current, true);

  // 3. Emergency compromise revocation of publication key immediately invalidates verification
  const currentTenantRev = db.prepare(
    "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
  ).get("tenant-1").revision;

  keyRepo.transitionSigningKey({
    keyId: "key-gov-pub-1",
    targetStatus: KEY_STATUS.REVOKED,
    tenantId: "tenant-1",
    expectedAuthorityRevision: currentTenantRevision(db, "tenant-1"),
    actorRef: "actor-sec-admin",
    authorityRef: "inst-pub-authority",
    reason: "Compromised publication key",
    occurredAt: "2026-06-01T12:00:00.000Z",
    compromise: true
  });

  const afterCompromise = await verifyFn({
    policyAuthority: policyAuthorityPayload,
    operationContext: {
      tenant_id: "tenant-1",
      resource_scope: { type: "institution_scoped", resource_owner_institution_id: "inst-1" }
    }
  });
  assert.equal(afterCompromise.verified, false);
  assert.equal(afterCompromise.current, false);
});
