import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import {
  SIS_INTEGRATION_CONTRACT_VERSION,
  translateSisPayloadToOmniEdEnvelope,
} from "../src/pilot/phase24-sis-adapter.mjs";
import { evaluateIndependentAcceptanceSignoff } from "../src/pilot/phase25-independent-deployment.mjs";

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--non-interactive") {
      args.nonInteractive = true;
    } else if (token.startsWith("--") && i + 1 < argv.length) {
      const key = token.slice(2);
      args[key] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function assertHttpsUrl(value, fieldName) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed.startsWith("https://")) {
    throw new Error(`${fieldName} must start with https:// (received: ${trimmed})`);
  }
  return trimmed;
}

function assertSlug(value, fieldName) {
  const trimmed = String(value ?? "").trim();
  if (!/^[a-z0-9][a-z0-9-_]{1,62}$/.test(trimmed)) {
    throw new Error(
      `${fieldName} must be 2-63 lowercase alphanumeric, hyphen, or underscore characters`
    );
  }
  return trimmed;
}

async function promptWithDefault(rl, label, fallback) {
  const answer = await rl.question(`${label} [${fallback}]: `);
  const trimmed = answer.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export async function generatePartnerIntakeBundle(options = {}) {
  const cli = parseCliArgs(options.argv ?? process.argv.slice(2));
  const nonInteractive =
    options.nonInteractive === true || cli.nonInteractive === true || !input.isTTY;

  let raw = {
    institutionId: options.institutionId ?? cli["institution-id"] ?? "inst-partner-02",
    tenantId: options.tenantId ?? cli["tenant-id"] ?? "tenant-partner-02",
    legalName: options.legalName ?? cli["legal-name"] ?? "Chesapeake Independent College",
    oidcIssuer: options.oidcIssuer ?? cli["oidc-issuer"] ?? "https://sso.chesapeake-college.edu",
    adminSubject: options.adminSubject ?? cli["admin-subject"] ?? "registrar-admin-01",
    sisEndpointUrl:
      options.sisEndpointUrl ??
      cli["sis-endpoint"] ??
      "https://sis.chesapeake-college.edu/api/uep/v1/records",
    sisSystemId: options.sisSystemId ?? cli["sis-system-id"] ?? "chesapeake-sis-prod",
    outDir: options.outDir ?? cli["out-dir"] ?? "artifacts/partner-intake",
  };

  if (!nonInteractive) {
    const rl = createInterface({ input, output });
    try {
      raw.institutionId = await promptWithDefault(rl, "Institution ID", raw.institutionId);
      raw.tenantId = await promptWithDefault(rl, "Tenant ID", raw.tenantId);
      raw.legalName = await promptWithDefault(rl, "Institution Legal Name", raw.legalName);
      raw.oidcIssuer = await promptWithDefault(rl, "OIDC Issuer (https://)", raw.oidcIssuer);
      raw.adminSubject = await promptWithDefault(rl, "Primary Admin OIDC Subject", raw.adminSubject);
      raw.sisEndpointUrl = await promptWithDefault(
        rl,
        "External SIS Endpoint (https://)",
        raw.sisEndpointUrl
      );
      raw.sisSystemId = await promptWithDefault(rl, "SIS System Identifier", raw.sisSystemId);
    } finally {
      rl.close();
    }
  }

  const institutionId = assertSlug(raw.institutionId, "institutionId");
  const tenantId = assertSlug(raw.tenantId, "tenantId");
  const legalName = String(raw.legalName ?? "").trim();
  if (!legalName) throw new Error("legalName must be a non-empty string");
  const oidcIssuer = assertHttpsUrl(raw.oidcIssuer, "oidcIssuer");
  const sisEndpointUrl = assertHttpsUrl(raw.sisEndpointUrl, "sisEndpointUrl");
  const adminSubject = String(raw.adminSubject ?? "").trim();
  const sisSystemId = String(raw.sisSystemId ?? "").trim();
  if (!adminSubject || !sisSystemId) {
    throw new Error("adminSubject and sisSystemId must be non-empty strings");
  }

  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const targetDir = resolve(raw.outDir, institutionId);
  mkdirSync(targetDir, { recursive: true });

  const sampleSisPayload = {
    contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
    tenantId,
    institutionId,
    recordId: `rec-${institutionId}-sample-001`,
    learnerPseudonym: `learner-pseudonym-${institutionId}-001`,
    credentialType: "TRANSCRIPT_SUMMARY",
    issuedAt: generatedAt,
    lawfulBasisRef: `lawful-basis-${institutionId}-consent-001`,
    provenance: {
      sisSystemId,
      extractionId: `extract-${institutionId}-001`,
    },
    claims: {
      program: "Associate of Science in Nursing Prerequisites",
      creditsCompleted: 30,
      academicStanding: "GOOD_STANDING",
    },
  };

  const canonicalEnvelope = translateSisPayloadToOmniEdEnvelope(sampleSisPayload, {
    receivedAt: generatedAt,
  });

  const externalIntegrationConfig = {
    tenantId,
    institutionId,
    contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
    oidcIssuer,
    oidcSubject: adminSubject,
    requiredPermission: "record.issue",
    sisEndpointUrl,
    connectivityVerified: false,
    lawfulBasisDocumented: false,
  };

  const signoffTemplate = {
    independentInstitutionId: institutionId,
    legalName,
    institutionalSignatory: "",
    signedAt: "",
    evidenceBundleRef: `bundle-${institutionId}-${generatedAt.slice(0, 10)}`,
    onboardingCompleted: false,
    externalIntegrationVerified: false,
    authorizedExchangesValidated: false,
    operationalAndSecurityVerified: false,
    measurableValueConfirmed: false,
    currentEvaluation: evaluateIndependentAcceptanceSignoff({}),
  };

  const onboardingChecklist = [`# Partner Institution Onboarding & Evidence Intake Kit`,
    "",
    `- **Institution Legal Name:** ${legalName}`,
    `- **Institution ID:** \`${institutionId}\``,,
    `- **Tenant ID:** \`${tenantId}\``,,
    `- **OIDC Issuer:** \`${oidcIssuer}\``,,
    `- **Primary Admin OIDC Subject:** \`${adminSubject}\``,,
    `- **External SIS Endpoint:** \`${sisEndpointUrl}\``,,
    `- **SIS Contract Version:** \`${SIS_INTEGRATION_CONTRACT_VERSION}\``,,
    `- **Generated At:** ${generatedAt}`,
    "",
    "## Phase 25 Execution Checklist",
    "",
    "1. **Governance & Lawful Basis (25.1)**",
    "   - [ ] Execute Data Ownership & Governance Agreement (`docs/pilot-v25/data-ownership-governance-security-incident-exit.md`).",
    `   - [ ] Document lawful basis / consent reference matching \`${sampleSisPayload.lawfulBasisRef}\`.`,
    "2. **Provisional Registration & Independent Verification (24.2 / 25.1)**",
    `   - [ ] Register \`${institutionId}\` as \`PROVISIONAL\` under tenant \`${tenantId}\`.`,
    "   - [ ] Complete independent reviewer (`VERIFIED`) and independent activator (`ACTIVE`) signoff.",
    `   - [ ] Bind institutional administrator \`${adminSubject}\` under \`${oidcIssuer}\` with scoped permissions (\`institution.admin.configure\`, \`record.issue\`, \`record.verify\`).`,
    "3. **External SIS Integration & Connectivity (25.2)**",
    `   - [ ] Configure external SIS adapter to emit \`${SIS_INTEGRATION_CONTRACT_VERSION}\` payloads (see \`sample-sis-payload.json\`, canonical digest: \`${canonicalEnvelope.digest}\`).`,
    `   - [ ] Verify mutual TLS / HTTPS connectivity to \`${sisEndpointUrl}\` and confirm \`connectivityVerified: true\` in \`external-integration-config.json\`.`,
    "4. **Production Security & Isolation Verification (25.3)**",
    "   - [ ] Confirm single authoritative SQLite deployment permissions (`0700` directory, `0600` DB file) and off-directory SHA-256 verified backups.",
    "   - [ ] Execute suspension (`SUSPENDED`) and fail-closed verification drill.",
    "5. **Independent Value & Acceptance Signoff (25.4 & 25.5)**",
    "   - [ ] Record turnaround time, manual steps eliminated, exchange success rate, and cost per verification.",
    "   - [ ] Have the authorized institutional signatory complete `independent-signoff-template.json` to transition from `PENDING_INDEPENDENT_EVIDENCE` to `INDEPENDENT_PILOT_ACCEPTED`."
  ].join("\n") + "\n";

  const files = {
    checklistPath: join(targetDir, "onboarding-checklist.md"),
    samplePayloadPath: join(targetDir, "sample-sis-payload.json"),
    integrationConfigPath: join(targetDir, "external-integration-config.json"),
    signoffTemplatePath: join(targetDir, "independent-signoff-template.json"),
  };

  writeFileSync(files.checklistPath, onboardingChecklist, "utf8");
  writeFileSync(
    files.samplePayloadPath,
    JSON.stringify(
      {
        payload: sampleSisPayload,
        expectedCanonicalDigest: canonicalEnvelope.digest,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );
  writeFileSync(
    files.integrationConfigPath,
    JSON.stringify(externalIntegrationConfig, null, 2) + "\n",
    "utf8"
  );
  writeFileSync(
    files.signoffTemplatePath,
    JSON.stringify(signoffTemplate, null, 2) + "\n",
    "utf8"
  );

  return Object.freeze({
    status: "GENERATED",
    institutionId,
    tenantId,
    legalName,
    canonicalDigest: canonicalEnvelope.digest,
    outputDirectory: targetDir,
    files,
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await generatePartnerIntakeBundle();
  console.log(JSON.stringify(result, null, 2));
}
