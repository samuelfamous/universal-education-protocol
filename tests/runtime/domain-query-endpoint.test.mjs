import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import { createHttpApplication } from "../../src/runtime/http-application.mjs";
import { createDomainQueryEndpoint } from "../../src/runtime/domain-command-endpoint.mjs";
import { createRequestScopedIdentity, createOmniEdDomainCatalog, createOmniEdDomainPlatform } from "../../src/domain/index.mjs";

// Item 87: the domain query route. Same identity rules as commands (item 86):
// the actor context comes from the bearer token's verified principal and the
// server's identity authority, never from the body.

const T = "2026-12-03T00:00:00.000Z";
async function withWorld({ authenticate, permit = () => true } = {}, run) {
  const dir = mkdtempSync(join(tmpdir(), "uep-domain-endpoint-"));
  const db = new DatabaseSync(join(dir, "authority.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    db.exec(`
      INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES ('tenant-1', 'Tenant One', 'active', '${T}', '${T}');
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES ('institution-1', 'Institution One', 'active', '${T}', '${T}');
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'institution-1', 'active', '${T}', '${T}');
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('actor-1', 'person', 'active', '${T}', '${T}');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('identity-1', 'actor-1', 'https://issuer.example', 'subject-1', 'active', '${T}');
      INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES ('tm-1', 'tenant-1', 'actor-1', 'active', '${T}', NULL, '${T}', '${T}');
      INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES ('m-1', 'tenant-1', 'institution-1', 'actor-1', 'active', '${T}', '${T}');
    `);
    const scoped = createRequestScopedIdentity({ repository: createSqliteIdentityAuthorityRepository(db) });
    const seen = [];
    const catalog = createOmniEdDomainCatalog();
    const authorize = async (req) => (permit(req) ? { permitted: true, decision: "PERMIT", evidence_ref: "ev-1" } : { permitted: false, decision: "DENY", reason: "denied" });
    const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: authorize });
    catalog.registerAllOnPlatform(platform);
    await platform.start();
    platform.registerQueryHandler({
      domain_id: "classroom_attendance",
      query_name: "get_session_attendance",
      handler: async ({ payload, context }) => { seen.push({ payload, actor: context.actor_context }); return { marks: [] }; },
    });
    const app = createHttpApplication({
      config: { nodeEnv: "test" },
      readinessCheck: async () => ({ ready: true }),
      authenticateRequest: authenticate ?? (async () => ({ status: "authenticated", principal: { verified: true, issuer: "https://issuer.example", subject: "subject-1" } })),
      executeDomainQuery: createDomainQueryEndpoint({ requestScopedIdentity: scoped, dispatchQuery: platform.dispatchQuery }),
    });
    const server = createServer(app);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${server.address().port}/api/v1/domain/queries`;
    const post = async (body) => {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer test" }, body: JSON.stringify(body) });
      return { status: res.status, body: await res.json() };
    };
    try {
      await run({ post, seen, url });
    } finally {
      await new Promise((r) => server.close(r));
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const query = (extra = {}) => ({ domain_id: "classroom_attendance", query_name: "get_session_attendance", actor_ref: "actor-1", tenant_id: "tenant-1", institution_id: "institution-1", payload: { session_id: "s1", tenant_id: "tenant-1" }, ...extra });

test("a verified caller's query reaches the domain with a server-built actor context", async () => {
  await withWorld({}, async ({ post, seen }) => {
    const r = await post(query());
    assert.equal(r.status, 200);
    assert.equal(r.body.data.query_name, "get_session_attendance");
    assert.equal(r.body.data.authoritative_acceptance, false);
    assert.equal(seen[0].actor.actor_ref, "actor-1");
    assert.equal(seen[0].actor.identity_assurance, "VERIFIED");
  });
});

test("query claims that do not match the token, and body-supplied identity, are refused", async () => {
  await withWorld({}, async ({ post, seen }) => {
    assert.equal((await post(query({ institution_id: "institution-2" }))).status, 403);
    assert.equal((await post(query({ actor_ref: "actor-2" }))).status, 403);
    const r = await post(query({ roles: ["PLATFORM_ADMIN"] }));
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, "CALLER_IDENTITY_FIELDS_REFUSED");
    assert.equal((await post(query({ query_name: undefined }))).body.error.code, "INVALID_QUERY");
    assert.equal(seen.length, 0);
  });
});

test("a query needs authentication, and a denied query reaches no handler", async () => {
  await withWorld({ authenticate: async () => ({ status: "unauthenticated" }) }, async ({ post }) => {
    assert.equal((await post(query())).status, 401);
  });
  await withWorld({ permit: () => false }, async ({ post, seen }) => {
    assert.equal((await post(query())).status, 403);
    assert.equal(seen.length, 0);
  });
});

test("the query endpoint needs a dispatcher, and an unconfigured route is unavailable", async () => {
  assert.throws(() => createDomainQueryEndpoint({ requestScopedIdentity: { runWithAuthenticatedPrincipal() {}, resolveVerifiedActor() {} } }), /DOMAIN_ENDPOINT_DISPATCH_REQUIRED/);
});
