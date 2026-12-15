
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  verifyDeploymentReproducibility,
} from "../src/runtime/deployment-assurance.mjs";

import {
  createServerRuntime,
} from "../src/runtime/server-runtime.mjs";

import {
  SIS_INTEGRATION_CONTRACT_VERSION,
  translateSisPayloadToOmniEdEnvelope,
} from "../src/pilot/phase24-sis-adapter.mjs";

const ROOT = process.cwd();

const PROCESS_TIMEOUT_MS = 180_000;
const FULL_TEST_TIMEOUT_MS = 300_000;
const PROCESS_OUTPUT_LIMIT_BYTES = 32 * 1024 * 1024;
const DIAGNOSTIC_OUTPUT_LIMIT = 12_000;

const PHASE42_STAGES = new Set([
  "ENGINEERING_FOUNDATION",
  "DEPLOYMENT",
  "EXTERNAL_CONNECTIVITY",
  "OPERATIONAL_RESILIENCE",
  "INSTITUTIONAL_JOURNEY",
]);

function isRecord(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function diagnostic(value) {
  const text = String(value ?? "").trim();
  return text.length > DIAGNOSTIC_OUTPUT_LIMIT
    ? `${text.slice(-DIAGNOSTIC_OUTPUT_LIMIT)} [truncated]`
    : text;
}

function validateCanonicalSisEventEnvelope(payload, digest) {
  const errors = [];

  if (!isRecord(payload)) {
    return {
      valid: false,
      errors: ["payload must be a plain object"],
    };
  }

  for (const field of [
    "tenantId",
    "institutionId",
    "recordId",
    "learnerPseudonym",
    "lawfulBasisRef",
  ]) {
    if (!nonEmptyString(payload[field])) {
      errors.push(`missing or invalid ${field}`);
    }
  }

  if (
    !nonEmptyString(payload.issuedAt) ||
    !Number.isFinite(Date.parse(payload.issuedAt))
  ) {
    errors.push("invalid issuedAt timestamp");
  }

  if (
    !isRecord(payload.provenance) ||
    !nonEmptyString(payload.provenance.sisSystemId) ||
    !nonEmptyString(payload.provenance.extractionId)
  ) {
    errors.push("missing provenance.sisSystemId or provenance.extractionId");
  }

  if (!/^[a-f0-9]{64}$/i.test(String(digest ?? ""))) {
    errors.push("digest must be a 64-character SHA-256 hex string");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

const BLOCKED_HOST_LABELS = new Set([
  "example",
  "placeholder",
  "changeme",
  "tbd",
  "mock",
  "simulated",
  "stub",
  "dummy",
  "test",
  "localhost",
]);

function assertNonPlaceholderHttpsEndpoint(urlValue, fieldName) {
  if (!nonEmptyString(urlValue)) {
    throw new Error(`${fieldName} is required`);
  }

  let parsed;

  try {
    parsed = new URL(urlValue.trim());
  } catch {
    throw new Error(`${fieldName} must be a valid absolute URL`);
  }

  if (parsed.protocol !== "https:") {
    throw new Error(`${fieldName} must use HTTPS`);
  }

  if (parsed.username || parsed.password) {
    throw new Error(`${fieldName} must not contain embedded credentials`);
  }

  if (parsed.search || parsed.hash) {
    throw new Error(`${fieldName} must not contain a query string or fragment`);
  }

  const host = parsed.hostname.toLowerCase();

  if (
    !host ||
    host.length > 253 ||
    !host.includes(".") ||
    host.startsWith(".") ||
    host.endsWith(".")
  ) {
    throw new Error(`${fieldName} must use a valid public DNS hostname`);
  }

  // This onboarding gate requires DNS hostnames, not IP literals.
  if (
    netIsIP(host) !== 0 ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".test") ||
    host.endsWith(".invalid")
  ) {
    throw new Error(`${fieldName} must not use an IP or local/reserved hostname`);
  }

  const labels = host.split(".");

  if (
    labels.some(
      (label) =>
        !label ||
        label.length > 63 ||
        !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label) ||
        BLOCKED_HOST_LABELS.has(label)
    )
  ) {
    throw new Error(`${fieldName} contains a disallowed placeholder/local host pattern`);
  }

  if (parsed.port && Number(parsed.port) > 65535) {
    throw new Error(`${fieldName} contains an invalid port`);
  }

  return parsed;
}

function netIsIP(host) {
  // URL.hostname returns bracketed IPv6 literals in some Node versions.
  const normalized = host.startsWith("[") && host.endsWith("]")
    ? host.slice(1, -1)
    : host;

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(normalized)) {
    return 4;
  }

  if (normalized.includes(":")) {
    return 6;
  }

  return 0;
}

