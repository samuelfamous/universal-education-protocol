import assert from "node:assert/strict";
import test from "node:test";

import {
  createRuntimeBootstrap,
  RUNTIME_STATE
} from "../../src/runtime/bootstrap.mjs";

const CONFIG = Object.freeze({
  nodeEnv: "test",
  host: "127.0.0.1",
  port: 3000,
  requestTimeoutMs: 30000,
  shutdownTimeoutMs: 10000
});

function createHarness({
  listen = async () => ({ address: "127.0.0.1", port: 3000 }),
  close = async () => {},
  readinessCheck = async () => ({ ready: true }),
  serverFactory,
  config = CONFIG
} = {}) {
  const calls = {
    listen: 0,
    close: 0,
    factory: 0
  };

  const server = {
    async listen() {
      calls.listen += 1;
      return listen();
    },
    async close() {
      calls.close += 1;
      return close();
    }
  };

  const runtime = createRuntimeBootstrap({
    config,
    readinessCheck,
    serverFactory: serverFactory ?? ((options) => {
      calls.factory += 1;
      assert.equal(options.config, config);
      assert.equal(options.readinessCheck, readinessCheck);
      return server;
    })
  });

  return { runtime, calls, server };
}

test("requires a readiness check", () => {
  assert.throws(
    () => createRuntimeBootstrap({ config: CONFIG }),
    /readiness check is required/
  );
});

test("requires a server factory", () => {
  assert.throws(
    () => createRuntimeBootstrap({
      config: CONFIG,
      readinessCheck: async () => ({ ready: true }),
      serverFactory: null
    }),
    /server factory is required/
  );
});

test("rejects an invalid server factory result", () => {
  assert.throws(
    () => createRuntimeBootstrap({
      config: CONFIG,
      readinessCheck: async () => ({ ready: true }),
      serverFactory: () => ({})
    }),
    /invalid server/
  );
});

test("forwards the event submission service to the server factory", () => {
const submitEvent = async () => ({ status: "accepted" });
let received;
createRuntimeBootstrap({
config: CONFIG,
readinessCheck: async () => ({ ready: true }),
submitEvent,
serverFactory: (options) => {
received = options;
return { listen: async () => ({ address: "127.0.0.1", port: 3000 }), close: async () => {} };
}
});
assert.equal(received.submitEvent, submitEvent);
});

test("constructs the server and starts in the created state", () => {
  const { runtime, calls } = createHarness();

  assert.equal(runtime.state, RUNTIME_STATE.CREATED);
  assert.equal(calls.factory, 1);
  assert.equal(runtime.address, null);
  assert.equal(runtime.config, CONFIG);
});

test("starts the server and records its address", async () => {
  const address = { address: "127.0.0.1", port: 3000 };
  const { runtime, calls } = createHarness({
    listen: async () => address
  });

  const result = await runtime.start();

  assert.equal(result, address);
  assert.equal(runtime.address, address);
  assert.equal(runtime.state, RUNTIME_STATE.RUNNING);
  assert.equal(calls.listen, 1);
});

test("does not start the server more than once", async () => {
  const { runtime, calls } = createHarness();

  const first = await runtime.start();
  const second = await runtime.start();

  assert.equal(first, second);
  assert.equal(calls.listen, 1);
});

test("shares an in-progress startup operation", async () => {
  let resolveListen;

  const { runtime, calls } = createHarness({
    listen: () => new Promise((resolve) => {
      resolveListen = resolve;
    })
  });

  const firstStart = runtime.start();
  const secondStart = runtime.start();

  assert.equal(runtime.state, RUNTIME_STATE.STARTING);
  assert.equal(calls.listen, 1);

  const address = { address: "127.0.0.1", port: 3001 };
  resolveListen(address);

  assert.equal(await firstStart, address);
  assert.equal(await secondStart, address);
  assert.equal(runtime.state, RUNTIME_STATE.RUNNING);
});

test("marks the runtime failed when startup fails", async () => {
  const startupError = new Error("listen failed");
  const { runtime } = createHarness({
    listen: async () => {
      throw startupError;
    }
  });

  await assert.rejects(runtime.start(), startupError);
  assert.equal(runtime.state, RUNTIME_STATE.FAILED);
  assert.equal(runtime.address, null);
});

test("closes an unstarted runtime safely", async () => {
  const { runtime, calls } = createHarness();

  await runtime.stop();

  assert.equal(calls.listen, 0);
  assert.equal(calls.close, 1);
  assert.equal(runtime.state, RUNTIME_STATE.STOPPED);
});

test("waits for startup before shutting down", async () => {
  let resolveListen;

  const { runtime, calls } = createHarness({
    listen: () => new Promise((resolve) => {
      resolveListen = resolve;
    })
  });

  const starting = runtime.start();
  const stopping = runtime.stop();

  assert.equal(runtime.state, RUNTIME_STATE.STARTING);
  assert.equal(calls.close, 0);

  resolveListen({ address: "127.0.0.1", port: 3002 });

  await starting;
  await stopping;

  assert.equal(calls.close, 1);
  assert.equal(runtime.state, RUNTIME_STATE.STOPPED);
  assert.equal(runtime.address, null);
});

