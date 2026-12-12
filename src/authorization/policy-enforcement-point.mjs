
import { AUTHORIZATION_OUTCOME } from "./policy-decision-point.mjs";
import {
  verifyAuthorizationDecisionEvidence,
  DECISION_EVIDENCE_STATUS
} from "./decision-evidence-verifier.mjs";
import {
  createImmutableSnapshot
} from "../security/immutable-snapshot.mjs";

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
  AUTHORITY_REVISION_MISMATCH: "authority_revision_mismatch",
  POLICY_AUTHORITY_VERIFIER_UNAVAILABLE: "policy_authority_verifier_unavailable",
  POLICY_AUTHORITY_VERIFICATION_FAILED: "policy_authority_verification_failed",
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

const RESOURCE_SCOPE = Object.freeze({
  INSTITUTION: "institution_scoped",
  PLATFORM_SYSTEM: "platform_system_scoped"
});

const PRINCIPAL_TYPE = Object.freeze({
  PERSON: "person",
  SERVICE: "service"
});

const AUTHORITY_REVISION_FENCED_ACTIONS = new Set([
  "event.disposition.transition",
  "event.submission.create",
  "key.trust_anchor.bootstrap",
  "key.lifecycle.enroll",
  "key.lifecycle.activate",
  "key.lifecycle.suspend",
  "key.lifecycle.reinstate",
  "key.lifecycle.retire",
  "key.lifecycle.revoke",
  "key.lifecycle.rotate",
  "records.exchange.create",
  "records.exchange.transition",
  "records.reconciliation.evaluate",
  "records.reconciliation.resolve",
  "records.reconciliation.read"
]);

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
  if (!isObject(value) && !Array.isArray(value)) return value;
  for (const nestedValue of Object.values(value)) deepFreeze(nestedValue);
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
  if (!isObject(evidenceBinding) || !isObject(requestedBinding)) return false;

  return OPERATION_BINDING_FIELDS.every((field) =>
    nonEmptyString(evidenceBinding[field]) &&
    evidenceBinding[field] === requestedBinding[field]
  ) && evidenceBinding.type === "event_disposition_transition";
}

function usesExplicitScopeAndPrincipal(evidence) {
  return (
    evidence.evidence_schema_version === "0.3.0" ||
    evidence.evidence_schema_version === "0.4.0" ||
    evidence.evidence_schema_version === "0.5.0"
  );
}

function isLegacyInstitutionContext(operationContext, evidence) {
  return !usesExplicitScopeAndPrincipal(evidence) &&
    !Object.hasOwn(operationContext, "resource_scope") &&
    !Object.hasOwn(evidence, "resource_scope");
}

function matchesResourceScope(operationContext, evidence) {
  if (isLegacyInstitutionContext(operationContext, evidence)) {
    return (
      nonEmptyString(operationContext.institution_id) &&
      nonEmptyString(operationContext.resource_owner_institution_id) &&
      evidence.institution_scope === operationContext.institution_id &&
      evidence.resource_owner_institution_scope ===
        operationContext.resource_owner_institution_id
    );
  }

  const requested = operationContext.resource_scope;
  const authorized = evidence.resource_scope;

  if (!isObject(requested) || !isObject(authorized)) return false;
  if (requested.type !== authorized.type) return false;

  if (requested.type === RESOURCE_SCOPE.INSTITUTION) {
    return (
      nonEmptyString(requested.requesting_institution_id) &&
      nonEmptyString(requested.resource_owner_institution_id) &&
      authorized.requesting_institution_id === requested.requesting_institution_id &&
      authorized.resource_owner_institution_id ===
        requested.resource_owner_institution_id
    );
  }

  if (requested.type === RESOURCE_SCOPE.PLATFORM_SYSTEM) {
    return (
      nonEmptyString(requested.platform_system_scope) &&
      nonEmptyString(requested.authority_ref) &&
      nonEmptyString(requested.accountable_owner_ref) &&
      authorized.platform_system_scope === requested.platform_system_scope &&
      authorized.authority_ref === requested.authority_ref &&
      authorized.accountable_owner_ref === requested.accountable_owner_ref
    );
  }

  return false;
}

function matchesPrincipal(operationContext, evidence) {
  if (!usesExplicitScopeAndPrincipal(evidence)) {
    return !Object.hasOwn(operationContext, "principal");
  }

  const requested = operationContext.principal;
  const authorized = evidence.principal;

  if (!isObject(requested) || !isObject(authorized)) return false;
  if (requested.type !== authorized.type) return false;

  if (requested.type === PRINCIPAL_TYPE.PERSON) {
    return authorized.type === PRINCIPAL_TYPE.PERSON;
  }

  if (requested.type === PRINCIPAL_TYPE.SERVICE) {
    return (
      nonEmptyString(requested.service_principal_ref) &&
      nonEmptyString(requested.accountable_owner_ref) &&
      authorized.service_principal_ref === requested.service_principal_ref &&
      authorized.accountable_owner_ref === requested.accountable_owner_ref
    );
  }

  return false;
}

