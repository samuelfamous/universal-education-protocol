import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";

export function applyEventLedgerMigrations(databasePath) {
  if (typeof databasePath !== "string" || databasePath.length === 0) {
    throw new TypeError("databasePath must be a non-empty string.");
  }

  const database = new DatabaseSync(databasePath);

  try {
    return runSqliteMigrations(database, SQLITE_MIGRATIONS);
  } finally {
    database.close();
  }
}