test("makes shutdown idempotent", async () => {
  const { runtime, calls } = createHarness();

  await runtime.start();

  const firstStop = runtime.stop();
  const secondStop = runtime.stop();

  await Promise.all([firstStop, secondStop]);

  assert.equal(calls.close, 1);
  assert.equal(runtime.state, RUNTIME_STATE.STOPPED);
});

test("rejects startup after shutdown", async () => {
  const { runtime, calls } = createHarness();

  await runtime.stop();

  await assert.rejects(
    runtime.start(),
    /Cannot start runtime/
  );

  assert.equal(calls.listen, 0);
});

test("marks the runtime failed when shutdown fails", async () => {
  const shutdownError = new Error("close failed");
  const { runtime } = createHarness({
    close: async () => {
      throw shutdownError;
    }
  });

  await runtime.start();

  await assert.rejects(runtime.stop(), shutdownError);
  assert.equal(runtime.state, RUNTIME_STATE.FAILED);
});

test("starts the database before HTTP and closes HTTP before the database", async () => {
  const order = [];

  const runtime = createRuntimeBootstrap({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    databaseLifecycle: {
      async start() {
        order.push("database:start");
      },
      async close() {
        order.push("database:close");
      }
    },
    serverFactory: () => ({
      async listen() {
        order.push("http:listen");
        return { address: "127.0.0.1", port: 3000 };
      },
      async close() {
        order.push("http:close");
      }
    })
  });

  await runtime.start();
  await runtime.stop();

  assert.deepEqual(order, [
    "database:start",
    "http:listen",
    "http:close",
    "database:close"
  ]);
  assert.equal(runtime.state, RUNTIME_STATE.STOPPED);
});

test("cleans up HTTP and database resources when HTTP startup fails", async () => {
  const order = [];
  const startupError = new Error("HTTP listen failed");

  const runtime = createRuntimeBootstrap({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    databaseLifecycle: {
      async start() {
        order.push("database:start");
      },
      async close() {
        order.push("database:close");
      }
    },
    serverFactory: () => ({
      async listen() {
        order.push("http:listen");
        throw startupError;
      },
      async close() {
        order.push("http:close");
      }
    })
  });

  await assert.rejects(runtime.start(), startupError);

  assert.deepEqual(order, [
    "database:start",
    "http:listen",
    "http:close",
    "database:close"
  ]);
  assert.equal(runtime.state, RUNTIME_STATE.FAILED);
  assert.equal(runtime.address, null);
});

test("cleans up the server when database startup fails", async () => {
  const order = [];
  const startupError = new Error("Database startup failed");

  const runtime = createRuntimeBootstrap({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    databaseLifecycle: {
      async start() {
        order.push("database:start");
        throw startupError;
      },
      async close() {
        order.push("database:close");
      }
    },
    serverFactory: () => ({
      async listen() {
        order.push("http:listen");
        return { address: "127.0.0.1", port: 3000 };
      },
      async close() {
        order.push("http:close");
      }
    })
  });

  await assert.rejects(runtime.start(), startupError);

  assert.deepEqual(order, [
    "database:start",
    "http:close",
    "database:close"
  ]);
  assert.equal(runtime.state, RUNTIME_STATE.FAILED);
});


test("supports a composed lifecycle while preserving reverse shutdown order", async () => {
  const order = [];

  const runtime = createRuntimeBootstrap({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    lifecycle: {
      async start() {
        order.push("persistence:start");
      },
      async close() {
        order.push("persistence:close");
      }
    },
    serverFactory: () => ({
      async listen() {
        order.push("http:listen");
        return { address: "127.0.0.1", port: 3000 };
      },
      async close() {
        order.push("http:close");
      }
    })
  });

  await runtime.start();
  await runtime.stop();

  assert.deepEqual(order, [
    "persistence:start",
    "http:listen",
    "http:close",
    "persistence:close"
  ]);
  assert.equal(runtime.state, RUNTIME_STATE.STOPPED);
});

test("rejects simultaneous lifecycle and legacy databaseLifecycle options", () => {
  const lifecycle = {
    async start() {},
    async close() {}
  };

  assert.throws(
    () => createRuntimeBootstrap({
      config: CONFIG,
      readinessCheck: async () => ({ ready: true }),
      lifecycle,
      databaseLifecycle: lifecycle
    }),
    /either lifecycle or databaseLifecycle/
  );
});


test("Phase 19.3: createRuntimeBootstrap rejects config overrides in production and enforces nodeEnv alignment", () => {
  assert.throws(
    () =>
      createRuntimeBootstrap({
        env: { NODE_ENV: "production" },
        config: CONFIG,
        readinessCheck: async () => ({ ready: true })
      }),
    (err) => err instanceof TypeError && err.code === "invalid_configuration"
  );

  assert.throws(
    () =>
      createRuntimeBootstrap({
        config: { ...CONFIG, nodeEnv: "production" },
        readinessCheck: async () => ({ ready: true })
      }),
    (err) => err instanceof TypeError && err.code === "invalid_configuration"
  );

  assert.throws(
    () =>
      createRuntimeBootstrap({
        env: { NODE_ENV: "development" },
        config: CONFIG,
        readinessCheck: async () => ({ ready: true })
      }),
    /nodeEnv must match/
  );
});
