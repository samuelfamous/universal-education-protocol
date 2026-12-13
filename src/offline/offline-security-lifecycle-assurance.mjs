import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { KEY_PROTECTION_LEVEL, assertDeviceKeyProvider } from "./device-key-provider.mjs";

export const JOURNAL_METADATA_EXPOSURE_TIER = Object.freeze({
  ENCRYPTED_AT_REST: "encrypted_at_rest",
  INTEGRITY_CHAIN_ANCHOR: "integrity_chain_anchor",
  ROUTING_AND_SCOPE_PLAINTEXT: "routing_and_scope_plaintext",
  PSEUDONYMIZE_ON_EXPORT: "pseudonymize_on_export",
  STRIP_ON_EXPORT: "strip_on_export"
});

export const JOURNAL_COLUMN_CLASSIFICATION = Object.freeze({
  action_id: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  tenant_id: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  record_scope: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  record_owner_institution_id: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  platform_system_scope: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  device_id: JOURNAL_METADATA_EXPOSURE_TIER.PSEUDONYMIZE_ON_EXPORT,
  device_sequence: JOURNAL_METADATA_EXPOSURE_TIER.INTEGRITY_CHAIN_ANCHOR,
  actor_ref: JOURNAL_METADATA_EXPOSURE_TIER.PSEUDONYMIZE_ON_EXPORT,
  domain: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  operation_type: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  action_schema_version: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  event_id: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  idempotency_key: JOURNAL_METADATA_EXPOSURE_TIER.STRIP_ON_EXPORT,
  correlation_id: JOURNAL_METADATA_EXPOSURE_TIER.STRIP_ON_EXPORT,
  causation_id: JOURNAL_METADATA_EXPOSURE_TIER.STRIP_ON_EXPORT,
  payload_digest: JOURNAL_METADATA_EXPOSURE_TIER.INTEGRITY_CHAIN_ANCHOR,
  payload_json: JOURNAL_METADATA_EXPOSURE_TIER.ENCRYPTED_AT_REST,
  event_json: JOURNAL_METADATA_EXPOSURE_TIER.ENCRYPTED_AT_REST,
  prev_chain_hash: JOURNAL_METADATA_EXPOSURE_TIER.INTEGRITY_CHAIN_ANCHOR,
  chain_hash: JOURNAL_METADATA_EXPOSURE_TIER.INTEGRITY_CHAIN_ANCHOR,
  authority_revision: JOURNAL_METADATA_EXPOSURE_TIER.INTEGRITY_CHAIN_ANCHOR,
  authority_expires_at: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  lifecycle_state: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  attempt_count: JOURNAL_METADATA_EXPOSURE_TIER.STRIP_ON_EXPORT,
  last_message_id: JOURNAL_METADATA_EXPOSURE_TIER.STRIP_ON_EXPORT,
  server_submission_id: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  server_disposition: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  last_server_evidence_ref: JOURNAL_METADATA_EXPOSURE_TIER.STRIP_ON_EXPORT,
  authoritative_acceptance: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  occurred_at: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  captured_at: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT,
  updated_at: JOURNAL_METADATA_EXPOSURE_TIER.ROUTING_AND_SCOPE_PLAINTEXT
});

function pseudonymizeIdentifier(value, salt) {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const digest = createHash("sha256").update(salt + "|" + value.trim()).digest("hex").slice(0, 16);
  return "anon:" + digest;
}

export function auditJournalMetadataExposure(rawRow) {
  if (!rawRow || typeof rawRow !== "object") {
    throw new TypeError("rawRow object is required.");
  }
  const unencryptedSensitiveColumns = [];
  const exposedPlaintextColumns = [];
  const unknownColumns = [];
  for (const [col, val] of Object.entries(rawRow)) {
    const tier = JOURNAL_COLUMN_CLASSIFICATION[col];
    if (!tier) {
      unknownColumns.push(col);
      continue;
    }
    if (tier === JOURNAL_METADATA_EXPOSURE_TIER.ENCRYPTED_AT_REST) {
      let isEncrypted = false;
      if (typeof val === "string") {
        try {
          const parsed = JSON.parse(val);
          isEncrypted = Boolean(parsed && (parsed.__local_data_protection === true || parsed.__encrypted_at_rest === true));
        } catch {
          isEncrypted = false;
        }
      }
      if (!isEncrypted) {
        unencryptedSensitiveColumns.push(col);
      }
    } else if (val !== null && val !== undefined) {
      exposedPlaintextColumns.push(col);
    }
  }
  return Object.freeze({
    compliant: unencryptedSensitiveColumns.length === 0 && unknownColumns.length === 0,
    unencrypted_sensitive_columns: Object.freeze(unencryptedSensitiveColumns),
    exposed_plaintext_columns: Object.freeze(exposedPlaintextColumns),
    unknown_columns: Object.freeze(unknownColumns)
  });
}

