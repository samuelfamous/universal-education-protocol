import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";

import { createDatabaseConfig } from "../../src/persistence/database-config.mjs";

test("provides safe SQLite defaults", () => {
  const config = createDatabaseConfig({}, { cwd: "/tmp/uep" });

  assert.deepEqual(config, {
    driver: "sqlite",
    databasePath: resolve("/tmp/uep", "var/uep.sqlite"),
    busyTimeoutMs: 5000
  });
});

test("resolves a configured relative database path against the working directory", () => {
  const config = createDatabaseConfig(
    { DATABASE_PATH: "data/custom.sqlite" },
    { cwd: "/srv/uep" }
  );

  assert.equal(
    config.databasePath,
    resolve("/srv/uep", "data/custom.sqlite")
  );
});

test("preserves an explicitly configured absolute database path", () => {
  const config = createDatabaseConfig(
    { DATABASE_PATH: "/var/lib/uep/database.sqlite" },
    { cwd: "/srv/uep" }
  );

  assert.equal(config.databasePath, "/var/lib/uep/database.sqlite");
});

test("supports an in-memory SQLite database", () => {
  const config = createDatabaseConfig(
    { DATABASE_PATH: ":memory:" },
    { cwd: "/tmp/uep" }
  );

  assert.equal(config.databasePath, ":memory:");
});

test("accepts a valid busy timeout override", () => {
  const config = createDatabaseConfig(
    { DATABASE_BUSY_TIMEOUT_MS: "12000" },
    { cwd: "/tmp/uep" }
  );

  assert.equal(config.busyTimeoutMs, 12000);
});

test("uses defaults for empty environment values", () => {
  const config = createDatabaseConfig(
    {
      DATABASE_PATH: "",
      DATABASE_BUSY_TIMEOUT_MS: ""
    },
    { cwd: "/tmp/uep" }
  );

  assert.equal(config.databasePath, resolve("/tmp/uep", "var/uep.sqlite"));
  assert.equal(config.busyTimeoutMs, 5000);
});

test("rejects a non-object environment", () => {
  assert.throws(
    () => createDatabaseConfig(null),
    /environment must be an object/
  );

  assert.throws(
    () => createDatabaseConfig([]),
    /environment must be an object/
  );
});

test("rejects a non-string database path", () => {
  assert.throws(
    () => createDatabaseConfig(
      { DATABASE_PATH: 123 },
      { cwd: "/tmp/uep" }
    ),
    /DATABASE_PATH must be a string/
  );
});

test("rejects a whitespace-only database path", () => {
  assert.throws(
    () => createDatabaseConfig(
      { DATABASE_PATH: "   " },
      { cwd: "/tmp/uep" }
    ),
    /DATABASE_PATH must not be empty/
  );
});

test("rejects an invalid working directory", () => {
  assert.throws(
    () => createDatabaseConfig({}, { cwd: "" }),
    /working directory must be a non-empty string/
  );
});

test("rejects non-integer busy timeout values", () => {
  for (const value of ["abc", "1.5", "-1", "1e3"]) {
    assert.throws(
      () => createDatabaseConfig(
        { DATABASE_BUSY_TIMEOUT_MS: value },
        { cwd: "/tmp/uep" }
      ),
      /DATABASE_BUSY_TIMEOUT_MS must be a positive integer/
    );
  }
});

test("rejects busy timeout values outside the supported range", () => {
  for (const value of ["0", "120001"]) {
    assert.throws(
      () => createDatabaseConfig(
        { DATABASE_BUSY_TIMEOUT_MS: value },
        { cwd: "/tmp/uep" }
      ),
      /DATABASE_BUSY_TIMEOUT_MS must be between 1 and 120000/
    );
  }
});

test("returns an immutable configuration object", () => {
  const config = createDatabaseConfig({}, { cwd: "/tmp/uep" });

  assert.equal(Object.isFrozen(config), true);
  assert.throws(() => {
    config.busyTimeoutMs = 100;
  }, TypeError);
});
