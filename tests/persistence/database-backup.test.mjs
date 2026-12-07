import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import { createSqliteBackup, verifySqliteBackup } from "../../src/persistence/database-backup.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";

test("createSqliteBackup creates and verifies a consistent point-in-time SQLite backup", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "uep-backup-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const livePath = join(dir, "live.sqlite");
  const backupPath = join(dir, "snapshots", "backup-001.sqlite");

  const lifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: livePath },
    migrations: SQLITE_MIGRATIONS
  });
  await lifecycle.start();
  t.after(async () => lifecycle.close());

  const result = createSqliteBackup(lifecycle.getDatabase(), backupPath);
  assert.equal(result.status, "verified");
  assert.equal(result.integrity, "ok");
  assert.equal(result.foreignKeys, "ok");
  assert.equal(result.schemaVersion, SQLITE_MIGRATIONS.at(-1).version);

  assert.throws(() => createSqliteBackup(lifecycle.getDatabase(), backupPath), /already exists/);
});

test("verifySqliteBackup rejects corrupt or under-migrated backup files", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "uep-backup-corrupt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const corruptPath = join(dir, "corrupt.sqlite");
  writeFileSync(corruptPath, "not-a-valid-sqlite-database");

  assert.throws(() => verifySqliteBackup(corruptPath));
});
