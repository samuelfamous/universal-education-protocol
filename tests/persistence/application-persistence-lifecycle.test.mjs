import assert from "node:assert/strict";
import test from "node:test";
import { createApplicationPersistenceLifecycle } from "../../src/persistence/application-persistence-lifecycle.mjs";

function component(name, events, options = {}) {
  let state = "created";
  return {
    async start() { events.push(name + ".start"); if (options.startFailure) throw new Error(name + " startup failed"); state = "ready"; },
    async close() { events.push(name + ".close"); state = "closed"; },
    getState() { return { state, ready: state === "ready" }; }
  };
}

test("starts event ledger before identity authority", async () => {
  const events = [];
  const lifecycle = createApplicationPersistenceLifecycle({ eventLedgerLifecycle: component("ledger", events), identityAuthorityLifecycle: component("identity", events) });
  const result = await lifecycle.start();
  assert.deepEqual(events, ["ledger.start", "identity.start"]);
  assert.equal(result.ready, true);
});

test("closes identity authority before event ledger", async () => {
  const events = [];
  const lifecycle = createApplicationPersistenceLifecycle({ eventLedgerLifecycle: component("ledger", events), identityAuthorityLifecycle: component("identity", events) });
  await lifecycle.start();
  await lifecycle.close();
  assert.deepEqual(events, ["ledger.start", "identity.start", "identity.close", "ledger.close"]);
  assert.equal(lifecycle.getState().state, "closed");
});

test("identity startup failure closes both components and preserves the error", async () => {
  const events = [];
  const lifecycle = createApplicationPersistenceLifecycle({ eventLedgerLifecycle: component("ledger", events), identityAuthorityLifecycle: component("identity", events, { startFailure: true }) });
  await assert.rejects(lifecycle.start(), /identity startup failed/);
  assert.deepEqual(events, ["ledger.start", "identity.start", "identity.close", "ledger.close"]);
  assert.equal(lifecycle.getState().state, "failed");
});

test("concurrent startup calls share initialization", async () => {
  const events = [];
  const lifecycle = createApplicationPersistenceLifecycle({ eventLedgerLifecycle: component("ledger", events), identityAuthorityLifecycle: component("identity", events) });
  await Promise.all([lifecycle.start(), lifecycle.start()]);
  assert.deepEqual(events, ["ledger.start", "identity.start"]);
});

test("repeated shutdown is idempotent", async () => {
  const events = [];
  const lifecycle = createApplicationPersistenceLifecycle({ eventLedgerLifecycle: component("ledger", events), identityAuthorityLifecycle: component("identity", events) });
  await lifecycle.start();
  await Promise.all([lifecycle.close(), lifecycle.close()]);
  assert.deepEqual(events, ["ledger.start", "identity.start", "identity.close", "ledger.close"]);
});