export function minimizeJournalRecordForExport(rawRow, { pseudonymSalt } = {}) {
  if (!rawRow || typeof rawRow !== "object") {
    throw new TypeError("rawRow object is required.");
  }
  if (typeof pseudonymSalt !== "string" || pseudonymSalt.trim().length < 16) {
    throw new TypeError("pseudonymSalt must be a string of at least 16 characters.");
  }
  const minimized = {};
  for (const [col, val] of Object.entries(rawRow)) {
    const tier = JOURNAL_COLUMN_CLASSIFICATION[col];
    if (!tier || tier === JOURNAL_METADATA_EXPOSURE_TIER.STRIP_ON_EXPORT) {
      continue;
    }
    if (tier === JOURNAL_METADATA_EXPOSURE_TIER.PSEUDONYMIZE_ON_EXPORT) {
      minimized[col] = pseudonymizeIdentifier(val, pseudonymSalt);
      continue;
    }
    minimized[col] = val;
  }
  return Object.freeze(minimized);
}

export function enforceSqliteStorageBoundary(dbPath, { additionalArtifactPaths = [] } = {}) {
  if (typeof dbPath !== "string" || dbPath === ":memory:" || dbPath.startsWith("file:")) {
    return Object.freeze({ enforced: false, reason: "in_memory_or_uri_database" });
  }
  const resolved = path.resolve(dbPath);
  const parentDir = path.dirname(resolved);
  fs.mkdirSync(parentDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(parentDir, 0o700);
  const targets = [resolved, resolved + "-wal", resolved + "-shm", resolved + "-journal", ...additionalArtifactPaths.map((p) => path.resolve(p))];
  const hardenedFiles = [];
  for (const filePath of targets) {
    if (fs.existsSync(filePath)) {
      fs.chmodSync(filePath, 0o600);
      hardenedFiles.push(filePath);
    }
  }
  return Object.freeze({ enforced: true, directory: parentDir, hardened_files: Object.freeze(hardenedFiles) });
}

export function auditStorageBoundaryArtifacts(dbPath, { additionalArtifactPaths = [], forbiddenTempPatterns = [".tmp", ".bak", ".dump", ".sql"] } = {}) {
  if (typeof dbPath !== "string" || dbPath === ":memory:" || dbPath.startsWith("file:")) {
    return Object.freeze({ compliant: true, violations: Object.freeze([]), checked_paths: Object.freeze([]) });
  }
  const resolved = path.resolve(dbPath);
  const parentDir = path.dirname(resolved);
  const violations = [];
  const checkedPaths = [];
  if (fs.existsSync(parentDir)) {
    const dirStat = fs.statSync(parentDir);
    checkedPaths.push(parentDir);
    if ((dirStat.mode & 0o077) !== 0) {
      violations.push("Directory " + parentDir + " exposes group/other permissions (mode " + (dirStat.mode & 0o777).toString(8) + ").");
    }
    for (const entry of fs.readdirSync(parentDir)) {
      const lower = entry.toLowerCase();
      if (forbiddenTempPatterns.some((suffix) => lower.endsWith(suffix))) {
        violations.push("Unscrubbed temporary or backup artifact found in protected storage directory: " + entry);
      }
    }
  }
  const candidates = [resolved, resolved + "-wal", resolved + "-shm", resolved + "-journal", ...additionalArtifactPaths.map((p) => path.resolve(p))];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      const st = fs.statSync(filePath);
      checkedPaths.push(filePath);
      if ((st.mode & 0o077) !== 0) {
        violations.push("Storage artifact " + filePath + " exposes group/other permissions (mode " + (st.mode & 0o777).toString(8) + ").");
      }
    }
  }
  return Object.freeze({ compliant: violations.length === 0, checked_paths: Object.freeze(checkedPaths), violations: Object.freeze(violations) });
}

