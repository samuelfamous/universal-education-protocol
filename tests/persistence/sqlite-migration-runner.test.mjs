import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";

const migrations = [
  {
    version: 1,
    name: "create_accounts",
    sql: "CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL);"
  },
  {
    version: 2,
    name: "create_records",
    sql: "CREATE TABLE records (id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id));"
  }
];

function withDatabase(callback) {
  const directory = mkdtempSync(join(tmpdir(), "uep-migrations-"));
  const database = new DatabaseSync(join(directory, "test.sqlite"));

  try {
    database.exec("PRAGMA foreign_keys = ON");
    callback(database);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

test("applies migrations in version order on first startup", () => {
  withDatabase((database) => {
    const result = runSqliteMigrations(database, migrations);
    assert.equal(result.status, "ready");
    assert.equal(result.currentVersion, 2);
    assert.equal(result.appliedCount, 2);
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM uep_schema_migrations").get().count, 2);
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'records'").get());
  });
});

test("does not reapply migrations on repeated startup", () => {
  withDatabase((database) => {
    runSqliteMigrations(database, migrations);
    const result = runSqliteMigrations(database, migrations);
    assert.equal(result.appliedCount, 0);
    assert.equal(result.currentVersion, 2);
  });
});

test("applies only newly introduced migrations", () => {
  withDatabase((database) => {
    runSqliteMigrations(database, migrations.slice(0, 1));
    const result = runSqliteMigrations(database, migrations);
    assert.equal(result.appliedCount, 1);
    assert.equal(result.currentVersion, 2);
  });
});

test("rolls back a failed migration without recording it", () => {
  withDatabase((database) => {
    const invalid = [
      migrations[0],
      { version: 2, name: "broken_migration", sql: "CREATE TABLE broken (" }
    ];
    assert.throws(() => runSqliteMigrations(database, invalid));
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM uep_schema_migrations").get().count, 1);
    assert.equal(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'broken'").get(), undefined);
  });
});

test("rejects a changed checksum for an applied migration", () => {
  withDatabase((database) => {
    runSqliteMigrations(database, migrations);
    const changed = [
      { ...migrations[0], sql: "CREATE TABLE accounts (id TEXT PRIMARY KEY);" },
      migrations[1]
    ];
    assert.throws(() => runSqliteMigrations(database, changed), /checksum/i);
  });
});

test("rejects an applied migration missing from the registry", () => {
  withDatabase((database) => {
    runSqliteMigrations(database, migrations);
    assert.throws(() => runSqliteMigrations(database, migrations.slice(0, 1)), /registry|missing/i);
  });
});

test("rejects duplicate and non-contiguous migration versions", () => {
  withDatabase((database) => {
    assert.throws(() => runSqliteMigrations(database, [
      migrations[0],
      { ...migrations[0], name: "duplicate" }
    ]));
    assert.throws(() => runSqliteMigrations(database, [
      migrations[0],
      { ...migrations[1], version: 3 }
    ]));
  });
});

test("rejects migration SQL that controls its own transaction", () => {
  withDatabase((database) => {
    assert.throws(() => runSqliteMigrations(database, [
      { version: 1, name: "self_managed", sql: "BEGIN; CREATE TABLE x (id TEXT); COMMIT;" }
    ]), /transaction/i);
  });
});

test("rejects an invalid migration clock without recording a migration", () => {
  withDatabase((database) => {
    assert.throws(() => runSqliteMigrations(database, migrations, {
      now: () => "not-a-date"
    }));
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM uep_schema_migrations").get().count, 0);
  });
});

test("returns immutable migration results", () => {
  withDatabase((database) => {
    const result = runSqliteMigrations(database, migrations);
    assert.equal(Object.isFrozen(result), true);
    assert.equal(Object.isFrozen(result.migrations), true);
    assert.throws(() => result.migrations.push({ version: 3 }));
  });
});



test("upgrades a populated v3 event ledger without changing legacy identity or submission data", () => {
  withDatabase((database) => {
    runSqliteMigrations(database, SQLITE_MIGRATIONS.slice(0, 3));

    database.prepare(`
      INSERT INTO event_identities (
        tenant_id, event_id, record_scope,
        record_owner_institution_id, platform_system_scope,
        canonical_content, first_submission_id,
        integrity_conflict_detected
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
    `).run(
      "tenant-legacy", "event-legacy", "institution_scoped",
      "school-legacy", '{"payload":{"status":"present"}}',
"submission-legacy", 1
);

database.prepare(`
INSERT INTO event_submissions (
submission_id, tenant_id, event_id, record_scope,
record_owner_institution_id, platform_system_scope,
event_json, canonical_content, disposition,
identity_result, received_at
) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
`).run(
"submission-legacy", "tenant-legacy", "event-legacy",
"institution_scoped", "school-legacy",
'{"event_id":"event-legacy"}',
'{"payload":{"status":"present"}}',
"QUARANTINED", "INTEGRITY_CONFLICT",
"2026-11-27T12:00:00.000Z"
);

const beforeIdentity = database.prepare(
"SELECT * FROM event_identities WHERE tenant_id = ? AND event_id = ?"
).get("tenant-legacy", "event-legacy");
const beforeSubmission = database.prepare(
"SELECT * FROM event_submissions WHERE submission_id = ?"
).get("submission-legacy");

const result = runSqliteMigrations(database, SQLITE_MIGRATIONS.slice(0, 4));
assert.equal(result.currentVersion, 4);
assert.equal(result.appliedCount, 1);

const afterIdentity = database.prepare(
"SELECT * FROM event_identities WHERE tenant_id = ? AND event_id = ?"
).get("tenant-legacy", "event-legacy");
const afterSubmission = database.prepare(
"SELECT * FROM event_submissions WHERE submission_id = ?"
).get("submission-legacy");

assert.equal(afterIdentity.identity_profile, "legacy-unversioned-v0");
assert.equal(afterSubmission.identity_profile, "legacy-unversioned-v0");

for (const field of Object.keys(beforeIdentity)) {
assert.deepEqual(afterIdentity[field], beforeIdentity[field], field);
}
for (const field of Object.keys(beforeSubmission)) {
assert.deepEqual(afterSubmission[field], beforeSubmission[field], field);
}

assert.throws(() => database.prepare(`
UPDATE event_identities SET identity_profile = ?
WHERE tenant_id = ? AND event_id = ?
`).run("uep-event-identity-jcs-v1", "tenant-legacy", "event-legacy"), /baseline is immutable/);

assert.throws(() => database.prepare(`
UPDATE event_identities SET integrity_conflict_detected = ?
WHERE tenant_id = ? AND event_id = ?
`).run(0, "tenant-legacy", "event-legacy"), /baseline is immutable/);

database.prepare(`
INSERT INTO event_identities (
tenant_id, event_id, record_scope,
record_owner_institution_id, platform_system_scope,
identity_profile, canonical_content, first_submission_id,
integrity_conflict_detected
) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 0)
`).run(
"tenant-legacy", "event-jcs", "institution_scoped",
"school-legacy", "uep-event-identity-jcs-v1",
'{"payload":{"status":"late"}}', "submission-jcs"
);

database.prepare(`
INSERT INTO event_submissions (
submission_id, tenant_id, event_id, record_scope,
record_owner_institution_id, platform_system_scope,
event_json, identity_profile, canonical_content,
disposition, identity_result, received_at
) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)
`).run(
"submission-jcs", "tenant-legacy", "event-jcs",
"institution_scoped", "school-legacy",
'{"event_id":"event-jcs"}',
"uep-event-identity-jcs-v1",
'{"payload":{"status":"late"}}',
"PENDING", "FIRST_SEEN", "2026-11-27T12:01:00.000Z"
);

assert.equal(
database.prepare(
"SELECT identity_profile FROM event_identities WHERE event_id = ?"
).get("event-jcs").identity_profile,
"uep-event-identity-jcs-v1"
);
assert.equal(
database.prepare(
"SELECT identity_profile FROM event_submissions WHERE submission_id = ?"
).get("submission-jcs").identity_profile,
"uep-event-identity-jcs-v1"
);
});
});
