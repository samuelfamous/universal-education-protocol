
import {
  TRUSTED_CONTEXT_STATUS,
  resolveTrustedAuthorizationContext
} from "../authorization/trusted-context.mjs";
import {
  evaluateAuthorizationDecision,
  AUTHORIZATION_OUTCOME
} from "../authorization/policy-decision-point.mjs";
import {
  enforceAuthorizationDecision,
  ENFORCEMENT_STATUS
} from "../authorization/policy-enforcement-point.mjs";
import {
  assertEventLedgerRepository,
  assertTrustedLedgerScope,
  EVENT_LEDGER_RECORD_SCOPE
} from "./event-ledger-repository.mjs";

export const EVENT_DISPOSITION_TRANSITION_ACTION =
  "event.disposition.transition";

const REQUIRED_INPUT_FIELDS = Object.freeze([
  "transition_id",
  "submission_id",
  "event_id",
  "tenant_context",
  "from_disposition",
  "to_disposition",
  "actor_ref",
  "authorization_evidence_ref",
  "reason",
  "occurred_at"
]);

const REQUIRED_AUTHORIZATION_DEPENDENCIES = Object.freeze([
  "trustedContextProviders",
  "policyInformationProviders",
  "policyEvaluator",
  "verifyAuthenticity",
  "checkRevocation",
  "now"
]);

const REQUIRED_TRUSTED_CONTEXT_PROVIDERS = Object.freeze([
  "resolveAuthenticatedActor",
  "resolveTenantContext",
  "resolveTenantAuthorityRevision",
  "resolveResource"
]);

const REQUIRED_INFORMATION_PROVIDERS = Object.freeze([
  "permissions",
  "relationships",
  "restrictions",
  "delegations",
  "policyMetadata"
]);

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidAuthorityRevision(value, tenantId) {
  return (
    isObject(value) &&
    value.tenant_id === tenantId &&
    Number.isSafeInteger(value.revision) &&
    value.revision > 0
  );
}

function assertTrustedAuthorityRevision(trustedContext) {
  const tenantId = trustedContext?.tenant?.tenant_id;
  const revision = trustedContext?.authority_revision;

  if (
    !nonEmptyString(tenantId) ||
    !isValidAuthorityRevision(revision, tenantId)
  ) {
    throw new Error(
      "Disposition transition is not authorized: trusted tenant authority revision is unavailable or invalid."
    );
  }

  return Object.freeze({
    tenant_id: revision.tenant_id,
    revision: revision.revision
  });
}

function assertExecutionAuthorityRevision(
  executionContext,
  trustedAuthorityRevision
) {
  const executionRevision = executionContext?.authority_revision;

  if (
    !isValidAuthorityRevision(
      executionRevision,
      trustedAuthorityRevision.tenant_id
    ) ||
    executionRevision.revision !== trustedAuthorityRevision.revision
  ) {
    throw new Error(
      "Disposition transition is not authorized: enforcement authority revision does not match the trusted revision."
    );
  }
}

function validateInput(input) {
  if (!isObject(input)) {
    throw new TypeError("Disposition lifecycle input must be an object.");
  }

  for (const field of REQUIRED_INPUT_FIELDS) {
    if (!nonEmptyString(input[field])) {
      throw new TypeError(`Disposition lifecycle input requires ${field}.`);
    }
  }

  if (!Number.isFinite(Date.parse(input.occurred_at))) {
    throw new TypeError(
      "Disposition lifecycle input requires a valid occurred_at timestamp."
    );
  }
}

