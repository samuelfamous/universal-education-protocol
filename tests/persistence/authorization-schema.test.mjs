import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";

const NOW = "2026-12-05T12:00:00.000Z";
const LATER = "2027-12-05T12:00:00.000Z";

function withDatabase(callback) {
  const directory = mkdtempSync(join(tmpdir(), "uep-authorization-schema-"));
  const database = new DatabaseSync(join(directory, "authorization.sqlite"));
  try {
    database.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(database, SQLITE_MIGRATIONS);
    callback(database);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

function seedAuthority(database) {
  database.exec(`
    INSERT INTO tenants (
      tenant_id, display_name, status, created_at, updated_at
    ) VALUES (
      'tenant-a', 'Tenant A', 'active', '${NOW}', '${NOW}'
    );

    INSERT INTO institutions (
      institution_id, display_name, status, created_at, updated_at
    ) VALUES (
      'institution-a', 'Institution A', 'active', '${NOW}', '${NOW}'
    );

    INSERT INTO tenant_institutions (
      tenant_id, institution_id, status, created_at, updated_at
    ) VALUES (
      'tenant-a', 'institution-a', 'active', '${NOW}', '${NOW}'
    );

    INSERT INTO actors (
      actor_ref, actor_type, status, created_at, updated_at
    ) VALUES
      ('person-a', 'person', 'active', '${NOW}', '${NOW}'),
      ('person-b', 'person', 'active', '${NOW}', '${NOW}'),
      ('person-c', 'person', 'active', '${NOW}', '${NOW}');
  `);
}

function insertInstitutionRole(database, roleRef = "role-a") {
  database.prepare(`
    INSERT INTO authorization_roles (
      role_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      role_key, display_name, status, created_at, updated_at
    ) VALUES (
      ?, 'tenant-a', 'institution', 'institution-a', NULL,
      'teacher', 'Teacher', 'active', ?, ?
    )
  `).run(roleRef, NOW, NOW);
}

function insertPermission(database) {
  database.prepare(`
    INSERT INTO authorization_permissions (
      permission_key, resource_type, action, description,
      status, created_at, updated_at
    ) VALUES (
      'learner.record.read', 'learner_record', 'read',
      'Read a learner record', 'active', ?, ?
    )
  `).run(NOW, NOW);
}

test("v20 is the latest migration and preserves the authorization schema", () => {
  withDatabase((database) => {
    const latest = database.prepare(`
      SELECT version, name FROM uep_schema_migrations ORDER BY version DESC LIMIT 1
    `).get();

    assert.equal(latest.version, SQLITE_MIGRATIONS.at(-1).version);
    assert.equal(
      latest.name,
      SQLITE_MIGRATIONS.at(-1).name
    );
    assert.equal(latest.version, 21);
    assert.equal(latest.name, "bind_resource_ownership_resource_type");

    const v19 = database.prepare(`
      SELECT version, name FROM uep_schema_migrations WHERE version = 19
    `).get();
    assert.equal(v19.name, "enforce_institutional_evidence_authorization_event_order");

    const authColumns = database.prepare(
      "PRAGMA table_info(institutional_evidence_authorizations)"
    ).all().map((col) => col.name);
    assert.ok(
      authColumns.includes("verifier_organization"),
      "migration 20 must add verifier_organization column"
    );

    const v16 = database.prepare(`
      SELECT version, name FROM uep_schema_migrations WHERE version = 16
    `).get();
    assert.equal(v16.name, "fence_signing_key_authority_mutations");

    const v12 = database.prepare(`
      SELECT version, name FROM uep_schema_migrations WHERE version = 12
    `).get();
    assert.equal(v12.name, "harden_authorization_scope_and_revision_integrity");

    const v11 = database.prepare(`
      SELECT version, name FROM uep_schema_migrations WHERE version = 11
    `).get();
    assert.equal(v11.name, "create_scoped_authorization_persistence");

    const expectedTables = [
      "authorization_permissions",
      "authorization_roles",
      "authorization_role_permissions",
      "authorization_role_assignments",
      "authorization_permission_assignments",
      "authorization_relationships",
      "authorization_restrictions",
      "authorization_delegations",
      "authorization_policy_sets",
      "authorization_policy_versions",
      "authorization_policy_approvals",
      "authorization_policy_references",
      "authorization_decisions",
      "authorization_decision_evidence_refs",
      "authorization_policy_publication_events"
    ];

    const tableExists = database.prepare(`
      SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?
    `);

    for (const table of expectedTables) {
      assert.ok(tableExists.get(table), `Missing table: ${table}`);
    }
  });
});

test("v10 to v16 upgrade preserves existing tenant and actor records", () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-authorization-upgrade-"));
  const database = new DatabaseSync(join(directory, "upgrade.sqlite"));
  try {
    database.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(database, SQLITE_MIGRATIONS.slice(0, 10));

    database.exec(`
      INSERT INTO tenants (
        tenant_id, display_name, status, created_at, updated_at
      ) VALUES (
        'tenant-preserved', 'Preserved Tenant', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO actors (
        actor_ref, actor_type, status, created_at, updated_at
      ) VALUES (
        'actor-preserved', 'person', 'active', '${NOW}', '${NOW}'
      );
    `);

    const result = runSqliteMigrations(database, SQLITE_MIGRATIONS);
    assert.equal(result.status, "ready");
    assert.equal(result.currentVersion, SQLITE_MIGRATIONS.at(-1).version);
    assert.equal(result.appliedCount, SQLITE_MIGRATIONS.length - 10);

    assert.equal(
      database.prepare(
        "SELECT display_name FROM tenants WHERE tenant_id = ?"
      ).get("tenant-preserved").display_name,
      "Preserved Tenant"
    );
    assert.equal(
      database.prepare(
        "SELECT actor_type FROM actors WHERE actor_ref = ?"
      ).get("actor-preserved").actor_type,
      "person"
    );
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("role permissions and assignments require existing authority records", () => {
  withDatabase((database) => {
    seedAuthority(database);
    insertInstitutionRole(database);
    insertPermission(database);

    database.prepare(`
      INSERT INTO authorization_role_permissions (
        role_ref, permission_key, created_at, created_by_actor_ref
      ) VALUES ('role-a', 'learner.record.read', ?, 'person-a')
    `).run(NOW);

    database.prepare(`
      INSERT INTO authorization_role_assignments (
        assignment_ref, role_ref, tenant_id, actor_ref,
        scope_type, institution_id, platform_system_scope,
        status, valid_from, valid_until, granted_by_actor_ref,
        authority_ref, reason, created_at, updated_at
      ) VALUES (
        'assignment-a', 'role-a', 'tenant-a', 'person-b',
        'institution', 'institution-a', NULL,
        'active', ?, ?, 'person-a',
        'authority-001', 'Approved teaching assignment', ?, ?
      )
    `).run(NOW, LATER, NOW, NOW);

    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count FROM authorization_role_permissions
      `).get().count,
      1
    );
    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count FROM authorization_role_assignments WHERE actor_ref = 'person-b'
      `).get().count,
      1
    );
  });
});

test("role assignment cannot cross the role's institutional scope", () => {
  withDatabase((database) => {
    seedAuthority(database);
    insertInstitutionRole(database);

    assert.throws(() => {
      database.prepare(`
        INSERT INTO authorization_role_assignments (
          assignment_ref, role_ref, tenant_id, actor_ref,
          scope_type, institution_id, platform_system_scope,
          status, valid_from, valid_until, granted_by_actor_ref,
          authority_ref, reason, created_at, updated_at
        ) VALUES (
          'assignment-invalid', 'role-a', 'tenant-a', 'person-b',
          'platform_system', NULL, 'global-system',
          'active', ?, ?, 'person-a',
          'authority-001', 'Invalid scope test', ?, ?
        )
      `).run(NOW, LATER, NOW, NOW);
    }, /scope does not match/i);
  });
});

test("institution-scoped records cannot reference another tenant's institution", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.exec(`
      INSERT INTO tenants (
        tenant_id, display_name, status, created_at, updated_at
      ) VALUES (
        'tenant-b', 'Tenant B', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO institutions (
        institution_id, display_name, status, created_at, updated_at
      ) VALUES (
        'institution-b', 'Institution B', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO tenant_institutions (
        tenant_id, institution_id, status, created_at, updated_at
      ) VALUES (
        'tenant-b', 'institution-b', 'active', '${NOW}', '${NOW}'
      );
    `);

    assert.throws(() => {
      database.prepare(`
        INSERT INTO authorization_decisions (
          decision_ref, request_ref, tenant_id, scope_type,
          institution_id, platform_system_scope, actor_ref,
          action, resource_type, resource_ref, outcome,
          policy_version_ref, enforcement_point, reason_code,
          evaluated_at, valid_until, correlation_ref
        ) VALUES (
          'decision-invalid', 'request-invalid', 'tenant-a', 'institution',
          'institution-b', NULL, 'person-a',
          'learner.record.read', 'learner_record', 'learner-001', 'DENY',
          NULL, 'test-pep', 'test-denial',
          ?, ?, NULL
        )
      `).run(NOW, LATER);
    });
  });
});

