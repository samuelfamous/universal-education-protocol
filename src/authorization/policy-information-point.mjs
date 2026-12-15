
import { TRUSTED_CONTEXT_STATUS } from "./trusted-context.mjs";

export const PIP_STATUS = Object.freeze({
  RESOLVED: "RESOLVED",
  INDETERMINATE: "INDETERMINATE"
});

export const PIP_FAILURE = Object.freeze({
  INVALID_INPUT: "invalid_input",
  TRUSTED_CONTEXT_UNAVAILABLE: "trusted_context_unavailable",
  PROVIDER_UNAVAILABLE: "provider_unavailable",
  PROVIDER_FAILURE: "provider_failure",
  EVIDENCE_UNVERIFIED: "evidence_unverified",
  EVIDENCE_MALFORMED: "evidence_malformed",
  EVIDENCE_NOT_YET_VALID: "evidence_not_yet_valid",
  EVIDENCE_EXPIRED: "evidence_expired",
  EVIDENCE_FROM_FUTURE: "evidence_from_future",
  POLICY_AUTHORITY_UNAVAILABLE: "policy_authority_unavailable",
  POLICY_AUTHORITY_INVALID: "policy_authority_invalid"
});

const SOURCE_NAMES = Object.freeze([
  "permissions",
  "relationships",
  "restrictions",
  "delegations"
]);

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function parseTime(value) {
  if (!nonEmptyString(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function clone(value) {
  return structuredClone(value);
}

function indeterminate(reason, source) {
  return deepFreeze({
    status: PIP_STATUS.INDETERMINATE,
    resolved: false,
    authorization_granted: false,
    reason,
    ...(source ? { source } : {})
  });
}

function validateTrustedContext(context, action) {
  if (
    !isObject(context) ||
    context.status !== TRUSTED_CONTEXT_STATUS.RESOLVED ||
    context.trusted !== true ||
    !isObject(context.actor) ||
    !nonEmptyString(context.actor.actor_ref) ||
    !["person", "service"].includes(context.actor.actor_type) ||
    !isObject(context.tenant) ||
    !nonEmptyString(context.tenant.tenant_id) ||
    !isObject(context.resource) ||
    !nonEmptyString(context.resource.resource_ref) ||
    context.resource.tenant_id !== context.tenant.tenant_id
  ) {
    return false;
  }

  const resource = context.resource;
  const scope = resource.record_scope ??
    (nonEmptyString(resource.record_owner_institution_id)
      ? "institution_scoped"
      : nonEmptyString(resource.platform_system_scope)
        ? "platform_system_scoped"
        : null);

  if (scope === "institution_scoped") {
    if (
      !isObject(context.institutional_membership) ||
      context.institutional_membership.actor_ref !== context.actor.actor_ref ||
      context.institutional_membership.tenant_id !== context.tenant.tenant_id ||
      !nonEmptyString(context.institutional_membership.institution_id) ||
      !nonEmptyString(resource.record_owner_institution_id) ||
      nonEmptyString(resource.platform_system_scope)
    ) {
      return false;
    }
  } else if (scope === "platform_system_scoped") {
    const authority = context.platform_system_authority;

    if (
      !nonEmptyString(resource.platform_system_scope) ||
      nonEmptyString(resource.record_owner_institution_id) ||
      !isObject(authority) ||
      authority.actor_ref !== context.actor.actor_ref ||
      authority.tenant_id !== context.tenant.tenant_id ||
      authority.platform_system_scope !== resource.platform_system_scope ||
      !nonEmptyString(authority.authority_ref) ||
      !nonEmptyString(authority.accountable_owner_ref) ||
      !Array.isArray(authority.permitted_actions) ||
      !authority.permitted_actions.includes(action)
    ) {
      return false;
    }
  } else {
    return false;
  }

  if (context.actor.actor_type === "service") {
    const service = context.service_principal;

    if (
      !isObject(service) ||
      service.actor_ref !== context.actor.actor_ref ||
      service.tenant_id !== context.tenant.tenant_id ||
      !nonEmptyString(service.service_principal_ref) ||
      !nonEmptyString(service.accountable_owner_ref) ||
      !Array.isArray(service.permitted_actions) ||
      !service.permitted_actions.includes(action)
    ) {
      return false;
    }

    if (
      scope === "institution_scoped" &&
      service.institution_id !== context.institutional_membership.institution_id
    ) {
      return false;
    }

    if (
      scope === "platform_system_scoped" &&
      service.platform_system_scope !== resource.platform_system_scope
    ) {
      return false;
    }
  }

  return true;
}

function sortedUniqueStrings(values) {
  if (
    !Array.isArray(values) ||
    values.length === 0 ||
    !values.every(nonEmptyString)
  ) {
    return null;
  }

  const sorted = [...values].sort();

  if (new Set(sorted).size !== sorted.length) {
    return null;
  }

  return sorted;
}

function validatePolicyAuthority(authority, trustedContext) {
  if (
    !isObject(authority) ||
    authority.status !== "RESOLVED" ||
    authority.resolved !== true ||
    authority.authorization_granted !== false ||
    !nonEmptyString(authority.policy_set_ref) ||
    !nonEmptyString(authority.policy_key) ||
    !nonEmptyString(authority.policy_version_ref) ||
    !nonEmptyString(authority.policy_version) ||
    !/^sha256:[a-f0-9]{64}$/.test(authority.policy_content_digest ?? "") ||
    !nonEmptyString(authority.publication_event_ref) ||
    !nonEmptyString(authority.publication_history_revision) ||
    !nonEmptyString(authority.governance_policy_ref) ||
    !nonEmptyString(authority.governance_policy_version) ||
    !isObject(authority.policy_document)
  ) {
    return false;
  }

  const policyReferences = sortedUniqueStrings(authority.policy_references);
  const approvalRefs = sortedUniqueStrings(authority.approval_refs);

  if (!policyReferences || !approvalRefs) {
    return false;
  }

  const scope = authority.scope;
  const trustedResource = trustedContext.resource;
  const tenantId = trustedContext.tenant.tenant_id;
  const resourceScope = trustedResource.record_scope ??
    (nonEmptyString(trustedResource.record_owner_institution_id)
      ? "institution_scoped"
      : nonEmptyString(trustedResource.platform_system_scope)
        ? "platform_system_scoped"
        : null);

  if (
    !isObject(scope) ||
    scope.tenantId !== tenantId
  ) {
    return false;
  }

  if (resourceScope === "institution_scoped") {
    return (
      scope.scopeType === "institution" &&
      scope.institutionId === trustedResource.record_owner_institution_id &&
      scope.platformSystemScope === null
    );
  }

  if (resourceScope === "platform_system_scoped") {
    return (
      scope.scopeType === "platform_system" &&
      scope.institutionId === null &&
      scope.platformSystemScope === trustedResource.platform_system_scope
    );
  }

  return false;
}

function validateProviderEvidence(name, result, requestTime, now) {
  if (!isObject(result) || result.verified !== true) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_UNVERIFIED };
  }

  if (
    !nonEmptyString(result.source_ref) ||
    !Object.hasOwn(result, "value") ||
    !Array.isArray(result.value)
  ) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_MALFORMED };
  }

  const observedAt = parseTime(result.observed_at);
  const validFrom = parseTime(result.valid_from);
  const validUntil = parseTime(result.valid_until);

  if (
    observedAt === null ||
    validFrom === null ||
    validUntil === null ||
    validFrom >= validUntil
  ) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_MALFORMED };
  }

  if (observedAt > requestTime || observedAt > now) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_FROM_FUTURE };
  }

  if (validFrom > requestTime || now < validFrom) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_NOT_YET_VALID };
  }

  if (now >= validUntil) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_EXPIRED };
  }

  let value;
  let dependency;

  try {
    value = clone(result.value);
    if (Object.hasOwn(result, "dependency")) {
      dependency = clone(result.dependency);
    }
  } catch {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_MALFORMED };
  }

  return {
    valid: true,
    evidence: deepFreeze({
      value,
      ...(Object.hasOwn(result, "dependency") ? { dependency } : {}),
      provenance: {
        source_ref: result.source_ref,
        observed_at: result.observed_at,
        valid_from: result.valid_from,
        valid_until: result.valid_until
      }
    })
  };
}

