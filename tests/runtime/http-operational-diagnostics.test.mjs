import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";
import { createAssuredSqliteBackup } from "../../src/persistence/database-backup-assurance.mjs";
import { createHttpApplication } from "../../src/runtime/http-application.mjs";
import { createRuntimeConfig } from "../../src/runtime/runtime-config.mjs";

function invokeRoute(handler, { method = "GET", url = "/health/ready" } = {}) {
  return new Promise((resolve, reject) => {
    let statusCode = 200;
    let headers = {};
    const chunks = [];
    const req = {
      method,
      url,
      headers: {},
      resume() {},
      destroy() {}
    };
    const res = {
      headersSent: false,
      writableEnded: false,
      writeHead(code, hdrs) {
        statusCode = code;
        headers = hdrs;
        this.headersSent = true;
      },
      end(body) {
        if (body !== undefined) {
          chunks.push(Buffer.isBuffer(body) ? body : Buffer.from(String(body)));
        }
        this.writableEnded = true;
        resolve({
          statusCode,
          headers,
          body: JSON.parse(Buffer.concat(chunks).toString("utf8"))
        });
      }
    };
    Promise.resolve(handler(req, res)).catch(reject);
  });
}

test("GET /health/ready redacts sensitive values returned by operationalMonitor and fails closed when critical", async () => {
  const config = createRuntimeConfig({ NODE_ENV: "test" });
  const leakyMonitor = {
    collectDiagnostics() {
      return {
        status: "critical",
        healthy: false,
        checkedAt: "2026-12-11T10:00:00.000Z",
        components: {
          database: {
            status: "critical",
            healthy: false,
            reason: "Failed connecting with Bearer secret-token-123 and https://admin:supersecret@db.internal:5432/uep?apiKey=xyz"
          },
          apiToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"
        }
      };
    }
  };

  const app = createHttpApplication({
    config,
    readinessCheck: () => ({ ready: true }),
    operationalMonitor: leakyMonitor
  });

  const response = await invokeRoute(app);
  const serialized = JSON.stringify(response.body);

  assert.equal(response.statusCode, 503);
  assert.equal(response.body.data.ready, false);
  assert.equal(response.body.data.operations.status, "critical");
  assert.equal(serialized.includes("secret-token-123"), false);
  assert.equal(serialized.includes("supersecret"), false);
  assert.equal(serialized.includes("apiKey=xyz"), false);
  assert.equal(serialized.includes("dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"), false);
  assert.equal(response.body.data.operations.components.apiToken, "[REDACTED]");
});

test("GET /health/ready fails closed if operationalMonitor.collectDiagnostics throws", async () => {
  const config = createRuntimeConfig({ NODE_ENV: "test" });
  const throwingMonitor = {
    collectDiagnostics() {
      throw new Error("boom with Bearer secret-abc");
    }
  };

  const app = createHttpApplication({
    config,
    readinessCheck: () => ({ ready: true }),
    operationalMonitor: throwingMonitor
  });

  const response = await invokeRoute(app);
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.data.ready, false);
  assert.equal(response.body.data.operations.status, "critical");
  assert.equal(response.body.data.operations.reason, "operational_diagnostics_unavailable");
});

test("createServerRuntime integrates operationalMonitorOptions and records sanitized startup failures", async () => {
  const root = join(tmpdir(), "uep-runtime-mon-" + Date.now());
  const liveDir = join(root, "live");
  const backupDir = join(root, "backups");
  mkdirSync(liveDir, { recursive: true });
  mkdirSync(backupDir, { recursive: true });

  const liveDbPath = join(liveDir, "uep.sqlite");
  let runtime = null;

  try {
    runtime = createServerRuntime({
      env: {
        NODE_ENV: "test",
        HOST: "127.0.0.1",
        PORT: "3000",
        DATABASE_PATH: liveDbPath
      },
      config: {
        ...createRuntimeConfig({ NODE_ENV: "test", HOST: "127.0.0.1", PORT: "3000" }),
        port: 0
      },
      operationalMonitorOptions: {
        backupDirectory: backupDir,
        warnFreeRatio: 0.0001,
        criticalFreeRatio: 0.00001
      }
    });

    await runtime.start();
    const db = runtime.getDatabase();
    createAssuredSqliteBackup(db, join(backupDir, "snap-1.sqlite"), {
      liveDatabasePath: liveDbPath
    });

    const diagnostics = runtime.getOperationalDiagnostics();
    assert.equal(diagnostics.components.database.healthy, true);
    assert.equal(diagnostics.components.backups.healthy, true);
    assert.equal(diagnostics.components.disk.healthy, true);

    const address = runtime.address;
    const res = await fetch(`http://127.0.0.1:${address.port}/health/ready`);
    const payload = await res.json();
    assert.equal(res.status, 503); // composition unconfigured keeps overall readiness false
    assert.equal(payload.data.operations.components.database.healthy, true);
    assert.equal(payload.data.operations.components.backups.verifiedBackupCount, 1);

    await runtime.stop();
    runtime = null;

    // Verify sanitized startup failure recording when composition throws
    const failingRuntime = createServerRuntime({
      env: {
        NODE_ENV: "test",
        HOST: "127.0.0.1",
        PORT: "3000",
        DATABASE_PATH: liveDbPath
      },
      config: {
        ...createRuntimeConfig({ NODE_ENV: "test", HOST: "127.0.0.1", PORT: "3000" }),
        port: 0
      },
      applicationCompositionOptions: () => {
        throw new Error("OIDC bootstrap failed with Bearer secret-startup-jwt and https://admin:topsecret@idp.internal/jwks");
      },
      operationalMonitorOptions: {
        backupDirectory: backupDir,
        warnFreeRatio: 0.0001,
        criticalFreeRatio: 0.00001
      }
    });

    await assert.rejects(() => failingRuntime.start(), /OIDC bootstrap failed/);
    const failedDiagnostics = failingRuntime.getOperationalDiagnostics();
    const serializedFailures = JSON.stringify(failedDiagnostics.components.startupFailures);
    assert.equal(failedDiagnostics.components.startupFailures.count, 1);
    assert.equal(serializedFailures.includes("secret-startup-jwt"), false);
    assert.equal(serializedFailures.includes("topsecret"), false);
  } finally {
    if (runtime !== null) {
      await runtime.stop();
    }
    rmSync(root, { recursive: true, force: true });
  }
});
