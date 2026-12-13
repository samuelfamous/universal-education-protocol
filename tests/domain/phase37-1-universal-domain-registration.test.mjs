import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  validateDomainRegistrationContract,
  createUniversalDomainRegistry
} from "../../src/domain/index.mjs";

function makeDomainContract(overrides = {}) {
  return {
    domain_id: "learning",
    contract_version: "1.0.0",
    dependencies: {
      domains: [],
      platform_services: ["uep_trust", "local_journal"]
    },
    capabilities: {
      commands: {
        record_progress: { version: "1.0.0", required_fields: ["learner_ref", "module_id"] }
      },
      queries: {
        get_mastery: { version: "1.0.0", required_fields: ["learner_ref"] }
      },
      events: {
        progress_recorded: { version: "1.0.0", required_fields: ["learner_ref", "module_id"] }
      }
    },
    data_ownership: {
      namespaces: ["learning.progress", "learning.mastery"]
    },
    authority: {
      decision_owner: "institution",
      policy_scope: "institution.learning",
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: true }),
      shutdown: async () => ({ stopped: true })
    },
    health: {
      check: async () => ({ healthy: true }),
      critical_for_platform_readiness: true
    },
    ...overrides
  };
}

test("Phase 37.1 AC1 & AC2: deterministic registration rejects duplicate domain_id and invalid contracts fail closed", () => {
  const registry = createUniversalDomainRegistry({
    availablePlatformServices: ["uep_trust", "local_journal"]
  });

  const registered = registry.registerDomain(makeDomainContract());
  assert.equal(registered.domain_id, "learning");
  assert.equal(Object.isFrozen(registered), true);

  assert.throws(
    () => registry.registerDomain(makeDomainContract()),
    /DUPLICATE_DOMAIN_ID/
  );

  assert.throws(
    () => validateDomainRegistrationContract(makeDomainContract({
      authority: {
        decision_owner: "institution",
        policy_scope: "institution.learning",
        requires_uep_authorization: false
      }
    })),
    /AUTHORITY_BOUNDARY_VIOLATION/
  );

  assert.throws(
    () => validateDomainRegistrationContract(makeDomainContract({
      authority: {
        decision_owner: "institution",
        policy_scope: "institution.learning",
        requires_uep_authorization: true,
        can_self_authorize: true
      }
    })),
    /AUTHORITY_BOUNDARY_VIOLATION/
  );
});

test("Phase 37.1 AC3 & AC4: validates dependencies and rejects circular dependencies", () => {
  const registry = createUniversalDomainRegistry({
    availablePlatformServices: ["uep_trust", "local_journal"]
  });

  registry.registerDomain(makeDomainContract({
    domain_id: "assessment",
    dependencies: { domains: ["teaching"], platform_services: ["uep_trust"] },
    data_ownership: { namespaces: ["assessment.scores"] }
  }));

  assert.throws(
    () => registry.validateDependencyGraph(),
    /MISSING_DOMAIN_DEPENDENCY/
  );

  registry.registerDomain(makeDomainContract({
    domain_id: "teaching",
    dependencies: { domains: ["assessment"], platform_services: ["uep_trust"] },
    data_ownership: { namespaces: ["teaching.plans"] }
  }));

  assert.throws(
    () => registry.validateDependencyGraph(),
    /CIRCULAR_DOMAIN_DEPENDENCY/
  );

  const missingSvcRegistry = createUniversalDomainRegistry({
    availablePlatformServices: ["uep_trust"]
  });
  missingSvcRegistry.registerDomain(makeDomainContract());
  assert.throws(
    () => missingSvcRegistry.validateDependencyGraph(),
    /MISSING_PLATFORM_SERVICE/
  );
});

test("Phase 37.1 AC5: domains cannot silently acquire ownership of another domain data namespace", () => {
  const registry = createUniversalDomainRegistry({
    availablePlatformServices: ["uep_trust", "local_journal"]
  });

  registry.registerDomain(makeDomainContract({
    domain_id: "learning",
    data_ownership: { namespaces: ["learning.progress"] }
  }));

  assert.throws(
    () => registry.registerDomain(makeDomainContract({
      domain_id: "assessment",
      data_ownership: { namespaces: ["learning.progress"] }
    })),
    /DATA_OWNERSHIP_CONFLICT/
  );

  assert.equal(
    registry.assertNamespaceOwnership({ domain_id: "learning", namespace: "learning.progress" }),
    true
  );
  assert.throws(
    () => registry.assertNamespaceOwnership({ domain_id: "assessment", namespace: "learning.progress" }),
    /DATA_OWNERSHIP_VIOLATION/
  );
});

test("Phase 37.1 AC6, AC7, AC8, AC9 & AC10: topological startup/shutdown, readiness isolation, and online/offline authority parity", async () => {
  const registry = createUniversalDomainRegistry({
    availablePlatformServices: ["uep_trust", "local_journal"]
  });

  registry.registerDomain(makeDomainContract({
    domain_id: "identity",
    dependencies: { domains: [], platform_services: ["uep_trust"] },
    data_ownership: { namespaces: ["identity.accounts"] }
  }));

  registry.registerDomain(makeDomainContract({
    domain_id: "learning",
    dependencies: { domains: ["identity"], platform_services: ["uep_trust", "local_journal"] },
    data_ownership: { namespaces: ["learning.progress"] }
  }));

  registry.registerDomain(makeDomainContract({
    domain_id: "safeguarding",
    dependencies: { domains: ["identity", "learning"], platform_services: ["uep_trust", "local_journal"] },
    data_ownership: { namespaces: ["safeguarding.custody"] },
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: false, reason: "custody_key_unsealed_pending" }),
      shutdown: async () => ({ stopped: true })
    }
  }));

  const graph = registry.validateDependencyGraph();
  assert.deepEqual(graph.startup_order, ["identity", "learning", "safeguarding"]);
  assert.deepEqual(graph.shutdown_order, ["safeguarding", "learning", "identity"]);

  const readiness = await registry.evaluatePlatformReadiness();
  assert.equal(readiness.ready, false);
  assert.equal(readiness.domains.identity.ready, true);
  assert.equal(readiness.domains.learning.ready, true);
  assert.equal(readiness.domains.safeguarding.ready, false);

  const onlineEnv = registry.resolveExecutionEnvelope({
    domain_id: "learning",
    capability_kind: "commands",
    capability_name: "record_progress",
    execution_mode: EXECUTION_MODES.ONLINE
  });
  const offlineEnv = registry.resolveExecutionEnvelope({
    domain_id: "learning",
    capability_kind: "commands",
    capability_name: "record_progress",
    execution_mode: EXECUTION_MODES.OFFLINE
  });

  assert.equal(onlineEnv.domain_id, offlineEnv.domain_id);
  assert.equal(onlineEnv.contract_version, offlineEnv.contract_version);
  assert.deepEqual(onlineEnv.authority, offlineEnv.authority);
  assert.equal(onlineEnv.authority.requires_uep_authorization, true);
  assert.equal(onlineEnv.authority.can_self_authorize, false);

  assert.throws(
    () => registry.resolveExecutionEnvelope({
      domain_id: "learning",
      capability_kind: "commands",
      capability_name: "undeclared_command",
      execution_mode: EXECUTION_MODES.OFFLINE
    }),
    /UNKNOWN_DOMAIN_CAPABILITY/
  );
});