function readJsonFile(filePath, label) {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(
      `${label} is not valid readable JSON: ${error.message}`,
    );
  }
}

function assertRegularFile(filePath, label) {
  if (!nonEmptyString(filePath) || !existsSync(filePath)) {
    throw new Error(`${label} is missing: ${filePath ?? "(no path)"}`);
  }

  let details;

  try {
    details = statSync(filePath);
  } catch {
    throw new Error(`${label} cannot be inspected`);
  }

  if (!details.isFile()) {
    throw new Error(`${label} is not a regular file`);
  }
}

export function verifyPartnerIntakeBundleArtifacts(
  intakeResult,
  expected,
) {
  if (
    !isRecord(intakeResult) ||
    intakeResult.status !== "GENERATED" ||
    !isRecord(intakeResult.files)
  ) {
    throw new Error(
      "Partner intake result must contain GENERATED status and a files map",
    );
  }

  if (
    !nonEmptyString(expected?.institutionId) ||
    !nonEmptyString(expected?.tenantId)
  ) {
    throw new Error("Expected tenantId and institutionId are required");
  }

  const { institutionId, tenantId } = expected;

  const requiredFiles = {
    checklistPath: "onboarding checklist",
    samplePayloadPath: "sample SIS payload",
    integrationConfigPath: "external integration config",
    signoffTemplatePath: "independent signoff template",
  };

  for (const [key, label] of Object.entries(requiredFiles)) {
    const filePath = intakeResult.files[key];

    if (!nonEmptyString(filePath) || !existsSync(filePath)) {
      throw new Error(`Missing required onboarding artifact: ${key}`);
    }

    assertRegularFile(filePath, label);
  }

  // 1. Institution-bound onboarding checklist.
  const checklist = readFileSync(
    intakeResult.files.checklistPath,
    "utf8",
  );

  if (checklist.trim().length < 200) {
    throw new Error("Onboarding checklist is unexpectedly short or empty");
  }

  if (
    !checklist.includes(institutionId) ||
    !checklist.includes(tenantId)
  ) {
    throw new Error(
      "Onboarding checklist does not bind expected institutionId and tenantId",
    );
  }

  // 2. Canonical SIS sample and digest.
  const sampleDoc = readJsonFile(
    intakeResult.files.samplePayloadPath,
    "Sample SIS payload",
  );

  const payload = sampleDoc?.payload;

  if (!isRecord(payload)) {
    throw new Error("Sample SIS payload must contain a payload object");
  }

  if (payload.contractVersion !== SIS_INTEGRATION_CONTRACT_VERSION) {
    throw new Error("Unexpected SIS integration contract version");
  }

  if (
    payload.institutionId !== institutionId ||
    payload.tenantId !== tenantId
  ) {
    throw new Error("Sample SIS payload tenant or institution mismatch");
  }

  const recomputedEnvelope = translateSisPayloadToOmniEdEnvelope(
    payload,
    { receivedAt: payload.issuedAt },
  );

  if (sampleDoc.expectedCanonicalDigest !== recomputedEnvelope.digest) {
    throw new Error("Sample SIS payload canonical digest mismatch");
  }

  const schemaValidation = validateCanonicalSisEventEnvelope(
    payload,
    recomputedEnvelope.digest,
  );

  if (!schemaValidation.valid) {
    throw new Error(
      `Sample SIS payload schema validation failed: ${JSON.stringify(schemaValidation.errors)}`,
    );
  }

  // 3. External integration configuration.
  const integrationConfig = readJsonFile(
    intakeResult.files.integrationConfigPath,
    "External integration config",
  );

  if (!isRecord(integrationConfig)) {
    throw new Error("External integration config must be an object");
  }

  if (
    integrationConfig.institutionId !== institutionId ||
    integrationConfig.tenantId !== tenantId ||
    integrationConfig.contractVersion !== SIS_INTEGRATION_CONTRACT_VERSION
  ) {
    throw new Error("External integration config identity or contract mismatch");
  }

  assertNonPlaceholderHttpsEndpoint(
    integrationConfig.oidcIssuer,
    "oidcIssuer",
  );

  assertNonPlaceholderHttpsEndpoint(
    integrationConfig.sisEndpointUrl,
    "sisEndpointUrl",
  );

  if (!nonEmptyString(integrationConfig.oidcSubject)) {
    throw new Error("External integration config is missing oidcSubject");
  }

  // 4. Signoff must remain fail-closed.
  const signoffTemplate = readJsonFile(
    intakeResult.files.signoffTemplatePath,
    "Independent signoff template",
  );

  if (!isRecord(signoffTemplate)) {
    throw new Error("Independent signoff template must be an object");
  }

  if (signoffTemplate.independentInstitutionId !== institutionId) {
    throw new Error("Signoff template institution mismatch");
  }

  if (
    signoffTemplate.currentEvaluation?.status !==
    "PENDING_INDEPENDENT_EVIDENCE"
  ) {
    throw new Error(
      "Signoff template must remain PENDING_INDEPENDENT_EVIDENCE",
    );
  }

  if (
    signoffTemplate.currentEvaluation?.independentlyAccepted === true ||
    signoffTemplate.currentEvaluation?.approved === true
  ) {
    throw new Error("Unsigned signoff template cannot claim acceptance");
  }

  return Object.freeze({
    verifiedArtifacts: 4,
    canonicalDigest: recomputedEnvelope.digest,
    schemaValidated: true,
    independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
  });
}

