import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:https";
import { createServer as createNetServer } from "node:net";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import canonicalize from "canonicalize";
import { createLocalJWKSet } from "jose";

import { createServerRuntime } from "../src/runtime/server-runtime.mjs";
import { SQLITE_MIGRATIONS } from "../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../src/persistence/sqlite-migration-runner.mjs";
import { KEY_ROLES, KEY_STATUS } from "../src/persistence/sqlite-key-lifecycle.mjs";
import { createAssuredSqliteBackup } from "../src/persistence/database-backup-assurance.mjs";
import { createSqlitePolicyInformationProviders } from "../src/authorization/sqlite-policy-information-point.mjs";
import { AUTHORIZATION_OUTCOME } from "../src/authorization/policy-decision-point.mjs";
import { createCryptographicAuthorityVerifiers } from "../src/security/cryptographic-trust-verifier.mjs";
import { registerSecurityVerifier } from "../src/security/production-provenance.mjs";

const AUDIENCE = "uep-api";
const ISSUER = "https://auth.uep-smoke.org";
const KEY_ID = "uep-smoke-key-1";

function signDetachedGovernance({ keyId, authorityRef, signedAt, payload, privateKey }) {
  const envelopePayload = {
    key_id: keyId,
    authority_ref: authorityRef,
    signed_at: signedAt,
    payload
  };
  const canonicalPayload = canonicalize(envelopePayload);
  const signature = sign("RSA-SHA256", Buffer.from(canonicalPayload, "utf8"), privateKey).toString("base64url");
  return {
    key_id: keyId,
    authority_ref: authorityRef,
    algorithm: "RS256",
    signed_at: signedAt,
    payload,
    signature
  };
}

function createSignedJwt(privateKey, issuer, subject) {
  const nowSec = Math.floor(Date.parse(FIXED_NOW_ISO) / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: KEY_ID };
  const payload = {
    iss: issuer,
    aud: AUDIENCE,
    sub: subject,
    iat: nowSec - 10,
    exp: nowSec + 300
  };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

async function startMockOidcServer(jwk, workRoot) {
  const keyFile = join(workRoot, "oidc-tls.key");
  const certFile = join(workRoot, "oidc-tls.crt");
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyFile, "-out", certFile, "-days", "1",
    "-subj", "/CN=127.0.0.1"
  ], { stdio: "ignore" });
  const tlsOptions = { key: readFileSync(keyFile), cert: readFileSync(certFile) };

  let server;
  const origin = await new Promise((resolve, reject) => {
    server = createServer(tlsOptions, (req, res) => {
      const url = new URL(req.url ?? "/", "https://127.0.0.1");
      if (url.pathname === "/.well-known/openid-configuration") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          issuer: ISSUER,
          jwks_uri: `${ISSUER}/.well-known/jwks.json`
        }));
        return;
      }
      if (url.pathname === "/.well-known/jwks.json") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ keys: [jwk] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      resolve(`https://127.0.0.1:${server.address().port}`);
    });
  });

  return {
    origin,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  };
}

const FIXED_NOW_ISO = "2026-12-06T12:00:00.000Z";
const FIXED_NOW = () => new Date(FIXED_NOW_ISO);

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