function matchesAuthorityRevision(operationContext, evidence) {
  if (
    !["0.4.0", "0.5.0"].includes(evidence.evidence_schema_version) ||
    !isObject(evidence.authority_revision)
  ) {
    return false;
  }

  const authorityRevision = evidence.authority_revision;
  const expectedRevision = operationContext.authority_revision;

  if (
    authorityRevision.tenant_id !== operationContext.tenant_id ||
    !Number.isSafeInteger(authorityRevision.revision) ||
    authorityRevision.revision <= 0
  ) {
    return false;
  }

  // When trusted context supplies an expected revision, evidence must match it.
  if (expectedRevision !== undefined) {
    return (
      isObject(expectedRevision) &&
      expectedRevision.tenant_id === authorityRevision.tenant_id &&
      expectedRevision.revision === authorityRevision.revision
    );
  }

  return true;
}

function sameStringArray(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  if (!left.every(nonEmptyString) || !right.every(nonEmptyString)) return false;
  if (new Set(left).size !== left.length || new Set(right).size !== right.length) {
    return false;
  }

  const a = [...left].sort();
  const b = [...right].sort();

  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function matchesPolicyAuthorityScope(policyScope, resourceScope, tenantId) {
  if (!isObject(policyScope) || !isObject(resourceScope)) return false;
  if (policyScope.tenant_id !== tenantId) return false;

  if (resourceScope.type === RESOURCE_SCOPE.INSTITUTION) {
    return (
      policyScope.type === RESOURCE_SCOPE.INSTITUTION &&
      nonEmptyString(policyScope.institution_id) &&
      policyScope.institution_id === resourceScope.resource_owner_institution_id
    );
  }

  if (resourceScope.type === RESOURCE_SCOPE.PLATFORM_SYSTEM) {
    return (
      policyScope.type === RESOURCE_SCOPE.PLATFORM_SYSTEM &&
      nonEmptyString(policyScope.platform_system_scope) &&
      policyScope.platform_system_scope === resourceScope.platform_system_scope
    );
  }

  return false;
}

function validPolicyAuthority(evidence, operationContext) {
  const authority = evidence.policy_authority;

  if (
    !isObject(authority) ||
    !nonEmptyString(authority.policy_set_ref) ||
    !nonEmptyString(authority.policy_key) ||
    !nonEmptyString(authority.policy_version_ref) ||
    !/^sha256:[0-9a-f]{64}$/.test(authority.policy_content_digest ?? "") ||
    !nonEmptyString(authority.publication_event_ref) ||
    !(
      nonEmptyString(authority.publication_history_revision) ||
      (Number.isSafeInteger(authority.publication_history_revision) &&
        authority.publication_history_revision > 0)
    ) ||
    !Array.isArray(authority.approval_refs) ||
    !authority.approval_refs.every(nonEmptyString) ||
    new Set(authority.approval_refs).size !== authority.approval_refs.length ||
    !nonEmptyString(authority.governance_policy_ref) ||
    !nonEmptyString(authority.governance_policy_version) ||
    !matchesPolicyAuthorityScope(
      authority.scope,
      evidence.resource_scope,
      operationContext.tenant_id
    )
  ) {
    return false;
  }

  return true;
}

/**
 * Independently verifies that the exact policy authority recorded in v0.5.0
 * evidence is still current at the enforcement boundary.
 *
 * The verifier must check the authoritative policy set/version, content
 * digest, publication history, approval and governance evidence, and scope.
 * A generic "verified" response is insufficient: the verifier must echo the
 * exact identity it checked.
 */
async function verifyPolicyAuthority({
  evidence,
  operationContext,
  verifyPolicyAuthorityCurrent
}) {
  if (evidence.evidence_schema_version !== "0.5.0") {
    return { verified: true, reason: null };
  }

  if (!validPolicyAuthority(evidence, operationContext)) {
    return {
      verified: false,
      reason: PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED
    };
  }

  if (typeof verifyPolicyAuthorityCurrent !== "function") {
    return {
      verified: false,
      reason: PEP_FAILURE.POLICY_AUTHORITY_VERIFIER_UNAVAILABLE
    };
  }

  const authority = evidence.policy_authority;

  try {
    const result = await verifyPolicyAuthorityCurrent(Object.freeze({
      policyAuthority: deepFreeze(structuredClone(authority)),
      decisionEvidence: evidence,
      operationContext
    }));

    if (
      !isObject(result) ||
      result.verified !== true ||
      result.current !== true ||
      result.policy_set_ref !== authority.policy_set_ref ||
      result.policy_key !== authority.policy_key ||
      result.policy_version_ref !== authority.policy_version_ref ||
      result.policy_content_digest !== authority.policy_content_digest ||
      result.publication_event_ref !== authority.publication_event_ref ||
      result.publication_history_revision !== authority.publication_history_revision ||
      result.governance_policy_ref !== authority.governance_policy_ref ||
      result.governance_policy_version !== authority.governance_policy_version ||
      !sameStringArray(result.approval_refs, authority.approval_refs) ||
      !isObject(result.scope) ||
      result.scope.type !== authority.scope.type ||
      result.scope.tenant_id !== authority.scope.tenant_id ||
      (
        authority.scope.type === RESOURCE_SCOPE.INSTITUTION
          ? result.scope.institution_id !== authority.scope.institution_id
          : result.scope.platform_system_scope !== authority.scope.platform_system_scope
      )
    ) {
      return {
        verified: false,
        reason: PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED
      };
    }

    return { verified: true, reason: null };
  } catch {
    return {
      verified: false,
      reason: PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED
    };
  }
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

    if (!isObject(result) || result.verified !== true || result.current !== true) {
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
  verifyPolicyAuthorityCurrent,
  verifyObligations,
  executeOperation,
  now
} = {}) {
  let decisionSnapshot;
  let operationContextSnapshot;

  try {
    decisionSnapshot = createImmutableSnapshot(decision);
    operationContextSnapshot = createImmutableSnapshot(operationContext);
  } catch {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.INVALID_INPUT
    );
  }

  decision = decisionSnapshot;
  operationContext = operationContextSnapshot;

  if (
    !isObject(decision) ||
    !isObject(decision.decision_evidence) ||
    !isObject(operationContext) ||
    !nonEmptyString(operationContext.actor_ref) ||
    !nonEmptyString(operationContext.action) ||
    !nonEmptyString(operationContext.resource_ref) ||
    !nonEmptyString(operationContext.tenant_id)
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

  const isDispositionTransition =
    operationContext.action === "event.disposition.transition";

  const isEventSubmission =
    operationContext.action === "event.submission.create";

  const requiresAuthorityRevision =
    AUTHORITY_REVISION_FENCED_ACTIONS.has(operationContext.action);

  if (
    evidence.outcome !== AUTHORIZATION_OUTCOME.PERMIT ||
    evidence.actor_ref !== operationContext.actor_ref ||
    evidence.action !== operationContext.action ||
    evidence.resource_ref !== operationContext.resource_ref ||
    evidence.tenant_scope !== operationContext.tenant_id ||
    !matchesResourceScope(operationContext, evidence) ||
    !matchesPrincipal(operationContext, evidence)
  ) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.DECISION_CONTEXT_MISMATCH
    );
  }

  if (
    isEventSubmission &&
    evidence.evidence_schema_version !== "0.5.0"
  ) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.AUTHORITY_REVISION_MISMATCH
    );
  }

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

  if (
    requiresAuthorityRevision &&
    (
      !matchesAuthorityRevision(operationContext, evidence) ||
      (
        isEventSubmission &&
        (
          !isObject(operationContext.authority_revision) ||
          operationContext.authority_revision.tenant_id !==
            evidence.authority_revision?.tenant_id ||
          operationContext.authority_revision.revision !==
            evidence.authority_revision?.revision
        )
      )
    )
  ) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      PEP_FAILURE.AUTHORITY_REVISION_MISMATCH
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

  const policyAuthorityVerification = await verifyPolicyAuthority({
    evidence,
    operationContext,
    verifyPolicyAuthorityCurrent
  });

  if (!policyAuthorityVerification.verified) {
    return immutableResult(
      ENFORCEMENT_STATUS.INDETERMINATE,
      policyAuthorityVerification.reason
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
    const executionContext = {
      actor_ref: evidence.actor_ref,
      action: evidence.action,
      resource_ref: evidence.resource_ref,
      tenant_id: evidence.tenant_scope,
      decision_id: evidence.decision_id,
      policy_version: evidence.policy_version,
      ...(evidence.evidence_schema_version === "0.5.0"
        ? {
            policy_authority: deepFreeze(
              structuredClone(evidence.policy_authority)
            )
          }
        : {}),
      ...(isLegacyInstitutionContext(operationContext, evidence)
        ? {
            institution_id: evidence.institution_scope,
            resource_owner_institution_id:
              evidence.resource_owner_institution_scope
          }
        : {
            resource_scope: deepFreeze(structuredClone(evidence.resource_scope)),
            principal: deepFreeze(structuredClone(evidence.principal))
          }),
      ...(isDispositionTransition
        ? {
            operation_binding: deepFreeze(
              structuredClone(evidence.operation_binding)
            )
          }
        : {}),
      ...(requiresAuthorityRevision
        ? {
            authority_revision: deepFreeze(
              structuredClone(evidence.authority_revision)
            )
          }
        : {}),
      ...(isEventSubmission
        ? {
            authorization_evidence: deepFreeze(
              structuredClone(evidence)
            )
          }
        : {})
    };

    await executeOperation(deepFreeze(executionContext));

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