/**
 * Runs a child process without blocking the event loop.
 * Captures bounded output and terminates processes that exceed their timeout.
 */
function runProcess(
  command,
  args,
  {
    timeoutMs = PROCESS_TIMEOUT_MS,
    maxOutputBytes = PROCESS_OUTPUT_LIMIT_BYTES,
    cwd = ROOT,
  } = {},
) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();

    let child;

    try {
      child = spawn(command, args, {
        cwd,
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (error) {
      reject(new Error(`Unable to start ${command}: ${error.message}`));
      return;
    }

    const stdoutChunks = [];
    const stderrChunks = [];

    let outputBytes = 0;
    let timedOut = false;
    let outputExceeded = false;
    let spawnError = null;
    let settled = false;

    const collect = (target, chunk) => {
      outputBytes += chunk.length;

      if (outputBytes > maxOutputBytes) {
        outputExceeded = true;
        child.kill("SIGTERM");
        return;
      }

      target.push(chunk);
    };

    child.stdout.on("data", (chunk) => collect(stdoutChunks, chunk));
    child.stderr.on("data", (chunk) => collect(stderrChunks, chunk));

    child.on("error", (error) => {
      spawnError = error;
    });

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);

    const forceKill = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    }, timeoutMs + 2_000);

    const finish = (error, result) => {
      if (settled) return;
      settled = true;

      clearTimeout(timeout);
      clearTimeout(forceKill);

      if (error) {
        reject(error);
      } else {
        resolve(result);
      }
    };

    child.on("close", (status, signal) => {
      const stdout = Buffer.concat(stdoutChunks).toString("utf8");
      const stderr = Buffer.concat(stderrChunks).toString("utf8");

      const result = {
        status,
        signal,
        stdout,
        stderr,
        durationMs: Date.now() - startedAt,
      };

      if (spawnError) {
        finish(
          new Error(`Process could not start: ${spawnError.message}`),
        );
        return;
      }

      if (timedOut) {
        finish(
          new Error(
            `Process exceeded its ${timeoutMs}ms timeout`,
          ),
        );
        return;
      }

      if (outputExceeded) {
        finish(
          new Error(
            `Process exceeded its ${maxOutputBytes}-byte output limit`,
          ),
        );
        return;
      }

      finish(null, result);
    });
  });
}

