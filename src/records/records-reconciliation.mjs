import { createHash } from "node:crypto";
import { createImmutableSnapshot } from "../security/immutable-snapshot.mjs";

export const RECONCILIATION_OUTCOMES = Object.freeze({
  MATCHED_CANONICAL: "MATCHED_CANONICAL",
  DUPLICATE_CROSS_CHANNEL: "DUPLICATE_CROSS_CHANNEL",
  VERSION_CONFLICT: "VERSION_CONFLICT",
  MISSING_EVIDENCE: "MISSING_EVIDENCE",
  REVOKED_AUTHORITY: "REVOKED_AUTHORITY",
  AMBIGUOUS_UNRESOLVED: "AMBIGUOUS_UNRESOLVED"
});

export const RECONCILIATION_CASE_STATES = Object.freeze([
  "OPEN",
  "RESOLVED",
  "REOPENED"
]);

export const RECONCILIATION_DECISION_ACTIONS = Object.freeze({
  ACCEPT_CANONICAL: "ACCEPT_CANONICAL",
  CONFIRM_DUPLICATE: "CONFIRM_DUPLICATE",
  QUARANTINE_CONFLICT: "QUARANTINE_CONFLICT",
  REJECT_CANDIDATE: "REJECT_CANDIDATE",
  REOPEN_FOR_CORRECTION: "REOPEN_FOR_CORRECTION"
});

const OUTCOME_SET = new Set(Object.values(RECONCILIATION_OUTCOMES));
const DECISION_ACTION_SET = new Set(Object.values(RECONCILIATION_DECISION_ACTIONS));

const PROHIBITED_PII_FIELDS = new Set([
  "studentName",
  "student_name",
  "learnerName",
  "learner_name",
  "fullName",
  "full_name",
  "firstName",
  "first_name",
  "lastName",
  "last_name",
  "ssn",
  "socialSecurityNumber",
  "dateOfBirth",
  "date_of_birth",
  "dob",
  "email",
  "emailAddress",
  "phone",
  "phoneNumber"
]);

const PROHIBITED_ACADEMIC_DECISION_FIELDS = new Set([
  "admissionsDecision",
  "admissions_decision",
  "admitted",
  "transferCredit",
  "transfer_credit",
  "transferCreditAwarded",
  "transfer_credit_awarded",
  "creditsGranted",
  "credits_granted",
  "courseEquivalency",
  "course_equivalency",
  "graduationApproved",
  "graduation_approved",
  "degreeConferred",
  "degree_conferred",
  "academicStanding",
  "academic_standing",
  "gpa"
]);

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
const EMAIL_LIKE_REGEX = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export class ReconciliationValidationError extends TypeError {
  constructor(message) {
    super(message);
    this.name = "ReconciliationValidationError";
    this.statusCode = 400;
  }
}

export class ReconciliationBoundaryError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReconciliationBoundaryError";
    this.statusCode = 422;
  }
}

export class ReconciliationConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReconciliationConflictError";
    this.statusCode = 409;
  }
}

export class ReconciliationNotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = "ReconciliationNotFoundError";
    this.statusCode = 404;
  }
}

