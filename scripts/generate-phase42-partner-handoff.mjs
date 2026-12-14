import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const BLOCKED_DOMAINS = [
  "example.com",
  "example.org",
  "example.net",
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
  const sorted = {};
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
  if (parsed.protocol !== "https:") {
    throw new Error(`${label} must use https:// (got ${parsed.protocol})`);
  }
  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_DOMAINS.some((p) => host === p || host.endsWith(p) || host.includes(p))) {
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
  generatedAt = new Date().toISOString(),
  challengeTtlSeconds = 900,
} = {}) {
  if (!outDir || !tenantId || !institutionId || !institutionName || !institutionDomain || !oidcIssuerUrl) {
    throw new Error(
      "outDir, tenantId, institutionId, institutionName, institutionDomain, and oidcIssuerUrl are required"
    );
  }

  const normalizedIssuer = validateExternalHttpsUrl(oidcIssuerUrl, "oidcIssuerUrl");
  const normalizedDomain = institutionDomain.trim().toLowerCase();
  if (
    !normalizedDomain.includes(".") ||
    BLOCKED_DOMAINS.some((p) => normalizedDomain === p || normalizedDomain.endsWith(p))
  ) {
    throw new Error("institutionDomain must be a valid external institutional domain");
  }

  fs.mkdirSync(outDir, { recursive: true });

  const challenge = {
    nonce: crypto.randomBytes(24).toString("hex"),
    issuedAt: generatedAt,
    expiresAt: new Date(Date.parse(generatedAt) + challengeTtlSeconds * 1000).toISOString(),
  };

  const manifestObj = {
    schemaVersion: "omnied.phase42-partner-onboarding.v2",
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
      tenantId: tenantId.trim(),
      institutionId: institutionId.trim(),
      institutionName: institutionName.trim(),
      institutionDomain: normalizedDomain,
      initialGovernanceStatus: "PROVISIONAL",
    },
    identityFederation: {
      oidcIssuerUrl: normalizedIssuer,
      discoveryEndpoint: `${normalizedIssuer}/.well-known/openid-configuration`,
      expectedAudience: oidcAudience.trim(),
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
    tenantId: tenantId.trim(),
    issuerInstitutionId: institutionId.trim(),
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

  const checklistMd = [
    "# OmniEd Phase 42 External Institutional Partner Deployment & Signoff Checklist",
    "",
    `- **Tenant ID:** \`${tenantId.trim()}\``,
    `- **Institution:** ${institutionName.trim()} (\`${institutionId.trim()}\` / \`${normalizedDomain}\`)`,
    `- **OIDC Issuer:** \`${normalizedIssuer}\``,
    `- **Challenge Nonce:** \`${challenge.nonce}\` (expires \`${challenge.expiresAt}\`)`,
    "- **Deployment Profile:** Single Authoritative SQLite (`0700` directory, `0600` database file, isolated backup directory)",
    "",
    "## 1. Pre-Deployment & Environment Hardening (Waves 42.1 – 42.2)",
    "- [ ] Provision dedicated host with Node.js >= 22.x and `NODE_ENV=production`.",
    "- [ ] Set `UEP_DATABASE_PATH` inside a `0700` directory and verify SQLite file mode is `0600`.",
    "- [ ] Configure `UEP_BACKUP_DIR` outside the live SQLite directory.",
    "",
    "## 2. Real-Device Hardware Keystore Validation (Wave 42.3)",
    "- [ ] Run `npm run verify:wave42-3 -- --require-real-device` on target pilot hardware and attach a cryptographically signed receipt.",
    '- [ ] Confirm `classification === "VERIFIED_REAL_DEVICE"` and bind to the active challenge nonce.',
    "",
    "## 3. Institutional OIDC & SIS Records Exchange Integration (Wave 42.4)",
    `- [ ] Confirm \`${normalizedIssuer}/.well-known/openid-configuration\` serves HTTPS metadata, asymmetric JWKS, and a verified token/challenge proof.`,
    "- [ ] Verify SIS payloads use pseudonymous learner references only and carry a signed exchange receipt.",
    "",
    "## 4. Operational Backup, Restore & Safeguarding Readiness (Wave 42.5)",
    "- [ ] Run `npm run recovery:exercise` and verify RPO/RTO bounds and post-restore triggers with a signed drill receipt.",
    "",
    "## 5. Independent External Institutional Signoff",
    "- [ ] Sign `04-external-institutional-signoff-attestation.json` with a trusted institutional officer key outside OmniEd.",
    `- [ ] Run \`npm run handoff:verify -- --dir ${outDir}\` before promotion.`,
    "",
  ].join("\n");

  const manifestJson = JSON.stringify(manifestObj, null, 2) + "\n";
  const sisSampleJson = JSON.stringify(sisSampleObj, null, 2) + "\n";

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
    status: "PENDING_EXTERNAL_ATTESTATION",
    tenantId: tenantId.trim(),
    institutionId: institutionId.trim(),
    institutionDomain: normalizedDomain,
    challenge,
    evidenceBundleDigest,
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

  fs.writeFileSync(file04, JSON.stringify(attestationObj, null, 2) + "\n", "utf8");

  return Object.freeze({
    outDir,
    evidenceBundleDigest,
    challenge,
    files: Object.freeze([file01, file02, file03, file04]),
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  const result = generatePhase42PartnerHandoffPacket({
    outDir: args["out-dir"] ?? "artifacts/phase42-partner-handoff",
    tenantId: args["tenant-id"] ?? "tenant-partner-01",
    institutionId: args["institution-id"] ?? "inst-partner-01",
    institutionName: args["institution-name"] ?? "Partner Higher Education Institution",
    institutionDomain: args["institution-domain"] ?? "partner-university.edu",
    oidcIssuerUrl: args["oidc-issuer-url"] ?? args["oidc-issuer"] ?? "https://sso.partner-university.edu",
    oidcAudience: args["oidc-audience"] ?? "omnied-institutional-api",
  });
  console.log(JSON.stringify({ status: "GENERATED", ...result }, null, 2));
}