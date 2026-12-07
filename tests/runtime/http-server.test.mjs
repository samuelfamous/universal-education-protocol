import test from "node:test";
import assert from "node:assert/strict";

import {
  createHttpServer,
  SERVER_STATE
} from "../../src/runtime/http-server.mjs";

const CONFIG = Object.freeze({
  nodeEnv: "test",
  host: "127.0.0.1",
  port: 3000,
  requestTimeoutMs: 30000,
  shutdownTimeoutMs: 10000
});

function createServer(overrides = {}) {
  return createHttpServer({
    config: {
      ...CONFIG,
      ...overrides.config
    },
    readinessCheck:
      overrides.readinessCheck ??
      (async () => ({ ready: true }))
  });
}

test("rejects invalid server configuration", () => {
  assert.throws(
    () => createHttpServer({
      config: null,
      readinessCheck: async () => ({ ready: true })
    }),
    /Invalid HTTP server configuration/
  );

  assert.throws(
    () => createServer({
      config: { port: -1 }
    }),
    /Invalid HTTP server configuration/
  );

  assert.throws(
    () => createServer({
      config: { requestTimeoutMs: 0 }
    }),
    /Invalid HTTP server configuration/
  );

  assert.throws(
    () => createServer({
      config: { shutdownTimeoutMs: 0 }
    }),
    /Invalid HTTP server configuration/
  );
});

test("requires a readiness check", () => {
  assert.throws(
    () => createHttpServer({
      config: CONFIG
    }),
    /readinessCheck/
  );
});

test("starts in the created state", () => {
  const server = createServer();

  assert.equal(server.state, SERVER_STATE.CREATED);
  assert.equal(server.address, null);
});

test("configures request, header, and keep-alive timeouts", () => {
  const server = createServer({
    config: {
      requestTimeoutMs: 20000
    }
  });

  assert.deepEqual(server.timeouts, {
    request: 20000,
    headers: 15000,
    keepAlive: 5000,
    shutdown: 10000
  });
});

test("uses the shorter request timeout as the header timeout", () => {
  const server = createServer({
    config: {
      requestTimeoutMs: 5000
    }
  });

  assert.deepEqual(server.timeouts, {
    request: 5000,
    headers: 5000,
    keepAlive: 5000,
    shutdown: 10000
  });
});

test("starts listening on an available port", async () => {
  const server = createServer({
    config: {
      port: 0
    }
  });

  const address = await server.listen();

  assert.equal(server.state, SERVER_STATE.LISTENING);
  assert.equal(address.address, "127.0.0.1");
  assert.ok(address.port > 0);

  await server.close();

  assert.equal(server.state, SERVER_STATE.CLOSED);
});

test("serves HTTP requests after startup", async () => {
  const server = createServer({
    config: {
      port: 0
    }
  });

  const address = await server.listen();

  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/health/live`
    );

    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.data.live, true);
  } finally {
    await server.close();
  }
});

test("rejects a second listen operation", async () => {
  const server = createServer({
    config: {
      port: 0
    }
  });

  await server.listen();

  await assert.rejects(
    server.listen(),
    /Cannot listen/
  );

  await server.close();
});

test("closes an unstarted server safely", async () => {
  const server = createServer();

  await server.close();

  assert.equal(server.state, SERVER_STATE.CLOSED);
  assert.equal(server.address, null);
});

test("makes shutdown idempotent", async () => {
  const server = createServer({
    config: {
      port: 0
    }
  });

  await server.listen();

  const firstClose = server.close();
  const secondClose = server.close();

  assert.equal(firstClose, secondClose);

  await Promise.all([
    firstClose,
    secondClose
  ]);

  assert.equal(server.state, SERVER_STATE.CLOSED);
});

test("does not accept a new listen after shutdown", async () => {
  const server = createServer({
    config: {
      port: 0
    }
  });

  await server.listen();
  await server.close();

  await assert.rejects(
    server.listen(),
    /Cannot listen/
  );
});

test("exposes an immutable timeout snapshot", () => {
  const server = createServer();

  const timeouts = server.timeouts;

  assert.equal(Object.isFrozen(timeouts), true);

  assert.throws(() => {
    timeouts.request = 1;
  }, TypeError);
});

test("enforces configurable header, connection, and concurrency limits", () => {
  const server = createServer({
    config: {
      headersTimeoutMs: 4000,
      keepAliveTimeoutMs: 2500,
      maxHeadersCount: 40,
      maxConnections: 128,
      maxConcurrentRequests: 32,
      maxRequestBodyBytes: 65536
    }
  });

  assert.deepEqual(server.timeouts, {
    request: 30000,
    headers: 4000,
    keepAlive: 2500,
    shutdown: 10000
  });

  assert.deepEqual(server.limits, {
    maxHeadersCount: 40,
    maxConnections: 128,
    maxConcurrentRequests: 32,
    maxRequestBodyBytes: 65536
  });

  assert.throws(
    () => createServer({ config: { headersTimeoutMs: 40000, requestTimeoutMs: 30000 } }),
    /Invalid HTTP server configuration/
  );
  assert.throws(
    () => createServer({ config: { maxConnections: 0 } }),
    /Invalid HTTP server configuration/
  );
  assert.throws(
    () => createServer({ config: { maxConcurrentRequests: 0 } }),
    /Invalid HTTP server configuration/
  );
});

test("drains in-flight requests cleanly during shutdown and rejects late requests with 503", async () => {
  let releaseInFlight;
  let signalStarted;
  const started = new Promise((resolve) => {
    signalStarted = resolve;
  });

  const server = createHttpServer({
    config: {
      ...CONFIG,
      port: 0,
      shutdownTimeoutMs: 5000
    },
    readinessCheck: async () => {
      signalStarted();
      await new Promise((resolve) => {
        releaseInFlight = resolve;
      });
      return { ready: true };
    }
  });

  const address = await server.listen();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const inFlightPromise = fetch(`${baseUrl}/health/ready`);
  await started;
  assert.equal(server.activeRequests, 1);

  const closePromise = server.close();
  assert.equal(server.state, SERVER_STATE.CLOSING);

  await assert.rejects(
    () => fetch(`${baseUrl}/health/live`),
    { name: "TypeError" }
  );

  releaseInFlight();
  const inFlightResponse = await inFlightPromise;
  assert.equal(inFlightResponse.status, 503);
  assert.equal(inFlightResponse.headers.get("connection"), "close");

  await closePromise;
  assert.equal(server.state, SERVER_STATE.CLOSED);
  assert.equal(server.activeRequests, 0);
});

test("force-closes hung connections once shutdownTimeoutMs expires", async () => {
  let signalStarted;
  const started = new Promise((resolve) => {
    signalStarted = resolve;
  });

  const server = createHttpServer({
    config: {
      ...CONFIG,
      port: 0,
      shutdownTimeoutMs: 80
    },
    readinessCheck: async () => {
      signalStarted();
      return new Promise(() => {});
    }
  });

  const address = await server.listen();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const hungFetch = fetch(`${baseUrl}/health/ready`).catch((err) => err);
  await started;

  await server.close();
  assert.equal(server.state, SERVER_STATE.CLOSED);

  const err = await hungFetch;
  assert.ok(err instanceof Error);
});
