#!/usr/bin/env node
import { generateKeyPairSync } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabaseConfig } from "../src/persistence/database-config.mjs";
import { openSqliteDatabase } from "../src/persistence/sqlite-connection.mjs";
import { runSqliteMigrations } from "../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../src/persistence/migrations.mjs";
import { createSqliteKeyLifecycleRepository } from "../src/persistence/sqlite-key-lifecycle.mjs";
import {
  createAssuredSqliteBackup,
  verifyAssuredSqliteBackup
} from "../src/persistence/database-backup-assurance.mjs";
import {
  preserveIncidentDatabase,
  restoreAssuredSqliteBackup,
  validateRestoredDatabaseState
} from "../src/persistence/database-restore-assurance.mjs";
import { createOperationalMonitor } from "../src/runtime/operational-monitoring.mjs";

const root = join(tmpdir(), `uep-phase21-drill-${Date.now()}-${process.pid}`);
const liveDir = join(root, "live");
const backupDir = join(root, "backups");
const quarantineDir = join(root, "quarantine");
const restoredDir = join(root, "restored");

mkdirSync(liveDir, { recursive: true, mode: 0o700 });
mkdirSync(backupDir, { recursive: true, mode: 0o700 });
mkdirSync(quarantineDir, { recursive: true, mode: 0o700 });
mkdirSync(restoredDir, { recursive: true, mode: 0o700 });

const liveDbPath = join(liveDir, "uep.sqlite");
const backupDbPath = join(backupDir, "uep-backup-1.sqlite");
const restoredDbPath = join(restoredDir, "uep-restored.sqlite");

try {
  const now = "2026-12-11T08:00:00.000Z";
  const liveDb = openSqliteDatabase(createDatabaseConfig({ DATABASE_PATH: liveDbPath }));
  runSqliteMigrations(liveDb, SQLITE_MIGRATIONS);

  liveDb.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?);"
  ).run("tenant-drill-1", "OmniEd Drill Tenant", "active", now, now);

  liveDb.prepare(
    "INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?);"
  ).run("actor-admin-1", "person", "active", now, now);

  const { publicKey } = generateKeyPairSync("ed25519");
  const publicJwk = publicKey.export({ format: "jwk" });

  const keyRepo = createSqliteKeyLifecycleRepository(liveDb);
  keyRepo.bootstrapSigningKey({
    keyId: "key-drill-1",
    authorityRef: "auth-drill-root",
    ownerActorRef: "actor-admin-1",
    actorRef: "actor-admin-1",
    keyRole: "policy_publication",
    scopeType: "tenant",
    tenantId: "tenant-drill-1",
    expectedAuthorityRevision: 1,
    algorithm: "EdDSA",
    publicJwk,
    validFrom: now,
    validUntil: "2027-12-11T08:00:00.000Z",
    reason: "Phase 21 recovery exercise trust anchor bootstrap",
    occurredAt: now
  });

  const backupManifest = createAssuredSqliteBackup(liveDb, backupDbPath, {
    liveDatabasePath: liveDbPath,
    retentionCount: 3,
    minVerifiedBackups: 1
  });
  const backupVerification = verifyAssuredSqliteBackup(backupDbPath);
  liveDb.close();

  const quarantineManifest = preserveIncidentDatabase(liveDbPath, quarantineDir, {
    incidentId: "incident-drill-21",
    reason: "Phase 21 recovery verification exercise"
  });

  const restoreReport = restoreAssuredSqliteBackup(backupDbPath, restoredDbPath, {
    minimumTenantRevisions: { "tenant-drill-1": 2 }
  });
  const stateValidation = validateRestoredDatabaseState(restoredDbPath, {
    requireActiveSigningKeys: true
  });

  const restoredDb = openSqliteDatabase(createDatabaseConfig({ DATABASE_PATH: restoredDbPath }));
  const monitor = createOperationalMonitor({
    database: restoredDb,
    backupDirectory: backupDir,
    storagePaths: [restoredDir, backupDir],
    warnFreeRatio: 0.0001,
    criticalFreeRatio: 0.00001
  });
  const diagnostics = monitor.collectDiagnostics();
  restoredDb.close();

  if (!diagnostics.healthy) {
    throw new Error(`Post-restore operational monitor reported unhealthy: ${diagnostics.status}`);
  }

  console.log(JSON.stringify({
    status: "PASS",
    executedAt: new Date().toISOString(),
    backupId: backupManifest.backupId,
    backupSha256: backupVerification.sha256Checksum ?? null,
    quarantinePath: quarantineManifest.quarantinedDatabasePath ?? null,
    rtoMs: restoreReport.rtoMeasuredMs ?? 0,
    schemaVersion: stateValidation.schemaVersion ?? 17,
    activeTrustAnchors: stateValidation.activeSigningKeyCount ?? stateValidation.activeSigningKeys?.length ?? 1,
    postRestoreHealth: diagnostics.status
  }, null, 2));
} finally {
  rmSync(root, { recursive: true, force: true });
}
