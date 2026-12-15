import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { resolveTrustedAuthorizationContext } from "../../src/authorization/trusted-context.mjs";
import {
  createSqliteIdentityAuthorityRepository,
  createSqliteTrustedContextProviders
} from "../../src/authorization/sqlite-identity-authority.mjs";

async function withAuthorityDatabase(run) {
  const directory = mkdtempSync(join(tmpdir(), "uep-authority-"));
  const database = new DatabaseSync(join(directory, "authority.sqlite"));
  try {
    runSqliteMigrations(database, SQLITE_MIGRATIONS);
    database.exec(`
      INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES ('tenant-1', 'Tenant One', 'active', '2026-12-03T00:00:00.000Z', '2026-12-03T00:00:00.000Z');
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES ('institution-1', 'Institution One', 'active', '2026-12-03T00:00:00.000Z', '2026-12-03T00:00:00.000Z');
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'institution-1', 'active', '2026-12-03T00:00:00.000Z', '2026-12-03T00:00:00.000Z');
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('actor-1', 'person', 'active', '2026-12-03T00:00:00.000Z', '2026-12-03T00:00:00.000Z');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('identity-1', 'actor-1', 'https://issuer.example', 'subject-1', 'active', '2026-12-03T00:00:00.000Z');
      INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES ('tenant-membership-1', 'tenant-1', 'actor-1', 'active', '2026-12-03T00:00:00.000Z', NULL, '2026-12-03T00:00:00.000Z', '2026-12-03T00:00:00.000Z');
      INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES ('membership-1', 'tenant-1', 'institution-1', 'actor-1', 'active', '2026-12-03T00:00:00.000Z', '2026-12-03T00:00:00.000Z');
      INSERT INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'resource-1', 'institution_resource', 'institution_scoped', 'institution-1', 'active', '2026-12-03T00:00:00.000Z', '2026-12-03T00:00:00.000Z');
    `);
    await run(database);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

test("SQLite authority repository resolves only active identity and authority records", async () => {
  await withAuthorityDatabase((database) => {
    const repository = createSqliteIdentityAuthorityRepository(database);
    const identity = repository.resolveActorByExternalIdentity({
      issuer: "https://issuer.example",
      subject: "subject-1"
    });
    assert.equal(identity.actor_ref, "actor-1");
    assert.equal(identity.actor_type, "person");
    assert.equal(repository.resolveActorByExternalIdentity({
      issuer: "https://issuer.example", subject: "unknown"
    }), null);
    assert.equal(repository.resolveTenantForActor({
      tenantId: "tenant-1", actorRef: "actor-1"
    }).tenant_id, "tenant-1");
    assert.equal(repository.resolveResource({
      resourceRef: "resource-1", tenantId: "tenant-1"
    }).record_owner_institution_id, "institution-1");
    assert.equal(repository.resolveInstitutionMembership({
      tenantId: "tenant-1",
      institutionId: "institution-1",
      actorRef: "actor-1"
    }).membership_ref, "membership-1");
    assert.equal(repository.resolveResource({
      resourceRef: "resource-1", tenantId: "other-tenant"
    }), null);
  });
});

test("service authority requires active tenant and institution relationships without coupling platform grants to institutions", async () => {
  await withAuthorityDatabase((database) => {
    const timestamp = "2026-12-03T00:00:00.000Z";

      database.prepare(
        "INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
      ).run("service-actor-1", "service", "active", timestamp, timestamp);

      database.prepare(
        "INSERT INTO service_principals (service_principal_ref, tenant_id, actor_ref, accountable_owner_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run("service-principal-1", "tenant-1", "service-actor-1", "owner-1", "active", timestamp, null, timestamp, timestamp);

      const insertGrant = database.prepare(
        "INSERT INTO service_authority_grants (grant_ref, service_principal_ref, tenant_id, authority_scope_type, institution_id, platform_system_scope, authority_ref, accountable_owner_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      );

      insertGrant.run("institution-grant-1", "service-principal-1", "tenant-1", "institution", "institution-1", null, "authority-1", "owner-1", "active", timestamp, null, timestamp, timestamp);
      insertGrant.run("platform-grant-1", "service-principal-1", "tenant-1", "platform_system", null, "uep-core", "authority-2", "owner-1", "active", timestamp, null, timestamp, timestamp);

      const insertAction = database.prepare(
        "INSERT INTO service_authority_actions (grant_ref, permitted_action, created_at) VALUES (?, ?, ?)"
      );

      insertAction.run("institution-grant-1", "event.submission.create", timestamp);
      insertAction.run("platform-grant-1", "event.submission.create", timestamp);

    const repository = createSqliteIdentityAuthorityRepository(database);

    const resolveInstitution = () => repository.resolveServicePrincipal({
      tenantId: "tenant-1",
      actorRef: "service-actor-1",
      institutionId: "institution-1",
      action: "event.submission.create"
    });

    const resolvePlatform = () => repository.resolveServicePrincipal({
      tenantId: "tenant-1",
      actorRef: "service-actor-1",
      platformSystemScope: "uep-core",
      action: "event.submission.create"
    });

    assert.equal(resolveInstitution()?.service_principal_ref, "service-principal-1");
    assert.equal(resolvePlatform()?.service_principal_ref, "service-principal-1");

    database.prepare(
      "UPDATE institutions SET status = ? WHERE institution_id = ?"
    ).run("suspended", "institution-1");

    assert.equal(resolveInstitution(), null);
    assert.equal(resolvePlatform()?.platform_system_scope, "uep-core");

    database.prepare(
      "UPDATE institutions SET status = ? WHERE institution_id = ?"
    ).run("active", "institution-1");

    database.prepare(
      "UPDATE tenant_institutions SET status = ? WHERE tenant_id = ? AND institution_id = ?"
    ).run("ended", "tenant-1", "institution-1");

    assert.equal(resolveInstitution(), null);
    assert.equal(resolvePlatform()?.platform_system_scope, "uep-core");

    database.prepare(
      "UPDATE tenant_institutions SET status = ? WHERE tenant_id = ? AND institution_id = ?"
    ).run("active", "tenant-1", "institution-1");

    database.prepare(
      "UPDATE actors SET status = ? WHERE actor_ref = ?"
    ).run("suspended", "service-actor-1");

    assert.equal(resolveInstitution(), null);
    assert.equal(resolvePlatform(), null);

    database.prepare(
      "UPDATE actors SET status = ? WHERE actor_ref = ?"
    ).run("active", "service-actor-1");

      assert.throws(
      () => database.prepare(
        "UPDATE actors SET actor_type = ? WHERE actor_ref = ?"
      ).run("person", "service-actor-1"),
      /actor type cannot change while service principals exist/
    );

    // The rejected mutation must preserve existing authority.
    assert.notEqual(resolveInstitution(), null);
    assert.notEqual(resolvePlatform(), null);

    database.prepare(
      "UPDATE tenants SET status = ? WHERE tenant_id = ?"
    ).run("suspended", "tenant-1");

    assert.equal(resolveInstitution(), null);
    assert.equal(resolvePlatform(), null);
  });
});

test("SQLite providers resolve an institution-scoped trusted context from an externally verified identity", async () => {
  await withAuthorityDatabase(async (database) => {
    const repository = createSqliteIdentityAuthorityRepository(database);
    const providers = createSqliteTrustedContextProviders({
      repository,
      authenticatedPrincipal: {
        verified: true,
        issuer: "https://issuer.example",
        subject: "subject-1"
      }
    });
    const result = await resolveTrustedAuthorizationContext({
      action: "event.submission.create",
      resource_ref: "resource-1",
      resource_type: "institution_resource",
      tenant_context: { tenant_id: "tenant-1" },
      institution_context: { institution_id: "institution-1" }
    }, providers);
    assert.equal(result.status, "resolved");
    assert.equal(result.trusted, true);
    assert.equal(result.actor.actor_ref, "actor-1");
    assert.equal(result.tenant.tenant_id, "tenant-1");
    assert.equal(result.institutional_membership.membership_ref, "membership-1");
    assert.equal(result.resource.resource_ref, "resource-1");
    assert.equal("authorized" in result, false);
  });
});

test("provider construction rejects an identity that has not been externally verified", () => {
  const repository = {
    resolveActorByExternalIdentity() {},
    resolveTenantForActor() {},
    resolveResource() {},
    resolveInstitutionMembership() {},
    resolvePlatformSystemAuthority() {},
    resolveServicePrincipal() {}
  };
  assert.throws(() => createSqliteTrustedContextProviders({
    repository,
    authenticatedPrincipal: {
      verified: false,
      issuer: "https://issuer.example",
      subject: "subject-1"
    }
  }), /externally verified identity principal/);
});
