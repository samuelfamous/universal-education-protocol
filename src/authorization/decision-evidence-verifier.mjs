import {
  validateAuthorizationDecisionEvidence
} from "./authorization-evidence-validators.mjs";

export const DECISION_EVIDENCE_STATUS = Object.freeze({
  VERIFIED: "VERIFIED",
  INVALID: "INVALID",
  NOT_YET_VALID: "NOT_YET_VALID",
  EXPIRED: "EXPIRED",
  REVOKED: "REVOKED",
  INDETERMINATE: "INDETERMINATE"
});

export const DECISION_EVIDENCE_FAILURE = Object.freeze({
  INVALID_SCHEMA: "INVALID_SCHEMA",
  INVALID_VALIDITY_INTERVAL: "INVALID_VALIDITY_INTERVAL",
  AUTHENTICITY_VERIFIER_UNAVAILABLE: "AUTHENTICITY_VERIFIER_UNAVAILABLE",
  AUTHENTICITY_UNVERIFIED: "AUTHENTICITY_UNVERIFIED",
  AUTHENTICITY_CHECK_FAILED: "AUTHENTICITY_CHECK_FAILED",
  REVOCATION_CHECK_UNAVAILABLE: "REVOCATION_CHECK_UNAVAILABLE",
  REVOCATION_STATUS_UNVERIFIED: "REVOCATION_STATUS_UNVERIFIED",
  REVOCATION_CHECK_FAILED: "REVOCATION_CHECK_FAILED",
  DECISION_REVOKED: "DECISION_REVOKED",
  DECISION_EVALUATED_IN_FUTURE: "DECISION_EVALUATED_IN_FUTURE"
});

function result(status, reason) {
  return Object.freeze({
    status,
    verified: status === DECISION_EVIDENCE_STATUS.VERIFIED,
    reason
  });
}

export async function verifyAuthorizationDecisionEvidence({
  evidence,
  verifyAuthenticity,
  checkRevocation,
  now = () => new Date()
} = {}) {
  const validation = validateAuthorizationDecisionEvidence(evidence);

  if (!validation.valid) {
    return result(
      DECISION_EVIDENCE_STATUS.INVALID,
      DECISION_EVIDENCE_FAILURE.INVALID_SCHEMA
    );
  }

  const validFrom = Date.parse(evidence.validity.valid_from);
  const validUntil = Date.parse(evidence.validity.valid_until);

  if (
    !Number.isFinite(validFrom) ||
    !Number.isFinite(validUntil) ||
    validFrom >= validUntil
  ) {
    return result(
      DECISION_EVIDENCE_STATUS.INVALID,
      DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL
    );
  }

  let currentTime;

  try {
    const suppliedTime = now();
    currentTime = suppliedTime instanceof Date
      ? suppliedTime.getTime()
      : Date.parse(suppliedTime);
  } catch {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL
    );
  }

  if (!Number.isFinite(currentTime)) {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL
    );
  }

  if (currentTime < validFrom) {
    return result(
      DECISION_EVIDENCE_STATUS.NOT_YET_VALID,
      DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL
    );
  }

  const evaluatedAt = Date.parse(evidence.evaluated_at);

  if (!Number.isFinite(evaluatedAt) || evaluatedAt > currentTime) {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.DECISION_EVALUATED_IN_FUTURE
    );
  }

  if (currentTime >= validUntil) {
    return result(
      DECISION_EVIDENCE_STATUS.EXPIRED,
      DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL
    );
  }

  if (typeof verifyAuthenticity !== "function") {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.AUTHENTICITY_VERIFIER_UNAVAILABLE
    );
  }

  let authentic;

  try {
    authentic = await verifyAuthenticity(evidence);
  } catch {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.AUTHENTICITY_CHECK_FAILED
    );
  }

  if (authentic !== true) {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.AUTHENTICITY_UNVERIFIED
    );
  }

  if (typeof checkRevocation !== "function") {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.REVOCATION_CHECK_UNAVAILABLE
    );
  }

  let revocation;

  try {
    revocation = await checkRevocation(evidence);
  } catch {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.REVOCATION_CHECK_FAILED
    );
  }

  if (
    !revocation ||
    revocation.verified !== true ||
    typeof revocation.revoked !== "boolean"
  ) {
    return result(
      DECISION_EVIDENCE_STATUS.INDETERMINATE,
      DECISION_EVIDENCE_FAILURE.REVOCATION_STATUS_UNVERIFIED
    );
  }

  if (revocation.revoked) {
    return result(
      DECISION_EVIDENCE_STATUS.REVOKED,
      DECISION_EVIDENCE_FAILURE.DECISION_REVOKED
    );
  }

  return result(DECISION_EVIDENCE_STATUS.VERIFIED, null);
}
