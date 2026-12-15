#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PHASE42_INSTITUTIONAL_EVIDENCE_WORKSPACE_SCHEMA =
  "omnied.phase42-institutional-evidence-workspace.v1";

export const PHASE42_WORKSPACE_STAGE_INVENTORY = Object.freeze([
  Object.freeze({
    stage: "ENGINEERING_FOUNDATION",
    key: "engineering",
    requiredArtifacts: Object.freeze([
      "engineering-baseline-evidence.json",
    ]),
  }),
  Object.freeze({
    stage: "DEPLOYMENT",
    key: "deployment",
    requiredArtifacts: Object.freeze([
      "clean-install-evidence.json",
      "device-hardware-evidence.json",
    ]),
  }),
  Object.freeze({
    stage: "EXTERNAL_CONNECTIVITY",
    key: "externalConnectivity",
    requiredArtifacts: Object.freeze([
      "live-integration-evidence.json",
    ]),
  }),
  Object.freeze({
    stage: "OPERATIONAL_RESILIENCE",
    key: "operationalResilience",
    requiredArtifacts: Object.freeze([
      "resilience-and-signoff-evidence.json",
    ]),
  }),
]);

export const PHASE42_WORKSPACE_CROSS_CUTTING_ARTIFACTS = Object.freeze([
  "institutional-journey-evidence.json",
]);