async function runCommandGate(
  name,
  args,
  { timeoutMs = PROCESS_TIMEOUT_MS } = {},
) {
  const result = await runProcess(process.execPath, args, {
    timeoutMs,
  });

  if (result.status !== 0) {
    throw new Error(
      [
        `Gate "${name}" failed with exit ${result.status ?? "unknown"}.`,
        diagnostic(result.stderr || result.stdout),
      ].join("\n"),
    );
  }

  return Object.freeze({
    name,
    status: "pass",
    durationMs: result.durationMs,
  });
}

function assertExpectedRejection({
  label,
  operation,
  expectedErrorPattern,
}) {
  let caughtError = null;

  try {
    operation();
  } catch (error) {
    caughtError = error;
  }

  if (!caughtError) {
    throw new Error(`${label}: expected rejection did not occur`);
  }

  const message = String(caughtError.message ?? caughtError);

  if (!expectedErrorPattern.test(message)) {
    throw new Error(
      `${label}: rejected for an unexpected reason: ${message}`,
    );
  }
}

function runProductionBoundaryGate() {
  const startedAt = Date.now();

  assertExpectedRejection({
    label: "Empty production configuration",
    operation: () => {
      createServerRuntime({
        env: { NODE_ENV: "production" },
      });
    },
    expectedErrorPattern:
      /production|config|environment|required|database|oidc/i,
  });

  assertExpectedRejection({
    label: "Prohibited JWT_SECRET configuration",
    operation: () => {
      createServerRuntime({
        env: {
          NODE_ENV: "production",
          HOST: "127.0.0.1",
          PORT: "8080",
          DATABASE_PATH: "/tmp/uep-gate-unused.sqlite",
          OIDC_ISSUER: "https://idp.omnied.org",
          OIDC_AUDIENCE: "uep-api",
          OIDC_JWKS_URI:
            "https://idp.omnied.org/.well-known/jwks.json",
          JWT_SECRET: "forbidden-secret",
        },
      });
    },
    expectedErrorPattern: /jwt_secret|jwt|secret|symmetric/i,
  });

  return Object.freeze({
    name: "production-configuration-boundary",
    status: "pass",
    durationMs: Date.now() - startedAt,
  });
}

/**
 * Trust-store inspection is structural and cryptographic.
 * It does not claim institutional acceptance or verify a partner attestation.
 *
 * PHASE42_EVIDENCE_TRUST_STORE may contain either:
 * - a path to a JSON trust-store file; or
 * - the JSON document itself.
 */
