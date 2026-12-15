import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";

test("migration 18 creates immutable institutional evidence authorization storage", () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-evidence-auth-"));
  const database = new DatabaseSync(join(directory, "evidence.sqlite"));

  try {
    database.exec("PRAGMA foreign_keys = ON");

    const before = runSqliteMigrations(
      database,
      SQLITE_MIGRATIONS.slice(0, 17)
    );

    assert.equal(before.currentVersion, 17);

    const upgraded = runSqliteMigrations(database, SQLITE_MIGRATIONS.slice(0, 18));

    assert.equal(upgraded.status, "ready");
    assert.equal(upgraded.currentVersion, 18);
    assert.equal(upgraded.appliedCount, 1);

    const tables = database.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'table'
    `).all().map((row) => row.name);

    assert.ok(tables.includes("institutional_evidence_authorizations"));
    assert.ok(tables.includes("institutional_evidence_authorization_events"));

    const triggers = database.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'trigger'
    `).all().map((row) => row.name);

    for (const trigger of [
      "institutional_evidence_authorizations_no_update",
      "institutional_evidence_authorizations_no_delete",
      "institutional_evidence_authorization_events_no_update",
      "institutional_evidence_authorization_events_no_delete",
      "institutional_evidence_authorizations_revision_insert",
      "institutional_evidence_authorization_events_revision_insert"
    ]) {
      assert.ok(triggers.includes(trigger), `Missing trigger: ${trigger}`);
    }

    const columns = database.prepare(`
      PRAGMA table_info(institutional_evidence_authorizations)
    `).all().map((column) => column.name);

    for (const column of [
      "tenant_id",
      "institution_id",
      "evidence_key_id",
      "evidence_key_thumbprint",
      "verifier_id",
      "allowed_stages_json",
      "not_before",
      "not_after",
      "governance_key_id",
      "authorization_envelope_json"
    ]) {
      assert.ok(columns.includes(column), `Missing column: ${column}`);
    }
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("institutional evidence authorization records and events reject mutation and deletion", () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-evidence-auth-"));
  const database = new DatabaseSync(join(directory, "evidence.sqlite"));

  try {
    database.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(database, SQLITE_MIGRATIONS);

    // Isolate the append-only trigger test from unrelated key and tenant fixtures.
    database.exec("PRAGMA foreign_keys = OFF");

    database.prepare(`
      INSERT INTO institutional_evidence_authorizations (
        authorization_ref,
        tenant_id,
        institution_id,
        evidence_key_id,
        evidence_key_thumbprint,
        verifier_id,
        verifier_organization,
        allowed_stages_json,
        not_before,
        not_after,
        governance_key_id,
        authority_ref,
        authorization_envelope_json,
        created_by_actor_ref,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "evidence-auth:test-001",
      "tenant-test",
      "institution-test",
      "evidence-key-test",
      "sha256:test-thumbprint",
      "phase42-verifier",
      "Carroll Independent Assurance Partners",
      JSON.stringify(["DEPLOYMENT"]),
      "2026-01-01T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      "governance-key-test",
      "authority-test",
      JSON.stringify({
        key_id: "governance-key-test",
        authority_ref: "authority-test",
        payload: { purpose: "test" }
      }),
      "actor-test",
      "2026-01-01T00:00:00.000Z"
    );

    database.prepare(`
      INSERT INTO institutional_evidence_authorization_events (
        event_ref,
        authorization_ref,
        tenant_id,
        event_type,
        actor_ref,
        reason,
        occurred_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      "evidence-auth-event:test-001",
      "evidence-auth:test-001",
      "tenant-test",
      "authorized",
      "actor-test",
      "initial authorization",
      "2026-01-01T00:00:00.000Z"
    );

    assert.throws(
      () => database.prepare(`
        UPDATE institutional_evidence_authorizations
        SET verifier_id = 'attacker-verifier'
        WHERE authorization_ref = 'evidence-auth:test-001'
      `).run(),
      /immutable/
    );

    assert.throws(
      () => database.prepare(`
        DELETE FROM institutional_evidence_authorizations
        WHERE authorization_ref = 'evidence-auth:test-001'
      `).run(),
      /cannot be deleted/
    );

    assert.throws(
      () => database.prepare(`
        UPDATE institutional_evidence_authorization_events
        SET reason = 'rewritten history'
        WHERE event_ref = 'evidence-auth-event:test-001'
      `).run(),
      /append-only/
    );

    assert.throws(
      () => database.prepare(`
        DELETE FROM institutional_evidence_authorization_events
        WHERE event_ref = 'evidence-auth-event:test-001'
      `).run(),
      /cannot be deleted/
    );

    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count
        FROM institutional_evidence_authorizations
      `).get().count,
      1
    );

    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count
        FROM institutional_evidence_authorization_events
      `).get().count,
      1
    );
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("migration 19 enforces grant-first, single-revocation event ordering and tenant scope", () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-evidence-auth-order-"));
  const database = new DatabaseSync(join(directory, "evidence.sqlite"));

  try {
    database.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(database, SQLITE_MIGRATIONS);
    database.exec("PRAGMA foreign_keys = OFF");

    database.prepare(`
      INSERT INTO institutional_evidence_authorizations (
        authorization_ref, tenant_id, institution_id,
        evidence_key_id, evidence_key_thumbprint, verifier_id, verifier_organization,
        allowed_stages_json, not_before, not_after,
        governance_key_id, authority_ref,
        authorization_envelope_json, created_by_actor_ref, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "evidence-auth:order-001",
      "tenant-order",
      "institution-order",
      "evidence-key-order",
      "sha256:order-thumbprint",
      "phase42-verifier",
      "Carroll Independent Assurance Partners",
      JSON.stringify(["DEPLOYMENT"]),
      "2026-01-01T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      "governance-key-order",
      "authority-order",
      JSON.stringify({ key_id: "governance-key-order" }),
      "actor-order",
      "2026-01-01T00:00:00.000Z"
    );

    const insertEvent = database.prepare(`
      INSERT INTO institutional_evidence_authorization_events (
        event_ref, authorization_ref, tenant_id,
        event_type, actor_ref, reason, occurred_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    assert.throws(
      () => insertEvent.run(
        "event:early-revoke",
        "evidence-auth:order-001",
        "tenant-order",
        "revoked",
        "actor-order",
        "premature revocation",
        "2026-01-02T00:00:00.000Z"
      ),
      /revocation requires an authorization grant/
    );

    insertEvent.run(
      "event:grant",
      "evidence-auth:order-001",
      "tenant-order",
      "authorized",
      "actor-order",
      "initial grant",
      "2026-01-01T00:00:00.000Z"
    );

    assert.throws(
      () => insertEvent.run(
        "event:second-grant",
        "evidence-auth:order-001",
        "tenant-order",
        "authorized",
        "actor-order",
        "duplicate grant",
        "2026-01-02T00:00:00.000Z"
      ),
      /authorization grant event must be first/
    );

    assert.throws(
      () => insertEvent.run(
        "event:wrong-tenant",
        "evidence-auth:order-001",
        "tenant-other",
        "revoked",
        "actor-order",
        "cross-tenant event",
        "2026-01-02T00:00:00.000Z"
      ),
      /tenant scope mismatch/
    );

    insertEvent.run(
      "event:revoke",
      "evidence-auth:order-001",
      "tenant-order",
      "revoked",
      "actor-order",
      "authorized revocation",
      "2026-01-03T00:00:00.000Z"
    );

    assert.throws(
      () => insertEvent.run(
        "event:second-revoke",
        "evidence-auth:order-001",
        "tenant-order",
        "revoked",
        "actor-order",
        "duplicate revocation",
        "2026-01-04T00:00:00.000Z"
      ),
      /authorization is already revoked/
    );

    assert.equal(
      database.prepare(`
        SELECT COUNT(*) AS count
        FROM institutional_evidence_authorization_events
        WHERE authorization_ref = ?
      `).get("evidence-auth:order-001").count,
      2
    );
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