const MAX_VALIDITY_HOURS = 168;
const DEFAULT_VALIDITY_HOURS = 72;
const TEMPLATE_CLASSIFICATION = "TEMPLATE_ONLY_NOT_EXECUTED_EVIDENCE";

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertSafeIdentity(value, field) {
  if (
    !isNonEmptyString(value) ||
    value.length > 160 ||
    value !== value.trim() ||
    /[\u0000-\u001f\u007f]/.test(value) ||
    (["tenant_id", "institution_id"].includes(field) &&
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(value))
  ) {
    throw new TypeError(`invalid_${field}`);
  }
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function canonicalJson(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("non_finite_number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("non_plain_object");
    }
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  throw new TypeError("unsupported_json_value");
}

function buildChecklist({ tenantId, institutionId, requestId, expiresAt }) {
  const lines = [
    "# OmniEd Phase 42 — Independent Institutional Evidence Collection",
    "",
    `- Tenant: \`${tenantId}\``,
    `- Institution: \`${institutionId}\``,
    `- Request ID: \`${requestId}\``,
    `- Request expires: \`${expiresAt}\``,
    `- Classification: **${TEMPLATE_CLASSIFICATION}**`,
    "- Acceptance eligibility: **false**",
    "",
    "> This workspace is a collection template only. It is not evidence, an attestation, a verifier approval, a pilot authorization, or an acceptance decision.",
    "",
    "## Submission rules",
    "",
    "1. Use an institution-authorized technical owner and a genuinely independent external verifier. The platform team must not self-approve.",
    "2. Supply evidence from the actual institution environment and actual devices/network conditions. Clearly label rehearsals, simulations, synthetic data, and test fixtures; none may be represented as production evidence.",
    "3. Bind every evidence record to the tenant, institution, stage, unique verification run, issue time, expiry, artifact digest, verifier identity, and verifier key ID required by the Phase 42 schemas.",
    "4. Sign attestations with the institution/verifier-controlled Ed25519 private key. Never place private keys, passwords, bearer tokens, OIDC client secrets, or recovery codes in this workspace.",
    "5. Minimize personal data. Use pseudonymous identifiers and redacted evidence wherever possible. Do not include learner records unless the approved lawful basis, consent/authority, and secure handling process explicitly permit it.",
    "6. Return the completed workspace through an approved secure transfer channel. Do not email secrets or raw learner data.",
    "7. The receiving verifier must independently verify signatures, key authorization/revocation, scope, validity windows, artifact bytes/digests, challenge/replay controls, and all acceptance requirements.",
    "",
    "## Required stage artifacts",
    "",
  ];

  for (const stage of PHASE42_WORKSPACE_STAGE_INVENTORY) {
    lines.push(`### ${stage.stage}`, "");
    for (const artifact of stage.requiredArtifacts) {
      lines.push(`- [ ] \`${stage.key}/${artifact}\``);
    }
    lines.push(`- [ ] Signed stage attestation: \`${stage.key}/attestation.json\``, "");
  }

  lines.push(
    "## Cross-cutting institutional journey",
    "",
    `- [ ] \`${PHASE42_WORKSPACE_CROSS_CUTTING_ARTIFACTS[0]}\` — signed, independently verified evidence for all 15 canonical domains, 12 capability areas, at least 7 cross-domain workflows, shared authority, tenant/institution isolation, and reconciled reporting.`,
    "- [ ] Evidence demonstrates offline-first and low-data workflows under actual network constraints, including safe behavior while disconnected.",
    "- [ ] Evidence demonstrates authorization boundaries, safeguarding, privacy/data governance, audit integrity, recovery, and operational ownership.",
    "",
    "## Before returning",
    "",
    "- [ ] Replace every null/empty template field with evidence-backed values; do not mark a requirement complete merely because a file exists.",
    "- [ ] Ensure all evidence is scoped to the exact tenant and institution above.",
    "- [ ] Ensure each signed record references the digest of the exact artifact bytes being submitted.",
    "- [ ] Ensure the independent verifier is not the platform operator, developer, or institution implementer acting in a self-approval capacity.",
    "- [ ] Keep the generated request and template files for traceability; do not edit their request identity or expiry.",
    "",
    "## Decision boundary",
    "",
    "A complete-looking folder does not establish verification. This workspace generator does not verify evidence and cannot change the Phase 42 release classification. Independent acceptance remains pending until the trusted verifier validates genuine external evidence using the configured trust store and the existing Phase 42 acceptance evaluator.",
    "",
  );

  return `${lines.join("\n")}\n`;
}

function buildSubmissionTemplate({ tenantId, institutionId, institutionName, requestId, generatedAt, expiresAt }) {
  const stages = Object.fromEntries(PHASE42_WORKSPACE_STAGE_INVENTORY.map((stage) => [
    stage.key,
    {
      stage: stage.stage,
      status: "NOT_SUBMITTED",
      requiredArtifacts: [...stage.requiredArtifacts],
      artifactFiles: [],
      attestationFile: null,
    },
  ]));

  return {
    schemaVersion: "omnied.phase42-institutional-evidence-submission-template.v1",
    classification: TEMPLATE_CLASSIFICATION,
    acceptanceEligible: false,
    tenantId,
    institutionId,
    institutionName,
    requestId,
    generatedAt,
    expiresAt,
    stages,
    institutionalJourneyEvidenceFile: null,
    independentVerifier: {
      verifierId: null,
      organization: null,
      role: null,
      independence: "INDEPENDENT_EXTERNAL",
      keyId: null,
    },
    handoff: {
      packetDirectory: null,
      signedAttestationFile: null,
      signedReceiptFiles: [],
      status: "NOT_SUBMITTED",
    },
    decision: {
      independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
      decision: "HOLD_PENDING_INDEPENDENT_EVIDENCE",
      independentlyAccepted: false,
    },
    notice: "Template only. Completing fields or adding files does not verify evidence or authorize a pilot.",
  };
}

function writePrivateFile(directory, filename, contents) {
  const target = path.join(directory, filename);
  const descriptor = fs.openSync(target, "wx", 0o600);
  try {
    fs.writeFileSync(descriptor, contents);
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
  return target;
}

export function generatePhase42InstitutionalEvidenceWorkspace(input = {}) {
  const {
    tenantId,
    institutionId,
    institutionName,
    outputDirectory,
    nowMs = Date.now(),
    validityHours = DEFAULT_VALIDITY_HOURS,
  } = input;

  assertSafeIdentity(tenantId, "tenant_id");
  assertSafeIdentity(institutionId, "institution_id");
  assertSafeIdentity(institutionName, "institution_name");

  if (!isNonEmptyString(outputDirectory)) {
    throw new TypeError("output_directory_required");
  }
  if (!Number.isSafeInteger(nowMs) || nowMs < 0) {
    throw new TypeError("invalid_generation_time");
  }
  if (
    !Number.isSafeInteger(validityHours) ||
    validityHours < 24 ||
    validityHours > MAX_VALIDITY_HOURS
  ) {
    throw new RangeError("validity_hours_must_be_between_24_and_168");
  }

  const generatedAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + validityHours * 60 * 60 * 1000).toISOString();
  const requestId = `p42-${crypto.randomUUID()}`;
  const outputPath = path.resolve(outputDirectory);
  const parentPath = path.dirname(outputPath);

  fs.mkdirSync(parentPath, { recursive: true, mode: 0o700 });
  const realParentPath = fs.realpathSync(parentPath);
  const safeOutputPath = path.join(realParentPath, path.basename(outputPath));

  if (fs.existsSync(safeOutputPath)) {
    throw new Error("output_directory_already_exists_refusing_overwrite");
  }

  fs.mkdirSync(safeOutputPath, { mode: 0o700 });

  try {
    for (const stage of PHASE42_WORKSPACE_STAGE_INVENTORY) {
      fs.mkdirSync(path.join(safeOutputPath, stage.key), { mode: 0o700 });
    }

    const request = {
      schemaVersion: PHASE42_INSTITUTIONAL_EVIDENCE_WORKSPACE_SCHEMA,
      classification: TEMPLATE_CLASSIFICATION,
      acceptanceEligible: false,
      requestId,
      tenantId,
      institutionId,
      institutionName,
      generatedAt,
      expiresAt,
      requiredStages: PHASE42_WORKSPACE_STAGE_INVENTORY.map((stage) => ({
        stage: stage.stage,
        key: stage.key,
        requiredArtifacts: [...stage.requiredArtifacts],
        attestationFile: `${stage.key}/attestation.json`,
      })),
      crossCuttingArtifacts: [...PHASE42_WORKSPACE_CROSS_CUTTING_ARTIFACTS],
      requiredJourneyCoverage: {
        canonicalDomains: 15,
        capabilityAreas: 12,
        minimumCrossDomainWorkflows: 7,
        offlineFirstAndLowData: true,
        tenantInstitutionIsolation: true,
        reconciledReporting: true,
      },
      requiredSignatureAlgorithm: "Ed25519",
      requiredDecisionBoundary: "PENDING_INDEPENDENT_EVIDENCE",
    };

    const submission = buildSubmissionTemplate({
      tenantId,
      institutionId,
      institutionName,
      requestId,
      generatedAt,
      expiresAt,
    });

    const requestBytes = Buffer.from(`${canonicalJson(request)}\n`);
    const submissionBytes = Buffer.from(`${JSON.stringify(submission, null, 2)}\n`);
    const checklistBytes = Buffer.from(buildChecklist({ tenantId, institutionId, requestId, expiresAt }));
    const readmeBytes = Buffer.from([
      "# Phase 42 institutional evidence workspace",
      "",
      `Request: \`${requestId}\``,
      `Institution: **${institutionName}** (\`${institutionId}\`)`,
      `Tenant: \`${tenantId}\``,
      `Expires: \`${expiresAt}\``,
      "",
      "This is a collection workspace containing templates only. No tests were executed against an institution, no evidence was verified, no independent acceptance was granted, and no pilot was authorized.",
      "",
      "Start with `evidence-checklist.md`. Complete the submission template only with real, independently verifiable evidence. Follow the repository's existing Phase 42 signing and partner-handoff formats; do not invent signatures or reuse test keys.",
      "",
    ].join("\n"));

    const files = [
      ["request.json", requestBytes],
      ["submission-template.json", submissionBytes],
      ["evidence-checklist.md", checklistBytes],
      ["README.md", readmeBytes],
    ];

    for (const [name, bytes] of files) {
      writePrivateFile(safeOutputPath, name, bytes);
    }

    const artifactInventory = [];
    for (const [name, bytes] of files) {
      artifactInventory.push({
        path: name,
        sizeBytes: bytes.byteLength,
        sha256: sha256(bytes),
        classification: TEMPLATE_CLASSIFICATION,
      });
    }

    const manifest = {
      schemaVersion: "omnied.phase42-institutional-evidence-workspace-manifest.v1",
      classification: TEMPLATE_CLASSIFICATION,
      acceptanceEligible: false,
      requestId,
      tenantId,
      institutionId,
      generatedAt,
      artifacts: artifactInventory,
      note: "Digests identify generated template bytes only. They are not digests of institutional evidence.",
    };
    writePrivateFile(
      safeOutputPath,
      "workspace-manifest.json",
      `${JSON.stringify(manifest, null, 2)}\n`,
    );

    return Object.freeze({
      status: "GENERATED",
      classification: TEMPLATE_CLASSIFICATION,
      acceptanceEligible: false,
      independentAcceptanceStatus: "PENDING_INDEPENDENT_EVIDENCE",
      requestId,
      tenantId,
      institutionId,
      outputDirectory: safeOutputPath,
      files: Object.freeze([
        "README.md",
        "request.json",
        "submission-template.json",
        "evidence-checklist.md",
        "workspace-manifest.json",
      ]),
    });
  } catch (error) {
    fs.rmSync(safeOutputPath, { recursive: true, force: true });
    throw error;
  }
}

function parseArgs(argv) {
  const values = new Map();
  const allowed = new Set([
    "--tenant-id",
    "--institution-id",
    "--institution-name",
    "--out-dir",
    "--validity-hours",
  ]);

  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (!allowed.has(flag)) throw new Error(`unknown_argument:${flag}`);
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`missing_argument_value:${flag}`);
    }
    if (values.has(flag)) throw new Error(`duplicate_argument:${flag}`);
    values.set(flag, value);
  }

  const validityRaw = values.get("--validity-hours");
  const validityHours = validityRaw === undefined
    ? DEFAULT_VALIDITY_HOURS
    : Number(validityRaw);

  return {
    tenantId: values.get("--tenant-id"),
    institutionId: values.get("--institution-id"),
    institutionName: values.get("--institution-name"),
    outputDirectory: values.get("--out-dir"),
    validityHours,
  };
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === currentFile) {
  try {
    const result = generatePhase42InstitutionalEvidenceWorkspace(parseArgs(process.argv.slice(2)));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${JSON.stringify({
      status: "FAIL",
      classification: TEMPLATE_CLASSIFICATION,
      acceptanceEligible: false,
      error: error?.message ?? String(error),
    }, null, 2)}\n`);
    process.exitCode = 1;
  }
}
