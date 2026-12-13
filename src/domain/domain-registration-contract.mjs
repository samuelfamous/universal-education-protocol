export const EXECUTION_MODES = Object.freeze({
  ONLINE: "ONLINE",
  OFFLINE: "OFFLINE"
});

const ALLOWED_EXECUTION_MODES = new Set(Object.values(EXECUTION_MODES));
const DOMAIN_ID_PATTERN = /^[a-z][a-z0-9_]{1,62}$/;
const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;
const NAMESPACE_PATTERN = /^[a-z][a-z0-9_.-]{1,126}$/;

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

function validateCapabilityMap(entries, kind) {
  if (entries === undefined) {
    return Object.freeze({});
  }
  if (entries === null || typeof entries !== "object" || Array.isArray(entries)) {
    throw new TypeError(`capabilities.${kind} must be a plain object mapping capability names to contracts.`);
  }
  const normalized = {};
  for (const [name, spec] of Object.entries(entries)) {
    const capName = requireNonEmptyString(name, `capabilities.${kind} key`);
    if (!DOMAIN_ID_PATTERN.test(capName)) {
      throw new TypeError(`capabilities.${kind}.${capName} must match /^[a-z][a-z0-9_]{1,62}$/.`);
    }
    if (spec === null || typeof spec !== "object" || Array.isArray(spec)) {
      throw new TypeError(`capabilities.${kind}.${capName} must be a contract descriptor object.`);
    }
    const version = requireNonEmptyString(spec.version ?? "1.0.0", `capabilities.${kind}.${capName}.version`);
    if (!SEMVER_PATTERN.test(version)) {
      throw new TypeError(`capabilities.${kind}.${capName}.version must be SemVer X.Y.Z.`);
    }
    const requiredFields = Array.isArray(spec.required_fields)
      ? spec.required_fields.map((f, idx) => requireNonEmptyString(f, `capabilities.${kind}.${capName}.required_fields[${idx}]`))
      : [];
    normalized[capName] = {
      name: capName,
      kind,
      version,
      required_fields: Array.from(new Set(requiredFields)).sort(),
      mutates_state: kind === "commands" ? spec.mutates_state !== false : false,
      requires_authorization: spec.requires_authorization !== false
    };
  }
  return normalized;
}

