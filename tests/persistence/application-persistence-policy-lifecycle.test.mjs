import test from "node:test";
import assert from "node:assert/strict";

import {
  createApplicationPersistenceLifecycle
} from "../../src/persistence/application-persistence-lifecycle.mjs";

function createMockLifecycle(name, calls, { failStart = false } = {}) {
  let ready = false;
  let state = "created";

  return {
    async start() {
      calls.push(`${name}.start`);
      state = "starting";

      if (failStart) {
        state = "failed";
        throw new Error(`${name} startup failed`);
      }

      ready = true;
      state = "ready";
      return this.getState();
    },

    async close() {
      calls.push(`${name}.close`);
      ready = false;
      state = "closed";
      return this.getState();
    },

    getState() {
      return Object.freeze({ state, ready });
    }
  };
}

test("starts policy authority after event and identity persistence", async () => {
  const calls = [];

  const lifecycle = createApplicationPersistenceLifecycle({
    eventLedgerLifecycle: createMockLifecycle("ledger", calls),
    identityAuthorityLifecycle: createMockLifecycle("identity", calls),
    policyAuthorityLifecycle: createMockLifecycle("policy", calls)
  });

  const result = await lifecycle.start();

  assert.equal(result.state, "ready");
  assert.equal(result.ready, true);
  assert.equal(result.policyAuthority.ready, true);

  assert.deepEqual(calls, [
    "ledger.start",
    "identity.start",
    "policy.start"
  ]);
});

test("closes policy, identity, then event ledger", async () => {
  const calls = [];

  const lifecycle = createApplicationPersistenceLifecycle({
    eventLedgerLifecycle: createMockLifecycle("ledger", calls),
    identityAuthorityLifecycle: createMockLifecycle("identity", calls),
    policyAuthorityLifecycle: createMockLifecycle("policy", calls)
  });

  await lifecycle.start();
  const result = await lifecycle.close();

  assert.equal(result.state, "closed");
  assert.equal(result.ready, false);

  assert.deepEqual(calls, [
    "ledger.start",
    "identity.start",
    "policy.start",
    "policy.close",
    "identity.close",
    "ledger.close"
  ]);
});

test("does not become ready when policy authority startup fails", async () => {
  const calls = [];

  const lifecycle = createApplicationPersistenceLifecycle({
    eventLedgerLifecycle: createMockLifecycle("ledger", calls),
    identityAuthorityLifecycle: createMockLifecycle("identity", calls),
    policyAuthorityLifecycle: createMockLifecycle("policy", calls, {
      failStart: true
    })
  });

  await assert.rejects(
    lifecycle.start(),
    /policy startup failed/
  );

  const result = lifecycle.getState();

  assert.equal(result.state, "failed");
  assert.equal(result.ready, false);

  assert.deepEqual(calls, [
    "ledger.start",
    "identity.start",
    "policy.start",
    "policy.close",
    "identity.close",
    "ledger.close"
  ]);
});
