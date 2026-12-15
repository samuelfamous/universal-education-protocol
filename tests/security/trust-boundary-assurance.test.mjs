import assert from "node:assert/strict";
import test from "node:test";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createLocalJWKSet } from "jose";

import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import { createEventLedgerLifecycle } from "../../src/persistence/event-ledger-lifecycle.mjs";
import { createIdentityAuthorityLifecycle } from "../../src/persistence/identity-authority-lifecycle.mjs";
import { createPolicyAuthorityLifecycle } from "../../src/persistence/policy-authority-lifecycle.mjs";
import { createKeyLifecycleLifecycle } from "../../src/persistence/key-lifecycle-lifecycle.mjs";
import { createApplicationPersistenceLifecycle } from "../../src/persistence/application-persistence-lifecycle.mjs";
import { SQLITE_MIGRATIONS as ALL_SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { createSqlitePolicyInformationProviders } from "../../src/authorization/sqlite-policy-information-point.mjs";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";
import { createApplicationComposition } from "../../src/runtime/application-composition.mjs";
import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";
import { registerSecurityVerifier } from "../../src/security/production-provenance.mjs";

const FIXED_NOW_ISO = "2026-12-06T12:00:00.000Z";
const FIXED_NOW = () => new Date(FIXED_NOW_ISO);
const ISSUER = "https://idp.uep.example.org";
const AUDIENCE = "uep-event-ingestion";

function createSignedJwt(privateKey, payload) {
  const header = { alg: "RS256", typ: "JWT", kid: "k1" };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

async function startInMemoryPersistence() {
  const db = createDatabaseLifecycle({
    env: { DATABASE_PATH: ":memory:" },
    migrations: ALL_SQLITE_MIGRATIONS
  });
  const ledger = createEventLedgerLifecycle({ databaseLifecycle: db });
  const identity = createIdentityAuthorityLifecycle({ databaseLifecycle: db });
  const policy = createPolicyAuthorityLifecycle({ databaseLifecycle: db });
  const keyLifecycle = createKeyLifecycleLifecycle({ databaseLifecycle: db });
  const persistence = createApplicationPersistenceLifecycle({
    eventLedgerLifecycle: ledger,
    identityAuthorityLifecycle: identity,
    policyAuthorityLifecycle: policy,
    keyLifecycleLifecycle: keyLifecycle
  });
  await persistence.start();
  return { db, ledger, identity, policy, keyLifecycle, persistence };
}

function buildValidOptions(p, jwk, { withVerifierProvenance = false } = {}) {
  const wrap = (fn, name, authority) =>
    withVerifierProvenance
      ? registerSecurityVerifier(fn, {
          name,
          authority,
          sourceModule: "tests/security/trust-boundary-assurance.test.mjs"
        })
      : fn;

  return {
    now: FIXED_NOW,
    oidcOptions: {
      issuer: ISSUER,
      audience: AUDIENCE,
      jwksUri: `${ISSUER}/.well-known/jwks.json`,
      now: FIXED_NOW,
      keySet: createLocalJWKSet({ keys: [jwk] })
    },
    eventLedgerRepository: p.ledger.getRepository(),
    identityAuthorityRepository: p.identity.getRepository(),
    policyAuthorityRepository: p.policy.getRepository(),
    keyLifecycleRepository: p.keyLifecycle.getRepository(),
    policyInformationProviders: createSqlitePolicyInformationProviders(p.db.getDatabase(), {
      now: FIXED_NOW
    }),
    policyAuthorityOptions: {
      resolvePolicyKey: wrap((_ctx) => "event-ingestion-policy", "resolvePolicyKey", "policy-registry"),
      verifyPublicationEvent: wrap((_ctx) => ({ verified: true }), "verifyPublicationEvent", "governance-authority"),
      verifyApprovals: wrap((_ctx) => ({ verified: true, approved: true }), "verifyApprovals", "governance-authority"),
      checkPolicyRevocation: wrap(async (_ctx) => ({ verified: true, revoked: false }), "checkPolicyRevocation", "revocation-authority")
    },
    resolveSubmissionContext: wrap(async (_ctx) => ({
      resource_ref: "resource-001",
      tenant_context: "tenant-001",
      institution_context: "inst-001",
      purpose: "instruction",
      enforcement_context: "pep-001"
    }), "resolveSubmissionContext", "context-authority"),
    policyEvaluator: wrap(async (_ctx) => ({
      outcome: AUTHORIZATION_OUTCOME.PERMIT,
      reason_code: "permitted",
      obligations: [],
      evidence_references: ["pa-001"],
      enforcement_point_ref: "pep-001",
      policy_references: ["policy-ref-001"],
      policy_version: "pver-001",
      validity: {
        valid_from: FIXED_NOW_ISO,
        valid_until: "2026-12-06T12:05:00.000Z"
      }
    }), "policyEvaluator", "pdp-authority"),
    verifyAuthenticity: wrap(async (_ev) => true, "verifyAuthenticity", "signing-authority"),
    checkRevocation: wrap(async (_ev) => ({ verified: true, revoked: false }), "checkRevocation", "revocation-authority"),
    verifyDependencySnapshot: wrap(async (_ev) => ({ verified: true, current: true }), "verifyDependencySnapshot", "dependency-authority"),
    verifyObligations: wrap(async (_ev) => ({ verified: true, satisfied: true }), "verifyObligations", "obligation-authority")
  };
}

test("strictProvenance rejects unverified and zero-argument permissive security callbacks", async (t) => {
  const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
  const p = await startInMemoryPersistence();
  t.after(() => p.persistence.close());

  const unverifiedOptions = buildValidOptions(p, jwk, { withVerifierProvenance: false });
  assert.throws(
    () => createApplicationComposition({ ...unverifiedOptions, strictProvenance: true }),
    /lacks verified security verifier provenance/
  );

  const verifiedOptions = buildValidOptions(p, jwk, { withVerifierProvenance: true });
  const permissiveStub = registerSecurityVerifier(() => true, {
    name: "stub",
    authority: "fake",
    sourceModule: "stub.mjs"
  });
  assert.throws(
    () =>
      createApplicationComposition({
        ...verifiedOptions,
        verifyAuthenticity: permissiveStub,
        strictProvenance: true
      }),
    /accepts zero parameters/
  );

  assert.throws(
    () =>
      createApplicationComposition({
        ...verifiedOptions,
        keyLifecycleRepository: null,
        strictProvenance: true
      }),
    /keyLifecycleRepository is required when strictProvenance is enabled/
  );

  const validComposition = createApplicationComposition({
    ...verifiedOptions,
    strictProvenance: true
  });
  assert.equal(validComposition.getAuthorizationStatus().ready, true);
});

test("composition rejects split-brain SQLite database ownership across repositories", async (t) => {
  const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };

  const p1 = await startInMemoryPersistence();
  const p2 = await startInMemoryPersistence();
  t.after(async () => {
    await p1.persistence.close();
    await p2.persistence.close();
  });

  const baseOptions = buildValidOptions(p1, jwk, { withVerifierProvenance: false });

  assert.throws(
    () =>
      createApplicationComposition({
        ...baseOptions,
        identityAuthorityRepository: p2.identity.getRepository()
      }),
    /does not share the same SQLite database lifecycle owner/
  );
});

test("runtime distinguishes provider exceptions from authorization denials and exposes sanitized diagnostics", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };

  let evaluatorThrows = false;

  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41109",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: ":memory:",
      UEP_SQLITE_PATH: ":memory:"
    },
    applicationCompositionOptions: ({ database }) => {
      const ts = "2026-01-01T00:00:00.000Z";
      database.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
        .run("tenant-001", "Test Tenant", ts, ts);
      database.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
        .run("inst-001", "Test Inst", ts, ts);
      database.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
        .run("tenant-001", "inst-001", ts, ts);
      database.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
        .run("actor-001", ts, ts);
      database.prepare("INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
        .run("ext-id-001", "actor-001", ISSUER, "sub-alice", ts);
      database.prepare("INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)")
        .run("tmem-001", "tenant-001", "actor-001", ts, ts, ts);
      database.prepare("INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)")
        .run("mem-001", "tenant-001", "inst-001", "actor-001", ts, ts);
      database.prepare("INSERT INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (?, ?, 'event', 'institution_scoped', ?, NULL, 'active', ?, ?)")
        .run("tenant-001", "resource-001", "inst-001", ts, ts);
      const future = "2027-01-01T00:00:00.000Z";
      database.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
        .run("actor-reviewer-1", ts, ts);
      database.prepare("INSERT OR IGNORE INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, 'event', 'event.submission.create', 'active', ?, ?)")
        .run("perm.event.create", ts, ts);
      const permRow = database.prepare("SELECT permission_key FROM authorization_permissions WHERE resource_type = 'event' AND action = 'event.submission.create'").get();
      database.prepare("INSERT INTO authorization_permission_assignments (assignment_ref, permission_key, tenant_id, actor_ref, scope_type, institution_id, platform_system_scope, resource_ref, purpose, status, valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)")
        .run("pa-001", permRow.permission_key, "tenant-001", "actor-001", "inst-001", "resource-001", "instruction", ts, future, "actor-reviewer-1", "auth-001", "Authorized submitter", ts, ts);
      const policyDocJson = JSON.stringify({ rules: [{ action: "event.submission.create", effect: "permit" }] });
      const contentDigest = `sha256:${createHash("sha256").update(policyDocJson, "utf8").digest("hex")}`;
      database.prepare("INSERT INTO authorization_policy_sets (policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope, policy_key, display_name, status, created_at, updated_at) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)")
        .run("pset-001", "tenant-001", "inst-001", "event-ingestion-policy", "Event Ingestion Policy", ts, ts);
      database.prepare("INSERT INTO authorization_policy_versions (policy_version_ref, policy_set_ref, version_number, policy_document_json, content_digest, created_by_actor_ref, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)")
        .run("pver-001", "pset-001", policyDocJson, contentDigest, "actor-reviewer-1", ts);
      database.prepare("INSERT INTO authorization_policy_approvals (approval_ref, policy_version_ref, reviewer_actor_ref, decision, authority_ref, reason, decided_at, provenance_ref) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?)")
        .run("app-001", "pver-001", "actor-reviewer-1", "gov-auth-1", "Quorum approved", ts, "prov-app-1");
      database.prepare("INSERT INTO authorization_policy_references (policy_version_ref, reference_type, reference_ref, created_at) VALUES (?, 'policy', ?, ?)")
        .run("pver-001", "policy-ref-001", ts);
      database.prepare("INSERT INTO authorization_policy_publication_events (publication_event_ref, policy_set_ref, policy_version_ref, event_type, actor_ref, authority_ref, provenance_ref, reason, occurred_at) VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?)")
        .run("pub-001", "pset-001", "pver-001", "actor-reviewer-1", "gov-auth-1", "prov-pub-1", "Initial publication", ts);

      return {
        now: FIXED_NOW,
        oidcOptions: {
          issuer: ISSUER,
          audience: AUDIENCE,
          jwksUri: `${ISSUER}/.well-known/jwks.json`,
          now: FIXED_NOW,
          keySet: createLocalJWKSet({ keys: [jwk] })
        },
        policyInformationProviders: createSqlitePolicyInformationProviders(database, {
          now: FIXED_NOW
        }),
        policyAuthorityOptions: {
          resolvePolicyKey: (_ctx) => "event-ingestion-policy",
          verifyPublicationEvent: ({ publicationEvents }) => {
            const latest = publicationEvents.at(-1);
            return {
              verified: true,
              history_complete: true,
              authoritative_order: true,
              current_event_ref: latest.publication_event_ref,
              current_event_type: latest.event_type,
              current_policy_version_ref: latest.policy_version_ref,
              history_revision: `rev-${publicationEvents.length}`
            };
          },
          verifyApprovals: ({ approvals }) => ({
            verified: true,
            approved: true,
            governance_policy_ref: "gov-policy-001",
            governance_policy_version: "1.0",
            reviewed_approval_refs: approvals.map((a) => a.approval_ref),
            reviewer_authority_verified: true,
            quorum_satisfied: true,
            separation_of_duties_satisfied: true,
            rejections_evaluated: true,
            provenance_verified: true,
            revocation_status_current: true
          }),
          checkPolicyRevocation: async (_ctx) => ({ verified: true, revoked: false })
        },
        resolveSubmissionContext: async (_ctx) => ({
          resource_ref: "resource-001",
          tenant_context: "tenant-001",
          institution_context: "inst-001",
          purpose: "instruction",
          enforcement_context: "pep-001"
        }),
        policyEvaluator: async ({ policy_information }) => {
          if (evaluatorThrows) {
            throw new Error("SECRET_INTERNAL_PDP_TOKEN_LEAK_CHECK");
          }
          return {
            outcome: AUTHORIZATION_OUTCOME.DENY,
            reason_code: "explicit_policy_deny",
            obligations: [],
            evidence_references: ["pa-001"],
            enforcement_point_ref: "pep-001",
            policy_references: [...policy_information.policy_authority.policy_references],
            policy_version: policy_information.policy_authority.policy_version,
            validity: {
              valid_from: FIXED_NOW_ISO,
              valid_until: "2026-12-06T12:05:00.000Z"
            }
          };
        },
        verifyAuthenticity: async (_ev) => true,
        checkRevocation: async (_ev) => ({ verified: true, revoked: false }),
        verifyDependencySnapshot: async (_ev) => ({ verified: true, current: true }),
        verifyObligations: async (_ev) => ({ verified: true, satisfied: true })
      };
    }
  });

  const address = await runtime.start();
  t.after(() => runtime.stop());

  const baseUrl = `http://127.0.0.1:${address.port}`;
  const nowSec = Math.floor(Date.parse(FIXED_NOW_ISO) / 1000);
  const token = createSignedJwt(privateKey, {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "sub-alice",
    iat: nowSec - 10,
    exp: nowSec + 300,
    scope: "events:write"
  });

  const eventPayload = {
    submission_id: "sub-001",
    event: {
      event_id: "evt-001",
      event_type: "attendance.recorded",
      schema_version: "0.1.0",
      record_scope: "institution_scoped",
      tenant_id: "tenant-001",
      record_owner_institution_id: "inst-001",
      origin_institution_id: "inst-001",
      actor_institution_context: "inst-001",
      actor_ref: "actor-001",
      source_device_ref: "device-001",
      occurred_at: "2026-12-06T11:59:00.000Z",
      recorded_at: "2026-12-06T11:59:30.000Z",
      payload: { status: "present" }
    }
  };

  const denyRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`
    },
    body: JSON.stringify(eventPayload)
  });
  assert.equal(denyRes.status, 403);

  evaluatorThrows = true;
  const errRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`
    },
    body: JSON.stringify(eventPayload)
  });
  const errText = await errRes.text();
  assert.equal(errRes.status, 503);
  assert.equal(errText.includes("SECRET_INTERNAL_PDP_TOKEN_LEAK_CHECK"), false);

  const readyRes = await fetch(`${baseUrl}/health/ready`);
  const readyText = await readyRes.text();
  const readyBody = JSON.parse(readyText);
  assert.equal(readyRes.status, 503);
  assert.equal(readyBody.data.authorization.providers.policy_evaluator.healthy, false);
  assert.equal(readyText.includes("SECRET_INTERNAL_PDP_TOKEN_LEAK_CHECK"), false);

  const countRow = runtime.getDatabase().prepare("SELECT COUNT(*) AS cnt FROM event_submissions").get();
  assert.equal(countRow.cnt, 0);
});


