import { existsSync, readdirSync, readFileSync, statfsSync } from "node:fs";
import { dirname, resolve } from "node:path";
function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return Object.freeze(value);
}
import { sanitizeDiagnosticMessage } from "../security/diagnostic-sanitizer.mjs";
import { verifyAssuredSqliteBackup } from "../persistence/database-backup-assurance.mjs";
import { SQLITE_MIGRATIONS } from "../persistence/migrations.mjs";

const DEFAULT_MAX_BACKUP_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_DISK_WARN_FREE_RATIO = 0.15;
const DEFAULT_DISK_CRITICAL_FREE_RATIO = 0.05;
const MAX_STARTUP_FAILURE_HISTORY = 25;

function parseIsoMs(iso, label) {
  if (typeof iso !== "string" || iso.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty ISO-8601 timestamp string`);
  }
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    throw new TypeError(`${label} is not a valid timestamp: ${iso}`);
  }
  return ms;
}

export function probeBackupHealth({
  backupDirectory,
  maxBackupAgeMs = DEFAULT_MAX_BACKUP_AGE_MS,
  now = () => new Date().toISOString()
} = {}) {
  const currentIso = now();
  const currentMs = parseIsoMs(currentIso, "now()");

  if (!backupDirectory || typeof backupDirectory !== "string") {
    return deepFreeze({
      status: "unconfigured",
      healthy: false,
      checkedAt: currentIso,
      reason: "Backup directory is not configured"
    });
  }

  const resolvedDir = resolve(backupDirectory);
  if (!existsSync(resolvedDir)) {
    return deepFreeze({
      status: "critical",
      healthy: false,
      checkedAt: currentIso,
      reason: "Backup directory does not exist"
    });
  }

  const entries = readdirSync(resolvedDir).filter((name) => name.endsWith(".manifest.json"));
  if (entries.length === 0) {
    return deepFreeze({
      status: "critical",
      healthy: false,
      checkedAt: currentIso,
      verifiedBackupCount: 0,
      failedBackupCount: 0,
      reason: "No backup manifests found"
    });
  }

  const manifests = [];
  let unreadableCount = 0;

  for (const fileName of entries) {
    try {
      const parsed = JSON.parse(readFileSync(resolve(resolvedDir, fileName), "utf8"));
      manifests.push({ fileName, manifest: parsed });
    } catch {
      unreadableCount += 1;
    }
  }

  manifests.sort((a, b) => {
    const tA = Date.parse(a.manifest?.createdAt ?? "") || 0;
    const tB = Date.parse(b.manifest?.createdAt ?? "") || 0;
    return tB - tA;
  });

  const failedBackups = manifests.filter((item) => item.manifest?.recoverable !== true);
  const recoverableBackups = manifests.filter((item) => item.manifest?.recoverable === true);

  if (recoverableBackups.length === 0) {
    return deepFreeze({
      status: "critical",
      healthy: false,
      checkedAt: currentIso,
      verifiedBackupCount: 0,
      failedBackupCount: failedBackups.length + unreadableCount,
      reason: "No recoverable verified backups available"
    });
  }

  const latest = recoverableBackups[0];
  let latestVerification;
  try {
    latestVerification = verifyAssuredSqliteBackup(latest.manifest.backupPath);
  } catch (error) {
    return deepFreeze({
      status: "critical",
      healthy: false,
      checkedAt: currentIso,
      verifiedBackupCount: recoverableBackups.length,
      failedBackupCount: failedBackups.length + unreadableCount,
      latestBackupId: latest.manifest?.backupId ?? null,
      reason: sanitizeDiagnosticMessage(error?.message || "Latest backup verification failed")
    });
  }

  const createdMs = parseIsoMs(latest.manifest.createdAt, "latest.manifest.createdAt");
  const ageMs = Math.max(0, currentMs - createdMs);
  const stale = ageMs > maxBackupAgeMs;

  let status = "healthy";
  if (stale) {
    status = "critical";
  } else if (failedBackups.length > 0 || unreadableCount > 0) {
    status = "degraded";
  }

  return deepFreeze({
    status,
    healthy: !stale,
    checkedAt: currentIso,
    latestBackupId: latestVerification.backupId,
    latestBackupCreatedAt: latest.manifest.createdAt,
    latestBackupAgeMs: ageMs,
    maxBackupAgeMs,
    stale,
    verifiedBackupCount: recoverableBackups.length,
    failedBackupCount: failedBackups.length + unreadableCount
  });
}

export function probeDiskCapacity({
  paths = [],
  warnFreeRatio = DEFAULT_DISK_WARN_FREE_RATIO,
  criticalFreeRatio = DEFAULT_DISK_CRITICAL_FREE_RATIO,
  now = () => new Date().toISOString()
} = {}) {
  const checkedAt = now();
  if (!Array.isArray(paths) || paths.length === 0) {
    return deepFreeze({
      status: "unconfigured",
      healthy: true,
      checkedAt,
      volumes: []
    });
  }

  let worstStatus = "healthy";
  const volumes = [];

  for (const rawPath of paths) {
    if (typeof rawPath !== "string" || rawPath.trim().length === 0) continue;
    let probePath = resolve(rawPath);
    while (!existsSync(probePath) && dirname(probePath) !== probePath) {
      probePath = dirname(probePath);
    }

    try {
      const stats = statfsSync(probePath);
      const totalBlocks = Number(stats.blocks || 0);
      const availBlocks = Number(stats.bavail || 0);
      const blockSize = Number(stats.bsize || 4096);
      const totalBytes = totalBlocks * blockSize;
      const availableBytes = availBlocks * blockSize;
      const freeRatio = totalBytes > 0 ? availableBytes / totalBytes : 0;

      let volumeStatus = "healthy";
      if (freeRatio <= criticalFreeRatio) {
        volumeStatus = "critical";
        worstStatus = "critical";
      } else if (freeRatio <= warnFreeRatio) {
        volumeStatus = "warning";
        if (worstStatus === "healthy") worstStatus = "warning";
      }

      volumes.push({
        label: rawPath,
        status: volumeStatus,
        totalBytes,
        availableBytes,
        freeRatio: Number(freeRatio.toFixed(4))
      });
    } catch (error) {
      worstStatus = "critical";
      volumes.push({
        label: rawPath,
        status: "critical",
        error: sanitizeDiagnosticMessage(error?.message || "statfs failed")
      });
    }
  }

  return deepFreeze({
    status: worstStatus,
    healthy: worstStatus !== "critical",
    checkedAt,
    warnFreeRatio,
    criticalFreeRatio,
    volumes
  });
}

export function probeSqliteHealth(database, {
  expectedSchemaVersion = SQLITE_MIGRATIONS[SQLITE_MIGRATIONS.length - 1]?.version ?? 17,
  now = () => new Date().toISOString()
} = {}) {
  const checkedAt = now();
  if (!database || typeof database !== "object" || typeof database.prepare !== "function") {
    return deepFreeze({
      status: "critical",
      healthy: false,
      checkedAt,
      reason: "SQLite database handle unavailable"
    });
  }

  try {
    const qcRow = database.prepare("PRAGMA quick_check;").get();
    const qcResult = qcRow ? Object.values(qcRow)[0] : null;
    if (qcResult !== "ok") {
      return deepFreeze({
        status: "critical",
        healthy: false,
        checkedAt,
        reason: `PRAGMA quick_check failed: ${sanitizeDiagnosticMessage(String(qcResult))}`
      });
    }

    const fkRow = database.prepare("PRAGMA foreign_keys;").get();
    const fkEnabled = Number(fkRow ? Object.values(fkRow)[0] : 0) === 1;
    if (!fkEnabled) {
      return deepFreeze({
        status: "critical",
        healthy: false,
        checkedAt,
        reason: "SQLite foreign_keys enforcement is disabled"
      });
    }

    const versionRow = database.prepare("SELECT MAX(version) AS v FROM uep_schema_migrations;").get();
    const schemaVersion = Number(versionRow?.v ?? 0);
    if (schemaVersion < expectedSchemaVersion) {
      return deepFreeze({
        status: "critical",
        healthy: false,
        checkedAt,
        schemaVersion,
        expectedSchemaVersion,
        reason: `Schema version ${schemaVersion} is behind expected ${expectedSchemaVersion}`
      });
    }

    return deepFreeze({
      status: "healthy",
      healthy: true,
      checkedAt,
      schemaVersion,
      foreignKeysEnabled: true,
      integrity: "ok"
    });
  } catch (error) {
    return deepFreeze({
      status: "critical",
      healthy: false,
      checkedAt,
      reason: sanitizeDiagnosticMessage(error?.message || "Database probe failed")
    });
  }
}

export function createOperationalMonitor({
  database = null,
  backupDirectory = null,
  storagePaths = [],
  maxBackupAgeMs = DEFAULT_MAX_BACKUP_AGE_MS,
  warnFreeRatio = DEFAULT_DISK_WARN_FREE_RATIO,
  criticalFreeRatio = DEFAULT_DISK_CRITICAL_FREE_RATIO,
  readinessProvider = null,
  now = () => new Date().toISOString()
} = {}) {
  const startupFailures = [];

  function recordStartupFailure(stage, error) {
    const entry = deepFreeze({
      stage: typeof stage === "string" && stage.trim().length > 0 ? stage.trim() : "unknown",
      occurredAt: now(),
      message: sanitizeDiagnosticMessage(
        error instanceof Error ? error.message : String(error ?? "Unknown startup failure")
      )
    });
    startupFailures.push(entry);
    if (startupFailures.length > MAX_STARTUP_FAILURE_HISTORY) {
      startupFailures.shift();
    }
    return entry;
  }

  function getStartupFailures() {
    return deepFreeze([...startupFailures]);
  }

  function collectDiagnostics() {
    const checkedAt = now();
    const dbHealth = probeSqliteHealth(database, { now: () => checkedAt });
    const backupHealth = probeBackupHealth({
      backupDirectory,
      maxBackupAgeMs,
      now: () => checkedAt
    });
    const diskHealth = probeDiskCapacity({
      paths: storagePaths,
      warnFreeRatio,
      criticalFreeRatio,
      now: () => checkedAt
    });

    let readiness = null;
    if (typeof readinessProvider === "function") {
      try {
        readiness = readinessProvider();
      } catch (error) {
        readiness = {
          ready: false,
          error: sanitizeDiagnosticMessage(error?.message || "Readiness probe threw")
        };
      }
    }

    const readinessHealthy = readiness === null ? true : readiness?.ready === true;
    const backupHealthy = backupHealth.status === "unconfigured" ? true : backupHealth.healthy === true;
    const overallHealthy =
      dbHealth.healthy === true &&
      backupHealthy &&
      diskHealth.healthy === true &&
      readinessHealthy;

    let overallStatus = "healthy";
    if (!overallHealthy) {
      overallStatus = "critical";
    } else if (
      backupHealth.status === "degraded" ||
      diskHealth.status === "warning" ||
      startupFailures.length > 0
    ) {
      overallStatus = "degraded";
    }

    return deepFreeze({
      status: overallStatus,
      healthy: overallHealthy,
      checkedAt,
      components: {
        database: dbHealth,
        backups: backupHealth,
        disk: diskHealth,
        readiness,
        startupFailures: {
          count: startupFailures.length,
          recent: [...startupFailures]
        }
      }
    });
  }

  return Object.freeze({
    recordStartupFailure,
    getStartupFailures,
    collectDiagnostics
  });
}
