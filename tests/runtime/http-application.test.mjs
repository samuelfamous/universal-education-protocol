
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

import {
  createHttpApplication
} from "../../src/runtime/http-application.mjs";

const CONFIG = Object.freeze({
  nodeEnv: "test"
});

const authenticateRequest = async () => ({
  status: "authenticated",
  principal: { verified: true, issuer: "https://identity.test", subject: "test-subject" }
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

test("submits an event through the injected application service", async () => {
  let received;
  const application = createHttpApplication({
    config: { ...CONFIG, maxRequestBodyBytes: 1024 },
    readinessCheck: async () => ({ ready: true }),
    authenticateRequest,
    submitEvent: async (input) => {
      received = input;
      return { status: "accepted", data: { authoritative_acceptance: false } };
    }
  });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ submission_id: "submission-001", event: { event_id: "event-001" } })
    });
    const body = await response.json();
    assert.equal(response.status, 202);
    assert.equal(body.status, "accepted");
    assert.equal(body.data.authoritative_acceptance, false);
    assert.equal(typeof received.requestId, "string");
    assert.deepEqual(received.submission, { submission_id: "submission-001", event: { event_id: "event-001" } });
    assert.deepEqual(received.authenticatedPrincipal, { verified: true, issuer: "https://identity.test", subject: "test-subject" });
    assert.equal(response.headers.get("x-request-id"), body.request_id);
  });
});

test("fails closed when the event submission service is not configured", async () => {
  const application = createHttpApplication({ config: CONFIG, readinessCheck: async () => ({ ready: true }) });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/events`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    });
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error.code, "submission_service_unavailable");
  });
});

test("maps an explicit authorization denial to forbidden", async () => {
  const application = createHttpApplication({ config: CONFIG, readinessCheck: async () => ({ ready: true }), authenticateRequest, submitEvent: async () => ({ status: "denied" }) });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/events`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    });
    const body = await response.json();
    assert.equal(response.status, 403);
    assert.equal(body.error.code, "submission_forbidden");
  });
});

test("maps submission service failures to service unavailable without leaking details", async () => {
  const application = createHttpApplication({ config: CONFIG, readinessCheck: async () => ({ ready: true }), authenticateRequest, submitEvent: async () => { throw new Error("private failure"); } });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/events`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    });
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error.code, "submission_unavailable");
    assert.equal(JSON.stringify(body).includes("private failure"), false);
  });
});

test("rejects non-JSON event submissions", async () => {
  const application = createHttpApplication({ config: CONFIG, readinessCheck: async () => ({ ready: true }), authenticateRequest, submitEvent: async () => ({ status: "accepted" }) });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/events`, { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
    const body = await response.json();
    assert.equal(response.status, 415);
    assert.equal(body.error.code, "unsupported_media_type");
  });
});

test("rejects malformed JSON event submissions", async () => {
  const application = createHttpApplication({ config: CONFIG, readinessCheck: async () => ({ ready: true }), authenticateRequest, submitEvent: async () => ({ status: "accepted" }) });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/events`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.error.code, "invalid_json");
  });
});

test("rejects event submissions larger than the configured body limit", async () => {
  const application = createHttpApplication({ config: { ...CONFIG, maxRequestBodyBytes: 8 }, readinessCheck: async () => ({ ready: true }), authenticateRequest, submitEvent: async () => ({ status: "accepted" }) });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/events`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: "too-large" }) });
    const body = await response.json();
    assert.equal(response.status, 413);
    assert.equal(body.error.code, "request_body_too_large");
  });
});


test("requires an authenticator when event submission is configured", () => {
  assert.throws(() => createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    submitEvent: async () => ({ status: "accepted" })
  }), /authenticateRequest is required/);
});

test("rejects unauthenticated event submissions with 401", async () => {
  let called = false;
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    authenticateRequest: async () => ({ status: "unauthenticated" }),
    submitEvent: async () => { called = true; return { status: "accepted" }; }
  });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(baseUrl + "/api/v1/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.error.code, "authentication_required");
    assert.equal(response.headers.get("www-authenticate"), "Bearer realm=\"uep-api\"");
    assert.equal(called, false);
  });
});

test("returns 503 when the identity provider is unavailable", async () => {
  let called = false;
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    authenticateRequest: async () => ({ status: "unavailable" }),
    submitEvent: async () => { called = true; return { status: "accepted" }; }
  });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(baseUrl + "/api/v1/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error.code, "authentication_unavailable");
    assert.equal(called, false);
  });
});

test("fails closed when the authenticator returns an unverified principal", async () => {
  let called = false;
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    authenticateRequest: async () => ({
      status: "authenticated",
      principal: { verified: false, issuer: "https://identity.test", subject: "forged" }
    }),
    submitEvent: async () => { called = true; return { status: "accepted" }; }
  });
  await withServer(application, async (baseUrl) => {
    const response = await fetch(baseUrl + "/api/v1/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.error.code, "authentication_unavailable");
    assert.equal(called, false);
  });
});

test("rejects excess concurrent requests with 503 service_busy", async () => {
  let releaseFirst;
  let signalFirstStarted;
  const firstStarted = new Promise((resolve) => {
    signalFirstStarted = resolve;
  });

  const application = createHttpApplication({
    config: {
      nodeEnv: "test",
      maxConcurrentRequests: 1
    },
    readinessCheck: async () => {
      signalFirstStarted();
      await new Promise((resolve) => {
        releaseFirst = resolve;
      });
      return { ready: true };
    }
  });

  await withServer(application, async (baseUrl) => {
    const first = fetch(`${baseUrl}/health/ready`);
    await firstStarted;

    const second = await fetch(`${baseUrl}/health/live`);
    const secondBody = await second.json();
    assert.equal(second.status, 503);
    assert.equal(second.headers.get("retry-after"), "1");
    assert.equal(secondBody.error.code, "service_busy");

    releaseFirst();
    const firstRes = await first;
    assert.equal(firstRes.status, 200);
  });
});

test("rejects overly long request URIs with 414 uri_too_long", async () => {
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true })
  });

  await withServer(application, async (baseUrl) => {
    const longPath = "/" + "a".repeat(2100);
    const response = await fetch(`${baseUrl}${longPath}`);
    const body = await response.json();

    assert.equal(response.status, 414);
    assert.equal(body.error.code, "uri_too_long");
  });
});

test("rejects requests when server is draining with 503 server_shutting_down", async () => {
  let draining = false;
  const application = createHttpApplication({
    config: CONFIG,
    readinessCheck: async () => ({ ready: true }),
    isDraining: () => draining
  });

  await withServer(application, async (baseUrl) => {
    const healthy = await fetch(`${baseUrl}/health/live`);
    assert.equal(healthy.status, 200);

    draining = true;
    const rejected = await fetch(`${baseUrl}/health/live`);
    const body = await rejected.json();

    assert.equal(rejected.status, 503);
    assert.equal(rejected.headers.get("connection"), "close");
    assert.equal(body.error.code, "server_shutting_down");
  });
});
