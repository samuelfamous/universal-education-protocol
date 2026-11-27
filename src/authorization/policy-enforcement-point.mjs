import { AUTHORIZATION_OUTCOME } from "./policy-decision-point.mjs";
import {
  verifyAuthorizationDecisionEvidence,
  DECISION_EVIDENCE_STATUS
} from "./decision-evidence-verifier.mjs";

export const ENFORCEMENT_STATUS = Object.freeze({
  EXECUTED: "executed",
  DENIED: "denied",
  STEP_UP_REQUIRED: "step_up_required",
  INDETERMINATE: "indeterminate",
  OBLIGATIONS_UNSATISFIED: "obligations_unsatisfied",
  EXECUTION_FAILED: "execution_failed"
});

export const PEP_FAILURE = Object.freeze({
  INVALID_INPUT: "invalid_input",
  DECISION_UNVERIFIED: "decision_unverified",
  DECISION_CONTEXT_MISMATCH: "decision_context_mismatch",
  OPERATION_BINDING_MISMATCH: "operation_binding_mismatch",
  EVIDENCE_INVALID: "evidence_invalid",
  EVIDENCE_NOT_YET_VALID: "evidence_not_yet_valid",
  EVIDENCE_EXPIRED: "evidence_expired",
  EVIDENCE_REVOKED: "evidence_revoked",
  EVIDENCE_INDETERMINATE: "evidence_indeterminate",
  DEPENDENCY_VERIFIER_UNAVAILABLE: "dependency_verifier_unavailable",
  DEPENDENCY_VERIFICATION_FAILED: "dependency_verification_failed",
  OBLIGATION_VERIFIER_UNAVAILABLE: "obligation_verifier_unavailable",
  OBLIGATION_VERIFICATION_FAILED: "obligation_verification_failed",
  OPERATION_UNAVAILABLE: "operation_unavailable",
  OPERATION_FAILED: "operation_failed"
});

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function immutableResult(status, reason) {
  return Object.freeze({ status, reason, executed: false });
}

function deepFreeze(value) {
  if (!isObject(value) && !Array.isArray(value)) {
    return value;
  }

  for (const nestedValue of Object.values(value)) {
    deepFreeze(nestedValue);
  }

  return Object.freeze(value);
}

function mapEvidenceFailure(verification) {
  switch (verification.status) {
    case DECISION_EVIDENCE_STATUS.INVALID:
      return PEP_FAILURE.EVIDENCE_INVALID;
    case DECISION_EVIDENCE_STATUS.NOT_YET_VALID:
      return PEP_FAILURE.EVIDENCE_NOT_YET_VALID;
    case DECISION_EVIDENCE_STATUS.EXPIRED:
      return PEP_FAILURE.EVIDENCE_EXPIRED;
    case DECISION_EVIDENCE_STATUS.REVOKED:
      return PEP_FAILURE.EVIDENCE_REVOKED;
    default:
      return PEP_FAILURE.EVIDENCE_INDETERMINATE;
  }
}

const OPERATION_BINDING_FIELDS = Object.freeze([
  "type",
  "transition_id",
  "submission_id",
  "event_id",
  "from_disposition",
  "to_disposition",
  "reason"
]);

function matchesOperationBinding(evidenceBinding, requestedBinding) {
  if (!isObject(evidenceBinding) || !isObject(requestedBinding)) {
    return false;
  }

  return OPERATION_BINDING_FIELDS.every((field) =>
    nonEmptyString(evidenceBinding[field]) &&
    evidenceBinding[field] === requestedBinding[field]
  ) && evidenceBinding.type === "event_disposition_transition";
}

async function verifyDependencies({
  evidence,
  operationContext,
  verifyDependencySnapshot
}) {
  const dependencies = evidence.dependencies ?? [];

  if (!Array.isArray(dependencies)) {
    return {
      verified: false,
      reason: PEP_FAILURE.DEPENDENCY_VERIFICATION_FAILED
    };
  }

  if (dependencies.length === 0) {
    return { verified: true, reason: null };
  }

  if (typeof verifyDependencySnapshot !== "function") {
    return {
      verified: false,
      reason: PEP_FAILURE.DEPENDENCY_VERIFIER_UNAVAILABLE
    };
  }

  try {
    const result = await verifyDependencySnapshot(Object.freeze({
      dependencies: deepFreeze(structuredClone(dependencies)),
      decisionEvidence: evidence,
      operationContext
    }));

    if (
      !isObject(result) ||
      result.verified !== true ||
      result.current !== true
    ) {
      return {
        verified: false,
        reason: PEP_FAILURE.DEPENDENCY_VERIFICATION_FAILED
      };
    }

    return { verified: true, reason: null };
  } catch {
    return {
      verified: false,
      reason: PEP_FAILURE.DEPENDENCY_VERIFICATION_FAILED
    };
  }
}

