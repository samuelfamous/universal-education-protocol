#!/usr/bin/env node
import { parseArgs } from "node:util";
import {
  preserveIncidentDatabase,
  restoreAssuredSqliteBackup
} from "../src/persistence/database-restore-assurance.mjs";

const { values } = parseArgs({
  options: {
    backup: { type: "string" },
    manifest: { type: "string" },
    target: { type: "string" },
    "live-db": { type: "string" },
    "quarantine-dir": { type: "string" },
    "require-active-keys": { type: "boolean", default: false }
  }
});

try {
  if (!values.backup || !values.target) {
    throw new TypeError("--backup <backupPath> and --target <isolatedTargetPath> are required");
  }

  let preservation = null;
  if (values["quarantine-dir"]) {
    if (!values["live-db"]) {
      throw new TypeError("--live-db <liveDbPath> is required when --quarantine-dir is specified");
    }
    preservation = preserveIncidentDatabase(values["live-db"], values["quarantine-dir"]);
  }

  const restoration = restoreAssuredSqliteBackup(values.backup, values.target, {
    manifestPath: values.manifest,
    liveDatabasePath: values["live-db"],
    requireActiveSigningKeys: Boolean(values["require-active-keys"])
  });

  process.stdout.write(`${JSON.stringify({ preservation, restoration })}
`);
  process.exit(0);
} catch (error) {
  process.stderr.write(
    `${JSON.stringify({
      status: "failed",
      readyForControlledStartup: false,
      error: error instanceof Error ? error.message : String(error)
    })}
`
  );
  process.exit(1);
}