function inspectEvidenceTrustStore() {
  const configured = process.env.PHASE42_EVIDENCE_TRUST_STORE;

  if (!nonEmptyString(configured)) {
    return {
      status: "TRUST_STORE_NOT_CONFIGURED",
      keyCount: 0,
    };
  }

  let document;

  try {
    const trimmed = configured.trim();

    if (trimmed.startsWith("{")) {
      document = JSON.parse(trimmed);
    } else {
      if (!existsSync(trimmed)) {
        throw new Error("Configured trust-store file does not exist");
      }

      document = JSON.parse(readFileSync(trimmed, "utf8"));
    }
  } catch (error) {
    throw new Error(`Evidence trust store cannot be loaded: ${error.message}`);
  }

  if (!isRecord(document) || !Array.isArray(document.keys)) {
    throw new Error("Evidence trust store must contain a keys array");
  }

  if (document.keys.length === 0) {
    throw new Error("Evidence trust store contains no trusted keys");
  }

  const seenKeyIds = new Set();
  const now = Date.now();

  for (const entry of document.keys) {
    if (!isRecord(entry)) {
      throw new Error("Evidence trust store contains a malformed key entry");
    }

    if (!nonEmptyString(entry.keyId)) {
      throw new Error("Evidence trust-store key is missing keyId");
    }

    if (seenKeyIds.has(entry.keyId)) {
      throw new Error(`Duplicate evidence trust-store keyId: ${entry.keyId}`);
    }

    seenKeyIds.add(entry.keyId);

    if (!nonEmptyString(entry.verifierId)) {
      throw new Error(`Trust-store key ${entry.keyId} is missing verifierId`);
    }

    if (
      !Array.isArray(entry.allowedStages) ||
      entry.allowedStages.length === 0 ||
      new Set(entry.allowedStages).size !== entry.allowedStages.length ||
      entry.allowedStages.some((stage) => !PHASE42_STAGES.has(stage))
    ) {
      throw new Error(
        `Trust-store key ${entry.keyId} has invalid allowedStages`,
      );
    }

    if (!Array.isArray(entry.scopes) || entry.scopes.length === 0) {
      throw new Error(
        `Trust-store key ${entry.keyId} has no authorized scopes`,
      );
    }

    const seenScopes = new Set();
    for (const scope of entry.scopes) {
      if (
        !isRecord(scope) ||
        Object.keys(scope).length !== 2 ||
        !Object.hasOwn(scope, "tenantId") ||
        !Object.hasOwn(scope, "institutionId") ||
        !nonEmptyString(scope.tenantId) ||
        !nonEmptyString(scope.institutionId)
      ) {
        throw new Error(
          `Trust-store key ${entry.keyId} has a malformed authorized scope`,
        );
      }
      const scopeKey = JSON.stringify([scope.tenantId, scope.institutionId]);
      if (seenScopes.has(scopeKey)) {
        throw new Error(
          `Trust-store key ${entry.keyId} has duplicate authorized scopes`,
        );
      }
      seenScopes.add(scopeKey);
    }

    if (!nonEmptyString(entry.publicKeyPem)) {
      throw new Error(
        `Trust-store key ${entry.keyId} is missing publicKeyPem`,
      );
    }

    let publicKey;

    try {
      publicKey = crypto.createPublicKey(entry.publicKeyPem);
    } catch {
      throw new Error(
        `Trust-store key ${entry.keyId} contains an invalid public key`,
      );
    }

    if (publicKey.asymmetricKeyType !== "ed25519") {
      throw new Error(
        `Trust-store key ${entry.keyId} must use Ed25519`,
      );
    }

    const parseStrictUtc = (value, field) => {
      if (value === undefined || value === null) return null;

      if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)
      ) {
        throw new Error(
          `Trust-store key ${entry.keyId} has invalid ${field}`,
        );
      }

      const parsed = Date.parse(value);

      if (
        !Number.isFinite(parsed) ||
        new Date(parsed).toISOString() !==
          new Date(value).toISOString()
      ) {
        throw new Error(
          `Trust-store key ${entry.keyId} has invalid ${field}`,
        );
      }

      return parsed;
    };

    const revokedAt = parseStrictUtc(entry.revokedAt, "revokedAt");
    const notBefore = parseStrictUtc(entry.notBefore, "notBefore");
    const notAfter = parseStrictUtc(entry.notAfter, "notAfter");

    if (
      notBefore !== null &&
      notAfter !== null &&
      notBefore >= notAfter
    ) {
      throw new Error(
        `Trust-store key ${entry.keyId} has an invalid validity window`,
      );
    }

    if (revokedAt !== null && revokedAt <= now) {
      throw new Error(
        `Trust-store key ${entry.keyId} is revoked`,
      );
    }

    if (notBefore !== null && now < notBefore) {
      throw new Error(
        `Trust-store key ${entry.keyId} is not yet valid`,
      );
    }

    if (notAfter !== null && now >= notAfter) {
      throw new Error(
        `Trust-store key ${entry.keyId} has expired`,
      );
    }
  }

  return {
    status: "TRUST_STORE_STRUCTURALLY_VALIDATED",
    keyCount: document.keys.length,
  };
}

