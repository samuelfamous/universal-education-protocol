import { constants, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "./migrations.mjs";

const REQUIRED_SCHEMA_VERSION = SQLITE_MIGRATIONS.at(-1).version;

function quoteSqliteString(value) {
  return `\x27${String(value).replace(/\x27/g, "\x27\x27")}\x27`;
}

/**
 * Creates a consistent point-in-time SQLite snapshot using VACUUM INTO
 * without blocking concurrent readers, then verifies the snapshot.
 */
export function createSqliteBackup(database, destinationPath, { requiredSchemaVersion = REQUIRED_SCHEMA_VERSION } = {}) {
  if (database === null || typeof database !== "object" || typeof database.exec !== "function") {
    throw new TypeError("A valid SQLite database connection is required");
  }
  if (typeof destinationPath !== "string" || destinationPath.trim().length === 0 || destinationPath === ":memory:") {
    throw new TypeError("Backup destinationPath must be a non-empty file path");
  }

  const resolvedDestination = resolve(destinationPath);
  if (existsSync(resolvedDestination)) {
    throw new Error("Backup destination file already exists; refusing to overwrite");
  }

  mkdirSync(dirname(resolvedDestination), { recursive: true });
  database.exec(`VACUUM INTO ${quoteSqliteString(resolvedDestination)};`);

  const verification = verifySqliteBackup(resolvedDestination, { requiredSchemaVersion });
  return Object.freeze({
    status: "verified",
    backupPath: resolvedDestination,
    ...verification
  });
}

/**
 * Opens a SQLite backup read-only and verifies page integrity, foreign keys,
 * and applied schema migration version.
 */
export function verifySqliteBackup(backupPath, { requiredSchemaVersion = REQUIRED_SCHEMA_VERSION } = {}) {
  if (typeof backupPath !== "string" || backupPath.trim().length === 0 || backupPath === ":memory:") {
    throw new TypeError("backupPath must be a non-empty file path");
  }
  const resolvedPath = resolve(backupPath);
  if (!existsSync(resolvedPath)) {
    throw new Error("Backup file does not exist");
  }

  const reader = new DatabaseSync(resolvedPath, { readOnly: true });
  try {
    const integrityRows = reader.prepare("PRAGMA integrity_check;").all();
    const integrityOk =
      integrityRows.length === 1 &&
      integrityRows[0]?.integrity_check === "ok";
    if (!integrityOk) {
      throw new Error("SQLite backup failed PRAGMA integrity_check");
    }

    const fkViolations = reader.prepare("PRAGMA foreign_key_check;").all();
    if (fkViolations.length > 0) {
      throw new Error(`SQLite backup failed PRAGMA foreign_key_check (${fkViolations.length} violations)`);
    }

    const migrationTable = reader
      .prepare("SELECT name FROM sqlite_master WHERE type = \x27table\x27 AND name = \x27uep_schema_migrations\x27;")
      .get();
    if (!migrationTable) {
      throw new Error("SQLite backup is missing uep_schema_migrations table");
    }

    const versionRow = reader
      .prepare("SELECT MAX(version) AS current_version, COUNT(*) AS applied_count FROM uep_schema_migrations;")
      .get();
    const currentVersion = Number(versionRow?.current_version ?? 0);
    if (!Number.isSafeInteger(currentVersion) || currentVersion < requiredSchemaVersion) {
      throw new Error(`SQLite backup schema version ${currentVersion} is below required version ${requiredSchemaVersion}`);
    }

    return Object.freeze({
      integrity: "ok",
      foreignKeys: "ok",
      schemaVersion: currentVersion,
      appliedMigrations: Number(versionRow?.applied_count ?? 0)
    });
  } finally {
    reader.close();
  }
}

/**
 * Restores a verified SQLite backup into an isolated destination path
 * without overwriting an existing database file, then verifies the restored copy.
 */
export function restoreSqliteBackup(backupPath, targetPath, { requiredSchemaVersion = REQUIRED_SCHEMA_VERSION } = {}) {
  if (typeof targetPath !== "string" || targetPath.trim().length === 0 || targetPath === ":memory:") {
    throw new TypeError("Restore targetPath must be a non-empty file path");
  }

  const resolvedBackup = resolve(backupPath);
  const resolvedTarget = resolve(targetPath);

  if (resolvedBackup === resolvedTarget) {
    throw new Error("Restore targetPath must be distinct from backupPath");
  }
  if (existsSync(resolvedTarget)) {
    throw new Error("Restore target file already exists; refusing to overwrite");
  }

  verifySqliteBackup(resolvedBackup, { requiredSchemaVersion });

  mkdirSync(dirname(resolvedTarget), { recursive: true });
  copyFileSync(resolvedBackup, resolvedTarget, constants.COPYFILE_EXCL);

  const verification = verifySqliteBackup(resolvedTarget, { requiredSchemaVersion });
  return Object.freeze({
    status: "restored",
    backupPath: resolvedBackup,
    restoredPath: resolvedTarget,
    ...verification
  });
}
