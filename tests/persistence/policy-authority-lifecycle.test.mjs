import test from "node:test";
import assert from "node:assert/strict";

import {
  createPolicyAuthorityLifecycle
} from "../../src/persistence/policy-authority-lifecycle.mjs";

const METHODS = [
  "resolvePolicySet",
  "resolvePolicySetByRef",
  "resolvePolicyVersion",
  "listPolicyVersions",
  "listPolicyApprovals",
  "listPolicyReferences",
  "listPublicationEvents"
];

function repository() {
  return Object.freeze(
    Object.fromEntries(METHODS.map((method) => [method, () => null]))
  );
}

function databaseLifecycle(database = { prepare() {} }, ready = true) {
  return {
    getState: () => ({ ready, state: ready ? "ready" : "created" }),
    getDatabase: () => {
      if (!ready) throw new Error("Database is not ready");
      return database;
    }
  };
}

test("creates the repository using the shared database connection", async () => {
  const database = { prepare() {} };
  let received;

  const lifecycle = createPolicyAuthorityLifecycle({
    databaseLifecycle: databaseLifecycle(database),
    repositoryFactory(connection) {
      received = connection;
      return repository();
    }
  });

  assert.equal((await lifecycle.start()).ready, true);
  assert.equal(received, database);
  assert.ok(lifecycle.getRepository());
});

test("refuses startup before database readiness", async () => {
  const lifecycle = createPolicyAuthorityLifecycle({
    databaseLifecycle: databaseLifecycle({}, false)
  });

  await assert.rejects(lifecycle.start(), /must be ready/);
  assert.equal(lifecycle.getState().state, "failed");
  assert.throws(() => lifecycle.getRepository(), /not ready/);
});

test("rejects an incomplete repository", async () => {
  const lifecycle = createPolicyAuthorityLifecycle({
    databaseLifecycle: databaseLifecycle(),
    repositoryFactory: () => ({ resolvePolicySet() {} })
  });

  await assert.rejects(
    lifecycle.start(),
    /missing resolvePolicySetByRef/
  );

  assert.equal(lifecycle.getState().ready, false);
});

test("releases its repository without closing the shared database", async () => {
  let closeCount = 0;
  const database = {
    prepare() {},
    close() {
      closeCount += 1;
    }
  };

  const lifecycle = createPolicyAuthorityLifecycle({
    databaseLifecycle: databaseLifecycle(database),
    repositoryFactory: repository
  });

  await lifecycle.start();
  assert.equal((await lifecycle.close()).state, "closed");
  assert.equal(closeCount, 0);
  assert.throws(() => lifecycle.getRepository(), /not ready/);
});

test("shares concurrent startup and rejects restart after closure", async () => {
  let factoryCalls = 0;

  const lifecycle = createPolicyAuthorityLifecycle({
    databaseLifecycle: databaseLifecycle(),
    async repositoryFactory() {
      factoryCalls += 1;
      await Promise.resolve();
      return repository();
    }
  });

  const [first, second] = await Promise.all([
    lifecycle.start(),
    lifecycle.start()
  ]);

  assert.equal(first.ready, true);
  assert.equal(second.ready, true);
  assert.equal(factoryCalls, 1);

  await lifecycle.close();

  await assert.rejects(
    lifecycle.start(),
    /cannot start from state: closed/
  );
});
