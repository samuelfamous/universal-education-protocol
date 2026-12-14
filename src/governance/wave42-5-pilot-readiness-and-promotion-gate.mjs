import crypto from "node:crypto";

export const PHASE42_FINAL_CLASSIFICATIONS = Object.freeze({
  ENGINEERING_AND_SIMULATION_VERIFIED: "ENGINEERING_AND_SIMULATION_VERIFIED",
  PILOT_READY_PENDING_EXTERNAL_SIGNOFF: "PILOT_READY_PENDING_EXTERNAL_SIGNOFF",
  INDEPENDENTLY_VALIDATED_PILOT_OPERATION: "INDEPENDENTLY_VALIDATED_PILOT_OPERATION",
  HOLD_POLICY_OR_INTEGRITY_VIOLATION: "HOLD_POLICY_OR_INTEGRITY_VIOLATION",
});

const SENSITIVE_TELEMETRY_KEYS = new Set([
  "email",
  "studentemail",
  "ssn",
  "socialsecuritynumber",
  "dateofbirth",
  "dob",
  "password",
  "secret",
  "token",
  "accesstoken",
  "refreshtoken",
  "authorization",
  "privatekey",
  "privatekeypem",
  "apikey",
]);

function sanitizeRecord(value) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeRecord(item));
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_TELEMETRY_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else if (typeof v === "string" && v.includes("@") && v.includes(".")) {
        out[k] = "[REDACTED_EMAIL]";
      } else {
        out[k] = sanitizeRecord(v);
      }
    }
    return out;
  }
  return value;
}

export function aggregateIsolatedCohortTelemetry(tenantReports = []) {
  if (!Array.isArray(tenantReports)) {
    throw new Error("tenantReports must be an array");
  }

  const activeCohort = [];
  const isolatedInstitutions = [];

  for (const rawReport of tenantReports) {
    if (!rawReport || typeof rawReport !== "object") continue;
    const sanitized = sanitizeRecord(rawReport);
    const status = String(sanitized.institutionStatus ?? "UNKNOWN").toUpperCase();
    const tenantId = String(sanitized.tenantId ?? "unknown-tenant");
    const institutionId = String(sanitized.institutionId ?? "unknown-institution");

    if (status !== "ACTIVE_INDEPENDENT_PILOT") {
      isolatedInstitutions.push(
        Object.freeze({
          tenantId,
          institutionId,
          status,
          isolatedReason: "non_active_or_unverified_institution_excluded_from_cohort_metrics",
        })
      );
      continue;
    }

    activeCohort.push(
      Object.freeze({
        tenantId,
        institutionId,
        status,
        offlineActionsSynced: Number(sanitized.offlineActionsSynced ?? 0),
        recordsExchangesCompleted: Number(sanitized.recordsExchangesCompleted ?? 0),
        safeguardingExceptionsResolved: Number(sanitized.safeguardingExceptionsResolved ?? 0),
        backupVerified: Boolean(sanitized.backupVerified),
        sqlitePermissions0600: Boolean(sanitized.sqlitePermissions0600),
        criticalSecurityAlerts: Number(sanitized.criticalSecurityAlerts ?? 0),
      })
    );
  }

  const totalSyncedActions = activeCohort.reduce((acc, item) => acc + item.offlineActionsSynced, 0);
  const totalExchanges = activeCohort.reduce((acc, item) => acc + item.recordsExchangesCompleted, 0);
  const totalCriticalAlerts = activeCohort.reduce((acc, item) => acc + item.criticalSecurityAlerts, 0);

  return Object.freeze({
    activeInstitutionCount: activeCohort.length,
    isolatedInstitutionCount: isolatedInstitutions.length,
    totalSyncedActions,
    totalExchanges,
    totalCriticalAlerts,
    activeCohort: Object.freeze(activeCohort),
    isolatedInstitutions: Object.freeze(isolatedInstitutions),
  });
}

export function evaluateWave42Point5PilotOperationalReadiness({
  tenantId,
  institutionId,
  institutionStatus,
  sqlitePosture,
  backupAssurance,
  safeguardingControls,
  academicGovernanceControls,
  criticalSecurityAlerts = 0,
} = {}) {
  const blockers = [];

  if (!tenantId || !institutionId) {
    blockers.push("missing_tenant_or_institution_identity");
  }
  if (institutionStatus !== "ACTIVE_INDEPENDENT_PILOT") {
    blockers.push("institution_not_in_active_independent_pilot_state");
  }
  if (!sqlitePosture?.singleAuthoritativeProfile || !sqlitePosture?.permissions0600 || !sqlitePosture?.triggersActive) {
    blockers.push("sqlite_production_posture_incomplete");
  }
  if (!backupAssurance?.assuredBackupVerified || !backupAssurance?.restoreDrillVerified) {
    blockers.push("assured_backup_or_restore_drill_unverified");
  }
  if (!safeguardingControls?.dualReviewerEnforced || safeguardingControls?.unverifiedOfflineHandoverBlocked !== true) {
    blockers.push("child_safeguarding_controls_incomplete");
  }
  if (
    academicGovernanceControls?.humanReviewRequired !== true ||
    academicGovernanceControls?.automatedCreditDecisionBlocked !== true
  ) {
    blockers.push("human_academic_governance_boundary_violated");
  }
  if (Number(criticalSecurityAlerts) > 0) {
    blockers.push("unresolved_critical_security_alerts");
  }

  return Object.freeze({
    ready: blockers.length === 0,
    tenantId: tenantId ?? null,
    institutionId: institutionId ?? null,
    blockers: Object.freeze(blockers),
  });
}

