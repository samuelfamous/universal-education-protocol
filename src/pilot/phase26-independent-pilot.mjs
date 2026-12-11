function deepFreeze(value) {
  if (!value || typeof value !== "object") return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

export const PHASE26_DECISIONS = Object.freeze({
  GO: "GO",
  CONDITIONAL_GO: "CONDITIONAL_GO",
  NO_GO: "NO_GO",
});

export const PHASE26_WORKSTREAMS = Object.freeze([
  "26.1_partner_acquisition",
  "26.2_independent_deployment",
  "26.3_idp_sis_integration",
  "26.4_live_authorized_exchange",
  "26.5_security_validation",
  "26.6_value_measurement",
  "26.7_independent_acceptance",
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isHttpsUrl(value) {
  if (!isNonEmptyString(value)) return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname !== "localhost" &&
      parsed.hostname !== "127.0.0.1" &&
      !parsed.hostname.endsWith(".example") &&
      !parsed.hostname.endsWith(".local")
    );
  } catch {
    return false;
  }
}

function isExternalSteward(email, institutionId) {
  if (!isNonEmptyString(email) || !email.includes("@")) return false;
  const domain = email.split("@")[1].toLowerCase().trim();
  if (!domain || domain === "localhost" || domain.endsWith(".local") || domain.endsWith(".example")) {
    return false;
  }
  const blockedInternalDomains = ["omnied.local", "omnied.io", "uep.local", "platform.local"];
  if (blockedInternalDomains.includes(domain)) return false;
  if (institutionId && email.toLowerCase().includes("platform-admin")) return false;
  return true;
}

export function evaluatePhase26Pilot(dossier) {
  if (!dossier || typeof dossier !== "object") {
    throw new TypeError("Phase 26 pilot dossier must be an object");
  }

  const institutionId = String(dossier.institutionId ?? "").trim();
  const tenantId = String(dossier.tenantId ?? "").trim();
  const blockingIssues = [];
  const outstandingEvidence = [];

  // 26.1 Partner acquisition
  const partner = dossier.partnerAcquisition ?? {};
  const w26_1 =
    isNonEmptyString(institutionId) &&
    isNonEmptyString(tenantId) &&
    isNonEmptyString(partner.institutionName) &&
    ["school", "university", "edtech_provider"].includes(partner.institutionType) &&
    isExternalSteward(partner.primaryContactEmail, institutionId) &&
    partner.agreementSigned === true;
  if (!w26_1) {
    blockingIssues.push("26.1: Valid external partner acquisition & signed agreement required");
  }

  // 26.2 Independent deployment
  const deploy = dossier.deployment ?? {};
  const w26_2 =
    deploy.independentlyControlled === true &&
    deploy.operatorIsExternal === true &&
    deploy.sqliteHardened === true &&
    deploy.walModeEnabled === true &&
    deploy.appendOnlyTriggersCount === 6 &&
    deploy.backupVerified === true;
  if (!w26_2) {
    blockingIssues.push("26.2: Independently controlled, hardened deployment with verified backup required");
  }

  // 26.3 Identity provider & SIS integration
  const integration = dossier.integration ?? {};
  const w26_3 =
    isHttpsUrl(integration.oidcIssuer) &&
    integration.oidcDiscoveryVerified === true &&
    isHttpsUrl(integration.sisEndpointUrl) &&
    integration.sisContractConformancePassed === true;
  if (!w26_3) {
    blockingIssues.push("26.3: Verified external HTTPS OIDC IdP and conformant SIS endpoint required");
  }

  // 26.4 Live authorized exchange
  const exchange = dossier.liveExchange ?? {};
  const w26_4 =
    Number.isInteger(exchange.authorizedRecordsExchanged) &&
    exchange.authorizedRecordsExchanged >= 1 &&
    exchange.governanceRuleApplied === true &&
    exchange.auditTrailVerified === true &&
    exchange.unapprovedPiiLeakage === false;
  if (!w26_4) {
    blockingIssues.push("26.4: At least one governed, auditable live exchange with zero unapproved PII leakage required");
  }

  // 26.5 Security validation
  const security = dossier.securityValidation ?? {};
  const w26_5 =
    security.tenantIsolationVerified === true &&
    security.authorityBoundariesVerified === true &&
    security.suspensionDrillPassed === true &&
    security.recoveryDrillPassed === true &&
    security.incidentProcedureVerified === true &&
    security.unauthorizedAccessIncidents === 0;
  if (!w26_5) {
    blockingIssues.push("26.5: Tenant isolation, authority boundaries, suspension, recovery, and incident drills must pass with 0 incidents");
  }

  // 26.6 Value measurement
  const value = dossier.valueMeasurement ?? {};
  const hasValueNumbers =
    typeof value.manualMinutesSaved === "number" &&
    typeof value.manualStepsEliminated === "number" &&
    typeof value.integrationHours === "number" &&
    typeof value.reliabilityPercent === "number" &&
    typeof value.institutionalSatisfactionScore === "number";

  const valueDemonstrated =
    hasValueNumbers &&
    value.manualMinutesSaved > 0 &&
    value.manualStepsEliminated >= 1 &&
    value.reliabilityPercent >= 99.0 &&
    value.institutionalSatisfactionScore >= 4.0;

  if (!hasValueNumbers) {
    outstandingEvidence.push("26.6: Quantitative value & reliability telemetry incomplete");
  } else if (!valueDemonstrated) {
    blockingIssues.push("26.6: Pilot failed value, reliability (>=99.0%), or satisfaction (>=4.0/5) threshold");
  }

  // 26.7 Independent acceptance
  const acceptance = dossier.independentAcceptance ?? {};
  const hasAttestationFields =
    isExternalSteward(acceptance.attestedBy, institutionId) &&
    isNonEmptyString(acceptance.attestationRole) &&
    isNonEmptyString(acceptance.attestedAt) &&
    isNonEmptyString(acceptance.signoffDigest) &&
    /^[a-f0-9]{64}$/i.test(acceptance.signoffDigest);

  const w26_7 = hasAttestationFields && acceptance.approved === true;
  if (!w26_7) {
    if (acceptance.approved === false && isNonEmptyString(acceptance.rejectionReason)) {
      blockingIssues.push(`26.7: Institution rejected pilot (${acceptance.rejectionReason})`);
    } else if (acceptance.attestedBy && !isExternalSteward(acceptance.attestedBy, institutionId)) {
      blockingIssues.push("26.7: Self-approval by platform-internal identity is prohibited");
    } else {
      outstandingEvidence.push("26.7: Authorized external institutional sign-off pending");
    }
  }

  const workstreams = {
    "26.1_partner_acquisition": w26_1,
    "26.2_independent_deployment": w26_2,
    "26.3_idp_sis_integration": w26_3,
    "26.4_live_authorized_exchange": w26_4,
    "26.5_security_validation": w26_5,
    "26.6_value_measurement": valueDemonstrated,
    "26.7_independent_acceptance": w26_7,
  };

  let decision = PHASE26_DECISIONS.NO_GO;
  if (blockingIssues.length === 0 && outstandingEvidence.length === 0) {
    decision = PHASE26_DECISIONS.GO;
  } else if (
    blockingIssues.length === 0 &&
    w26_1 &&
    w26_2 &&
    w26_3 &&
    w26_4 &&
    w26_5 &&
    outstandingEvidence.length > 0
  ) {
    decision = PHASE26_DECISIONS.CONDITIONAL_GO;
  }

  return deepFreeze({
    phase: "26",
    decision,
    institutionId: institutionId || null,
    tenantId: tenantId || null,
    workstreams,
    blockingIssues,
    outstandingEvidence,
    evaluatedAt: new Date().toISOString(),
  });
}
