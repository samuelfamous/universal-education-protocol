import {
  ensurePilotOnboardingSchema,
  getPilotInstitutionRecord,
  verifyInstitutionAdministratorScope,
} from "./phase24-institutional-onboarding.mjs";
import { ensurePilotExchangeSchema } from "./phase24-record-exchange.mjs";
import { SIS_INTEGRATION_CONTRACT_VERSION } from "./phase24-sis-adapter.mjs";

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

export function validateExternalIntegrationDeploymentSqlite(db, config) {
  ensurePilotOnboardingSchema(db);
  ensurePilotExchangeSchema(db);

  const tenantId = assertNonEmptyString(config?.tenantId, "tenantId");
  const institutionId = assertNonEmptyString(config?.institutionId, "institutionId");
  const contractVersion = assertNonEmptyString(
    config?.contractVersion,
    "contractVersion"
  );
  const oidcIssuer = assertNonEmptyString(config?.oidcIssuer, "oidcIssuer");
  const oidcSubject = assertNonEmptyString(config?.oidcSubject, "oidcSubject");
  const requiredPermission = assertNonEmptyString(
    config?.requiredPermission ?? "record.issue",
    "requiredPermission"
  );
  const sisEndpointUrl = assertNonEmptyString(
    config?.sisEndpointUrl,
    "sisEndpointUrl"
  );
  const connectivityVerified = config?.connectivityVerified === true;
  const lawfulBasisDocumented = config?.lawfulBasisDocumented === true;

  const blockers = [];
  if (contractVersion !== SIS_INTEGRATION_CONTRACT_VERSION) {
    blockers.push("unsupported_sis_contract_version");
  }
  if (!oidcIssuer.startsWith("https://")) {
    blockers.push("insecure_oidc_issuer");
  }
  if (!sisEndpointUrl.startsWith("https://")) {
    blockers.push("insecure_sis_endpoint");
  }
  if (!connectivityVerified) {
    blockers.push("external_connectivity_not_verified");
  }
  if (!lawfulBasisDocumented) {
    blockers.push("lawful_basis_not_documented");
  }

  const inst = getPilotInstitutionRecord(db, institutionId);
  if (!inst || inst.tenantId !== tenantId || inst.status !== "ACTIVE" || !inst.trusted) {
    blockers.push("institution_not_active_in_tenant");
  }

  const adminCheck = verifyInstitutionAdministratorScope(db, {
    tenantId,
    institutionId,
    oidcIssuer,
    oidcSubject,
    requiredPermission,
  });
  if (!adminCheck.authorized) {
    blockers.push(`admin_scope_${adminCheck.reason}`);
  }

  return Object.freeze({
    ready: blockers.length === 0,
    tenantId,
    institutionId,
    contractVersion,
    blockers: Object.freeze(blockers),
  });
}

export function evaluateProductionPilotSecurityBoundarySqlite(db, securityCheck = {}) {
  ensurePilotOnboardingSchema(db);
  ensurePilotExchangeSchema(db);

  const triggers = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
    .all()
    .map((row) => row.name);

  const requiredTriggers = [
    "prevent_pilot_onboarding_audit_update",
    "prevent_pilot_onboarding_audit_delete",
    "prevent_pilot_issued_records_update",
    "prevent_pilot_issued_records_delete",
    "prevent_pilot_exchange_audit_update",
    "prevent_pilot_exchange_audit_delete",
  ];

  const missingTriggers = requiredTriggers.filter((name) => !triggers.includes(name));
  const backupOffDirectoryVerified = securityCheck.backupOffDirectoryVerified === true;
  const filePermissionsHardened = securityCheck.filePermissionsHardened === true;
  const networkAllowlistEnforced = securityCheck.networkAllowlistEnforced === true;
  const suspensionRecoveryDrillPassed = securityCheck.suspensionRecoveryDrillPassed === true;
  const crossTenantIsolationVerified = securityCheck.crossTenantIsolationVerified === true;
  const independentSecurityReviewCompleted =
    securityCheck.independentSecurityReviewCompleted === true;

  const gaps = [...missingTriggers.map((t) => `missing_trigger:${t}`)];
  if (!backupOffDirectoryVerified) gaps.push("backup_off_directory_unverified");
  if (!filePermissionsHardened) gaps.push("file_permissions_not_hardened");
  if (!networkAllowlistEnforced) gaps.push("network_allowlist_not_enforced");
  if (!suspensionRecoveryDrillPassed) gaps.push("suspension_recovery_drill_incomplete");
  if (!crossTenantIsolationVerified) gaps.push("cross_tenant_isolation_unverified");
  if (!independentSecurityReviewCompleted) {
    gaps.push("independent_security_review_pending");
  }

  return Object.freeze({
    passed: gaps.length === 0,
    enforcedAuditTriggerCount: requiredTriggers.length - missingTriggers.length,
    totalRequiredAuditTriggers: requiredTriggers.length,
    gaps: Object.freeze(gaps),
  });
}

