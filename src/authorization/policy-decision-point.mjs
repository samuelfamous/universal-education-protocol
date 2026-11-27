import { randomUUID } from "node:crypto";
import { TRUSTED_CONTEXT_STATUS } from "./trusted-context.mjs";
import {
  resolvePolicyInformation,
  PIP_STATUS
} from "./policy-information-point.mjs";
import {
  resolvePolicyInformationDependencySnapshot
} from "./policy-information-dependency-snapshot.mjs";
import {
  validateAuthorizationDecisionEvidence
} from "./authorization-evidence-validators.mjs";

export const AUTHORIZATION_OUTCOME = Object.freeze({
  PERMIT: "PERMIT",
  DENY: "DENY",
  STEP_UP_REQUIRED: "STEP_UP_REQUIRED",
  INDETERMINATE: "INDETERMINATE"
});

export const PDP_FAILURE = Object.freeze({
  TRUSTED_CONTEXT_UNAVAILABLE: "trusted_context_unavailable",
  CONTEXT_RESOURCE_MISMATCH: "context_resource_mismatch",
  RESOURCE_OWNER_UNRESOLVED: "resource_owner_unresolved",
  POLICY_INFORMATION_UNAVAILABLE: "policy_information_unavailable",
  POLICY_INFORMATION_CONTEXT_MISMATCH: "policy_information_context_mismatch",
  DEPENDENCY_SNAPSHOT_UNAVAILABLE: "dependency_snapshot_unavailable",
  POLICY_EVALUATOR_UNAVAILABLE: "policy_evaluator_unavailable",
  POLICY_EVALUATION_FAILED: "policy_evaluation_failed",
  INVALID_POLICY_RESULT: "invalid_policy_result",
  INVALID_DECISION_METADATA: "invalid_decision_metadata",
  INVALID_DECISION_EVIDENCE: "invalid_decision_evidence"
});

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function stringArray(value) {
  return Array.isArray(value) &&
    value.length > 0 &&
    value.every(nonEmptyString) &&
    new Set(value).size === value.length;
}

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }
  return value;
}

function indeterminate(reason) {
  return Object.freeze({
    outcome: AUTHORIZATION_OUTCOME.INDETERMINATE,
    reason
  });
}

function policyInformationMatchesTrustedContext(information, trustedContext, request) {
  if (
    !isObject(information) ||
    information.status !== PIP_STATUS.RESOLVED ||
    information.resolved !== true ||
    information.authorization_granted !== false ||
    !isObject(information.context) ||
    !isObject(information.facts) ||
    !isObject(information.evidence) ||
    !nonEmptyString(information.evaluated_at) ||
    !Number.isFinite(Date.parse(information.evaluated_at))
  ) {
    return false;
  }

  const context = information.context;
  const membership = trustedContext.institutional_membership;
  const resource = trustedContext.resource;

  return (
    context.actor_ref === trustedContext.actor.actor_ref &&
    context.tenant_id === trustedContext.tenant.tenant_id &&
    context.institution_id === membership.institution_id &&
    context.resource_ref === resource.resource_ref &&
    context.resource_owner_institution_id ===
      resource.record_owner_institution_id &&
    context.action === request.action &&
    context.request_time === request.request_time &&
    (context.purpose ?? undefined) === (request.purpose ?? undefined)
  );
}

