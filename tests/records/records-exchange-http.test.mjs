import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createHttpApplication } from "../../src/runtime/http-application.mjs";
import { createSqliteRecordsExchangeRepository } from "../../src/records/sqlite-records-exchange-repository.mjs";

function startTestServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      Promise.resolve(handler(req, res)).catch(() => {
        if (!res.headersSent) {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ status: "error" }));
        }
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`
      });
    });
    server.on("error", reject);
  });
}

function requestJson(baseUrl, { method = "GET", pathAndQuery = "/api/v1/records/exchanges", body = null, token = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathAndQuery, baseUrl);
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(payload !== null
        ? {
            "content-type": "application/json",
            "content-length": Buffer.byteLength(payload)
          }
        : {})
    };
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: `${url.pathname}${url.search}`,
        method,
        headers
      },
      res => {
        const chunks = [];
        res.on("data", c => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({
            statusCode: res.statusCode,
            json: text ? JSON.parse(text) : null
          });
        });
      }
    );
    req.on("error", reject);
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

test("Phase 32.4 HTTP: enforces authentication (401), authorized creation/transition/inspection (200), and denials (403)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "records-http-"));
  const dbPath = path.join(dir, "records.sqlite");
  const repo = createSqliteRecordsExchangeRepository({ dbPath });

  const tokens = new Map([
    ["tok-a", { verified: true, issuer: "https://idp.uep.test", subject: "sub-a", actor_ref: "actor:registrar-a", institutionId: "college-a" }],
    ["tok-b", { verified: true, issuer: "https://idp.uep.test", subject: "sub-b", actor_ref: "actor:registrar-b", institutionId: "college-b" }]
  ]);

  const app = createHttpApplication({
    config: { nodeEnv: "test" },
    readinessCheck: () => ({ ready: true }),
    authenticateRequest: async req => {
      const auth = req.headers.authorization;
      if (!auth || !auth.startsWith("Bearer ")) {
        return { status: "unauthenticated" };
      }
      const p = tokens.get(auth.slice(7));
      if (!p) return { status: "unauthenticated" };
      return { status: "authenticated", principal: p };
    },
    manageRecordsExchange: async ({ command, authenticatedPrincipal }) => {
      const principal = tokens.get([...tokens.values()].find(v => v.subject === authenticatedPrincipal.subject)?.actor_ref ? "" : "")
        ?? [...tokens.values()].find(v => v.subject === authenticatedPrincipal.subject);

      if (command.operation === "create") {
        if (principal.institutionId !== command.payload.request.issuerInstitutionId) {
          return { status: "denied", reason: "policy_denied" };
        }
        const ex = repo.create(command.payload.request);
        return { status: "executed", data: { exchange: ex } };
      }

      if (command.operation === "transition") {
        const ex = repo.get(command.payload.exchangeId, command.payload.tenantId);
        const owner = ["RECEIVED", "VALIDATING"].includes(ex.state)
          ? ex.issuerInstitutionId
          : ex.recipientInstitutionId;
        if (principal.institutionId !== owner) {
          return { status: "denied", reason: "policy_denied" };
        }
        const updated = repo.transition({
          exchangeId: command.payload.exchangeId,
          tenantId: command.payload.tenantId,
          expectedVersion: command.payload.expectedVersion,
          nextState: command.payload.nextState,
          actor: principal.actor_ref,
          reason: command.payload.reason ?? null
        });
        return { status: "executed", data: { exchange: updated } };
      }

      if (command.operation === "inspect") {
        const ex = repo.get(command.payload.exchangeId, command.payload.tenantId);
        if (
          ex.issuerInstitutionId !== command.payload.institutionId &&
          ex.recipientInstitutionId !== command.payload.institutionId
        ) {
          return { status: "denied", reason: "policy_denied" };
        }
        return {
          status: "executed",
          data: {
            exchange: ex,
            events: repo.listEvents(ex.exchangeId, command.payload.tenantId)
          }
        };
      }

      return { status: "unavailable", reason: "unsupported" };
    }
  });

  const { server, url } = await startTestServer(app);
  try {
  // 1. Missing token -> 401
    const unauth = await requestJson(url, { method: "POST", body: {} });
    assert.equal(unauth.statusCode, 401);

    // 2. Issuer creates exchange -> 200
    const created = await requestJson(url, {
      method: "POST",
      token: "tok-a",
      body: {
        operation: "create",
        payload: {
          request: {
            tenantId: "tenant-alpha",
            issuerInstitutionId: "college-a",
            recipientInstitutionId: "college-b",
            recordReference: "opaque-transcript-http-01",
            recordType: "OFFICIAL_TRANSCRIPT",
            purpose: "TRANSFER_CREDIT_EVALUATION",
            idempotencyKey: "http-idem-001"
          }
        }
      }
    });
    assert.equal(created.statusCode, 200);
    const exchangeId = created.json.data.exchange.exchangeId;
  // 3. Recipient attempts premature validation -> 403
    const forbiddenTransition = await requestJson(url, {
      method: "POST",
      token: "tok-b",
      body: {
        operation: "transition",
        payload: {
          tenantId: "tenant-alpha",
          exchangeId,
          expectedVersion: 1,
          nextState: "VALIDATING"
        }
      }
    });
    assert.equal(forbiddenTransition.statusCode, 403);

    // 4. Issuer validates & verifies, then recipient advances -> 200
    const validating = await requestJson(url, {
      method: "POST",
      token: "tok-a",
      body: {
        operation: "transition",
        payload: { tenantId: "tenant-alpha", exchangeId, expectedVersion: 1, nextState: "VALIDATING" }
      }
    });
    assert.equal(validating.statusCode, 200);

    const verified = await requestJson(url, {
      method: "POST",
      token: "tok-a",
      body: {
        operation: "transition",
        payload: {
          tenantId: "tenant-alpha",
          exchangeId,
          expectedVersion: validating.json.data.exchange.version,
          nextState: "VERIFIED"
        }
      }
    });
    assert.equal(verified.statusCode, 200);

    const evalPending = await requestJson(url, {
      method: "POST",
      token: "tok-b",
      body: {
        operation: "transition",
        payload: {
          tenantId: "tenant-alpha",
          exchangeId,
          expectedVersion: verified.json.data.exchange.version,
          nextState: "EVALUATION_PENDING"
        }
      }
    });
    assert.equal(evalPending.statusCode, 200);

    // 5. Recipient inspects audit trail via GET -> 200
    const inspected = await requestJson(url, {
      method: "GET",
      token: "tok-b",
      pathAndQuery: `/api/v1/records/exchanges?tenantId=tenant-alpha&institutionId=college-b&exchangeId=${encodeURIComponent(exchangeId)}`
    });
    assert.equal(inspected.statusCode, 200);
    assert.equal(inspected.json.data.events.length, 4);
  } finally {
    server.close();
    repo.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createLocalJWKSet } from "jose";
import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";
import { createSqlitePolicyInformationProviders } from "../../src/authorization/sqlite-policy-information-point.mjs";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";

const E2E_NOW_ISO = "2026-12-06T12:00:00.000Z";
const E2E_NOW = () => new Date(E2E_NOW_ISO);
const E2E_ISSUER = "https://identity.records.example.test";
const E2E_AUDIENCE = "uep-api";

function signRs256Jwt(privateKey, payload) {
  const header = { alg: "RS256", typ: "JWT", kid: "records-key-1" };
  const h = Buffer.from(JSON.stringify(header)).toString("base64url");
  const b = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const input = `${h}.${b}`;
  const sig = sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url");
  return `${input}.${sig}`;
}

function seedRecordsRuntimeAuthority(db) {
  const ts = "2026-01-01T00:00:00.000Z";
  const future = "2027-01-01T00:00:00.000Z";

  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-rec-001", "Records Tenant 001", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("inst-issuer-a", "College A", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("inst-recipient-b", "College B", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-rec-001", "inst-issuer-a", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-rec-001", "inst-recipient-b", ts, ts);

  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-registrar-a", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-registrar-b", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-reviewer-rec", ts, ts);

  db.prepare("INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
    .run("ext-rec-a", "actor-registrar-a", E2E_ISSUER, "sub-registrar-a", ts);
  db.prepare("INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)")
    .run("ext-rec-b", "actor-registrar-b", E2E_ISSUER, "sub-registrar-b", ts);

  db.prepare("INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)")
    .run("tmem-rec-a", "tenant-rec-001", "actor-registrar-a", ts, ts, ts);
  db.prepare("INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)")
    .run("tmem-rec-b", "tenant-rec-001", "actor-registrar-b", ts, ts, ts);

  db.prepare("INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)")
    .run("imem-rec-a", "tenant-rec-001", "inst-issuer-a", "actor-registrar-a", ts, ts);
  db.prepare("INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)")
    .run("imem-rec-b", "tenant-rec-001", "inst-recipient-b", "actor-registrar-b", ts, ts);

  db.prepare(`
    INSERT INTO resource_ownership (
      tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at
    ) VALUES (?, ?, 'records_exchange', 'institution_scoped', ?, NULL, 'active', ?, ?)
  `).run("tenant-rec-001", "records-exchange:tenant-rec-001:inst-issuer-a:e2e-idem-001", "inst-issuer-a", ts, ts);

  for (const [permKey, action] of [
    ["perm.records.create", "records.exchange.create"],
    ["perm.records.transition", "records.exchange.transition"],
    ["perm.records.read", "records.exchange.read"]
  ]) {
    db.prepare("INSERT OR IGNORE INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, 'records_exchange', ?, 'active', ?, ?)")
      .run(permKey, action, ts, ts);
  }

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, NULL, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run("pa-rec-a-create", "perm.records.create", "tenant-rec-001", "actor-registrar-a", "inst-issuer-a", "records_exchange", ts, future, "actor-reviewer-rec", "auth-rec", "Issuer create", ts, ts);

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, NULL, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run("pa-rec-a-trans", "perm.records.transition", "tenant-rec-001", "actor-registrar-a", "inst-issuer-a", "records_exchange", ts, future, "actor-reviewer-rec", "auth-rec", "Issuer transition", ts, ts);

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, NULL, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run("pa-rec-b-trans", "perm.records.transition", "tenant-rec-001", "actor-registrar-b", "inst-recipient-b", "records_exchange", ts, future, "actor-reviewer-rec", "auth-rec", "Recipient transition", ts, ts);

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, NULL, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run("pa-rec-b-read", "perm.records.read", "tenant-rec-001", "actor-registrar-b", "inst-recipient-b", "records_exchange", ts, future, "actor-reviewer-rec", "auth-rec", "Recipient inspect", ts, ts);

  const policyDocJson = JSON.stringify({
    rules: [
      { action: "records.exchange.create", effect: "permit" },
      { action: "records.exchange.transition", effect: "permit" },
      { action: "records.exchange.read", effect: "permit" }
    ]
  });
  const contentDigest = `sha256:${createHash("sha256").update(policyDocJson, "utf8").digest("hex")}`;

  for (const [psetRef, pverRef, appRef, pubRef, instId] of [
    ["pset-rec-a", "pver-rec-a", "app-rec-a", "pub-rec-a", "inst-issuer-a"],
    ["pset-rec-b", "pver-rec-b", "app-rec-b", "pub-rec-b", "inst-recipient-b"]
  ]) {
    db.prepare(`
      INSERT INTO authorization_policy_sets (
        policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        policy_key, display_name, status, created_at, updated_at
      ) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)
    `).run(psetRef, "tenant-rec-001", instId, "records-exchange-policy", "Records Exchange Policy", ts, ts);

    db.prepare(`
      INSERT INTO authorization_policy_versions (
        policy_version_ref, policy_set_ref, version_number, policy_document_json,
        content_digest, created_by_actor_ref, created_at
      ) VALUES (?, ?, 1, ?, ?, ?, ?)
    `).run(pverRef, psetRef, policyDocJson, contentDigest, "actor-registrar-a", ts);

    db.prepare(`
      INSERT INTO authorization_policy_approvals (
        approval_ref, policy_version_ref, reviewer_actor_ref, decision,
        authority_ref, reason, decided_at, provenance_ref
      ) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?)
    `).run(appRef, pverRef, "actor-reviewer-rec", "gov-auth-rec", "Quorum approved", ts, "prov-app-rec");

    db.prepare(`
      INSERT INTO authorization_policy_references (
        policy_version_ref, reference_type, reference_ref, created_at
      ) VALUES (?, 'policy', ?, ?)
    `).run(pverRef, `policy-ref-${instId}`, ts);

    db.prepare(`
      INSERT INTO authorization_policy_publication_events (
        publication_event_ref, policy_set_ref, policy_version_ref, event_type,
        actor_ref, authority_ref, provenance_ref, reason, occurred_at
      ) VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?)
    `).run(pubRef, psetRef, pverRef, "actor-reviewer-rec", "gov-auth-rec", "prov-pub-rec", "Initial publication", ts);
  }
}

test("Phase 32.4 full createServerRuntime HTTP-to-SQLite end-to-end with OIDC JWT and PEP/PDP", async t => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "records-key-1", use: "sig", alg: "RS256" };
  let sharedDb = null;

  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41188",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "uep-rec-e2e-")), "uep.sqlite"),
      UEP_SQLITE_PATH: ":memory:"
    },
    applicationCompositionOptions: ({ database }) => {
      sharedDb = database;
      seedRecordsRuntimeAuthority(database);
      database.prepare("INSERT OR IGNORE INTO tenant_authority_revisions (tenant_id, revision, updated_at) VALUES (?, 1, ?)")
        .run("tenant-rec-001", "2026-01-01T00:00:00.000Z");

      const recordsExchangeRepository = createSqliteRecordsExchangeRepository({
        db: database,
        resolveTenantAuthorityRevision: tenantId => {
          const row = database.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get(tenantId);
          return row ? Number(row.revision) : null;
        },
        clock: () => E2E_NOW_ISO
      });

      return {
        now: E2E_NOW,
        oidcOptions: {
          issuer: E2E_ISSUER,
          audience: E2E_AUDIENCE,
          jwksUri: `${E2E_ISSUER}/.well-known/jwks.json`,
          now: E2E_NOW,
          keySet: createLocalJWKSet({ keys: [jwk] })
        },
        recordsExchangeRepository,
        policyInformationProviders: createSqlitePolicyInformationProviders(database, { now: E2E_NOW }),
        policyAuthorityOptions: {
          resolvePolicyKey: () => "records-exchange-policy",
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
            governance_policy_ref: "gov-policy-rec",
            governance_policy_version: "1.0",
            reviewed_approval_refs: approvals.map(a => a.approval_ref),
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
          resource_ref: "records-exchange:tenant-rec-001:inst-issuer-a:e2e-idem-001",
          tenant_context: "tenant-rec-001",
          institution_context: "inst-issuer-a",
          purpose: "records_exchange",
          enforcement_context: "records_exchange_workflow"
        }),
        policyEvaluator: async ({ action, request, policy_information, operationContext }) => {
          const targetAction = action ?? operationContext?.action ?? request?.action;
          const permForAction = {
            "records.exchange.create": "perm.records.create",
            "records.exchange.transition": "perm.records.transition",
            "records.exchange.read": "perm.records.read"
          }[targetAction];
          const hasPermission = policy_information.facts.permissions.some(
            p => p.action === targetAction || p.permission_key === permForAction
          );
          const validity = {
            valid_from: E2E_NOW_ISO,
            valid_until: "2026-12-06T12:05:00.000Z"
          };
          if (!hasPermission) {
            return {
              outcome: AUTHORIZATION_OUTCOME.DENY,
              reason_code: "policy_denied",
              obligations: [],
              evidence_references: ["pa-rec-deny"],
              enforcement_point_ref: "records_exchange_workflow",
              policy_references: [...policy_information.policy_authority.policy_references],
              policy_version: policy_information.policy_authority.policy_version,
              validity
            };
          }
          return {
            outcome: AUTHORIZATION_OUTCOME.PERMIT,
            reason_code: "authorized_records_exchange",
            obligations: [],
            evidence_references: ["pa-rec-permit"],
            enforcement_point_ref: "records_exchange_workflow",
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

  const nowSec = Math.floor(Date.parse(E2E_NOW_ISO) / 1000);
  const issuerJwt = signRs256Jwt(privateKey, {
    iss: E2E_ISSUER,
    aud: E2E_AUDIENCE,
    sub: "sub-registrar-a",
    iat: nowSec - 10,
    exp: nowSec + 300
  });
  const recipientJwt = signRs256Jwt(privateKey, {
    iss: E2E_ISSUER,
    aud: E2E_AUDIENCE,
    sub: "sub-registrar-b",
    iat: nowSec - 10,
    exp: nowSec + 300
  });

  let currentRevision = Number(
    sharedDb
      .prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?")
      .get("tenant-rec-001")?.revision ?? 1
  );

  // 1. Unauthenticated POST -> 401
  const unauthRes = await fetch(`${baseUrl}/api/v1/records/exchanges`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  });
  assert.equal(unauthRes.status, 401);

  // 2. Authenticated Issuer POST create -> 200
  const createRes = await fetch(`${baseUrl}/api/v1/records/exchanges`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${issuerJwt}`
    },
    body: JSON.stringify({
      operation: "create",
      payload: {
        expectedAuthorityRevision: currentRevision,
        request: {
          tenantId: "tenant-rec-001",
          issuerInstitutionId: "inst-issuer-a",
          recipientInstitutionId: "inst-recipient-b",
          recordReference: "opaque-transcript-runtime-01",
          recordType: "OFFICIAL_TRANSCRIPT",
          purpose: "TRANSFER_CREDIT_EVALUATION",
          idempotencyKey: "e2e-idem-001"
        }
      }
    })
  });
  assert.equal(createRes.status, 200);
  const createdBody = await createRes.json();
  const exchangeId = createdBody.data.exchange.exchangeId;
  assert.equal(createdBody.data.exchange.state, "RECEIVED");

  // Register exchange resource ownership under issuer for issuer validation stages
  sharedDb.prepare(`
    INSERT INTO resource_ownership (
      tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at
    ) VALUES (?, ?, 'records_exchange', 'institution_scoped', ?, NULL, 'active', ?, ?)
  `).run("tenant-rec-001", `records-exchange:tenant-rec-001:${exchangeId}`, "inst-issuer-a", E2E_NOW_ISO, E2E_NOW_ISO);

  currentRevision = Number(
    sharedDb
      .prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?")
      .get("tenant-rec-001")?.revision ?? 1
  );

  // 3. Recipient attempts premature validation -> 403
  const forbiddenRes = await fetch(`${baseUrl}/api/v1/records/exchanges`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${recipientJwt}`
    },
    body: JSON.stringify({
      operation: "transition",
      payload: {
        tenantId: "tenant-rec-001",
        exchangeId,
        expectedVersion: 1,
        nextState: "VALIDATING",
        expectedAuthorityRevision: currentRevision
      }
    })
  });
  assert.equal(forbiddenRes.status, 403);

  // 4. Issuer validates (v2) and verifies (v3) -> 200
  const validatingRes = await fetch(`${baseUrl}/api/v1/records/exchanges`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${issuerJwt}`
    },
    body: JSON.stringify({
      operation: "transition",
      payload: {
        tenantId: "tenant-rec-001",
        exchangeId,
        expectedVersion: 1,
        nextState: "VALIDATING",
        expectedAuthorityRevision: currentRevision
      }
    })
  });
  assert.equal(validatingRes.status, 200);

  const verifiedRes = await fetch(`${baseUrl}/api/v1/records/exchanges`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${issuerJwt}`
    },
    body: JSON.stringify({
      operation: "transition",
      payload: {
        tenantId: "tenant-rec-001",
        exchangeId,
        expectedVersion: 2,
        nextState: "VERIFIED",
        expectedAuthorityRevision: currentRevision
      }
    })
  });
  assert.equal(verifiedRes.status, 200);

  // Handoff resource ownership to recipient institution once VERIFIED
  sharedDb.prepare(`
    UPDATE resource_ownership
       SET record_owner_institution_id = ?, updated_at = ?
     WHERE tenant_id = ? AND resource_ref = ?
  `).run("inst-recipient-b", E2E_NOW_ISO, "tenant-rec-001", `records-exchange:tenant-rec-001:${exchangeId}`);
  currentRevision = Number(
    sharedDb
      .prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?")
      .get("tenant-rec-001")?.revision ?? 1
  );

  // 5. Recipient transitions to EVALUATION_PENDING (v4) -> 200
  const evalRes = await fetch(`${baseUrl}/api/v1/records/exchanges`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${recipientJwt}`
    },
    body: JSON.stringify({
      operation: "transition",
      payload: {
        tenantId: "tenant-rec-001",
        exchangeId,
        expectedVersion: 3,
        nextState: "EVALUATION_PENDING",
        expectedAuthorityRevision: currentRevision
      }
    })
  });
  assert.equal(evalRes.status, 200);

  // 6. Recipient inspects full audit trail via GET -> 200
  const inspectUrl = `${baseUrl}/api/v1/records/exchanges?tenantId=tenant-rec-001&institutionId=inst-recipient-b&exchangeId=${encodeURIComponent(exchangeId)}`;
  const inspectRes = await fetch(inspectUrl, {
    method: "GET",
    headers: { authorization: `Bearer ${recipientJwt}` }
  });
  assert.equal(inspectRes.status, 200);
  const inspectedBody = await inspectRes.json();
  assert.equal(inspectedBody.data.exchange.state, "EVALUATION_PENDING");
  assert.equal(inspectedBody.data.events.length, 4);
});
