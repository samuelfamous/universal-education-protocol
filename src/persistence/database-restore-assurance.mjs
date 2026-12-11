import {
  chmodSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  statSync
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { verifySqliteBackup } from "./database-backup.mjs";
import { verifyAssuredSqliteBackup } from "./database-backup-assurance.mjs";
import { SQLITE_MIGRATIONS } from "./migrations.mjs";
import { ALLOWED_KEY_ALGORITHMS, assertPublicJwkOnly, KEY_ROLES, KEY_STATUS } from "./sqlite-key-lifecycle.mjs";

const REQUIRED_SCHEMA_VERSION = SQLITE_MIGRATIONS.at(-1).version;
const REQUIRED_TABLES = Object.freeze([
  "uep_schema_migrations",
  "tenants",
  "tenant_authority_revisions",
  "actors",
  "event_identities",
  "event_submissions",
  "event_disposition_transitions",
  "authority_signing_keys",
  "authority_signing_key_events"
]);

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }
  for (const nested of Object.values(value)) {
    deepFreeze(nested);
  }
  return Object.freeze(value);
}

/**
 * Preserves an existing live SQLite database (and optional -wal/-shm sidecars)
 * into a restricted-permission forensic quarantine directory before cutover,
 * without mutating or deleting the live files.
 */
export function preserveIncidentDatabase(
  liveDatabasePath,
  quarantineDir,
  { now = () => new Date().toISOString() } = {}
) {
  if (typeof liveDatabasePath !== "string" || liveDatabasePath.trim().length === 0 || liveDatabasePath === ":memory:") {
    throw new TypeError("liveDatabasePath must be a non-empty file path");
  }
  if (typeof quarantineDir !== "string" || quarantineDir.trim().length === 0) {
    throw new TypeError("quarantineDir must be a non-empty directory path");
  }

  const resolvedLive = resolve(liveDatabasePath);
  if (!existsSync(resolvedLive)) {
    throw new Error("Live database file does not exist for forensic preservation");
  }

  const preservedAt = String(now());
  if (Number.isNaN(Date.parse(preservedAt))) {
    throw new TypeError("now() must return a valid ISO-8601 timestamp");
  }

  const safeStamp = preservedAt.replace(/[:.]/g, "-");
  const resolvedQuarantine = resolve(quarantineDir, `incident-${safeStamp}`);
  if (existsSync(resolvedQuarantine)) {
    throw new Error("Quarantine snapshot directory already exists; refusing to overwrite");
  }

  mkdirSync(resolvedQuarantine, { recursive: true, mode: 0o700 });

  const baseName = basename(resolvedLive);
  const preservedFiles = [];

  for (const suffix of ["", "-wal", "-shm"]) {
    const src = `${resolvedLive}${suffix}`;
    if (existsSync(src)) {
      const dst = join(resolvedQuarantine, `${baseName}${suffix}`);
      copyFileSync(src, dst, constants.COPYFILE_EXCL);
      if (process.platform !== "win32") {
        chmodSync(dst, 0o600);
      }
      preservedFiles.push(dst);
    }
  }

  return deepFreeze({
    status: "preserved",
    preservedAt,
    liveDatabasePath: resolvedLive,
    quarantineDirectory: resolvedQuarantine,
    preservedFiles
  });
}

/**
 * Opens a restored SQLite database read-only and validates identity, tenant authority
 * revisions, event-ledger consistency, and cryptographic signing-key trust invariants.
 */
