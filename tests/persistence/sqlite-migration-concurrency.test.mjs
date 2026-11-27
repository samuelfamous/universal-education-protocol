import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("concurrent processes apply each SQLite migration exactly once", async () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-migration-race-"));
  const databasePath = join(directory, "concurrent.sqlite");
  const runnerUrl = pathToFileURL(
    join(process.cwd(), "src/persistence/sqlite-migration-runner.mjs")
  ).href;

  const childSource = `
    import { DatabaseSync } from "node:sqlite";
    import { runSqliteMigrations } from ${JSON.stringify(runnerUrl)};

    const database = new DatabaseSync(process.argv[1]);

    try {
      const result = runSqliteMigrations(database, [
        {
          version: 1,
          name: "create_concurrency_probe",
          sql: "CREATE TABLE concurrency_probe (id INTEGER PRIMARY KEY);"
        }
      ]);
      process.stdout.write(JSON.stringify(result));
    } finally {
      database.close();
    }
  `;

  function runChild() {
    return new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["--input-type=module", "-e", childSource, databasePath],
        { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"] }
      );

      let stdout = "";
      let stderr = "";

      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => { stdout += chunk; });
      child.stderr.on("data", (chunk) => { stderr += chunk; });

      child.once("error", reject);
      child.once("close", (code) => {
        if (code !== 0) {
          reject(new Error("Migration child failed: " + stderr));
          return;
        }

        try {
          resolve(JSON.parse(stdout));
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  try {
    const results = await Promise.all([runChild(), runChild()]);

    assert.deepEqual(
      results.map((result) => result.appliedCount).sort(),
      [0, 1]
    );
    assert.equal(results[0].currentVersion, 1);
    assert.equal(results[1].currentVersion, 1);

    const { DatabaseSync } = await import("node:sqlite");
    const database = new DatabaseSync(databasePath);

    try {
      const migrationRows = database.prepare(
        "SELECT version, name FROM uep_schema_migrations ORDER BY version"
      ).all();
      const probeTable = database.prepare(
        "SELECT name FROM sqlite_master WHERE type = ? AND name = ?"
      ).get("table", "concurrency_probe");

      assert.deepEqual(
        migrationRows.map((row) => ({
          version: row.version,
          name: row.name
        })),
        [{
          version: 1,
          name: "create_concurrency_probe"
        }]
      );
      assert.ok(probeTable);
    } finally {
      database.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
