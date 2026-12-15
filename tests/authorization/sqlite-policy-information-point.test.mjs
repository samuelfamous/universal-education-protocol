import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import {
  createSqlitePolicyInformationProviders
} from "../../src/authorization/sqlite-policy-information-point.mjs";
import {
  resolvePolicyInformation,
  PIP_STATUS
} from "../../src/authorization/policy-information-point.mjs";
import { TRUSTED_CONTEXT_STATUS } from "../../src/authorization/trusted-context.mjs";

const NOW_ISO = "2026-12-06T12:00:00.000Z";
const NOW = () => new Date(NOW_ISO);

async function createMigratedDb(t) {
  const lifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: ":memory:" },
    migrations: SQLITE_MIGRATIONS
  });
  await lifecycle.start();
  t.after(() => lifecycle.close());
  return lifecycle.getDatabase();
}

function seedFixture(db) {
  const ts = "2026-01-01T00:00:00.000Z";
  const future = "2027-01-01T00:00:00.000Z";
  const expired = "2026-06-01T00:00:00.000Z";

  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-a", "Tenant A", ts, ts);
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-b", "Tenant B", ts, ts);

  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("inst-1", "Institution 1", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("inst-2", "Institution 2", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("inst-b", "Institution B", ts, ts);

  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-a", "inst-1", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-a", "inst-2", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)")
    .run("tenant-b", "inst-b", ts, ts);

  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-1", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-delegator", ts, ts);

  db.prepare("INSERT INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)")
    .run("perm.event.create", "event", "event.submission.create", ts, ts);

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "pa-active", "perm.event.create", "tenant-a", "actor-1", "inst-1",
    "res-1", "instruction", ts, future, "actor-delegator", "auth-1", "Authorized submitter", ts, ts
  );

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "pa-expired", "perm.event.create", "tenant-a", "actor-1", "inst-1",
    "res-1", "instruction", ts, expired, "actor-delegator", "auth-1", "Expired", ts, ts
  );

  db.prepare(`
    INSERT INTO authorization_permission_assignments (
      assignment_ref, permission_key, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, resource_ref, purpose, status,
      valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "pa-other-inst", "perm.event.create", "tenant-a", "actor-1", "inst-2",
    null, null, ts, future, "actor-delegator", "auth-2", "Other institution", ts, ts
  );

  db.prepare(`
    INSERT INTO authorization_roles (
      role_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      role_key, display_name, status, created_at, updated_at
    ) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)
  `).run("role-1", "tenant-a", "inst-1", "instructor", "Instructor", ts, ts);

  db.prepare(`
    INSERT INTO authorization_role_permissions (role_ref, permission_key, created_at, created_by_actor_ref)
    VALUES (?, ?, ?, ?)
  `).run("role-1", "perm.event.create", ts, "actor-delegator");

  db.prepare(`
    INSERT INTO authorization_role_assignments (
      assignment_ref, role_ref, tenant_id, actor_ref, scope_type,
      institution_id, platform_system_scope, status, valid_from, valid_until,
      granted_by_actor_ref, authority_ref, reason, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run("ra-1", "role-1", "tenant-a", "actor-1", "inst-1", ts, future, "actor-delegator", "auth-1", "Role grant", ts, ts);

  db.prepare(`
    INSERT INTO authorization_relationships (
      relationship_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      subject_actor_ref, object_type, object_ref, relationship_type, status,
      valid_from, valid_until, authority_ref, provenance_ref, created_at, updated_at
    ) VALUES (?, ?, 'institution', ?, NULL, ?, 'course', 'course-101', 'teaches', 'active', ?, ?, ?, ?, ?, ?)
  `).run("rel-1", "tenant-a", "inst-1", "actor-1", ts, future, "auth-1", "prov-rel-1", ts, ts);

  db.prepare(`
    INSERT INTO authorization_restrictions (
      restriction_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      subject_actor_ref, resource_type, resource_ref, action, effect, restriction_key,
      obligation_json, status, valid_from, valid_until, authority_ref, provenance_ref, reason, created_at, updated_at
    ) VALUES (?, ?, 'institution', ?, NULL, ?, 'event', 'res-1', 'event.submission.create', 'obligation', 'audit_log', ?, 'active', ?, ?, ?, ?, ?, ?, ?)
  `).run("rest-1", "tenant-a", "inst-1", "actor-1", JSON.stringify({ level: "full" }), ts, future, "auth-1", "prov-rest-1", "Audit required", ts, ts);

  db.prepare(`
    INSERT INTO authorization_delegations (
      delegation_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      delegator_actor_ref, delegate_actor_ref, action, resource_type, resource_ref,
      purpose, status, valid_from, valid_until, re_delegation_allowed, authority_ref, provenance_ref, reason, created_at, updated_at
    ) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'event.submission.create', 'event', 'res-1', 'instruction', 'active', ?, ?, 0, ?, ?, ?, ?, ?)
  `).run("del-1", "tenant-a", "inst-1", "actor-delegator", "actor-1", ts, future, "auth-1", "prov-del-1", "Substitute", ts, ts);

  db.prepare(`
    INSERT INTO authorization_delegations (
      delegation_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      delegator_actor_ref, delegate_actor_ref, action, resource_type, resource_ref,
      purpose, status, valid_from, valid_until, re_delegation_allowed, authority_ref, provenance_ref, reason, created_at, updated_at
    ) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'event.submission.create', 'event', NULL, 'instruction', 'active', ?, ?, 0, ?, ?, ?, ?, ?)
  `).run("del-tenant-b", "tenant-b", "inst-b", "actor-delegator", "actor-1", ts, future, "auth-b", "prov-del-b", "Tenant B", ts, ts);
}

