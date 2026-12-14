import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, rmSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyDeploymentReproducibility } from "../../src/runtime/deployment-assurance.mjs";
import { createDeploymentConfig } from "../../src/runtime/production-config.mjs";
import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";

test("Phase 21.1: verifyDeploymentReproducibility confirms bounded packaging, start command, Node engine, and lockfile", () => {
  const result = verifyDeploymentReproducibility();
  assert.equal(result.status, "reproducible");
  assert.equal(result.startupCommand, "node src/server.mjs");
  assert.equal(result.declaredEngine, ">=22");
  assert.deepEqual(result.productionDependencies, ["ajv", "ajv-formats", "canonicalize", "jose"]);
});

test("Phase 21.2: createDeploymentConfig rejects co-located UEP_BACKUP_DIR and enforces production requirements", () => {
  assert.throws(
    () =>
      createDeploymentConfig({
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "8080",
        DATABASE_PATH: "/var/lib/uep/uep.sqlite",
        UEP_BACKUP_DIR: "/var/lib/uep",
        OIDC_ISSUER: "https://idp.omnied.org",
        OIDC_AUDIENCE: "uep-api",
        OIDC_JWKS_URI: "https://idp.omnied.org/.well-known/jwks.json"
      }),
    /must not be co-located/
  );
});

test("Phase 21.2: database lifecycle enforces 0700 directory and 0600 SQLite file permissions in production", async () => {
  const root = join(tmpdir(), `uep-perm-${Date.now()}-${process.pid}`);
  const secureDir = join(root, "secure-data");
  mkdirSync(secureDir, { recursive: true, mode: 0o700 });
  chmodSync(secureDir, 0o700);

  const dbPath = join(secureDir, "uep.sqlite");
  const lifecycle = createDatabaseLifecycle({
    env: {
      NODE_ENV: "production",
      DATABASE_PATH: dbPath
    },
    migrations: SQLITE_MIGRATIONS
  });

  try {
    await lifecycle.start();
    const fileMode = statSync(dbPath).mode & 0o777;
    assert.equal(fileMode, 0o600);
    await lifecycle.close();

    // Now widen directory permissions to 0755 and verify production startup fails closed
    chmodSync(secureDir, 0o755);
    const insecureLifecycle = createDatabaseLifecycle({
      env: {
        NODE_ENV: "production",
        DATABASE_PATH: dbPath
      },
      migrations: SQLITE_MIGRATIONS
    });
    await assert.rejects(() => insecureLifecycle.start(), /directory permissions are too permissive/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Phase 21.4: recovery-exercise script executes full backup, quarantine, restore, trust validation, and RPO/RTO check", () => {
  const result = spawnSync(process.execPath, ["scripts/recovery-exercise.mjs"], {
    encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.status, "PASS");
  assert.equal(parsed.postRestoreHealth, "healthy");
  assert.ok(parsed.activeTrustAnchors >= 1);
  assert.equal(typeof parsed.rtoMs, "number");
});
