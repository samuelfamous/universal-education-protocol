import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import {
  resolveTrustedAuthorizationContext,
  TRUSTED_CONTEXT_STATUS
} from "../../src/authorization/trusted-context.mjs";
import { createSqliteEventLedgerRepository } from "../../src/events/sqlite-event-ledger-repository.mjs";
import { applyEventLedgerMigrations } from "../helpers/sqlite-event-ledger-database.mjs";

const scope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "school-A"
});

function makeLedgerFixture() {
  const dir = mkdtempSync(join(tmpdir(), "uep-adv-rev-"));
  const dbPath = join(dir, "ledger.sqlite");
  applyEventLedgerMigrations(dbPath);
  const db = new DatabaseSync(dbPath);
  const ts = "2026-12-09T00:00:00.000Z";
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, \x27active\x27, ?, ?)").run(scope.tenant_id, "Tenant 001", ts, ts);
  db.close();
  return {
    dbPath,
    cleanup() {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

function readRev(dbPath, tenantId = scope.tenant_id) {
  const db = new DatabaseSync(dbPath);
  try {
    const row = db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get(tenantId);
    return row ? row.revision : null;
  } finally {
    db.close();
  }
}

function sampleSubmission(id = "sub-adv-1", eventId = "evt-adv-1") {
  return {
    submission_id: id,
    disposition: "PENDING",
    event: {
      event_id: eventId,
      tenant_id: scope.tenant_id,
      record_scope: scope.record_scope,
      record_owner_institution_id: scope.record_owner_institution_id,
      actor_ref: "actor-001",
      occurred_at: "2026-12-09T00:01:00.000Z"
    },
    actor_ref: "actor-001",
    canonical_content: JSON.stringify({ submission_id: id, event_id: eventId }),
    payload_digest: "sha256:abc123",
    submitted_at: "2026-12-09T00:01:00.000Z"
  };
}

function makeEvidence(input, revision, resourceRef) {
  return {
    evidence_schema_version: "0.5.0",
    decision_id: "dec-" + input.submission_id + "-" + revision,
    decision_request_id: "req-" + input.submission_id + "-" + revision,
    actor_ref: input.actor_ref,
    action: "event.submission.create",
    resource_ref: resourceRef,
    tenant_scope: scope.tenant_id,
    outcome: "PERMIT",
    authority_revision: {
      tenant_id: scope.tenant_id,
      revision
    },
    evaluated_at: "2026-12-09T00:01:00.000Z"
  };
}

test("fails closed when authority source is unavailable or unseeded", async () => {
  const throwingProviders = {
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_type: "person",
      actor_ref: "actor-1"
    }),
    resolveActor: async () => ({
      verified: true,
      active: true,
      actor_type: "person",
      actor_ref: "actor-1",
      status: "active"
    }),
    resolveTenantContext: async () => ({
      verified: true,
      active: true,
      tenant_id: "tenant-1",
      status: "active"
    }),
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: true,
      membership_ref: "mem-1",
      tenant_id: "tenant-1",
      institution_id: "inst-1"
    }),
    resolveResource: async () => ({
      verified: true,
      resource_type: "submission",
      active: true,
      resource_ref: "res-1",
      tenant_id: "tenant-1",
      record_scope: "institution_scoped",
      record_owner_institution_id: "inst-1",
      status: "active"
    }),
    resolveTenantAuthorityRevision: async () => {
      throw new Error("authority source unavailable");
    }
  };

  let failedClosed = false;
  try {
    const out = await resolveTrustedAuthorizationContext({
      action: "event.submission.create",
      resource_ref: "res-1",
      actor_ref: "actor-1",
      tenant_context: { tenant_id: "tenant-1", institution_id: "inst-1", membership_ref: "mem-1" },
      institution_context: { institution_id: "inst-1" }
    }, throwingProviders);
    failedClosed = out?.status === TRUSTED_CONTEXT_STATUS.INDETERMINATE || out?.trusted !== true;
  } catch {
    failedClosed = true;
  }
  assert.equal(failedClosed, true);

  const dir = mkdtempSync(join(tmpdir(), "uep-unseeded-rev-"));
  const db = new DatabaseSync(join(dir, "auth.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    const missing = db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("unseeded-tenant");
    assert.equal(missing, undefined);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rejects caller revision substitution and rollback attempts", async () => {
  const fixture = makeLedgerFixture();
  const repo = createSqliteEventLedgerRepository(fixture.dbPath);
  try {
    const first = sampleSubmission("sub-rev-1", "evt-rev-1");
    const res1 = "resource:sub-rev-1";
    await repo.appendFencedSubmission(first, scope, makeEvidence(first, 1, res1), res1);

    const db = new DatabaseSync(fixture.dbPath);
    try {
      db.prepare("UPDATE tenants SET status = \x27suspended\x27, updated_at = ? WHERE tenant_id = ?").run("2026-12-09T00:02:00.000Z", scope.tenant_id);
    } finally {
      db.close();
    }
    const currentRev = readRev(fixture.dbPath);
    assert.ok(currentRev > 1);

    const second = sampleSubmission("sub-rev-2", "evt-rev-2");
    const res2 = "resource:sub-rev-2";
    await assert.rejects(
      repo.appendFencedSubmission(second, scope, makeEvidence(second, 1, res2), res2),
      /Stale authorization evidence/
    );

    const authDir = mkdtempSync(join(tmpdir(), "uep-rev-rollback-"));
    const authDb = new DatabaseSync(join(authDir, "auth.sqlite"));
    try {
      runSqliteMigrations(authDb, SQLITE_MIGRATIONS);
      const ts = "2026-12-09T00:00:00.000Z";
      authDb.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (\x27t-rb\x27, \x27Tenant RB\x27, \x27active\x27, ?, ?)").run(ts, ts);
      authDb.prepare("UPDATE tenant_authority_revisions SET revision = revision + 1 WHERE tenant_id = \x27t-rb\x27").run();
      assert.equal(authDb.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = \x27t-rb\x27").get().revision, 2);

      assert.throws(
        () => authDb.prepare("UPDATE tenant_authority_revisions SET revision = 1 WHERE tenant_id = \x27t-rb\x27").run(),
        /authority revisions must increase by exactly one/
      );
      assert.equal(authDb.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = \x27t-rb\x27").get().revision, 2);
    } finally {
      authDb.close();
      rmSync(authDir, { recursive: true, force: true });
    }
  } finally {
    repo.close();
    fixture.cleanup();
  }
});

test("supports retry after stale-revision failure with no partial writes and rejects duplicate identity", async () => {
  const fixture = makeLedgerFixture();
  const repo = createSqliteEventLedgerRepository(fixture.dbPath);
  try {
    const db = new DatabaseSync(fixture.dbPath);
    try {
      db.prepare("UPDATE tenants SET status = \x27suspended\x27, updated_at = ? WHERE tenant_id = ?").run("2026-12-09T00:02:00.000Z", scope.tenant_id);
    } finally {
      db.close();
    }
    const currentRev = readRev(fixture.dbPath);
    assert.ok(currentRev > 1);

    const input = sampleSubmission("sub-retry-1", "evt-retry-1");
    const resourceRef = "resource:sub-retry-1";
    await assert.rejects(
      repo.appendFencedSubmission(input, scope, makeEvidence(input, 1, resourceRef), resourceRef),
      /Stale authorization evidence/
    );

    const beforeRetry = await repo.getSubmissionsByEventId(input.event.event_id, scope);
    assert.equal(beforeRetry.length, 0);

    const firstSuccess = await repo.appendFencedSubmission(input, scope, makeEvidence(input, currentRev, resourceRef), resourceRef);
    assert.ok(firstSuccess);

    await assert.rejects(
      repo.appendFencedSubmission(input, scope, makeEvidence(input, readRev(fixture.dbPath), resourceRef), resourceRef),
      /Submission identity already exists/
    );
  } finally {
    repo.close();
    fixture.cleanup();
  }
});

test("historical authorization decisions remain auditable after revocation", () => {
  const dir = mkdtempSync(join(tmpdir(), "uep-hist-audit-"));
  const db = new DatabaseSync(join(dir, "audit.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    const ts = "2026-12-09T00:00:00.000Z";
    const revokedAt = "2026-12-09T01:00:00.000Z";

    db.exec(`
      INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at)
      VALUES (\x27tenant-1\x27, \x27Tenant One\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27);
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at)
      VALUES (\x27inst-1\x27, \x27Institution One\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27);
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at)
      VALUES (\x27tenant-1\x27, \x27inst-1\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27);
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at)
      VALUES (\x27actor-1\x27, \x27person\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27),
             (\x27actor-admin\x27, \x27person\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27);
      INSERT INTO authorization_roles (
        role_ref, tenant_id, scope_type, institution_id, platform_system_scope,
        role_key, display_name, status, created_at, updated_at
      ) VALUES (
        \x27role-1\x27, \x27tenant-1\x27, \x27institution\x27, \x27inst-1\x27, NULL,
        \x27reviewer\x27, \x27Reviewer\x27, \x27active\x27, \x27${ts}\x27, \x27${ts}\x27
      );
      INSERT INTO authorization_role_assignments (
        assignment_ref, tenant_id, role_ref, actor_ref, scope_type, institution_id,
        platform_system_scope, status, valid_from, valid_until, granted_by_actor_ref,
        authority_ref, reason, created_at, updated_at
      ) VALUES (
        \x27assign-1\x27, \x27tenant-1\x27, \x27role-1\x27, \x27actor-1\x27, \x27institution\x27, \x27inst-1\x27,
        NULL, \x27active\x27, \x27${ts}\x27, NULL, \x27actor-admin\x27,
        \x27auth-grant-1\x27, \x27Initial reviewer assignment\x27, \x27${ts}\x27, \x27${ts}\x27
      );
      INSERT INTO authorization_decisions (
        decision_ref, request_ref, tenant_id, scope_type, institution_id,
        platform_system_scope, actor_ref, action, resource_type, resource_ref,
        outcome, policy_version_ref, enforcement_point, reason_code, evaluated_at,
        valid_until, correlation_ref
      ) VALUES (
        \x27dec-hist-1\x27, \x27req-hist-1\x27, \x27tenant-1\x27, \x27institution\x27, \x27inst-1\x27,
        NULL, \x27actor-1\x27, \x27submission.review\x27, \x27submission\x27, \x27sub-1\x27,
        \x27PERMIT\x27, NULL, \x27policy_decision_point\x27, \x27PERMITTED\x27, \x27${ts}\x27,
        NULL, \x27corr-1\x27
      );
      INSERT INTO authorization_decision_evidence_refs (
        decision_ref, evidence_kind, evidence_ref, source_ref, observed_at, valid_until
      ) VALUES (
        \x27dec-hist-1\x27, \x27role_assignment\x27, \x27assign-1\x27, \x27authority_store\x27, \x27${ts}\x27, NULL
      );
    `);

    const revBefore = db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = \x27tenant-1\x27").get().revision;

    db.prepare(`
      UPDATE authorization_role_assignments
      SET status = \x27revoked\x27, updated_at = ?
      WHERE assignment_ref = \x27assign-1\x27
    `).run(revokedAt);

    const revAfter = db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = \x27tenant-1\x27").get().revision;
    assert.ok(revAfter > revBefore);

    const decision = db.prepare("SELECT * FROM authorization_decisions WHERE decision_ref = \x27dec-hist-1\x27").get();
    const evidence = db.prepare("SELECT * FROM authorization_decision_evidence_refs WHERE decision_ref = \x27dec-hist-1\x27").all();

    assert.equal(decision.outcome, "PERMIT");
    assert.equal(decision.request_ref, "req-hist-1");
    assert.equal(evidence.length, 1);
    assert.equal(evidence[0].evidence_ref, "assign-1");
    assert.equal(evidence[0].source_ref, "authority_store");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
