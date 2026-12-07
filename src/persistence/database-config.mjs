import { resolve } from "node:path";

const DEFAULT_DATABASE_PATH = "var/uep.sqlite";
const DEFAULT_BUSY_TIMEOUT_MS = 5000;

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

function readInteger(env, key, fallback, min, max) {
  const raw = readString(env, key, String(fallback));

  if (!/^\d+$/.test(raw)) {
    throw new TypeError(`${key} must be a positive integer`);
  }

  const value = Number(raw);

  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${key} must be between ${min} and ${max}`);
  }

  return value;
}

export function createDatabaseConfig(
  env = process.env,
  { cwd = process.cwd() } = {}
) {
  if (env === null || typeof env !== "object" || Array.isArray(env)) {
    throw new TypeError("Database environment must be an object");
  }

  if (typeof cwd !== "string" || cwd.trim().length === 0) {
    throw new TypeError("Database working directory must be a non-empty string");
  }

  const isProduction = env.NODE_ENV === "production";
  const explicitPath = env.DATABASE_PATH;

  if (isProduction && (explicitPath === undefined || explicitPath === "")) {
    throw new TypeError("DATABASE_PATH must be explicitly configured in production");
  }

  const configuredPath = readString(
    env,
    "DATABASE_PATH",
    DEFAULT_DATABASE_PATH
  );

  if (isProduction && configuredPath === ":memory:") {
    throw new TypeError("DATABASE_PATH cannot be :memory: in production");
  }

  const databasePath = configuredPath === ":memory:"
    ? configuredPath
    : resolve(cwd, configuredPath);

  const busyTimeoutMs = readInteger(
    env,
    "DATABASE_BUSY_TIMEOUT_MS",
    DEFAULT_BUSY_TIMEOUT_MS,
    1,
    120000
  );

  return Object.freeze({
    driver: "sqlite",
    databasePath,
    busyTimeoutMs
  });
}
