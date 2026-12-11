import { chmodSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";
import { createDatabaseConfig } from "./database-config.mjs";
import { openSqliteDatabase } from "./sqlite-connection.mjs";
import { runSqliteMigrations } from "./sqlite-migration-runner.mjs";

export const DATABASE_LIFECYCLE_STATE = Object.freeze({
  CREATED: "created",
  STARTING: "starting",
  READY: "ready",
  CLOSING: "closing",
  CLOSED: "closed",
  FAILED: "failed"
});

export function createDatabaseLifecycle({
  env = process.env,
  cwd = process.cwd(),
  migrations = [],
  configFactory = createDatabaseConfig,
  connectionFactory = openSqliteDatabase,
  migrationRunner = runSqliteMigrations
} = {}) {
  if (!Array.isArray(migrations)) {
    throw new TypeError("Database migrations must be an array");
  }

  if (typeof configFactory !== "function") {
    throw new TypeError("Database config factory must be a function");
  }

  if (typeof connectionFactory !== "function") {
    throw new TypeError("Database connection factory must be a function");
  }

  if (typeof migrationRunner !== "function") {
    throw new TypeError("Database migration runner must be a function");
  }

  let state = DATABASE_LIFECYCLE_STATE.CREATED;
  let database = null;
  let config = null;
  let migrationResult = null;
  let startPromise = null;
  let closePromise = null;
  let failure = null;

  function snapshot() {
    return Object.freeze({
      state,
      ready: state === DATABASE_LIFECYCLE_STATE.READY,
      config,
      migrationResult,
      failure
    });
  }

  function requireReady() {
    if (state !== DATABASE_LIFECYCLE_STATE.READY || database === null) {
      throw new Error("Database lifecycle is not ready");
    }

    return database;
  }

  async function start() {
    if (state === DATABASE_LIFECYCLE_STATE.READY) {
      return snapshot();
    }

    if (state === DATABASE_LIFECYCLE_STATE.STARTING) {
      return startPromise;
    }

    if (state !== DATABASE_LIFECYCLE_STATE.CREATED) {
      throw new Error(`Database cannot start from state: ${state}`);
    }

    state = DATABASE_LIFECYCLE_STATE.STARTING;

    startPromise = Promise.resolve().then(async () => {
      try {
        config = await configFactory(env, { cwd });
        const isProduction = env?.NODE_ENV === "production";
        if (config && typeof config.databasePath === "string" && config.databasePath !== ":memory:") {
          const parentDir = dirname(config.databasePath);
          if (!existsSync(parentDir)) {
            mkdirSync(parentDir, { recursive: true, mode: 0o700 });
          }
          if (isProduction) {
            const dirMode = statSync(parentDir).mode & 0o777;
            if ((dirMode & 0o077) !== 0) {
              throw new Error(`Production database directory permissions are too permissive (${dirMode.toString(8)}); require 0700`);
            }
          }
        }
        database = await connectionFactory(config);
        if (config && typeof config.databasePath === "string" && config.databasePath !== ":memory:" && existsSync(config.databasePath)) {
          try {
            chmodSync(config.databasePath, 0o600);
          } catch {
            // Best-effort permission tightening on platforms that support POSIX chmod.
          }
          if (isProduction) {
            const fileMode = statSync(config.databasePath).mode & 0o777;
            if ((fileMode & 0o077) !== 0) {
              throw new Error(`Production SQLite file permissions are too permissive (${fileMode.toString(8)}); require 0600`);
            }
          }
        }

        if (
          database === null ||
          typeof database !== "object" ||
          typeof database.close !== "function"
        ) {
          throw new TypeError("Database connection factory returned an invalid connection");
        }

        migrationResult = await migrationRunner(database, migrations);

        if (
          migrationResult === null ||
          typeof migrationResult !== "object" ||
          migrationResult.status !== "ready"
        ) {
          throw new Error("Database migrations did not establish readiness");
        }

        state = DATABASE_LIFECYCLE_STATE.READY;
        return snapshot();
      } catch (error) {
        failure = Object.freeze({
          name: error?.name ?? "Error",
          message: error?.message ?? "Database initialization failed"
        });

        if (database !== null) {
          try {
            database.close();
          } catch {
            // Preserve the initialization failure.
          }
          database = null;
        }

        state = DATABASE_LIFECYCLE_STATE.FAILED;
        throw error;
      }
    });

    return startPromise;
  }

  async function close() {
    if (state === DATABASE_LIFECYCLE_STATE.CLOSED) {
      return snapshot();
    }

    if (state === DATABASE_LIFECYCLE_STATE.CLOSING) {
      return closePromise;
    }

    if (state === DATABASE_LIFECYCLE_STATE.STARTING) {
      try {
        await startPromise;
      } catch {
        return snapshot();
      }
    }

    if (
      state === DATABASE_LIFECYCLE_STATE.CREATED ||
      state === DATABASE_LIFECYCLE_STATE.FAILED
    ) {
      state = DATABASE_LIFECYCLE_STATE.CLOSED;
      return snapshot();
    }

    if (state !== DATABASE_LIFECYCLE_STATE.READY) {
      throw new Error(`Database cannot close from state: ${state}`);
    }

    state = DATABASE_LIFECYCLE_STATE.CLOSING;

    closePromise = Promise.resolve().then(() => {
      try {
        database.close();
        database = null;
        state = DATABASE_LIFECYCLE_STATE.CLOSED;
        return snapshot();
      } catch (error) {
        failure = Object.freeze({
          name: error?.name ?? "Error",
          message: error?.message ?? "Database shutdown failed"
        });
        state = DATABASE_LIFECYCLE_STATE.FAILED;
        throw error;
      }
    });

    return closePromise;
  }

  const lifecycle = Object.freeze({
    start,
    close,
    getDatabase: requireReady,
    getState: snapshot
  });

  return registerProductionProvenance(lifecycle, {
    kind: PROVENANCE_KIND.DATABASE_LIFECYCLE,
    sourceModule: "src/persistence/database-lifecycle.mjs",
    ownerToken: lifecycle
  });
}
