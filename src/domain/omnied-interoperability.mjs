import { randomUUID } from "node:crypto";
import { EXECUTION_MODES } from "./domain-registration-contract.mjs";

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      deepFreeze(item);
    }
    return Object.freeze(value);
  }
  for (const key of Object.keys(value)) {
    deepFreeze(value[key]);
  }
  return Object.freeze(value);
}

export const INTEROP_OPERATION_KIND = Object.freeze({
  QUERY: "QUERY",
  COMMAND: "COMMAND",
  EVENT: "EVENT"
});

export function createOmniEdInteroperabilityBus({
  registry,
  lifecycleManager,
  dataBoundary,
  dispatcher,
  sharedServices = null,
  nowFn = () => new Date().toISOString()
}) {
  if (!registry || typeof registry.getDomain !== "function" || typeof registry.assertNamespaceOwnership !== "function") {
    throw new TypeError("A valid universal domain registry is required.");
  }
  if (!lifecycleManager || typeof lifecycleManager.assertDomainAvailable !== "function") {
    throw new TypeError("A valid domain lifecycleManager is required.");
  }
  if (!dataBoundary || typeof dataBoundary.guardRead !== "function") {
    throw new TypeError("A valid domain dataBoundary is required.");
  }
  if (!dispatcher || typeof dispatcher.dispatchQuery !== "function" || typeof dispatcher.dispatchCommand !== "function") {
    throw new TypeError("A valid domain dispatcher is required.");
  }

  const contractsById = new Map();
  const invocationHistory = [];

  function registerInteroperabilityContract({
    contract_id,
    consumer_domain_id,
    provider_domain_id,
    operation_kind = INTEROP_OPERATION_KIND.QUERY,
    capability_name,
    provider_namespace,
    allowed_fields = [],
    purpose
  }) {
    const contractId = requireNonEmptyString(contract_id, "contract_id");
    if (contractsById.has(contractId)) {
      throw new Error(`DUPLICATE_INTEROP_CONTRACT: Interoperability contract "${contractId}" is already registered.`);
    }

    const consumerId = requireNonEmptyString(consumer_domain_id, "consumer_domain_id");
    const providerId = requireNonEmptyString(provider_domain_id, "provider_domain_id");
    if (consumerId === providerId) {
      throw new Error(`SELF_INTEROP_FORBIDDEN: Domain "${consumerId}" cannot register an interoperability contract with itself.`);
    }

    const consumerDomain = registry.getDomain(consumerId);
    if (!consumerDomain) {
      throw new Error(`UNKNOWN_CONSUMER_DOMAIN: Consumer domain "${consumerId}" is not registered.`);
    }
    const providerDomain = registry.getDomain(providerId);
    if (!providerDomain) {
      throw new Error(`UNKNOWN_PROVIDER_DOMAIN: Provider domain "${providerId}" is not registered.`);
    }

    // Consumer must explicitly declare provider_domain_id in its dependencies.domains
    const consumerDeps = consumerDomain.dependencies?.domains ?? [];
    if (!consumerDeps.includes(providerId)) {
      throw new Error(
        `UNDECLARED_DOMAIN_DEPENDENCY: Consumer "${consumerId}" does not declare dependency on provider "${providerId}".`
      );
    }

    const kind = requireNonEmptyString(operation_kind, "operation_kind");
    if (!Object.values(INTEROP_OPERATION_KIND).includes(kind)) {
      throw new TypeError(`Unsupported interoperability operation_kind "${kind}".`);
    }

    const capName = requireNonEmptyString(capability_name, "capability_name");
    const capBucket = kind === INTEROP_OPERATION_KIND.QUERY
      ? providerDomain.capabilities.queries
      : kind === INTEROP_OPERATION_KIND.COMMAND
        ? providerDomain.capabilities.commands
        : providerDomain.capabilities.events;

    if (!capBucket || !capBucket[capName]) {
      throw new Error(
        `UNKNOWN_PROVIDER_CAPABILITY: Provider "${providerId}" does not expose ${kind} "${capName}".`
      );
    }

    const namespace = requireNonEmptyString(provider_namespace, "provider_namespace");
    registry.assertNamespaceOwnership({ domain_id: providerId, namespace });

    const cleanPurpose = requireNonEmptyString(purpose, "purpose");
    const normalizedFields = Array.isArray(allowed_fields)
      ? Array.from(new Set(allowed_fields.map((f, i) => requireNonEmptyString(f, `allowed_fields[${i}]`)))).sort()
      : [];

    const normalized = deepFreeze({
      contract_id: contractId,
      consumer_domain_id: consumerId,
      provider_domain_id: providerId,
      operation_kind: kind,
      capability_name: capName,
      provider_namespace: namespace,
      allowed_fields: normalizedFields,
      purpose: cleanPurpose,
      registered_at: nowFn()
    });

    contractsById.set(contractId, normalized);
    return normalized;
  }

  function projectAllowedFields(data, allowedFields) {
    if (!allowedFields || allowedFields.length === 0 || !data || typeof data !== "object" || Array.isArray(data)) {
      return data;
    }
    const projected = {};
    for (const field of allowedFields) {
      if (Object.prototype.hasOwnProperty.call(data, field)) {
        projected[field] = data[field];
      }
    }
    return projected;
  }

  async function invokeInteroperabilityContract({
    contract_id,
    consumer_domain_id,
    actor_context,
    scope,
    payload = {},
    execution_mode = EXECUTION_MODES.ONLINE
  }) {
    const contractId = requireNonEmptyString(contract_id, "contract_id");
    const callerDomainId = requireNonEmptyString(consumer_domain_id, "consumer_domain_id");
    const contract = contractsById.get(contractId);

    if (!contract) {
      throw new Error(`UNKNOWN_INTEROP_CONTRACT: Contract "${contractId}" is not registered.`);
    }
    if (contract.consumer_domain_id !== callerDomainId) {
      throw new Error(
        `INTEROP_CONSUMER_MISMATCH: Contract "${contractId}" belongs to consumer "${contract.consumer_domain_id}", not "${callerDomainId}".`
      );
    }

    lifecycleManager.assertDomainAvailable(contract.consumer_domain_id);
    lifecycleManager.assertDomainAvailable(contract.provider_domain_id);

    // Enforce cross-domain data boundary on provider namespace before executing
    if (contract.operation_kind === INTEROP_OPERATION_KIND.QUERY) {
      await dataBoundary.guardRead({
        requesting_domain_id: contract.consumer_domain_id,
        namespace: contract.provider_namespace,
        scope,
        actor_context
      });
    } else {
      // Cross-domain commands/events execute through provider domain authority (never direct consumer write)
      await dataBoundary.guardRead({
        requesting_domain_id: contract.consumer_domain_id,
        namespace: contract.provider_namespace,
        scope,
        actor_context
      });
    }

    let dispatchOutcome;
    if (contract.operation_kind === INTEROP_OPERATION_KIND.QUERY) {
      dispatchOutcome = await dispatcher.dispatchQuery({
        domain_id: contract.provider_domain_id,
        query_name: contract.capability_name,
        execution_mode,
        actor_context,
        payload
      });
    } else if (contract.operation_kind === INTEROP_OPERATION_KIND.COMMAND) {
      dispatchOutcome = await dispatcher.dispatchCommand({
        domain_id: contract.provider_domain_id,
        command_name: contract.capability_name,
        execution_mode,
        actor_context,
        payload
      });
    } else {
      dispatchOutcome = await dispatcher.dispatchEvent({
        domain_id: contract.provider_domain_id,
        event_name: contract.capability_name,
        execution_mode,
        actor_context,
        payload
      });
    }

    const projectedData = contract.operation_kind === INTEROP_OPERATION_KIND.QUERY
      ? projectAllowedFields(dispatchOutcome.data, contract.allowed_fields)
      : dispatchOutcome.data;

    const invocationRecord = deepFreeze({
      invocation_id: `iop-${randomUUID()}`,
      contract_id: contract.contract_id,
      consumer_domain_id: contract.consumer_domain_id,
      provider_domain_id: contract.provider_domain_id,
      operation_kind: contract.operation_kind,
      capability_name: contract.capability_name,
      provider_namespace: contract.provider_namespace,
      execution_mode,
      dispatch_id: dispatchOutcome.dispatch_id,
      authorization_evidence_ref: dispatchOutcome.authorization_evidence_ref,
      authoritative_acceptance: dispatchOutcome.authoritative_acceptance,
      data: projectedData,
      invoked_at: nowFn()
    });

    invocationHistory.push(invocationRecord);

    if (sharedServices && sharedServices.audit) {
      sharedServices.audit.recordAuditEntry({
        domain_id: contract.consumer_domain_id,
        service_name: "interoperability",
        action: `${contract.provider_domain_id}.${contract.capability_name}`,
        tenant_id: scope.tenant_id,
        institution_id: scope.institution_id ?? null,
        actor_ref: actor_context.actor_ref,
        resource_ref: contract.provider_namespace,
        outcome: "INVOKED",
        evidence_ref: dispatchOutcome.authorization_evidence_ref,
        metadata: { contract_id: contract.contract_id, invocation_id: invocationRecord.invocation_id }
      });
    }

    return invocationRecord;
  }

  function listContracts() {
    return Object.freeze(Array.from(contractsById.values()));
  }

  function getInvocationHistory() {
    return Object.freeze(invocationHistory.slice());
  }

  return Object.freeze({
    registerInteroperabilityContract,
    invokeInteroperabilityContract,
    listContracts,
    getInvocationHistory
  });
}

