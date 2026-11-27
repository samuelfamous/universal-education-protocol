
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

function validateDatabaseConfig(config) {
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    throw new TypeError("Database configuration must be an object");
  }

  if (config.driver !== "sqlite") {
    throw new TypeError("Database driver must be sqlite");
  }

  if (
    typeof config.databasePath !== "string" ||
    config.databasePath.length === 0
  ) {
    throw new TypeError("Database path must be a non-empty string");
  }

  if (
    !Number.isSafeInteger(config.busyTimeoutMs) ||
    config.busyTimeoutMs < 1 ||
    config.busyTimeoutMs > 120000
  ) {
    throw new RangeError("Database busy timeout must be between 1 and 120000");
  }
}

export function openSqliteDatabase(
  config,
  { DatabaseSyncClass = DatabaseSync } = {}
) {
  validateDatabaseConfig(config);

  if (typeof DatabaseSyncClass !== "function") {
    throw new TypeError("DatabaseSyncClass must be a constructor");
  }

  if (config.databasePath !== ":memory:") {
    mkdirSync(dirname(config.databasePath), { recursive: true });
  }

  const database = new DatabaseSyncClass(config.databasePath);

  try {
    database.exec("PRAGMA foreign_keys = ON");
    database.exec(`PRAGMA busy_timeout = ${config.busyTimeoutMs}`);

    const foreignKeys = database.prepare("PRAGMA foreign_keys").get();
    const busyTimeout = database.prepare("PRAGMA busy_timeout").get();

    if (foreignKeys?.foreign_keys !== 1) {
      throw new Error("SQLite foreign-key enforcement could not be enabled");
    }

    if (busyTimeout?.timeout !== config.busyTimeoutMs) {
      throw new Error("SQLite busy timeout could not be configured");
    }

    return database;
  } catch (error) {
    try {
      database.close();
    } catch {
      // Preserve the initialization error if cleanup also fails.
    }

    throw error;
  }
}
