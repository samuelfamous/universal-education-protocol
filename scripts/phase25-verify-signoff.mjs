#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DISALLOWED_HOST_PATTERNS = [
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

const DISALLOWED_INTERNAL_SIGNER_PATTERNS = [
  "omnied.org",
  "uep-internal",
  "platform-operator",
  "system-bootstrap",
];

const REQUIRED_PHASE24_CRITERIA = [
  "provisional_to_verified_independent_approval",
  "scoped_oidc_admin_binding",
  "append_only_sqlite_audit_trail",
  "canonical_sis_adapter_conformance",
  "cross_institution_issuance_and_verification",
  "adversarial_cross_tenant_isolation",
  "backup_and_recovery_rto_rpo",
  "operational_security_posture",
];

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--signoff") args.signoffPath = argv[++i];
    else if (token === "--config") args.configPath = argv[++i];
    else if (token === "--metrics") args.metricsPath = argv[++i];
    else if (token === "--db") args.dbPath = argv[++i];
    else if (token === "--skip-permissions-check") args.skipPermissionsCheck = true;
    else if (token === "--help" || token === "-h") args.help = true;
  }
  return args;
}

function validateExternalHttpsUrl(urlValue, label, reasons) {
  const trimmed = String(urlValue ?? "").trim();
  if (!trimmed.startsWith("https://")) {
    reasons.push(`${label} must use https:// (got: "${trimmed}")`);
    return;
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    reasons.push(`${label} is not a valid URL (got: "${trimmed}")`);
    return;
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes(".")) {
    reasons.push(`${label} must have a public FQDN hostname (got: "${host}")`);
    return;
  }
  for (const pattern of DISALLOWED_HOST_PATTERNS) {
    if (host === pattern || host.endsWith(`.${pattern}`) || host.includes(pattern)) {
      reasons.push(`${label} contains disallowed placeholder/local host "${pattern}": ${host}`);
    }
  }
}

function validatePosixStoragePermissions(dbPath, reasons) {
  const resolvedDb = resolve(dbPath);
  const parentDir = dirname(resolvedDb);
  const dirMode = statSync(parentDir).mode & 0o777;
  const fileMode = statSync(resolvedDb).mode & 0o777;
  if (dirMode !== 0o700) {
    reasons.push(`SQLite directory permissions must be 0700 (got: 0${dirMode.toString(8)})`);
  }
  if (fileMode !== 0o600) {
    reasons.push(`SQLite database file permissions must be 0600 (got: 0${fileMode.toString(8)})`);
  }
}

function inspectSqliteDeployment(dbPath, expected, reasons) {
  const resolvedDb = resolve(dbPath);
  if (!existsSync(resolvedDb) || !statSync(resolvedDb).isFile()) {
    reasons.push(`SQLite database file not found at ${resolvedDb}`);
    return { triggerCount: 0, journalMode: null, institutionStatus: null };
  }

  const db = new DatabaseSync(resolvedDb, { readOnly: true });
  try {
    const journalRow = db.prepare("PRAGMA journal_mode").get();
    const journalMode = String(journalRow?.journal_mode ?? "").toLowerCase();
    if (journalMode !== "wal") {
      reasons.push(`SQLite journal_mode must be wal (got: "${journalMode}")`);
    }

    const triggers = db
      .prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'trigger'")
      .all();
    const abortTriggers = triggers.filter((t) =>
      /RAISE\s*\(\s*ABORT/i.test(String(t.sql ?? ""))
    );
    if (abortTriggers.length < 6) {
      reasons.push(`Expected at least 6 append-only ABORT triggers in SQLite (found: ${abortTriggers.length})`);
    }

    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((r) => r.name)
    );

    let institutionStatus = null;
    if (tables.has("institutions")) {
      const instRow = db
        .prepare("SELECT institution_id, tenant_id, status FROM institutions WHERE institution_id = ?")
        .get(expected.institutionId);
      if (!instRow) {
        reasons.push(`Institution "${expected.institutionId}" not found in SQLite institutions table`);
      } else {
        if (instRow.tenant_id !== expected.tenantId) {
          reasons.push(`SQLite institution tenant_id mismatch (expected "${expected.tenantId}", got "${instRow.tenant_id}")`);
        }
        institutionStatus = String(instRow.status ?? "").toUpperCase();
        if (institutionStatus !== "ACTIVE") {
          reasons.push(`Institution "${expected.institutionId}" must be ACTIVE in SQLite (got: "${institutionStatus}")`);
        }
      }
    } else {
      reasons.push("SQLite database missing required institutions authority table");
    }

    return {
      triggerCount: abortTriggers.length,
      journalMode,
      institutionStatus,
    };
  } finally {
    db.close();
  }
}