test("a relationship record does not create a role or permission assignment", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.prepare(`
      INSERT INTO authorization_relationships (
        relationship_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        subject_actor_ref, object_type, object_ref, relationship_type,
        status, valid_from, valid_until, authority_ref, provenance_ref,
        created_at, updated_at
      ) VALUES (
        'relationship-a', 'tenant-a', 'institution', 'institution-a', NULL,
        'person-b', 'learner', 'learner-001', 'teacher_of',
        'active', ?, ?, 'authority-001', 'source-001',
        ?, ?
      )
    `).run(NOW, LATER, NOW, NOW);

    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count FROM authorization_relationships WHERE subject_actor_ref = 'person-b'
      `).get().count,
      1
    );
    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count FROM authorization_role_assignments WHERE actor_ref = 'person-b'
      `).get().count,
      0
    );
    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count FROM authorization_permission_assignments WHERE actor_ref = 'person-b'
      `).get().count,
      0
    );
  });
});

test("obligations require valid JSON and deny restrictions cannot carry obligations", () => {
  withDatabase((database) => {
    seedAuthority(database);

    assert.throws(() => {
      database.prepare(`
        INSERT INTO authorization_restrictions (
          restriction_ref, tenant_id, scope_type, institution_id, platform_system_scope,
          subject_actor_ref, resource_type, resource_ref, action,
          effect, restriction_key, obligation_json, status,
          valid_from, valid_until, authority_ref, provenance_ref,
          reason, created_at, updated_at
        ) VALUES (
          'restriction-invalid', 'tenant-a', 'institution', 'institution-a', NULL,
          'person-b', 'learner_record', 'learner-001', 'read',
          'obligation', 'require_review', '{invalid-json}', 'active',
          ?, ?, 'authority-001', 'source-001',
          'Invalid obligation', ?, ?
        )
      `).run(NOW, LATER, NOW, NOW);
    });

    assert.throws(() => {
      database.prepare(`
        INSERT INTO authorization_restrictions (
          restriction_ref, tenant_id, scope_type, institution_id, platform_system_scope,
          subject_actor_ref, resource_type, resource_ref, action,
          effect, restriction_key, obligation_json, status,
          valid_from, valid_until, authority_ref, provenance_ref,
          reason, created_at, updated_at
        ) VALUES (
          'restriction-invalid-deny', 'tenant-a', 'institution', 'institution-a', NULL,
          'person-b', 'learner_record', 'learner-001', 'read',
          'deny', 'explicit_deny', '{"reason":"restricted"}', 'active',
          ?, ?, 'authority-001', 'source-001',
          'Deny must not carry obligations', ?, ?
        )
      `).run(NOW, LATER, NOW, NOW);
    });
  });
});

test("delegations reject self-delegation and require bounded validity", () => {
  withDatabase((database) => {
    seedAuthority(database);

    assert.throws(() => {
      database.prepare(`
        INSERT INTO authorization_delegations (
          delegation_ref, tenant_id, scope_type, institution_id, platform_system_scope,
          delegator_actor_ref, delegate_actor_ref, action, resource_type, resource_ref,
          purpose, status, valid_from, valid_until, re_delegation_allowed,
          authority_ref, provenance_ref, reason, created_at, updated_at
        ) VALUES (
          'delegation-self', 'tenant-a', 'institution', 'institution-a', NULL,
          'person-a', 'person-a', 'learner.record.read', 'learner_record', 'learner-001',
          'temporary coverage', 'active', ?, ?, 0,
          'authority-001', 'source-001', 'Self-delegation test', ?, ?
        )
      `).run(NOW, LATER, NOW, NOW);
    });

    assert.throws(() => {
      database.prepare(`
        INSERT INTO authorization_delegations (
          delegation_ref, tenant_id, scope_type, institution_id, platform_system_scope,
          delegator_actor_ref, delegate_actor_ref, action, resource_type, resource_ref,
          purpose, status, valid_from, valid_until, re_delegation_allowed,
          authority_ref, provenance_ref, reason, created_at, updated_at
        ) VALUES (
          'delegation-unbounded', 'tenant-a', 'institution', 'institution-a', NULL,
          'person-a', 'person-b', 'learner.record.read', 'learner_record', 'learner-001',
          'temporary coverage', 'active', ?, ?, 0,
          'authority-001', 'source-001', 'Invalid time interval', ?, ?
        )
      `).run(LATER, NOW, NOW, NOW);
    });
  });
});

test("policy versions and approvals preserve immutable history", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.prepare(`
      INSERT INTO authorization_policy_sets (
        policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        policy_key, display_name, status, created_at, updated_at
      ) VALUES (
        'policy-set-a', 'tenant-a', 'institution', 'institution-a', NULL,
        'learner-access', 'Learner Access', 'active', ?, ?
      )
    `).run(NOW, NOW);

    database.prepare(`
      INSERT INTO authorization_policy_versions (
        policy_version_ref, policy_set_ref, version_number,
        policy_document_json, content_digest, created_by_actor_ref, created_at
      ) VALUES (
        'policy-version-a', 'policy-set-a', 1,
        '{"rules":[]}', 'sha256:example-digest', 'person-a', ?
      )
    `).run(NOW);

    database.prepare(`
      INSERT INTO authorization_policy_approvals (
        approval_ref, policy_version_ref, reviewer_actor_ref,
        decision, authority_ref, reason, decided_at, provenance_ref
      ) VALUES (
        'approval-a', 'policy-version-a', 'person-b',
        'approved', 'policy-approval-authority', 'Review recorded', ?, 'approval-source-a'
      )
    `).run(NOW);

    assert.throws(() => {
      database.prepare(`
        UPDATE authorization_policy_versions
        SET policy_document_json = '{"rules":[{"effect":"permit"}]}'
        WHERE policy_version_ref = 'policy-version-a'
      `).run();
    }, /immutable/i);

    assert.throws(() => {
      database.prepare(`
        DELETE FROM authorization_policy_versions WHERE policy_version_ref = 'policy-version-a'
      `).run();
    }, /cannot be deleted/i);

    assert.throws(() => {
      database.prepare(`
        UPDATE authorization_policy_approvals SET decision = 'rejected' WHERE approval_ref = 'approval-a'
      `).run();
    }, /append-only/i);
  });
});

test("authorization decisions and evidence references are append-only", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.prepare(`
      INSERT INTO authorization_decisions (
        decision_ref, request_ref, tenant_id, scope_type,
        institution_id, platform_system_scope, actor_ref,
        action, resource_type, resource_ref, outcome,
        policy_version_ref, enforcement_point, reason_code,
        evaluated_at, valid_until, correlation_ref
      ) VALUES (
        'decision-a', 'request-a', 'tenant-a', 'institution',
        'institution-a', NULL, 'person-a',
        'learner.record.read', 'learner_record', 'learner-001', 'DENY',
        NULL, 'server-pep', 'explicit_restriction',
        ?, ?, 'correlation-a'
      )
    `).run(NOW, LATER);

    database.prepare(`
      INSERT INTO authorization_decision_evidence_refs (
        decision_ref, evidence_kind, evidence_ref,
        source_ref, observed_at, valid_until
      ) VALUES (
        'decision-a', 'restriction', 'restriction-a',
        'authority-source-a', ?, ?
      )
    `).run(NOW, LATER);

    assert.throws(() => {
      database.prepare(`
        UPDATE authorization_decisions SET outcome = 'PERMIT' WHERE decision_ref = 'decision-a'
      `).run();
    }, /immutable/i);

    assert.throws(() => {
      database.prepare(`
        DELETE FROM authorization_decisions WHERE decision_ref = 'decision-a'
      `).run();
    }, /cannot be deleted/i);

    assert.throws(() => {
      database.prepare(`
        UPDATE authorization_decision_evidence_refs SET source_ref = 'changed-source' WHERE decision_ref = 'decision-a'
      `).run();
    }, /immutable/i);

    assert.equal(
      database.prepare(`
        SELECT outcome FROM authorization_decisions WHERE decision_ref = 'decision-a'
      `).get().outcome,
      "DENY"
    );
  });
});

test("v12 rejects decisions referencing policy versions from another tenant or scope", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.exec(`
      INSERT INTO tenants (
        tenant_id, display_name, status, created_at, updated_at
      ) VALUES (
        'tenant-b', 'Tenant B', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO institutions (
        institution_id, display_name, status, created_at, updated_at
      ) VALUES (
        'institution-a2', 'Institution A2', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO tenant_institutions (
        tenant_id, institution_id, status, created_at, updated_at
      ) VALUES (
        'tenant-a', 'institution-a2', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO authorization_policy_sets (
        policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        policy_key, display_name, status, created_at, updated_at
      ) VALUES
        ('ps-a-inst1', 'tenant-a', 'institution', 'institution-a', NULL, 'k1', 'Policy A1', 'active', '${NOW}', '${NOW}'),
        ('ps-a-inst2', 'tenant-a', 'institution', 'institution-a2', NULL, 'k2', 'Policy A2', 'active', '${NOW}', '${NOW}'),
        ('ps-a-plat', 'tenant-a', 'platform_system', NULL, 'core-registry', 'k3', 'Policy Platform', 'active', '${NOW}', '${NOW}'),
        ('ps-b-plat', 'tenant-b', 'platform_system', NULL, 'core-registry', 'k4', 'Policy B', 'active', '${NOW}', '${NOW}');

      INSERT INTO authorization_policy_versions (
        policy_version_ref, policy_set_ref, version_number,
        policy_document_json, content_digest, created_by_actor_ref, created_at
      ) VALUES
        ('pv-a-inst1', 'ps-a-inst1', 1, '{"rules":[]}', 'sha256:a1', 'person-a', '${NOW}'),
        ('pv-a-inst2', 'ps-a-inst2', 1, '{"rules":[]}', 'sha256:a2', 'person-a', '${NOW}'),
        ('pv-a-plat', 'ps-a-plat', 1, '{"rules":[]}', 'sha256:ap', 'person-a', '${NOW}'),
        ('pv-b-plat', 'ps-b-plat', 1, '{"rules":[]}', 'sha256:bp', 'person-a', '${NOW}');
    `);

    const insertDecision = database.prepare(`
      INSERT INTO authorization_decisions (
        decision_ref, request_ref, tenant_id, scope_type,
        institution_id, platform_system_scope, actor_ref,
        action, resource_type, resource_ref, outcome,
        policy_version_ref, enforcement_point, reason_code,
        evaluated_at, valid_until, correlation_ref
      ) VALUES (
        ?, ?, ?, ?, ?, ?, 'person-a',
        'learner.record.read', 'learner_record', 'learner-001', 'PERMIT',
        ?, 'server-pep', 'policy_match',
        ?, ?, NULL
      )
    `);

    assert.throws(() => {
      insertDecision.run(
        "dec-cross-tenant", "req-1", "tenant-a", "platform_system",
        null, "core-registry", "pv-b-plat", NOW, LATER
      );
    }, /does not match tenant and scope/i);

    assert.throws(() => {
      insertDecision.run(
        "dec-cross-inst", "req-2", "tenant-a", "institution",
        "institution-a", null, "pv-a-inst2", NOW, LATER
      );
    }, /does not match tenant and scope/i);

    assert.throws(() => {
      insertDecision.run(
        "dec-cross-scope-type", "req-3", "tenant-a", "institution",
        "institution-a", null, "pv-a-plat", NOW, LATER
      );
    }, /does not match tenant and scope/i);

    insertDecision.run(
      "dec-valid", "req-4", "tenant-a", "institution",
      "institution-a", null, "pv-a-inst1", NOW, LATER
    );

    assert.equal(
      database.prepare("SELECT policy_version_ref FROM authorization_decisions WHERE decision_ref = ?")
        .get("dec-valid").policy_version_ref,
      "pv-a-inst1"
    );
  });
});

test("v12 policy publication events enforce status alignment and immutability", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.prepare(`
      INSERT INTO authorization_policy_sets (
        policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        policy_key, display_name, status, created_at, updated_at
      ) VALUES (
        'ps-pub', 'tenant-a', 'institution', 'institution-a', NULL,
        'pub-policy', 'Publishable Policy', 'suspended', ?, ?
      )
    `).run(NOW, NOW);

    database.prepare(`
      INSERT INTO authorization_policy_versions (
        policy_version_ref, policy_set_ref, version_number,
        policy_document_json, content_digest, created_by_actor_ref, created_at
      ) VALUES (
        'pv-pub-1', 'ps-pub', 1,
        '{"rules":[]}', 'sha256:pub1', 'person-a', ?
      )
    `).run(NOW);

    const insertEvent = database.prepare(`
      INSERT INTO authorization_policy_publication_events (
        publication_event_ref, policy_set_ref, policy_version_ref,
        event_type, actor_ref, authority_ref, provenance_ref,
        reason, occurred_at
      ) VALUES (?, 'ps-pub', 'pv-pub-1', ?, 'person-a', 'auth-pub', 'prov-pub', 'Lifecycle change', ?)
    `);

    assert.throws(() => {
      insertEvent.run("pub-mismatch", "published", NOW);
    }, /does not match policy set status/i);

    insertEvent.run("pub-suspended", "suspended", NOW);

    assert.throws(() => {
      database.prepare(`
        UPDATE authorization_policy_publication_events SET reason = 'Altered' WHERE publication_event_ref = 'pub-suspended'
      `).run();
    }, /immutable/i);

    assert.throws(() => {
      database.prepare(`
        DELETE FROM authorization_policy_publication_events WHERE publication_event_ref = 'pub-suspended'
      `).run();
    }, /cannot be deleted/i);
  });
});

test("v12 invalidates tenant authority revision on authorization mutations but not on decision recording", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.exec(`
      INSERT INTO tenants (
        tenant_id, display_name, status, created_at, updated_at
      ) VALUES (
        'tenant-b', 'Tenant B', 'active', '${NOW}', '${NOW}'
      );
    `);

    const getRev = (tenantId) =>
      database.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?")
        .get(tenantId).revision;

    const revBStart = getRev("tenant-b");
    let revA = getRev("tenant-a");

    insertPermission(database);
    assert.equal(getRev("tenant-a"), revA);

    insertInstitutionRole(database, "role-rev");
    assert.ok(getRev("tenant-a") > revA);
    revA = getRev("tenant-a");

    database.prepare(`
      INSERT INTO authorization_role_permissions (
        role_ref, permission_key, created_at, created_by_actor_ref
      ) VALUES ('role-rev', 'learner.record.read', ?, 'person-a')
    `).run(NOW);
    assert.ok(getRev("tenant-a") > revA);
    revA = getRev("tenant-a");

    database.prepare(`
      UPDATE authorization_permissions SET status = 'retired' WHERE permission_key = 'learner.record.read'
    `).run();
    assert.ok(getRev("tenant-a") > revA);
    revA = getRev("tenant-a");

    assert.equal(getRev("tenant-b"), revBStart);

    database.prepare(`
      INSERT INTO authorization_decisions (
        decision_ref, request_ref, tenant_id, scope_type,
        institution_id, platform_system_scope, actor_ref,
        action, resource_type, resource_ref, outcome,
        policy_version_ref, enforcement_point, reason_code,
        evaluated_at, valid_until, correlation_ref
      ) VALUES (
        'dec-rev-check', 'req-rev-check', 'tenant-a', 'institution',
        'institution-a', NULL, 'person-a',
        'learner.record.read', 'learner_record', 'learner-001', 'DENY',
        NULL, 'server-pep', 'policy_deny',
        ?, ?, NULL
      )
    `).run(NOW, LATER);

    database.prepare(`
      INSERT INTO authorization_decision_evidence_refs (
        decision_ref, evidence_kind, evidence_ref,
        source_ref, observed_at, valid_until
      ) VALUES (
        'dec-rev-check', 'role', 'role-rev',
        'authority-source-a', ?, ?
      )
    `).run(NOW, LATER);

    assert.equal(getRev("tenant-a"), revA);
    assert.equal(getRev("tenant-b"), revBStart);
  });
});

test("v13 prevents policy-set identity and scope mutation while allowing lifecycle metadata updates", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.exec(`
      INSERT INTO tenants (
        tenant_id, display_name, status, created_at, updated_at
      ) VALUES (
        'tenant-b', 'Tenant B', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO institutions (
        institution_id, display_name, status, created_at, updated_at
      ) VALUES (
        'institution-a2', 'Institution A2', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO tenant_institutions (
        tenant_id, institution_id, status, created_at, updated_at
      ) VALUES (
        'tenant-a', 'institution-a2', 'active', '${NOW}', '${NOW}'
      );

      INSERT INTO authorization_policy_sets (
        policy_set_ref, tenant_id, scope_type,
        institution_id, platform_system_scope,
        policy_key, display_name, status, created_at, updated_at
      ) VALUES
        (
          'ps-v13-inst', 'tenant-a', 'institution',
          'institution-a', NULL, 'institution-policy',
          'Institution Policy', 'active', '${NOW}', '${NOW}'
        ),
        (
          'ps-v13-platform', 'tenant-a', 'platform_system',
          NULL, 'core-registry', 'platform-policy',
          'Platform Policy', 'active', '${NOW}', '${NOW}'
        );
    `);

    const rejectIdentityMutation = (sql, parameters = []) => {
      assert.throws(
        () => database.prepare(sql).run(...parameters),
        /identity and scope are immutable/i
      );
    };

    rejectIdentityMutation(
      "UPDATE authorization_policy_sets SET policy_set_ref = ? WHERE policy_set_ref = ?",
      ["ps-renamed", "ps-v13-inst"]
    );

    rejectIdentityMutation(
      "UPDATE authorization_policy_sets SET tenant_id = ? WHERE policy_set_ref = ?",
      ["tenant-b", "ps-v13-inst"]
    );

    rejectIdentityMutation(
      `UPDATE authorization_policy_sets
       SET scope_type = ?, institution_id = ?, platform_system_scope = ?
       WHERE policy_set_ref = ?`,
      ["platform_system", null, "core-registry", "ps-v13-inst"]
    );

    rejectIdentityMutation(
      "UPDATE authorization_policy_sets SET institution_id = ? WHERE policy_set_ref = ?",
      ["institution-a2", "ps-v13-inst"]
    );

    rejectIdentityMutation(
      "UPDATE authorization_policy_sets SET platform_system_scope = ? WHERE policy_set_ref = ?",
      ["core-registry-v2", "ps-v13-platform"]
    );

    rejectIdentityMutation(
      "UPDATE authorization_policy_sets SET policy_key = ? WHERE policy_set_ref = ?",
      ["renamed-policy", "ps-v13-inst"]
    );

    const getRevision = () =>
      database.prepare(
        "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
      ).get("tenant-a").revision;

    let revision = getRevision();

    database.prepare(`
      UPDATE authorization_policy_sets
      SET display_name = ?, updated_at = ?
      WHERE policy_set_ref = ?
    `).run("Updated Institution Policy", LATER, "ps-v13-inst");

    assert.ok(getRevision() > revision);
    revision = getRevision();

    database.prepare(`
      UPDATE authorization_policy_sets
      SET status = ?, updated_at = ?
      WHERE policy_set_ref = ?
    `).run("suspended", LATER, "ps-v13-inst");

    assert.ok(getRevision() > revision);

    const policySet = database.prepare(`
      SELECT policy_set_ref, tenant_id, scope_type,
             institution_id, platform_system_scope,
             policy_key, display_name, status
      FROM authorization_policy_sets
      WHERE policy_set_ref = ?
    `).get("ps-v13-inst");

    assert.deepEqual(
      { ...policySet },
      {
        policy_set_ref: "ps-v13-inst",
        tenant_id: "tenant-a",
        scope_type: "institution",
        institution_id: "institution-a",
        platform_system_scope: null,
        policy_key: "institution-policy",
        display_name: "Updated Institution Policy",
        status: "suspended"
      }
    );
  });
});

test("v16 enforces signing-key immutability, no-delete, and authority-only revision advancement", () => {
  withDatabase((database) => {
    seedAuthority(database);

    const getRevision = () =>
      database.prepare(
        "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
      ).get("tenant-a").revision;

    const initialRevision = getRevision();
    const validJwk = JSON.stringify({
      kty: "OKP",
      crv: "Ed25519",
      x: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo"
    });

    database.prepare(`
      INSERT INTO authority_signing_keys (
        key_id, authority_ref, owner_actor_ref, key_role, scope_type,
        tenant_id, institution_id, platform_system_scope, algorithm,
        public_jwk_json, public_key_thumbprint, status, compromise_revoked,
        valid_from, valid_until, registered_at, updated_at
      ) VALUES (
        ?, 'auth:inst-a', 'person-a', 'policy_publication', 'institution',
        'tenant-a', 'institution-a', NULL, 'EdDSA',
        ?, 'thumbprint-m16-1', 'pending', 0,
        ?, ?, ?, ?
      )
    `).run("key-m16-1", validJwk, NOW, LATER, NOW, NOW);

    assert.equal(getRevision(), initialRevision + 1);

    const rejectIdentityMutation = (sql, params) => {
      assert.throws(
        () => database.prepare(sql).run(...params),
        /signing key identity and trust material are immutable/
      );
    };

    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET key_id = ? WHERE key_id = ?",
      ["key-m16-renamed", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET authority_ref = ? WHERE key_id = ?",
      ["auth:inst-other", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET owner_actor_ref = ? WHERE key_id = ?",
      ["person-b", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET key_role = ? WHERE key_id = ?",
      ["policy_approval", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET scope_type = ?, institution_id = NULL WHERE key_id = ?",
      ["tenant", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET tenant_id = ? WHERE key_id = ?",
      ["tenant-other", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET institution_id = ? WHERE key_id = ?",
      ["institution-b", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET scope_type = ?, institution_id = NULL, platform_system_scope = ? WHERE key_id = ?",
      ["platform_system", "core-registry", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET algorithm = ? WHERE key_id = ?",
      ["ES256", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET public_jwk_json = ? WHERE key_id = ?",
      [
        JSON.stringify({
          kty: "OKP",
          crv: "Ed25519",
          x: "22qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo"
        }),
        "key-m16-1"
      ]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET public_key_thumbprint = ? WHERE key_id = ?",
      ["thumbprint-m16-tampered", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET valid_from = ? WHERE key_id = ?",
      ["2026-12-06T12:00:00.000Z", "key-m16-1"]
    );
    rejectIdentityMutation(
      "UPDATE authority_signing_keys SET registered_at = ? WHERE key_id = ?",
      ["2026-12-06T12:00:00.000Z", "key-m16-1"]
    );

    assert.throws(
      () => database.prepare("DELETE FROM authority_signing_keys WHERE key_id = ?").run("key-m16-1"),
      /signing key records cannot be deleted/
    );

    // Metadata-only updated_at change must NOT advance tenant authority revision
    let revision = getRevision();
    database.prepare(
      "UPDATE authority_signing_keys SET updated_at = ? WHERE key_id = ?"
    ).run("2026-12-06T00:00:00.000Z", "key-m16-1");
    assert.equal(getRevision(), revision);

    // Status change advances revision by exactly 1
    database.prepare(
      "UPDATE authority_signing_keys SET status = ?, updated_at = ? WHERE key_id = ?"
    ).run("active", "2026-12-06T01:00:00.000Z", "key-m16-1");
    assert.equal(getRevision(), revision + 1);
    revision = getRevision();

    // Validity window change advances revision by exactly 1
    database.prepare(
      "UPDATE authority_signing_keys SET valid_until = ?, updated_at = ? WHERE key_id = ?"
    ).run("2028-12-05T12:00:00.000Z", "2026-12-06T02:00:00.000Z", "key-m16-1");
    assert.equal(getRevision(), revision + 1);
    revision = getRevision();

    // Compromise flag change advances revision by exactly 1
    database.prepare(
      "UPDATE authority_signing_keys SET compromise_revoked = 1, updated_at = ? WHERE key_id = ?"
    ).run("2026-12-06T03:00:00.000Z", "key-m16-1");
    assert.equal(getRevision(), revision + 1);
  });
});

test("v15 to v16 upgrade preserves existing signing-key records and installs triggers", () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-v15-v16-upgrade-"));
  const database = new DatabaseSync(join(directory, "upgrade-v16.sqlite"));
  try {
    database.exec("PRAGMA foreign_keys = ON");
    const v15Migrations = SQLITE_MIGRATIONS.filter((migration) => migration.version <= 15);
    runSqliteMigrations(database, v15Migrations);

    seedAuthority(database);
    const validJwk = JSON.stringify({
      kty: "OKP",
      crv: "Ed25519",
      x: "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo"
    });

    database.prepare(`
      INSERT INTO authority_signing_keys (
        key_id, authority_ref, owner_actor_ref, key_role, scope_type,
        tenant_id, institution_id, platform_system_scope, algorithm,
        public_jwk_json, public_key_thumbprint, status, compromise_revoked,
        valid_from, valid_until, registered_at, updated_at
      ) VALUES (
        'key-pre-v16', 'auth:inst-a', 'person-a', 'policy_publication', 'institution',
        'tenant-a', 'institution-a', NULL, 'EdDSA',
        ?, 'thumbprint-pre-v16', 'active', 0,
        ?, ?, ?, ?
      )
    `).run(validJwk, NOW, LATER, NOW, NOW);

    const revisionBeforeUpgrade = database.prepare(
      "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
    ).get("tenant-a").revision;

    const upgradeResult = runSqliteMigrations(database, SQLITE_MIGRATIONS);
    assert.equal(upgradeResult.status, "ready");
    assert.equal(upgradeResult.currentVersion, 21);

    const preservedKey = database.prepare(
      "SELECT key_id, tenant_id, status FROM authority_signing_keys WHERE key_id = ?"
    ).get("key-pre-v16");
    assert.deepEqual({ ...preservedKey }, {
      key_id: "key-pre-v16",
      tenant_id: "tenant-a",
      status: "active"
    });

    assert.throws(
      () => database.prepare("UPDATE authority_signing_keys SET public_key_thumbprint = ? WHERE key_id = ?").run("tampered", "key-pre-v16"),
      /signing key identity and trust material are immutable/
    );

    assert.throws(
      () => database.prepare("DELETE FROM authority_signing_keys WHERE key_id = ?").run("key-pre-v16"),
      /signing key records cannot be deleted/
    );

    database.prepare(
      "UPDATE authority_signing_keys SET status = ?, updated_at = ? WHERE key_id = ?"
    ).run("suspended", LATER, "key-pre-v16");

    const revisionAfterMutation = database.prepare(
      "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
    ).get("tenant-a").revision;
    assert.equal(revisionAfterMutation, revisionBeforeUpgrade + 1);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("v12/v13 revision triggers cover deletes, tenant reassignment, and cross-institution isolation", () => {
  withDatabase((database) => {
    seedAuthority(database);

    database.exec(`
      INSERT INTO tenants (
        tenant_id, display_name, status, created_at, updated_at
      ) VALUES (
        'tenant-b', 'Tenant B', 'active', '${NOW}', '${NOW}'
);

INSERT INTO institutions (
institution_id, display_name, status, created_at, updated_at
) VALUES (
'institution-b', 'Institution B', 'active', '${NOW}', '${NOW}'
);

INSERT INTO tenant_institutions (
tenant_id, institution_id, status, created_at, updated_at
) VALUES
('tenant-a', 'institution-b', 'active', '${NOW}', '${NOW}'),
('tenant-b', 'institution-b', 'active', '${NOW}', '${NOW}');
`);

const getRev = (tenantId) =>
database
.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?")
.get(tenantId).revision;

let revA = getRev("tenant-a");
let revB = getRev("tenant-b");

// 1. Role assignment insert, update, and delete advance tenant-a without touching tenant-b
insertInstitutionRole(database, "role-del-check");
revA = getRev("tenant-a");

database.prepare(`
INSERT INTO authorization_role_assignments (
assignment_ref, role_ref, tenant_id, actor_ref,
scope_type, institution_id, platform_system_scope,
status, valid_from, valid_until, granted_by_actor_ref,
authority_ref, reason, created_at, updated_at
) VALUES (
'assign-del-check', 'role-del-check', 'tenant-a', 'person-b',
'institution', 'institution-a', NULL,
'active', ?, ?, 'person-a',
'auth-ref-1', 'initial assignment', ?, ?
)
`).run(NOW, LATER, NOW, NOW);
assert.equal(getRev("tenant-a"), revA + 1);
assert.equal(getRev("tenant-b"), revB);
revA = getRev("tenant-a");

database.prepare(`
UPDATE authorization_role_assignments
SET status = 'revoked', updated_at = ?
WHERE assignment_ref = 'assign-del-check'
`).run(NOW);
assert.equal(getRev("tenant-a"), revA + 1);
assert.equal(getRev("tenant-b"), revB);
revA = getRev("tenant-a");

database.prepare(`
DELETE FROM authorization_role_assignments
WHERE assignment_ref = 'assign-del-check'
`).run();
assert.equal(getRev("tenant-a"), revA + 1);
assert.equal(getRev("tenant-b"), revB);
revA = getRev("tenant-a");

// 2. Cross-institution change on institution-b does not alter institution-a or tenant-b
database.prepare(`
INSERT INTO authorization_roles (
role_ref, tenant_id, scope_type, institution_id, platform_system_scope,
role_key, display_name, status, created_at, updated_at
) VALUES (
'role-inst-b', 'tenant-a', 'institution', 'institution-b', NULL,
'advisor', 'Advisor', 'active', ?, ?
)
`).run(NOW, NOW);
assert.equal(getRev("tenant-a"), revA + 1);
assert.equal(getRev("tenant-b"), revB);
revA = getRev("tenant-a");

const instARoles = database
.prepare("SELECT role_ref FROM authorization_roles WHERE tenant_id = 'tenant-a' AND institution_id = 'institution-a'")
      .all();
    assert.deepEqual(instARoles.map((r) => r.role_ref), ["role-del-check"]);

    // 3. Tenant reassignment advances both OLD.tenant_id and NEW.tenant_id revisions
    database.prepare(`
      INSERT INTO authorization_delegations (
        delegation_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        delegator_actor_ref, delegate_actor_ref, action, resource_type, resource_ref,
        purpose, status, valid_from, valid_until, re_delegation_allowed,
        authority_ref, provenance_ref, reason, created_at, updated_at
      ) VALUES (
        'del-reassign-1', 'tenant-a', 'institution', 'institution-b', NULL,
        'person-a', 'person-b', 'learner.record.read', 'learner_record', 'learner-001',
        'review', 'active', ?, ?, 0,
        'auth-ref-1', 'prov-1', 'temp delegation', ?, ?
      )
    `).run(NOW, LATER, NOW, NOW);
    revA = getRev("tenant-a");
    revB = getRev("tenant-b");

    database.prepare(`
      UPDATE authorization_delegations
      SET tenant_id = 'tenant-b', updated_at = ?
      WHERE delegation_ref = 'del-reassign-1'
    `).run(NOW);
    assert.equal(getRev("tenant-a"), revA + 1);
    assert.equal(getRev("tenant-b"), revB + 1);
  });
});

test("authorization migration is idempotent after successful application", () => {
  withDatabase((database) => {
    const result = runSqliteMigrations(database, SQLITE_MIGRATIONS);
    assert.equal(result.status, "ready");
    assert.equal(result.currentVersion, SQLITE_MIGRATIONS.at(-1).version);
    assert.equal(result.appliedCount, 0);
  });
});
