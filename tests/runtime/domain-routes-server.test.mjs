import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createLocalJWKSet } from "jose";
import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";
import { createSqlitePolicyInformationProviders } from "../../src/authorization/sqlite-policy-information-point.mjs";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";
import { createProductionDomainPlatform } from "../../src/domain/index.mjs";

// Item 90: the server runtime builds the domain platform once the identity
// authority repository exists, with UEP_DOMAIN_DATA_DIR, and serves the domain
// routes end to end: OIDC bearer token, verified identity, file-backed slice.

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

const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });

function runtimeWith({ env, domainPlatformFactory, port }) {
  let sharedDb = null;
  const runtime = createServerRuntime({
    env: { NODE_ENV: "test", HOST: "127.0.0.1", PORT: String(port), DATABASE_PATH: ":memory:", UEP_DATABASE_PATH: path.join(fs.mkdtempSync(path.join(os.tmpdir(), "uep-dom-e2e-")), "uep.sqlite"), UEP_SQLITE_PATH: ":memory:", ...env },
    domainPlatformFactory,
    applicationCompositionOptions: ({ database }) => {
      sharedDb = database;
      seedRecordsRuntimeAuthority(database);
      database.prepare("INSERT OR IGNORE INTO tenant_authority_revisions (tenant_id, revision, updated_at) VALUES (?, 1, ?)")
        .run("tenant-rec-001", "2026-01-01T00:00:00.000Z");

      return {
        now: E2E_NOW,
        oidcOptions: {
          issuer: E2E_ISSUER,
          audience: E2E_AUDIENCE,
          jwksUri: `${E2E_ISSUER}/.well-known/jwks.json`,
          now: E2E_NOW,
          keySet: createLocalJWKSet({ keys: [globalThis.__domainE2EJwk] })
        },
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
  return runtime;
}

test("the server runtime serves domain commands and queries end to end", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "records-key-1", use: "sig", alg: "RS256" };
  globalThis.__domainE2EJwk = jwk;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-domain-data-"));
  const calls = [];
  const runtime = runtimeWith({
    port: 41196,
    env: { UEP_DOMAIN_DATA_DIR: dataDir },
    domainPlatformFactory: async (args) => {
      calls.push(args);
      return createProductionDomainPlatform({ env: args.env, dataDir: args.dataDir, authorizeUepAction: permit, identityAuthorityRepository: args.identityAuthorityRepository });
    },
  });
  const address = await runtime.start();
  t.after(() => runtime.stop());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].dataDir, dataDir);
  const base = `http://127.0.0.1:${address.port}/api/v1/domain`;
  const nowSec = Math.floor(Date.parse(E2E_NOW_ISO) / 1000);
  const jwt = signRs256Jwt(privateKey, { iss: E2E_ISSUER, aud: E2E_AUDIENCE, sub: "sub-registrar-a", iat: nowSec - 10, exp: nowSec + 300 });
  const post = async (route, body, token = jwt) => {
    const res = await fetch(`${base}/${route}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const claim = { actor_ref: "actor-registrar-a", tenant_id: "tenant-rec-001", institution_id: "inst-issuer-a" };
  const unauth = await post("commands", {}, null);
  assert.equal(unauth.status, 401);
  const receipt = { receipt_ref: "r-1", learner_ref: "learner-1", amount_minor: 5000, currency: "NGN", tenant_id: "tenant-rec-001", institution_id: "inst-issuer-a" };
  const sent = await post("commands", { ...claim, domain_id: "finance_and_bursary", command_name: "record_fee_receipt", payload: receipt });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const balance = await post("queries", { ...claim, domain_id: "finance_and_bursary", query_name: "get_learner_fee_balance", payload: { learner_ref: "learner-1", tenant_id: "tenant-rec-001" } });
  assert.equal(balance.status, 200, JSON.stringify(balance.body));
  assert.equal(balance.body.data.result.receipt_count, 1);
  const other = await post("commands", { ...claim, institution_id: "inst-recipient-b", domain_id: "finance_and_bursary", command_name: "record_fee_receipt", payload: { ...receipt, receipt_ref: "r-2", institution_id: "inst-recipient-b" } });
  assert.equal(other.status, 403);
  assert.ok(fs.existsSync(path.join(dataDir, "finance-and-collaboration.sqlite")));
});

test("without a domain platform factory, the domain routes answer unavailable", async (t) => {
  const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  globalThis.__domainE2EJwk = { ...publicKey.export({ format: "jwk" }), kid: "records-key-1", use: "sig", alg: "RS256" };
  const runtime = runtimeWith({ port: 41197, env: {}, domainPlatformFactory: null });
  const address = await runtime.start();
  t.after(() => runtime.stop());
  const res = await fetch(`http://127.0.0.1:${address.port}/api/v1/domain/commands`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.ok([401, 503].includes(res.status));
});

test("a domain platform factory must be a function", () => {
  assert.throws(() => createServerRuntime({ env: { NODE_ENV: "test" }, domainPlatformFactory: "nope" }), /domainPlatformFactory must be a function/);
});

// Item 96: membership changes made through the running server change who is
// accepted at sign-in. The factory receives a membership writer built on the
// identity authority's database.
test("a member revoked through the server's domain routes is refused on their next request", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  globalThis.__domainE2EJwk = { ...publicKey.export({ format: "jwk" }), kid: "records-key-1", use: "sig", alg: "RS256" };
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-domain-members-"));
  const calls = [];
  const runtime = runtimeWith({
    port: 41198,
    env: { UEP_DOMAIN_DATA_DIR: dataDir },
    domainPlatformFactory: async (args) => {
      calls.push(args);
      return createProductionDomainPlatform({ env: args.env, dataDir: args.dataDir, authorizeUepAction: permit, identityAuthorityRepository: args.identityAuthorityRepository, membershipAuthorityWriter: args.membershipAuthorityWriter });
    },
  });
  const address = await runtime.start();
  t.after(() => runtime.stop());
  assert.equal(typeof calls[0].membershipAuthorityWriter?.applyMembershipStatus, "function");
  const base = `http://127.0.0.1:${address.port}/api/v1/domain`;
  const nowSec = Math.floor(Date.parse(E2E_NOW_ISO) / 1000);
  const token = (sub) => signRs256Jwt(privateKey, { iss: E2E_ISSUER, aud: E2E_AUDIENCE, sub, iat: nowSec - 10, exp: nowSec + 300 });
  const post = async (route, body, sub) => {
    const res = await fetch(`${base}/${route}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token(sub)}` }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const scope = { tenant_id: "tenant-rec-001", institution_id: "inst-issuer-a" };
  const asA = { actor_ref: "actor-registrar-a", ...scope };
  const asB = { actor_ref: "actor-registrar-b", ...scope };
  const bQuery = () => post("queries", { ...asB, domain_id: "finance_and_bursary", query_name: "get_learner_fee_balance", payload: { learner_ref: "learner-1", tenant_id: "tenant-rec-001" } }, "sub-registrar-b");

  assert.equal((await bQuery()).status, 403, "not yet a member of this institution");
  const registered = await post("commands", { ...asA, domain_id: "identity_and_access", command_name: "register_membership", payload: { ...scope, actor_ref: "actor-registrar-b", role: "REGISTRAR" } }, "sub-registrar-a");
  assert.equal(registered.status, 200, JSON.stringify(registered.body));
  assert.equal((await bQuery()).status, 200);
  const membership = await post("queries", { ...asA, domain_id: "identity_and_access", query_name: "get_actor_membership", payload: { tenant_id: "tenant-rec-001", actor_ref: "actor-registrar-b" } }, "sub-registrar-a");
  assert.equal(membership.status, 200, JSON.stringify(membership.body));
  assert.match(JSON.stringify(membership.body.data.result), /ACTIVE/);
  const revoked = await post("commands", { ...asA, domain_id: "identity_and_access", command_name: "revoke_membership", payload: { ...scope, actor_ref: "actor-registrar-b", reason: "Left the school." } }, "sub-registrar-a");
  assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
  assert.equal((await bQuery()).status, 403, "the revoked member is refused");
  const elsewhere = await post("queries", { actor_ref: "actor-registrar-b", tenant_id: "tenant-rec-001", institution_id: "inst-recipient-b", domain_id: "finance_and_bursary", query_name: "get_learner_fee_balance", payload: { learner_ref: "learner-1", tenant_id: "tenant-rec-001" } }, "sub-registrar-b");
  assert.equal(elsewhere.status, 200, "membership at another institution is untouched");
});