export function verifyExternalSignoffPromotion(options) {
  const {
    signoffPath,
    configPath,
    metricsPath,
    dbPath,
    skipPermissionsCheck = false,
  } = options ?? {};

  const reasons = [];

  if (!signoffPath || !existsSync(signoffPath)) {
    reasons.push(`Missing signoff JSON file: ${signoffPath}`);
  }
  if (!configPath || !existsSync(configPath)) {
    reasons.push(`Missing external integration config JSON file: ${configPath}`);
  }
  if (!dbPath) {
    reasons.push("Missing required --db <sqlite-path> argument");
  }

  if (reasons.length > 0) {
    return Object.freeze({
      status: "HOLD_PENDING_EVIDENCE",
      promoted: false,
      evaluatedAt: new Date().toISOString(),
      reasons,
    });
  }

  const signoff = JSON.parse(readFileSync(signoffPath, "utf8"));
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const metrics = metricsPath && existsSync(metricsPath)
    ? JSON.parse(readFileSync(metricsPath, "utf8"))
    : signoff.valueMetrics;

  const institutionId = String(signoff.independentInstitutionId ?? "").trim();
  const tenantId = String(signoff.tenantId ?? config.tenantId ?? "").trim();

  if (!institutionId) reasons.push("Signoff missing independentInstitutionId");
  if (!tenantId) reasons.push("Signoff and config missing tenantId");
  if (config.institutionId !== institutionId) {
    reasons.push(`Config institutionId ("${config.institutionId}") does not match signoff ("${institutionId}")`);
  }
  if (config.tenantId !== tenantId) {
    reasons.push(`Config tenantId ("${config.tenantId}") does not match signoff ("${tenantId}")`);
  }

  // 1. Validate external integration config
  validateExternalHttpsUrl(config.oidcIssuer, "config.oidcIssuer", reasons);
  validateExternalHttpsUrl(config.sisEndpointUrl, "config.sisEndpointUrl", reasons);
  if (!String(config.oidcSubject ?? "").trim()) {
    reasons.push("Config missing oidcSubject");
  }

  // 2. Validate completed external attestation (reject unpopulated template)
  const attestation = signoff.attestation ?? {};
  if (signoff.currentEvaluation?.status === "PENDING_INDEPENDENT_EVIDENCE" && !attestation.attestedBy) {
    reasons.push("Signoff is still an unattested PENDING_INDEPENDENT_EVIDENCE template");
  }
  const attestedBy = String(attestation.attestedBy ?? "").trim();
  const attestationRole = String(attestation.attestationRole ?? "").trim();
  const attestedAt = String(attestation.attestedAt ?? "").trim();
  const attestationStatement = String(attestation.attestationStatement ?? "").trim();
  const evidenceDigest = String(attestation.evidenceDigest ?? "").trim();

  if (!attestedBy) reasons.push("Attestation missing attestedBy");
  if (!attestationRole) reasons.push("Attestation missing attestationRole");
  if (!attestedAt || Number.isNaN(Date.parse(attestedAt))) {
    reasons.push("Attestation missing valid ISO-8601 attestedAt timestamp");
  }
  if (attestationStatement.length < 20) {
    reasons.push("Attestation statement must be a substantive external attestation (>= 20 chars)");
  }
  if (!/^[a-f0-9]{64}$/i.test(evidenceDigest)) {
    reasons.push("Attestation evidenceDigest must be a 64-character SHA-256 hex digest");
  }
  for (const internalPattern of DISALLOWED_INTERNAL_SIGNER_PATTERNS) {
    if (attestedBy.toLowerCase().includes(internalPattern)) {
      reasons.push(`Self-approval blocked: attestedBy ("${attestedBy}") matches platform-internal pattern "${internalPattern}"`);
    }
  }

  // 3. Validate all 8 Phase 24 acceptance criteria passed
  const criteriaResults = signoff.criteriaResults ?? {};
  for (const criterion of REQUIRED_PHASE24_CRITERIA) {
    if (criteriaResults[criterion] !== true) {
      reasons.push(`Required Phase 24 acceptance criterion not satisfied: ${criterion}`);
    }
  }

  // 4. Validate institutional value metrics
  if (!metrics || typeof metrics !== "object") {
    reasons.push("Missing institutional value metrics (provide --metrics or signoff.valueMetrics)");
  } else {
    if (typeof metrics.recordsIssued !== "number" || metrics.recordsIssued < 1) {
      reasons.push("Value metrics require recordsIssued >= 1");
    }
    if (typeof metrics.crossInstitutionVerifications !== "number" || metrics.crossInstitutionVerifications < 1) {
      reasons.push("Value metrics require crossInstitutionVerifications >= 1");
    }
    if (typeof metrics.manualVerificationMinutesSaved !== "number" || metrics.manualVerificationMinutesSaved <= 0) {
      reasons.push("Value metrics require manualVerificationMinutesSaved > 0");
    }
    if (typeof metrics.unauthorizedAccessIncidents !== "number" || metrics.unauthorizedAccessIncidents !== 0) {
      reasons.push("Value metrics require unauthorizedAccessIncidents === 0");
    }
  }

  // 5. Validate SQLite deployment posture & permissions
  if (dbPath && existsSync(dbPath) && !skipPermissionsCheck) {
    validatePosixStoragePermissions(dbPath, reasons);
  }
  const sqliteSummary = dbPath
    ? inspectSqliteDeployment(dbPath, { institutionId, tenantId }, reasons)
    : { triggerCount: 0, journalMode: null, institutionStatus: null };

  if (reasons.length > 0) {
    return Object.freeze({
      status: "HOLD_PENDING_EVIDENCE",
      promoted: false,
      institutionId: institutionId || null,
      tenantId: tenantId || null,
      evaluatedAt: new Date().toISOString(),
      reasons,
    });
  }

  return Object.freeze({
    status: "GO_PRODUCTION_PILOT",
    promoted: true,
    institutionId,
    tenantId,
    attestedBy,
    attestationRole,
    attestedAt,
    evidenceDigest,
    sqlite: sqliteSummary,
    valueMetrics: {
      recordsIssued: metrics.recordsIssued,
      crossInstitutionVerifications: metrics.crossInstitutionVerifications,
      manualVerificationMinutesSaved: metrics.manualVerificationMinutesSaved,
      unauthorizedAccessIncidents: metrics.unauthorizedAccessIncidents,
    },
    evaluatedAt: new Date().toISOString(),
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      "Usage: node scripts/phase25-verify-signoff.mjs --signoff <path> --config <path> --db <sqlite-path> [--metrics <path>]"
    );
    process.exit(0);
  }
  const result = verifyExternalSignoffPromotion(args);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.promoted ? 0 : 1);
}
