import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { createAssuredSqliteBackup } from "../../src/persistence/database-backup-assurance.mjs";
import {
  createOperationalMonitor,
  probeBackupHealth,
  probeDiskCapacity,
  probeSqliteHealth
} from "../../src/runtime/operational-monitoring.mjs";

test("Phase 20.4: operational monitor evaluates database, backup freshness, disk capacity, readiness, and sanitized startup failures", () => {
  const root = join(tmpdir(), `uep-monitor-20-4-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const liveDir = join(root, "live");
  const backupDir = join(root, "backups");
  mkdirSync(liveDir, { recursive: true });
  mkdirSync(backupDir, { recursive: true });

  const liveDbPath = join(liveDir, "uep.sqlite");
  const db = new DatabaseSync(liveDbPath);
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);

    createAssuredSqliteBackup(db, join(backupDir, "snap-1.sqlite"), {
      liveDatabasePath: liveDbPath,
      now: () => "2026-12-11T10:00:00.000Z"
    });

    const monitor = createOperationalMonitor({
      database: db,
      backupDirectory: backupDir,
      storagePaths: [liveDir, backupDir],
      maxBackupAgeMs: 60 * 60 * 1000,
      warnFreeRatio: 0.0001,
      criticalFreeRatio: 0.00001,
      readinessProvider: () => ({ ready: true, persistence: true, application: true, authorization: true }),
      now: () => "2026-12-11T10:30:00.000Z"
    });

    const healthyReport = monitor.collectDiagnostics();
    assert.equal(healthyReport.status, "healthy");
    assert.equal(healthyReport.healthy, true);
    assert.equal(healthyReport.components.database.integrity, "ok");
    assert.equal(healthyReport.components.backups.stale, false);
    assert.equal(healthyReport.components.disk.healthy, true);
    assert.equal(Object.isFrozen(healthyReport), true);

    // Record a startup failure containing a secret bearer token -> must be redacted and surface degraded status
    monitor.recordStartupFailure("oidc_bootstrap", new Error("OIDC fetch failed with Bearer eyJhbGciOiJSUzI1NiJ9.secret.sig"));
    const degradedReport = monitor.collectDiagnostics();
    assert.equal(degradedReport.status, "degraded");
    assert.equal(degradedReport.healthy, true);
    assert.equal(degradedReport.components.startupFailures.count, 1);
    assert.equal(degradedReport.components.startupFailures.recent[0].message.includes("secret"), false);

    // Stale backup (> maxBackupAgeMs) triggers critical status
    const staleBackupProbe = probeBackupHealth({
      backupDirectory: backupDir,
      maxBackupAgeMs: 60 * 60 * 1000,
      now: () => "2026-12-11T12:00:00.000Z"
    });
    assert.equal(staleBackupProbe.status, "critical");
    assert.equal(staleBackupProbe.stale, true);

    // Disk probe with impossible threshold flags critical capacity alert
    const diskCritical = probeDiskCapacity({
      paths: [liveDir],
      criticalFreeRatio: 0.999999,
      now: () => "2026-12-11T10:30:00.000Z"
    });
    assert.equal(diskCritical.status, "critical");
    assert.equal(diskCritical.healthy, false);

    // Closed database handle fails closed
    db.close();
    const closedDbProbe = probeSqliteHealth(db);
    assert.equal(closedDbProbe.status, "critical");
    assert.equal(closedDbProbe.healthy, false);
  } finally {
    try { db.close(); } catch {}
    rmSync(root, { recursive: true, force: true });
  }
});
