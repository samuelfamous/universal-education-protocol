import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import canonicalize from "canonicalize";
import { KEY_ROLES, KEY_STATUS } from "../../src/persistence/sqlite-key-lifecycle.mjs";
import { createCryptographicAuthorityVerifiers } from "../../src/security/cryptographic-trust-verifier.mjs";
import { registerSecurityVerifier } from "../../src/security/production-provenance.mjs";
import { createLocalJWKSet } from "jose";

import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";
import { createRuntimeConfig } from "../../src/runtime/runtime-config.mjs";
import {
  createSqlitePolicyInformationProviders
} from "../../src/authorization/sqlite-policy-information-point.mjs";
import {
  AUTHORIZATION_OUTCOME
} from "../../src/authorization/policy-decision-point.mjs";
import {
  RISK_CLASS,
  createDistributedRevisionTracker,
  createDistributedLeaseManager,
  evaluateInFlightCommitConsistency
} from "../../src/authorization/distributed-consistency.mjs";

const FIXED_NOW_ISO = "2026-12-06T12:00:00.000Z";
const FIXED_NOW = () => new Date(FIXED_NOW_ISO);
const ISSUER = "https://identity.example.test";
const AUDIENCE = "uep-api";

function createSignedJwt(privateKey, payload) {
  const header = { alg: "RS256", typ: "JWT", kid: "test-key-1" };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

function seedEndToEndAuthority(db) {
  const ts = "2026-01-01T00:00:00.000Z";
  const future = "2027-01-01T00:00:00.000Z";

  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-e2e-001", "Tenant 001", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("inst-e2e-001", "Institution 001", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-e2e-001", "inst-e2e-001", ts, ts);

  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-001", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-reviewer-1", ts, ts);

  db.prepare(`
    INSERT INTO actor_identities (
      identity_ref, actor_ref, issuer, subject, status, created_at
    ) VALUES (?, ?, ?, ?, 'active', ?)
  `).run("ext-id-001", "actor-001", ISSUER, "subject-001", ts);

  db.prepare(`
    INSERT INTO tenant_memberships (
      tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at
    ) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)
  `).run("tmem-001", "tenant-e2e-001", "actor-001", ts, ts, ts);

  db.prepare(`
    INSERT INTO institution_memberships (
      membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'active', ?, ?)
  `).run("mem-001", "tenant-e2e-001", "inst-e2e-001", "actor-001", ts, ts);

  db.prepare(`
    INSERT INTO resource_ownership (
      tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at
    ) VALUES (?, ?, 'event', 'institution_scoped', ?, NULL, 'active', ?, ?)
  `).run("tenant-e2e-001", "resource-001", "inst-e2e-001", ts, ts);

  db.prepare(`
    INSERT OR IGNORE INTO authorization_permissions (
      permission_key, resource_type, action, status, created_at, updated_at
    ) VALUES (?, 'event', 'event.submission.create', 'active', ?, ?)
  `).run("perm.event.create", ts, ts);
  const permRow = db.prepare(
    "SELECT permission_key FROM authorization_permissions WHERE resource_type = 'event' AND action = 'event.submission.create'"
  ).get();

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "pa-001", permRow.permission_key, "tenant-e2e-001", "actor-001", "inst-e2e-001",
    "resource-001", "instruction", ts, future, "actor-reviewer-1", "auth-001", "Authorized submitter", ts, ts
  );

  const policyDocJson = JSON.stringify({
    rules: [{ action: "event.submission.create", effect: "permit" }]
  });
  const contentDigest = `sha256:${createHash("sha256").update(policyDocJson, "utf8").digest("hex")}`;

  db.prepare(`
    INSERT INTO authorization_policy_sets (
      policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      policy_key, display_name, status, created_at, updated_at
    ) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)
  `).run("pset-001", "tenant-e2e-001", "inst-e2e-001", "event-ingestion-policy", "Event Ingestion Policy", ts, ts);

  db.prepare(`
    INSERT INTO authorization_policy_versions (
      policy_version_ref, policy_set_ref, version_number, policy_document_json,
      content_digest, created_by_actor_ref, created_at
    ) VALUES (?, ?, 1, ?, ?, ?, ?)
  `).run("pver-001", "pset-001", policyDocJson, contentDigest, "actor-001", ts);

  db.prepare(`
    INSERT INTO authorization_policy_approvals (
      approval_ref, policy_version_ref, reviewer_actor_ref, decision,
      authority_ref, reason, decided_at, provenance_ref
    ) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?)
  `).run("app-001", "pver-001", "actor-reviewer-1", "gov-auth-1", "Quorum approved", ts, "prov-app-1");

  db.prepare(`
    INSERT INTO authorization_policy_references (
      policy_version_ref, reference_type, reference_ref, created_at
    ) VALUES (?, 'policy', ?, ?)
  `).run("pver-001", "policy-ref-001", ts);

  db.prepare(`
    INSERT INTO authorization_policy_publication_events (
      publication_event_ref, policy_set_ref, policy_version_ref, event_type,
      actor_ref, authority_ref, provenance_ref, reason, occurred_at
    ) VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?)
  `).run("pub-001", "pset-001", "pver-001", "actor-reviewer-1", "gov-auth-1", "prov-pub-1", "Initial publication", ts);
}