export function evaluatePlatformKeyProviderReadiness(provider) {
  try {
    assertDeviceKeyProvider(provider, { allowEphemeralTestProvider: true });
  } catch (err) {
    return Object.freeze({ production_ready: false, hardware_backed: false, protection_level: KEY_PROTECTION_LEVEL.UNAVAILABLE, reasons: Object.freeze([err.message]) });
  }
  const caps = provider.getCapabilities();
  const reasons = [];
  if (caps.protection_level === KEY_PROTECTION_LEVEL.EPHEMERAL_TEST_MEMORY) {
    reasons.push("Provider uses ephemeral_test_memory and is strictly prohibited in production deployments.");
  }
  if (!Array.isArray(caps.supported_algorithms) || caps.supported_algorithms.length === 0) {
    reasons.push("Provider must declare non-empty supported_algorithms.");
  }
  if (caps.protection_level === KEY_PROTECTION_LEVEL.HARDWARE_BACKED && caps.hardware_backed !== true) {
    reasons.push("Provider claims hardware_backed protection_level without hardware_backed=true.");
  }
  if (caps.protection_level === KEY_PROTECTION_LEVEL.OS_KEYCHAIN && typeof caps.keychain_service !== "string") {
    reasons.push("OS keychain provider must declare keychain_service binding metadata.");
  }
  const isProductionLevel = caps.protection_level === KEY_PROTECTION_LEVEL.HARDWARE_BACKED || caps.protection_level === KEY_PROTECTION_LEVEL.OS_KEYCHAIN;
  return Object.freeze({
    production_ready: isProductionLevel && reasons.length === 0,
    hardware_backed: caps.hardware_backed === true,
    protection_level: caps.protection_level,
    provider_id: caps.provider_id,
    runtime_platform: caps.runtime_platform,
    reasons: Object.freeze(reasons)
  });
}

export function auditOfflineStorageAndBackupBoundary({
  dbPath,
  backupDir = null,
  exportPaths = [],
  additionalArtifactPaths = []
}) {
  const baseAudit = auditStorageBoundaryArtifacts(dbPath, { additionalArtifactPaths });
  const violations = [...baseAudit.violations];
  const checkedPaths = [...baseAudit.checked_paths];

  if (typeof dbPath === "string" && dbPath !== ":memory:" && !dbPath.startsWith("file:") && typeof backupDir === "string" && backupDir.trim().length > 0) {
    const resolvedDbDir = path.dirname(path.resolve(dbPath));
    const resolvedBackupDir = path.resolve(backupDir);
    checkedPaths.push(resolvedBackupDir);
    if (resolvedDbDir === resolvedBackupDir || resolvedBackupDir.startsWith(resolvedDbDir + path.sep)) {
      violations.push(`Backup directory ${resolvedBackupDir} must not be co-located inside live database directory ${resolvedDbDir}.`);
    }
  }

  for (const expPath of exportPaths) {
    const resolvedExp = path.resolve(expPath);
    checkedPaths.push(resolvedExp);
    if (fs.existsSync(resolvedExp)) {
      const lower = resolvedExp.toLowerCase();
      if (lower.endsWith(".csv") || lower.endsWith(".json") || lower.endsWith(".sql")) {
        violations.push(`Unencrypted export artifact detected at ${resolvedExp}; exports must be redacted/minimized and access-controlled.`);
      }
      const st = fs.statSync(resolvedExp);
      if ((st.mode & 0o077) !== 0) {
        violations.push(`Export artifact ${resolvedExp} exposes group/other permissions (mode ${(st.mode & 0o777).toString(8)}).`);
      }
    }
  }

  return Object.freeze({
    compliant: violations.length === 0,
    checked_paths: Object.freeze(checkedPaths),
    violations: Object.freeze(violations)
  });
}

