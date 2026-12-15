import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const BLOCKED_DOMAINS = [
  "example.com",
  "example.org",
  "example.net",
  "demo-synthetic.edu",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  ".local",
  ".test",
  ".invalid",
  "mock",
  "simulated",
  "stub",
  "dummy",
  "placeholder",
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i += 1;
      }
    }
  }
  return args;
}

export function canonicalizeValue(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  const sorted = Object.create(null);
  for (const key of Object.keys(value).sort()) {
    sorted[key] = canonicalizeValue(value[key]);
  }
  return sorted;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalizeValue(value));
}

export function sha256Hex(content) {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export function signCanonicalPayload(payload, privateKeyPem, keyId = "institutional-signoff-key-1") {
  const digest = sha256Hex(canonicalJson(payload));
  const signature = crypto.sign(null, Buffer.from(digest, "utf8"), privateKeyPem).toString("base64");
  return {
    keyId,
    algorithm: "Ed25519",
    payloadDigest: digest,
    signature,
  };
}

export function validateExternalHttpsUrl(rawUrl, label) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`${label} must be a valid URL`);
  }

  if (parsed.protocol !== "https:") throw new Error(`${label} must use https://`);
  if (parsed.username || parsed.password) throw new Error(`${label} must not contain embedded credentials`);
  if (parsed.search || parsed.hash) throw new Error(`${label} must not contain a query string or fragment`);
  if (parsed.port && parsed.port !== "443") throw new Error(`${label} must use the standard HTTPS port`);

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
  const ipv6 = host.includes(":");
  if (ipv4 || ipv6 || !host.includes(".")) throw new Error(`${label} must use a public DNS hostname, not an IP literal`);

  const labels = host.split(".");
  if (labels.some((part) => !part || part.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part))) {
    throw new Error(`${label} contains an invalid DNS hostname`);
  }
  if (BLOCKED_DOMAINS.some((blocked) => host === blocked || host.endsWith(blocked) || host.split(".").includes(blocked))) {
    throw new Error(`${label} cannot use localhost, placeholder, or simulated domains: ${host}`);
  }

  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

export function createSignedReceipt({
  wave,
  tenantId,
  institutionId,
  institutionDomain,
  evidenceBundleDigest,
  challenge,
  claim,
  signerPrivateKeyPem,
  signerKeyId = "verifier-receipt-key-1",
  signedAt = new Date().toISOString(),
  expiresAt,
}) {
  const effectiveExpiry =
    expiresAt ?? new Date(Date.parse(signedAt) + 15 * 60 * 1000).toISOString();
  const unsignedReceipt = {
    wave,
    tenantId,
    institutionId,
    institutionDomain,
    evidenceBundleDigest,
    challenge,
    claim,
    signedAt,
    expiresAt: effectiveExpiry,
  };
  if (!signerPrivateKeyPem) {
    return {
      ...unsignedReceipt,
      proof: null,
    };
  }
  return {
    ...unsignedReceipt,
    proof: signCanonicalPayload(unsignedReceipt, signerPrivateKeyPem, signerKeyId),
  };
}

