#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { verifyDeploymentReproducibility } from "../src/runtime/deployment-assurance.mjs";
import { createServerRuntime } from "../src/runtime/server-runtime.mjs";

function runCommandGate(name, command, args) {
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  const durationMs = Date.now() - startedAt;
  if (result.status !== 0) {
    throw new Error(`Gate "${name}" failed (exit ${result.status}): ${result.stderr || result.stdout}`);
  }
  return { name, status: "pass", durationMs };
}

async function runProductionBoundaryGate() {
  const startedAt = Date.now();
  // 1. Missing required production configuration must fail before opening resources
  let rejectedMissingConfig = false;
  try {
    createServerRuntime({ env: { NODE_ENV: "production" } });
  } catch {
    rejectedMissingConfig = true;
  }
  if (!rejectedMissingConfig) {
    throw new Error("Production runtime failed to reject empty production environment");
  }

  // 2. Prohibited secret variables must fail before opening resources
  let rejectedSecretEnv = false;
  try {
    createServerRuntime({
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "8080",
        DATABASE_PATH: "/tmp/uep-gate-unused.sqlite",
        OIDC_ISSUER: "https://idp.omnied.org",
        OIDC_AUDIENCE: "uep-api",
        OIDC_JWKS_URI: "https://idp.omnied.org/.well-known/jwks.json",
        JWT_SECRET: "forbidden-secret"
      }
    });
  } catch {
    rejectedSecretEnv = true;
  }
  if (!rejectedSecretEnv) {
    throw new Error("Production runtime failed to reject prohibited JWT_SECRET");
  }

  return {
    name: "production-configuration-boundary",
    status: "pass",
    durationMs: Date.now() - startedAt
  };
}

async function main() {
  const startedAt = Date.now();
  const gates = [];

  const packaging = verifyDeploymentReproducibility();
  gates.push({
    name: "reproducible-deployment-packaging",
    status: "pass",
    nodeVersion: packaging.nodeVersion,
    lockfileVersion: packaging.lockfileVersion
  });

  gates.push(await runProductionBoundaryGate());
  gates.push(
    runCommandGate("security-and-provenance-boundaries", process.execPath, [
      "--test",
      "tests/security/*.test.mjs",
      "tests/runtime/production-config.test.mjs",
      "tests/runtime/http-operational-diagnostics.test.mjs"
    ])
  );
  gates.push(
    runCommandGate("protocol-conformance", process.execPath, [
      "--test",
      "tests/protocol/*.test.mjs"
    ])
  );
  gates.push(
    runCommandGate("recovery-exercise-drill", process.execPath, [
      "scripts/recovery-exercise.mjs"
    ])
  );
  gates.push(
    runCommandGate("institutional-pilot-readiness", process.execPath, [
      "scripts/pilot-readiness-gate.mjs"
    ])
  );
  gates.push(
    runCommandGate("full-unit-and-integration-suite", process.execPath, [
      "--test"
    ])
  );

  const report = {
    status: "PASS",
    evaluatedAt: new Date().toISOString(),
    totalDurationMs: Date.now() - startedAt,
    gates
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(JSON.stringify({ status: "FAIL", evaluatedAt: new Date().toISOString(), error: error?.message ?? String(error) }, null, 2));
  process.exit(1);
});
