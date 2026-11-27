
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import {
  createHttpApplication
} from "../../src/runtime/http-application.mjs";

const CONFIG = Object.freeze({
  nodeEnv: "test"
});

async function withServer(application, callback) {
  const server = createServer(application);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await callback(baseUrl);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  }
}

test("requires runtime configuration", () => {
  assert.throws(
    () => createHttpApplication({
      readinessCheck: async () => ({ ready: true })
    }),
    /runtime config/
  );
});

test("requires a readiness check", () => {
  assert.throws(
    () => createHttpApplication({
      config: CONFIG
    }),
    /readinessCheck/
  );
});

test("reports liveness without checking dependencies", async () => {
  let readinessCalled = false;

  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => {
      readinessCalled = true;
      return { ready: true };
    }
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health/live`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.data.live, true);
    assert.equal(typeof body.request_id, "string");
    assert.equal(readinessCalled, false);
  });
});

test("reports readiness when dependencies are ready", async () => {
  let readinessCalls = 0;

  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => {
      readinessCalls += 1;
      return { ready: true };
    }
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health/ready`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.data.ready, true);
    assert.equal(readinessCalls, 1);
  });
});

test("reports service unavailable when dependencies are not ready", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: false })
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health/ready`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.status, "error");
    assert.equal(body.data.ready, false);
    assert.equal(body.error.code, "service_not_ready");
  });
});

test("fails closed when readiness checking throws", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => {
      throw new Error("Private dependency details");
    }
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health/ready`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.data.ready, false);
    assert.equal(
      JSON.stringify(body).includes("Private dependency details"),
      false
    );
  });
});

test("fails closed for malformed readiness results", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => true
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health/ready`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.data.ready, false);
  });
});

test("returns a consistent not-found response", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true })
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/unknown`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.error.code, "route_not_found");
    assert.equal(body.error.message, "Route not found");
    assert.equal(typeof body.request_id, "string");
  });
});

test("rejects unsupported HTTP methods", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true })
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health/live`, {
      method: "POST"
    });

    const body = await response.json();

    assert.equal(response.status, 405);
    assert.equal(body.error.code, "method_not_allowed");
  });
});

test("returns request IDs in both the response header and body", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true })
  });

  await withServer(application, async (baseUrl) => {
    const first = await fetch(`${baseUrl}/health/live`);
    const second = await fetch(`${baseUrl}/health/live`);

    const firstBody = await first.json();
    const secondBody = await second.json();

    assert.equal(
      first.headers.get("x-request-id"),
      firstBody.request_id
    );

    assert.equal(
      second.headers.get("x-request-id"),
      secondBody.request_id
    );

    assert.notEqual(firstBody.request_id, secondBody.request_id);
  });
});

test("applies baseline security and cache headers", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true })
  });

  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health/live`);

    assert.equal(
      response.headers.get("cache-control"),
      "no-store"
    );

    assert.equal(
      response.headers.get("x-content-type-options"),
      "nosniff"
    );

    assert.equal(
      response.headers.get("x-frame-options"),
      "DENY"
    );

    assert.equal(
      response.headers.get("referrer-policy"),
      "no-referrer"
    );

    assert.match(
      response.headers.get("content-type"),
      /application\/json/
    );
  });
});
