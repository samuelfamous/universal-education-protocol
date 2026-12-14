#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyDeploymentReproducibility } from "../src/runtime/deployment-assurance.mjs";
import { createServerRuntime } from "../src/runtime/server-runtime.mjs";
import {
  SIS_INTEGRATION_CONTRACT_VERSION,
  translateSisPayloadToOmniEdEnvelope,
} from "../src/pilot/phase24-sis-adapter.mjs";

function validateCanonicalSisEventEnvelope(payload, digest) {
  const errors = [];
  if (!payload || typeof payload !== "object") errors.push("payload must be an object");
  if (!payload.tenantId || typeof payload.tenantId !== "string") errors.push("missing tenantId");
  if (!payload.institutionId || typeof payload.institutionId !== "string") errors.push("missing institutionId");
  if (!payload.recordId || typeof payload.recordId !== "string") errors.push("missing recordId");
  if (!payload.learnerPseudonym || typeof payload.learnerPseudonym !== "string") errors.push("missing learnerPseudonym");
  if (!payload.issuedAt || Number.isNaN(Date.parse(payload.issuedAt))) errors.push("invalid issuedAt timestamp");
  if (!payload.lawfulBasisRef || typeof payload.lawfulBasisRef !== "string") errors.push("missing lawfulBasisRef");
  if (!payload.provenance?.sisSystemId || !payload.provenance?.extractionId) {
    errors.push("missing provenance.sisSystemId or provenance.extractionId");
  }
  if (!/^[a-f0-9]{64}$/.test(String(digest ?? ""))) {
    errors.push("digest must be a 64-char hex SHA-256 string");
  }
  return { valid: errors.length === 0, errors };
}

const DISALLOWED_ENDPOINT_PATTERNS = [
  "example.com",
  "example.edu",
  "example.org",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "placeholder",
  "changeme",
  "tbd",
];

