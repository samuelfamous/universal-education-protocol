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
  EVIDENCE_FROM_FUTURE: "evidence_from_future"
});

const SOURCE_NAMES = Object.freeze([
  "permissions",
  "relationships",
  "restrictions",
  "delegations",
  "policyMetadata"
]);

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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

function validateTrustedContext(context) {
  if (
    !isObject(context) ||
    context.status !== TRUSTED_CONTEXT_STATUS.RESOLVED ||
    context.trusted !== true ||
    !isObject(context.actor) ||
    !nonEmptyString(context.actor.actor_ref) ||
    !isObject(context.tenant) ||
    !nonEmptyString(context.tenant.tenant_id) ||
    !isObject(context.institutional_membership) ||
    context.institutional_membership.actor_ref !== context.actor.actor_ref ||
    context.institutional_membership.tenant_id !== context.tenant.tenant_id ||
    !nonEmptyString(context.institutional_membership.institution_id) ||
    !isObject(context.resource) ||
    !nonEmptyString(context.resource.resource_ref) ||
    context.resource.tenant_id !== context.tenant.tenant_id ||
    !nonEmptyString(context.resource.record_owner_institution_id)
  ) {
    return false;
  }

  return true;
}

function validateProviderEvidence(name, result, requestTime, now) {
  if (!isObject(result) || result.verified !== true) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_UNVERIFIED };
  }

  if (
    !nonEmptyString(result.source_ref) ||
    !isObject(result) ||
    !Object.hasOwn(result, "value")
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
    validFrom > validUntil
  ) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_MALFORMED };
  }

  if (observedAt > requestTime) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_FROM_FUTURE };
  }

  if (validFrom > requestTime) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_NOT_YET_VALID };
  }

  if (observedAt > now) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_FROM_FUTURE };
  }

  if (now < validFrom) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_NOT_YET_VALID };
  }

  if (now > validUntil) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_EXPIRED };
  }

  const collectionSource = name !== "policyMetadata";

  if (collectionSource && !Array.isArray(result.value)) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_MALFORMED };
  }

  if (
    name === "policyMetadata" &&
    (
      !isObject(result.value) ||
      !nonEmptyString(result.value.policy_version) ||
      !Array.isArray(result.value.policy_references) ||
      result.value.policy_references.length === 0 ||
      !result.value.policy_references.every(nonEmptyString)
    )
  ) {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_MALFORMED };
  }

  let value;
  try {
    value = clone(result.value);
  } catch {
    return { valid: false, reason: PIP_FAILURE.EVIDENCE_MALFORMED };
  }

  return {
    valid: true,
    evidence: deepFreeze({
      value,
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

  if (!validateTrustedContext(trustedContext)) {
    return indeterminate(PIP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
  }

  for (const name of SOURCE_NAMES) {
    if (typeof providers[name] !== "function") {
      return indeterminate(PIP_FAILURE.PROVIDER_UNAVAILABLE, name);
    }
  }

  let currentTime;
  try {
    currentTime = now();
    currentTime = currentTime instanceof Date ? currentTime.getTime() : NaN;
  } catch {
    return indeterminate(PIP_FAILURE.INVALID_INPUT);
  }

  if (
    !Number.isFinite(currentTime) ||
    parseTime(requestTime) > currentTime
  ) {
    return indeterminate(PIP_FAILURE.INVALID_INPUT);
  }

  const requestTimestamp = parseTime(requestTime);
  const resource = trustedContext.resource;
  const membership = trustedContext.institutional_membership;

  const providerContext = deepFreeze({
    actor_ref: trustedContext.actor.actor_ref,
    tenant_id: trustedContext.tenant.tenant_id,
    institution_id: membership.institution_id,
    resource_ref: resource.resource_ref,
    resource_owner_institution_id: resource.record_owner_institution_id,
    action,
    ...(nonEmptyString(purpose) ? { purpose } : {}),
    request_time: requestTime
  });

  const results = await Promise.allSettled(
    SOURCE_NAMES.map((name) => providers[name](providerContext))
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
      policy_metadata: evidence.policyMetadata.value
    },
    evidence
  });
}
