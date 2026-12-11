#!/usr/bin/env node
import { parseArgs } from "node:util";
import { openSqliteDatabase } from "../src/persistence/sqlite-connection.mjs";
import {
  createAssuredSqliteBackup,
  verifyAssuredSqliteBackup
} from "../src/persistence/database-backup-assurance.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    db: { type: "string" },
    out: { type: "string" },
    backup: { type: "string" },
    manifest: { type: "string" }
  }
});

const command = positionals[0] ?? "backup";

try {
  if (command === "verify") {
    if (!values.backup) {
      throw new TypeError("--backup <path> is required for verify");
    }
    const result = verifyAssuredSqliteBackup(values.backup, {
      manifestPath: values.manifest
    });
    process.stdout.write(`${JSON.stringify(result)}
`);
    process.exit(0);
  }

  if (command === "backup") {
    if (!values.db || !values.out) {
      throw new TypeError("--db <liveDbPath> and --out <backupPath> are required for backup");
    }
    const db = openSqliteDatabase({ driver: "sqlite", databasePath: values.db, busyTimeoutMs: 5000 });
    try {
      const result = createAssuredSqliteBackup(db, values.out, {
        liveDatabasePath: values.db
      });
      process.stdout.write(`${JSON.stringify(result)}
`);
      process.exit(0);
    } finally {
      db.close();
    }
  }

  throw new TypeError(`Unsupported command: ${command}. Expected "backup" or "verify".`);
} catch (error) {
  process.stderr.write(
    `${JSON.stringify({
      status: "failed",
      recoverable: false,
      error: error instanceof Error ? error.message : String(error)
    })}
`
  );
  process.exit(1);
}