export function verifySecureDeviceWipe({
  deviceKeyProvider,
  keyId,
  wrappedDekBundle,
  aadContext,
  localDataProtection
}) {
  const keyStatus = deviceKeyProvider.getKeyStatus(keyId);
  const keyDestroyedOrRevoked =
    keyStatus === null ||
    keyStatus.status === "COMPROMISED_REVOKED" ||
    keyStatus.status === "RETIRED";

  let dekUnrecoverable = false;
  try {
    localDataProtection.unprotectRecord({
      protectedRecord: {
        __local_data_protection: true,
        key_id: keyId,
        wrapped_dek_bundle: wrappedDekBundle,
        iv: "AAAAAAAAAAAAAAAA",
        tag: "AAAAAAAAAAAAAAAA",
        ciphertext: "AA=="
      },
      aadContext
    });
    dekUnrecoverable = false;
  } catch {
    dekUnrecoverable = true;
  }

  return Object.freeze({
    wipe_verified: keyDestroyedOrRevoked && dekUnrecoverable,
    key_destroyed_or_revoked: keyDestroyedOrRevoked,
    dek_unrecoverable: dekUnrecoverable,
    observed_key_status: keyStatus?.status ?? "ABSENT"
  });
}

export function generateDeviceValidationRecord({
  device_id,
  tenant_id,
  institution_id,
  platform,
  providerCapabilities,
  lifecycleChecksPassed,
  storageBoundaryPassed,
  lowDataSimulationPassed,
  safeguardingReadinessPassed,
  recorded_at = new Date().toISOString()
}) {
  const caps = providerCapabilities ?? {};
  const evidenceMode =
    caps.bridge_evidence_mode === "NATIVE_OS_SUBSYSTEM" && caps.hardware_evidence_verified === true
      ? "NATIVE_OS_SUBSYSTEM"
      : "SIMULATED_CONTRACT_TEST";
  const allChecksPassed = Boolean(
    lifecycleChecksPassed &&
      storageBoundaryPassed &&
      lowDataSimulationPassed &&
      safeguardingReadinessPassed
  );

  return Object.freeze({
    schema_version: "uep.phase35.device_validation.v1",
    device_id,
    tenant_id,
    institution_id,
    platform,
    provider_id: caps.provider_id ?? "unknown",
    protection_level: caps.protection_level ?? "unavailable",
    hardware_evidence_mode: evidenceMode,
    hardware_evidence_verified: evidenceMode === "NATIVE_OS_SUBSYSTEM",
    engineering_readiness_status: allChecksPassed ? "READY_FOR_PILOT_EVIDENCE" : "BLOCKED_DEFICIENCY",
    independent_institutional_acceptance: "PENDING_INDEPENDENT_EVIDENCE",
    checks: Object.freeze({
      lifecycle_checks_passed: Boolean(lifecycleChecksPassed),
      storage_boundary_passed: Boolean(storageBoundaryPassed),
      low_data_simulation_passed: Boolean(lowDataSimulationPassed),
      safeguarding_readiness_passed: Boolean(safeguardingReadinessPassed)
    }),
    recorded_at
  });
}

export function verifyDeviceValidationRecord(record) {
  const errors = [];
  if (!record || record.schema_version !== "uep.phase35.device_validation.v1") {
    errors.push("Invalid or unsupported schema_version.");
  }
  if (record?.independent_institutional_acceptance !== "PENDING_INDEPENDENT_EVIDENCE") {
    errors.push("Independent institutional acceptance must remain PENDING_INDEPENDENT_EVIDENCE without external signoff.");
  }
  if (
    record?.hardware_evidence_mode !== "NATIVE_OS_SUBSYSTEM" &&
    record?.hardware_evidence_mode !== "SIMULATED_CONTRACT_TEST"
  ) {
    errors.push("Invalid hardware_evidence_mode.");
  }
  if (record?.hardware_evidence_mode === "SIMULATED_CONTRACT_TEST" && record?.hardware_evidence_verified === true) {
    errors.push("Simulated contract test bridge cannot claim hardware_evidence_verified=true.");
  }
  return Object.freeze({
    valid: errors.length === 0,
    errors: Object.freeze(errors)
  });
}
