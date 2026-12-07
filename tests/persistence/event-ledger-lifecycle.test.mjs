import test from "node:test";
import assert from "node:assert/strict";

import {
  createEventLedgerLifecycle
} from "../../src/persistence/event-ledger-lifecycle.mjs";

const REPOSITORY_METHODS = [
  "appendSubmission",
  "getEventIdentity",
  "getSubmissionsByEventId",
  "getEligibleAcceptedSubmissionsByEventId",
  "appendDispositionTransition",
  "getDispositionHistory"
];

function createRepository(events = []) {
  const repository = Object.fromEntries(
    REPOSITORY_METHODS.map((method) => [method, () => {}])
  );

  repository.close = () => {
    events.push("repository.close");
  };

  return repository;
}

function createDatabaseLifecycle({
  databasePath = "/tmp/uep-event-ledger-test.sqlite",
  startError = null,
  events = []
} = {}) {
  let ready = false;
  let state = "CREATED";
  const database = {
    prepare() {},
    exec() {}
  };

  return {
    getDatabase() {
      if (!ready) throw new Error("Database is not ready");
      return database;
    },

    async start() {
      events.push("database.start");

      if (startError !== null) {
        state = "FAILED";
        throw startError;
      }

      ready = true;
      state = "READY";
      events.push("database.ready");

      return this.getState();
    },

    async close() {
      events.push("database.close");
      ready = false;
      state = "CLOSED";
      return this.getState();
    },

    getState() {
      return {
        state,
        ready,
        config: { databasePath }
      };
    }
  };
}

test("creates the repository only after database migrations are ready", async () => {
  const events = [];
  const databaseLifecycle = createDatabaseLifecycle({ events });

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle,
    repositoryFactory(database) {
      events.push("repository.create");
      assert.strictEqual(database, databaseLifecycle.getDatabase());
      assert.ok(events.includes("database.ready"));
      return createRepository(events);
    }
  });

  assert.equal(lifecycle.getState().ready, false);

  await lifecycle.start();

  assert.deepEqual(events, [
    "database.start",
    "database.ready",
    "repository.create"
  ]);
  assert.equal(lifecycle.getState().state, "READY");
  assert.equal(lifecycle.getRepository() !== null, true);

  await lifecycle.close();
});

test("closes the repository before closing the database", async () => {
  const events = [];
  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle: createDatabaseLifecycle({ events }),
    repositoryFactory: () => createRepository(events)
  });

  await lifecycle.start();
  await lifecycle.close();

  assert.deepEqual(events, [
    "database.start",
    "database.ready",
    "repository.close",
    "database.close"
  ]);
  assert.equal(lifecycle.getState().state, "CLOSED");
});

test("concurrent startup calls share one initialization", async () => {
  let releaseStart;
  const gate = new Promise((resolve) => {
    releaseStart = resolve;
  });
  let startCount = 0;
  let repositoryCount = 0;

  const databaseLifecycle = createDatabaseLifecycle();
  const originalStart = databaseLifecycle.start.bind(databaseLifecycle);

  databaseLifecycle.start = async () => {
    startCount += 1;
    await gate;
    return originalStart();
  };

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle,
    repositoryFactory: () => {
      repositoryCount += 1;
      return createRepository();
    }
  });

  const first = lifecycle.start();
  const second = lifecycle.start();

  releaseStart();

  await Promise.all([first, second]);

  assert.equal(startCount, 1);
  assert.equal(repositoryCount, 1);

  await lifecycle.close();
});

test("repeated startup after readiness is idempotent", async () => {
  let repositoryCount = 0;

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle: createDatabaseLifecycle(),
    repositoryFactory: () => {
      repositoryCount += 1;
      return createRepository();
    }
  });

  await lifecycle.start();
  await lifecycle.start();

  assert.equal(repositoryCount, 1);
  assert.equal(lifecycle.getState().state, "READY");

  await lifecycle.close();
});

test("database startup failure prevents repository creation", async () => {
  const failure = new Error("database startup failed");
  const events = [];
  let repositoryCreated = false;

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle: createDatabaseLifecycle({
      startError: failure,
      events
    }),
    repositoryFactory: () => {
      repositoryCreated = true;
      return createRepository();
    }
  });

  await assert.rejects(lifecycle.start(), failure);

  assert.equal(repositoryCreated, false);
  assert.equal(lifecycle.getState().state, "FAILED");
  assert.deepEqual(events, ["database.start", "database.close"]);
});

test("repository factory failure closes the database", async () => {
  const failure = new Error("repository creation failed");
  const events = [];

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle: createDatabaseLifecycle({ events }),
    repositoryFactory: () => {
      throw failure;
    }
  });

  await assert.rejects(lifecycle.start(), failure);

  assert.equal(lifecycle.getState().state, "FAILED");
  assert.deepEqual(events, [
    "database.start",
    "database.ready",
    "database.close"
  ]);
});

test("supports an in-memory database through the shared connection", async () => {
  const events = [];
  let receivedDatabase = null;
  const databaseLifecycle = createDatabaseLifecycle({
    databasePath: ":memory:",
    events
  });

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle,
    repositoryFactory: (database) => {
      receivedDatabase = database;
      return createRepository(events);
    }
  });

  await lifecycle.start();

  assert.strictEqual(receivedDatabase, databaseLifecycle.getDatabase());
  assert.equal(lifecycle.getState().state, "READY");

  await lifecycle.close();

  assert.deepEqual(events, [
    "database.start",
    "database.ready",
    "repository.close",
    "database.close"
  ]);
});

test("rejects an incomplete repository and closes the candidate and database", async () => {
  const events = [];
  const candidate = {
    close() {
      events.push("candidate.close");
    }
  };

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle: createDatabaseLifecycle({ events }),
    repositoryFactory: () => candidate
  });

  await assert.rejects(
    lifecycle.start(),
    /Repository is missing required method/
  );

  assert.deepEqual(events, [
    "database.start",
    "database.ready",
    "candidate.close",
    "database.close"
  ]);
  assert.equal(lifecycle.getState().state, "FAILED");
});

test("repeated shutdown after successful close is idempotent", async () => {
  const events = [];
  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle: createDatabaseLifecycle({ events }),
    repositoryFactory: () => createRepository(events)
  });

  await lifecycle.start();

  await lifecycle.close();
  await lifecycle.close();

  assert.deepEqual(events, [
    "database.start",
    "database.ready",
    "repository.close",
    "database.close"
  ]);
  assert.equal(lifecycle.getState().state, "CLOSED");
});

test("closing before startup prevents later startup", async () => {
  const events = [];
  let repositoryCreated = false;

  const lifecycle = createEventLedgerLifecycle({
    databaseLifecycle: createDatabaseLifecycle({ events }),
    repositoryFactory: () => {
      repositoryCreated = true;
      return createRepository();
    }
  });

  await lifecycle.close();

  await assert.rejects(
    lifecycle.start(),
    /Cannot start event ledger lifecycle/
  );

  assert.equal(repositoryCreated, false);
  assert.equal(lifecycle.getState().state, "CLOSED");
  assert.deepEqual(events, ["database.close"]);
});
