#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { runIndependentInstitutionalDeploymentGate } from "./release-gate.mjs";
import {
  PHASE41_READINESS_TIERS,
  evaluatePhase41InstitutionalDeployment,
} from "../src/pilot/phase41-institutional-deployment-layer.mjs";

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

  steps.push(runStep("41.1-15-domain-moc-and-maturity-ledger", ["scripts/phase41-readiness-gate.mjs"]));
  steps.push(runStep("41.1-to-41.3-verification-tests", ["--test", "tests/phase41/*.test.mjs"]));
  steps.push(runStep("deployment-smoke-test", ["scripts/deployment-smoke-test.mjs"]));
  steps.push(runStep("backup-quarantine-and-recovery-drill", ["scripts/recovery-exercise.mjs"]));

  const partnerGate = runIndependentInstitutionalDeploymentGate();
  steps.push({
    name: "41.3-independent-institutional-intake-bundle",
    status: "PASS",
    verifiedArtifacts: partnerGate.verifiedArtifacts,
    independentAcceptanceStatus: partnerGate.independentAcceptanceStatus,
    durationMs: partnerGate.durationMs,
  });

  const baselineTierEvaluation = evaluatePhase41InstitutionalDeployment({
    invariants: {
      offlineAuthorityPreserved: true,
      safeguardingPreemptionEnforced: true,
      piiRedactionEnforced: true,
    },
  });

  if (baselineTierEvaluation.classification !== PHASE41_READINESS_TIERS.ENGINEERING_READINESS_VERIFIED) {
    throw new Error(`Expected honest baseline classification ENGINEERING_READINESS_VERIFIED, got ${baselineTierEvaluation.classification}`);
  }

  console.log(JSON.stringify({
    status: "PASS",
    phase: "Phase 41.3 — Institutional Deployment and Operational Acceptance",
    baselineClassification: baselineTierEvaluation.classification,
    independentAcceptanceStatus: partnerGate.independentAcceptanceStatus,
    domainSummary: baselineTierEvaluation.domainSummary,
    totalDurationMs: Date.now() - startedAt,
    steps,
  }, null, 2));
}

main().catch((err) => {
  console.error(JSON.stringify({ status: "FAIL", error: err?.message ?? String(err) }, null, 2));
  process.exit(1);
});
