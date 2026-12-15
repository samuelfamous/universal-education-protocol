
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";

const TIMESTAMP = "2026-12-04T00:00:00.000Z";

function withDatabase(callback) {
  const directory = mkdtempSync(join(tmpdir(), "uep-authority-"));
  const database = new DatabaseSync(join(directory, "authority.sqlite"));

  try {
    database.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(database, SQLITE_MIGRATIONS);
    callback(database);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

function withDatabaseAtVersion(version, callback) {
  const directory = mkdtempSync(join(tmpdir(), "uep-authority-upgrade-"));
  const database = new DatabaseSync(join(directory, "authority.sqlite"));

  try {
    database.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(database, SQLITE_MIGRATIONS.slice(0, version));
    callback(database);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

function insertTenant(database, tenantId, displayName = tenantId) {
  database.prepare(`
    INSERT INTO tenants (
      tenant_id, display_name, status, created_at, updated_at
    ) VALUES (?, ?, 'active', ?, ?)
  `).run(tenantId, displayName, TIMESTAMP, TIMESTAMP);
}

test("v16 preserves the identity, tenant, platform, service, and revision schema", () => {
  withDatabase((database) => {
    const result = database.prepare(
      "SELECT version FROM uep_schema_migrations ORDER BY version DESC LIMIT 1"
    ).get();

    assert.equal(result.version, SQLITE_MIGRATIONS.at(-1).version);

    for (const table of [
      "tenants",
      "institutions",
      "tenant_institutions",
      "actors",
      "actor_identities",
      "institution_memberships",
      "resource_ownership",
      "tenant_memberships",
      "platform_system_authority_grants",
      "platform_system_authority_actions",
      "service_principals",
      "service_authority_grants",
      "service_authority_actions",
      "tenant_authority_revisions"
    ]) {
      assert.ok(
        database.prepare(
          "SELECT name FROM sqlite_master WHERE type = ? AND name = ?"
        ).get("table", table),
        table
      );
    }
  });
});

test("new tenants receive an initial authority revision", () => {
  withDatabase((database) => {
    insertTenant(database, "tenant-a", "Tenant A");

    const revision = database.prepare(`
      SELECT tenant_id, revision, updated_at
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get("tenant-a");

    assert.deepEqual({ ...revision }, {
      tenant_id: "tenant-a",
      revision: 1,
      updated_at: TIMESTAMP
    });
  });
});

test("v6 database upgrade backfills authority revisions for existing tenants", () => {
  withDatabaseAtVersion(6, (database) => {
    insertTenant(database, "tenant-a", "Tenant A");
    insertTenant(database, "tenant-b", "Tenant B");

    const result = runSqliteMigrations(
      database,
      SQLITE_MIGRATIONS
    );

    assert.equal(result.currentVersion, SQLITE_MIGRATIONS.at(-1).version);
    assert.equal(result.appliedCount, SQLITE_MIGRATIONS.length - 6);

    const revisions = database.prepare(`
      SELECT tenant_id, revision, updated_at
      FROM tenant_authority_revisions
      ORDER BY tenant_id
    `).all();

    assert.deepEqual(
      revisions.map((row) => ({ ...row })),
      [
        {
          tenant_id: "tenant-a",
          revision: 1,
          updated_at: TIMESTAMP
        },
        {
          tenant_id: "tenant-b",
          revision: 1,
          updated_at: TIMESTAMP
        }
      ]
    );
  });
});

test("authority revisions increase when tenant authority relationships change", () => {
  withDatabase((database) => {
    insertTenant(database, "tenant-a", "Tenant A");

    const initialRevision = database.prepare(`
      SELECT revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get("tenant-a").revision;

    database.prepare(`
      INSERT INTO institutions (
        institution_id, display_name, status, created_at, updated_at
      ) VALUES (?, ?, 'active', ?, ?)
    `).run("school-a", "School A", TIMESTAMP, TIMESTAMP);

    database.prepare(`
      INSERT INTO tenant_institutions (
        tenant_id, institution_id, status, created_at, updated_at
      ) VALUES (?, ?, 'active', ?, ?)
    `).run("tenant-a", "school-a", TIMESTAMP, TIMESTAMP);

    const afterRelationshipInsert = database.prepare(`
      SELECT revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get("tenant-a").revision;

    assert.equal(afterRelationshipInsert, initialRevision + 1);

    database.prepare(`
      UPDATE tenant_institutions
      SET status = ?, updated_at = ?
      WHERE tenant_id = ? AND institution_id = ?
    `).run("suspended", TIMESTAMP, "tenant-a", "school-a");

    const afterRelationshipUpdate = database.prepare(`
      SELECT revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get("tenant-a").revision;

    assert.equal(afterRelationshipUpdate, afterRelationshipInsert + 1);
  });
});

test("one tenant can contain multiple independently identified institutions", () => {
  withDatabase((database) => {
    insertTenant(database, "tenant-a", "Tenant A");

    for (const [id, name] of [
      ["school-a", "School A"],
      ["school-b", "School B"]
    ]) {
      database.prepare("INSERT INTO institutions VALUES (?, ?, ?, ?, ?)").run(
        id, name, "active", TIMESTAMP, TIMESTAMP
      );

      database.prepare("INSERT INTO tenant_institutions VALUES (?, ?, ?, ?, ?)").run(
        "tenant-a", id, "active", TIMESTAMP, TIMESTAMP
      );
    }

    assert.equal(database.prepare(
      "SELECT COUNT(*) AS count FROM tenant_institutions WHERE tenant_id = ?"
    ).get("tenant-a").count, 2);
  });
});

test("institution memberships cannot cross tenant-institution boundaries", () => {
  withDatabase((database) => {
    insertTenant(database, "tenant-a", "Tenant A");
    insertTenant(database, "tenant-b", "Tenant B");

    database.prepare("INSERT INTO institutions VALUES (?, ?, ?, ?, ?)").run(
      "school-b", "School B", "active", "now", "now"
    );

    database.prepare("INSERT INTO tenant_institutions VALUES (?, ?, ?, ?, ?)").run(
      "tenant-b", "school-b", "active", "now", "now"
    );

    database.prepare("INSERT INTO actors VALUES (?, ?, ?, ?, ?)").run(
      "actor-a", "person", "active", "now", "now"
    );

    assert.throws(() => database.prepare(
      "INSERT INTO institution_memberships VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(
      "membership-a",
      "tenant-a",
      "school-b",
      "actor-a",
      "active",
      "now",
      "now"
    ), /FOREIGN KEY/i);
  });
});

test("external identity subjects are unique per issuer and map to canonical actors", () => {
  withDatabase((database) => {
    database.prepare("INSERT INTO actors VALUES (?, ?, ?, ?, ?)").run(
      "actor-a", "person", "active", "now", "now"
    );

    database.prepare("INSERT INTO actors VALUES (?, ?, ?, ?, ?)").run(
      "actor-b", "person", "active", "now", "now"
    );

    database.prepare("INSERT INTO actor_identities VALUES (?, ?, ?, ?, ?, ?)").run(
      "identity-a",
      "actor-a",
      "https://issuer.example",
      "subject-123",
      "active",
      "now"
    );

    assert.throws(() => database.prepare(
      "INSERT INTO actor_identities VALUES (?, ?, ?, ?, ?, ?)"
    ).run(
      "identity-b",
      "actor-b",
      "https://issuer.example",
      "subject-123",
      "active",
      "now"
    ), /UNIQUE/i);
  });
});

test("resource ownership requires a valid tenant institution or explicit platform scope", () => {
  withDatabase((database) => {
    insertTenant(database, "tenant-a", "Tenant A");

    database.prepare("INSERT INTO institutions VALUES (?, ?, ?, ?, ?)").run(
      "school-a", "School A", "active", "now", "now"
    );

    database.prepare("INSERT INTO tenant_institutions VALUES (?, ?, ?, ?, ?)").run(
      "tenant-a", "school-a", "active", "now", "now"
    );

    database.prepare("INSERT INTO resource_ownership (tenant_id, resource_ref, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at, resource_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'institutional_record')").run(
      "tenant-a",
      "resource-a",
      "institution_scoped",
      "school-a",
      null,
      "active",
      "now",
      "now"
    );

    database.prepare("INSERT INTO resource_ownership (tenant_id, resource_ref, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at, resource_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'institutional_record')").run(
      "tenant-a",
      "resource-platform",
      "platform_system_scoped",
      null,
      "uep-core",
      "active",
      "now",
      "now"
    );

    assert.throws(() => database.prepare(
      "INSERT INTO resource_ownership VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      "tenant-a",
      "resource-invalid",
      "institution_scoped",
      null,
      "uep-core",
      "active",
      "now",
      "now",
      "institutional_record"
    ), /CHECK/i);

    assert.throws(() => database.prepare(
      "INSERT INTO resource_ownership VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      "tenant-a",
      "resource-cross-tenant",
      "institution_scoped",
      "missing-school",
      null,
      "active",
      "now",
      "now",
      "institutional_record"
    ), /FOREIGN KEY/i);
  });
});

test("v5 database upgrade preserves identity and backfills tenant membership", () => {
  withDatabaseAtVersion(5, (database) => {
    database.exec(`
      INSERT INTO tenants VALUES
        ('tenant-a', 'Tenant A', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO institutions VALUES
        ('school-a', 'School A', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO tenant_institutions VALUES
        ('tenant-a', 'school-a', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO actors VALUES
        ('person-a', 'person', 'active', '2026-12-01', '2026-12-01'),
        ('person-without-membership', 'person', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO actor_identities VALUES
        ('identity-a', 'person-a', 'https://issuer.example', 'subject-a', 'active', '2026-12-01');

      INSERT INTO institution_memberships VALUES
        ('membership-a', 'tenant-a', 'school-a', 'person-a', 'active', '2026-12-01', '2026-12-02');

      INSERT INTO resource_ownership VALUES
        ('tenant-a', 'resource-a', 'institution_scoped', 'school-a', NULL, 'active', '2026-12-01', '2026-12-01');
    `);

    const beforeIdentity = database.prepare(
      "SELECT * FROM actor_identities WHERE identity_ref = ?"
    ).get("identity-a");

    const beforeResource = database.prepare(
      "SELECT * FROM resource_ownership WHERE tenant_id = ? AND resource_ref = ?"
    ).get("tenant-a", "resource-a");

    const result = runSqliteMigrations(database, SQLITE_MIGRATIONS.slice(0, 6));

    assert.equal(result.currentVersion, 6);
    assert.equal(result.appliedCount, 1);

    assert.deepEqual(
      database.prepare(
        "SELECT * FROM actor_identities WHERE identity_ref = ?"
      ).get("identity-a"),
      beforeIdentity
    );

    assert.deepEqual(
      database.prepare(
        "SELECT * FROM resource_ownership WHERE tenant_id = ? AND resource_ref = ?"
      ).get("tenant-a", "resource-a"),
      beforeResource
    );

    const tenantMembership = database.prepare(
      "SELECT * FROM tenant_memberships WHERE tenant_id = ? AND actor_ref = ?"
    ).get("tenant-a", "person-a");

    assert.ok(tenantMembership);
    assert.equal(tenantMembership.status, "active");
    assert.equal(tenantMembership.valid_from, "2026-12-01");
    assert.equal(tenantMembership.updated_at, "2026-12-02");

    assert.equal(database.prepare(
      "SELECT * FROM tenant_memberships WHERE tenant_id = ? AND actor_ref = ?"
    ).get("tenant-a", "person-without-membership"), undefined);
  });
});

test("v6 authority records enforce service actor type, scope, actions, and revocation history", () => {
  withDatabase((database) => {
    database.exec(`
      INSERT INTO tenants VALUES
        ('tenant-a', 'Tenant A', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO institutions VALUES
        ('school-a', 'School A', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO tenant_institutions VALUES
        ('tenant-a', 'school-a', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO actors VALUES
        ('person-a', 'person', 'active', '2026-12-01', '2026-12-01'),
        ('service-a', 'service', 'active', '2026-12-01', '2026-12-01');

      INSERT INTO platform_system_authority_grants VALUES
        ('platform-grant-a', 'tenant-a', 'person-a', 'uep-core',
         'authority-a', 'owner-a', 'active', '2026-12-01', NULL,
         '2026-12-01', '2026-12-01');

      INSERT INTO platform_system_authority_actions VALUES
        ('platform-grant-a', 'event.disposition.transition', '2026-12-01');

      INSERT INTO service_principals VALUES
        ('service-principal-a', 'tenant-a', 'service-a', 'owner-a',
         'active', '2026-12-01', NULL, '2026-12-01', '2026-12-01');

      INSERT INTO service_authority_grants VALUES
        ('service-grant-a', 'service-principal-a', 'tenant-a',
         'institution', 'school-a', NULL, 'authority-service-a',
         'owner-a', 'active', '2026-12-01', NULL,
         '2026-12-01', '2026-12-01');

      INSERT INTO service_authority_actions VALUES
        ('service-grant-a', 'event.submission.create', '2026-12-01');
    `);

    assert.throws(() => database.prepare(`
      INSERT INTO service_principals VALUES
        ('invalid-person-principal', 'tenant-a', 'person-a', 'owner-a',
         'active', '2026-12-01', NULL, '2026-12-01', '2026-12-01')
    `).run(), /service actor/i);

    assert.throws(() => database.prepare(`
      INSERT INTO service_authority_grants VALUES
        ('invalid-scope-grant', 'service-principal-a', 'tenant-a',
         'institution', NULL, 'uep-core', 'authority-invalid',
         'owner-a', 'active', '2026-12-01', NULL,
         '2026-12-01', '2026-12-01')
    `).run(), /CHECK/i);

    database.prepare(
      "UPDATE service_authority_grants SET status = ?, updated_at = ? WHERE grant_ref = ?"
    ).run("revoked", "2026-12-04", "service-grant-a");

    assert.equal(database.prepare(
      "SELECT status FROM service_authority_grants WHERE grant_ref = ?"
    ).get("service-grant-a").status, "revoked");

    assert.equal(database.prepare(
      "SELECT COUNT(*) AS count FROM service_authority_actions WHERE grant_ref = ?"
    ).get("service-grant-a").count, 1);

    assert.equal(database.prepare(
      "SELECT COUNT(*) AS count FROM platform_system_authority_actions WHERE grant_ref = ?"
    ).get("platform-grant-a").count, 1);
  });
});

function readAuthorityRevision(database, tenantId) {
  return database.prepare(`
    SELECT revision
    FROM tenant_authority_revisions
    WHERE tenant_id = ?
  `).get(tenantId).revision;
}

function assertAuthorityRevisionMutationTimestamp(database, tenantId) {
  const updatedAt = database.prepare(
    "SELECT updated_at FROM tenant_authority_revisions WHERE tenant_id = ?"
  ).get(tenantId).updated_at;

  assert.notEqual(updatedAt, TIMESTAMP);
  assert.equal(new Date(updatedAt).toISOString(), updatedAt);
}

test("actor status changes invalidate every dependent tenant and no unrelated tenant", () => {
  withDatabase((database) => {
    for (const tenantId of ["tenant-a", "tenant-b", "tenant-c"]) {
      insertTenant(database, tenantId);
    }

    database.prepare(`
      INSERT INTO actors VALUES (?, ?, ?, ?, ?)
    `).run("actor-shared", "person", "active", TIMESTAMP, TIMESTAMP);

    for (const tenantId of ["tenant-a", "tenant-b"]) {
      database.prepare(`
        INSERT INTO tenant_memberships VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `membership-${tenantId}`,
        tenantId,
        "actor-shared",
        "active",
        TIMESTAMP,
        null,
        TIMESTAMP,
        TIMESTAMP
      );
    }

    const before = Object.fromEntries(
      ["tenant-a", "tenant-b", "tenant-c"].map((tenantId) => [
        tenantId,
        readAuthorityRevision(database, tenantId)
      ])
    );

    database.prepare(`
      UPDATE actors
      SET status = ?, updated_at = ?
      WHERE actor_ref = ?
    `).run("suspended", "2026-12-05T00:00:00.000Z", "actor-shared");

    assert.equal(readAuthorityRevision(database, "tenant-a"), before["tenant-a"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-b"), before["tenant-b"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-c"), before["tenant-c"]);
  });
});

test("institution status changes invalidate every linked tenant and no unrelated tenant", () => {
  withDatabase((database) => {
    for (const tenantId of ["tenant-a", "tenant-b", "tenant-c"]) {
      insertTenant(database, tenantId);
    }

    database.prepare(`
      INSERT INTO institutions VALUES (?, ?, ?, ?, ?)
    `).run("institution-shared", "Shared Institution", "active", TIMESTAMP, TIMESTAMP);

    for (const tenantId of ["tenant-a", "tenant-b"]) {
      database.prepare(`
        INSERT INTO tenant_institutions VALUES (?, ?, ?, ?, ?)
      `).run(tenantId, "institution-shared", "active", TIMESTAMP, TIMESTAMP);
    }

    const before = Object.fromEntries(
      ["tenant-a", "tenant-b", "tenant-c"].map((tenantId) => [
        tenantId,
        readAuthorityRevision(database, tenantId)
      ])
    );

    database.prepare(`
      UPDATE institutions
      SET status = ?, updated_at = ?
      WHERE institution_id = ?
    `).run("suspended", "2026-12-05T00:00:00.000Z", "institution-shared");

    assert.equal(readAuthorityRevision(database, "tenant-a"), before["tenant-a"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-b"), before["tenant-b"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-c"), before["tenant-c"]);
  });
});

test("moving platform and service actions between grants invalidates both tenant revisions", () => {
  withDatabase((database) => {
    for (const tenantId of ["tenant-a", "tenant-b", "tenant-c"]) {
      insertTenant(database, tenantId);
    }

    database.prepare(`
      INSERT INTO actors VALUES
        (?, ?, ?, ?, ?),
        (?, ?, ?, ?, ?)
    `).run(
      "person-owner", "person", "active", TIMESTAMP, TIMESTAMP,
      "service-actor", "service", "active", TIMESTAMP, TIMESTAMP
    );

    for (const [grantRef, tenantId] of [
      ["platform-grant-a", "tenant-a"],
      ["platform-grant-b", "tenant-b"]
    ]) {
      database.prepare(`
        INSERT INTO platform_system_authority_grants VALUES
          (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        grantRef, tenantId, "person-owner", "uep-core",
        `authority-${tenantId}`, "accountable-owner", "active",
        TIMESTAMP, null, TIMESTAMP, TIMESTAMP
      );
    }

    database.prepare(`
      INSERT INTO platform_system_authority_actions VALUES (?, ?, ?)
    `).run("platform-grant-a", "event.disposition.transition", TIMESTAMP);

    for (const [principalRef, tenantId] of [
      ["service-principal-a", "tenant-a"],
      ["service-principal-b", "tenant-b"]
    ]) {
      database.prepare(`
        INSERT INTO service_principals VALUES
          (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        principalRef, tenantId, "service-actor", "accountable-owner",
        "active", TIMESTAMP, null, TIMESTAMP, TIMESTAMP
      );
    }

    for (const [grantRef, principalRef, tenantId] of [
      ["service-grant-a", "service-principal-a", "tenant-a"],
      ["service-grant-b", "service-principal-b", "tenant-b"]
    ]) {
      database.prepare(`
        INSERT INTO service_authority_grants VALUES
          (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        grantRef, principalRef, tenantId, "platform_system", null,
        "uep-core", `authority-${tenantId}`, "accountable-owner",
        "active", TIMESTAMP, null, TIMESTAMP, TIMESTAMP
      );
    }

    database.prepare(`
      INSERT INTO service_authority_actions VALUES (?, ?, ?)
    `).run("service-grant-a", "event.submission.create", TIMESTAMP);

    const before = Object.fromEntries(
      ["tenant-a", "tenant-b", "tenant-c"].map((tenantId) => [
        tenantId,
        readAuthorityRevision(database, tenantId)
      ])
    );

    database.prepare(`
      UPDATE platform_system_authority_actions
      SET grant_ref = ?
      WHERE grant_ref = ? AND permitted_action = ?
    `).run("platform-grant-b", "platform-grant-a", "event.disposition.transition");

    assert.equal(readAuthorityRevision(database, "tenant-a"), before["tenant-a"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-b"), before["tenant-b"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-c"), before["tenant-c"]);

    for (const tenantId of ["tenant-a", "tenant-b"]) {
      assertAuthorityRevisionMutationTimestamp(database, tenantId);
    }

    const afterPlatformMove = Object.fromEntries(
      ["tenant-a", "tenant-b", "tenant-c"].map((tenantId) => [
        tenantId,
        readAuthorityRevision(database, tenantId)
      ])
    );

    database.prepare(`
      UPDATE service_authority_actions
      SET grant_ref = ?
      WHERE grant_ref = ? AND permitted_action = ?
    `).run("service-grant-b", "service-grant-a", "event.submission.create");

    assert.equal(readAuthorityRevision(database, "tenant-a"), afterPlatformMove["tenant-a"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-b"), afterPlatformMove["tenant-b"] + 1);
    assert.equal(readAuthorityRevision(database, "tenant-c"), afterPlatformMove["tenant-c"]);

    for (const tenantId of ["tenant-a", "tenant-b"]) {
      assertAuthorityRevisionMutationTimestamp(database, tenantId);
    }
  });
});

test("tenant closure invalidates authority while metadata updates do not, and revision protections hold", () => {
  withDatabase((database) => {
    insertTenant(database, "tenant-a", "Tenant A");

    const initialRevision = readAuthorityRevision(database, "tenant-a");

    database.prepare(`
      UPDATE tenants
      SET display_name = ?, updated_at = ?
      WHERE tenant_id = ?
    `).run("Renamed Tenant A", "2026-12-05T00:00:00.000Z", "tenant-a");

    assert.equal(readAuthorityRevision(database, "tenant-a"), initialRevision);

    database.prepare(`
      UPDATE tenants
      SET status = ?, updated_at = ?
      WHERE tenant_id = ?
    `).run("closed", "2026-12-05T00:01:00.000Z", "tenant-a");

    assert.equal(readAuthorityRevision(database, "tenant-a"), initialRevision + 1);

    assert.throws(() => database.prepare(`
      DELETE FROM tenants WHERE tenant_id = ?
    `).run("tenant-a"), /must be closed|FOREIGN KEY/i);

    assert.throws(() => database.prepare(`
      UPDATE tenant_authority_revisions
      SET revision = revision + 2
      WHERE tenant_id = ?
    `).run("tenant-a"), /exactly one/i);

    assert.throws(() => database.prepare(`
      DELETE FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).run("tenant-a"), /cannot be deleted/i);
  });
});

test("external identity mutations invalidate old and new actor tenants exactly once", () => {
  withDatabase((database) => {
    for (const tenantId of ["tenant-a", "tenant-b", "tenant-c"]) {
      insertTenant(database, tenantId);
    }

    database.prepare(`
      INSERT INTO actors VALUES
        (?, ?, ?, ?, ?),
        (?, ?, ?, ?, ?)
    `).run(
      "actor-a", "person", "active", TIMESTAMP, TIMESTAMP,
      "actor-b", "person", "active", TIMESTAMP, TIMESTAMP
    );

    for (const [tenantId, actorRef] of [
      ["tenant-a", "actor-a"],
      ["tenant-b", "actor-b"]
    ]) {
      database.prepare(`
        INSERT INTO tenant_memberships VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `membership-${tenantId}`,
        tenantId,
        actorRef,
        "active",
        TIMESTAMP,
        null,
        TIMESTAMP,
        TIMESTAMP
      );
    }

    const tenantIds = ["tenant-a", "tenant-b", "tenant-c"];

    const snapshot = () => Object.fromEntries(
      tenantIds.map((tenantId) => [
        tenantId,
        readAuthorityRevision(database, tenantId)
      ])
    );

    const assertDelta = (before, expected) => {
      for (const tenantId of tenantIds) {
        assert.equal(
          readAuthorityRevision(database, tenantId),
          before[tenantId] + (expected[tenantId] ?? 0),
          `unexpected authority revision for ${tenantId}`
        );
      }
    };

    let before = snapshot();

    database.prepare(`
      INSERT INTO actor_identities VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      "identity-a",
      "actor-a",
      "https://issuer.example",
      "subject-a",
      "active",
      TIMESTAMP
    );

    assertDelta(before, { "tenant-a": 1 });

    before = snapshot();

    database.prepare(`
      UPDATE actor_identities
      SET issuer = ?
      WHERE identity_ref = ?
    `).run("https://issuer-updated.example", "identity-a");

    assertDelta(before, { "tenant-a": 1 });

    before = snapshot();

    database.prepare(`
      UPDATE actor_identities
      SET subject = ?
      WHERE identity_ref = ?
    `).run("subject-updated", "identity-a");

    assertDelta(before, { "tenant-a": 1 });

    before = snapshot();

    database.prepare(`
      UPDATE actor_identities
      SET status = ?
      WHERE identity_ref = ?
    `).run("disabled", "identity-a");

    assertDelta(before, { "tenant-a": 1 });

    before = snapshot();

    database.prepare(`
      UPDATE actor_identities
      SET issuer = issuer,
          subject = subject,
          status = status
      WHERE identity_ref = ?
    `).run("identity-a");

    assertDelta(before, {});

    before = snapshot();

    database.prepare(`
      UPDATE actor_identities
      SET actor_ref = ?
      WHERE identity_ref = ?
    `).run("actor-b", "identity-a");

    assertDelta(before, {
      "tenant-a": 1,
      "tenant-b": 1
    });

    before = snapshot();

    database.prepare(`
      DELETE FROM actor_identities
      WHERE identity_ref = ?
    `).run("identity-a");

    assertDelta(before, { "tenant-b": 1 });
  });
});