export async function resolvePolicyInformation({
  trustedContext,
  action,
  purpose,
  requestTime,
  providers,
  policyAuthorityResolver,
  now = () => new Date()
} = {}) {
  if (
    !nonEmptyString(action) ||
    !nonEmptyString(requestTime) ||
    parseTime(requestTime) === null ||
    !isObject(providers) ||
    typeof now !== "function"
  ) {
    return indeterminate(PIP_FAILURE.INVALID_INPUT);
  }

  if (!validateTrustedContext(trustedContext, action)) {
    return indeterminate(PIP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
  }

  if (
    !isObject(policyAuthorityResolver) ||
    typeof policyAuthorityResolver.resolve !== "function"
  ) {
    return indeterminate(PIP_FAILURE.POLICY_AUTHORITY_UNAVAILABLE);
  }

  for (const name of SOURCE_NAMES) {
    if (typeof providers[name] !== "function") {
      return indeterminate(PIP_FAILURE.PROVIDER_UNAVAILABLE, name);
    }
  }

  let currentTime;

  try {
    const value = now();
    currentTime = value instanceof Date ? value.getTime() : NaN;
  } catch {
    return indeterminate(PIP_FAILURE.INVALID_INPUT);
  }

  const requestTimestamp = parseTime(requestTime);

  if (
    !Number.isFinite(currentTime) ||
    requestTimestamp > currentTime
  ) {
    return indeterminate(PIP_FAILURE.INVALID_INPUT);
  }

  let policyAuthority;

  try {
    policyAuthority = await policyAuthorityResolver.resolve({
      trustedContext,
      action
    });
  } catch {
    return indeterminate(PIP_FAILURE.POLICY_AUTHORITY_UNAVAILABLE);
  }

  if (!validatePolicyAuthority(policyAuthority, trustedContext)) {
    return indeterminate(PIP_FAILURE.POLICY_AUTHORITY_INVALID);
  }

  const resource = trustedContext.resource;
  const resourceScope = resource.record_scope ??
    (nonEmptyString(resource.record_owner_institution_id)
      ? "institution_scoped"
      : nonEmptyString(resource.platform_system_scope)
        ? "platform_system_scoped"
        : null);

  const providerContext = deepFreeze({
    actor_ref: trustedContext.actor.actor_ref,
    actor_type: trustedContext.actor.actor_type,
    tenant_id: trustedContext.tenant.tenant_id,
    record_scope: resourceScope,
    resource_type: resource.resource_type,
    resource_ref: resource.resource_ref,
    ...(resourceScope === "institution_scoped"
      ? {
          institution_id:
            trustedContext.institutional_membership.institution_id,
          resource_owner_institution_id:
            resource.record_owner_institution_id
        }
      : {
          platform_system_scope: resource.platform_system_scope,
          platform_authority_ref:
            trustedContext.platform_system_authority.authority_ref,
          platform_authority_owner_ref:
            trustedContext.platform_system_authority.accountable_owner_ref
        }),
    ...(trustedContext.actor.actor_type === "service"
      ? {
          service_principal_ref:
            trustedContext.service_principal.service_principal_ref,
          service_authority_owner_ref:
            trustedContext.service_principal.accountable_owner_ref
        }
      : {}),
    action,
    ...(nonEmptyString(purpose) ? { purpose } : {}),
    request_time: requestTime
  });

  const results = await Promise.allSettled(
    SOURCE_NAMES.map(name => providers[name](providerContext))
  );

  let evaluationTime;

  try {
    const value = now();
    evaluationTime = value instanceof Date ? value.getTime() : NaN;
  } catch {
    return indeterminate(PIP_FAILURE.INVALID_INPUT);
  }

  if (
    !Number.isFinite(evaluationTime) ||
    evaluationTime < currentTime
  ) {
    return indeterminate(PIP_FAILURE.INVALID_INPUT);
  }

  const evidence = {};

  for (let index = 0; index < SOURCE_NAMES.length; index += 1) {
    const name = SOURCE_NAMES[index];
    const result = results[index];

    if (result.status === "rejected") {
      return indeterminate(PIP_FAILURE.PROVIDER_FAILURE, name);
    }

    const assessment = validateProviderEvidence(
      name,
      result.value,
      requestTimestamp,
      evaluationTime
    );

    if (!assessment.valid) {
      return indeterminate(assessment.reason, name);
    }

    evidence[name] = assessment.evidence;
  }

  const immutablePolicyAuthority = deepFreeze(clone(policyAuthority));

  return deepFreeze({
    status: PIP_STATUS.RESOLVED,
    resolved: true,
    authorization_granted: false,
    evaluated_at: new Date(evaluationTime).toISOString(),
    context: providerContext,
    facts: {
      permissions: evidence.permissions.value,
      relationships: evidence.relationships.value,
      restrictions: evidence.restrictions.value,
      delegations: evidence.delegations.value,
      policy_metadata: {
        policy_set_ref: immutablePolicyAuthority.policy_set_ref,
        policy_key: immutablePolicyAuthority.policy_key,
        policy_version_ref: immutablePolicyAuthority.policy_version_ref,
        policy_version: immutablePolicyAuthority.policy_version,
        policy_content_digest:
          immutablePolicyAuthority.policy_content_digest,
        policy_references: immutablePolicyAuthority.policy_references
      }
    },
    policy_authority: immutablePolicyAuthority,
    evidence
  });
}
