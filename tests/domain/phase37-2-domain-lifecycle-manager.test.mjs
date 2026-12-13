import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  createUniversalDomainRegistry,
  DOMAIN_LIFECYCLE_STATE,
  createDomainLifecycleManager
} from "../../src/domain/index.mjs";

function makeDomain(id, deps = [], overrides = {}) {
  return {
    domain_id: id,
    contract_version: "1.0.0",
    dependencies: {
      domains: deps,
      platform_services: ["uep_trust"]
    },
    capabilities: {
      commands: {
        execute_action: { version: "1.0.0", required_fields: ["tenant_id"] }
      }
    },
    data_ownership: {
      namespaces: [`${id}.records`]
    },
    authority: {
      decision_owner: "institution",
      policy_scope: `institution.${id}`,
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

test("Phase 37.2: starts domains in topological dependency order and shuts down in reverse dependency order", async () => {
  const events = [];
  const registry = createUniversalDomainRegistry({ availablePlatformServices: ["uep_trust"] });

  registry.registerDomain(makeDomain("identity", [], {
    lifecycle: {
      initialize: async () => { events.push("init:identity"); },
      readiness: async () => ({ ready: true }),
      shutdown: async () => { events.push("stop:identity"); }
    }
  }));

  registry.registerDomain(makeDomain("learning", ["identity"], {
    lifecycle: {
      initialize: async () => { events.push("init:learning"); },
      readiness: async () => ({ ready: true }),
      shutdown: async () => { events.push("stop:learning"); }
    }
  }));

  registry.registerDomain(makeDomain("assessment", ["learning"], {
    lifecycle: {
      initialize: async () => { events.push("init:assessment"); },
      readiness: async () => ({ ready: true }),
      shutdown: async () => { events.push("stop:assessment"); }
    }
  }));

  const lifecycle = createDomainLifecycleManager({ registry });
  const started = await lifecycle.startAll();
  assert.equal(started.started, true);
  assert.deepEqual(events, ["init:identity", "init:learning", "init:assessment"]);
  assert.equal(lifecycle.getDomainState("assessment").state, DOMAIN_LIFECYCLE_STATE.RUNNING);

  const stopped = await lifecycle.stopAll();
  assert.equal(stopped.stopped, true);
  assert.deepEqual(events, [
    "init:identity",
    "init:learning",
    "init:assessment",
    "stop:assessment",
    "stop:learning",
    "stop:identity"
  ]);
  assert.equal(lifecycle.getDomainState("identity").state, DOMAIN_LIFECYCLE_STATE.STOPPED);

  assert.throws(
    () => lifecycle.assertDomainAvailable("learning"),
    /DOMAIN_NOT_RUNNING/
  );
});

test("Phase 37.2: rolls back previously initialized domains in reverse order when a dependent domain fails startup", async () => {
  const events = [];
  const registry = createUniversalDomainRegistry({ availablePlatformServices: ["uep_trust"] });

  registry.registerDomain(makeDomain("identity", [], {
    lifecycle: {
      initialize: async () => { events.push("init:identity"); },
      readiness: async () => ({ ready: true }),
      shutdown: async () => { events.push("stop:identity"); }
    }
  }));

  registry.registerDomain(makeDomain("learning", ["identity"], {
    lifecycle: {
      initialize: async () => { events.push("init:learning"); },
      readiness: async () => ({ ready: true }),
      shutdown: async () => { events.push("stop:learning"); }
    }
  }));

  registry.registerDomain(makeDomain("safeguarding", ["learning"], {
    lifecycle: {
      initialize: async () => {
        events.push("init:safeguarding:fail");
        throw new Error("custody_store_locked");
      },
      readiness: async () => ({ ready: false }),
      shutdown: async () => { events.push("stop:safeguarding"); }
    }
  }));

  const lifecycle = createDomainLifecycleManager({ registry });
  await assert.rejects(() => lifecycle.startAll(), /DOMAIN_STARTUP_FAILED/);

  assert.deepEqual(events, [
    "init:identity",
    "init:learning",
    "init:safeguarding:fail",
    "stop:learning",
    "stop:identity"
  ]);
  assert.equal(lifecycle.getDomainState("safeguarding").state, DOMAIN_LIFECYCLE_STATE.FAILED);
  assert.equal(lifecycle.getDomainState("learning").state, DOMAIN_LIFECYCLE_STATE.STOPPED);
  assert.equal(lifecycle.getDomainState("identity").state, DOMAIN_LIFECYCLE_STATE.STOPPED);
});

test("Phase 37.2: isolates non-critical domain degradation from critical domain readiness failure", async () => {
  let analyticsHealthy = false;
  let safeguardingReady = true;

  const registry = createUniversalDomainRegistry({ availablePlatformServices: ["uep_trust"] });

  registry.registerDomain(makeDomain("analytics", [], {
    health: {
      check: async () => ({ healthy: analyticsHealthy, reason: analyticsHealthy ? null : "lagging_warehouse" }),
      critical_for_platform_readiness: false
    }
  }));

  registry.registerDomain(makeDomain("safeguarding", [], {
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: safeguardingReady, reason: safeguardingReady ? null : "verifier_offline" }),
      shutdown: async () => ({ stopped: true })
    },
    health: {
      check: async () => ({ healthy: true }),
      critical_for_platform_readiness: true
    }
  }));

  const lifecycle = createDomainLifecycleManager({ registry });
  await lifecycle.startAll();

  // 1. Non-critical domain degraded -> platform still ready, status = DEGRADED
  const degradedReport = await lifecycle.evaluateHealthAndReadiness();
  assert.equal(degradedReport.ready, true);
  assert.equal(degradedReport.status, "DEGRADED");
  assert.deepEqual(degradedReport.degraded_domains, ["analytics"]);
  assert.equal(lifecycle.getDomainState("analytics").state, DOMAIN_LIFECYCLE_STATE.DEGRADED);

  // 2. Non-critical domain recovers -> status = HEALTHY
  analyticsHealthy = true;
  const healthyReport = await lifecycle.evaluateHealthAndReadiness();
  assert.equal(healthyReport.ready, true);
  assert.equal(healthyReport.status, "HEALTHY");
  assert.equal(lifecycle.getDomainState("analytics").state, DOMAIN_LIFECYCLE_STATE.RUNNING);

  // 3. Critical domain becomes unready -> platform ready = false, status = UNAVAILABLE
  safeguardingReady = false;
  const unavailableReport = await lifecycle.evaluateHealthAndReadiness();
  assert.equal(unavailableReport.ready, false);
  assert.equal(unavailableReport.status, "UNAVAILABLE");
  assert.deepEqual(unavailableReport.failed_domains, ["safeguarding"]);
});
