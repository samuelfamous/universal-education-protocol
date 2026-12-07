import assert from "node:assert/strict";
import test from "node:test";
import { createIdentityAuthorityLifecycle } from "../../src/persistence/identity-authority-lifecycle.mjs";

function makeRepository() {
  return Object.freeze({
    resolveActorByExternalIdentity() {},
    resolveTenantForActor() {},
    resolveTenantAuthorityRevision() {},
    resolveResource() {},
    resolveInstitutionMembership() {},
    resolvePlatformSystemAuthority() {},
    resolveServicePrincipal() {}
  });
}

function makeDatabaseLifecycle(overrides = {}) {
  const database = { prepare() {} };
  return {
    getState: () => ({ state: "ready", ready: true }),
    getDatabase: () => database,
    database,
    ...overrides
  };
}

test("creates the authority repository from the database lifecycle connection", async () => {
  const databaseLifecycle = makeDatabaseLifecycle();
  let receivedDatabase = null;
  const lifecycle = createIdentityAuthorityLifecycle({
    databaseLifecycle,
    repositoryFactory(database) {
      receivedDatabase = database;
      return makeRepository();
    }
  });

  await lifecycle.start();

  assert.equal(receivedDatabase, databaseLifecycle.database);
  assert.equal(lifecycle.getState().ready, true);
  assert.equal(typeof lifecycle.getRepository().resolveResource, "function");
});

test("refuses startup before database migrations are ready", async () => {
  const databaseLifecycle = makeDatabaseLifecycle({
    getState: () => ({ state: "starting", ready: false })
  });
  const lifecycle = createIdentityAuthorityLifecycle({ databaseLifecycle });

  await assert.rejects(lifecycle.start(), /Database lifecycle must be ready/);
  assert.equal(lifecycle.getState().state, "failed");
});

test("rejects an incomplete repository", async () => {
  const lifecycle = createIdentityAuthorityLifecycle({
    databaseLifecycle: makeDatabaseLifecycle(),
    repositoryFactory: () => ({ resolveResource() {} })
  });

  await assert.rejects(lifecycle.start(), /repository is incomplete/);
  assert.equal(lifecycle.getState().state, "failed");
});

test("shutdown releases its repository reference without closing the shared database", async () => {
  let databaseClosed = false;
  const databaseLifecycle = makeDatabaseLifecycle({
    database: {
      prepare() {},
      close() {
        databaseClosed = true;
      }
    }
  });
  const lifecycle = createIdentityAuthorityLifecycle({ databaseLifecycle });

  await lifecycle.start();
  await lifecycle.close();

  assert.equal(lifecycle.getState().state, "closed");
  assert.equal(databaseClosed, false);
  assert.throws(() => lifecycle.getRepository(), /not ready/);
});

test("repeated startup shares initialization and repeated shutdown is safe", async () => {
  let factoryCalls = 0;
  const lifecycle = createIdentityAuthorityLifecycle({
    databaseLifecycle: makeDatabaseLifecycle(),
    repositoryFactory() {
      factoryCalls += 1;
      return makeRepository();
    }
  });

  await Promise.all([lifecycle.start(), lifecycle.start()]);
  await lifecycle.close();
  await lifecycle.close();

  assert.equal(factoryCalls, 1);
  assert.equal(lifecycle.getState().state, "closed");
});
