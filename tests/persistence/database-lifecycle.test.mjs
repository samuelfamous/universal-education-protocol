import test from "node:test";
import assert from "node:assert/strict";
import {
  createDatabaseLifecycle,
  DATABASE_LIFECYCLE_STATE
} from "../../src/persistence/database-lifecycle.mjs";

function createHarness(overrides = {}) {
  const calls = {
    config: 0,
    connect: 0,
    migrate: 0,
    close: 0
  };

  const database = {
    close() {
      calls.close += 1;
    }
  };

  const lifecycle = createDatabaseLifecycle({
    env: {},
    cwd: "/tmp/uep-test",
    migrations: [],
    configFactory() {
      calls.config += 1;
      return { driver: "sqlite", databasePath: ":memory:", busyTimeoutMs: 1000 };
    },
    connectionFactory() {
      calls.connect += 1;
      return database;
    },
    migrationRunner() {
      calls.migrate += 1;
      return { status: "ready", currentVersion: 0, appliedCount: 0, migrations: [] };
    },
    ...overrides
  });

  return { lifecycle, calls, database };
}

test("starts database and migrations before reporting ready", async () => {
  const { lifecycle, calls, database } = createHarness();
  const result = await lifecycle.start();

  assert.equal(result.state, DATABASE_LIFECYCLE_STATE.READY);
  assert.equal(result.ready, true);
  assert.equal(lifecycle.getDatabase(), database);
  assert.deepEqual(calls, { config: 1, connect: 1, migrate: 1, close: 0 });
});

test("concurrent startup calls share one initialization", async () => {
  const { lifecycle, calls } = createHarness();
  const [first, second] = await Promise.all([
    lifecycle.start(),
    lifecycle.start()
  ]);

  assert.equal(first.state, DATABASE_LIFECYCLE_STATE.READY);
  assert.equal(second.state, DATABASE_LIFECYCLE_STATE.READY);
  assert.deepEqual(calls, { config: 1, connect: 1, migrate: 1, close: 0 });
});

test("repeated startup after readiness is idempotent", async () => {
  const { lifecycle, calls } = createHarness();
  await lifecycle.start();
  await lifecycle.start();

  assert.deepEqual(calls, { config: 1, connect: 1, migrate: 1, close: 0 });
});

test("rejects database access before readiness", () => {
  const { lifecycle } = createHarness();
  assert.throws(() => lifecycle.getDatabase(), /not ready/i);
});

test("fails closed when migration runner does not report ready", async () => {
  const { lifecycle, calls } = createHarness({
    migrationRunner() {
      return { status: "failed" };
    }
  });

  await assert.rejects(lifecycle.start(), /did not establish readiness/i);
  assert.equal(lifecycle.getState().state, DATABASE_LIFECYCLE_STATE.FAILED);
  assert.equal(lifecycle.getState().ready, false);
  assert.equal(calls.close, 1);
  assert.throws(() => lifecycle.getDatabase(), /not ready/i);
});

test("closes connection when migration throws", async () => {
  const { lifecycle, calls } = createHarness({
    migrationRunner() {
      throw new Error("migration failure");
    }
  });

  await assert.rejects(lifecycle.start(), /migration failure/);
  assert.equal(lifecycle.getState().state, DATABASE_LIFECYCLE_STATE.FAILED);
  assert.equal(calls.close, 1);
});

test("closes connection when connection factory returns invalid value", async () => {
  const { lifecycle } = createHarness({
    connectionFactory() {
      return {};
    }
  });

  await assert.rejects(lifecycle.start(), /invalid connection/i);
  assert.equal(lifecycle.getState().state, DATABASE_LIFECYCLE_STATE.FAILED);
});

test("shutdown is idempotent", async () => {
  const { lifecycle, calls } = createHarness();
  await lifecycle.start();

  const [first, second] = await Promise.all([
    lifecycle.close(),
    lifecycle.close()
  ]);

  assert.equal(first.state, DATABASE_LIFECYCLE_STATE.CLOSED);
  assert.equal(second.state, DATABASE_LIFECYCLE_STATE.CLOSED);
  assert.equal(calls.close, 1);
});

test("closing before startup prevents later startup", async () => {
  const { lifecycle, calls } = createHarness();
  const result = await lifecycle.close();

  assert.equal(result.state, DATABASE_LIFECYCLE_STATE.CLOSED);
  await assert.rejects(lifecycle.start(), /cannot start/i);
  assert.deepEqual(calls, { config: 0, connect: 0, migrate: 0, close: 0 });
});

test("close during startup waits for initialization then closes", async () => {
  let releaseConnection;
  const connectionGate = new Promise((resolve) => {
    releaseConnection = resolve;
  });

  const { lifecycle, calls } = createHarness({
    async connectionFactory() {
      calls.connect += 1;
      await connectionGate;
      return { close() { calls.close += 1; } };
    }
  });

  const starting = lifecycle.start();
  const closing = lifecycle.close();

  releaseConnection();

  await starting;
  const result = await closing;

  assert.equal(result.state, DATABASE_LIFECYCLE_STATE.CLOSED);
  assert.equal(calls.connect, 1);
  assert.equal(calls.migrate, 1);
  assert.equal(calls.close, 1);
});