function requiredString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ReconciliationValidationError(`${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

function assertNoProhibitedFields(obj, path = "input") {
  if (!obj || typeof obj !== "object") {
    return;
  }
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i += 1) {
      assertNoProhibitedFields(obj[i], `${path}[${i}]`);
    }
    return;
  }
  for (const [key, val] of Object.entries(obj)) {
    if (PROHIBITED_PII_FIELDS.has(key)) {
      throw new ReconciliationBoundaryError(
        `Prohibited student PII field "${key}" is forbidden in records reconciliation (${path}.${key})`
      );
    }
    if (PROHIBITED_ACADEMIC_DECISION_FIELDS.has(key)) {
      throw new ReconciliationBoundaryError(
        `Prohibited academic decision field "${key}" cannot be authorized by reconciliation (${path}.${key})`
      );
    }
    if (typeof val === "string" && EMAIL_LIKE_REGEX.test(val)) {
      throw new ReconciliationBoundaryError(
        `Email-like PII value is forbidden in records reconciliation (${path}.${key})`
      );
    }
    if (val && typeof val === "object") {
      assertNoProhibitedFields(val, `${path}.${key}`);
    }
  }
}

export function computeCanonicalRecordDigest({
  tenantId,
  issuerInstitutionId,
  recordReference,
  recordType,
  contentDigest
} = {}) {
  const t = requiredString(tenantId, "tenantId");
  const iss = requiredString(issuerInstitutionId, "issuerInstitutionId");
  const ref = requiredString(recordReference, "recordReference");
  const type = requiredString(recordType, "recordType");
  const rawDigest = requiredString(contentDigest, "contentDigest").toLowerCase();

  if (!SHA256_HEX_REGEX.test(rawDigest)) {
    throw new ReconciliationValidationError(
      "contentDigest must be a 64-character lowercase SHA-256 hex string"
    );
  }

  return createHash("sha256")
    .update(
      JSON.stringify({
        v: "uep.reconciliation.canonical.v1",
        tenantId: t,
        issuerInstitutionId: iss,
        recordReference: ref,
        recordType: type,
        contentDigest: rawDigest
      })
    )
    .digest("hex");
}

export function validateReconciliationCandidate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ReconciliationValidationError("reconciliation candidate must be an object");
  }
  assertNoProhibitedFields(input, "candidate");

  const tenantId = requiredString(input.tenantId, "tenantId");
  const reviewingInstitutionId = requiredString(
    input.reviewingInstitutionId,
    "reviewingInstitutionId"
  );
  const issuerInstitutionId = requiredString(
    input.issuerInstitutionId,
    "issuerInstitutionId"
  );
  const exchangeId = requiredString(input.exchangeId, "exchangeId");
  const channel = requiredString(input.channel, "channel");
  const recordReference = requiredString(input.recordReference, "recordReference");
  const recordType = requiredString(input.recordType, "recordType");
  const idempotencyKey = requiredString(input.idempotencyKey, "idempotencyKey");

  if (recordReference.length > 256) {
    throw new ReconciliationValidationError("recordReference exceeds 256 characters");
  }
  if (idempotencyKey.length > 128) {
    throw new ReconciliationValidationError("idempotencyKey exceeds 128 characters");
  }

  const contentDigest =
    typeof input.contentDigest === "string" && input.contentDigest.trim().length > 0
      ? input.contentDigest.trim().toLowerCase()
      : null;

  if (contentDigest !== null && !SHA256_HEX_REGEX.test(contentDigest)) {
    throw new ReconciliationValidationError(
      "contentDigest must be a 64-character lowercase SHA-256 hex string when provided"
    );
  }

  const issuerEvidence =
    input.issuerEvidence && typeof input.issuerEvidence === "object" && !Array.isArray(input.issuerEvidence)
      ? input.issuerEvidence
      : null;

  const issuerVerified = issuerEvidence?.verified === true;
  const issuerAuthorityStatus =
    typeof issuerEvidence?.authorityStatus === "string"
      ? issuerEvidence.authorityStatus.trim().toLowerCase()
      : "unverified";
  const attestationRef =
    typeof issuerEvidence?.attestationRef === "string" && issuerEvidence.attestationRef.trim().length > 0
      ? issuerEvidence.attestationRef.trim()
      : null;

  const matchBasis =
    typeof input.matchBasis === "string" && input.matchBasis.trim().length > 0
      ? input.matchBasis.trim().toLowerCase()
      : "institution_scoped_identity";

  return createImmutableSnapshot({
    tenantId,
    reviewingInstitutionId,
    issuerInstitutionId,
    exchangeId,
    channel,
    recordReference,
    recordType,
    idempotencyKey,
    contentDigest,
    matchBasis,
    issuerEvidence: {
      verified: issuerVerified,
      authorityStatus: issuerAuthorityStatus,
      attestationRef
    }
  });
}

export function evaluateRecordReconciliation({
  candidate,
  existingRecords = []
} = {}) {
  const normalized = validateReconciliationCandidate(candidate);

  if (!Array.isArray(existingRecords)) {
    throw new ReconciliationValidationError("existingRecords must be an array");
  }

  if (normalized.matchBasis !== "institution_scoped_identity") {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.AMBIGUOUS_UNRESOLVED,
      requiresHumanReview: true,
      createsCanonicalRecord: false,
      reasonCode: "unsupported_match_basis",
      matchedExchangeId: null,
      canonicalDigest: null,
      candidate: normalized
    });
  }

  if (
    normalized.issuerEvidence.authorityStatus === "revoked" ||
    normalized.issuerEvidence.authorityStatus === "suspended"
  ) {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.REVOKED_AUTHORITY,
      requiresHumanReview: true,
      createsCanonicalRecord: false,
      reasonCode: `issuer_authority_${normalized.issuerEvidence.authorityStatus}`,
      matchedExchangeId: null,
      canonicalDigest: null,
      candidate: normalized
    });
  }

  if (
    normalized.issuerEvidence.verified !== true ||
    normalized.issuerEvidence.authorityStatus !== "active" ||
    !normalized.issuerEvidence.attestationRef ||
    !normalized.contentDigest
  ) {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.MISSING_EVIDENCE,
      requiresHumanReview: true,
      createsCanonicalRecord: false,
      reasonCode: !normalized.contentDigest
        ? "missing_content_digest"
        : "missing_or_unverified_issuer_evidence",
      matchedExchangeId: null,
      canonicalDigest: null,
      candidate: normalized
    });
  }

  const canonicalDigest = computeCanonicalRecordDigest({
    tenantId: normalized.tenantId,
    issuerInstitutionId: normalized.issuerInstitutionId,
    recordReference: normalized.recordReference,
    recordType: normalized.recordType,
    contentDigest: normalized.contentDigest
  });

  const crossTenantCollisions = existingRecords.filter(
    (rec) =>
      rec &&
      typeof rec === "object" &&
      rec.tenantId !== normalized.tenantId &&
      rec.recordReference === normalized.recordReference
  );
  if (crossTenantCollisions.length > 0) {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.AMBIGUOUS_UNRESOLVED,
      requiresHumanReview: true,
      createsCanonicalRecord: false,
      reasonCode: "cross_tenant_identifier_collision",
      matchedExchangeId: null,
      canonicalDigest,
      candidate: normalized
    });
  }

  const sameTenantSameRef = existingRecords.filter(
    (rec) =>
      rec &&
      typeof rec === "object" &&
      rec.tenantId === normalized.tenantId &&
      rec.recordReference === normalized.recordReference &&
      rec.recordType === normalized.recordType
  );

  const differentIssuerMatches = sameTenantSameRef.filter(
    (rec) => rec.issuerInstitutionId !== normalized.issuerInstitutionId
  );
  if (differentIssuerMatches.length > 0) {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.AMBIGUOUS_UNRESOLVED,
      requiresHumanReview: true,
      createsCanonicalRecord: false,
      reasonCode: "cross_issuer_identifier_collision",
      matchedExchangeId: null,
      canonicalDigest,
      candidate: normalized
    });
  }

  const scopedMatches = sameTenantSameRef.filter(
    (rec) => rec.issuerInstitutionId === normalized.issuerInstitutionId
  );

  if (scopedMatches.length === 0) {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.MATCHED_CANONICAL,
      requiresHumanReview: false,
      createsCanonicalRecord: true,
      reasonCode: "new_verified_canonical_record",
      matchedExchangeId: normalized.exchangeId,
      canonicalDigest,
      candidate: normalized
    });
  }

  const distinctDigests = new Set(
    scopedMatches.map((rec) => rec.canonicalDigest).filter(Boolean)
  );
  if (distinctDigests.size > 1 || !distinctDigests.has(canonicalDigest)) {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.VERSION_CONFLICT,
      requiresHumanReview: true,
      createsCanonicalRecord: false,
      reasonCode: "canonical_digest_mismatch",
      matchedExchangeId: scopedMatches[0].exchangeId ?? null,
      canonicalDigest,
      candidate: normalized
    });
  }

  const sameExchange = scopedMatches.find(
    (rec) => rec.exchangeId === normalized.exchangeId
  );
  if (sameExchange) {
    return createImmutableSnapshot({
      outcome: RECONCILIATION_OUTCOMES.MATCHED_CANONICAL,
      requiresHumanReview: false,
      createsCanonicalRecord: false,
      reasonCode: "idempotent_same_exchange_match",
      matchedExchangeId: sameExchange.exchangeId,
      canonicalDigest,
      candidate: normalized
    });
  }

  return createImmutableSnapshot({
    outcome: RECONCILIATION_OUTCOMES.DUPLICATE_CROSS_CHANNEL,
    requiresHumanReview: false,
    createsCanonicalRecord: false,
    reasonCode: "identical_record_across_exchange_channels",
    matchedExchangeId: scopedMatches[0].exchangeId,
    canonicalDigest,
    candidate: normalized
  });
}

export function validateReconciliationResolution(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ReconciliationValidationError("resolution input must be an object");
  }
  assertNoProhibitedFields(input, "resolution");

  const tenantId = requiredString(input.tenantId, "tenantId");
  const reviewingInstitutionId = requiredString(
    input.reviewingInstitutionId,
    "reviewingInstitutionId"
  );
  const caseId = requiredString(input.caseId, "caseId");
  const decisionAction = requiredString(input.decisionAction, "decisionAction");
  const rationale = requiredString(input.rationale, "rationale");

  if (!DECISION_ACTION_SET.has(decisionAction)) {
    throw new ReconciliationValidationError(
      `Unsupported reconciliation decisionAction "${decisionAction}"`
    );
  }

  if (input.automated === true || input.actorType !== "person") {
    throw new ReconciliationBoundaryError(
      "Reconciliation decisions require an authorized human reviewer (actorType must be 'person' and automated cannot be true)"
    );
  }

  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
    throw new ReconciliationValidationError(
      "expectedVersion must be a positive safe integer"
    );
  }

  const supersedesDecisionId =
    typeof input.supersedesDecisionId === "string" && input.supersedesDecisionId.trim().length > 0
      ? input.supersedesDecisionId.trim()
      : null;

  if (
    decisionAction === RECONCILIATION_DECISION_ACTIONS.REOPEN_FOR_CORRECTION &&
    !supersedesDecisionId
  ) {
    throw new ReconciliationValidationError(
      "REOPEN_FOR_CORRECTION requires supersedesDecisionId referencing the prior decision"
    );
  }

  return createImmutableSnapshot({
    tenantId,
    reviewingInstitutionId,
    caseId,
    expectedVersion: input.expectedVersion,
    decisionAction,
    rationale,
    supersedesDecisionId,
    actorType: "person",
    automated: false
  });
}

export function isValidReconciliationOutcome(outcome) {
  return OUTCOME_SET.has(outcome);
}
