import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";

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
