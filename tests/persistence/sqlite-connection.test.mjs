import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createDatabaseConfig } from "../../src/persistence/database-config.mjs";
import { openSqliteDatabase } from "../../src/persistence/sqlite-connection.mjs";

function withTemporaryDirectory(run) {
  const directory = mkdtempSync(join(tmpdir(), "uep-sqlite-"));

  try {
    return run(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("opens SQLite and applies required safety settings", () => {
  withTemporaryDirectory((directory) => {
    const config = createDatabaseConfig(
      {
        DATABASE_PATH: "test.sqlite",
        DATABASE_BUSY_TIMEOUT_MS: "7000"
      },
      { cwd: directory }
    );

    const database = openSqliteDatabase(config);

    try {
      assert.equal(
        database.prepare("PRAGMA foreign_keys").get().foreign_keys,
        1
      );
      assert.equal(
        database.prepare("PRAGMA busy_timeout").get().timeout,
        7000
      );
    } finally {
      database.close();
    }
  });
});

test("foreign-key enforcement rejects references to missing rows", () => {
  withTemporaryDirectory((directory) => {
    const config = createDatabaseConfig(
      { DATABASE_PATH: "foreign-keys.sqlite" },
      { cwd: directory }
    );

    const database = openSqliteDatabase(config);

    try {
      database.exec(`
        CREATE TABLE parent (
          id INTEGER PRIMARY KEY
        );

        CREATE TABLE child (
          id INTEGER PRIMARY KEY,
          parent_id INTEGER NOT NULL REFERENCES parent(id)
        );
      `);

      assert.throws(
        () => database.prepare(
          "INSERT INTO child (id, parent_id) VALUES (?, ?)"
        ).run(1, 999),
        /FOREIGN KEY constraint failed/
      );
    } finally {
      database.close();
    }
  });
});

test("supports an in-memory database", () => {
  const config = createDatabaseConfig({ DATABASE_PATH: ":memory:" });
  const database = openSqliteDatabase(config);

  try {
    database.exec("CREATE TABLE connection_check (id INTEGER PRIMARY KEY)");

    const result = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?"
    ).get("connection_check");

    assert.equal(result.name, "connection_check");
  } finally {
    database.close();
  }
});

test("rejects invalid configuration before opening a connection", () => {
  let constructorCalled = false;

  class UnexpectedDatabase {
    constructor() {
      constructorCalled = true;
    }
  }

  assert.throws(
    () => openSqliteDatabase(
      {
        driver: "postgres",
        databasePath: ":memory:",
        busyTimeoutMs: 5000
      },
      { DatabaseSyncClass: UnexpectedDatabase }
    ),
    /driver must be sqlite/
  );

  assert.equal(constructorCalled, false);
});

test("closes the connection when initialization verification fails", () => {
  let closed = false;

  class FailingDatabase {
    exec() {}

    prepare() {
      return {
        get() {
          return { foreign_keys: 1, timeout: 1 };
        }
      };
    }

    close() {
      closed = true;
    }
  }

  assert.throws(
    () => openSqliteDatabase(
      {
        driver: "sqlite",
        databasePath: ":memory:",
        busyTimeoutMs: 5000
      },
      { DatabaseSyncClass: FailingDatabase }
    ),
    /busy timeout could not be configured/
  );

  assert.equal(closed, true);
});

test("rejects an invalid database connection constructor", () => {
  assert.throws(
    () => openSqliteDatabase(
      {
        driver: "sqlite",
        databasePath: ":memory:",
        busyTimeoutMs: 5000
      },
      { DatabaseSyncClass: {} }
    ),
    /must be a constructor/
  );
});