export function generatePhase42PartnerHandoffPacket({
  outDir,
  tenantId,
  institutionId,
  institutionName,
  institutionDomain,
  oidcIssuerUrl,
  oidcAudience = "omnied-institutional-api",
  demonstration = false,
  generatedAt = new Date().toISOString(),
  challengeTtlSeconds = 900,
} = {}) {
  const isDemonstration = Boolean(demonstration);
  if (!Number.isSafeInteger(challengeTtlSeconds) || challengeTtlSeconds < 60 || challengeTtlSeconds > 3600) {
    throw new TypeError("challengeTtlSeconds must be an integer between 60 and 3600");
  }
  const generatedAtMs = Date.parse(generatedAt);
  if (!Number.isFinite(generatedAtMs) || new Date(generatedAtMs).toISOString() !== generatedAt) {
    throw new TypeError("generatedAt must be a canonical UTC ISO timestamp");
  }
  if (typeof oidcAudience !== "string" || !oidcAudience.trim()) {
    throw new TypeError("oidcAudience must be a non-empty string");
  }
  let resolvedTenantId;
  let resolvedInstitutionId;
  let resolvedInstitutionName;
  let resolvedInstitutionDomain;
  let normalizedIssuer;

  if (isDemonstration) {
    if (!outDir) {
      throw new Error("outDir is required");
    }
    resolvedTenantId = "DEMO_SYNTHETIC_TENANT_000";
    resolvedInstitutionId = "DEMO_SYNTHETIC_INSTITUTION_000";
    resolvedInstitutionName = "DEMONSTRATION ONLY - Synthetic Non-Institutional Packet";
    resolvedInstitutionDomain = "demo-synthetic.edu";
    normalizedIssuer = "https://sso.demo-synthetic.edu";
  } else {
    if (!outDir || !tenantId || !institutionId || !institutionName || !institutionDomain || !oidcIssuerUrl) {
      throw new Error(
        "outDir, tenantId, institutionId, institutionName, institutionDomain, and oidcIssuerUrl are required unless demonstration: true is explicitly set"
      );
    }
    resolvedTenantId = String(tenantId).trim();
    resolvedInstitutionId = String(institutionId).trim();
    resolvedInstitutionName = String(institutionName).trim();
    resolvedInstitutionDomain = String(institutionDomain).trim().toLowerCase();
    if (!resolvedTenantId || !resolvedInstitutionId || !resolvedInstitutionName) {
      throw new Error("Institution-specific tenant, institution, and name values must be non-empty");
    }
    if (
      resolvedTenantId.startsWith("DEMO_SYNTHETIC_") ||
      resolvedInstitutionId.startsWith("DEMO_SYNTHETIC_") ||
      resolvedInstitutionDomain === "demo-synthetic.edu"
    ) {
      throw new Error("Synthetic demonstration identifiers cannot be used for an institution-specific packet");
    }
    normalizedIssuer = validateExternalHttpsUrl(oidcIssuerUrl, "oidcIssuerUrl");
    const domainLabels = resolvedInstitutionDomain.split(".");
    if (
      domainLabels.length < 2 ||
      domainLabels.some((label) => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(resolvedInstitutionDomain) ||
      resolvedInstitutionDomain.includes(":") ||
      BLOCKED_DOMAINS.some((blocked) => resolvedInstitutionDomain === blocked || resolvedInstitutionDomain.endsWith(blocked) || domainLabels.includes(blocked))
    ) {
      throw new Error("institutionDomain must be a valid public institutional DNS domain");
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const packetMode = isDemonstration ? "DEMONSTRATION_SYNTHETIC" : "INSTITUTION_SPECIFIC";
  const syntheticDemonstrationOnly = isDemonstration;

  const challenge = {
    nonce: crypto.randomBytes(24).toString("hex"),
    issuedAt: generatedAt,
    expiresAt: new Date(Date.parse(generatedAt) + challengeTtlSeconds * 1000).toISOString(),
  };

  const manifestObj = {
    schemaVersion: "omnied.phase42-partner-onboarding.v2",
    packetMode,
    syntheticDemonstrationOnly,
    generatedAt,
    challenge,
    deploymentProfile: {
      architecture: "single-authoritative-sqlite",
      requiredDirectoryMode: "0700",
      requiredDatabaseFileMode: "0600",
      offHostBackupIsolationRequired: true,
      strictProvenanceRequired: true,
    },
    institution: {
      tenantId: resolvedTenantId,
      institutionId: resolvedInstitutionId,
      institutionName: resolvedInstitutionName,
      institutionDomain: resolvedInstitutionDomain,
      initialGovernanceStatus: "PROVISIONAL",
    },
    identityFederation: {
      oidcIssuerUrl: normalizedIssuer,
      discoveryEndpoint: `${normalizedIssuer}/.well-known/openid-configuration`,
      expectedAudience: String(oidcAudience).trim(),
      allowedJwtAlgorithms: ["RS256", "ES256", "EdDSA"],
      symmetricAlgorithmsProhibited: true,
    },
    governanceBoundaries: {
      selfApprovalProhibited: true,
      offlineAcceptanceWithoutServerDispositionProhibited: true,
      automatedAcademicCreditDecisionsProhibited: true,
      childSafeguardingDualHumanReviewRequired: true,
    },
  };

  const sisSampleObj = {
    schemaVersion: "omnied.sis-records-exchange-sample.v2",
    sampleClassification: "ILLUSTRATIVE_NON_AUTHORITATIVE_SAMPLE",
    illustrativeNote: "Illustrative schema sample only; does not represent a live SIS exchange or authoritative institutional receipt.",
    packetMode,
    syntheticDemonstrationOnly,
    tenantId: resolvedTenantId,
    issuerInstitutionId: resolvedInstitutionId,
    recipientInstitutionId: "REPLACE_WITH_COUNTERPARTY_INSTITUTION_ID",
    pseudonymousLearnerRef: "lrn-anon-sample-0001",
    canonicalRecordId: "rec-enrollment-summary-2026-001",
    recordType: "ENROLLMENT_AND_COMPLETION_SUMMARY",
    termCode: "2026-FALL",
    automatedCreditDecisionBlocked: true,
    prohibitedPiiFieldsOmitted: [
      "ssn",
      "email",
      "dateOfBirth",
      "legalName",
      "homeAddress",
      "phoneNumber",
    ],
  };

  const modeSummary = syntheticDemonstrationOnly
    ? "SYNTHETIC DEMONSTRATION ONLY - NOT FOR REAL INSTITUTIONAL ONBOARDING"
    : "Institution-Specific Onboarding Packet";

  const bt = String.fromCharCode(96);
  const checklistMd = [
    "# OmniEd Phase 42 External Institutional Partner Deployment & Signoff Checklist",
    "",
    "- **Packet Mode:** " + bt + packetMode + bt + " (" + modeSummary + ")",
    "- **Tenant ID:** " + bt + resolvedTenantId + bt,
    "- **Institution:** " + resolvedInstitutionName + " (" + bt + resolvedInstitutionId + bt + " / " + bt + resolvedInstitutionDomain + bt + ")",
    "- **OIDC Issuer:** " + bt + normalizedIssuer + bt,
    "- **Challenge Nonce:** " + bt + challenge.nonce + bt + " (expires " + bt + challenge.expiresAt + bt + " - generate a fresh packet if expired prior to external participation)",
    "- **Deployment Profile:** Single Authoritative SQLite (0700 directory, 0600 database file, isolated backup directory)",
    "- **SIS Sample Status:** Illustrative non-authoritative schema sample (02-canonical-sis-sample-payload.json); not a live institutional exchange receipt.",
    "",
    "## 1. Phase 42.5 - Live Institutional Connectivity (OIDC, Federation & SIS)",
    "- [ ] Confirm " + bt + normalizedIssuer + "/.well-known/openid-configuration" + bt + " serves HTTPS metadata, asymmetric JWKS, and verified token/challenge proof.",
    "- [ ] Verify cross-tenant/cross-institution federation isolation and idempotent, conflict-safe SIS exchange handling.",
    "",
    "## 2. Phase 42.6 - Operational Resilience & Low-Data Acceptance",
    "- [ ] Provision host with Node.js >= 22.x and NODE_ENV=production, UEP_DATABASE_PATH inside 0700 (0600 SQLite file), and isolated UEP_BACKUP_DIR.",
    "- [ ] Run npm run recovery:exercise and verify RPO/RTO bounds, post-restore triggers, offline/safeguarding controls, and metered-network behavior.",
    "",
    "## 3. Phase 42.7 - Independent Institutional Acceptance & Signoff",
    "- [ ] Compute the acceptance evidence digest from the final signed stage records, verified artifact bundles, institutional journey evidence, governance/offline evidence, readiness conditions, and trust-store identity; place it in acceptanceEvidenceDigest before signing.",
    "- [ ] Have an authorized external institutional officer sign 04-external-institutional-signoff-attestation.json with an Ed25519 key before expiresAt. The signature must cover both evidenceBundleDigest and acceptanceEvidenceDigest.",
    "- [ ] Submit the signed packet to the trusted server-side verifier with institution authority, live OIDC verification, and atomic durable challenge replay protection; the standalone CLI is diagnostic only and cannot establish these trust dependencies.",
    "- [ ] Run " + bt + "npm run verify:wave42-7" + bt + " through the trusted institutional acceptance workflow before any pilot decision.",
    "",
  ].join(String.fromCharCode(10));

  const manifestJson = JSON.stringify(manifestObj, null, 2) + String.fromCharCode(10);
  const sisSampleJson = JSON.stringify(sisSampleObj, null, 2) + String.fromCharCode(10);

  const file01 = path.join(outDir, "01-institutional-onboarding-manifest.json");
  const file02 = path.join(outDir, "02-canonical-sis-sample-payload.json");
  const file03 = path.join(outDir, "03-phase42-pilot-deployment-checklist.md");
  const file04 = path.join(outDir, "04-external-institutional-signoff-attestation.json");

  fs.writeFileSync(file01, manifestJson, "utf8");
  fs.writeFileSync(file02, sisSampleJson, "utf8");
  fs.writeFileSync(file03, checklistMd, "utf8");

  const evidenceBundleDigest = sha256Hex(manifestJson + sisSampleJson + checklistMd);

  const attestationObj = {
    schemaVersion: "omnied.phase42-external-signoff.v2",
    packetMode,
    syntheticDemonstrationOnly,
    status: "PENDING_EXTERNAL_ATTESTATION",
    tenantId: resolvedTenantId,
    institutionId: resolvedInstitutionId,
    institutionDomain: resolvedInstitutionDomain,
    challenge,
    evidenceBundleDigest,
    acceptanceEvidenceDigest: "",
    selfApproved: false,
    internalAuthorSignoff: false,
    authorizedOfficerId: "",
    authorizedOfficerRole: "",
    attestedAt: "",
    expiresAt: "",
    wave42VerificationReceipts: {
      wave42_1_cleanConfigVerified: null,
      wave42_2_sqliteRehearsalVerified: null,
      wave42_3_realDeviceAttestationReceipt: null,
      wave42_4_externalOidcAndSisReceipt: null,
      wave42_5_restoreDrillReceipt: null,
    },
    institutionalSignature: null,
  };

  fs.writeFileSync(file04, JSON.stringify(attestationObj, null, 2) + String.fromCharCode(10), "utf8");

  return Object.freeze({
    outDir,
    packetMode,
    syntheticDemonstrationOnly,
    evidenceBundleDigest,
    challenge,
    files: Object.freeze([file01, file02, file03, file04]),
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  const isDemo = Boolean(args["demo"]);
  const result = generatePhase42PartnerHandoffPacket({
    outDir: args["out-dir"] ?? (isDemo ? "artifacts/phase42-demo-handoff" : undefined),
    tenantId: args["tenant-id"],
    institutionId: args["institution-id"],
    institutionName: args["institution-name"],
    institutionDomain: args["institution-domain"],
    oidcIssuerUrl: args["oidc-issuer-url"] ?? args["oidc-issuer"],
    oidcAudience: args["oidc-audience"] ?? "omnied-institutional-api",
    demonstration: isDemo,
  });
  console.log(JSON.stringify({ status: "GENERATED", ...result }, null, 2));
}