export function validateDomainRegistrationContract(contract) {
  if (contract === null || typeof contract !== "object" || Array.isArray(contract)) {
    throw new TypeError("Domain registration contract must be a non-null plain object.");
  }

  const domainId = requireNonEmptyString(contract.domain_id, "domain_id");
  if (!DOMAIN_ID_PATTERN.test(domainId)) {
    throw new TypeError(`domain_id "${domainId}" must be lowercase snake_case (2-63 chars).`);
  }

  const contractVersion = requireNonEmptyString(contract.contract_version, "contract_version");
  if (!SEMVER_PATTERN.test(contractVersion)) {
    throw new TypeError(`contract_version "${contractVersion}" must follow SemVer X.Y.Z.`);
  }

  if (contract.dependencies === null || typeof contract.dependencies !== "object" || Array.isArray(contract.dependencies)) {
    throw new TypeError("dependencies must be an object declaring domains and platform_services.");
  }
  const rawDomainDeps = contract.dependencies.domains ?? [];
  const rawPlatformDeps = contract.dependencies.platform_services ?? [];
  if (!Array.isArray(rawDomainDeps) || !Array.isArray(rawPlatformDeps)) {
    throw new TypeError("dependencies.domains and dependencies.platform_services must be arrays.");
  }
  const domainDeps = Array.from(
    new Set(rawDomainDeps.map((d, i) => requireNonEmptyString(d, `dependencies.domains[${i}]`)))
  ).sort();
  if (domainDeps.includes(domainId)) {
    throw new Error(`SELF_DEPENDENCY_FORBIDDEN: Domain "${domainId}" cannot depend on itself.`);
  }
  const platformDeps = Array.from(
    new Set(rawPlatformDeps.map((s, i) => requireNonEmptyString(s, `dependencies.platform_services[${i}]`)))
  ).sort();

  if (contract.capabilities === null || typeof contract.capabilities !== "object" || Array.isArray(contract.capabilities)) {
    throw new TypeError("capabilities must be an object declaring commands, queries, and events.");
  }
  const commands = validateCapabilityMap(contract.capabilities.commands, "commands");
  const queries = validateCapabilityMap(contract.capabilities.queries, "queries");
  const events = validateCapabilityMap(contract.capabilities.events, "events");
  const totalCapabilities = Object.keys(commands).length + Object.keys(queries).length + Object.keys(events).length;
  if (totalCapabilities === 0) {
    throw new TypeError(`Domain "${domainId}" must declare at least one command, query, or event capability.`);
  }

  if (contract.data_ownership === null || typeof contract.data_ownership !== "object" || Array.isArray(contract.data_ownership)) {
    throw new TypeError("data_ownership must be an object declaring owned namespaces.");
  }
  if (!Array.isArray(contract.data_ownership.namespaces) || contract.data_ownership.namespaces.length === 0) {
    throw new TypeError(`Domain "${domainId}" must declare at least one owned namespace in data_ownership.namespaces.`);
  }
  const namespaces = Array.from(
    new Set(
      contract.data_ownership.namespaces.map((ns, i) => {
        const clean = requireNonEmptyString(ns, `data_ownership.namespaces[${i}]`);
        if (!NAMESPACE_PATTERN.test(clean)) {
          throw new TypeError(`Invalid data namespace "${clean}" in domain "${domainId}".`);
        }
        return clean;
      })
    )
  ).sort();

  if (contract.authority === null || typeof contract.authority !== "object" || Array.isArray(contract.authority)) {
    throw new TypeError("authority must be an object declaring decision and authorization boundaries.");
  }
  const decisionOwner = requireNonEmptyString(contract.authority.decision_owner, "authority.decision_owner");
  const policyScope = requireNonEmptyString(contract.authority.policy_scope, "authority.policy_scope");
  if (contract.authority.requires_uep_authorization !== true) {
    throw new Error(`AUTHORITY_BOUNDARY_VIOLATION: Domain "${domainId}" must set authority.requires_uep_authorization = true.`);
  }
  if (contract.authority.can_self_authorize === true) {
    throw new Error(`AUTHORITY_BOUNDARY_VIOLATION: Domain "${domainId}" cannot set authority.can_self_authorize = true.`);
  }

  if (!Array.isArray(contract.execution_modes) || contract.execution_modes.length === 0) {
    throw new TypeError(`Domain "${domainId}" must declare at least one execution mode (ONLINE, OFFLINE).`);
  }
  const executionModes = Array.from(
    new Set(
      contract.execution_modes.map((m, i) => {
        const mode = requireNonEmptyString(m, `execution_modes[${i}]`);
        if (!ALLOWED_EXECUTION_MODES.has(mode)) {
          throw new TypeError(`Unsupported execution mode "${mode}" in domain "${domainId}".`);
        }
        return mode;
      })
    )
  ).sort();

  if (contract.lifecycle === null || typeof contract.lifecycle !== "object" || Array.isArray(contract.lifecycle)) {
    throw new TypeError("lifecycle must be an object declaring initialize, readiness, and shutdown functions.");
  }
  if (typeof contract.lifecycle.initialize !== "function") {
    throw new TypeError(`Domain "${domainId}" lifecycle.initialize must be a function.`);
  }
  if (typeof contract.lifecycle.readiness !== "function") {
    throw new TypeError(`Domain "${domainId}" lifecycle.readiness must be a function.`);
  }
  if (typeof contract.lifecycle.shutdown !== "function") {
    throw new TypeError(`Domain "${domainId}" lifecycle.shutdown must be a function.`);
  }

  if (contract.health === null || typeof contract.health !== "object" || Array.isArray(contract.health)) {
    throw new TypeError("health must be an object declaring check() and degradation policy.");
  }
  if (typeof contract.health.check !== "function") {
    throw new TypeError(`Domain "${domainId}" health.check must be a function.`);
  }
  const criticalForPlatformReadiness = contract.health.critical_for_platform_readiness !== false;

  return deepFreeze({
    domain_id: domainId,
    contract_version: contractVersion,
    dependencies: {
      domains: domainDeps,
      platform_services: platformDeps
    },
    capabilities: {
      commands,
      queries,
      events
    },
    data_ownership: {
      namespaces
    },
    authority: {
      decision_owner: decisionOwner,
      policy_scope: policyScope,
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: executionModes,
    lifecycle: {
      initialize: contract.lifecycle.initialize,
      readiness: contract.lifecycle.readiness,
      shutdown: contract.lifecycle.shutdown
    },
    health: {
      check: contract.health.check,
      critical_for_platform_readiness: criticalForPlatformReadiness
    }
  });
}
