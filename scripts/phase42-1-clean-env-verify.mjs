import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { verifyDeploymentReproducibility } from "../src/runtime/deployment-assurance.mjs";
import { createDeploymentConfig } from "../src/runtime/production-config.mjs";

function parseArgs(argv) {
  const args = { repoRoot: process.cwd(), outDir: null, keepStaging: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--out-dir" && argv[i + 1]) { args.outDir = path.resolve(argv[i + 1]); i += 1; }
    else if (token === "--repo-root" && argv[i + 1]) { args.repoRoot = path.resolve(argv[i + 1]); i += 1; }
    else if (token === "--keep-staging") { args.keepStaging = true; }
  }
  return args;
}

function assertFailClosed(label, fn) {
  let threw = false;
  let errorMessage = null;
  try { fn(); } catch (err) { threw = true; errorMessage = err instanceof Error ? err.message : String(err); }
  return { check: label, passed: threw, errorMessage };
}

function stagePackagedFiles(repoRoot, stagingDir) {
  fs.mkdirSync(stagingDir, { recursive: true });
  const copyTargets = ["package.json", "package-lock.json", "src", "scripts", "schemas", "docs/operations"];
  for (const rel of copyTargets) {
    const srcPath = path.join(repoRoot, rel);
    if (!fs.existsSync(srcPath)) throw new Error("Missing required packaged path: " + rel);
    const dstPath = path.join(stagingDir, rel);
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.cpSync(srcPath, dstPath, { recursive: true });
  }
}

