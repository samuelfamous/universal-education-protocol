import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { createSqliteKeyLifecycleRepository } from "../../src/persistence/sqlite-key-lifecycle.mjs";
import { createAssuredSqliteBackup } from "../../src/persistence/database-backup-assurance.mjs";
import {
  preserveIncidentDatabase,
  restoreAssuredSqliteBackup,
  validateRestoredDatabaseState
} from "../../src/persistence/database-restore-assurance.mjs";

function seedOperationalDatabase(dbPath) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  runSqliteMigrations(db, SQLITE_MIGRATIONS);

  const now = "2026-12-11T08:00:00.000Z";
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?);").run(
    "tenant-edu-1",
    "OmniEd District One",
    "active",
    now,
    now
  );
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?);").run(
    "actor-admin-1",
    "person",
    "active",
    now,
    now
  );

  const { publicKey } = generateKeyPairSync("ed25519");
  const publicJwk = publicKey.export({ format: "jwk" });

  const keyRepo = createSqliteKeyLifecycleRepository(db);
  keyRepo.bootstrapSigningKey({
    keyId: "key-pub-1",
    authorityRef: "auth-root-1",
    ownerActorRef: "actor-admin-1",
    actorRef: "actor-admin-1",
    keyRole: "policy_publication",
    scopeType: "tenant",
    tenantId: "tenant-edu-1",
    expectedAuthorityRevision: 1,
    algorithm: "EdDSA",
    publicJwk,
    validFrom: now,
    validUntil: "2027-12-11T08:00:00.000Z",
    reason: "Bootstrap active publication key",
    occurredAt: now
  });

  return { db, keyRepo };
}

test("Phase 20.2 & 20.3: preserveIncidentDatabase and restoreAssuredSqliteBackup verify state, trust keys, and measure RTO", () => {
  const root = join(tmpdir(), `uep-restore-20-2-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const liveDbPath = join(root, "live", "uep.sqlite");
  const { db } = seedOperationalDatabase(liveDbPath);
  try {
    const backupPath = join(root, "backups", "uep-snap.sqlite");
    const manifest = createAssuredSqliteBackup(db, backupPath, {
      liveDatabasePath: liveDbPath,
      now: () => "2026-12-11T09:00:00.000Z"
    });
    db.close();

    // 1. Preserve live DB for forensic investigation before cutover
    const preservation = preserveIncidentDatabase(liveDbPath, join(root, "quarantine"), {
      now: () => "2026-12-11T09:30:00.000Z"
    });
    assert.equal(preservation.status, "preserved");
    assert.equal(existsSync(liveDbPath), true);
    assert.equal(preservation.preservedFiles.length >= 1, true);
    if (process.platform !== "win32") {
      assert.equal(statSync(preservation.preservedFiles[0]).mode & 0o777, 0o600);
    }

    // 2. Reject restoring directly onto live database path
    assert.throws(
      () => restoreAssuredSqliteBackup(backupPath, liveDbPath, { liveDatabasePath: liveDbPath }),
      /must not overwrite the live database/
    );

    // 3. Restore into isolated target path and validate identity, authority, ledger, and signing keys
    const isolatedTarget = join(root, "recovered", "uep-recovered.sqlite");
    const restored = restoreAssuredSqliteBackup(backupPath, isolatedTarget, {
      liveDatabasePath: liveDbPath,
      requireActiveSigningKeys: true,
      minimumTenantRevisions: { "tenant-edu-1": 3 },
      now: () => "2026-12-11T09:31:00.000Z"
    });

    assert.equal(restored.status, "restored_verified");
    assert.equal(restored.readyForControlledStartup, true);
    assert.equal(restored.backupId, manifest.backupId);
    assert.equal(restored.counts.tenants, 1);
    assert.equal(restored.counts.activeSigningKeys, 1);
    assert.equal(typeof restored.rtoMeasuredMs, "number");
    assert.equal(restored.rtoStatus, "drill_measured_not_certified");
    assert.equal(restored.rpoStatus, "unapproved_until_measured");
    assert.equal(Object.isFrozen(restored), true);
  } finally {
    try { db.close(); } catch {}
    rmSync(root, { recursive: true, force: true });
  }
});

test("Phase 20.2: restoreAssuredSqliteBackup rejects stale tenant authority revisions", () => {
  const root = join(tmpdir(), `uep-restore-20-2-stale-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const liveDbPath = join(root, "live", "uep.sqlite");
  const { db } = seedOperationalDatabase(liveDbPath);
  try {
    const backupPath = join(root, "backups", "uep-snap.sqlite");
    createAssuredSqliteBackup(db, backupPath, { liveDatabasePath: liveDbPath });
    db.close();

    const isolatedTarget = join(root, "recovered", "uep-stale.sqlite");
    assert.throws(
      () =>
        restoreAssuredSqliteBackup(backupPath, isolatedTarget, {
          liveDatabasePath: liveDbPath,
          minimumTenantRevisions: { "tenant-edu-1": 5 }
        }),
      /older than required minimum/
    );
  } finally {
    try { db.close(); } catch {}
    rmSync(root, { recursive: true, force: true });
  }
});

test("Phase 20.3: validateRestoredDatabaseState rejects trust-anchor vacuum after compromise revocation", () => {
  const root = join(tmpdir(), `uep-restore-20-3-trust-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const dbPath = join(root, "db.sqlite");
  const { db, keyRepo } = seedOperationalDatabase(dbPath);
  try {
    keyRepo.transitionSigningKey({
      keyId: "key-pub-1",
      tenantId: "tenant-edu-1",
      expectedAuthorityRevision: 3,
      expectedCurrentStatus: "active",
      targetStatus: "revoked",
      actorRef: "actor-admin-1",
      authorityRef: "auth-root-1",
      reason: "Emergency compromise revocation",
      compromise: true,
      occurredAt: "2026-12-11T10:00:00.000Z"
    });
    db.close();

    assert.throws(
      () => validateRestoredDatabaseState(dbPath, { requireActiveSigningKeys: true }),
      /zero active signing keys/
    );
  } finally {
    try { db.close(); } catch {}
    rmSync(root, { recursive: true, force: true });
  }
});
