import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  closeSync,
  constants,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createSqliteBackup, verifySqliteBackup } from "./database-backup.mjs";
import { SQLITE_MIGRATIONS } from "./migrations.mjs";

const REQUIRED_SCHEMA_VERSION = SQLITE_MIGRATIONS.at(-1).version;
const DEFAULT_APPLICATION_VERSION = "0.1.0";
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

function deepFreeze(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  for (const nested of Object.values(value)) {
    deepFreeze(nested);
  }
  return Object.freeze(value);
}

function sha256File(filePath) {
  const bytes = readFileSync(filePath);
  return {
    bytes: bytes.byteLength,
    sha256Checksum: createHash("sha256").update(bytes).digest("hex")
  };
}

function defaultManifestPath(backupPath) {
  return `${resolve(backupPath)}.manifest.json`;
}

function assertIndependentBackupLocation(resolvedBackup, liveDatabasePath) {
  if (liveDatabasePath === undefined) {
    return;
  }
  if (typeof liveDatabasePath !== "string" || liveDatabasePath.trim().length === 0) {
    throw new TypeError("liveDatabasePath must be a non-empty file path when supplied");
  }
  if (liveDatabasePath === ":memory:") {
    return;
  }
  const resolvedLive = resolve(liveDatabasePath);
  if (resolvedBackup === resolvedLive) {
    throw new Error("Backup destination must not equal the live database path");
  }
  if (dirname(resolvedBackup) === dirname(resolvedLive)) {
    throw new Error("Backup destination must reside in a storage directory separate from the live database");
  }
}

function assertRestrictedFilePermissions(filePath, label) {
  if (process.platform === "win32") {
    return;
  }
  const mode = statSync(filePath).mode & 0o777;
  if ((mode & 0o077) !== 0) {
    throw new Error(`${label} has overly permissive file mode 0${mode.toString(8)}; expected 0600`);
  }
}

function writeRestrictedFile(filePath, content) {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  writeFileSync(filePath, content, { encoding: "utf8", mode: 0o600, flag: "wx" });
  if (process.platform !== "win32") {
    chmodSync(filePath, 0o600);
  }
}

function secureEraseFile(filePath) {
  if (!existsSync(filePath)) {
    return;
  }
  const size = statSync(filePath).size;
  if (size > 0) {
    const fd = openSync(filePath, "r+");
    try {
      const zeros = Buffer.alloc(Math.min(size, 65536), 0);
      let offset = 0;
      while (offset < size) {
        const chunk = Math.min(zeros.byteLength, size - offset);
        writeSync(fd, zeros, 0, chunk, offset);
        offset += chunk;
      }
    } finally {
      closeSync(fd);
    }
  }
  unlinkSync(filePath);
}

/**
 * Creates a point-in-time SQLite backup, verifies integrity/foreign-keys/migrations,
 * computes its SHA-256 digest, enforces 0600 permissions, and writes an independent
 * operational manifest record. Never reports unverified backups as recoverable.
 */