export function validateRestoredDatabaseState(
  restoredPath,
  {
    requiredSchemaVersion = REQUIRED_SCHEMA_VERSION,
    requireActiveSigningKeys = false,
    minimumTenantRevisions = {}
  } = {}
) {
  const sqliteCheck = verifySqliteBackup(restoredPath, { requiredSchemaVersion });
  const resolvedRestored = resolve(restoredPath);

  if (minimumTenantRevisions !== null && (typeof minimumTenantRevisions !== "object" || Array.isArray(minimumTenantRevisions))) {
    throw new TypeError("minimumTenantRevisions must be a plain object mapping tenantId to minimum integer revision");
  }

  const reader = new DatabaseSync(resolvedRestored, { readOnly: true });
  try {
    const existingTables = new Set(
      reader
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table';")
        .all()
        .map((row) => row.name)
    );
    for (const table of REQUIRED_TABLES) {
      if (!existingTables.has(table)) {
        throw new Error(`Restored database is missing required table: ${table}`);
      }
    }

    // 1. Identity & Tenant Authority Revision Invariants (Phase 20.2)
    const missingRevisions = reader
      .prepare(
        `SELECT t.tenant_id
         FROM tenants t
         LEFT JOIN tenant_authority_revisions r ON r.tenant_id = t.tenant_id
         WHERE r.tenant_id IS NULL OR r.revision < 1;`
      )
      .all();
    if (missingRevisions.length > 0) {
      throw new Error(
        `Restored database has ${missingRevisions.length} tenant(s) with missing or invalid authority revisions`
      );
    }

    const revisionRows = reader
      .prepare("SELECT tenant_id, revision FROM tenant_authority_revisions;")
      .all();
    const tenantRevisions = Object.fromEntries(
      revisionRows.map((row) => [row.tenant_id, Number(row.revision)])
    );

    for (const [tenantId, minRev] of Object.entries(minimumTenantRevisions ?? {})) {
      if (!Number.isSafeInteger(minRev) || minRev < 1) {
        throw new TypeError(`minimumTenantRevisions[${tenantId}] must be a positive integer`);
      }
      const restoredRev = tenantRevisions[tenantId];
      if (!Number.isSafeInteger(restoredRev) || restoredRev < minRev) {
        throw new Error(
          `Restored tenant "${tenantId}" authority revision (${restoredRev ?? "missing"}) is older than required minimum (${minRev})`
        );
      }
    }

    const invalidActors = reader
      .prepare("SELECT COUNT(*) AS cnt FROM actors WHERE status NOT IN ('active', 'suspended', 'disabled');")
      .get();
    if (Number(invalidActors?.cnt ?? 0) > 0) {
      throw new Error("Restored database contains actors with invalid lifecycle status");
    }

    // 2. Event-Ledger & Disposition Invariants (Phase 20.2)
    const missingFirstSubmissions = reader
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM event_identities ei
         LEFT JOIN event_submissions es
           ON es.tenant_id = ei.tenant_id
          AND es.event_id = ei.event_id
          AND es.submission_id = ei.first_submission_id
         WHERE es.submission_id IS NULL;`
      )
      .get();
    if (Number(missingFirstSubmissions?.cnt ?? 0) > 0) {
      throw new Error("Restored database contains event_identities without matching first_submission_id");
    }

    const unbackedAccepted = reader
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM event_submissions es
         JOIN event_identities ei
           ON ei.tenant_id = es.tenant_id AND ei.event_id = es.event_id
         LEFT JOIN event_disposition_transitions dt
           ON dt.submission_id = es.submission_id AND dt.to_disposition = 'accepted'
         WHERE es.disposition = 'accepted'
           AND (ei.integrity_conflict_detected != 0 OR dt.transition_id IS NULL);`
      )
      .get();
    if (Number(unbackedAccepted?.cnt ?? 0) > 0) {
      throw new Error("Restored database contains accepted submissions lacking valid transition or conflict-free identity");
    }

    // 3. Cryptographic Signing-Key & Trust Invariants (Phase 20.3)
    const keyRows = reader
      .prepare(
        `SELECT key_id, authority_ref, owner_actor_ref, key_role, scope_type, tenant_id, algorithm, public_jwk_json, status, compromise_revoked
         FROM authority_signing_keys;`
      )
      .all();

    const validRoles = new Set(Object.values(KEY_ROLES));
    const validStatuses = new Set(Object.values(KEY_STATUS));
    const validAlgorithms = new Set(ALLOWED_KEY_ALGORITHMS);

    let activeKeyCount = 0;
    const activeTenantsWithKeys = new Set();

    for (const key of keyRows) {
      if (!validRoles.has(key.key_role)) {
        throw new Error(`Restored signing key "${key.key_id}" has invalid key_role: ${key.key_role}`);
      }
      if (!validStatuses.has(key.status)) {
        throw new Error(`Restored signing key "${key.key_id}" has invalid status: ${key.status}`);
      }
      if (!validAlgorithms.has(key.algorithm)) {
        throw new Error(`Restored signing key "${key.key_id}" has unsupported algorithm: ${key.algorithm}`);
      }

      let parsedJwk;
      try {
        parsedJwk = JSON.parse(key.public_jwk_json);
      } catch {
        throw new Error(`Restored signing key "${key.key_id}" has malformed public_jwk_json`);
      }
      assertPublicJwkOnly(parsedJwk, key.algorithm);

      const compromiseEvent = reader
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM authority_signing_key_events
           WHERE key_id = ? AND event_type = 'compromise_revoked';`
        )
        .get(key.key_id);
      if ((Number(key.compromise_revoked ?? 0) === 1 || Number(compromiseEvent?.cnt ?? 0) > 0) && key.status !== KEY_STATUS.REVOKED) {
        throw new Error(
          `Restored signing key "${key.key_id}" has a compromise_revoked audit record but status is "${key.status}"`
        );
      }

      const latestEvent = reader
        .prepare(
          `SELECT to_status
           FROM authority_signing_key_events
           WHERE key_id = ?
           ORDER BY rowid DESC
           LIMIT 1;`
        )
        .get(key.key_id);
      if (latestEvent && latestEvent.to_status !== key.status) {
        throw new Error(
          `Restored signing key "${key.key_id}" status "${key.status}" drifts from audit trail "${latestEvent.to_status}"`
        );
      }

      if (key.status === KEY_STATUS.ACTIVE) {
        activeKeyCount += 1;
        activeTenantsWithKeys.add(key.tenant_id);
      }
    }

    if (requireActiveSigningKeys) {
      if (activeKeyCount === 0) {
        throw new Error("Restored database has zero active signing keys; cryptographic trust cannot be established");
      }
      const activeTenants = reader
        .prepare("SELECT tenant_id FROM tenants WHERE status = 'active';")
        .all();
      for (const row of activeTenants) {
        if (!activeTenantsWithKeys.has(row.tenant_id)) {
          throw new Error(
            `Restored active tenant "${row.tenant_id}" has no active signing key; refusing trust-anchor vacuum`
          );
        }
      }
    }

    const tenantCount = Number(reader.prepare("SELECT COUNT(*) AS cnt FROM tenants;").get()?.cnt ?? 0);
    const actorCount = Number(reader.prepare("SELECT COUNT(*) AS cnt FROM actors;").get()?.cnt ?? 0);
    const eventCount = Number(reader.prepare("SELECT COUNT(*) AS cnt FROM event_identities;").get()?.cnt ?? 0);

    return deepFreeze({
      integrity: sqliteCheck.integrity,
      foreignKeys: sqliteCheck.foreignKeys,
      schemaVersion: sqliteCheck.schemaVersion,
      appliedMigrations: sqliteCheck.appliedMigrations,
      counts: {
        tenants: tenantCount,
        actors: actorCount,
        events: eventCount,
        signingKeys: keyRows.length,
        activeSigningKeys: activeKeyCount
      },
      tenantRevisions
    });
  } finally {
    reader.close();
  }
}

/**
 * Performs an assured isolated restoration of a verified SQLite backup:
 * 1. Verifies backup manifest, SHA-256 digest, 0600 permissions, and SQLite PRAGMAs.
 * 2. Restores into an isolated target path without overwriting the live database.
 * 3. Validates identity, authority revisions, event-ledger, and signing-key trust invariants.
 * 4. Reports measured RTO without claiming unapproved RPO/RTO certifications.
 */
export function restoreAssuredSqliteBackup(
  backupPath,
  targetPath,
  {
    manifestPath,
    liveDatabasePath,
    requiredSchemaVersion = REQUIRED_SCHEMA_VERSION,
    requireActiveSigningKeys = false,
    minimumTenantRevisions = {},
    now = () => new Date().toISOString()
  } = {}
) {
  if (typeof targetPath !== "string" || targetPath.trim().length === 0 || targetPath === ":memory:") {
    throw new TypeError("Restore targetPath must be a non-empty file path");
  }

  const startedAtMs = performance.now();
  const resolvedBackup = resolve(backupPath);
  const resolvedTarget = resolve(targetPath);

  if (resolvedBackup === resolvedTarget) {
    throw new Error("Restore targetPath must be distinct from backupPath");
  }
  if (liveDatabasePath !== undefined && liveDatabasePath !== ":memory:") {
    if (typeof liveDatabasePath !== "string" || liveDatabasePath.trim().length === 0) {
      throw new TypeError("liveDatabasePath must be a non-empty file path when supplied");
    }
    const resolvedLive = resolve(liveDatabasePath);
    if (resolvedTarget === resolvedLive) {
      throw new Error("Restore targetPath must not overwrite the live database path");
    }
  }
  if (existsSync(resolvedTarget)) {
    throw new Error("Restore target file already exists; refusing to overwrite");
  }

  const verifiedBackup = verifyAssuredSqliteBackup(resolvedBackup, {
    manifestPath,
    requiredSchemaVersion
  });

  mkdirSync(dirname(resolvedTarget), { recursive: true, mode: 0o700 });
  copyFileSync(resolvedBackup, resolvedTarget, constants.COPYFILE_EXCL);
  if (process.platform !== "win32") {
    chmodSync(resolvedTarget, 0o600);
  }

  const postRestore = validateRestoredDatabaseState(resolvedTarget, {
    requiredSchemaVersion,
    requireActiveSigningKeys,
    minimumTenantRevisions
  });

  const completedAt = String(now());
  if (Number.isNaN(Date.parse(completedAt))) {
    throw new TypeError("now() must return a valid ISO-8601 timestamp");
  }
  const rtoMeasuredMs = Math.max(0, Number((performance.now() - startedAtMs).toFixed(3)));

  return deepFreeze({
    status: "restored_verified",
    readyForControlledStartup: true,
    backupId: verifiedBackup.backupId,
    backupPath: resolvedBackup,
    restoredPath: resolvedTarget,
    completedAt,
    rtoMeasuredMs,
    rtoStatus: "drill_measured_not_certified",
    rpoStatus: "unapproved_until_measured",
    sha256Checksum: verifiedBackup.sha256Checksum,
    ...postRestore
  });
}