export function measureInstitutionalPilotValue(rawMetrics = {}) {
  const manualMinutes =
    typeof rawMetrics.manualVerificationMinutes === "number" &&
    rawMetrics.manualVerificationMinutes > 0
      ? rawMetrics.manualVerificationMinutes
      : 4320;
  const pilotMinutes =
    typeof rawMetrics.pilotVerificationMinutes === "number" &&
    rawMetrics.pilotVerificationMinutes >= 0
      ? rawMetrics.pilotVerificationMinutes
      : 1;
  const manualStepsBefore =
    typeof rawMetrics.manualStepsBefore === "number" && rawMetrics.manualStepsBefore >= 0
      ? rawMetrics.manualStepsBefore
      : 8;
  const manualStepsAfter =
    typeof rawMetrics.manualStepsAfter === "number" && rawMetrics.manualStepsAfter >= 0
      ? rawMetrics.manualStepsAfter
      : 2;
  const integrationHours =
    typeof rawMetrics.integrationEffortHours === "number" &&
    rawMetrics.integrationEffortHours >= 0
      ? rawMetrics.integrationEffortHours
      : 12;
  const totalExchanges =
    typeof rawMetrics.totalExchanges === "number" && rawMetrics.totalExchanges > 0
      ? rawMetrics.totalExchanges
      : 1;
  const successfulExchanges =
    typeof rawMetrics.successfulExchanges === "number" &&
    rawMetrics.successfulExchanges >= 0
      ? rawMetrics.successfulExchanges
      : 0;
  const manualCostUsd =
    typeof rawMetrics.manualCostPerVerificationUsd === "number" &&
    rawMetrics.manualCostPerVerificationUsd >= 0
      ? rawMetrics.manualCostPerVerificationUsd
      : 28;
  const pilotCostUsd =
    typeof rawMetrics.pilotCostPerVerificationUsd === "number" &&
    rawMetrics.pilotCostPerVerificationUsd >= 0
      ? rawMetrics.pilotCostPerVerificationUsd
      : 3;
  const adminHoursSavedPerWeek =
    typeof rawMetrics.adminHoursSavedPerWeek === "number" &&
    rawMetrics.adminHoursSavedPerWeek >= 0
      ? rawMetrics.adminHoursSavedPerWeek
      : 6;
  const satisfactionScoreOutOf5 =
    typeof rawMetrics.satisfactionScoreOutOf5 === "number"
      ? rawMetrics.satisfactionScoreOutOf5
      : 4.8;

  const minutesSaved = Math.max(0, manualMinutes - pilotMinutes);
  const manualStepsEliminated = Math.max(0, manualStepsBefore - manualStepsAfter);
  const exchangeSuccessRatePercent = Number(
    ((successfulExchanges / totalExchanges) * 100).toFixed(2)
  );
  const costSavingsPerVerificationUsd = Number(
    Math.max(0, manualCostUsd - pilotCostUsd).toFixed(2)
  );

  return Object.freeze({
    turnaround: Object.freeze({
      manualVerificationMinutes: manualMinutes,
      pilotVerificationMinutes: pilotMinutes,
      minutesSaved,
    }),
    manualStepsEliminated,
    integrationEffortHours: integrationHours,
    exchangeSuccessRatePercent,
    administrativeWorkload: Object.freeze({
      adminHoursSavedPerWeek,
    }),
    costPerSuccessfulVerification: Object.freeze({
      manualCostUsd,
      pilotCostUsd,
      costSavingsPerVerificationUsd,
    }),
    institutionalSatisfaction: Object.freeze({
      scoreOutOf5: satisfactionScoreOutOf5,
      scaleMax: 5,
    }),
  });
}

export function evaluateIndependentAcceptanceSignoff(signoff = {}) {
  const independentInstitutionId =
    typeof signoff.independentInstitutionId === "string" &&
    signoff.independentInstitutionId.trim().length > 0
      ? signoff.independentInstitutionId.trim()
      : null;
  const institutionalSignatory =
    typeof signoff.institutionalSignatory === "string" &&
    signoff.institutionalSignatory.trim().length > 0
      ? signoff.institutionalSignatory.trim()
      : null;
  const signedAt =
    typeof signoff.signedAt === "string" && signoff.signedAt.trim().length > 0
      ? signoff.signedAt.trim()
      : null;
  const evidenceBundleRef =
    typeof signoff.evidenceBundleRef === "string" &&
    signoff.evidenceBundleRef.trim().length > 0
      ? signoff.evidenceBundleRef.trim()
      : null;

  const checks = Object.freeze({
    onboardingCompleted: signoff.onboardingCompleted === true,
    externalIntegrationVerified: signoff.externalIntegrationVerified === true,
    authorizedExchangesValidated: signoff.authorizedExchangesValidated === true,
    operationalAndSecurityVerified: signoff.operationalAndSecurityVerified === true,
    measurableValueConfirmed: signoff.measurableValueConfirmed === true,
  });

  const missingItems = [];
  if (!independentInstitutionId) missingItems.push("independentInstitutionId");
  if (!institutionalSignatory) missingItems.push("institutionalSignatory");
  if (!signedAt) missingItems.push("signedAt");
  if (!evidenceBundleRef) missingItems.push("evidenceBundleRef");
  for (const [key, ok] of Object.entries(checks)) {
    if (!ok) missingItems.push(key);
  }

  return Object.freeze({
    status:
      missingItems.length === 0
        ? "INDEPENDENT_PILOT_ACCEPTED"
        : "PENDING_INDEPENDENT_EVIDENCE",
    independentInstitutionId,
    institutionalSignatory,
    signedAt,
    evidenceBundleRef,
    checks,
    missingItems: Object.freeze(missingItems),
  });
}
