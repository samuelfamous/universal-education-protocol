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
  "institution_context",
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

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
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

  const trustedProviderNames = [
    "resolveAuthenticatedActor",
    "resolveTenantContext",
    "resolveInstitutionMembership",
    "resolveResource"
  ];

  for (const name of trustedProviderNames) {
    if (typeof dependencies.trustedContextProviders[name] !== "function") {
      throw new TypeError(
        `Authorization dependencies require trustedContextProviders.${name}.`
      );
    }
  }

  const informationProviderNames = [
    "permissions",
    "relationships",
    "restrictions",
    "delegations",
    "policyMetadata"
  ];

  for (const name of informationProviderNames) {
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
  const scope = Object.freeze({
    tenant_id: trustedContext.tenant.tenant_id,
    record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
    record_owner_institution_id:
      trustedContext.resource.record_owner_institution_id
  });

  assertTrustedLedgerScope(scope);
  return scope;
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

function assertPermitStillValid(decision, now) {
  const validity = decision?.decision_evidence?.validity;
  const currentTime = readClock(now);
  const validFrom = Date.parse(validity?.valid_from);
  const validUntil = Date.parse(validity?.valid_until);

  if (
    !Number.isFinite(validFrom) ||
    !Number.isFinite(validUntil) ||
    currentTime.getTime() < validFrom ||
    currentTime.getTime() > validUntil
  ) {
    throw new Error(
      "Authorization permit is not authorized and persisted: permit is outside its validity window."
    );
  }
}

/**
 * Applies a disposition transition only after trusted context resolution,
 * policy evaluation and PEP verification. Ledger scope is derived exclusively
 * from the trusted tenant and resource-owner authorities.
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
    policyEvaluator,
    verifyAuthenticity,
    checkRevocation,
    verifyObligations,
    now
  } = authorizationDependencies;

  const requestTime = readClock(now).toISOString();

  const trustedContext = await resolveTrustedAuthorizationContext(
    {
      tenant_context: input.tenant_context,
      institution_context: input.institution_context,
      resource_ref: input.submission_id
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

  const enforcement = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      actor_ref: trustedContext.actor.actor_ref,
      action: EVENT_DISPOSITION_TRANSITION_ACTION,
      resource_ref: transition.submission_id,
      tenant_id: trustedContext.tenant.tenant_id,
      institution_id:
        trustedContext.institutional_membership.institution_id,
      resource_owner_institution_id:
        trustedContext.resource.record_owner_institution_id,
      operation_binding: operationBinding
    },
    verifyAuthenticity,
    checkRevocation,
    ...(verifyObligations ? { verifyObligations } : {}),
    now,
    executeOperation: async (executionContext) => {
      if (
        executionContext.actor_ref !== trustedContext.actor.actor_ref ||
        executionContext.tenant_id !== scope.tenant_id ||
        executionContext.resource_owner_institution_id !==
          scope.record_owner_institution_id
      ) {
        throw new Error(
          "Enforcement context does not match the trusted ledger scope."
        );
      }

      assertPermitStillValid(decision, now);

      await repository.appendDispositionTransition(transition, scope);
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
