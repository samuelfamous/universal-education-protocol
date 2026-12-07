import test from "node:test";
import assert from "node:assert/strict";

import {
  createRuntimeConfig
} from "../../src/runtime/runtime-config.mjs";

test("provides safe development defaults", () => {
  const config = createRuntimeConfig({});

  assert.deepEqual(config, {
    nodeEnv: "development",
    isProduction: false,
    isDevelopment: true,
    isTest: false,
    host: "127.0.0.1",
    port: 3000,
    logLevel: "info",
    requestTimeoutMs: 30000,
    headersTimeoutMs: 15000,
    keepAliveTimeoutMs: 5000,
    shutdownTimeoutMs: 10000,
    maxRequestBodyBytes: 1048576,
    maxHeadersCount: 100,
    maxConnections: 1024,
    maxConcurrentRequests: 256
  });
});

test("supports valid environment overrides", () => {
  const config = createRuntimeConfig({
    NODE_ENV: "production",
    HOST: "0.0.0.0",
    PORT: "8080",
    LOG_LEVEL: "warn",
    REQUEST_TIMEOUT_MS: "60000",
    SHUTDOWN_TIMEOUT_MS: "15000",
    MAX_REQUEST_BODY_BYTES: "2097152"
  });

  assert.equal(config.nodeEnv, "production");
  assert.equal(config.isProduction, true);
  assert.equal(config.isDevelopment, false);
  assert.equal(config.isTest, false);
  assert.equal(config.host, "0.0.0.0");
  assert.equal(config.port, 8080);
  assert.equal(config.logLevel, "warn");
  assert.equal(config.requestTimeoutMs, 60000);
  assert.equal(config.shutdownTimeoutMs, 15000);
  assert.equal(config.maxRequestBodyBytes, 2097152);
});

test("recognizes the test environment", () => {
  const config = createRuntimeConfig({
    NODE_ENV: "test"
  });

  assert.equal(config.nodeEnv, "test");
  assert.equal(config.isTest, true);
  assert.equal(config.isProduction, false);
  assert.equal(config.isDevelopment, false);
});

test("rejects a non-object environment", () => {
  assert.throws(
    () => createRuntimeConfig(null),
    /environment must be an object/
  );

  assert.throws(
    () => createRuntimeConfig("production"),
    /environment must be an object/
  );

  assert.throws(
    () => createRuntimeConfig([]),
    /environment must be an object/
  );
});

test("rejects unsupported runtime environments", () => {
  assert.throws(
    () => createRuntimeConfig({
      NODE_ENV: "staging"
    }),
    /NODE_ENV must be one of/
  );
});

test("rejects unsupported log levels", () => {
  assert.throws(
    () => createRuntimeConfig({
      LOG_LEVEL: "verbose"
    }),
    /LOG_LEVEL must be one of/
  );
});

test("rejects an empty host", () => {
  assert.throws(
    () => createRuntimeConfig({
      HOST: "   "
    }),
    /HOST must not be empty/
  );
});

test("rejects non-string environment values", () => {
  assert.throws(
    () => createRuntimeConfig({
      HOST: 123
    }),
    /HOST must be a string/
  );
});

test("accepts the lowest and highest valid ports", () => {
  assert.equal(
    createRuntimeConfig({ PORT: "1" }).port,
    1
  );

  assert.equal(
    createRuntimeConfig({ PORT: "65535" }).port,
    65535
  );
});

test("rejects invalid ports", () => {
  for (const value of [
    "0",
    "65536",
    "-1",
    "3000.5",
    "abc"
  ]) {
    assert.throws(
      () => createRuntimeConfig({ PORT: value }),
      undefined,
      `Expected PORT=${JSON.stringify(value)} to be rejected`
    );
  }
});

test("rejects unsafe integer values", () => {
  assert.throws(
    () => createRuntimeConfig({
      PORT: "999999999999999999999"
    }),
    /positive integer|between/
  );
});

test("enforces request timeout boundaries", () => {
  assert.equal(
    createRuntimeConfig({
      REQUEST_TIMEOUT_MS: "1"
    }).requestTimeoutMs,
    1
  );

  assert.equal(
    createRuntimeConfig({
      REQUEST_TIMEOUT_MS: "300000"
    }).requestTimeoutMs,
    300000
  );

  assert.throws(
    () => createRuntimeConfig({
      REQUEST_TIMEOUT_MS: "0"
    }),
    /between 1 and 300000/
  );

  assert.throws(
    () => createRuntimeConfig({
      REQUEST_TIMEOUT_MS: "300001"
    }),
    /between 1 and 300000/
  );
});

test("enforces shutdown timeout boundaries", () => {
  assert.equal(
    createRuntimeConfig({
      SHUTDOWN_TIMEOUT_MS: "1"
    }).shutdownTimeoutMs,
    1
  );

  assert.equal(
    createRuntimeConfig({
      SHUTDOWN_TIMEOUT_MS: "120000"
    }).shutdownTimeoutMs,
    120000
  );

  assert.throws(
    () => createRuntimeConfig({
      SHUTDOWN_TIMEOUT_MS: "120001"
    }),
    /between 1 and 120000/
  );
});

test("enforces request body size boundaries", () => {
  assert.equal(
    createRuntimeConfig({
      MAX_REQUEST_BODY_BYTES: "1"
    }).maxRequestBodyBytes,
    1
  );

  assert.equal(
    createRuntimeConfig({
      MAX_REQUEST_BODY_BYTES: "10485760"
    }).maxRequestBodyBytes,
    10485760
  );

  assert.throws(
    () => createRuntimeConfig({
      MAX_REQUEST_BODY_BYTES: "0"
    }),
    /between 1 and 10485760/
  );

  assert.throws(
    () => createRuntimeConfig({
      MAX_REQUEST_BODY_BYTES: "10485761"
    }),
    /between 1 and 10485760/
  );
});

test("returns an immutable configuration object", () => {
  const config = createRuntimeConfig({});

  assert.equal(Object.isFrozen(config), true);

  assert.throws(() => {
    config.port = 8080;
  }, TypeError);
});

test("does not mutate the supplied environment", () => {
  const env = {
    NODE_ENV: "test",
    PORT: "4000"
  };

  const original = structuredClone(env);

  createRuntimeConfig(env);

  assert.deepEqual(env, original);
});