test("resolves scoped SQLite permissions, relationships, restrictions, and delegations through resolvePolicyInformation", async (t) => {
  const db = await createMigratedDb(t);
  seedFixture(db);

  const providers = createSqlitePolicyInformationProviders(db, { now: NOW });

  const trustedContext = {
    status: TRUSTED_CONTEXT_STATUS.RESOLVED,
    trusted: true,
    actor: { actor_ref: "actor-1", actor_type: "person" },
    tenant: { tenant_id: "tenant-a" },
    institutional_membership: {
      actor_ref: "actor-1",
      tenant_id: "tenant-a",
      institution_id: "inst-1"
    },
    resource: {
      resource_ref: "res-1",
    resource_type: "event",
      tenant_id: "tenant-a",
      record_scope: "institution_scoped",
      record_owner_institution_id: "inst-1"
    }
  };

  const policyAuthorityResolver = {
    async resolve() {
      return {
        status: "RESOLVED",
        resolved: true,
        authorization_granted: false,
        policy_set_ref: "pset-1",
        policy_key: "default",
        policy_version_ref: "pver-1",
        policy_version: "1.0.0",
        policy_content_digest: "sha256:" + "a".repeat(64),
        policy_references: ["pol-ref-1"],
        approval_refs: ["app-1"],
        publication_event_ref: "pub-1",
        publication_history_revision: "rev-1",
        governance_policy_ref: "gov-1",
        governance_policy_version: "1",
        policy_document: { rules: [] },
        scope: {
          tenantId: "tenant-a",
          scopeType: "institution",
          institutionId: "inst-1",
          platformSystemScope: null
        }
      };
    }
  };

  const result = await resolvePolicyInformation({
    trustedContext,
    action: "event.submission.create",
    purpose: "instruction",
    requestTime: NOW_ISO,
    providers,
    policyAuthorityResolver,
    now: NOW
  });

  assert.equal(result.status, PIP_STATUS.RESOLVED);
  assert.equal(result.resolved, true);
  assert.equal(result.authorization_granted, false);

  assert.equal(result.facts.permissions.length, 2);
  assert.deepEqual(
    result.facts.permissions.map((p) => p.assignment_ref).sort(),
    ["pa-active", "ra-1"]
  );

  assert.equal(result.facts.relationships.length, 1);
  assert.equal(result.facts.relationships[0].relationship_ref, "rel-1");

  assert.equal(result.facts.restrictions.length, 1);
  assert.equal(result.facts.restrictions[0].restriction_ref, "rest-1");
  assert.deepEqual(result.facts.restrictions[0].obligation, { level: "full" });

  assert.equal(result.facts.delegations.length, 1);
  assert.equal(result.facts.delegations[0].delegation_ref, "del-1");
});

test("fails closed when provider receives invalid or incomplete query context", async (t) => {
  const db = await createMigratedDb(t);
  const providers = createSqlitePolicyInformationProviders(db, { now: NOW });

  const invalid = await providers.permissions({
    actor_ref: "actor-1",
    actor_type: "person",
    tenant_id: "tenant-a",
    record_scope: "institution_scoped",
    resource_ref: "res-1",
    resource_type: "event",
    action: "event.submission.create",
    request_time: NOW_ISO
  });

  assert.equal(invalid.verified, false);
  assert.equal(invalid.reason, "invalid_query_context");
});

test("fails closed when SQLite connection is closed before resolution", async (t) => {
  const lifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: ":memory:" },
    migrations: SQLITE_MIGRATIONS
  });
  await lifecycle.start();
  const db = lifecycle.getDatabase();
  const providers = createSqlitePolicyInformationProviders(db, { now: NOW });
  await lifecycle.close();

  const result = await providers.permissions({
    actor_ref: "actor-1",
    actor_type: "person",
    tenant_id: "tenant-a",
    record_scope: "institution_scoped",
    institution_id: "inst-1",
    resource_owner_institution_id: "inst-1",
    resource_ref: "res-1",
    resource_type: "event",
    action: "event.submission.create",
    request_time: NOW_ISO
  });

  assert.equal(result.verified, false);
  assert.equal(result.reason, "query_failed");
});

