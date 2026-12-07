import test from "node:test";
import assert from "node:assert/strict";
import { createDeploymentConfig, createOidcConfigFromEnv } from "../../src/runtime/production-config.mjs";
import { createDatabaseConfig } from "../../src/persistence/database-config.mjs";
import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";
import { markTestFixture } from "../../src/security/production-provenance.mjs";

test("production deployment config rejects missing HOST, PORT, or DATABASE_PATH", () => {
  assert.throws(() => createDeploymentConfig({
    NODE_ENV: "production",
    PORT: "8080",
    DATABASE_PATH: "/var/lib/uep/uep.sqlite",
    OIDC_ISSUER: "https://idp.uep.example",
    OIDC_AUDIENCE: "uep-api",
    OIDC_JWKS_URI: "https://idp.uep.example/.well-known/jwks.json"
  }), /HOST must be explicitly configured in production/);

  assert.throws(() => createDeploymentConfig({
    NODE_ENV: "production",
    HOST: "0.0.0.0",
    DATABASE_PATH: "/var/lib/uep/uep.sqlite",
    OIDC_ISSUER: "https://idp.uep.example",
    OIDC_AUDIENCE: "uep-api",
    OIDC_JWKS_URI: "https://idp.uep.example/.well-known/jwks.json"
  }), /PORT must be explicitly configured in production/);

  assert.throws(() => createDeploymentConfig({
    NODE_ENV: "production",
    HOST: "0.0.0.0",
    PORT: "8080",
    OIDC_ISSUER: "https://idp.uep.example",
    OIDC_AUDIENCE: "uep-api",
    OIDC_JWKS_URI: "https://idp.uep.example/.well-known/jwks.json"
  }), /DATABASE_PATH must be explicitly configured in production/);
});

test("production database config rejects :memory: and implicit paths", () => {
  assert.throws(() => createDatabaseConfig({
    NODE_ENV: "production"
  }), /DATABASE_PATH must be explicitly configured in production/);

  assert.throws(() => createDatabaseConfig({
    NODE_ENV: "production",
    DATABASE_PATH: ":memory:"
  }), /DATABASE_PATH cannot be :memory: in production/);
});

test("production OIDC config rejects missing, placeholder, HTTP, or symmetric algorithm values", () => {
  assert.throws(() => createOidcConfigFromEnv({}, { isProduction: true }), /OIDC_ISSUER is required/);

  assert.throws(() => createOidcConfigFromEnv({
    OIDC_ISSUER: "https://example.com",
    OIDC_AUDIENCE: "uep-api",
    OIDC_JWKS_URI: "https://idp.uep.org/.well-known/jwks.json"
  }, { isProduction: true }), /cannot target a local or example hostname/);

  assert.throws(() => createOidcConfigFromEnv({
    OIDC_ISSUER: "https://idp.uep.org",
    OIDC_AUDIENCE: "uep-api",
    OIDC_JWKS_URI: "http://idp.uep.org/.well-known/jwks.json"
  }, { isProduction: true }), /must use HTTPS/);

  assert.throws(() => createOidcConfigFromEnv({
    OIDC_ISSUER: "https://idp.uep.org",
    OIDC_AUDIENCE: "uep-api",
    OIDC_JWKS_URI: "https://idp.uep.org/.well-known/jwks.json",
    OIDC_ALGORITHMS: "RS256,HS256"
  }, { isProduction: true }), /disallowed production algorithm/);

  assert.throws(() => createOidcConfigFromEnv({
    OIDC_ISSUER: "https://idp.uep.org",
    OIDC_AUDIENCE: "uep-api",
    OIDC_JWKS_URI: "https://idp.local/.well-known/jwks.json"
  }, { isProduction: true }), /cannot target a local or example hostname/);
});

test("valid production deployment config parses and freezes runtime, database, and OIDC settings", () => {
  const deployment = createDeploymentConfig({
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    PORT: "8443",
    DATABASE_PATH: "/var/lib/uep/production.sqlite",
    DATABASE_BUSY_TIMEOUT_MS: "10000",
    OIDC_ISSUER: "https://auth.uep.org",
    OIDC_AUDIENCE: "uep-production-api",
    OIDC_JWKS_URI: "https://auth.uep.org/.well-known/jwks.json",
    OIDC_ALGORITHMS: "ES256,RS256",
    OIDC_JWKS_CACHE_MAX_AGE_MS: "300000",
    OIDC_JWKS_COOLDOWN_MS: "30000",
    OIDC_JWKS_TIMEOUT_MS: "5000"
  });

  assert.equal(Object.isFrozen(deployment), true);
  assert.equal(deployment.runtime.isProduction, true);
  assert.equal(deployment.runtime.port, 8443);
  assert.equal(deployment.database.databasePath, "/var/lib/uep/production.sqlite");
  assert.deepEqual(deployment.oidc.algorithms, ["ES256", "RS256"]);
});

test("createServerRuntime validates deployment configuration before opening resources", () => {
  assert.throws(() => createServerRuntime({
    env: {
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      PORT: "8443"
    },
    applicationCompositionOptions: {}
  }), /DATABASE_PATH must be explicitly configured in production/);
});

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyDeploymentReproducibility } from "../../src/runtime/deployment-assurance.mjs";

test("production deployment config rejects prohibited secret environment variables", () => {
for (const secretKey of ["OIDC_CLIENT_SECRET", "PRIVATE_KEY", "JWT_SECRET", "SIGNING_KEY"]) {
assert.throws(() => createDeploymentConfig({
NODE_ENV: "production",
HOST: "127.0.0.1",
PORT: "8443",
DATABASE_PATH: "/var/lib/uep/uep.sqlite",
OIDC_ISSUER: "https://idp.uep.org",
OIDC_AUDIENCE: "uep-api",
OIDC_JWKS_URI: "https://idp.uep.org/.well-known/jwks.json",
[secretKey]: "super-secret-value"
}), new RegExp(secretKey));
}
});

test("verifyDeploymentReproducibility validates lockfile, Node version, and clean root directory", (t) => {
const verified = verifyDeploymentReproducibility();
assert.equal(verified.status, "reproducible");
assert.ok(verified.lockfileVersion >= 3);
assert.deepEqual(verified.productionDependencies, ["canonicalize", "jose"]);

assert.throws(() => verifyDeploymentReproducibility({ nodeVersion: "20.11.0" }), /Unsupported Node/);

const tempDir = mkdtempSync(join(tmpdir(), "uep-deploy-repro-"));
t.after(() => rmSync(tempDir, { recursive: true, force: true }));
writeFileSync(join(tempDir, "package.json"), JSON.stringify({ name: "x", version: "1.0.0" }));
assert.throws(() => verifyDeploymentReproducibility({ rootDir: tempDir }), /Missing package-lock.json/);
});
