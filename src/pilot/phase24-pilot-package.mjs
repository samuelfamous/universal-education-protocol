const ALLOWED_TRANSITIONS = Object.freeze({
  PROVISIONAL: Object.freeze(["VERIFIED", "CLOSED"]),
  VERIFIED: Object.freeze(["ACTIVE", "SUSPENDED", "CLOSED"]),
  ACTIVE: Object.freeze(["SUSPENDED", "CLOSED"]),
  SUSPENDED: Object.freeze(["ACTIVE", "CLOSED"]),
  CLOSED: Object.freeze([]),
});

export const PHASE_24_CRITERIA = Object.freeze([
  "onboarding",
  "identity",
  "integration",
  "exchange",
  "isolation",
  "audit",
  "operations",
  "value",
]);

export const PHASE_24_CHARTER = Object.freeze({
  phase: "24",
  workstream: "24.1",
  title: "Controlled Institutional Pilot Execution",
  deploymentModel: "single-authoritative-sqlite",
  primaryUseCase: "institution-to-institution-educational-record-verification",
  requiresLawfulBasisBeforePersonalData: true,
  nonNegotiableBoundaries: Object.freeze([
    "tenant_is_not_institution",
    "registration_does_not_grant_trust",
    "authentication_does_not_grant_authorization",
    "events_cannot_self_authorize",
    "strict_cross_tenant_and_cross_institution_isolation",
    "no_last_write_wins_conflict_resolution",
    "traceable_evidence_for_consequential_decisions",
    "fail_closed_on_failure_or_uncertainty",
  ]),
  requiredCriteria: PHASE_24_CRITERIA,
});

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

export function createProvisionalInstitutionRecord(input) {
  const institutionId = assertNonEmptyString(input?.institutionId, "institutionId");
  const tenantId = assertNonEmptyString(input?.tenantId, "tenantId");
  const legalName = assertNonEmptyString(input?.legalName, "legalName");
  const requestedBy = assertNonEmptyString(input?.requestedBy, "requestedBy");
  const requestedAt = assertNonEmptyString(input?.requestedAt, "requestedAt");

  return Object.freeze({
    institutionId,
    tenantId,
    legalName,
    status: "PROVISIONAL",
    trusted: false,
    requestedBy,
    requestedAt,
    verifiedBy: null,
    verifiedAt: null,
    evidenceRef: null,
    lawfulnessConfirmed: false,
    auditTrail: Object.freeze([
      Object.freeze({
        action: "REGISTER_PROVISIONAL",
        fromStatus: null,
        toStatus: "PROVISIONAL",
        actorId: requestedBy,
        at: requestedAt,
        evidenceRef: null,
      }),
    ]),
  });
}

export function transitionInstitutionOnboarding(record, transition) {
  if (!record || typeof record !== "object") {
    throw new Error("record is required");
  }
  const targetStatus = assertNonEmptyString(transition?.targetStatus, "targetStatus");
  const actorId = assertNonEmptyString(transition?.actorId, "actorId");
  const at = assertNonEmptyString(transition?.at, "at");
  const evidenceRef = assertNonEmptyString(transition?.evidenceRef, "evidenceRef");

  const allowedTargets = ALLOWED_TRANSITIONS[record.status] ?? [];
  if (!allowedTargets.includes(targetStatus)) {
    throw new Error(
      `Invalid onboarding transition from ${record.status} to ${targetStatus}`
    );
  }

  if (targetStatus === "VERIFIED" || targetStatus === "ACTIVE") {
    if (actorId === record.requestedBy) {
      throw new Error("Onboarding reviewer/activator cannot be the initial requester");
    }
  }

  if (targetStatus === "ACTIVE" && record.status !== "VERIFIED" && record.status !== "SUSPENDED") {
    throw new Error("Institution must be VERIFIED or SUSPENDED before becoming ACTIVE");
  }

  const lawfulnessConfirmed =
    typeof transition?.lawfulnessConfirmed === "boolean"
      ? transition.lawfulnessConfirmed
      : record.lawfulnessConfirmed;

  const nextTrusted = targetStatus === "ACTIVE";
  const nextEntry = Object.freeze({
    action: `TRANSITION_${targetStatus}`,
    fromStatus: record.status,
    toStatus: targetStatus,
    actorId,
    at,
    evidenceRef,
  });

  return Object.freeze({
    ...record,
    status: targetStatus,
    trusted: nextTrusted,
    verifiedBy: targetStatus === "VERIFIED" ? actorId : record.verifiedBy,
    verifiedAt: targetStatus === "VERIFIED" ? at : record.verifiedAt,
    evidenceRef,
    lawfulnessConfirmed,
    auditTrail: Object.freeze([...record.auditTrail, nextEntry]),
  });
}

export function evaluatePhase24AcceptanceScorecard(evidenceByCriterion = {}) {
  const results = {};
  const missingOrFailed = [];

  for (const criterion of PHASE_24_CRITERIA) {
    const entry = evidenceByCriterion?.[criterion];
    const passed = Boolean(
      entry &&
        entry.passed === true &&
        typeof entry.evidenceRef === "string" &&
        entry.evidenceRef.trim().length > 0
    );
    results[criterion] = Object.freeze({
      passed,
      evidenceRef: passed ? entry.evidenceRef.trim() : null,
      notes: typeof entry?.notes === "string" ? entry.notes : "",
    });
    if (!passed) {
      missingOrFailed.push(criterion);
    }
  }

  return Object.freeze({
    phase: "24",
    decision: missingOrFailed.length === 0 ? "GO_PRODUCTION_PILOT" : "HOLD_NOT_READY",
    passedCount: PHASE_24_CRITERIA.length - missingOrFailed.length,
    totalCount: PHASE_24_CRITERIA.length,
    missingOrFailedCriteria: Object.freeze(missingOrFailed),
    criteria: Object.freeze(results),
  });
}
