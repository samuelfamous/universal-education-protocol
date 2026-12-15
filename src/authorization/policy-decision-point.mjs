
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

export const AUTHORIZATION_OUTCOME = Object.freeze({
  PERMIT: "PERMIT",
  DENY: "DENY",
  STEP_UP_REQUIRED: "STEP_UP_REQUIRED",
  INDETERMINATE: "INDETERMINATE"
});

export const PDP_FAILURE = Object.freeze({
  TRUSTED_CONTEXT_UNAVAILABLE: "trusted_context_unavailable",
  CONTEXT_RESOURCE_MISMATCH: "context_resource_mismatch",
  AUTHORITY_REVISION_UNAVAILABLE: "authority_revision_unavailable",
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

function resolveTrustedAuthorityRevision(trustedContext, action) {
  if (!AUTHORITY_REVISION_FENCED_ACTIONS.has(action)) {
    return { valid: true, authorityRevision: null };
  }

  const candidate = trustedContext.authority_revision;

  if (
    !isObject(candidate) ||
    candidate.tenant_id !== trustedContext.tenant.tenant_id ||
    !Number.isSafeInteger(candidate.revision) ||
    candidate.revision < 1
  ) {
    return { valid: false, authorityRevision: null };
  }

  return {
    valid: true,
    authorityRevision: {
      tenant_id: candidate.tenant_id,
      revision: candidate.revision
    }
  };
}

function resolveDecisionScope(context, action) {
  const resource = context.resource;
  const actor = context.actor;
  const tenant = context.tenant;
  const scopeType = resource.record_scope ??
    (nonEmptyString(resource.record_owner_institution_id)
      ? "institution_scoped"
      : null);

  if (scopeType === "institution_scoped") {
    const membership = context.institutional_membership;

    if (
      !isObject(membership) ||
      !nonEmptyString(resource.record_owner_institution_id) ||
      nonEmptyString(resource.platform_system_scope) ||
      membership.actor_ref !== actor.actor_ref ||
      membership.tenant_id !== tenant.tenant_id ||
      !nonEmptyString(membership.institution_id)
    ) return null;

    if (actor.actor_type === "service") {
      const service = context.service_principal;

      if (
        !isObject(service) ||
        service.actor_ref !== actor.actor_ref ||
        service.tenant_id !== tenant.tenant_id ||
        service.institution_id !== membership.institution_id ||
        !Array.isArray(service.permitted_actions) ||
        !service.permitted_actions.includes(action)
      ) return null;
    }

    return {
      type: "institution_scoped",
      requesting_institution_id: membership.institution_id,
      resource_owner_institution_id: resource.record_owner_institution_id
    };
  }

  if (scopeType === "platform_system_scoped") {
    const authority = context.platform_system_authority;

    if (
      !nonEmptyString(resource.platform_system_scope) ||
      nonEmptyString(resource.record_owner_institution_id) ||
      !isObject(authority) ||
      authority.actor_ref !== actor.actor_ref ||
      authority.tenant_id !== tenant.tenant_id ||
      authority.platform_system_scope !== resource.platform_system_scope ||
      !nonEmptyString(authority.authority_ref) ||
      !nonEmptyString(authority.accountable_owner_ref) ||
      !Array.isArray(authority.permitted_actions) ||
      !authority.permitted_actions.includes(action)
    ) return null;

    if (actor.actor_type === "service") {
      const service = context.service_principal;

      if (
        !isObject(service) ||
        service.actor_ref !== actor.actor_ref ||
        service.tenant_id !== tenant.tenant_id ||
        service.platform_system_scope !== resource.platform_system_scope ||
        !Array.isArray(service.permitted_actions) ||
        !service.permitted_actions.includes(action)
      ) return null;
    }

    return {
      type: "platform_system_scoped",
      platform_system_scope: resource.platform_system_scope,
      authority_ref: authority.authority_ref,
      accountable_owner_ref: authority.accountable_owner_ref
    };
  }

  return null;
}

function resolveDecisionPrincipal(context) {
  const actor = context.actor;

  if (actor.actor_type === "person") {
    return { type: "person" };
  }

  if (actor.actor_type === "service") {
    const service = context.service_principal;

    if (
      !isObject(service) ||
      !nonEmptyString(service.service_principal_ref) ||
      !nonEmptyString(service.accountable_owner_ref)
    ) return null;

    return {
      type: "service",
      service_principal_ref: service.service_principal_ref,
      accountable_owner_ref: service.accountable_owner_ref
    };
  }

  return null;
}

function policyInformationMatchesTrustedContext(
  information,
  trustedContext,
  request,
  resourceScope
) {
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
  ) return false;

  const context = information.context;
  const resource = trustedContext.resource;

  if (
    context.actor_ref !== trustedContext.actor.actor_ref ||
    context.actor_type !== trustedContext.actor.actor_type ||
    context.tenant_id !== trustedContext.tenant.tenant_id ||
    context.resource_ref !== resource.resource_ref ||
    context.action !== request.action ||
    context.request_time !== request.request_time ||
    (context.purpose ?? undefined) !== (request.purpose ?? undefined) ||
    context.record_scope !== resourceScope.type
  ) return false;

  if (resourceScope.type === "institution_scoped") {
    if (
      context.institution_id !== resourceScope.requesting_institution_id ||
      context.resource_owner_institution_id !==
        resourceScope.resource_owner_institution_id
    ) return false;
  } else if (
    context.platform_system_scope !== resourceScope.platform_system_scope ||
    context.platform_authority_ref !== resourceScope.authority_ref ||
    context.platform_authority_owner_ref !== resourceScope.accountable_owner_ref
  ) {
    return false;
  }

  if (trustedContext.actor.actor_type === "service") {
    const service = trustedContext.service_principal;

    return (
      context.service_principal_ref === service.service_principal_ref &&
      context.service_authority_owner_ref === service.accountable_owner_ref
    );
  }

  return true;
}

function resolveEvidencePolicyAuthority(policyAuthority, trustedContext, resourceScope) {
  if (
    !isObject(policyAuthority) ||
    policyAuthority.status !== "RESOLVED" ||
    policyAuthority.resolved !== true ||
    policyAuthority.authorization_granted !== false ||
    !nonEmptyString(policyAuthority.policy_set_ref) ||
    !nonEmptyString(policyAuthority.policy_key) ||
    !nonEmptyString(policyAuthority.policy_version_ref) ||
    !nonEmptyString(policyAuthority.policy_version) ||
    !/^sha256:[0-9a-f]{64}$/.test(
      policyAuthority.policy_content_digest ?? ""
    ) ||
    !nonEmptyString(policyAuthority.publication_event_ref) ||
    !(
      nonEmptyString(policyAuthority.publication_history_revision) ||
      (
        Number.isSafeInteger(policyAuthority.publication_history_revision) &&
        policyAuthority.publication_history_revision > 0
      )
    ) ||
    !Array.isArray(policyAuthority.approval_refs) ||
    !policyAuthority.approval_refs.every(nonEmptyString) ||
    new Set(policyAuthority.approval_refs).size !==
      policyAuthority.approval_refs.length ||
    !stringArray(policyAuthority.policy_references) ||
    !nonEmptyString(policyAuthority.governance_policy_ref) ||
    !nonEmptyString(policyAuthority.governance_policy_version) ||
    !isObject(policyAuthority.policy_document)
  ) {
    return null;
  }

  const scope = policyAuthority.scope;
  const tenantId = trustedContext.tenant.tenant_id;

  if (
    !isObject(scope) ||
    scope.tenantId !== tenantId
  ) {
    return null;
  }

  let evidenceScope;

  if (resourceScope.type === "institution_scoped") {
    if (
      scope.scopeType !== "institution" ||
      scope.institutionId !==
        resourceScope.resource_owner_institution_id ||
      scope.platformSystemScope !== null
    ) {
      return null;
    }

    evidenceScope = {
      type: "institution_scoped",
      tenant_id: scope.tenantId,
      institution_id: scope.institutionId
    };
  } else if (resourceScope.type === "platform_system_scoped") {
    if (
      scope.scopeType !== "platform_system" ||
      scope.institutionId !== null ||
      scope.platformSystemScope !==
        resourceScope.platform_system_scope
    ) {
      return null;
    }

    evidenceScope = {
      type: "platform_system_scoped",
      tenant_id: scope.tenantId,
      platform_system_scope: scope.platformSystemScope
    };
  } else {
    return null;
  }

  return deepFreeze({
    policy_set_ref: policyAuthority.policy_set_ref,
    policy_key: policyAuthority.policy_key,
    policy_version_ref: policyAuthority.policy_version_ref,
    policy_content_digest: policyAuthority.policy_content_digest,
    publication_event_ref: policyAuthority.publication_event_ref,
    publication_history_revision:
      policyAuthority.publication_history_revision,
    approval_refs: [...policyAuthority.approval_refs],
    governance_policy_ref: policyAuthority.governance_policy_ref,
    governance_policy_version:
      policyAuthority.governance_policy_version,
    scope: evidenceScope
  });
}

export async function evaluateAuthorizationDecision({
  request,
  trustedContext,
  policyInformationProviders,
  policyAuthorityResolver,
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
    !isObject(trustedContext.resource) ||
    !["person", "service"].includes(trustedContext.actor.actor_type) ||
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

  const revisionResult = resolveTrustedAuthorityRevision(
    trustedContext,
    request.action
  );

  if (!revisionResult.valid) {
    return indeterminate(
      PDP_FAILURE.AUTHORITY_REVISION_UNAVAILABLE
    );
  }

  const authorityRevision = revisionResult.authorityRevision;

  const resource = trustedContext.resource;

  if (
    resource.record_scope !== "platform_system_scoped" &&
    !nonEmptyString(resource.platform_system_scope) &&
    !nonEmptyString(resource.record_owner_institution_id)
  ) {
    return indeterminate(PDP_FAILURE.RESOURCE_OWNER_UNRESOLVED);
  }

  const resourceScope = resolveDecisionScope(
    trustedContext,
    request.action
  );

  const principal = resolveDecisionPrincipal(trustedContext);

  if (!resourceScope || !principal) {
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
      policyAuthorityResolver,
      now
    });
  } catch {
    return indeterminate(PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE);
  }

  if (
    !policyInformationMatchesTrustedContext(
      policyInformation,
      trustedContext,
      request,
      resourceScope
    )
  ) {
    return indeterminate(
      policyInformation?.status === PIP_STATUS.RESOLVED
        ? PDP_FAILURE.POLICY_INFORMATION_CONTEXT_MISMATCH
        : PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE
    );
  }

  const evidencePolicyAuthority = resolveEvidencePolicyAuthority(
    policyInformation.policy_authority,
    trustedContext,
    resourceScope
  );

  const rawRestrictions = policyInformation?.evidence?.restrictions;
  if (rawRestrictions === undefined || rawRestrictions === null) {
    return indeterminate(PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE);
  }
  if (isObject(rawRestrictions) && rawRestrictions.verified === false) {
    return indeterminate(PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE);
  }

  const restrictionList = isObject(rawRestrictions)
    ? rawRestrictions.value
    : rawRestrictions;

  if (!Array.isArray(restrictionList)) {
    return indeterminate(PDP_FAILURE.INVALID_POLICY_RESULT);
  }

  let activeDenyRestriction = null;
  const persistedObligations = [];

  for (const item of restrictionList) {
    if (
      !isObject(item) ||
      !nonEmptyString(item.restriction_key) ||
      (item.effect !== "deny" && item.effect !== "obligation")
    ) {
      return indeterminate(PDP_FAILURE.INVALID_POLICY_RESULT);
    }

    if (item.effect === "deny" && !activeDenyRestriction) {
      activeDenyRestriction = item;
    } else if (item.effect === "obligation") {
      if (isObject(item.obligation)) {
        persistedObligations.push(structuredClone(item.obligation));
      } else {
        persistedObligations.push({
          obligation_key: item.restriction_key,
          ...(nonEmptyString(item.restriction_ref) ? { restriction_ref: item.restriction_ref } : {}),
          ...(nonEmptyString(item.authority_ref) ? { authority_ref: item.authority_ref } : {}),
          ...(nonEmptyString(item.provenance_ref) ? { provenance_ref: item.provenance_ref } : {})
        });
      }
    }
  }

  if (!evidencePolicyAuthority) {
    return indeterminate(
      PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE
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
      principal,
      tenant: trustedContext.tenant,
      resource: trustedContext.resource,
      resource_scope: resourceScope,
      ...(resourceScope.type === "institution_scoped"
        ? {
            institutional_membership: trustedContext.institutional_membership,
            requesting_institution_id: resourceScope.requesting_institution_id,
            resource_owner_institution_id:
              resourceScope.resource_owner_institution_id
          }
        : {
            platform_system_authority: trustedContext.platform_system_authority
          }),
      ...(principal.type === "service"
        ? { service_principal: trustedContext.service_principal }
        : {}),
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
    !Array.isArray(evaluation.policy_references) ||
    !stringArray(evaluation.policy_references) ||
    !nonEmptyString(evaluation.policy_version) ||
    evaluation.policy_version !== policyInformation.policy_authority.policy_version ||
    JSON.stringify([...evaluation.policy_references].sort()) !==
      JSON.stringify([
        ...policyInformation.policy_authority.policy_references
      ].sort())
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
      !isObject(evaluation.validity) ||
      !nonEmptyString(evaluation.validity.valid_from) ||
      !nonEmptyString(evaluation.validity.valid_until) ||
      !Number.isFinite(Date.parse(evaluation.validity.valid_from)) ||
      !Number.isFinite(Date.parse(evaluation.validity.valid_until)) ||
      Date.parse(evaluation.validity.valid_from) >=
        Date.parse(evaluation.validity.valid_until)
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

  if (
    evaluation.outcome === AUTHORIZATION_OUTCOME.PERMIT &&
    Date.parse(evaluation.validity.valid_until) <= evaluatedAt.getTime()
  ) {
    return indeterminate(PDP_FAILURE.INVALID_POLICY_RESULT);
  }

  const decisionEvidence = {
    evidence_schema_version: "0.5.0",
    principal: structuredClone(principal),
    resource_scope: structuredClone(resourceScope),
    ...(authorityRevision
      ? { authority_revision: structuredClone(authorityRevision) }
      : {}),
    policy_authority: structuredClone(evidencePolicyAuthority),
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
    outcome: evaluation.outcome,
    evaluated_at: evaluatedAt.toISOString(),
    policy_references: [
      ...policyInformation.policy_authority.policy_references
    ],
    policy_version: policyInformation.policy_authority.policy_version,
    evidence_references: [...evaluation.evidence_references],
    enforcement_point_ref: evaluation.enforcement_point_ref,
    obligations: [
      ...persistedObligations,
      ...structuredClone(evaluation.obligations)
    ],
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

  if (activeDenyRestriction) {
    const denyEvidence = {
      ...decisionEvidence,
      outcome: AUTHORIZATION_OUTCOME.DENY,
      reason_code: nonEmptyString(activeDenyRestriction.restriction_key)
        ? `restriction_deny:${activeDenyRestriction.restriction_key}`
        : "restriction_deny"
    };
    const denyValidation = validateAuthorizationDecisionEvidence(denyEvidence);
    if (!denyValidation.valid) {
      return indeterminate(PDP_FAILURE.INVALID_DECISION_EVIDENCE);
    }
    return deepFreeze({
      outcome: AUTHORIZATION_OUTCOME.DENY,
      reason: denyEvidence.reason_code,
      decision_evidence: denyEvidence
    });
  }

  return deepFreeze({
    outcome: evaluation.outcome,
    reason: evaluation.reason_code,
    decision_evidence: decisionEvidence
  });
}
