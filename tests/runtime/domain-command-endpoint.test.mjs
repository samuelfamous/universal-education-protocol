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
import { createDomainCommandEndpoint } from "../../src/runtime/domain-command-endpoint.mjs";
import { createRequestScopedIdentity, createOmniEdDomainCatalog, createOmniEdDomainPlatform } from "../../src/domain/index.mjs";

// Item 86: the first web API route into the domain layer. The actor context
// the domain platform sees is built from the bearer token's verified
// principal and the server's identity authority, never from the body.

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
    platform.registerCommandHandler({
      domain_id: "classroom_attendance",
      command_name: "record_attendance_mark",
      handler: async ({ payload, context }) => { seen.push({ payload, actor: context.actor_context }); return { authoritative_acceptance: true, data: { recorded: true } }; },
    });
    const app = createHttpApplication({
      config: { nodeEnv: "test" },
      readinessCheck: async () => ({ ready: true }),
      authenticateRequest: authenticate ?? (async () => ({ status: "authenticated", principal: { verified: true, issuer: "https://issuer.example", subject: "subject-1" } })),
      executeDomainCommand: createDomainCommandEndpoint({ requestScopedIdentity: scoped, dispatchCommand: platform.dispatchCommand }),
    });
    const server = createServer(app);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${server.address().port}/api/v1/domain/commands`;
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

const mark = { learner_ref: "learner-1", session_id: "s1", status: "PRESENT", tenant_id: "tenant-1", institution_id: "institution-1" };
const command = (extra = {}) => ({ domain_id: "classroom_attendance", command_name: "record_attendance_mark", actor_ref: "actor-1", tenant_id: "tenant-1", institution_id: "institution-1", payload: mark, ...extra });

test("a verified caller's command reaches the domain with a server-built actor context", async () => {
  await withWorld({}, async ({ post, seen }) => {
    const r = await post(command());
    assert.equal(r.status, 200);
    assert.equal(r.body.status, "accepted");
    assert.equal(r.body.data.authoritative_acceptance, true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].actor.actor_ref, "actor-1");
    assert.equal(seen[0].actor.identity_assurance, "VERIFIED");
  });
});

test("claims that do not match the bearer token's identity are refused before the domain runs", async () => {
  await withWorld({}, async ({ post, seen }) => {
    for (const bad of [command({ actor_ref: "actor-2" }), command({ tenant_id: "tenant-2" }), command({ institution_id: "institution-2" })]) {
      const r = await post(bad);
      assert.equal(r.status, 403);
      assert.equal(r.body.error.code, "IDENTITY_VERIFICATION_FAILED");
    }
    assert.equal(seen.length, 0);
  });
});

test("an identity the server does not know is refused", async () => {
  const stranger = async () => ({ status: "authenticated", principal: { verified: true, issuer: "https://issuer.example", subject: "unknown" } });
  await withWorld({ authenticate: stranger }, async ({ post, seen }) => {
    assert.equal((await post(command())).status, 403);
    assert.equal(seen.length, 0);
  });
});

test("a body cannot supply an actor context, roles or an offline mode", async () => {
  await withWorld({}, async ({ post, seen }) => {
    for (const bad of [command({ actor_context: { actor_ref: "actor-1", roles: ["PLATFORM_ADMIN"] } }), command({ roles: ["PLATFORM_ADMIN"] }), command({ identity_assurance: "VERIFIED" })]) {
      const r = await post(bad);
      assert.equal(r.status, 400);
      assert.equal(r.body.error.code, "CALLER_IDENTITY_FIELDS_REFUSED");
    }
    const offline = await post(command({ execution_mode: "OFFLINE" }));
    assert.equal(offline.body.error.code, "ONLINE_COMMANDS_ONLY");
    assert.equal(seen.length, 0);
  });
});

test("authentication is required, and a policy denial is reported as forbidden", async () => {
  await withWorld({ authenticate: async () => ({ status: "unauthenticated" }) }, async ({ post }) => {
    assert.equal((await post(command())).status, 401);
  });
  await withWorld({ authenticate: async () => { throw new Error("idp down"); } }, async ({ post }) => {
    assert.equal((await post(command())).status, 503);
  });
  await withWorld({ permit: () => false }, async ({ post, seen }) => {
    const r = await post(command());
    assert.equal(r.status, 403);
    assert.equal(r.body.error.code, "UEP_AUTHORIZATION_DENIED");
    assert.equal(seen.length, 0);
  });
});

test("unknown commands and missing fields are rejected without internal detail", async () => {
  await withWorld({}, async ({ post }) => {
    const missing = await post(command({ payload: { learner_ref: "learner-1" } }));
    assert.equal(missing.status, 400);
    assert.doesNotMatch(JSON.stringify(missing.body), /missing required fields: /);
    const unknown = await post(command({ command_name: "no_such_command" }));
    assert.ok([400, 503].includes(unknown.status));
    assert.doesNotMatch(JSON.stringify(unknown.body), /No command handler|Error:/);
  });
});

test("the endpoint needs a request-scoped identity and a dispatcher", () => {
  assert.throws(() => createDomainCommandEndpoint({ dispatchCommand: async () => null }), /DOMAIN_ENDPOINT_IDENTITY_REQUIRED/);
  assert.throws(() => createDomainCommandEndpoint({ requestScopedIdentity: { runWithAuthenticatedPrincipal() {}, resolveVerifiedActor() {} } }), /DOMAIN_ENDPOINT_DISPATCH_REQUIRED/);
});
