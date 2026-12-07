const NODE_ENVIRONMENTS = new Set([
  "development",
  "test",
  "production"
]);

const LOG_LEVELS = new Set([
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent"
]);

function readString(env, key, fallback) {
  const value = env[key];

  if (value === undefined || value === "") {
    return fallback;
  }

  if (typeof value !== "string") {
    throw new TypeError(`${key} must be a string`);
  }

  const normalized = value.trim();

  if (normalized.length === 0) {
    throw new TypeError(`${key} must not be empty`);
  }

  return normalized;
}

function readInteger(env, key, fallback, { min, max }) {
  const raw = readString(env, key, String(fallback));

  if (!/^\d+$/.test(raw)) {
    throw new TypeError(`${key} must be a positive integer`);
  }

  const value = Number(raw);

  if (
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new RangeError(
      `${key} must be between ${min} and ${max}`
    );
  }

  return value;
}

function validateChoice(value, key, allowedValues) {
  if (!allowedValues.has(value)) {
    throw new TypeError(
      `${key} must be one of: ${[...allowedValues].join(", ")}`
    );
  }

  return value;
}

export function createRuntimeConfig(env = process.env) {
  if (
    env === null ||
    typeof env !== "object" ||
    Array.isArray(env)
  ) {
    throw new TypeError("Runtime environment must be an object");
  }

  const nodeEnv = validateChoice(
    readString(env, "NODE_ENV", "development"),
    "NODE_ENV",
    NODE_ENVIRONMENTS
  );

  const host = readString(
    env,
    "HOST",
    "127.0.0.1"
  );

  const port = readInteger(
    env,
    "PORT",
    3000,
    { min: 1, max: 65535 }
  );

  const logLevel = validateChoice(
    readString(env, "LOG_LEVEL", "info"),
    "LOG_LEVEL",
    LOG_LEVELS
  );

  const requestTimeoutMs = readInteger(
    env,
    "REQUEST_TIMEOUT_MS",
    30000,
    { min: 1, max: 300000 }
  );

  const headersTimeoutMs = readInteger(
    env,
    "HEADERS_TIMEOUT_MS",
    Math.min(requestTimeoutMs, 15000),
    { min: 1, max: 60000 }
  );

  if (headersTimeoutMs > requestTimeoutMs) {
    throw new RangeError("HEADERS_TIMEOUT_MS must not exceed REQUEST_TIMEOUT_MS");
  }

  const keepAliveTimeoutMs = readInteger(
    env,
    "KEEP_ALIVE_TIMEOUT_MS",
    5000,
    { min: 1, max: 60000 }
  );

  const shutdownTimeoutMs = readInteger(
    env,
    "SHUTDOWN_TIMEOUT_MS",
    10000,
    { min: 1, max: 120000 }
  );

  const maxRequestBodyBytes = readInteger(
    env,
    "MAX_REQUEST_BODY_BYTES",
    1048576,
    { min: 1, max: 10485760 }
  );

  const maxHeadersCount = readInteger(
    env,
    "MAX_HEADERS_COUNT",
    100,
    { min: 10, max: 1000 }
  );

  const maxConnections = readInteger(
    env,
    "MAX_CONNECTIONS",
    1024,
    { min: 1, max: 65535 }
  );

  const maxConcurrentRequests = readInteger(
    env,
    "MAX_CONCURRENT_REQUESTS",
    256,
    { min: 1, max: 10000 }
  );

  return Object.freeze({
    nodeEnv,
    isProduction: nodeEnv === "production",
    isDevelopment: nodeEnv === "development",
    isTest: nodeEnv === "test",
    host,
    port,
    logLevel,
    requestTimeoutMs,
    headersTimeoutMs,
    keepAliveTimeoutMs,
    shutdownTimeoutMs,
    maxRequestBodyBytes,
    maxHeadersCount,
    maxConnections,
    maxConcurrentRequests
  });
}
