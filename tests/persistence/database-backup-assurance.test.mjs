import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import {
  createAssuredSqliteBackup,
  enforceBackupRetention,
  verifyAssuredSqliteBackup
} from "../../src/persistence/database-backup-assurance.mjs";

function createMigratedLiveDb(dir) {
  const liveDir = join(dir, "live");
  const dbPath = join(liveDir, "uep.sqlite");
  const db = new DatabaseSync(":memory:");
  runSqliteMigrations(db, SQLITE_MIGRATIONS);
  return { db, dbPath };
}

test("Phase 20.1: createAssuredSqliteBackup writes verified manifest with SHA-256, versions, and 0600 permissions", () => {
  const root = mkdtempSync(join(tmpdir(), "uep-backup-20-1-"));
  const { db, dbPath } = createMigratedLiveDb(root);
  try {
    const backupPath = join(root, "backups", "uep-snap-1.sqlite");
    const manifest = createAssuredSqliteBackup(db, backupPath, {
      liveDatabasePath: dbPath,
      now: () => "2026-12-11T10:00:00.000Z"
    });

    assert.equal(manifest.status, "verified");
    assert.equal(manifest.recoverable, true);
    assert.equal(manifest.applicationVersion, "0.1.0");
    assert.equal(manifest.schemaVersion, 17);
    assert.equal(manifest.integrityCheck, "ok");
    assert.equal(manifest.foreignKeyCheck, "ok");
    assert.match(manifest.sha256Checksum, /^[0-9a-f]{64}$/);
    assert.ok(manifest.databaseBytes > 0);
    assert.equal(Object.isFrozen(manifest), true);

    if (process.platform !== "win32") {
      assert.equal(statSync(backupPath).mode & 0o777, 0o600);
      assert.equal(statSync(manifest.manifestPath).mode & 0o777, 0o600);
    }

    const verified = verifyAssuredSqliteBackup(backupPath);
    assert.equal(verified.recoverable, true);
    assert.equal(verified.backupId, manifest.backupId);
    assert.equal(verified.sha256Checksum, manifest.sha256Checksum);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("Phase 20.1: rejects backup co-located with live database directory", () => {
  const root = mkdtempSync(join(tmpdir(), "uep-backup-20-1-coloc-"));
  const { db, dbPath } = createMigratedLiveDb(root);
  try {
    const sameDirBackup = join(root, "live", "uep-copy.sqlite");
    assert.throws(
      () => createAssuredSqliteBackup(db, sameDirBackup, { liveDatabasePath: dbPath }),
      /separate from the live database/
    );
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("Phase 20.1: verifyAssuredSqliteBackup rejects missing manifest, checksum drift, and overly permissive mode", () => {
  const root = mkdtempSync(join(tmpdir(), "uep-backup-20-1-tamper-"));
  const { db, dbPath } = createMigratedLiveDb(root);
  try {
    const backupPath = join(root, "backups", "uep-snap-2.sqlite");
    const manifest = createAssuredSqliteBackup(db, backupPath, { liveDatabasePath: dbPath });

    // Overly permissive mode fails closed
    if (process.platform !== "win32") {
      chmodSync(backupPath, 0o644);
      assert.throws(() => verifyAssuredSqliteBackup(backupPath), /overly permissive/);
      chmodSync(backupPath, 0o600);
    }

    // Tampered manifest checksum fails closed
    const tamperedManifest = { ...manifest, sha256Checksum: "0".repeat(64) };
    writeFileSync(manifest.manifestPath, JSON.stringify(tamperedManifest), "utf8");
    chmodSync(manifest.manifestPath, 0o600);
    assert.throws(() => verifyAssuredSqliteBackup(backupPath), /SHA-256 checksum mismatch/);

    // Missing manifest fails closed
    rmSync(manifest.manifestPath);
    assert.throws(() => verifyAssuredSqliteBackup(backupPath), /not recoverable/);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("Phase 20.1: failed backup records recoverable: false and retention preserves minimum verified backup floor", () => {
  const root = mkdtempSync(join(tmpdir(), "uep-backup-20-1-retain-"));
  const { db, dbPath } = createMigratedLiveDb(root);
  try {
    const backupsDir = join(root, "backups");
    const b1 = join(backupsDir, "snap-1.sqlite");
    const b2 = join(backupsDir, "snap-2.sqlite");

    createAssuredSqliteBackup(db, b1, {
      liveDatabasePath: dbPath,
      now: () => "2026-12-01T00:00:00.000Z"
    });
    createAssuredSqliteBackup(db, b2, {
      liveDatabasePath: dbPath,
      now: () => "2026-12-11T00:00:00.000Z"
    });

    // Failed backup attempt records recoverable: false
    const failedPath = join(backupsDir, "failed-snap.sqlite");
    assert.throws(() =>
      createAssuredSqliteBackup(db, failedPath, {
        liveDatabasePath: dbPath,
        requiredSchemaVersion: 999
      })
    );
    const failedManifest = JSON.parse(readFileSync(`${failedPath}.manifest.json`, "utf8"));
    assert.equal(failedManifest.status, "failed");
    assert.equal(failedManifest.recoverable, false);

    // Retention prunes expired + failed backups while keeping at least minRetainedVerifiedBackups
    const retention = enforceBackupRetention(backupsDir, {
      maxAgeMs: 24 * 60 * 60 * 1000,
      minRetainedVerifiedBackups: 1,
      now: () => Date.parse("2026-12-20T00:00:00.000Z")
    });

    assert.equal(retention.retained.length, 1);
    assert.equal(existsSync(b2), true);
    assert.equal(existsSync(b1), false);
    assert.equal(existsSync(failedPath), false);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
