import { randomUUID } from "node:crypto";
import { ENFORCEMENT_STATUS } from "../authorization/policy-enforcement-point.mjs";
import { createImmutableSnapshot } from "../security/immutable-snapshot.mjs";
import { validateExchangeRequest } from "./records-exchange.mjs";

export const RECORDS_EXCHANGE_ACTIONS = Object.freeze({
  CREATE: "records.exchange.create",
  TRANSITION: "records.exchange.transition",
  READ: "records.exchange.read"
});

const ISSUER_STAGE_STATES = new Set(["RECEIVED", "VALIDATING"]);

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function requireFunction(name, fn) {
  if (typeof fn !== "function") {
    throw new TypeError(`${name} is required`);
  }
}

function authorizationDeniedError(message) {
  const err = new Error(message);
  err.code = "POLICY_DENIED";
  return err;
}

function resolveStageOwnerInstitutionId(exchange) {
  return ISSUER_STAGE_STATES.has(exchange.state)
    ? exchange.issuerInstitutionId
    : exchange.recipientInstitutionId;
}

export function createAuthorizedRecordsExchangeService({
  repository,
  resolveTrustedContext,
  evaluatePolicy,
  enforceDecision,
  resolveTenantAuthorityRevision,
  distributedConsistency = null,
  trustedClock = () => new Date().toISOString()
} = {}) {
  if (!repository || typeof repository !== "object") {
    throw new TypeError("repository is required");
  }
  for (const method of ["create", "transition", "get", "listEvents"]) {
    requireFunction(`repository.${method}`, repository[method]);
  }
  requireFunction("resolveTrustedContext", resolveTrustedContext);
  requireFunction("evaluatePolicy", evaluatePolicy);
  requireFunction("enforceDecision", enforceDecision);
  requireFunction("resolveTenantAuthorityRevision", resolveTenantAuthorityRevision);
  requireFunction("trustedClock", trustedClock);

  if (
    distributedConsistency !== null &&
    (typeof distributedConsistency !== "object" ||
      typeof distributedConsistency.evaluatePreCommit !== "function")
  ) {
    throw new TypeError(
      "distributedConsistency must be null or an object with an evaluatePreCommit function"
    );
  }

  function assertAuthenticated(authenticatedIdentity) {
    if (
      !authenticatedIdentity ||
      authenticatedIdentity.verified !== true ||
      !nonEmptyString(authenticatedIdentity.actor_ref)
    ) {
      throw authorizationDeniedError(
        "Unauthenticated caller cannot access records exchange operations"
      );
    }
  }

  async function resolveAndVerifyContext({
    authenticatedIdentity,
    tenantId,
    institutionId,
    action,
    resourceRef,
    expectedAuthorityRevision = null,
    requireRevision = true
  }) {
    const trustedContext = await resolveTrustedContext({
      authenticatedIdentity,
      tenantId,
      institutionId,
      platformSystemScope: null,
      action,
      resourceRef
    });

    if (
      !trustedContext ||
      trustedContext.resolved !== true ||
      trustedContext.trusted !== true ||
      !trustedContext.actor?.actor_ref
    ) {
      throw authorizationDeniedError(
        `Trusted actor and authority context could not be resolved (${trustedContext?.reason ?? "unresolved"})`
      );
    }

    if (trustedContext.actor.actor_ref !== authenticatedIdentity.actor_ref) {
      throw authorizationDeniedError(
        "Resolved trusted actor does not match authenticated identity"
      );
    }

    if (trustedContext.tenant?.tenant_id !== tenantId) {
      throw authorizationDeniedError("Trusted tenant boundary mismatch");
    }

    if (
      trustedContext.resource?.record_scope !== "institution_scoped" ||
      trustedContext.resource?.record_owner_institution_id !== institutionId
    ) {
      throw authorizationDeniedError(
        "Resource ownership does not match institutional scope"
      );
    }

    let currentRevision = null;
    if (requireRevision) {
      currentRevision = await resolveTenantAuthorityRevision(tenantId);
      const resolvedRevision =
        typeof trustedContext.authority_revision === "number"
          ? trustedContext.authority_revision
          : trustedContext.authority_revision?.revision;
      if (
        !Number.isSafeInteger(currentRevision) ||
        currentRevision <= 0 ||
        resolvedRevision !== currentRevision
      ) {
        throw authorizationDeniedError(
          `Tenant authority revision could not be verified for ${tenantId}`
        );
      }

      if (
        expectedAuthorityRevision !== null &&
        expectedAuthorityRevision !== currentRevision
      ) {
        throw authorizationDeniedError(
          `Stale or invalid tenant authority revision for ${tenantId}: expected ${expectedAuthorityRevision}, current ${currentRevision}`
        );
      }
    }

    return { trustedContext, currentRevision };
  }

  async function createExchange({
    authenticatedIdentity,
    request,
    expectedAuthorityRevision
  } = {}) {
    assertAuthenticated(authenticatedIdentity);
    const validated = validateExchangeRequest(request);

    if (
      !Number.isSafeInteger(expectedAuthorityRevision) ||
      expectedAuthorityRevision <= 0
    ) {
      throw new TypeError("expectedAuthorityRevision must be a positive safe integer");
    }

    const resourceRef = `records-exchange:${validated.tenantId}:${validated.issuerInstitutionId}:${validated.idempotencyKey}`;

    const { trustedContext, currentRevision } = await resolveAndVerifyContext({
      authenticatedIdentity,
      tenantId: validated.tenantId,
      institutionId: validated.issuerInstitutionId,
      action: RECORDS_EXCHANGE_ACTIONS.CREATE,
      resourceRef,
      expectedAuthorityRevision,
      requireRevision: true
    });

    const occurredAt = trustedClock();
    const requestId = `rec-ex-create:${randomUUID()}`;
    const operationContext = createImmutableSnapshot({
      request_id: requestId,
      actor_ref: trustedContext.actor.actor_ref,
      action: RECORDS_EXCHANGE_ACTIONS.CREATE,
      resource_ref: resourceRef,
      tenant_id: validated.tenantId,
      institution_id: validated.issuerInstitutionId,
      resource_owner_institution_id: validated.issuerInstitutionId,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let createdExchange;
    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        if (distributedConsistency !== null) {
          const distCheck = await distributedConsistency.evaluatePreCommit({
            trustedContext,
            operationContext,
            authorizationEvidence: decisionEvidence,
            commitAt: trustedClock()
          });
          if (!distCheck || distCheck.allow_commit !== true) {
            throw new Error(
              distCheck?.reason ?? "Distributed consistency pre-commit check failed"
            );
          }
        }

        createdExchange = repository.create(validated, {
          expectedAuthorityRevision: currentRevision
        });
        return createdExchange;
      }
    });

    if (
      !enforcement ||
      enforcement.status !== ENFORCEMENT_STATUS.EXECUTED ||
      enforcement.executed !== true
    ) {
      throw authorizationDeniedError(
        `Records exchange creation denied by policy enforcement (${enforcement?.reason ?? "unexecuted"})`
      );
    }

    return createImmutableSnapshot({
      status: "executed",
      action: RECORDS_EXCHANGE_ACTIONS.CREATE,
      actor_ref: trustedContext.actor.actor_ref,
      tenant_authority_revision: currentRevision,
      exchange: createdExchange
    });
  }

  async function transitionExchange({
    authenticatedIdentity,
    tenantId,
    exchangeId,
    expectedVersion,
    nextState,
    reason = null,
    expectedAuthorityRevision
  } = {}) {
    assertAuthenticated(authenticatedIdentity);

    if (!nonEmptyString(tenantId) || !nonEmptyString(exchangeId)) {
      throw new TypeError("tenantId and exchangeId are required");
    }
    if (
      !Number.isSafeInteger(expectedAuthorityRevision) ||
      expectedAuthorityRevision <= 0
    ) {
      throw new TypeError("expectedAuthorityRevision must be a positive safe integer");
    }

    const currentExchange = repository.get(exchangeId, tenantId);
    const ownerInstitutionId = resolveStageOwnerInstitutionId(currentExchange);
    const resourceRef = `records-exchange:${tenantId}:${currentExchange.exchangeId}`;

    const { trustedContext, currentRevision } = await resolveAndVerifyContext({
      authenticatedIdentity,
      tenantId,
      institutionId: ownerInstitutionId,
      action: RECORDS_EXCHANGE_ACTIONS.TRANSITION,
      resourceRef,
      expectedAuthorityRevision,
      requireRevision: true
    });

    const occurredAt = trustedClock();
    const requestId = `rec-ex-transition:${randomUUID()}`;
    const operationContext = createImmutableSnapshot({
      request_id: requestId,
      actor_ref: trustedContext.actor.actor_ref,
      action: RECORDS_EXCHANGE_ACTIONS.TRANSITION,
      resource_ref: resourceRef,
      tenant_id: tenantId,
      institution_id: ownerInstitutionId,
      resource_owner_institution_id: ownerInstitutionId,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let updatedExchange;
    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        if (distributedConsistency !== null) {
          const distCheck = await distributedConsistency.evaluatePreCommit({
            trustedContext,
            operationContext,
            authorizationEvidence: decisionEvidence,
            commitAt: trustedClock()
          });
          if (!distCheck || distCheck.allow_commit !== true) {
            throw new Error(
              distCheck?.reason ?? "Distributed consistency pre-commit check failed"
            );
          }
        }

        updatedExchange = repository.transition({
          exchangeId: currentExchange.exchangeId,
          tenantId,
          expectedVersion,
          nextState,
          actor: trustedContext.actor.actor_ref,
          reason,
          expectedAuthorityRevision: currentRevision
        });
        return updatedExchange;
      }
    });

    if (
      !enforcement ||
      enforcement.status !== ENFORCEMENT_STATUS.EXECUTED ||
      enforcement.executed !== true
    ) {
      throw authorizationDeniedError(
        `Records exchange transition denied by policy enforcement (${enforcement?.reason ?? "unexecuted"})`
      );
    }

    return createImmutableSnapshot({
      status: "executed",
      action: RECORDS_EXCHANGE_ACTIONS.TRANSITION,
      actor_ref: trustedContext.actor.actor_ref,
      tenant_authority_revision: currentRevision,
      exchange: updatedExchange
    });
  }

  async function inspectExchange({
    authenticatedIdentity,
    tenantId,
    institutionId,
    exchangeId
  } = {}) {
    assertAuthenticated(authenticatedIdentity);
    if (
      !nonEmptyString(tenantId) ||
      !nonEmptyString(institutionId) ||
      !nonEmptyString(exchangeId)
    ) {
      throw new TypeError("tenantId, institutionId, and exchangeId are required");
    }

    const exchange = repository.get(exchangeId, tenantId);
    if (
      exchange.issuerInstitutionId !== institutionId &&
      exchange.recipientInstitutionId !== institutionId
    ) {
      throw authorizationDeniedError(
        "Institution is not a party to this records exchange"
      );
    }

    const resourceRef = `records-exchange:${tenantId}:${exchange.exchangeId}`;
    const { trustedContext, currentRevision } = await resolveAndVerifyContext({
      authenticatedIdentity,
      tenantId,
      institutionId,
      action: RECORDS_EXCHANGE_ACTIONS.READ,
      resourceRef,
      requireRevision: true
    });

    const occurredAt = trustedClock();
    const operationContext = createImmutableSnapshot({
      request_id: `rec-ex-read:${randomUUID()}`,
      actor_ref: trustedContext.actor.actor_ref,
      action: RECORDS_EXCHANGE_ACTIONS.READ,
      resource_ref: resourceRef,
      tenant_id: tenantId,
      institution_id: institutionId,
      resource_owner_institution_id: institutionId,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let events;
    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        events = repository.listEvents(exchange.exchangeId, tenantId);
        return events;
      }
    });

    if (
      !enforcement ||
      enforcement.status !== ENFORCEMENT_STATUS.EXECUTED ||
      enforcement.executed !== true
    ) {
      throw authorizationDeniedError(
        `Records exchange read denied by policy enforcement (${enforcement?.reason ?? "unexecuted"})`
      );
    }

    return createImmutableSnapshot({
      exchange,
      events
    });
  }

  return Object.freeze({
    createExchange,
    transitionExchange,
    inspectExchange
  });
}