function validateAuthorizationDependencies(dependencies) {
  if (!isObject(dependencies)) {
    throw new TypeError("Complete authorization dependencies are required.");
  }

  for (const name of REQUIRED_AUTHORIZATION_DEPENDENCIES) {
    if (
      name === "trustedContextProviders" ||
      name === "policyInformationProviders"
    ) {
      if (!isObject(dependencies[name])) {
        throw new TypeError(`Authorization dependencies require ${name}.`);
      }
    } else if (typeof dependencies[name] !== "function") {
      throw new TypeError(
        `Authorization dependencies require ${name} to be a function.`
      );
    }
  }

  if (
    dependencies.policyAuthorityResolver !== undefined &&
    (!isObject(dependencies.policyAuthorityResolver) ||
      typeof dependencies.policyAuthorityResolver.resolve !== "function")
  ) {
    throw new TypeError(
      "Authorization dependency policyAuthorityResolver must provide a resolve function when supplied."
    );
  }

  if (
    dependencies.verifyDependencySnapshot !== undefined &&
    typeof dependencies.verifyDependencySnapshot !== "function"
  ) {
    throw new TypeError(
      "Authorization dependency verifyDependencySnapshot must be a function when supplied."
    );
  }

  if (
    dependencies.verifyPolicyAuthorityCurrent !== undefined &&
    typeof dependencies.verifyPolicyAuthorityCurrent !== "function"
  ) {
    throw new TypeError(
      "Authorization dependency verifyPolicyAuthorityCurrent must be a function when supplied."
    );
  }

  if (
    dependencies.verifyObligations !== undefined &&
    typeof dependencies.verifyObligations !== "function"
  ) {
    throw new TypeError(
      "Authorization dependency verifyObligations must be a function when supplied."
    );
  }

  if (
    dependencies.idFactory !== undefined &&
    typeof dependencies.idFactory !== "function"
  ) {
    throw new TypeError(
      "Authorization dependency idFactory must be a function when supplied."
    );
  }

  for (const name of REQUIRED_TRUSTED_CONTEXT_PROVIDERS) {
    if (typeof dependencies.trustedContextProviders[name] !== "function") {
      throw new TypeError(
        `Authorization dependencies require trustedContextProviders.${name}.`
      );
    }
  }

  for (const name of REQUIRED_INFORMATION_PROVIDERS) {
    if (
      typeof dependencies.policyInformationProviders[name] !== "function"
    ) {
      throw new TypeError(
        `Authorization dependencies require policyInformationProviders.${name}.`
      );
    }
  }
}

function readClock(now) {
  const value = now();
  const date =
    value instanceof Date ? new Date(value.getTime()) : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new Error("Authorization clock returned an invalid time.");
  }

  return date;
}

function trustedLedgerScope(trustedContext) {
  const resource = trustedContext.resource;
  let scope;

  if (resource.record_scope === EVENT_LEDGER_RECORD_SCOPE.INSTITUTION) {
    if (!trustedContext.institutional_membership) {
      throw new Error(
        "Institution-scoped disposition requires trusted institutional membership."
      );
    }

    scope = Object.freeze({
      tenant_id: trustedContext.tenant.tenant_id,
      record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
      record_owner_institution_id: resource.record_owner_institution_id
    });
  } else if (
    resource.record_scope === EVENT_LEDGER_RECORD_SCOPE.PLATFORM_SYSTEM
  ) {
    const authority = trustedContext.platform_system_authority;

    if (
      !authority ||
      authority.actor_ref !== trustedContext.actor.actor_ref ||
      authority.tenant_id !== trustedContext.tenant.tenant_id ||
      authority.platform_system_scope !== resource.platform_system_scope ||
      authority.action !== EVENT_DISPOSITION_TRANSITION_ACTION ||
      !nonEmptyString(authority.authority_ref) ||
      !nonEmptyString(authority.accountable_owner_ref)
    ) {
      throw new Error(
        "Platform disposition requires matching trusted platform authority."
      );
    }

    scope = Object.freeze({
      tenant_id: trustedContext.tenant.tenant_id,
      record_scope: EVENT_LEDGER_RECORD_SCOPE.PLATFORM_SYSTEM,
      platform_system_scope: resource.platform_system_scope
    });
  } else {
    throw new Error("Trusted resource has an unsupported ledger scope.");
  }

  assertTrustedLedgerScope(scope);
  return scope;
}

function trustedEnforcementResourceScope(trustedContext) {
  if (
    trustedContext.resource.record_scope ===
    EVENT_LEDGER_RECORD_SCOPE.INSTITUTION
  ) {
    const membership = trustedContext.institutional_membership;

    if (!membership) {
      throw new Error(
        "Institution-scoped enforcement requires trusted institutional membership."
      );
    }

    return Object.freeze({
      type: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
      requesting_institution_id: membership.institution_id,
      resource_owner_institution_id:
        trustedContext.resource.record_owner_institution_id
    });
  }

  if (
    trustedContext.resource.record_scope ===
    EVENT_LEDGER_RECORD_SCOPE.PLATFORM_SYSTEM
  ) {
    const authority = trustedContext.platform_system_authority;

    if (!authority) {
      throw new Error(
        "Platform-scoped enforcement requires trusted platform authority."
      );
    }

    return Object.freeze({
      type: EVENT_LEDGER_RECORD_SCOPE.PLATFORM_SYSTEM,
      platform_system_scope: trustedContext.resource.platform_system_scope,
      authority_ref: authority.authority_ref,
      accountable_owner_ref: authority.accountable_owner_ref
    });
  }

  throw new Error("Trusted resource has an unsupported enforcement scope.");
}