async function runSmokeTest() {
  const workRoot = mkdtempSync(join(tmpdir(), "uep-smoke-"));
  const dbPath = join(workRoot, "uep-smoke.sqlite");
  const backupDir = join(workRoot, "backups");
  mkdirSync(backupDir, { recursive: true });

  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: KEY_ID, use: "sig", alg: "RS256" };

  const bootstrapPubKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const bootstrapPubJwk = { ...bootstrapPubKey.publicKey.export({ format: "jwk" }), kid: "key-pub-bootstrap", alg: "RS256", use: "sig" };

  const appKey1 = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const appJwk1 = { ...appKey1.publicKey.export({ format: "jwk" }), kid: "key-app-1", alg: "RS256", use: "sig" };

  const revocKey1 = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const revocJwk1 = { ...revocKey1.publicKey.export({ format: "jwk" }), kid: "key-revoc-1", alg: "RS256", use: "sig" };

  const oidcServer = await startMockOidcServer(jwk, workRoot);
  let runtime;

  try {
    const backupFilePath = join(backupDir, "uep-smoke-backup.sqlite");
    const seedDb = new DatabaseSync(dbPath);
    try {
      runSqliteMigrations(seedDb, SQLITE_MIGRATIONS);
      seedEndToEndAuthority(seedDb);
      createAssuredSqliteBackup(seedDb, backupFilePath, {
        liveDatabasePath: dbPath,
        now: () => new Date().toISOString()
      });
    } finally {
      seedDb.close();
    }

    const freePort = await new Promise((resolve, reject) => {
      const probe = createNetServer();
      probe.once("error", reject);
      probe.listen(0, "127.0.0.1", () => {
        const { port } = probe.address();
        probe.close((err) => (err ? reject(err) : resolve(port)));
      });
    });

    const token = createSignedJwt(privateKey, ISSUER, "subject-001");
    const env = {
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: String(freePort),
      DATABASE_PATH: dbPath,
      UEP_DATABASE_PATH: dbPath,
      UEP_BACKUP_DIR: backupDir,
      OIDC_ISSUER: ISSUER,
      OIDC_AUDIENCE: AUDIENCE,
      OIDC_JWKS_URI: `${ISSUER}/.well-known/jwks.json`,
      SHUTDOWN_TIMEOUT_MS: "1000"
    };

    runtime = createServerRuntime({
      env,
      applicationCompositionOptions: ({ database }) => {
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
            resolvePolicyKey: registerSecurityVerifier((_input) => "event-ingestion-policy", {
              name: "resolvePolicyKey",
              authority: "gov-auth-1",
              sourceModule: "scripts/deployment-smoke-test.mjs"
            }),
            verifyPublicationEvent: registerSecurityVerifier(({ publicationEvents }) => {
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
            }, {
              name: "verifyPublicationEvent",
              authority: "gov-auth-1",
              sourceModule: "scripts/deployment-smoke-test.mjs"
            }),
            verifyApprovals: registerSecurityVerifier(({ approvals }) => ({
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
            }), {
              name: "verifyApprovals",
              authority: "gov-auth-1",
              sourceModule: "scripts/deployment-smoke-test.mjs"
            }),
            checkPolicyRevocation: registerSecurityVerifier(async (_input) => ({
              verified: true,
              revoked: false
            }), {
              name: "checkPolicyRevocation",
              authority: "gov-auth-1",
              sourceModule: "scripts/deployment-smoke-test.mjs"
            })
          },
          resolveSubmissionContext: registerSecurityVerifier(async (_input) => ({
            resource_ref: "resource-001",
            tenant_context: "tenant-e2e-001",
            institution_context: "inst-e2e-001",
            purpose: "instruction",
            enforcement_context: "pep-http-001"
          }), {
            name: "resolveSubmissionContext",
            authority: "gov-auth-1",
            sourceModule: "scripts/deployment-smoke-test.mjs"
          }),
          policyEvaluator: registerSecurityVerifier(async ({ policy_information }) => {
          const hasPermission = policy_information.facts.permissions.some(
            (p) => p.action === "event.submission.create"
          );
          const validity = {
            valid_from: "2026-01-01T00:00:00.000Z",
            valid_until: "2099-12-31T23:59:59.000Z"
          };
          if (!hasPermission) {
            return {
              outcome: "DENY",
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
            outcome: "PERMIT",
            reason_code: "authorized_institution_submission",
            obligations: [],
              evidence_references: ["pa-001"],
            enforcement_point_ref: "pep-http-001",
            policy_references: [...policy_information.policy_authority.policy_references],
            policy_version: policy_information.policy_authority.policy_version,
            validity
          };
        }, {
            name: "policyEvaluator",
            authority: "gov-auth-1",
            sourceModule: "scripts/deployment-smoke-test.mjs"
          }),
          verifyAuthenticity: registerSecurityVerifier(async (_input) => true, {
            name: "verifyAuthenticity",
            authority: "gov-auth-1",
            sourceModule: "scripts/deployment-smoke-test.mjs"
          }),
          checkRevocation: registerSecurityVerifier(async (_input) => ({ verified: true, revoked: false }), {
            name: "checkRevocation",
            authority: "gov-auth-1",
            sourceModule: "scripts/deployment-smoke-test.mjs"
          }),
          verifyDependencySnapshot: registerSecurityVerifier(async (_input) => ({ verified: true, current: true }), {
            name: "verifyDependencySnapshot",
            authority: "gov-auth-1",
            sourceModule: "scripts/deployment-smoke-test.mjs"
          }),
          verifyObligations: registerSecurityVerifier(async (_input) => ({ verified: true, satisfied: true }), {
            name: "verifyObligations",
            authority: "gov-auth-1",
            sourceModule: "scripts/deployment-smoke-test.mjs"
          })
        };
      }
    });

    const address = await runtime.start();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const healthRes = await fetch(`${baseUrl}/health/live`);
    assert.equal(healthRes.status, 200, "Expected /health/live to return 200");
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, "ok");

    const readyRes = await fetch(`${baseUrl}/health/ready`);
    assert.equal(readyRes.status, 200, "Expected /health/ready to return 200");
    const readyBody = await readyRes.json();
    assert.equal(readyBody.status, "ok");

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

    const unauthRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(buildPayload("smoke-sub-unauth", "smoke-evt-unauth"))
    });
    assert.equal(unauthRes.status, 401, "Expected unauthenticated POST /api/v1/events to fail closed with 401");

    const authRes = await fetch(`${baseUrl}/api/v1/events`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "authorization": `Bearer ${token}`
      },
      body: JSON.stringify(buildPayload("smoke-sub-001", "smoke-evt-001"))
    });
    const authBody = await authRes.json();
    assert.equal(authRes.status, 202, `Expected authenticated POST /api/v1/events to return 202, got ${authRes.status}: ${JSON.stringify(authBody)}`);
    assert.equal(authBody.status, "accepted");
    assert.equal(authBody.data?.submission_id, "smoke-sub-001");
    assert.equal(authBody.data?.disposition, "PENDING");

    console.log(JSON.stringify({
      status: "PASS",
      checks: {
        health_live: healthRes.status,
        health_ready: readyRes.status,
        unauthenticated_fail_closed: unauthRes.status,
        authenticated_event_submission: authRes.status,
        submission_id: authBody.data?.submission_id ?? null,
        disposition: authBody.data?.disposition ?? null
      }
    }, null, 2));
  } finally {
    if (runtime) {
      await runtime.stop();
    }
    await oidcServer.close();
    rmSync(workRoot, { recursive: true, force: true });
  }
}

runSmokeTest().catch((error) => {
  console.error(JSON.stringify({
    status: "FAIL",
    error: error?.message ?? String(error)
  }, null, 2));
  process.exitCode = 1;
});