export async function evaluateAuthorizationDecision({
  request,
  trustedContext,
  policyInformationProviders,
  policyEvaluator,
  idFactory = randomUUID,
  now = () => new Date()
} = {}) {
  if (
    !isObject(request) ||
    !isObject(trustedContext) ||
    trustedContext.status !== TRUSTED_CONTEXT_STATUS.RESOLVED ||
    trustedContext.trusted !== true
  ) {
    return indeterminate(PDP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
  }

  if (
    !isObject(trustedContext.actor) ||
    !nonEmptyString(trustedContext.actor.actor_ref) ||
    !isObject(trustedContext.tenant) ||
    !nonEmptyString(trustedContext.tenant.tenant_id) ||
    !isObject(trustedContext.institutional_membership) ||
    !isObject(trustedContext.resource) ||
    !nonEmptyString(request.decision_request_id) ||
    !nonEmptyString(request.action) ||
    !nonEmptyString(request.resource_ref) ||
    !nonEmptyString(request.request_time) ||
    !Number.isFinite(Date.parse(request.request_time))
  ) {
    return indeterminate(PDP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
  }

  if (
    trustedContext.resource.resource_ref !== request.resource_ref ||
    trustedContext.resource.tenant_id !== trustedContext.tenant.tenant_id
  ) {
    return indeterminate(PDP_FAILURE.CONTEXT_RESOURCE_MISMATCH);
  }

  if (
    !nonEmptyString(trustedContext.resource.record_owner_institution_id)
  ) {
    return indeterminate(PDP_FAILURE.RESOURCE_OWNER_UNRESOLVED);
  }

  if (
    trustedContext.institutional_membership.tenant_id !==
      trustedContext.tenant.tenant_id ||
    trustedContext.institutional_membership.actor_ref !==
      trustedContext.actor.actor_ref ||
    !nonEmptyString(trustedContext.institutional_membership.institution_id)
  ) {
    return indeterminate(PDP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
  }

  if (typeof policyEvaluator !== "function") {
    return indeterminate(PDP_FAILURE.POLICY_EVALUATOR_UNAVAILABLE);
  }

  let policyInformation;

  try {
    policyInformation = await resolvePolicyInformation({
      trustedContext,
      action: request.action,
      purpose: request.purpose,
      requestTime: request.request_time,
      providers: policyInformationProviders,
      now
    });
  } catch {
    return indeterminate(PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE);
  }

  if (
    !policyInformationMatchesTrustedContext(
      policyInformation,
      trustedContext,
      request
    )
  ) {
    return indeterminate(
      policyInformation?.status === PIP_STATUS.RESOLVED
        ? PDP_FAILURE.POLICY_INFORMATION_CONTEXT_MISMATCH
        : PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE
    );
  }

  let dependencySnapshotTime;
  let dependencySnapshot;

  try {
    dependencySnapshotTime = now();

    if (
      !(dependencySnapshotTime instanceof Date) ||
      Number.isNaN(dependencySnapshotTime.getTime())
    ) {
      return indeterminate(PDP_FAILURE.DEPENDENCY_SNAPSHOT_UNAVAILABLE);
    }

    dependencySnapshot = resolvePolicyInformationDependencySnapshot(
      policyInformation.evidence,
      { now: dependencySnapshotTime }
    );
  } catch {
    return indeterminate(PDP_FAILURE.DEPENDENCY_SNAPSHOT_UNAVAILABLE);
  }

  if (
    !isObject(dependencySnapshot) ||
    dependencySnapshot.valid !== true ||
    dependencySnapshot.status !== "resolved" ||
    dependencySnapshot.authorization_granted !== false ||
    !Array.isArray(dependencySnapshot.dependencies)
  ) {
    return indeterminate(PDP_FAILURE.DEPENDENCY_SNAPSHOT_UNAVAILABLE);
  }

  let evaluation;

  try {
    evaluation = await policyEvaluator(Object.freeze({
      actor: trustedContext.actor,
      tenant: trustedContext.tenant,
      institutional_membership: trustedContext.institutional_membership,
      resource: trustedContext.resource,
      requesting_institution_id:
        trustedContext.institutional_membership.institution_id,
      resource_owner_institution_id:
        trustedContext.resource.record_owner_institution_id,
      action: request.action,
      purpose: request.purpose,
      request_time: request.request_time,
      policy_information: policyInformation,
      policy_information_dependencies: dependencySnapshot.dependencies
    }));
  } catch {
    return indeterminate(PDP_FAILURE.POLICY_EVALUATION_FAILED);
  }

  const allowedOutcomes = Object.values(AUTHORIZATION_OUTCOME);

  if (
    !isObject(evaluation) ||
    !allowedOutcomes.includes(evaluation.outcome) ||
    !nonEmptyString(evaluation.reason_code) ||
    !Array.isArray(evaluation.obligations)
  ) {
    return indeterminate(PDP_FAILURE.INVALID_POLICY_RESULT);
  }

  if (
    evaluation.outcome === AUTHORIZATION_OUTCOME.PERMIT &&
    (
      !stringArray(evaluation.policy_references) ||
      !nonEmptyString(evaluation.policy_version) ||
      !stringArray(evaluation.evidence_references) ||
      !nonEmptyString(evaluation.enforcement_point_ref) ||
      !isObject(evaluation.validity)
    )
  ) {
    return indeterminate(PDP_FAILURE.INVALID_POLICY_RESULT);
  }

  if (
    evaluation.outcome !== AUTHORIZATION_OUTCOME.PERMIT &&
    (
      !Array.isArray(evaluation.policy_references) ||
      !Array.isArray(evaluation.evidence_references)
    )
  ) {
    return indeterminate(PDP_FAILURE.INVALID_POLICY_RESULT);
  }

  let decisionId;
  let evaluatedAt;

  try {
    decisionId = idFactory();
    evaluatedAt = now();
  } catch {
    return indeterminate(PDP_FAILURE.INVALID_DECISION_METADATA);
  }

  if (
    !nonEmptyString(decisionId) ||
    !(evaluatedAt instanceof Date) ||
    Number.isNaN(evaluatedAt.getTime()) ||
    evaluatedAt.getTime() < Date.parse(request.request_time) ||
    evaluatedAt.getTime() < Date.parse(policyInformation.evaluated_at) ||
    evaluatedAt.getTime() < dependencySnapshotTime.getTime()
  ) {
    return indeterminate(PDP_FAILURE.INVALID_DECISION_METADATA);
  }

  const decisionEvidence = {
    evidence_schema_version: "0.2.0",
    dependencies: structuredClone(dependencySnapshot.dependencies),
    ...(request.operation_binding === undefined
      ? {}
      : { operation_binding: structuredClone(request.operation_binding) }),
    decision_id: decisionId,
    decision_request_id: request.decision_request_id,
    actor_ref: trustedContext.actor.actor_ref,
    action: request.action,
    resource_ref: trustedContext.resource.resource_ref,
    tenant_scope: trustedContext.tenant.tenant_id,
    institution_scope: trustedContext.institutional_membership.institution_id,
    resource_owner_institution_scope:
      trustedContext.resource.record_owner_institution_id,
    outcome: evaluation.outcome,
    evaluated_at: evaluatedAt.toISOString(),
    policy_references: [...evaluation.policy_references],
    policy_version: evaluation.policy_version ?? "not-applicable",
    evidence_references: [...evaluation.evidence_references],
    enforcement_point_ref: evaluation.enforcement_point_ref,
    obligations: structuredClone(evaluation.obligations),
    validity: structuredClone(evaluation.validity),
    reason_code: evaluation.reason_code,
    ...(nonEmptyString(request.correlation_id)
      ? { correlation_id: request.correlation_id }
      : {})
  };

  const validation = validateAuthorizationDecisionEvidence(decisionEvidence);

  if (!validation.valid) {
    return indeterminate(PDP_FAILURE.INVALID_DECISION_EVIDENCE);
  }

  return deepFreeze({
    outcome: evaluation.outcome,
    reason: evaluation.reason_code,
    decision_evidence: decisionEvidence
  });
}
