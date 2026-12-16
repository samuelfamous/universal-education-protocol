import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import {
  createRequestScopedIdentity,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

// Item 84: the deferred limitation from the trusted-identity item. The
// trusted-context providers are bound to one request's verified principal,
// but shared services take one resolver when built, so there was no way to
// give the domain layer verified identity in a server. Requests now run
// inside a scope that carries the HTTP layer's verified principal, and the
// domain layer resolves identity from the server's identity authority.

const T = "2026-12-03T00:00:00.000Z";
async function withAuthority(run) {
  const dir = mkdtempSync(join(tmpdir(), "uep-req-identity-"));
  const db = new DatabaseSync(join(dir, "authority.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    db.exec(`
      INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES ('tenant-1', 'Tenant One', 'active', '${T}', '${T}');
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES ('institution-1', 'Institution One', 'active', '${T}', '${T}');
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES ('institution-2', 'Institution Two', 'active', '${T}', '${T}');
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'institution-1', 'active', '${T}', '${T}');
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'institution-2', 'active', '${T}', '${T}');
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('actor-1', 'person', 'active', '${T}', '${T}');
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('actor-2', 'person', 'active', '${T}', '${T}');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('identity-1', 'actor-1', 'https://issuer.example', 'subject-1', 'active', '${T}');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('identity-2', 'actor-2', 'https://issuer.example', 'subject-2', 'active', '${T}');
      INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES ('tm-1', 'tenant-1', 'actor-1', 'active', '${T}', NULL, '${T}', '${T}');
      INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES ('tm-2', 'tenant-1', 'actor-2', 'active', '${T}', NULL, '${T}', '${T}');
      INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES ('m-1', 'tenant-1', 'institution-1', 'actor-1', 'active', '${T}', '${T}');
      INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES ('m-2', 'tenant-1', 'institution-2', 'actor-2', 'active', '${T}', '${T}');
    `);
    await run(createSqliteIdentityAuthorityRepository(db));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const principal = (subject) => ({ verified: true, issuer: "https://issuer.example", subject });
const claim1 = { actor_ref: "actor-1", tenant_id: "tenant-1", institution_id: "institution-1" };
const claim2 = { actor_ref: "actor-2", tenant_id: "tenant-1", institution_id: "institution-2" };

test("inside a request, identity is verified against the server's authority", async () => {
  await withAuthority(async (repository) => {
    const scoped = createRequestScopedIdentity({ repository });
    const resolved = await scoped.runWithAuthenticatedPrincipal(principal("subject-1"), () => scoped.resolveVerifiedActor(claim1));
    assert.equal(resolved.verified, true);
    assert.equal(resolved.actor_ref, "actor-1");
    assert.equal(resolved.identity_assurance, "VERIFIED");
  });
});

test("outside a request there is no principal, and identity is unverified", async () => {
  await withAuthority(async (repository) => {
    const scoped = createRequestScopedIdentity({ repository });
    const resolved = await scoped.resolveVerifiedActor(claim1);
    assert.equal(resolved.verified, false);
    assert.equal(resolved.reason, "identity_providers_unavailable");
  });
});

test("a caller cannot claim another actor, tenant or institution than the request's principal", async () => {
  await withAuthority(async (repository) => {
    const scoped = createRequestScopedIdentity({ repository });
    const asActor1 = (claims) => scoped.runWithAuthenticatedPrincipal(principal("subject-1"), () => scoped.resolveVerifiedActor(claims));
    assert.equal((await asActor1(claim2)).reason, "actor_claim_mismatch");
    assert.equal((await asActor1({ ...claim1, tenant_id: "tenant-2" })).verified, false);
    assert.equal((await asActor1({ ...claim1, institution_id: "institution-2" })).verified, false);
    const unknown = await scoped.runWithAuthenticatedPrincipal(principal("subject-unknown"), () => scoped.resolveVerifiedActor(claim1));
    assert.equal(unknown.reason, "actor_unverified");
  });
});

test("an unverified principal cannot open a request scope", async () => {
  await withAuthority(async (repository) => {
    const scoped = createRequestScopedIdentity({ repository });
    assert.throws(() => scoped.runWithAuthenticatedPrincipal({ verified: false, issuer: "x", subject: "y" }, () => null), /REQUEST_PRINCIPAL_UNVERIFIED/);
    assert.throws(() => scoped.runWithAuthenticatedPrincipal(null, () => null), /REQUEST_PRINCIPAL_UNVERIFIED/);
    assert.throws(() => createRequestScopedIdentity({}), /REQUEST_IDENTITY_REPOSITORY_REQUIRED|TypeError/);
  });
});

test("concurrent requests keep their own principals", async () => {
  await withAuthority(async (repository) => {
    const scoped = createRequestScopedIdentity({ repository });
    const pause = () => new Promise((r) => setTimeout(r, 5));
    const [a, b] = await Promise.all([
      scoped.runWithAuthenticatedPrincipal(principal("subject-1"), async () => { await pause(); return scoped.resolveVerifiedActor(claim1); }),
      scoped.runWithAuthenticatedPrincipal(principal("subject-2"), async () => { await pause(); return scoped.resolveVerifiedActor(claim2); }),
    ]);
    assert.equal(a.actor_ref, "actor-1");
    assert.equal(b.actor_ref, "actor-2");
  });
});

test("shared services with mandatory verified identity authorize only inside a matching request", async () => {
  await withAuthority(async (repository) => {
    const scoped = createRequestScopedIdentity({ repository });
    const catalog = createOmniEdDomainCatalog();
    const authorize = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
    const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: authorize });
    catalog.registerAllOnPlatform(platform);
    await platform.start();
    const shared = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: authorize, resolveVerifiedActor: scoped.resolveVerifiedActor, requireVerifiedIdentity: true });
    const op = (actor_context) => shared.authorization.authorizeOperation({ requesting_domain_id: "institution_governance", action: "identity.register_membership", actor_context });
    const ok = await scoped.runWithAuthenticatedPrincipal(principal("subject-1"), () => op(claim1));
    assert.equal(ok.actor.identity_assurance, "VERIFIED");
    await assert.rejects(() => op(claim1), /IDENTITY_VERIFICATION_FAILED/);
    await assert.rejects(() => scoped.runWithAuthenticatedPrincipal(principal("subject-1"), () => op(claim2)), /IDENTITY_VERIFICATION_FAILED/);
  });
});