test("unconfigured server runtime reports persistence ready, composition unconfigured, and keeps POST /api/v1/events fail-closed", async (t) => {
  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41101",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: join(mkdtempSync(join(tmpdir(), "uep-test-")), "uep.sqlite"),
      UEP_SQLITE_PATH: ":memory:"
    }
  });

  const address = await runtime.start();
  t.after(() => runtime.stop());

  const baseUrl = `http://127.0.0.1:${address.port}`;

  const readiness = runtime.getReadiness();
  assert.equal(readiness.ready, false);
  assert.equal(readiness.liveness.live, true);
  assert.equal(readiness.persistence.ready, true);
  assert.equal(readiness.database.application_schema_ready, true);
  assert.equal(readiness.policy_authority.ready, true);
  assert.equal(readiness.application_composition.configured, false);
  assert.equal(readiness.application_composition.ready, false);
  assert.equal(readiness.authorization.ready, false);

  const liveRes = await fetch(`${baseUrl}/health/live`);
  assert.equal(liveRes.status, 200);

  const readyRes = await fetch(`${baseUrl}/health/ready`);
  assert.equal(readyRes.status, 503);

  const postRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  });
  const postBody = await postRes.json();
  assert.equal(postRes.status, 503);
  assert.equal(postBody.error.code, "submission_service_unavailable");
});

