import { randomUUID } from "node:crypto";
import { EXECUTION_MODES } from "./domain-registration-contract.mjs";

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function assertRequiredFields(payload, requiredFields, domainId, capabilityKind, capabilityName) {
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError(
      `INVALID_CAPABILITY_PAYLOAD: Payload for ${domainId}.${capabilityKind}.${capabilityName} must be a plain object.`
    );
  }
  const missing = [];
  for (const field of requiredFields) {
    const val = payload[field];
    if (val === undefined || val === null || (typeof val === "string" && val.trim().length === 0)) {
      missing.push(field);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `MISSING_REQUIRED_FIELDS: ${domainId}.${capabilityKind}.${capabilityName} missing required fields: ${missing.join(", ")}.`
    );
  }
}

function deepFreezeCopy(value) {
  const copy = structuredClone(value);
  const freeze = (v) => {
    if (v && typeof v === "object") {
      for (const k of Object.keys(v)) freeze(v[k]);
      Object.freeze(v);
    }
    return v;
  };
  return freeze(copy);
}

export function createDomainDispatcher({
  registry,
  lifecycleManager,
  authorizeDispatch,
  publishDomainEvent = null,
  nowFn = () => new Date().toISOString(),
  // Same rules as the shared authorization service (items 59 and 70): a PERMIT
  // with obligations runs only once a verifier confirms them, and production
  // refuses a PERMIT that carries no decision evidence.
  verifyObligations = null,
  requireDecisionEvidence = process.env.NODE_ENV === "production"
}) {
  if (!registry || typeof registry.resolveExecutionEnvelope !== "function" || typeof registry.assertNamespaceOwnership !== "function") {
    throw new TypeError("A valid universal domain registry is required.");
  }
  if (!lifecycleManager || typeof lifecycleManager.assertDomainAvailable !== "function") {
    throw new TypeError("A valid domain lifecycleManager is required.");
  }
  if (typeof authorizeDispatch !== "function") {
    throw new TypeError("authorizeDispatch function is required (fail-closed UEP enforcement).");
  }
  if (publishDomainEvent !== null && typeof publishDomainEvent !== "function") {
    throw new TypeError("publishDomainEvent must be null or a function.");
  }
  if (typeof nowFn !== "function") {
    throw new TypeError("nowFn must be a function.");
  }

  const commandHandlers = new Map();
  const queryHandlers = new Map();
  const eventHandlers = new Map();
  const dispatchHistory = [];

  function handlerKey(domainId, capabilityName) {
    return `${domainId}:${capabilityName}`;
  }

  function registerCommandHandler({ domain_id, command_name, handler }) {
    const domainId = requireNonEmptyString(domain_id, "domain_id");
    const commandName = requireNonEmptyString(command_name, "command_name");
    if (typeof handler !== "function") {
      throw new TypeError("Command handler must be a function.");
    }
    const contract = registry.getDomain(domainId);
    if (!contract || !contract.capabilities.commands[commandName]) {
      throw new Error(`UNKNOWN_DOMAIN_CAPABILITY: Cannot register handler for undeclared command "${domainId}.${commandName}".`);
    }
    commandHandlers.set(handlerKey(domainId, commandName), handler);
  }

  function registerQueryHandler({ domain_id, query_name, handler }) {
    const domainId = requireNonEmptyString(domain_id, "domain_id");
    const queryName = requireNonEmptyString(query_name, "query_name");
    if (typeof handler !== "function") {
      throw new TypeError("Query handler must be a function.");
    }
    const contract = registry.getDomain(domainId);
    if (!contract || !contract.capabilities.queries[queryName]) {
      throw new Error(`UNKNOWN_DOMAIN_CAPABILITY: Cannot register handler for undeclared query "${domainId}.${queryName}".`);
    }
    queryHandlers.set(handlerKey(domainId, queryName), handler);
  }

  function registerEventHandler({ domain_id, event_name, handler }) {
    const domainId = requireNonEmptyString(domain_id, "domain_id");
    const eventName = requireNonEmptyString(event_name, "event_name");
    if (typeof handler !== "function") {
      throw new TypeError("Event handler must be a function.");
    }
    const contract = registry.getDomain(domainId);
    if (!contract || !contract.capabilities.events[eventName]) {
      throw new Error(`UNKNOWN_DOMAIN_CAPABILITY: Cannot register handler for undeclared event "${domainId}.${eventName}".`);
    }
    eventHandlers.set(handlerKey(domainId, eventName), handler);
  }

  // Binds the payload's tenant and institution to the actor's context before the
  // authorization provider is consulted, so a caller cannot act on another tenant's
  // or institution's data by naming it in the payload. Fails closed.
  function assertScopeBinding({ envelope, capabilityKind, capabilityName, actorContext, payload }) {
    const where = `${envelope.domain_id}.${capabilityKind}.${capabilityName}`;
    const actorTenant = typeof actorContext.tenant_id === "string" ? actorContext.tenant_id.trim() : "";
    if (!actorTenant) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: TENANT_CONTEXT_REQUIRED for ${where}.`);
    }
    if (payload?.tenant_id !== undefined && payload.tenant_id !== actorTenant) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: TENANT_SCOPE_MISMATCH for ${where}.`);
    }
    if (payload?.institution_id !== undefined && payload.institution_id !== null) {
      const actorInstitution = typeof actorContext.institution_id === "string" ? actorContext.institution_id.trim() : "";
      if (!actorInstitution) {
        throw new Error(`UEP_AUTHORIZATION_DENIED: INSTITUTION_CONTEXT_REQUIRED for ${where}.`);
      }
      if (payload.institution_id !== actorInstitution) {
        throw new Error(`UEP_AUTHORIZATION_DENIED: INSTITUTION_SCOPE_MISMATCH for ${where}.`);
      }
    }
  }

  async function enforceUepAuthorization({
    envelope,
    capabilityKind,
    capabilityName,
    executionMode,
    actorContext,
    payload
  }) {
    if (!envelope.authority || envelope.authority.requires_uep_authorization !== true || envelope.authority.can_self_authorize === true) {
      throw new Error(`AUTHORITY_BOUNDARY_VIOLATION: Invalid authority contract on domain "${envelope.domain_id}".`);
    }

    if (!envelope.capability.requires_authorization) {
      return Object.freeze({
        permitted: true,
        decision: "NOT_REQUIRED",
        evidence_ref: null
      });
    }

    if (!actorContext || typeof actorContext !== "object" || Array.isArray(actorContext)) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: Missing actor_context for ${envelope.domain_id}.${capabilityKind}.${capabilityName}.`);
    }

    assertScopeBinding({ envelope, capabilityKind, capabilityName, actorContext, payload });

    let authResult;
    try {
      authResult = await authorizeDispatch({
        domain_id: envelope.domain_id,
        contract_version: envelope.contract_version,
        policy_scope: envelope.authority.policy_scope,
        decision_owner: envelope.authority.decision_owner,
        capability_kind: capabilityKind,
        capability_name: capabilityName,
        execution_mode: executionMode,
        actor_context: actorContext,
        payload
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "authorization_provider_error";
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${reason}`);
    }

    if (!authResult || authResult.permitted !== true || authResult.decision !== "PERMIT") {
      const reason = authResult?.reason ?? authResult?.decision ?? "DENY";
      throw new Error(
        `UEP_AUTHORIZATION_DENIED: ${envelope.domain_id}.${capabilityKind}.${capabilityName} denied (${reason}).`
      );
    }

    const denied = (reason) =>
      new Error(`UEP_AUTHORIZATION_DENIED: ${envelope.domain_id}.${capabilityKind}.${capabilityName} denied (${reason}).`);

    const obligations = authResult.obligations;
    const hasObligations =
      obligations !== undefined && obligations !== null && !(Array.isArray(obligations) && obligations.length === 0);
    if (hasObligations) {
      if (!Array.isArray(obligations)) throw denied("OBLIGATIONS_MALFORMED");
      if (typeof verifyObligations !== "function") throw denied("OBLIGATIONS_UNSATISFIED: OBLIGATION_VERIFIER_UNAVAILABLE");
      let verdict = null;
      try {
        verdict = await verifyObligations({
          obligations: deepFreezeCopy(obligations),
          domain_id: envelope.domain_id,
          capability_kind: capabilityKind,
          capability_name: capabilityName,
          execution_mode: executionMode,
          actor_context: actorContext
        });
      } catch {
        verdict = null;
      }
      if (!verdict || verdict.satisfied !== true || verdict.verified !== true) {
        throw denied("OBLIGATIONS_UNSATISFIED: OBLIGATION_VERIFICATION_FAILED");
      }
    }

    const evidenceRef =
      typeof authResult.evidence_ref === "string" && authResult.evidence_ref.trim() !== "" ? authResult.evidence_ref : null;
    if (evidenceRef === null && requireDecisionEvidence) {
      throw denied("DECISION_EVIDENCE_MISSING");
    }

    return Object.freeze({
      permitted: true,
      decision: "PERMIT",
      evidence_ref: evidenceRef,
      obligation_status: hasObligations ? "SATISFIED" : "NONE"
    });
  }

  function buildDomainContext({ envelope, executionMode, actorContext, authProof, dispatchId }) {
    return Object.freeze({
      dispatch_id: dispatchId,
      domain_id: envelope.domain_id,
      contract_version: envelope.contract_version,
      execution_mode: executionMode,
      actor_context: Object.freeze({ ...actorContext }),
      authority: envelope.authority,
      authorization_evidence_ref: authProof.evidence_ref,
      assertOwnedNamespace(namespace) {
        return registry.assertNamespaceOwnership({
          domain_id: envelope.domain_id,
          namespace
        });
      }
    });
  }

  async function dispatchCommand({
    domain_id,
    command_name,
    execution_mode = EXECUTION_MODES.ONLINE,
    actor_context,
    payload
  }) {
    const dispatchId = randomUUID();
    const domainId = requireNonEmptyString(domain_id, "domain_id");
    const commandName = requireNonEmptyString(command_name, "command_name");

    lifecycleManager.assertDomainAvailable(domainId);
    const envelope = registry.resolveExecutionEnvelope({
      domain_id: domainId,
      capability_kind: "commands",
      capability_name: commandName,
      execution_mode
    });

    assertRequiredFields(payload, envelope.capability.required_fields, domainId, "commands", commandName);

    const handler = commandHandlers.get(handlerKey(domainId, commandName));
    if (!handler) {
      throw new Error(`HANDLER_NOT_REGISTERED: No command handler bound for "${domainId}.${commandName}".`);
    }

    const authProof = await enforceUepAuthorization({
      envelope,
      capabilityKind: "commands",
      capabilityName: commandName,
      executionMode: execution_mode,
      actorContext: actor_context,
      payload
    });

    const context = buildDomainContext({
      envelope,
      executionMode: execution_mode,
      actorContext: actor_context,
      authProof,
      dispatchId
    });

    const rawResult = await handler({ payload: Object.freeze({ ...payload }), context });
    const authoritativeAcceptance =
      execution_mode === EXECUTION_MODES.ONLINE && rawResult?.authoritative_acceptance === true;

    const record = Object.freeze({
      dispatch_id: dispatchId,
      domain_id: domainId,
      capability_kind: "commands",
      capability_name: commandName,
      execution_mode,
      authorization_evidence_ref: authProof.evidence_ref,
      authoritative_acceptance: authoritativeAcceptance,
      dispatched_at: nowFn()
    });
    dispatchHistory.push(record);

    return Object.freeze({
      status: "EXECUTED",
      dispatch_id: dispatchId,
      domain_id: domainId,
      command_name: commandName,
      execution_mode,
      authoritative_acceptance: authoritativeAcceptance,
      authorization_evidence_ref: authProof.evidence_ref,
      data: rawResult?.data ?? rawResult ?? null
    });
  }

  async function dispatchQuery({
    domain_id,
    query_name,
    execution_mode = EXECUTION_MODES.ONLINE,
    actor_context,
    payload = {}
  }) {
    const dispatchId = randomUUID();
    const domainId = requireNonEmptyString(domain_id, "domain_id");
    const queryName = requireNonEmptyString(query_name, "query_name");

    lifecycleManager.assertDomainAvailable(domainId);
    const envelope = registry.resolveExecutionEnvelope({
      domain_id: domainId,
      capability_kind: "queries",
      capability_name: queryName,
      execution_mode
    });

    assertRequiredFields(payload, envelope.capability.required_fields, domainId, "queries", queryName);

    const handler = queryHandlers.get(handlerKey(domainId, queryName));
    if (!handler) {
      throw new Error(`HANDLER_NOT_REGISTERED: No query handler bound for "${domainId}.${queryName}".`);
    }

    const authProof = await enforceUepAuthorization({
      envelope,
      capabilityKind: "queries",
      capabilityName: queryName,
      executionMode: execution_mode,
      actorContext: actor_context,
      payload
    });

    const context = buildDomainContext({
      envelope,
      executionMode: execution_mode,
      actorContext: actor_context,
      authProof,
      dispatchId
    });

    const data = await handler({ payload: Object.freeze({ ...payload }), context });

    dispatchHistory.push(
      Object.freeze({
        dispatch_id: dispatchId,
        domain_id: domainId,
        capability_kind: "queries",
        capability_name: queryName,
        execution_mode,
        authorization_evidence_ref: authProof.evidence_ref,
        authoritative_acceptance: false,
        dispatched_at: nowFn()
      })
    );

    return Object.freeze({
      status: "EXECUTED",
      dispatch_id: dispatchId,
      domain_id: domainId,
      query_name: queryName,
      execution_mode,
      authorization_evidence_ref: authProof.evidence_ref,
      data: data ?? null
    });
  }

  async function dispatchEvent({
    domain_id,
    event_name,
    execution_mode = EXECUTION_MODES.ONLINE,
    actor_context,
    payload
  }) {
    const dispatchId = randomUUID();
    const domainId = requireNonEmptyString(domain_id, "domain_id");
    const eventName = requireNonEmptyString(event_name, "event_name");

    lifecycleManager.assertDomainAvailable(domainId);
    const envelope = registry.resolveExecutionEnvelope({
      domain_id: domainId,
      capability_kind: "events",
      capability_name: eventName,
      execution_mode
    });

    assertRequiredFields(payload, envelope.capability.required_fields, domainId, "events", eventName);

    const authProof = await enforceUepAuthorization({
      envelope,
      capabilityKind: "events",
      capabilityName: eventName,
      executionMode: execution_mode,
      actorContext: actor_context,
      payload
    });

    const context = buildDomainContext({
      envelope,
      executionMode: execution_mode,
      actorContext: actor_context,
      authProof,
      dispatchId
    });

    const frozenPayload = Object.freeze({ ...payload });
    const handler = eventHandlers.get(handlerKey(domainId, eventName));
    const handlerOutcome = handler ? await handler({ payload: frozenPayload, context }) : null;

    let publishedOutcome = null;
    if (publishDomainEvent) {
      publishedOutcome = await publishDomainEvent({
        dispatch_id: dispatchId,
        domain_id: domainId,
        contract_version: envelope.contract_version,
        event_name: eventName,
        execution_mode,
        authority: envelope.authority,
        authorization_evidence_ref: authProof.evidence_ref,
        actor_context: context.actor_context,
        payload: frozenPayload,
        occurred_at: nowFn()
      });
    }

    dispatchHistory.push(
      Object.freeze({
        dispatch_id: dispatchId,
        domain_id: domainId,
        capability_kind: "events",
        capability_name: eventName,
        execution_mode,
        authorization_evidence_ref: authProof.evidence_ref,
        authoritative_acceptance: false,
        dispatched_at: nowFn()
      })
    );

    return Object.freeze({
      status: "PUBLISHED",
      dispatch_id: dispatchId,
      domain_id: domainId,
      event_name: eventName,
      execution_mode,
      authorization_evidence_ref: authProof.evidence_ref,
      handler_outcome: handlerOutcome,
      published_outcome: publishedOutcome
    });
  }

  function getDispatchHistory() {
    return Object.freeze(dispatchHistory.slice());
  }

  return Object.freeze({
    registerCommandHandler,
    registerQueryHandler,
    registerEventHandler,
    dispatchCommand,
    dispatchQuery,
    dispatchEvent,
    getDispatchHistory
  });
}