test("rejects invalid database connection at construction", () => {
  assert.throws(
    () => createSqlitePolicyInformationProviders(null),
    /SQLite database connection is required/
  );
});

test("Audit Item 1 adversarial: exact resource_type matching, NULL wildcard, missing type, and cross-type permission rejection", async (t) => {
  const db = await createMigratedDb(t);
  seedFixture(db);
  const ts = "2026-01-01T00:00:00.000Z";
  const future = "2027-01-01T00:00:00.000Z";
  db.prepare("INSERT INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run("perm.grade.submit", "grade_book", "event.submission.create", ts, ts);
  db.prepare("INSERT INTO authorization_permission_assignments (assignment_ref, permission_key, tenant_id, actor_ref, scope_type, institution_id, platform_system_scope, resource_ref, purpose, status, valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at) VALUES (?, ?, 'tenant-a', 'actor-1', 'institution', 'inst-1', NULL, NULL, NULL, 'active', ?, ?, 'actor-delegator', 'auth-1', 'Grade perm', ?, ?)").run("pa-grade-1", "perm.grade.submit", ts, future, ts, ts);
  db.prepare("INSERT INTO authorization_restrictions (restriction_ref, tenant_id, scope_type, institution_id, platform_system_scope, subject_actor_ref, resource_type, resource_ref, action, effect, restriction_key, obligation_json, status, valid_from, valid_until, authority_ref, provenance_ref, reason, created_at, updated_at) VALUES (?, ?, 'institution', 'inst-1', NULL, NULL, ?, NULL, 'event.submission.create', 'obligation', ?, ?, 'active', ?, ?, 'auth-1', ?, ?, ?, ?)").run("rest-typed-event", "tenant-a", "event", "event_only_obligation", JSON.stringify({ scope: "event" }), ts, future, "prov-ev", "Event-only restriction", ts, ts);
  db.prepare("INSERT INTO authorization_restrictions (restriction_ref, tenant_id, scope_type, institution_id, platform_system_scope, subject_actor_ref, resource_type, resource_ref, action, effect, restriction_key, obligation_json, status, valid_from, valid_until, authority_ref, provenance_ref, reason, created_at, updated_at) VALUES (?, ?, 'institution', 'inst-1', NULL, NULL, NULL, NULL, 'event.submission.create', 'obligation', ?, ?, 'active', ?, ?, 'auth-1', ?, ?, ?, ?)").run("rest-wildcard-type", "tenant-a", "wildcard_obligation", JSON.stringify({ scope: "all" }), ts, future, "prov-wc", "Wildcard restriction", ts, ts);
  const providers = createSqlitePolicyInformationProviders(db, { now: NOW });
  const eventPerms = await providers.permissions({ actor_ref: "actor-1", actor_type: "person", tenant_id: "tenant-a", record_scope: "institution_scoped", institution_id: "inst-1", resource_owner_institution_id: "inst-1", resource_type: "event", resource_ref: "res-1", action: "event.submission.create", request_time: NOW_ISO });
  assert.equal(eventPerms.verified, true);
  assert.equal(eventPerms.value.some((r) => r.permission_key === "perm.event.create"), true);
  assert.equal(eventPerms.value.some((r) => r.permission_key === "perm.grade.submit"), false);
  const eventRestrictions = await providers.restrictions({ actor_ref: "actor-1", actor_type: "person", tenant_id: "tenant-a", record_scope: "institution_scoped", institution_id: "inst-1", resource_owner_institution_id: "inst-1", resource_type: "event", resource_ref: "res-1", action: "event.submission.create", request_time: NOW_ISO });
  assert.equal(eventRestrictions.verified, true);
  assert.equal(eventRestrictions.value.some((r) => r.restriction_key === "event_only_obligation"), true);
  assert.equal(eventRestrictions.value.some((r) => r.restriction_key === "wildcard_obligation"), true);
  const gradeRestrictions = await providers.restrictions({ actor_ref: "actor-1", actor_type: "person", tenant_id: "tenant-a", record_scope: "institution_scoped", institution_id: "inst-1", resource_owner_institution_id: "inst-1", resource_type: "grade_book", resource_ref: "res-1", action: "event.submission.create", request_time: NOW_ISO });
  assert.equal(gradeRestrictions.verified, true);
  assert.equal(gradeRestrictions.value.some((r) => r.restriction_key === "event_only_obligation"), false);
  assert.equal(gradeRestrictions.value.some((r) => r.restriction_key === "wildcard_obligation"), true);
  const missingType = await providers.restrictions({ actor_ref: "actor-1", actor_type: "person", tenant_id: "tenant-a", record_scope: "institution_scoped", institution_id: "inst-1", resource_owner_institution_id: "inst-1", resource_ref: "res-1", action: "event.submission.create", request_time: NOW_ISO });
  assert.equal(missingType.verified, false);
  assert.equal(missingType.reason, "invalid_query_context");
});