export function createAssuredSqliteBackup(
  database,
  destinationPath,
  {
    liveDatabasePath,
    applicationVersion = DEFAULT_APPLICATION_VERSION,
    requiredSchemaVersion = REQUIRED_SCHEMA_VERSION,
    now = () => new Date().toISOString(),
    backupId = randomUUID()
  } = {}
) {
  if (typeof destinationPath !== "string" || destinationPath.trim().length === 0 || destinationPath === ":memory:") {
    throw new TypeError("Backup destinationPath must be a non-empty file path");
  }
  if (typeof applicationVersion !== "string" || applicationVersion.trim().length === 0) {
    throw new TypeError("applicationVersion must be a non-empty string");
  }
  if (typeof backupId !== "string" || backupId.trim().length === 0) {
    throw new TypeError("backupId must be a non-empty string");
  }

  const resolvedBackup = resolve(destinationPath);
  const manifestPath = defaultManifestPath(resolvedBackup);
  if (existsSync(manifestPath)) {
    throw new Error("Backup manifest file already exists; refusing to overwrite");
  }

  assertIndependentBackupLocation(resolvedBackup, liveDatabasePath);

  const createdAt = String(now());
  if (Number.isNaN(Date.parse(createdAt))) {
    throw new TypeError("now() must return a valid ISO-8601 timestamp");
  }

  const backupDir = dirname(resolvedBackup);
  if (!existsSync(backupDir)) {
    mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  }

  try {
    const backupResult = createSqliteBackup(database, resolvedBackup, { requiredSchemaVersion });
    if (process.platform !== "win32") {
      chmodSync(resolvedBackup, 0o600);
    }
    const { bytes, sha256Checksum } = sha256File(resolvedBackup);

    const manifest = deepFreeze({
      backupId,
      createdAt,
      applicationVersion,
      schemaVersion: backupResult.schemaVersion,
      appliedMigrations: backupResult.appliedMigrations,
      backupPath: resolvedBackup,
      manifestPath,
      databaseBytes: bytes,
      sha256Checksum,
      integrityCheck: backupResult.integrity,
      foreignKeyCheck: backupResult.foreignKeys,
      status: "verified",
      recoverable: true
    });

    writeRestrictedFile(manifestPath, `${JSON.stringify(manifest, null, 2)}
`);
    return manifest;
  } catch (error) {
    const failedManifest = deepFreeze({
      backupId,
      createdAt,
      applicationVersion,
      schemaVersion: null,
      appliedMigrations: null,
      backupPath: resolvedBackup,
      manifestPath,
      databaseBytes: existsSync(resolvedBackup) ? statSync(resolvedBackup).size : 0,
      sha256Checksum: null,
      integrityCheck: "failed",
      foreignKeyCheck: "failed",
      status: "failed",
      recoverable: false,
      failureReason: error instanceof Error ? error.message : String(error)
    });

    if (!existsSync(manifestPath)) {
      writeRestrictedFile(manifestPath, `${JSON.stringify(failedManifest, null, 2)}
`);
    }
    throw error;
  }
}

/**
 * Independently verifies a SQLite backup against its operational manifest,
 * filesystem permissions, byte size, SHA-256 digest, and SQLite PRAGMA checks.
 */
export function verifyAssuredSqliteBackup(
  backupPath,
  {
    manifestPath,
    requiredSchemaVersion = REQUIRED_SCHEMA_VERSION,
    requireRestrictedPermissions = true
  } = {}
) {
  if (typeof backupPath !== "string" || backupPath.trim().length === 0 || backupPath === ":memory:") {
    throw new TypeError("backupPath must be a non-empty file path");
  }

  const resolvedBackup = resolve(backupPath);
  const resolvedManifest = manifestPath ? resolve(manifestPath) : defaultManifestPath(resolvedBackup);

  if (!existsSync(resolvedBackup)) {
    throw new Error("Backup file does not exist");
  }
  if (!existsSync(resolvedManifest)) {
    throw new Error("Backup operational manifest does not exist; backup is not recoverable");
  }

  if (requireRestrictedPermissions) {
    assertRestrictedFilePermissions(resolvedBackup, "Backup database file");
    assertRestrictedFilePermissions(resolvedManifest, "Backup manifest file");
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(resolvedManifest, "utf8"));
  } catch {
    throw new Error("Backup operational manifest is malformed JSON");
  }

  if (manifest === null || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new Error("Backup operational manifest must be an object");
  }
  if (manifest.status !== "verified" || manifest.recoverable !== true) {
    throw new Error("Backup manifest indicates an unverified or failed backup");
  }
  if (typeof manifest.backupId !== "string" || manifest.backupId.trim().length === 0) {
    throw new Error("Backup manifest is missing backupId");
  }
  if (typeof manifest.createdAt !== "string" || Number.isNaN(Date.parse(manifest.createdAt))) {
    throw new Error("Backup manifest has invalid createdAt timestamp");
  }
  if (typeof manifest.applicationVersion !== "string" || manifest.applicationVersion.trim().length === 0) {
    throw new Error("Backup manifest is missing applicationVersion");
  }
  if (!Number.isSafeInteger(manifest.databaseBytes) || manifest.databaseBytes <= 0) {
    throw new Error("Backup manifest has invalid databaseBytes");
  }
  if (typeof manifest.sha256Checksum !== "string" || !SHA256_HEX_RE.test(manifest.sha256Checksum)) {
    throw new Error("Backup manifest has invalid sha256Checksum");
  }

  const actual = sha256File(resolvedBackup);
  if (actual.bytes !== manifest.databaseBytes) {
    throw new Error(`Backup byte size mismatch: expected ${manifest.databaseBytes}, got ${actual.bytes}`);
  }
  if (actual.sha256Checksum !== manifest.sha256Checksum) {
    throw new Error("Backup SHA-256 checksum mismatch; artifact may be corrupted or tampered");
  }

  const sqliteCheck = verifySqliteBackup(resolvedBackup, { requiredSchemaVersion });
  if (sqliteCheck.schemaVersion !== manifest.schemaVersion) {
    throw new Error(`Backup schema version mismatch: manifest ${manifest.schemaVersion}, actual ${sqliteCheck.schemaVersion}`);
  }

  return deepFreeze({
    backupId: manifest.backupId,
    createdAt: manifest.createdAt,
    applicationVersion: manifest.applicationVersion,
    schemaVersion: sqliteCheck.schemaVersion,
    appliedMigrations: sqliteCheck.appliedMigrations,
    backupPath: resolvedBackup,
    manifestPath: resolvedManifest,
    databaseBytes: actual.bytes,
    sha256Checksum: actual.sha256Checksum,
    integrityCheck: sqliteCheck.integrity,
    foreignKeyCheck: sqliteCheck.foreignKeys,
    status: "verified",
    recoverable: true
  });
}

