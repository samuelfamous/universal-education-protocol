#!/usr/bin/env node
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { verifyDeploymentReproducibility } from "../src/runtime/deployment-assurance.mjs";
import { PHASE42_VALIDATION_STATES, evaluatePhase42RealWorldValidation } from "../src/pilot/phase42-real-world-validation.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--package-dir") args.packageDir = argv[++i];
    else if (argv[i] === "--staging-dir") args.stagingDir = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const stagingDir = resolve(args.stagingDir ?? "/tmp/omnied-phase42-clean-install");
rmSync(stagingDir, { recursive: true, force: true });
mkdirSync(join(stagingDir, "data"), { recursive: true });
mkdirSync(join(stagingDir, "backups"), { recursive: true });

const repro = verifyDeploymentReproducibility();
const smoke = spawnSync(process.execPath, ["scripts/deployment-smoke-test.mjs"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    ...process.env,
    UEP_DATA_DIR: join(stagingDir, "data"),
    UEP_BACKUP_DIR: join(stagingDir, "backups"),
  },
});

if (smoke.status !== 0) {
  console.error(JSON.stringify({ status: "FAIL", step: "clean-install-smoke-test", error: smoke.stderr || smoke.stdout }, null, 2));
  process.exit(1);
}

const evalReport = evaluatePhase42RealWorldValidation({
  cleanInstall: {
    fromDocumentedRunbook: true,
    devShortcutsDisabled: false,
    productionEnvVerified: false,
  },
});

const runSummary = {
  executedAt: new Date().toISOString(),
  stagingDir,
  reproducibility: repro,
  smokeTestExitCode: smoke.status,
  validationState: evalReport.validationState,
  phase41BaselineClassification: evalReport.phase41BaselineClassification,
  remainingExternalEvidencePillars: evalReport.evidenceGaps.length,
};

let attachedReportPath = null;
if (args.packageDir) {
  const pkgDir = resolve(args.packageDir);
  if (!existsSync(pkgDir)) {
    console.error(`Package directory does not exist: ${pkgDir}`);
    process.exit(1);
  }
  attachedReportPath = join(pkgDir, "clean-install-execution.json");
  writeFileSync(attachedReportPath, `${JSON.stringify(runSummary, null, 2)}\n`, "utf8");

  const evidencePath = join(pkgDir, "clean-install-evidence.json");
  if (existsSync(evidencePath)) {
    const updated = JSON.parse(readFileSync(evidencePath, "utf8"));
    updated.status = "LOCAL_STAGING_SMOKE_RECORDED_AWAITING_PROD_HOST_EVIDENCE";
    updated.fromDocumentedRunbook = true;
    updated.stagingSmokeVerified = true;
    updated.stagingDigest = createHash("sha256").update(JSON.stringify(runSummary)).digest("hex");
    writeFileSync(evidencePath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  }
}

console.log(JSON.stringify({
  status: "PASS",
  expectedBaselineState: PHASE42_VALIDATION_STATES.ENGINEERING_AND_SIMULATION_VERIFIED,
  runSummary,
  attachedReportPath,
}, null, 2));
