#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { runIndependentInstitutionalDeploymentGate } from "./release-gate.mjs";

function runStep(name, args) {
  const startedAt = Date.now();
  const res = spawnSync(process.execPath, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (res.status !== 0) {
    throw new Error(`Phase 41 gate "${name}" failed (exit ${res.status}): ${res.stderr || res.stdout}`);
  }
  return { name, status: "PASS", durationMs: Date.now() - startedAt };
}

async function main() {
  const startedAt = Date.now();
  const steps = [];

  steps.push(runStep("15-domain-moc-and-maturity-ledger", ["scripts/phase41-readiness-gate.mjs"]));
  steps.push(runStep("phase41-verification-tests", ["--test", "tests/phase41/*.test.mjs"]));
  steps.push(runStep("deployment-smoke-test", ["scripts/deployment-smoke-test.mjs"]));
  steps.push(runStep("backup-quarantine-and-recovery-drill", ["scripts/recovery-exercise.mjs"]));

  const partnerGate = runIndependentInstitutionalDeploymentGate();
  steps.push({
    name: "independent-institutional-intake-bundle",
    status: "PASS",
    verifiedArtifacts: partnerGate.verifiedArtifacts,
    independentAcceptanceStatus: partnerGate.independentAcceptanceStatus,
    durationMs: partnerGate.durationMs,
  });

  console.log(JSON.stringify({
    status: "PASS",
    phase: "Phase 41 — OmniEd Production Readiness and Institutional Validation",
    releaseClassification: "OPERATIONAL_PLATFORM_VERIFIED",
    independentAcceptanceStatus: partnerGate.independentAcceptanceStatus,
    totalDurationMs: Date.now() - startedAt,
    steps,
  }, null, 2));
}

main().catch((err) => {
  console.error(JSON.stringify({ status: "FAIL", error: err?.message ?? String(err) }, null, 2));
  process.exit(1);
});