/**
 * Enforces backup retention and secure disposal without ever deleting below
 * minRetainedVerifiedBackups.
 */
export function enforceBackupRetention(
  backupDir,
  {
    maxAgeMs,
    maxCount,
    minRetainedVerifiedBackups = 1,
    now = () => Date.now()
  } = {}
) {
  if (typeof backupDir !== "string" || backupDir.trim().length === 0) {
    throw new TypeError("backupDir must be a non-empty directory path");
  }
  if (!Number.isSafeInteger(minRetainedVerifiedBackups) || minRetainedVerifiedBackups < 1) {
    throw new TypeError("minRetainedVerifiedBackups must be an integer >= 1");
  }

  const resolvedDir = resolve(backupDir);
  if (!existsSync(resolvedDir)) {
    return deepFreeze({ retained: [], disposed: [] });
  }

  const currentMs = Number(now());
  const entries = readdirSync(resolvedDir)
    .filter((name) => name.endsWith(".manifest.json"))
    .map((name) => {
      const manifestPath = join(resolvedDir, name);
      const backupPath = manifestPath.slice(0, -".manifest.json".length);
      let manifest = null;
      let verified = false;
      try {
        manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        verifyAssuredSqliteBackup(backupPath, { manifestPath, requireRestrictedPermissions: false });
        verified = true;
      } catch {
        verified = false;
      }
      const createdMs = manifest?.createdAt ? Date.parse(manifest.createdAt) : 0;
      return { manifestPath, backupPath, manifest, verified, createdMs: Number.isNaN(createdMs) ? 0 : createdMs };
    })
    .sort((a, b) => b.createdMs - a.createdMs);

  const verifiedEntries = entries.filter((e) => e.verified);
  const retainedVerified = new Set();
  const disposed = [];
  const retained = [];

  for (const entry of entries) {
    if (!entry.verified) {
      secureEraseFile(entry.backupPath);
      secureEraseFile(entry.manifestPath);
      disposed.push({ backupPath: entry.backupPath, reason: "unverified_or_failed" });
      continue;
    }

    const mustKeepForFloor = retainedVerified.size < minRetainedVerifiedBackups;
    const exceedsCount = Number.isSafeInteger(maxCount) && maxCount >= 1 && retainedVerified.size >= maxCount;
    const exceedsAge =
      Number.isFinite(maxAgeMs) && maxAgeMs > 0 && currentMs - entry.createdMs > maxAgeMs;

    if (!mustKeepForFloor && (exceedsCount || exceedsAge)) {
      secureEraseFile(entry.backupPath);
      secureEraseFile(entry.manifestPath);
      disposed.push({
        backupId: entry.manifest.backupId,
        backupPath: entry.backupPath,
        reason: exceedsCount ? "max_count_exceeded" : "max_age_exceeded"
      });
    } else {
      retainedVerified.add(entry.manifest.backupId);
      retained.push({
        backupId: entry.manifest.backupId,
        backupPath: entry.backupPath,
        createdAt: entry.manifest.createdAt
      });
    }
  }

  if (verifiedEntries.length > 0 && retainedVerified.size === 0) {
    throw new Error("Retention invariant violation: zero verified backups retained");
  }

  return deepFreeze({ retained, disposed });
}
