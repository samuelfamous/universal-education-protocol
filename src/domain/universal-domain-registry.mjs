import { validateDomainRegistrationContract } from "./domain-registration-contract.mjs";

export function createUniversalDomainRegistry({ availablePlatformServices = [] } = {}) {
  if (!Array.isArray(availablePlatformServices)) {
    throw new TypeError("availablePlatformServices must be an array of service identifiers.");
  }
  const platformServiceSet = new Set(
    availablePlatformServices.map((s) => {
      if (typeof s !== "string" || s.trim().length === 0) {
        throw new TypeError("availablePlatformServices entries must be non-empty strings.");
      }
      return s.trim();
    })
  );

  const domainsById = new Map();
  const namespaceOwnerByName = new Map();

  function registerDomain(rawContract) {
    const contract = validateDomainRegistrationContract(rawContract);

    if (domainsById.has(contract.domain_id)) {
      throw new Error(`DUPLICATE_DOMAIN_ID: Domain "${contract.domain_id}" is already registered.`);
    }

    for (const ns of contract.data_ownership.namespaces) {
      const existingOwner = namespaceOwnerByName.get(ns);
      if (existingOwner && existingOwner !== contract.domain_id) {
        throw new Error(
          `DATA_OWNERSHIP_CONFLICT: Namespace "${ns}" is already owned by domain "${existingOwner}" and cannot be claimed by "${contract.domain_id}".`
        );
      }
    }

    for (const ns of contract.data_ownership.namespaces) {
      namespaceOwnerByName.set(ns, contract.domain_id);
    }
    domainsById.set(contract.domain_id, contract);
    return contract;
  }

  function validateDependencyGraph() {
    const sortedIds = Array.from(domainsById.keys()).sort();

    for (const domainId of sortedIds) {
      const contract = domainsById.get(domainId);
      for (const svc of contract.dependencies.platform_services) {
        if (!platformServiceSet.has(svc)) {
          throw new Error(
            `MISSING_PLATFORM_SERVICE: Domain "${domainId}" requires unavailable platform service "${svc}".`
          );
        }
      }
      for (const depId of contract.dependencies.domains) {
        if (!domainsById.has(depId)) {
          throw new Error(
            `MISSING_DOMAIN_DEPENDENCY: Domain "${domainId}" requires unregistered domain "${depId}".`
          );
        }
      }
    }

    const inDegree = new Map();
    const dependents = new Map();
    for (const domainId of sortedIds) {
      inDegree.set(domainId, 0);
      dependents.set(domainId, []);
    }

    for (const domainId of sortedIds) {
      const contract = domainsById.get(domainId);
      for (const depId of contract.dependencies.domains) {
        inDegree.set(domainId, inDegree.get(domainId) + 1);
        dependents.get(depId).push(domainId);
      }
    }

    const readyQueue = sortedIds.filter((id) => inDegree.get(id) === 0).sort();
    const startupOrder = [];

    while (readyQueue.length > 0) {
      const current = readyQueue.shift();
      startupOrder.push(current);
      const nextList = dependents.get(current).slice().sort();
      for (const nextId of nextList) {
        const updated = inDegree.get(nextId) - 1;
        inDegree.set(nextId, updated);
        if (updated === 0) {
          readyQueue.push(nextId);
          readyQueue.sort();
        }
      }
    }

    if (startupOrder.length !== sortedIds.length) {
      const cycleParticipants = sortedIds.filter((id) => inDegree.get(id) > 0);
      throw new Error(
        `CIRCULAR_DOMAIN_DEPENDENCY: Cycle detected involving domains: ${cycleParticipants.join(", ")}.`
      );
    }

    const shutdownOrder = startupOrder.slice().reverse();
    return Object.freeze({
      valid: true,
      startup_order: Object.freeze(startupOrder),
      shutdown_order: Object.freeze(shutdownOrder)
    });
  }

  function assertNamespaceOwnership({ domain_id, namespace }) {
    const owner = namespaceOwnerByName.get(namespace);
    if (!owner) {
      throw new Error(`UNOWNED_DATA_NAMESPACE: Namespace "${namespace}" is not registered to any domain.`);
    }
    if (owner !== domain_id) {
      throw new Error(
        `DATA_OWNERSHIP_VIOLATION: Domain "${domain_id}" cannot access namespace "${namespace}" owned by "${owner}".`
      );
    }
    return true;
  }

  function resolveExecutionEnvelope({ domain_id, capability_kind, capability_name, execution_mode }) {
    const contract = domainsById.get(domain_id);
    if (!contract) {
      throw new Error(`UNKNOWN_DOMAIN: Domain "${domain_id}" is not registered.`);
    }
    if (!contract.execution_modes.includes(execution_mode)) {
      throw new Error(
        `EXECUTION_MODE_NOT_SUPPORTED: Domain "${domain_id}" does not support execution mode "${execution_mode}".`
      );
    }
    const capabilityGroup = contract.capabilities[capability_kind];
    if (!capabilityGroup || !capabilityGroup[capability_name]) {
      throw new Error(
        `UNKNOWN_DOMAIN_CAPABILITY: Domain "${domain_id}" does not declare ${capability_kind} capability "${capability_name}".`
      );
    }
    return Object.freeze({
      domain_id: contract.domain_id,
      contract_version: contract.contract_version,
      execution_mode,
      capability: capabilityGroup[capability_name],
      authority: contract.authority,
      owned_namespaces: contract.data_ownership.namespaces
    });
  }

  async function evaluatePlatformReadiness(context = {}) {
    const plan = validateDependencyGraph();
    const results = {};
    let platformReady = true;

    for (const domainId of plan.startup_order) {
      const contract = domainsById.get(domainId);
      let readinessResult;
      try {
        readinessResult = await contract.lifecycle.readiness(context);
      } catch (err) {
        readinessResult = {
          ready: false,
          reason: err instanceof Error ? err.message : "readiness_check_threw"
        };
      }
      const isReady = Boolean(readinessResult && readinessResult.ready === true);
      if (!isReady && contract.health.critical_for_platform_readiness) {
        platformReady = false;
      }
      results[domainId] = Object.freeze({
        domain_id: domainId,
        ready: isReady,
        critical: contract.health.critical_for_platform_readiness,
        reason: readinessResult?.reason ?? null
      });
    }

    return Object.freeze({
      ready: platformReady,
      startup_order: plan.startup_order,
      shutdown_order: plan.shutdown_order,
      domains: Object.freeze(results)
    });
  }

  function getDomain(domainId) {
    return domainsById.get(domainId) ?? null;
  }

  function listDomains() {
    return Object.freeze(Array.from(domainsById.keys()).sort().map((id) => domainsById.get(id)));
  }

  return Object.freeze({
    registerDomain,
    validateDependencyGraph,
    assertNamespaceOwnership,
    resolveExecutionEnvelope,
    evaluatePlatformReadiness,
    getDomain,
    listDomains
  });
}