function matchesTrustedExecutionScope(actual, expected) {
  return (
    isObject(actual) &&
    Object.entries(expected).every(([key, value]) => actual[key] === value)
  );
}

function assertDecisionEvidenceReference(decision, suppliedReference) {
  const references = decision?.decision_evidence?.evidence_references;

  if (
    !Array.isArray(references) ||
    !references.includes(suppliedReference)
  ) {
    throw new Error(
      "Authorization evidence reference is not bound to the policy decision."
    );
  }
}

function assertDispositionDecisionEvidence(
  decision,
  trustedAuthorityRevision,
  operationBinding,
  transition
) {
  const evidence = decision?.decision_evidence;

  if (
    !isObject(evidence) ||
    !["0.4.0", "0.5.0"].includes(evidence.evidence_schema_version) ||
    evidence.outcome !== AUTHORIZATION_OUTCOME.PERMIT ||
    evidence.action !== EVENT_DISPOSITION_TRANSITION_ACTION ||
    evidence.tenant_scope !== trustedAuthorityRevision.tenant_id ||
    evidence.actor_ref !== transition.actor_ref ||
    evidence.resource_ref !== transition.submission_id ||
    !isValidAuthorityRevision(
      evidence.authority_revision,
      trustedAuthorityRevision.tenant_id
    ) ||
    evidence.authority_revision.revision !==
      trustedAuthorityRevision.revision ||
    !isObject(evidence.operation_binding)
  ) {
    throw new Error(
      "Disposition transition is not authorized: decision evidence is incomplete or does not match the trusted authority revision."
    );
  }

  const expectedBinding = operationBinding;
  const actualBinding = evidence.operation_binding;

  for (const [key, value] of Object.entries(expectedBinding)) {
    if (actualBinding[key] !== value) {
      throw new Error(
        "Disposition transition is not authorized: decision evidence operation binding does not match the requested transition."
      );
    }
  }
}

function assertPermitStillValid(decision, now) {
  const validity = decision?.decision_evidence?.validity;
  const currentTime = readClock(now);
  const validFrom = Date.parse(validity?.valid_from);
  const validUntil = Date.parse(validity?.valid_until);

  if (
    !Number.isFinite(validFrom) ||
    !Number.isFinite(validUntil) ||
    currentTime.getTime() < validFrom ||
    currentTime.getTime() >= validUntil
  ) {
    throw new Error(
      "Authorization permit is not authorized and persisted: permit is outside its validity window."
    );
  }
}

/**
 * Applies a disposition transition only after trusted context resolution,
 * policy evaluation and PEP verification.
 *
 * The tenant authority revision is resolved from trusted authority providers,
 * bound into authorization evidence, verified again by the PEP execution
 * context, and passed to the repository for commit-time validation.
 *
 * The repository must independently compare that evidence revision with the
 * current database revision inside its write transaction.
 */
