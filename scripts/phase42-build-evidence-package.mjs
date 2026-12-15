#!/usr/bin/env node
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { verifyDeploymentReproducibility } from "../src/runtime/deployment-assurance.mjs";
import { evaluatePhase42RealWorldValidation } from "../src/pilot/phase42-real-world-validation.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--out-dir") args.outDir = argv[++i];
    else if (argv[i] === "--institution-id") args.institutionId = argv[++i];
    else if (argv[i] === "--tenant-id") args.tenantId = argv[++i];
  }
  return args;
}

function sha256File(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function getHeadCommit() {
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown";
  }
}

const args = parseArgs(process.argv.slice(2));
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = resolve(args.outDir ?? join("evidence", `phase42-package-${stamp}`));
const institutionId = String(args.institutionId ?? "<external-institution-id>").trim();
const tenantId = String(args.tenantId ?? "<external-tenant-id>").trim();

mkdirSync(outDir, { recursive: true });

const repoCheck = verifyDeploymentReproducibility();
const baselineEval = evaluatePhase42RealWorldValidation();
const headCommit = getHeadCommit();

const runbookSource = resolve("docs/acceptance/PHASE42_REAL_WORLD_VALIDATION_RUNBOOK.md");
if (existsSync(runbookSource)) {
  copyFileSync(runbookSource, join(outDir, basename(runbookSource)));
}

const cleanInstallTemplate = {
  evidenceClassification: "TEMPLATE_ONLY_NOT_EXECUTED_EVIDENCE",
  acceptanceEligible: false,
  schemaVersion: "phase42-evidence-v1",
  institutionId,
  tenantId,
  status: "PENDING_CLEAN_INSTALL_EXECUTION",
  fromDocumentedRunbook: false,
  devShortcutsDisabled: false,
  productionEnvVerified: false,
  sqlitePermissionsVerified: false,
  backupDirIsolated: false,
  notes: "Populate after running scripts/phase42-clean-install-runner.mjs on target institutional host.",
};

const liveIntegrationTemplate = {
  evidenceClassification: "TEMPLATE_ONLY_NOT_EXECUTED_EVIDENCE",
  acceptanceEligible: false,
  schemaVersion: "phase42-evidence-v1",
  institutionId,
  tenantId,
  status: "PENDING_EXTERNAL_INTEGRATION",
  oidcIssuer: "",
  sisEndpointUrl: "",
  oidcTokenExchangeVerified: false,
  liveRecordExchangeVerified: false,
  zeroUnapprovedPiiLeakage: false,
};

const deviceHardwareTemplate = {
  evidenceClassification: "TEMPLATE_ONLY_NOT_EXECUTED_EVIDENCE",
  acceptanceEligible: false,
  schemaVersion: "phase42-evidence-v1",
  institutionId,
  tenantId,
  status: "PENDING_PHYSICAL_DEVICE_EVIDENCE",
  android: {
    hardwareKeystoreVerified: false,
    isEmulatorOrSimulated: true,
    offlineKeyRecoveryVerified: false,
    deviceModel: "",
    osVersion: "",
  },
  desktop: {
    nativeKeyStorageVerified: false,
    isSimulatedBridge: true,
    offlineKeyRecoveryVerified: false,
    platform: "",
  },
};

const institutionalJourneyTemplate = {
  evidenceClassification: "TEMPLATE_ONLY_NOT_EXECUTED_EVIDENCE",
  acceptanceEligible: false,
  schemaVersion: "phase42-evidence-v1",
  institutionId,
  tenantId,
  status: "PENDING_15_DOMAIN_INSTITUTIONAL_JOURNEY",
  all15DomainsExercised: false,
  sharedAuthorityVerified: false,
  reportingReconciled: false,
  domains: [
    "OM-D01", "OM-D02", "OM-D03", "OM-D04", "OM-D05",
    "OM-D06", "OM-D07", "OM-D08", "OM-D09", "OM-D10",
    "OM-D11", "OM-D12", "OM-D13", "OM-D14", "OM-D15"
  ],
};

const resilienceAndSignoffTemplate = {
  evidenceClassification: "TEMPLATE_ONLY_NOT_EXECUTED_EVIDENCE",
  acceptanceEligible: false,
  schemaVersion: "phase42-evidence-v1",
  institutionId,
  tenantId,
  resilienceDrills: {
    backupAndRestoreVerified: false,
    schemaUpgradeAndRollbackVerified: false,
    incidentContainmentDrillPassed: false,
    monitoringAlertsVerified: false,
  },
  lowDataSafeguarding: {
    disconnectedCaptureVerified: false,
    meteredBandwidthDeferralVerified: false,
    safeguardingPriorityPreemptionVerified: false,
    blockedOfflineCustodyRelease: false,
    reconciledAfterReconnect: false,
  },
  independentAcceptance: {
    status: "PENDING_INDEPENDENT_EVIDENCE",
    approved: false,
    attestedBy: "",
    attestationRole: "",
    signoffDigest: "",
  },
};

const writtenFiles = {
  "clean-install-evidence.json": cleanInstallTemplate,
  "live-integration-evidence.json": liveIntegrationTemplate,
  "device-hardware-evidence.json": deviceHardwareTemplate,
  "institutional-journey-evidence.json": institutionalJourneyTemplate,
  "resilience-and-signoff-evidence.json": resilienceAndSignoffTemplate,
};

const artifacts = [];
for (const [name, payload] of Object.entries(writtenFiles)) {
  const target = join(outDir, name);
  writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  artifacts.push({ file: name, sha256: sha256File(target) });
}
if (existsSync(runbookSource)) {
  const runbookDest = join(outDir, basename(runbookSource));
  artifacts.push({ file: basename(runbookSource), sha256: sha256File(runbookDest) });
}

const manifest = {
  packageClassification: "GENERATED_TEMPLATES_NOT_VERIFIED_EVIDENCE",
  acceptanceEligible: false,
  packageId: `phase42-evidence-${stamp}`,
  createdAt: new Date().toISOString(),
  gitCommit: headCommit,
  nodeVersion: process.version,
  packageNodeVersion: repoCheck.nodeVersion,
  baselineValidationState: baselineEval.validationState,
  baselinePhase41Classification: baselineEval.phase41BaselineClassification,
  institutionId,
  tenantId,
  artifacts,
};
writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
  status: "GENERATED_NOT_VERIFIED",
  packageClassification: "GENERATED_TEMPLATES_NOT_VERIFIED_EVIDENCE",
  acceptanceEligible: false,
  packageDir: outDir,
  manifest,
}, null, 2));