function assertNonPlaceholderHttpsEndpoint(urlValue, fieldName) {
  const trimmed = String(urlValue ?? "").trim();
  if (!trimmed.startsWith("https://")) {
    throw new Error(`${fieldName} must start with https:// (received: ${trimmed})`);
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${fieldName} is not a valid URL (received: ${trimmed})`);
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".")) {
    throw new Error(`${fieldName} must use a fully qualified public hostname (received: ${host})`);
  }
  for (const pattern of DISALLOWED_ENDPOINT_PATTERNS) {
    if (host === pattern || host.endsWith(`.${pattern}`) || host.includes(pattern)) {
      throw new Error(`${fieldName} contains disallowed placeholder/local host pattern "${pattern}": ${host}`);
    }
  }
}

export function verifyPartnerIntakeBundleArtifacts(intakeResult, expected) {
  if (!intakeResult || intakeResult.status !== "GENERATED" || !intakeResult.files) {
    throw new Error("Partner intake result missing GENERATED status or files map");
  }

  const { institutionId, tenantId } = expected;
  const requiredKeys = [
    "checklistPath",
    "samplePayloadPath",
    "integrationConfigPath",
    "signoffTemplatePath",
  ];
  for (const key of requiredKeys) {
    const filePath = intakeResult.files[key];
    if (!filePath || !existsSync(filePath) || !statSync(filePath).isFile()) {
      throw new Error(`Missing required onboarding artifact: ${key} (${filePath})`);
    }
  }

  // 1. Verify onboarding-checklist.md
  const checklist = readFileSync(intakeResult.files.checklistPath, "utf8");
  if (checklist.trim().length < 200) {
    throw new Error("onboarding-checklist.md is unexpectedly short or empty");
  }
  if (!checklist.includes(institutionId) || !checklist.includes(tenantId)) {
    throw new Error("onboarding-checklist.md does not bind expected institutionId and tenantId");
  }

  // 2. Verify sample-sis-payload.json against canonical adapter AND canonical event schema
  const sampleDoc = JSON.parse(readFileSync(intakeResult.files.samplePayloadPath, "utf8"));
  const payload = sampleDoc?.payload;
  if (!payload || typeof payload !== "object") {
    throw new Error("sample-sis-payload.json missing payload object");
  }
  if (payload.contractVersion !== SIS_INTEGRATION_CONTRACT_VERSION) {
    throw new Error(`Unexpected SIS contract version: ${payload.contractVersion}`);
  }
  if (payload.institutionId !== institutionId || payload.tenantId !== tenantId) {
    throw new Error("sample-sis-payload.json institutionId or tenantId mismatch");
  }
  const recomputedEnvelope = translateSisPayloadToOmniEdEnvelope(payload, {
    receivedAt: payload.issuedAt,
  });
  if (sampleDoc.expectedCanonicalDigest !== recomputedEnvelope.digest) {
    throw new Error("sample-sis-payload.json canonical digest mismatch");
  }
  const schemaValidation = validateCanonicalSisEventEnvelope(payload, recomputedEnvelope.digest);
  if (!schemaValidation.valid) {
    throw new Error(
      `sample-sis-payload.json failed canonical event envelope schema validation: ${JSON.stringify(schemaValidation.errors)}`
    );
  }

  // 3. Verify external-integration-config.json and reject placeholders/unsafe endpoints
  const integrationConfig = JSON.parse(
    readFileSync(intakeResult.files.integrationConfigPath, "utf8")
  );
  if (
    integrationConfig.institutionId !== institutionId ||
    integrationConfig.tenantId !== tenantId ||
    integrationConfig.contractVersion !== SIS_INTEGRATION_CONTRACT_VERSION
  ) {
    throw new Error("external-integration-config.json tenant, institution, or contract mismatch");
  }
  assertNonPlaceholderHttpsEndpoint(integrationConfig.oidcIssuer, "oidcIssuer");
  assertNonPlaceholderHttpsEndpoint(integrationConfig.sisEndpointUrl, "sisEndpointUrl");
  if (!String(integrationConfig.oidcSubject ?? "").trim()) {
    throw new Error("external-integration-config.json missing oidcSubject");
  }

  // 4. Verify independent-signoff-template.json stays fail-closed until externally signed
  const signoffTemplate = JSON.parse(
    readFileSync(intakeResult.files.signoffTemplatePath, "utf8")
  );
  if (signoffTemplate.independentInstitutionId !== institutionId) {
    throw new Error("independent-signoff-template.json independentInstitutionId mismatch");
  }
  if (signoffTemplate.currentEvaluation?.status !== "PENDING_INDEPENDENT_EVIDENCE") {
    throw new Error(
      `independent-signoff-template.json must initialize in PENDING_INDEPENDENT_EVIDENCE (got: ${signoffTemplate.currentEvaluation?.status})`
    );
  }

  return Object.freeze({
    verifiedArtifacts: 4,
    canonicalDigest: recomputedEnvelope.digest,
    schemaValidated: true,
    independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
  });
}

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
  let rejectedMissingConfig = false;
  try {
    createServerRuntime({ env: { NODE_ENV: "production" } });
  } catch {
    rejectedMissingConfig = true;
  }
  if (!rejectedMissingConfig) {
    throw new Error("Production runtime failed to reject empty production environment");
  }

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

export function runIndependentInstitutionalDeploymentGate() {
  const startedAt = Date.now();
  const checkResult = spawnSync(process.execPath, ["scripts/phase25-deployment-check.mjs"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (checkResult.status !== 0) {
    throw new Error(`Gate "independent-institutional-deployment" failed (exit ${checkResult.status}): ${checkResult.stderr || checkResult.stdout}`);
  }
  const parsedCheck = JSON.parse(checkResult.stdout);
  if (
    parsedCheck.status !== "PASS" ||
    parsedCheck.integrationReady !== true ||
    parsedCheck.securityPassed !== true
  ) {
    throw new Error("Phase 25 deployment check did not pass integration and security readiness");
  }

  const tempOut = mkdtempSync(join(tmpdir(), "uep-p25-gate-"));
  const expectedInstitutionId = "inst-release-gate-p25";
  const expectedTenantId = "tenant-release-gate-p25";
  let artifactVerification;
  try {
    const intakeResult = spawnSync(
      process.execPath,
      [
        "scripts/phase25-partner-intake.mjs",
        "--non-interactive",
        "--institution-id",
        expectedInstitutionId,
        "--tenant-id",
        expectedTenantId,
        "--out-dir",
        tempOut
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"]
      }
    );
    if (intakeResult.status !== 0) {
      throw new Error(`Gate "independent-institutional-deployment" intake failed (exit ${intakeResult.status}): ${intakeResult.stderr || intakeResult.stdout}`);
    }
    const parsedIntake = JSON.parse(intakeResult.stdout);
    artifactVerification = verifyPartnerIntakeBundleArtifacts(parsedIntake, {
      institutionId: expectedInstitutionId,
      tenantId: expectedTenantId,
    });
  } finally {
    rmSync(tempOut, { recursive: true, force: true });
  }

  return {
    name: "independent-institutional-deployment",
    status: "pass",
    independentAcceptanceStatus: artifactVerification.independentAcceptanceStatus,
    verifiedArtifacts: artifactVerification.verifiedArtifacts,
    schemaValidated: artifactVerification.schemaValidated,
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
  const independentGate = runIndependentInstitutionalDeploymentGate();
  gates.push(independentGate);
  gates.push(
    runCommandGate("full-unit-and-integration-suite", process.execPath, [
      "--test"
    ])
  );

  const report = {
    status: "PASS",
    releaseClassification: "ENGINEERING_VALIDATION_PASSED_PENDING_SIGNED_EVIDENCE",
    evidenceTrustStatus: process.env.PHASE42_EVIDENCE_TRUST_STORE ? "TRUST_STORE_CONFIGURED_NOT_INSTITUTIONALLY_ACCEPTED" : "TRUST_STORE_NOT_CONFIGURED",
    independentAcceptanceStatus: independentGate.independentAcceptanceStatus,
    evaluatedAt: new Date().toISOString(),
    totalDurationMs: Date.now() - startedAt,
    gates
  };

  console.log(JSON.stringify(report, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(JSON.stringify({ status: "FAIL", evaluatedAt: new Date().toISOString(), error: error?.message ?? String(error) }, null, 2));
    process.exit(1);
  });
}