export function runPhase42Point1Verification(options = {}) {
  const executedAt = new Date().toISOString();
  const repoRoot = path.resolve(options.repoRoot ?? process.cwd());
  const outDir = options.outDir ? path.resolve(options.outDir) : fs.mkdtempSync(path.join(os.tmpdir(), "omnied-phase42-1-report-"));
  const stagingDir = options.stagingDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "omnied-phase42-1-clean-"));
  const runNpmCi = options.runNpmCi !== false;
  fs.mkdirSync(outDir, { recursive: true });
  const reproducibility = verifyDeploymentReproducibility({ rootDir: repoRoot });
  stagePackagedFiles(repoRoot, stagingDir);
  let npmCiResult = { executed: false, exitCode: null, ok: true, note: "Skipped in unit test mode (linked repo node_modules)" }; if (!runNpmCi) { fs.symlinkSync(path.join(repoRoot, "node_modules"), path.join(stagingDir, "node_modules"), "dir"); }
  if (runNpmCi) {
    const ci = spawnSync("npm", ["ci", "--omit=dev", "--no-audit", "--no-fund"], { cwd: stagingDir, encoding: "utf8", env: { ...process.env, NODE_ENV: "production" } });
    npmCiResult = { executed: true, exitCode: ci.status, ok: ci.status === 0, stderrTail: (ci.stderr || "").trim().slice(-500) };
    if (ci.status !== 0) throw new Error("Clean npm ci --omit=dev failed with exit code " + ci.status);
  }
  const safeDbPath = path.join(stagingDir, "var/db/omnied.sqlite");
  const safeBackupDir = path.join(stagingDir, "var/backups");
  fs.mkdirSync(path.dirname(safeDbPath), { recursive: true });
  fs.mkdirSync(safeBackupDir, { recursive: true });
  const baseEnv = { NODE_ENV: "production", HOST: "127.0.0.1", PORT: "8443", OIDC_ISSUER: "https://idp.example.edu", OIDC_AUDIENCE: "omnied-api", OIDC_JWKS_URI: "https://idp.example.edu/.well-known/jwks.json" };
  const configFailClosedChecks = [
    assertFailClosed("rejects missing production DATABASE_PATH", () => createDeploymentConfig(baseEnv, { cwd: stagingDir })),
    assertFailClosed("rejects non-HTTPS OIDC issuer in production", () => createDeploymentConfig({ ...baseEnv, DATABASE_PATH: safeDbPath, OIDC_ISSUER: "http://idp.example.edu" }, { cwd: stagingDir })),
    assertFailClosed("rejects co-located UEP_BACKUP_DIR", () => createDeploymentConfig({ ...baseEnv, DATABASE_PATH: safeDbPath, UEP_BACKUP_DIR: path.dirname(safeDbPath) }, { cwd: stagingDir })),
    assertFailClosed("rejects prohibited secret environment variable", () => createDeploymentConfig({ ...baseEnv, DATABASE_PATH: safeDbPath, UEP_BACKUP_DIR: safeBackupDir, JWT_SECRET: "disallowed-secret-env-var" }, { cwd: stagingDir }))
  ];
  if (!configFailClosedChecks.every((c) => c.passed)) throw new Error("One or more production fail-closed configuration checks did not throw");
  const smokeProc = spawnSync(process.execPath, [path.join(stagingDir, "scripts/deployment-smoke-test.mjs")], { cwd: stagingDir, encoding: "utf8", env: { ...process.env, UEP_DATA_DIR: path.join(stagingDir, "var/smoke-data"), UEP_BACKUP_DIR: path.join(stagingDir, "var/smoke-backups") } });
  let smokeJson = null;
  try { const rawOut = (smokeProc.stdout || "").trim(); const startIdx = rawOut.indexOf("{"); const endIdx = rawOut.lastIndexOf("}"); if (startIdx !== -1 && endIdx > startIdx) smokeJson = JSON.parse(rawOut.slice(startIdx, endIdx + 1)); } catch { smokeJson = null; }
  if (smokeProc.status !== 0) throw new Error("Smoke test in clean staging failed with exit code " + smokeProc.status);
  const report = {
    phase: "42.1",
    title: "Clean-Environment Deployment Verification",
    executedAt,
    nodeVersion: process.version,
    validationState: "ENGINEERING_AND_SIMULATION_VERIFIED",
    independentInstitutionalAcceptance: "PENDING_INDEPENDENT_EVIDENCE",
    automatedChecks: { reproducibility, npmCi: npmCiResult, configFailClosedChecks, smokeTest: { exitCode: smokeProc.status, parsedResult: smokeJson } },
    pendingExternalEnvironmentEvidence: [
      "Live external host deployment outside local development machine",
      "Real external institutional OIDC Identity Provider (IdP) token & JWKS exchange",
      "Live external SIS endpoint exchange (uep.sis.educational-record.v1)",
      "Physical Android Keystore and Desktop hardware-backed offline validation",
      "Independent institutional sign-off attestation (phase25-verify-signoff)"
    ]
  };
  const jsonReportPath = path.join(outDir, "phase42-1-clean-env-report.json");
  const mdReportPath = path.join(outDir, "PHASE42_1_CLEAN_ENV_EVIDENCE.md");
  fs.writeFileSync(jsonReportPath, JSON.stringify(report, null, 2) + String.fromCharCode(10), "utf8");
  const sep = String.fromCharCode(10);
  const mdContent = [
    "# Phase 42.1 — Clean-Environment Deployment Verification Evidence",
    "",
    "- **Executed At:** " + report.executedAt,
    "- **Node Version:** " + report.nodeVersion,
    "- **Validation State:** `" + report.validationState + "`",
    "- **Independent Institutional Acceptance:** `" + report.independentInstitutionalAcceptance + "`",
    "",
    "## Automated Environment Checks",
    "",
    "- **Packaging & Reproducibility:** `" + reproducibility.status + "` (startup: `" + reproducibility.startupCommand + "`, engine: `" + reproducibility.declaredEngine + "`)",
    "- **Clean Lockfile Install (`npm ci --omit=dev`):** `" + (npmCiResult.ok ? "PASS" : "SKIPPED/FAIL") + "` (exit code: `" + npmCiResult.exitCode + "`)",
    "- **Production Config Fail-Closed Checks:** `" + configFailClosedChecks.length + "/" + configFailClosedChecks.length + "` passed",
    "- **Runtime Smoke Test (`scripts/deployment-smoke-test.mjs`):** exit code `" + smokeProc.status + "`, status `" + (smokeJson?.status ?? "unknown") + "`",
    "",
    "## Explicit Boundary: Pending Real-World External Institutional Evidence",
    "",
    "A successful clean staging install and smoke test **does not** establish independent institutional deployment or external sign-off. The following remain pending real-world institutional validation:",
    "",
    ...report.pendingExternalEnvironmentEvidence.map((item) => "- " + item)
  ].join(sep) + sep;
  fs.writeFileSync(mdReportPath, mdContent, "utf8");
  if (!options.keepStaging) fs.rmSync(stagingDir, { recursive: true, force: true });
  return { status: "PASS", outDir, jsonReportPath, mdReportPath, report };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isDirectRun) {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    const result = runPhase42Point1Verification(parsed);
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ status: "FAIL", error: err instanceof Error ? err.message : String(err) }, null, 2));
    process.exitCode = 1;
  }
}