test("HTTP-to-SQLite end-to-end: permits authorized submission, rejects policy denial without ledger write, and enforces revocation", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048
  });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key-1", use: "sig", alg: "RS256" };

  let policyEffect = AUTHORIZATION_OUTCOME.PERMIT;
  let policyRevoked = false;

  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41102",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: join(mkdtempSync(join(tmpdir(), "uep-test-")), "uep.sqlite"),
      UEP_SQLITE_PATH: ":memory:"
    },
    applicationCompositionOptions: ({ database }) => {
      seedEndToEndAuthority(database);
      database.prepare("INSERT OR IGNORE INTO tenant_authority_revisions (tenant_id, revision, updated_at) VALUES (?, 1, ?)").run("tenant-e2e-001", "2026-01-01T00:00:00.000Z");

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
          resolvePolicyKey: () => "event-ingestion-policy",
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
          checkPolicyRevocation: async () => ({
            verified: true,
            revoked: policyRevoked
          })
        },
        resolveSubmissionContext: async () => ({
          resource_ref: "resource-001",
          tenant_context: "tenant-e2e-001",
          institution_context: "inst-e2e-001",
          purpose: "instruction",
          enforcement_context: "pep-http-001"
        }),
        policyEvaluator: async ({ policy_information }) => {
          const hasPermission = policy_information.facts.permissions.some(
            (p) => p.action === "event.submission.create"
          );
          const validity = {
            valid_from: FIXED_NOW_ISO,
            valid_until: "2026-12-06T12:05:00.000Z"
          };
          if (!hasPermission || policyEffect === AUTHORIZATION_OUTCOME.DENY) {
            return {
              outcome: AUTHORIZATION_OUTCOME.DENY,
              reason_code: "policy_denied",
              obligations: [],
              evidence_references: ["pa-001"],
              enforcement_point_ref: "pep-http-001",
              policy_references: [...policy_information.policy_authority.policy_references],
              policy_version: policy_information.policy_authority.policy_version,
              validity
            };
          }
          return {
            outcome: AUTHORIZATION_OUTCOME.PERMIT,
            reason_code: "authorized_institution_submission",
            obligations: [],
              evidence_references: ["pa-001"],
            enforcement_point_ref: "pep-http-001",
            policy_references: [...policy_information.policy_authority.policy_references],
            policy_version: policy_information.policy_authority.policy_version,
            validity
          };
        },
        verifyAuthenticity: async () => true,
        checkRevocation: async () => ({ verified: true, revoked: false }),
        verifyDependencySnapshot: async () => ({ verified: true, current: true }),
        verifyObligations: async () => ({ verified: true, satisfied: true })
      };
    }
  });

  const address = await runtime.start();
  t.after(() => runtime.stop());

  const baseUrl = `http://127.0.0.1:${address.port}`;
  const readiness = runtime.getReadiness();
  assert.equal(readiness.ready, true);
  assert.equal(readiness.application_composition.configured, true);
  assert.equal(readiness.application_composition.ready, true);

  const nowSec = Math.floor(Date.parse(FIXED_NOW_ISO) / 1000);
  const validToken = createSignedJwt(privateKey, {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "subject-001",
    iat: nowSec - 10,
    exp: nowSec + 300
  });

  const buildPayload = (submissionId, eventId) => ({
    submission_id: submissionId,
    event: {
      event_id: eventId,
      event_type: "assessment.completed",
      schema_version: "0.1.0",
      record_scope: "institution_scoped",
      tenant_id: "tenant-e2e-001",
      origin_institution_id: "inst-e2e-001",
      record_owner_institution_id: "inst-e2e-001",
      actor_institution_context: "inst-e2e-001",
      actor_ref: "actor-001",
      source_device_ref: "device-001",
      occurred_at: "2026-12-06T11:59:00.000Z",
      recorded_at: "2026-12-06T11:59:30.000Z",
      payload: { score: 95 }
    }
  });

  // 1. Unauthenticated request is rejected with 401 and writes nothing
  const unauthRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(buildPayload("sub-unauth", "evt-unauth"))
  });
  assert.equal(unauthRes.status, 401);

  // 2. Authorized request succeeds (202) and persists provisional PENDING submission
  const okRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${validToken}`
    },
    body: JSON.stringify(buildPayload("sub-001", "evt-001"))
  });
  const okBody = await okRes.json();
  assert.equal(okRes.status, 202, JSON.stringify(okBody));
  assert.equal(okBody.status, "accepted");
  assert.equal(okBody.data.submission_id, "sub-001");
  assert.equal(okBody.data.disposition, "PENDING");
  assert.equal(okBody.data.authoritative_acceptance, false);

  // 3. Policy denial returns 403 and writes nothing to SQLite
  policyEffect = AUTHORIZATION_OUTCOME.DENY;
  const denyRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${validToken}`
    },
    body: JSON.stringify(buildPayload("sub-denied", "evt-denied"))
  });
  assert.equal(denyRes.status, 403);

  const db = runtime.getDatabase();
  const deniedRow = db
    .prepare("SELECT submission_id FROM event_submissions WHERE submission_id = ?")
    .get("sub-denied");
  assert.equal(deniedRow, undefined);

  // 4. Policy revocation fails closed (503) at enforcement time and writes nothing
  policyEffect = AUTHORIZATION_OUTCOME.PERMIT;
  policyRevoked = true;
  const revokedRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${validToken}`
    },
    body: JSON.stringify(buildPayload("sub-revoked", "evt-revoked"))
  });
  assert.equal(revokedRes.status, 503);

  const revokedRow = db
    .prepare("SELECT submission_id FROM event_submissions WHERE submission_id = ?")
    .get("sub-revoked");
  assert.equal(revokedRow, undefined);
});

test("server runtime cleans up persistence and fails startup if application composition fails", async () => {
  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41103",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: join(mkdtempSync(join(tmpdir(), "uep-test-")), "uep.sqlite"),
      UEP_SQLITE_PATH: ":memory:"
    },
    applicationCompositionOptions: {
      oidcOptions: {}
    }
  });

  await assert.rejects(() => runtime.start());
  assert.equal(runtime.state, "failed");

  const readiness = runtime.getReadiness();
  assert.equal(readiness.ready, false);
  assert.equal(readiness.application_composition.configured, true);
  assert.equal(readiness.application_composition.ready, false);
  assert.ok(readiness.application_composition.failure !== null);
});


test("server runtime gates overall readiness on authorization probe degradation and invalidates all planes on stop", async (t) => {
  const { publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048
  });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key-1", use: "sig", alg: "RS256" };

  let probeReady = true;

  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41104",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: join(mkdtempSync(join(tmpdir(), "uep-test-")), "uep.sqlite"),
      UEP_SQLITE_PATH: ":memory:"
    },
    applicationCompositionOptions: ({ database }) => {
      seedEndToEndAuthority(database);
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
          resolvePolicyKey: () => "event-ingestion-policy",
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
          checkPolicyRevocation: async () => ({ verified: true, revoked: false })
        },
        resolveSubmissionContext: async () => ({
          resource_ref: "resource-001",
          tenant_context: "tenant-e2e-001",
          institution_context: "inst-e2e-001",
          purpose: "instruction",
          enforcement_context: "pep-http-001"
        }),
        policyEvaluator: async () => ({
          outcome: AUTHORIZATION_OUTCOME.PERMIT,
          reason_code: "authorized_institution_submission",
          obligations: [],
          evidence_references: ["pa-001"],
          enforcement_point_ref: "pep-http-001",
          policy_references: ["policy-ref-001"],
          policy_version: "pver-001",
          validity: {
            valid_from: FIXED_NOW_ISO,
            valid_until: "2026-12-06T12:05:00.000Z"
          }
        }),
        verifyAuthenticity: async () => true,
        checkRevocation: async () => ({ verified: true, revoked: false }),
        verifyDependencySnapshot: async () => ({ verified: true, current: true }),
        verifyObligations: async () => ({ verified: true, satisfied: true }),
        authorizationReadinessProbe: () => ({
          ready: probeReady,
          reason: probeReady ? null : "policy_authority_unreachable"
        })
      };
    }
  });

  const beforeStart = runtime.getReadiness();
  assert.equal(beforeStart.liveness.ready, true);
  assert.equal(beforeStart.persistence.ready, false);
  assert.equal(beforeStart.application.ready, false);
  assert.equal(beforeStart.authorization.ready, false);
  assert.equal(beforeStart.overall.ready, false);
  assert.equal(beforeStart.overall.http_status, 503);

  const address = await runtime.start();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  // Healthy across all four planes
  const healthyRes = await fetch(`${baseUrl}/health/ready`);
  const healthyBody = await healthyRes.json();
  assert.equal(healthyRes.status, 200);
  assert.equal(healthyBody.data.ready, true);
  assert.equal(healthyBody.data.persistence.ready, true);
  assert.equal(healthyBody.data.application.ready, true);
  assert.equal(healthyBody.data.authorization.ready, true);
  assert.equal(healthyBody.data.overall.http_status, 200);

  // Authorization probe degrades without losing persistence or application readiness
  probeReady = false;
  const degradedRes = await fetch(`${baseUrl}/health/ready`);
  const degradedBody = await degradedRes.json();
  assert.equal(degradedRes.status, 503);
  assert.equal(degradedBody.data.ready, false);
  assert.equal(degradedBody.data.persistence.ready, true);
  assert.equal(degradedBody.data.application.ready, true);
  assert.equal(degradedBody.data.authorization.ready, false);
  assert.equal(degradedBody.data.authorization.reason, "authorization_provider_degraded");
  assert.equal(degradedBody.data.overall.http_status, 503);

  // Stopping runtime invalidates every plane including liveness
  await runtime.stop();
  const stoppedReadiness = runtime.getReadiness();
  assert.equal(stoppedReadiness.liveness.ready, false);
  assert.equal(stoppedReadiness.liveness.status, "stopped");
  assert.equal(stoppedReadiness.persistence.ready, false);
  assert.equal(stoppedReadiness.application.ready, false);
  assert.equal(stoppedReadiness.authorization.ready, false);
  assert.equal(stoppedReadiness.overall.ready, false);
  assert.equal(stoppedReadiness.overall.http_status, 503);
});
function signDetachedGovernance({ keyId, authorityRef, signedAt, payload, privateKey }) {
  const header = { alg: "RS256", kid: keyId, typ: "uep-governance+jws", authority_ref: authorityRef, signed_at: signedAt };
  const encodedHeader = Buffer.from(canonicalize(header), "utf8").toString("base64url");
  const encodedPayload = Buffer.from(canonicalize(payload), "utf8").toString("base64url");
  const signature = sign("RSA-SHA256", Buffer.from(encodedHeader + "." + encodedPayload, "utf8"), privateKey).toString("base64url");
  return { key_id: keyId, algorithm: "RS256", authority_ref: authorityRef, signed_at: signedAt, detached_jws: encodedHeader + ".." + signature, payload };
}

test("HTTP-to-SQLite cryptographic key lifecycle & signed governance end-to-end", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "uep-e2e-crypto-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const oidcKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const oidcJwk = { ...oidcKeys.publicKey.export({ format: "jwk" }), kid: "test-key-1", alg: "RS256", use: "sig" };

  const bootstrapPubKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const bootstrapPubJwk = { ...bootstrapPubKey.publicKey.export({ format: "jwk" }), kid: "key-pub-bootstrap", alg: "RS256", use: "sig" };

  const appKey1 = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const appJwk1 = { ...appKey1.publicKey.export({ format: "jwk" }), kid: "key-app-1", alg: "RS256", use: "sig" };

  const revocKey1 = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const revocJwk1 = { ...revocKey1.publicKey.export({ format: "jwk" }), kid: "key-revoc-1", alg: "RS256", use: "sig" };

  const pubKey1 = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pubJwk1 = { ...pubKey1.publicKey.export({ format: "jwk" }), kid: "key-pub-1", alg: "RS256", use: "sig" };

  const pubKey2 = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pubJwk2 = { ...pubKey2.publicKey.export({ format: "jwk" }), kid: "key-pub-2", alg: "RS256", use: "sig" };

  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41105",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: join(dir, "e2e-crypto.sqlite"),
      UEP_SQLITE_PATH: ":memory:",
      SHUTDOWN_TIMEOUT_MS: "500"
    },
    applicationCompositionOptions({ database, keyLifecycleRepository }) {
      seedEndToEndAuthority(database);
      database.prepare("INSERT OR IGNORE INTO tenant_authority_revisions (tenant_id, revision, updated_at) VALUES (?, 1, ?)").run("tenant-e2e-001", "2026-01-01T00:00:00.000Z");
      database.prepare("INSERT INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (?, ?, 'signing_key', 'institution_scoped', ?, NULL, 'active', ?, ?)").run("tenant-e2e-001", "signing-key:key-pub-1", "inst-e2e-001", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
      database.prepare("INSERT OR IGNORE INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)").run("actor-key-custodian-1", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
      database.prepare("INSERT OR IGNORE INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, 'signing_key', ?, 'active', ?, ?)").run("perm.key.bootstrap", "key.trust_anchor.bootstrap", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
      database.prepare("INSERT OR IGNORE INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, 'signing_key', ?, 'active', ?, ?)").run("perm.key.rotate", "key.lifecycle.rotate", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
      database.prepare("INSERT INTO authorization_permission_assignments (assignment_ref, permission_key, tenant_id, actor_ref, scope_type, institution_id, platform_system_scope, resource_ref, purpose, status, valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)").run("pa-key-boot", "perm.key.bootstrap", "tenant-e2e-001", "actor-001", "inst-e2e-001", "signing-key:key-pub-1", "signing_key_lifecycle", "2026-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "actor-reviewer-1", "auth-001", "Authorized key bootstrap", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
      database.prepare("INSERT INTO authorization_permission_assignments (assignment_ref, permission_key, tenant_id, actor_ref, scope_type, institution_id, platform_system_scope, resource_ref, purpose, status, valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)").run("pa-key-rot", "perm.key.rotate", "tenant-e2e-001", "actor-001", "inst-e2e-001", "signing-key:key-pub-1", "signing_key_lifecycle", "2026-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z", "actor-reviewer-1", "auth-001", "Authorized key rotation", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
      const ts = "2026-01-01T00:00:00.000Z";

      const currentTenantRevision = (tenantId) => {
        const row = database.prepare(
          "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
        ).get(tenantId);
        if (!row) {
          throw new Error(`Missing tenant authority revision: ${tenantId}`);
        }
        return row.revision;
      };

      const enrollActive = (spec) => {
        keyLifecycleRepository.registerSigningKey({
          ...spec,
          tenantId: "tenant-e2e-001",
          institutionId: "inst-e2e-001",
          expectedAuthorityRevision: currentTenantRevision("tenant-e2e-001"),
          actorRef: "actor-001",
          reason: "Seed initial governance key",
          occurredAt: ts
        });
        keyLifecycleRepository.transitionSigningKey({
          keyId: spec.keyId,
          targetStatus: KEY_STATUS.ACTIVE,
          tenantId: "tenant-e2e-001",
          expectedAuthorityRevision: currentTenantRevision("tenant-e2e-001"),
          actorRef: "actor-001",
          authorityRef: spec.authorityRef,
          reason: "Activate initial governance key",
          occurredAt: ts
        });
      };

      enrollActive({
        keyId: "key-pub-bootstrap",
        authorityRef: "gov-auth-1",
        ownerActorRef: "actor-key-custodian-1",
        keyRole: KEY_ROLES.POLICY_PUBLICATION,
        scopeType: "institution",
        algorithm: "RS256",
        publicJwk: bootstrapPubJwk,
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2027-12-31T00:00:00.000Z"
      });
      enrollActive({
        keyId: "key-app-1",
        authorityRef: "gov-auth-1",
        ownerActorRef: "actor-reviewer-1",
        keyRole: KEY_ROLES.POLICY_APPROVAL,
        scopeType: "institution",
        algorithm: "RS256",
        publicJwk: appJwk1,
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2027-12-31T00:00:00.000Z"
      });
      enrollActive({
        keyId: "key-revoc-1",
        authorityRef: "gov-auth-1",
        ownerActorRef: "actor-key-custodian-1",
        keyRole: KEY_ROLES.REVOCATION_ATTESTATION,
        scopeType: "institution",
        algorithm: "RS256",
        publicJwk: revocJwk1,
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2027-12-31T00:00:00.000Z"
      });

      keyLifecycleRepository.recordSignedGovernanceEnvelope({
        envelopeRef: "env-pub-001",
        artifactType: "policy_publication",
        targetRef: "pub-001",
        tenantId: "tenant-e2e-001",
        envelope: signDetachedGovernance({
          keyId: "key-pub-bootstrap",
          authorityRef: "gov-auth-1",
          signedAt: ts,
          payload: {
            publication_event_ref: "pub-001",
            policy_set_ref: "pset-001",
            policy_version_ref: "pver-001",
            tenant_id: "tenant-e2e-001"
          },
          privateKey: bootstrapPubKey.privateKey
        }),
        recordedAt: ts
      });

      keyLifecycleRepository.recordSignedGovernanceEnvelope({
        envelopeRef: "env-app-001",
        artifactType: "policy_approval",
        targetRef: "app-001",
        tenantId: "tenant-e2e-001",
        envelope: signDetachedGovernance({
          keyId: "key-app-1",
          authorityRef: "gov-auth-1",
          signedAt: ts,
          payload: {
            approval_ref: "app-001",
            policy_version_ref: "pver-001",
            reviewer_actor_ref: "actor-reviewer-1",
            decision: "approved",
            tenant_id: "tenant-e2e-001"
          },
          privateKey: appKey1.privateKey
        }),
        recordedAt: ts
      });

      keyLifecycleRepository.recordSignedGovernanceEnvelope({
        envelopeRef: "env-revoc-pver-001",
        artifactType: "policy_revocation",
        targetRef: "pver-001",
        tenantId: "tenant-e2e-001",
        envelope: signDetachedGovernance({
          keyId: "key-revoc-1",
          authorityRef: "gov-auth-1",
          signedAt: ts,
          payload: {
            target_ref: "pver-001",
            revoked: false
          },
          privateKey: revocKey1.privateKey
        }),
        recordedAt: ts
      });

      return {
        now: FIXED_NOW,
        oidcOptions: {
          issuer: ISSUER,
          audience: AUDIENCE,
          jwksUri: ISSUER + "/.well-known/jwks.json",
          now: FIXED_NOW,
          keySet: createLocalJWKSet({ keys: [oidcJwk] })
        },
        policyAuthorityOptions: createCryptographicAuthorityVerifiers({
          authority: "gov-auth-1",
          keyRepository: keyLifecycleRepository,
          requiredQuorum: 1,
          now: FIXED_NOW,
          resolvePolicyKey: async (_input) => "event-ingestion-policy"
        }),
        verifyGovernanceBootstrap: registerSecurityVerifier(async ({ governanceAttestation }) => ({
          verified: true,
          approved: true,
          approver_actor_refs: governanceAttestation.approvers
        }), {
          name: "verifyGovernanceBootstrap",
          authority: "gov-auth-1",
          sourceModule: "tests/runtime/server-runtime.integration.test.mjs"
        }),
        policyInformationProviders: createSqlitePolicyInformationProviders(database, {
          now: FIXED_NOW
        }),
        resolveSubmissionContext: registerSecurityVerifier(async (_input) => ({
          resource_ref: "resource-001",
          tenant_context: "tenant-e2e-001",
          institution_context: "inst-e2e-001",
          purpose: "instruction",
          enforcement_context: "pep-http-001"
        }), {
          name: "resolveSubmissionContext",
          authority: "gov-auth-1",
          sourceModule: "tests/runtime/server-runtime.integration.test.mjs"
        }),
        policyEvaluator: registerSecurityVerifier(async ({ policy_information }) => ({
          outcome: AUTHORIZATION_OUTCOME.PERMIT,
          reason_code: "authorized_http_operation",
          policy_references: [...policy_information.policy_authority.policy_references],
          policy_version: policy_information.policy_authority.policy_version,
          obligations: [],
          evidence_references: ["pa-001"],
          enforcement_point_ref: "pep-http-001",
          validity: {
            valid_from: FIXED_NOW_ISO,
            valid_until: "2026-12-06T12:05:00.000Z"
          }
        }), {
          name: "policyEvaluator",
          authority: "gov-auth-1",
          sourceModule: "tests/runtime/server-runtime.integration.test.mjs"
        }),
        verifyAuthenticity: registerSecurityVerifier(async (_input) => true, {
          name: "verifyAuthenticity",
          authority: "gov-auth-1",
          sourceModule: "tests/runtime/server-runtime.integration.test.mjs"
        }),
        checkRevocation: registerSecurityVerifier(async (_input) => ({ verified: true, revoked: false }), {
          name: "checkRevocation",
          authority: "gov-auth-1",
          sourceModule: "tests/runtime/server-runtime.integration.test.mjs"
        }),
        verifyDependencySnapshot: registerSecurityVerifier(async (_input) => ({ verified: true, current: true }), {
          name: "verifyDependencySnapshot",
          authority: "gov-auth-1",
          sourceModule: "tests/runtime/server-runtime.integration.test.mjs"
        }),
        verifyObligations: registerSecurityVerifier(async (_input) => ({ verified: true, satisfied: true }), {
          name: "verifyObligations",
          authority: "gov-auth-1",
          sourceModule: "tests/runtime/server-runtime.integration.test.mjs"
        })
      };
    }
  });

  const address = await runtime.start();
  t.after(() => runtime.stop());

  const baseUrl = "http://127.0.0.1:" + address.port;
  const nowSec = Math.floor(Date.parse(FIXED_NOW_ISO) / 1000);
  const validToken = createSignedJwt(oidcKeys.privateKey, {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "subject-001",
    iat: nowSec - 10,
    exp: nowSec + 300
  });

  const db = runtime.getDatabase();
  const revRow = db.prepare("SELECT revision AS authority_revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("tenant-e2e-001");
  const currentRevision = revRow.authority_revision;

  // 1. Bootstrap a dedicated trust-anchor publication key (pub-auth-2) over HTTP
  const bootstrapRes = await fetch(baseUrl + "/api/v1/authority/signing-keys", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + validToken
    },
    body: JSON.stringify({
      operation: "bootstrap",
      payload: {
        tenantId: "tenant-e2e-001",
        institutionId: "inst-e2e-001",
        authorityRef: "pub-auth-2",
        expectedAuthorityRevision: currentRevision,
        governanceAttestation: { approvers: ["actor-reviewer-1"] },
        keySpec: {
          keyId: "key-pub-1",
          ownerActorRef: "actor-key-custodian-1",
          keyRole: "policy_publication",
          scopeType: "institution",
          algorithm: "RS256",
          publicJwk: pubJwk1,
          validFrom: "2026-01-01T00:00:00.000Z",
          validUntil: "2027-12-31T00:00:00.000Z"
        }
      }
    })
  });
  const bootstrapBody = await bootstrapRes.json();
  assert.equal(bootstrapRes.status, 200, JSON.stringify(bootstrapBody));
  assert.equal(bootstrapBody.status, "executed");
  assert.equal((bootstrapBody.data.key ?? bootstrapBody.data.result).status, KEY_STATUS.ACTIVE);

  // 2. Rotate key-pub-1 -> key-pub-2 over HTTP (key-pub-1 becomes ROTATED, key-pub-2 becomes ACTIVE)
  const postBootstrapRevision = db.prepare("SELECT revision AS authority_revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("tenant-e2e-001").authority_revision;
  const rotateRes = await fetch(baseUrl + "/api/v1/authority/signing-keys", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + validToken
    },
    body: JSON.stringify({
      operation: "rotate",
      payload: {
        tenantId: "tenant-e2e-001",
        institutionId: "inst-e2e-001",
        authorityRef: "pub-auth-2",
        currentKeyId: "key-pub-1",
        expectedAuthorityRevision: postBootstrapRevision,
        replacementKey: {
          keyId: "key-pub-2",
          ownerActorRef: "actor-key-custodian-1",
          keyRole: "policy_publication",
          scopeType: "institution",
          algorithm: "RS256",
          publicJwk: pubJwk2,
          validFrom: "2026-01-01T00:00:00.000Z",
          validUntil: "2027-12-31T00:00:00.000Z"
        }
      }
    })
  });
  const rotateBody = await rotateRes.json();
  assert.equal(rotateRes.status, 200, JSON.stringify(rotateBody));
  const rotated = rotateBody.data.result ?? rotateBody.data;
  assert.equal(rotated.previousKey.status, KEY_STATUS.ROTATED);
  assert.equal(rotated.activeKey.status, KEY_STATUS.ACTIVE);
});

test("HTTP-to-SQLite end-to-end: enforces distributedConsistency pre-commit fence across POST /api/v1/events", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048
  });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key-1", use: "sig", alg: "RS256" };

  const tracker = createDistributedRevisionTracker();
  const leases = createDistributedLeaseManager({
    trustedIssuers: new Set(["coordinator-e2e-1"])
  });

  let seededRevision = 1;

  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41106",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: join(mkdtempSync(join(tmpdir(), "uep-test-")), "uep.sqlite"),
      UEP_SQLITE_PATH: ":memory:"
    },
    distributedConsistency: {
      evaluatePreCommit: ({ trustedContext, operationContext, authorizationEvidence, commitAt }) => {
        const evalRevision = authorizationEvidence.authority_revision.revision;
        const freshness = tracker.evaluateFreshness({
          tenantId: trustedContext.tenant.tenant_id,
          authorityScope: `institution:${trustedContext.resource.record_owner_institution_id}`,
          candidateRevision: evalRevision,
          observedAt: "2026-12-06T11:59:59.500Z",
          now: commitAt,
          riskClass: RISK_CLASS.HIGH
        });
        if (!freshness.valid) {
          return { allow_commit: false, reason: freshness.reason };
        }
        const leaseCheck = leases.verifyAndConsumeLease({
          lease: {
            lease_id: "lease-e2e-1",
            issuer_ref: "coordinator-e2e-1",
            tenant_id: "tenant-e2e-001",
            institution_id: "inst-e2e-001",
            actor_ref: "actor-001",
            action: "event.submission.create",
            resource_ref: "resource-001",
            fencing_revision: seededRevision,
            valid_from: "2026-12-06T11:59:55.000Z",
            valid_until: "2026-12-06T12:00:10.000Z"
          },
          operationContext: {
            tenant_id: operationContext.tenant_id,
            institution_id: trustedContext.resource.record_owner_institution_id,
            actor_ref: operationContext.actor_ref,
            action: operationContext.action,
            resource_ref: operationContext.resource_ref
          },
          now: commitAt
        });
        if (!leaseCheck.valid) {
          return { allow_commit: false, reason: `lease_${leaseCheck.status}` };
        }
        return evaluateInFlightCommitConsistency({
          evaluatedRevision: evalRevision,
          currentAuthoritativeRevision: seededRevision,
          revokedAt: null,
          commitAt
        });
      }
    },
    applicationCompositionOptions: ({ database }) => {
      seedEndToEndAuthority(database);
      database.prepare("INSERT OR IGNORE INTO tenant_authority_revisions (tenant_id, revision, updated_at) VALUES (?, 1, ?)").run("tenant-e2e-001", "2026-01-01T00:00:00.000Z");
      seededRevision = database.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("tenant-e2e-001").revision;
      tracker.observeAuthoritativeRevision({
        tenantId: "tenant-e2e-001",
        authorityScope: "institution:inst-e2e-001",
        revision: seededRevision,
        observedAt: "2026-12-06T11:59:59.500Z"
      });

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
          resolvePolicyKey: () => "event-ingestion-policy",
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
          checkPolicyRevocation: async () => ({
            verified: true,
            revoked: false
          })
        },
        resolveSubmissionContext: async () => ({
          resource_ref: "resource-001",
          tenant_context: "tenant-e2e-001",
          institution_context: "inst-e2e-001",
          purpose: "instruction",
          enforcement_context: "pep-http-001"
        }),
        policyEvaluator: async ({ policy_information }) => ({
          outcome: AUTHORIZATION_OUTCOME.PERMIT,
          reason_code: "authorized_institution_submission",
          obligations: [],
          evidence_references: ["pa-001"],
          enforcement_point_ref: "pep-http-001",
          policy_references: [...policy_information.policy_authority.policy_references],
          policy_version: policy_information.policy_authority.policy_version,
          validity: {
            valid_from: FIXED_NOW_ISO,
            valid_until: "2026-12-06T12:05:00.000Z"
          }
        }),
        verifyAuthenticity: async () => true,
        checkRevocation: async () => ({ verified: true, revoked: false }),
        verifyDependencySnapshot: async () => ({ verified: true, current: true }),
        verifyObligations: async () => ({ verified: true, satisfied: true })
      };
    }
  });

  const address = await runtime.start();
  t.after(() => runtime.stop());

  const baseUrl = `http://127.0.0.1:${address.port}`;
  const nowSec = Math.floor(Date.parse(FIXED_NOW_ISO) / 1000);
  const validToken = createSignedJwt(privateKey, {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "subject-001",
    iat: nowSec - 10,
    exp: nowSec + 300
  });

  const buildPayload = (submissionId, eventId) => ({
    submission_id: submissionId,
    event: {
      event_id: eventId,
      event_type: "assessment.completed",
      schema_version: "0.1.0",
      record_scope: "institution_scoped",
      tenant_id: "tenant-e2e-001",
      origin_institution_id: "inst-e2e-001",
      record_owner_institution_id: "inst-e2e-001",
      actor_institution_context: "inst-e2e-001",
      actor_ref: "actor-001",
      source_device_ref: "device-001",
      occurred_at: "2026-12-06T11:59:00.000Z",
      recorded_at: "2026-12-06T11:59:30.000Z",
      payload: { score: 95 }
    }
  });

  // 1. First HTTP request passes distributed consistency pre-commit fence and writes to SQLite
  const firstRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      connection: "close",
      authorization: `Bearer ${validToken}`
    },
    body: JSON.stringify(buildPayload("sub-dc-1", "evt-dc-1"))
  });
  const firstBody = await firstRes.json();
  assert.equal(firstRes.status, 202, JSON.stringify(firstBody));
  assert.equal(firstBody.status, "accepted");

  const db = runtime.getDatabase();
  const persistedFirst = db.prepare("SELECT COUNT(*) AS cnt FROM event_submissions WHERE event_id = ?").get("evt-dc-1");
  assert.equal(persistedFirst.cnt, 1);

  // 2. Second HTTP request replaying consumed lease fails closed (503) without writing to SQLite
  const replayRes = await fetch(`${baseUrl}/api/v1/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      connection: "close",
      authorization: `Bearer ${validToken}`
    },
    body: JSON.stringify(buildPayload("sub-dc-2", "evt-dc-2"))
  });
  assert.equal(replayRes.status, 503);

  const persistedReplay = db.prepare("SELECT COUNT(*) AS cnt FROM event_submissions WHERE event_id = ?").get("evt-dc-2");
  assert.equal(persistedReplay.cnt, 0);
});
