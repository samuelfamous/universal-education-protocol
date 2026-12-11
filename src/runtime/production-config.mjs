import { dirname, resolve } from "node:path";
import { createRuntimeConfig } from "./runtime-config.mjs";
import { createDatabaseConfig } from "../persistence/database-config.mjs";
import { validateOidcTrustConfiguration } from "../security/provider-assurance.mjs";
import { isTestFixture } from "../security/production-provenance.mjs";

const DISALLOWED_PRODUCTION_HOSTS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "invalid"
]);

const ASYMMETRIC_OIDC_ALGORITHMS = new Set([
  "RS256",
  "RS384",
  "RS512",
  "PS256",
  "PS384",
  "PS512",
  "ES256",
  "ES384",
  "ES512",
  "EdDSA"
]);

function readOptionalString(env, key) {
  const value = env[key];
  if (value === undefined || value === "") {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new TypeError(`${key} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new TypeError(`${key} must not be empty`);
  }
  return trimmed;
}

function readOptionalInteger(env, key, { min, max }) {
  const raw = readOptionalString(env, key);
  if (raw === undefined) {
    return undefined;
  }
  if (!/^\d+$/.test(raw)) {
    throw new TypeError(`${key} must be a positive integer`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${key} must be between ${min} and ${max}`);
  }
  return value;
}

function assertNotPlaceholderUri(uriString, label) {
  if (isTestFixture(uriString)) {
    throw new TypeError(`${label} cannot be a test fixture`);
  }
  let parsed;
  try {
    parsed = new URL(uriString);
  } catch {
    throw new TypeError(`${label} must be a valid HTTPS URL`);
  }
  if (parsed.protocol !== "https:") {
    throw new TypeError(`${label} must use HTTPS`);
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".test") ||
    hostname.endsWith(".example") ||
    DISALLOWED_PRODUCTION_HOSTS.has(hostname)
  ) {
    throw new TypeError(`${label} cannot target a local or example hostname in production`);
  }
}

export function createOidcConfigFromEnv(env = process.env, { isProduction = false } = {}) {
  if (env === null || typeof env !== "object" || Array.isArray(env)) {
    throw new TypeError("OIDC environment must be an object");
  }

  const issuer = readOptionalString(env, "OIDC_ISSUER");
  const audience = readOptionalString(env, "OIDC_AUDIENCE");
  const jwksUri = readOptionalString(env, "OIDC_JWKS_URI");
  const rawAlgorithms = readOptionalString(env, "OIDC_ALGORITHMS");
  const jwksCacheMaxAgeMs = readOptionalInteger(env, "OIDC_JWKS_CACHE_MAX_AGE_MS", { min: 1000, max: 3600000 });
  const jwksCooldownMs = readOptionalInteger(env, "OIDC_JWKS_COOLDOWN_MS", { min: 0, max: 300000 });
  const jwksTimeoutMs = readOptionalInteger(env, "OIDC_JWKS_TIMEOUT_MS", { min: 100, max: 30000 });

  const anyConfigured =
    issuer !== undefined ||
    audience !== undefined ||
    jwksUri !== undefined ||
    rawAlgorithms !== undefined ||
    jwksCacheMaxAgeMs !== undefined ||
    jwksCooldownMs !== undefined ||
    jwksTimeoutMs !== undefined;

  if (!anyConfigured && !isProduction) {
    return null;
  }

  if (issuer === undefined) {
    throw new TypeError("OIDC_ISSUER is required");
  }
  if (audience === undefined) {
    throw new TypeError("OIDC_AUDIENCE is required");
  }
  if (jwksUri === undefined) {
    throw new TypeError("OIDC_JWKS_URI is required");
  }

  const algorithms = rawAlgorithms !== undefined
    ? Object.freeze(rawAlgorithms.split(",").map((item) => item.trim()).filter((item) => item.length > 0))
    : Object.freeze(["RS256", "ES256"]);

  if (algorithms.length === 0) {
    throw new TypeError("OIDC_ALGORITHMS must specify at least one algorithm");
  }

  if (isProduction) {
    assertNotPlaceholderUri(issuer, "OIDC_ISSUER");
    assertNotPlaceholderUri(jwksUri, "OIDC_JWKS_URI");
    for (const alg of algorithms) {
      if (!ASYMMETRIC_OIDC_ALGORITHMS.has(alg)) {
        throw new TypeError(`OIDC_ALGORITHMS contains disallowed production algorithm: ${alg}`);
      }
    }
  }

  const oidcConfig = Object.freeze({
    issuer,
    audience,
    jwksUri,
    algorithms,
    ...(jwksCacheMaxAgeMs !== undefined ? { jwksCacheMaxAgeMs } : {}),
    ...(jwksCooldownMs !== undefined ? { jwksCooldownMs } : {}),
    ...(jwksTimeoutMs !== undefined ? { jwksTimeoutMs } : {})
  });

  validateOidcTrustConfiguration(oidcConfig);
  return oidcConfig;
}

export function createDeploymentConfig(env = process.env, { cwd = process.cwd() } = {}) {
  if (env === null || typeof env !== "object" || Array.isArray(env)) {
    throw new TypeError("Deployment environment must be an object");
  }

  const runtime = createRuntimeConfig(env);

  const PROHIBITED_PRODUCTION_SECRET_VARS = [
    "OIDC_CLIENT_SECRET",
    "PRIVATE_KEY",
    "JWT_SECRET",
    "SIGNING_KEY"
  ];

  if (runtime.isProduction) {
    for (const secretKey of PROHIBITED_PRODUCTION_SECRET_VARS) {
      if (readOptionalString(env, secretKey) !== undefined) {
        throw new TypeError(`${secretKey} must not be configured on the UEP API runtime; asymmetric public JWKS verification is required`);
      }
    }
    if (readOptionalString(env, "HOST") === undefined) {
      throw new TypeError("HOST must be explicitly configured in production");
    }
    if (readOptionalString(env, "PORT") === undefined) {
      throw new TypeError("PORT must be explicitly configured in production");
    }
    if (readOptionalString(env, "DATABASE_PATH") === undefined) {
      throw new TypeError("DATABASE_PATH must be explicitly configured in production");
    }
  }

  const database = createDatabaseConfig(env, { cwd });
  const oidc = createOidcConfigFromEnv(env, { isProduction: runtime.isProduction });

  const rawBackupDir = readOptionalString(env, "UEP_BACKUP_DIR");
  let backupDirectory = null;
  if (rawBackupDir !== undefined) {
    backupDirectory = resolve(cwd, rawBackupDir);
    if (database.databasePath !== ":memory:" && dirname(database.databasePath) === backupDirectory) {
      throw new TypeError("UEP_BACKUP_DIR must not be co-located with the live database directory");
    }
  }

  return Object.freeze({
    runtime,
    database,
    oidc,
    operations: Object.freeze({
      backupDirectory
    })
  });
}