export async function transitionEventDisposition(
  input,
  repository,
  authorizationDependencies
) {
  validateInput(input);
  assertEventLedgerRepository(repository);
  validateAuthorizationDependencies(authorizationDependencies);

  const {
    trustedContextProviders,
    policyInformationProviders,
    policyAuthorityResolver,
    policyEvaluator,
    verifyAuthenticity,
    checkRevocation,
    verifyDependencySnapshot,
    verifyPolicyAuthorityCurrent,
    verifyObligations,
    now
  } = authorizationDependencies;

  const requestTime = readClock(now).toISOString();

  const trustedContext = await resolveTrustedAuthorizationContext(
    {
      tenant_context: input.tenant_context,
      institution_context: input.institution_context,
      resource_ref: input.submission_id,
      action: EVENT_DISPOSITION_TRANSITION_ACTION
    },
    trustedContextProviders
  );

  if (
    trustedContext.status !== TRUSTED_CONTEXT_STATUS.RESOLVED ||
    trustedContext.trusted !== true
  ) {
    throw new Error(
      "Disposition transition is not authorized: trusted context could not be resolved."
    );
  }

  const trustedAuthorityRevision =
    assertTrustedAuthorityRevision(trustedContext);

  if (input.actor_ref !== trustedContext.actor.actor_ref) {
    throw new Error(
      "Claimed actor does not match the trusted authenticated actor."
    );
  }

  const scope = trustedLedgerScope(trustedContext);

  const submissions = await repository.getSubmissionsByEventId(
    input.event_id,
    scope
  );

  const submission = submissions.find(
    (candidate) =>
      candidate.submission_id === input.submission_id &&
      (candidate.event_id ?? candidate.event?.event_id) === input.event_id
  );

  if (!submission) {
    throw new Error(
      "Disposition transition resource is not available in the trusted ledger scope."
    );
  }

  const transition = Object.freeze({
    transition_id: input.transition_id,
    submission_id: input.submission_id,
    event_id: input.event_id,
    from_disposition: input.from_disposition,
    to_disposition: input.to_disposition,
    actor_ref: trustedContext.actor.actor_ref,
    authorization_evidence_ref: input.authorization_evidence_ref,
    reason: input.reason,
    occurred_at: input.occurred_at
  });

  const operationBinding = Object.freeze({
    type: "event_disposition_transition",
    transition_id: transition.transition_id,
    submission_id: transition.submission_id,
    event_id: transition.event_id,
    from_disposition: transition.from_disposition,
    to_disposition: transition.to_disposition,
    reason: transition.reason
  });

  const decision = await evaluateAuthorizationDecision({
    request: {
      decision_request_id: `disposition:${transition.transition_id}`,
      action: EVENT_DISPOSITION_TRANSITION_ACTION,
      resource_ref: transition.submission_id,
      request_time: requestTime,
      operation_binding: operationBinding
    },
    trustedContext,
    policyInformationProviders,
    ...(policyAuthorityResolver !== undefined ? { policyAuthorityResolver } : {}),
    policyEvaluator,
    ...(typeof authorizationDependencies.idFactory === "function"
      ? { idFactory: authorizationDependencies.idFactory }
      : {}),
    now
  });

  if (decision.outcome !== AUTHORIZATION_OUTCOME.PERMIT) {
    throw new Error(
      "Disposition transition is not authorized and persisted: policy did not permit the operation."
    );
  }

  assertDecisionEvidenceReference(
    decision,
    input.authorization_evidence_ref
  );

  assertDispositionDecisionEvidence(
    decision,
    trustedAuthorityRevision,
    operationBinding,
    transition
  );

  const enforcement = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      actor_ref: trustedContext.actor.actor_ref,
      action: EVENT_DISPOSITION_TRANSITION_ACTION,
      resource_ref: transition.submission_id,
      tenant_id: trustedContext.tenant.tenant_id,
      resource_scope: trustedEnforcementResourceScope(trustedContext),
      principal:
        trustedContext.actor.actor_type === "service"
          ? {
              type: "service",
              service_principal_ref:
                trustedContext.service_principal.service_principal_ref,
              accountable_owner_ref:
                trustedContext.service_principal.accountable_owner_ref
            }
          : { type: "person" },
      operation_binding: operationBinding
    },
    verifyAuthenticity,
    checkRevocation,
    ...(verifyDependencySnapshot ? { verifyDependencySnapshot } : {}),
    ...(verifyPolicyAuthorityCurrent ? { verifyPolicyAuthorityCurrent } : {}),
    ...(verifyObligations ? { verifyObligations } : {}),
    now,
    executeOperation: async (executionContext) => {
      if (
        executionContext.actor_ref !== trustedContext.actor.actor_ref ||
        executionContext.tenant_id !== scope.tenant_id ||
        !matchesTrustedExecutionScope(
          executionContext.resource_scope,
          trustedEnforcementResourceScope(trustedContext)
        )
      ) {
        throw new Error(
          "Enforcement context does not match the trusted ledger scope."
        );
      }

      assertExecutionAuthorityRevision(
        executionContext,
        trustedAuthorityRevision
      );

      assertPermitStillValid(decision, now);

      await repository.appendDispositionTransition(
        transition,
        scope,
        decision.decision_evidence
      );
    }
  });

  if (
    enforcement.status !== ENFORCEMENT_STATUS.EXECUTED ||
    enforcement.executed !== true
  ) {
    throw new Error(
      "Disposition transition is not authorized and persisted."
    );
  }

  return Object.freeze({
    status: enforcement.status,
    decision_id: enforcement.decision_id,
    transition
  });
}