export async function enforceAuthorizationDecision({
  decision,
  operationContext,
  verifyAuthenticity,
  checkRevocation,
  verifyDependencySnapshot,
  verifyObligations,
  executeOperation,
  now
} = {}) {
  if (
    !isObject(decision) ||
    !isObject(decision.decision_evidence) ||
    !isObject(operationContext) ||
    !nonEmptyString(operationContext.actor_ref) ||
    !nonEmptyString(operationContext.action) ||
    !nonEmptyString(operationContext.resource_ref) ||
    !nonEmptyString(operationContext.tenant_id) ||
    !nonEmptyString(operationContext.institution_id) ||
    !nonEmptyString(operationContext.resource_owner_institution_id)
  ) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.INVALID_INPUT
    );
  }

  if (decision.outcome === AUTHORIZATION_OUTCOME.DENY) {
    return immutableResult(ENFORCEMENT_STATUS.DENIED, decision.reason);
  }

  if (decision.outcome === AUTHORIZATION_OUTCOME.STEP_UP_REQUIRED) {
    return immutableResult(ENFORCEMENT_STATUS.STEP_UP_REQUIRED, decision.reason);
  }

  if (decision.outcome !== AUTHORIZATION_OUTCOME.PERMIT) {
    return immutableResult(ENFORCEMENT_STATUS.INDETERMINATE, decision.reason);
  }

  const evidence = decision.decision_evidence;

  if (
    evidence.outcome !== AUTHORIZATION_OUTCOME.PERMIT ||
    evidence.actor_ref !== operationContext.actor_ref ||
    evidence.action !== operationContext.action ||
    evidence.resource_ref !== operationContext.resource_ref ||
    evidence.tenant_scope !== operationContext.tenant_id ||
    evidence.institution_scope !== operationContext.institution_id ||
    evidence.resource_owner_institution_scope !== operationContext.resource_owner_institution_id
  ) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.DECISION_CONTEXT_MISMATCH
    );
  }

  const isDispositionTransition =
    operationContext.action === "event.disposition.transition";

  if (
    isDispositionTransition &&
    !matchesOperationBinding(
      evidence.operation_binding,
      operationContext.operation_binding
    )
  ) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.OPERATION_BINDING_MISMATCH
    );
  }

  const verification = await verifyAuthorizationDecisionEvidence({
    evidence,
    verifyAuthenticity,
    checkRevocation,
    ...(now ? { now } : {})
  });

  if (
    verification.status !== DECISION_EVIDENCE_STATUS.VERIFIED ||
    verification.verified !== true
  ) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      mapEvidenceFailure(verification)
    );
  }

  const dependencyVerification = await verifyDependencies({
    evidence,
    operationContext,
    verifyDependencySnapshot
  });

  if (!dependencyVerification.verified) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      dependencyVerification.reason
    );
  }

  if (evidence.obligations.length > 0) {
    if (typeof verifyObligations !== "function") {
      return immutableResult(
        ENFORCEMENT_STATUS.OBLIGATIONS_UNSATISFIED,
        PEP_FAILURE.OBLIGATION_VERIFIER_UNAVAILABLE
      );
    }

    try {
      const obligationResult = await verifyObligations({
        obligations: evidence.obligations,
        decisionEvidence: evidence,
        operationContext
      });

      if (
        !isObject(obligationResult) ||
        obligationResult.satisfied !== true ||
        obligationResult.verified !== true
      ) {
        return immutableResult(
          ENFORCEMENT_STATUS.OBLIGATIONS_UNSATISFIED,
          PEP_FAILURE.OBLIGATION_VERIFICATION_FAILED
        );
      }
    } catch {
      return immutableResult(
        ENFORCEMENT_STATUS.OBLIGATIONS_UNSATISFIED,
        PEP_FAILURE.OBLIGATION_VERIFICATION_FAILED
      );
    }
  }

  if (typeof executeOperation !== "function") {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.OPERATION_UNAVAILABLE
    );
  }

  try {
    const executionContext = Object.freeze({
      actor_ref: evidence.actor_ref,
      action: evidence.action,
      resource_ref: evidence.resource_ref,
      tenant_id: evidence.tenant_scope,
      institution_id: evidence.institution_scope,
      resource_owner_institution_id: evidence.resource_owner_institution_scope,
      decision_id: evidence.decision_id,
      policy_version: evidence.policy_version,
      ...(isDispositionTransition
        ? { operation_binding: deepFreeze(structuredClone(evidence.operation_binding)) }
        : {})
    });

    await executeOperation(executionContext);

    return Object.freeze({
      status: ENFORCEMENT_STATUS.EXECUTED,
      executed: true,
      decision_id: evidence.decision_id
    });
  } catch {
    return immutableResult(
      ENFORCEMENT_STATUS.EXECUTION_FAILED,
      PEP_FAILURE.OPERATION_FAILED
    );
  }
}
