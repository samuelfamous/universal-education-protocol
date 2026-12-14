#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  PHASE42_VALIDATION_STATES,
  evaluatePhase42RealWorldValidation,
} from "../src/pilot/phase42-real-world-validation.mjs";

const startedAt = Date.now();
const p41 = spawnSync(process.execPath, ["scripts/phase41-institutional-validation.mjs"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
});
if (p41.status !== 0) {
  console.error(JSON.stringify({ status: "FAIL", step: "phase41-baseline", error: p41.stderr || p41.stdout }, null, 2));
  process.exit(1);
}

const evaluation = evaluatePhase42RealWorldValidation();
if (evaluation.validationState !== PHASE42_VALIDATION_STATES.ENGINEERING_AND_SIMULATION_VERIFIED) {
  console.error(JSON.stringify({ status: "FAIL", error: "Unexpected Phase 42 baseline state", evaluation }, null, 2));
  process.exit(1);
}

console.log(JSON.stringify({
  status: "PASS",
  phase: "Phase 42 — OmniEd Independent Deployment and Real-World Validation",
  currentValidationState: evaluation.validationState,
  phase41BaselineClassification: evaluation.phase41BaselineClassification,
  remainingExternalEvidencePillars: evaluation.evidenceGaps.length,
  evidenceGaps: evaluation.evidenceGaps,
  durationMs: Date.now() - startedAt,
}, null, 2));
