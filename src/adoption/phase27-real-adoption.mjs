function deepFreeze(value) {
  if (!value || typeof value !== "object") return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return value;
}

export const PHASE27_DECISIONS = Object.freeze({
  GO: "GO",
  CONDITIONAL_GO: "CONDITIONAL_GO",
  NO_GO: "NO_GO",
});

export const PHASE27_WORKSTREAMS = Object.freeze([
  "27.1_partner_acquisition",
  "27.2_pilot_qualification",
  "27.3_independent_deployment",
  "27.4_real_integration",
  "27.5_live_exchange",
  "27.6_independent_assurance",
  "27.7_value_evaluation",
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isExternalEmail(email) {
  if (!isNonEmptyString(email) || !email.includes("@")) return false;
  const domain = email.split("@")[1].toLowerCase().trim();
  if (!domain || domain === "localhost" || domain.endsWith(".local") || domain.endsWith(".example")) {
    return false;
  }
  const blockedInternalDomains = ["omnied.local", "omnied.io", "uep.local", "platform.local"];
  return !blockedInternalDomains.includes(domain);
}

function isHttpsEndpoint(url) {
  if (!isNonEmptyString(url)) return false;
  try {
    const parsed = new URL(url);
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

/**
 * Evaluates Phase 27 — First Real Institutional Adoption (workstreams 27.1–27.7)
 * focused on cross-institution educational record verification between Institution A
 * (issuer) and Institution B (verifier), preserving single-authoritative-SQLite boundaries.
 */
export function evaluatePhase27Adoption(adoption) {
  if (!adoption || typeof adoption !== "object") {
    throw new TypeError("Phase 27 adoption record must be an object");
  }

  const blockingIssues = [];
  const outstandingEvidence = [];

  // Scope guard: forbid unauthorized architectural diversion
  const scope = adoption.scopeBoundary ?? {};
  const scopeHonored =
    scope.singleAuthoritativeSqlite === true &&
    scope.noNationwideDatabase === true &&
    scope.noSisReplacement === true &&
    scope.noPrematureMultiRegion === true;
  if (!scopeHonored) {
    blockingIssues.push("Scope boundary violated: preserve single-authoritative SQLite and avoid unauthorized platform expansion");
  }

  // 27.1 Partner acquisition
  const p27_1 = adoption.partnerAcquisition ?? {};
  const w27_1 =
    p27_1.institutionAgreed === true &&
    isNonEmptyString(p27_1.institutionName) &&
    isNonEmptyString(p27_1.legalIdentityRef) &&
    isExternalEmail(p27_1.sponsorEmail);
  if (!w27_1) {
    blockingIssues.push("27.1: Formal institutional participation, legal identity, and external sponsor required");
  }

  // 27.2 Pilot qualification
  const p27_2 = adoption.pilotQualification ?? {};
  const w27_2 =
    isNonEmptyString(p27_2.recordsExchangeProblem) &&
    isNonEmptyString(p27_2.authorizedDataOwner) &&
    isExternalEmail(p27_2.technicalContactEmail) &&
    p27_2.responsibilitiesAgreed === true &&
    p27_2.legalAndPrivacyBasisConfirmed === true;
  if (!w27_2) {
    blockingIssues.push("27.2: Qualified problem, data owner, technical contact, responsibilities, and legal/privacy basis required");
  }

  // 27.3 Independent deployment
  const p27_3 = adoption.independentDeployment ?? {};
  const w27_3 =
    p27_3.independentlyControlled === true &&
    isNonEmptyString(p27_3.controllingOperator) &&
    p27_3.sqlitePermissionsHardened === true &&
    p27_3.walModeVerified === true &&
    p27_3.appendOnlyTriggersVerified === true;
  if (!w27_3) {
    blockingIssues.push("27.3: Independently controlled deployment with hardened SQLite posture required");
  }

  // 27.4 Real integration
  const p27_4 = adoption.realIntegration ?? {};
  const w27_4 =
    isHttpsEndpoint(p27_4.identityProviderUrl) &&
    p27_4.identityProviderConnected === true &&
    isHttpsEndpoint(p27_4.sisEndpointUrl) &&
    p27_4.sisConnected === true;
  if (!w27_4) {
    blockingIssues.push("27.4: Live connection to external HTTPS identity provider and SIS required");
  }

  // 27.5 Live exchange (Institution A issues -> Institution B verifies via OmniEd)
  const p27_5 = adoption.liveExchange ?? {};
  const w27_5 =
    isNonEmptyString(p27_5.issuingInstitutionId) &&
    isNonEmptyString(p27_5.verifyingInstitutionId) &&
    p27_5.issuingInstitutionId !== p27_5.verifyingInstitutionId &&
    p27_5.recordIssuedByInstitutionA === true &&
    p27_5.verificationCompletedByInstitutionB === true &&
    p27_5.provenanceAndAuthorityVerified === true &&
    p27_5.auditHistoryInspected === true;
  if (!w27_5) {
    blockingIssues.push("27.5: End-to-end authorized record issuance (Institution A) and verification (Institution B) with audit inspection required");
  }

  // 27.6 Independent assurance
  const p27_6 = adoption.independentAssurance ?? {};
  const w27_6 =
    p27_6.tenantIsolationReviewed === true &&
    p27_6.authorityBoundariesReviewed === true &&
    p27_6.privacyControlsReviewed === true &&
    p27_6.operationalSafeguardsReviewed === true &&
    Number.isInteger(p27_6.unauthorizedAccessFailures) &&
    p27_6.unauthorizedAccessFailures === 0;
  if (!w27_6) {
    blockingIssues.push("27.6: Independent review of isolation, authority, privacy, and operations with 0 unauthorized access failures required");
  }

  // 27.7 Value evaluation & independent acceptance
  const p27_7 = adoption.valueEvaluation ?? {};
  const hasBaselineAndActuals =
    typeof p27_7.baselineVerificationMinutes === "number" &&
    typeof p27_7.actualVerificationMinutes === "number" &&
    typeof p27_7.baselineManualSteps === "number" &&
    typeof p27_7.actualManualSteps === "number" &&
    typeof p27_7.exchangeSuccessRatePercent === "number" &&
    typeof p27_7.dataCorrectnessVerified === "boolean";

  const measurableImprovement =
    hasBaselineAndActuals &&
    p27_7.actualVerificationMinutes < p27_7.baselineVerificationMinutes &&
    p27_7.actualManualSteps < p27_7.baselineManualSteps &&
    p27_7.exchangeSuccessRatePercent >= 99.0 &&
    p27_7.dataCorrectnessVerified === true;

  const hasSignoff =
    p27_7.institutionAccepted === true &&
    isExternalEmail(p27_7.acceptedBy) &&
    isNonEmptyString(p27_7.acceptedRole) &&
    isNonEmptyString(p27_7.acceptedAt);

  if (p27_7.institutionAccepted === false && isNonEmptyString(p27_7.rejectionReason)) {
    blockingIssues.push(`27.7: Institution rejected adoption (${p27_7.rejectionReason})`);
  } else if (p27_7.acceptedBy && !isExternalEmail(p27_7.acceptedBy)) {
    blockingIssues.push("27.7: Independent institutional acceptance requires a non-platform external signatory");
  } else {
    if (!hasBaselineAndActuals) {
      outstandingEvidence.push("27.7: Baseline vs. actual verification time, manual steps, success rate, and correctness evidence pending");
    } else if (!measurableImprovement) {
      blockingIssues.push("27.7: Actual verification time, manual steps, success rate (>=99%), or data correctness did not improve over baseline");
    }
    if (!hasSignoff) {
      outstandingEvidence.push("27.7: Documented independent institutional acceptance sign-off pending");
    }
  }

  const w27_7 = Boolean(measurableImprovement && hasSignoff);

  const workstreams = {
    "27.1_partner_acquisition": w27_1,
    "27.2_pilot_qualification": w27_2,
    "27.3_independent_deployment": w27_3,
    "27.4_real_integration": w27_4,
    "27.5_live_exchange": w27_5,
    "27.6_independent_assurance": w27_6,
    "27.7_value_evaluation": w27_7,
  };

  let decision = PHASE27_DECISIONS.NO_GO;
  if (blockingIssues.length === 0 && outstandingEvidence.length === 0) {
    decision = PHASE27_DECISIONS.GO;
  } else if (
    blockingIssues.length === 0 &&
    scopeHonored &&
    w27_1 &&
    w27_2 &&
    w27_3 &&
    w27_4 &&
    w27_5 &&
    w27_6 &&
    outstandingEvidence.length > 0
  ) {
    decision = PHASE27_DECISIONS.CONDITIONAL_GO;
  }

  return deepFreeze({
    phase: "27",
    useCase: "cross_institution_educational_record_verification",
    decision,
    issuingInstitutionId: p27_5.issuingInstitutionId ?? null,
    verifyingInstitutionId: p27_5.verifyingInstitutionId ?? null,
    workstreams,
    blockingIssues,
    outstandingEvidence,
    evaluatedAt: new Date().toISOString(),
  });
}