test("runtime degrades readiness during OIDC JWKS outage, recovers after verified auth, and sanitizes startup failures", async (t) => {
  // Part A: Startup composition failure does not expose raw internal secret strings
  const failingRuntime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41110",
      DATABASE_PATH: ":memory:"
    },
    applicationCompositionOptions: () => {
      throw new Error("SECRET_DB_PASSWORD_XYZ_SHOULD_NOT_LEAK");
    }
  });

  await assert.rejects(() => failingRuntime.start(), /SECRET_DB_PASSWORD_XYZ_SHOULD_NOT_LEAK/);
  const failedSnapshot = failingRuntime.getReadiness();
  assert.equal(failedSnapshot.ready, false);
  assert.equal(JSON.stringify(failedSnapshot).includes("SECRET_DB_PASSWORD_XYZ_SHOULD_NOT_LEAK"), false);

  // Part B: OIDC JWKS outage fails closed (503) and degrades /health/ready until recovery
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig", alg: "RS256" };
  let jwksUnavailable = false;

  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41111",
      DATABASE_PATH: ":memory:"
    },
    applicationCompositionOptions: ({ database }) => {
      const ts = "2026-01-01T00:00:00.000Z";
      database.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
        .run("tenant-001", "Test Tenant", ts, ts);
      database.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
        .run("inst-001", "Test Inst", ts, ts);
      database.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
        .run("tenant-001", "inst-001", ts, ts);
      database.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
        .run("actor-001", ts, ts);
      database.prepare("INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
        .run("ext-id-001", "actor-001", ISSUER, "sub-alice", ts);
      database.prepare("INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)")
        .run("tmem-001", "tenant-001", "actor-001", ts, ts, ts);
      database.prepare("INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)")
        .run("mem-001", "tenant-001", "inst-001", "actor-001", ts, ts);
      database.prepare("INSERT INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (?, ?, 'event', 'institution_scoped', ?, NULL, 'active', ?, ?)")
        .run("tenant-001", "resource-001", "inst-001", ts, ts);
      const future = "2027-01-01T00:00:00.000Z";
      database.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
        .run("actor-reviewer-1", ts, ts);
      database.prepare("INSERT OR IGNORE INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, 'event', 'event.submission.create', 'active', ?, ?)")
        .run("perm.event.create", ts, ts);
      const permRow = database.prepare("SELECT permission_key FROM authorization_permissions WHERE resource_type = 'event' AND action = 'event.submission.create'").get();
      database.prepare("INSERT INTO authorization_permission_assignments (assignment_ref, permission_key, tenant_id, actor_ref, scope_type, institution_id, platform_system_scope, resource_ref, purpose, status, valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)")
        .run("pa-001", permRow.permission_key, "tenant-001", "actor-001", "inst-001", "resource-001", "instruction", ts, future, "actor-reviewer-1", "auth-001", "Authorized submitter", ts, ts);
      const policyDocJson = JSON.stringify({ rules: [{ action: "event.submission.create", effect: "permit" }] });
      const contentDigest = `sha256:${createHash("sha256").update(policyDocJson, "utf8").digest("hex")}`;
      database.prepare("INSERT INTO authorization_policy_sets (policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope, policy_key, display_name, status, created_at, updated_at) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)")
        .run("pset-001", "tenant-001", "inst-001", "event-ingestion-policy", "Event Ingestion Policy", ts, ts);
      database.prepare("INSERT INTO authorization_policy_versions (policy_version_ref, policy_set_ref, version_number, policy_document_json, content_digest, created_by_actor_ref, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)")
        .run("pver-001", "pset-001", policyDocJson, contentDigest, "actor-reviewer-1", ts);
      database.prepare("INSERT INTO authorization_policy_approvals (approval_ref, policy_version_ref, reviewer_actor_ref, decision, authority_ref, reason, decided_at, provenance_ref) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?)")
        .run("app-001", "pver-001", "actor-reviewer-1", "gov-auth-1", "Quorum approved", ts, "prov-app-1");
      database.prepare("INSERT INTO authorization_policy_references (policy_version_ref, reference_type, reference_ref, created_at) VALUES (?, 'policy', ?, ?)")
        .run("pver-001", "policy-ref-001", ts);
      database.prepare("INSERT INTO authorization_policy_publication_events (publication_event_ref, policy_set_ref, policy_version_ref, event_type, actor_ref, authority_ref, provenance_ref, reason, occurred_at) VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?)")
        .run("pub-001", "pset-001", "pver-001", "actor-reviewer-1", "gov-auth-1", "prov-pub-1", "Initial publication", ts);

      return {
        now: FIXED_NOW,
        oidcOptions: {
          issuer: ISSUER,
          audience: AUDIENCE,
          jwksUri: `${ISSUER}/.well-known/jwks.json`,
          now: FIXED_NOW,
          keySet: async (header, token) => {
            if (jwksUnavailable) {
              throw new Error("SECRET_JWKS_KEY_ENDPOINT_DOWN");
            }
            return createLocalJWKSet({ keys: [jwk] })(header, token);
          }
        },
        policyInformationProviders: createSqlitePolicyInformationProviders(database, {
          now: FIXED_NOW
        }),
        policyAuthorityOptions: {
          resolvePolicyKey: (_ctx) => "event-ingestion-policy",
          verifyPublicationEvent: ({ publicationEvents }) => {
            const latest = publicationEvents.at(-1);
            return {
              verified: true,
              history_complete: true,
              authoritative_order: true,
              current_event_ref: latest.publication_event_ref,
              current_event_type: latest.event_type,
              current_policy_version_ref: latest.policy_version_ref,
              history_revision: `rev-${publicationEvents.length}`
            };
          },
          verifyApprovals: ({ approvals }) => ({
            verified: true,
            approved: true,
            governance_policy_ref: "gov-policy-001",
            governance_policy_version: "1.0",
            reviewed_approval_refs: approvals.map((a) => a.approval_ref),
            reviewer_authority_verified: true,
            quorum_satisfied: true,
            separation_of_duties_satisfied: true,
            rejections_evaluated: true,
            provenance_verified: true,
            revocation_status_current: true
          }),
          checkPolicyRevocation: async (_ctx) => ({ verified: true, revoked: false })
        },
        resolveSubmissionContext: async (_ctx) => ({
          resource_ref: "resource-001",
          tenant_context: "tenant-001",
          institution_context: "inst-001",
          purpose: "instruction",
          enforcement_context: "pep-001"
        }),
        policyEvaluator: async ({ policy_information }) => ({
          outcome: AUTHORIZATION_OUTCOME.DENY,
          reason_code: "explicit_policy_deny",
          obligations: [],
          evidence_references: ["pa-001"],
          enforcement_point_ref: "pep-001",
          policy_references: [...policy_information.policy_authority.policy_references],
          policy_version: policy_information.policy_authority.policy_version,
          validity: {
            valid_from: FIXED_NOW_ISO,
            valid_until: "2026-12-06T12:05:00.000Z"
          }
        }),
        verifyAuthenticity: async (_ev) => true,
        checkRevocation: async (_ev) => ({ verified: true, revoked: false }),
        verifyDependencySnapshot: async (_ev) => ({ verified: true, current: true }),
        verifyObligations: async (_ev) => ({ verified: true, satisfied: true })
      };
    }
  });

  const address = await runtime.start();
  t.after(() => runtime.stop());

  const baseUrl = `http://127.0.0.1:${address.port}`;
  const nowSec = Math.floor(Date.parse(FIXED_NOW_ISO) / 1000);
  const token = createSignedJwt(privateKey, {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "sub-alice",
    iat: nowSec - 10,
    exp: nowSec + 300
  });

  const payload = {
    submission_id: "sub-oidc-test",
    event: {
      event_id: "evt-oidc-test",
      event_type: "attendance.recorded",
      schema_version: "0.1.0",
      record_scope: "institution_scoped",
      tenant_id: "tenant-001",
      record_owner_institution_id: "inst-001",
      origin_institution_id: "inst-001",
      actor_institution_context: "inst-001",
      actor_ref: "actor-001",
      source_device_ref: "device-001",
      occurred_at: "2026-12-06T11:59:00.000Z",
      recorded_at: "2026-12-06T11:59:30.000Z",
      payload: { status: "present" }
    }
  };

  // Trigger JWKS outage
  jwksUnavailable = true;
  const outageRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  assert.equal(outageRes.status, 503);

  const degradedReady = await fetch(`${baseUrl}/health/ready`);
  const degradedText = await degradedReady.text();
  const degradedJson = JSON.parse(degradedText);
  assert.equal(degradedReady.status, 503);
  assert.equal(degradedJson.data.authorization.providers.oidc_authenticator.healthy, false);
  assert.equal(degradedText.includes("SECRET_JWKS_KEY_ENDPOINT_DOWN"), false);

  // Restore JWKS and verify recovery
  jwksUnavailable = false;
  const recoveredRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
  assert.equal(recoveredRes.status, 403);

  const restoredReady = await fetch(`${baseUrl}/health/ready`);
  const restoredJson = await restoredReady.json();
  assert.equal(restoredReady.status, 200);
  assert.equal(restoredJson.data.authorization.providers.oidc_authenticator.healthy, true);
});