async function runPartnerIntakeBundleValidationGate() {
  const startedAt = Date.now();

  const checkResult = await runProcess(
    process.execPath,
    ["scripts/phase25-deployment-check.mjs"],
  );

  if (checkResult.status !== 0) {
    throw new Error(
      `Phase 25 deployment check failed: ${diagnostic(checkResult.stderr || checkResult.stdout)}`,
    );
  }

  let parsedCheck;

  try {
    parsedCheck = JSON.parse(checkResult.stdout);
  } catch {
    throw new Error("Phase 25 deployment check did not return valid JSON");
  }

  if (
    parsedCheck.status !== "PASS" ||
    parsedCheck.integrationReady !== true ||
    parsedCheck.securityPassed !== true
  ) {
    throw new Error(
      "Phase 25 deployment check did not pass integration and security readiness",
    );
  }

  const tempOut = mkdtempSync(
    join(tmpdir(), "omnied-partner-intake-gate-"),
  );

  const expectedInstitutionId = "inst-release-gate-p25";
  const expectedTenantId = "tenant-release-gate-p25";

  try {
    const intakeResult = await runProcess(
      process.execPath,
      [
        "scripts/phase25-partner-intake.mjs",
        "--non-interactive",
        "--institution-id",
        expectedInstitutionId,
        "--tenant-id",
        expectedTenantId,
        "--out-dir",
        tempOut,
      ],
    );

    if (intakeResult.status !== 0) {
      throw new Error(
        `Partner intake generation failed: ${diagnostic(intakeResult.stderr || intakeResult.stdout)}`,
      );
    }

    let parsedIntake;

    try {
      parsedIntake = JSON.parse(intakeResult.stdout);
    } catch {
      throw new Error("Partner intake generator did not return valid JSON");
    }

    const artifactVerification = verifyPartnerIntakeBundleArtifacts(
      parsedIntake,
      {
        institutionId: expectedInstitutionId,
        tenantId: expectedTenantId,
      },
    );

    return Object.freeze({
      name: "partner-intake-bundle-validation",
      status: "pass",
      verifiedArtifacts: artifactVerification.verifiedArtifacts,
      schemaValidated: artifactVerification.schemaValidated,
      independentAcceptanceStatus:
        artifactVerification.independentAcceptanceStatus,
      durationMs: Date.now() - startedAt,
    });
  } finally {
    rmSync(tempOut, {
      recursive: true,
      force: true,
    });
  }
}

async function main() {
  const startedAt = Date.now();
  const gates = [];

  // 1. Reproducible deployment packaging.
  const packaging = verifyDeploymentReproducibility();

  gates.push({
    name: "reproducible-deployment-packaging",
    status: "pass",
    nodeVersion: packaging.nodeVersion,
    lockfileVersion: packaging.lockfileVersion,
  });

  // 2. Production configuration boundaries.
  gates.push(runProductionBoundaryGate());

  // 3. Partner onboarding artifacts.
  // This is local bundle validation, not independent deployment.
  gates.push(await runPartnerIntakeBundleValidationGate());

  // 4. Recovery exercise.
  gates.push(
    await runCommandGate(
      "recovery-exercise-drill",
      ["scripts/recovery-exercise.mjs"],
    ),
  );

  // 5. Institutional pilot readiness.
  gates.push(
    await runCommandGate(
      "institutional-pilot-readiness",
      ["scripts/pilot-readiness-gate.mjs"],
    ),
  );

  // 6. Full test suite exactly once.
  // Security and protocol tests are included in node --test.
  gates.push(
    await runCommandGate(
      "full-unit-and-integration-suite",
      ["--test"],
      { timeoutMs: FULL_TEST_TIMEOUT_MS },
    ),
  );

  // 7. Inspect trust-store configuration without implying acceptance.
  const trustStore = inspectEvidenceTrustStore();

  const failedGates = gates.filter((gate) => gate.status !== "pass");

  const report = {
    status: failedGates.length === 0 ? "PASS" : "FAIL",
    releaseClassification:
      failedGates.length === 0
        ? "ENGINEERING_VALIDATION_PASSED_PENDING_SIGNED_EVIDENCE"
        : "ENGINEERING_VALIDATION_FAILED",
    evidenceTrustStatus: trustStore.status,
    evidenceTrustKeyCount: trustStore.keyCount,
    independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
    testSuiteExecutions: 1,
    evaluatedAt: new Date().toISOString(),
    totalDurationMs: Date.now() - startedAt,
    gates,
  };

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

  if (report.status !== "PASS") {
    process.exitCode = 1;
  }
}

const currentFile = fileURLToPath(import.meta.url);

if (process.argv[1] && currentFile === process.argv[1]) {
  main().catch((error) => {
    process.stderr.write(
      `${JSON.stringify(
        {
          status: "FAIL",
          releaseClassification: "ENGINEERING_VALIDATION_FAILED",
          independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
          evaluatedAt: new Date().toISOString(),
          error: error?.message ?? String(error),
        },
        null,
        2,
      )}\n`,
    );

    process.exitCode = 1;
  });
}