export function evaluatePhase42FinalPromotionGate({
  wave42Point1,
  wave42Point2,
  wave42Point3,
  wave42Point4,
  wave42Point5Readiness,
  externalInstitutionalSignoff,
} = {}) {
  const blockingReasons = [];
  let integrityViolation = false;

  // Check Wave 42.1: Clean environment & fail-closed config
  if (!wave42Point1 || wave42Point1.passed !== true) {
    blockingReasons.push("wave42_1_clean_env_verification_incomplete");
  }

  // Check Wave 42.2: Clean-room SQLite deployment rehearsal
  if (!wave42Point2 || wave42Point2.passed !== true) {
    blockingReasons.push("wave42_2_clean_room_deployment_rehearsal_incomplete");
  }

  // Check Wave 42.3: Real-device hardware keystore validation (must NOT be simulated)
  if (!wave42Point3 || wave42Point3.classification === "SIMULATED") {
    blockingReasons.push("wave42_3_simulated_device_evidence_cannot_promote");
    if (wave42Point3?.claimedRealDevice === true) {
      integrityViolation = true;
    }
  } else if (wave42Point3.classification !== "VERIFIED_REAL_DEVICE" || wave42Point3.verifiedRealDevice !== true) {
    blockingReasons.push("wave42_3_real_device_attestation_pending");
  }

  // Check Wave 42.4: Real institutional OIDC & SIS/records exchange integration
  if (!wave42Point4 || wave42Point4.classification === "SIMULATED_PROVIDER") {
    blockingReasons.push("wave42_4_simulated_oidc_provider_cannot_promote");
  } else if (
    wave42Point4.classification !== "VERIFIED_REAL_INSTITUTIONAL_INTEGRATION" ||
    wave42Point4.verifiedExternalInstitution !== true
  ) {
    blockingReasons.push("wave42_4_external_institutional_integration_pending");
  }

  // Check Wave 42.5: Independent institutional pilot operational readiness
  if (!wave42Point5Readiness || wave42Point5Readiness.ready !== true) {
    blockingReasons.push("wave42_5_pilot_operational_readiness_incomplete");
  }

  // Check External Institutional Signoff (must be independent, non-self-approved, with cryptographic digest)
  if (!externalInstitutionalSignoff || typeof externalInstitutionalSignoff !== "object") {
    blockingReasons.push("external_institutional_signoff_pending");
  } else {
    if (
      externalInstitutionalSignoff.selfApproved === true ||
      externalInstitutionalSignoff.internalAuthorSignoff === true
    ) {
      blockingReasons.push("internal_self_approval_prohibited");
      integrityViolation = true;
    }
    if (
      typeof externalInstitutionalSignoff.institutionDomain !== "string" ||
      !externalInstitutionalSignoff.institutionDomain.includes(".") ||
      externalInstitutionalSignoff.institutionDomain.endsWith("example.com") ||
      externalInstitutionalSignoff.institutionDomain.endsWith("example.org")
    ) {
      blockingReasons.push("invalid_or_placeholder_external_institution_domain");
    }
    if (
      typeof externalInstitutionalSignoff.authorizedOfficerId !== "string" ||
      !externalInstitutionalSignoff.authorizedOfficerId.trim()
    ) {
      blockingReasons.push("missing_authorized_institutional_officer");
    }
    if (
      typeof externalInstitutionalSignoff.evidenceBundleDigest !== "string" ||
      externalInstitutionalSignoff.evidenceBundleDigest.trim().length < 32
    ) {
      blockingReasons.push("missing_signed_evidence_bundle_digest");
    }
  }

  if (integrityViolation) {
    return Object.freeze({
      phase: "42",
      decision: "HOLD",
      classification: PHASE42_FINAL_CLASSIFICATIONS.HOLD_POLICY_OR_INTEGRITY_VIOLATION,
      promoted: false,
      blockingReasons: Object.freeze(blockingReasons),
    });
  }

  if (blockingReasons.length > 0) {
    const engineeringComplete = Boolean(wave42Point1?.passed && wave42Point2?.passed);
    return Object.freeze({
      phase: "42",
      decision: "HOLD",
      classification: engineeringComplete
        ? PHASE42_FINAL_CLASSIFICATIONS.ENGINEERING_AND_SIMULATION_VERIFIED
        : PHASE42_FINAL_CLASSIFICATIONS.PILOT_READY_PENDING_EXTERNAL_SIGNOFF,
      promoted: false,
      blockingReasons: Object.freeze(blockingReasons),
    });
  }

  const promotionReceiptId = "promo-42-" + crypto.randomUUID();
  return Object.freeze({
    phase: "42",
    decision: "PROMOTE",
    classification: PHASE42_FINAL_CLASSIFICATIONS.INDEPENDENTLY_VALIDATED_PILOT_OPERATION,
    promoted: true,
    promotionReceiptId,
    blockingReasons: Object.freeze([]),
  });
}
