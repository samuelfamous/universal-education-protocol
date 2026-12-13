export const DOMAIN_LIFECYCLE_STATE = Object.freeze({
  REGISTERED: "REGISTERED",
  INITIALIZING: "INITIALIZING",
  RUNNING: "RUNNING",
  DEGRADED: "DEGRADED",
  FAILED: "FAILED",
  STOPPING: "STOPPING",
  STOPPED: "STOPPED"
});

export function createDomainLifecycleManager({ registry, nowFn = () => new Date().toISOString() }) {
  if (!registry || typeof registry.validateDependencyGraph !== "function" || typeof registry.getDomain !== "function") {
    throw new TypeError("A valid universal domain registry is required.");
  }
  if (typeof nowFn !== "function") {
    throw new TypeError("nowFn must be a function.");
  }

  const runtimeStateByDomain = new Map();
  const auditTrail = [];

  function recordTransition(domainId, fromState, toState, reason = null) {
    const entry = Object.freeze({
      domain_id: domainId,
      from_state: fromState,
      to_state: toState,
      reason,
      occurred_at: nowFn()
    });
    auditTrail.push(entry);
    return entry;
  }

  function ensureDomainEntry(domainId) {
    if (!runtimeStateByDomain.has(domainId)) {
      runtimeStateByDomain.set(domainId, {
        domain_id: domainId,
        state: DOMAIN_LIFECYCLE_STATE.REGISTERED,
        last_error: null,
        health_reason: null,
        started_at: null,
        stopped_at: null
      });
    }
    return runtimeStateByDomain.get(domainId);
  }

  async function stopInitializedDomains(domainIdsInReverseOrder, context = {}) {
    const shutdownResults = [];
    for (const domainId of domainIdsInReverseOrder) {
      const contract = registry.getDomain(domainId);
      const entry = ensureDomainEntry(domainId);
      if (
        entry.state !== DOMAIN_LIFECYCLE_STATE.RUNNING &&
        entry.state !== DOMAIN_LIFECYCLE_STATE.DEGRADED &&
        entry.state !== DOMAIN_LIFECYCLE_STATE.FAILED
      ) {
        continue;
      }

      const prevState = entry.state;
      entry.state = DOMAIN_LIFECYCLE_STATE.STOPPING;
      recordTransition(domainId, prevState, DOMAIN_LIFECYCLE_STATE.STOPPING);

      try {
        await contract.lifecycle.shutdown(context);
        entry.state = DOMAIN_LIFECYCLE_STATE.STOPPED;
        entry.stopped_at = nowFn();
        recordTransition(domainId, DOMAIN_LIFECYCLE_STATE.STOPPING, DOMAIN_LIFECYCLE_STATE.STOPPED);
        shutdownResults.push({ domain_id: domainId, stopped: true, error: null });
      } catch (err) {
        const message = err instanceof Error ? err.message : "shutdown_failed";
        entry.state = DOMAIN_LIFECYCLE_STATE.FAILED;
        entry.last_error = message;
        recordTransition(domainId, DOMAIN_LIFECYCLE_STATE.STOPPING, DOMAIN_LIFECYCLE_STATE.FAILED, message);
        shutdownResults.push({ domain_id: domainId, stopped: false, error: message });
      }
    }
    return shutdownResults;
  }

  async function startAll(context = {}) {
    const plan = registry.validateDependencyGraph();
    const initializedInOrder = [];

    for (const domainId of plan.startup_order) {
      const contract = registry.getDomain(domainId);
      const entry = ensureDomainEntry(domainId);

      if (entry.state === DOMAIN_LIFECYCLE_STATE.RUNNING || entry.state === DOMAIN_LIFECYCLE_STATE.DEGRADED) {
        initializedInOrder.push(domainId);
        continue;
      }

      const prevState = entry.state;
      entry.state = DOMAIN_LIFECYCLE_STATE.INITIALIZING;
      entry.last_error = null;
      recordTransition(domainId, prevState, DOMAIN_LIFECYCLE_STATE.INITIALIZING);

      try {
        const initOutcome = await contract.lifecycle.initialize(context);
        if (initOutcome && initOutcome.initialized === false) {
          throw new Error(initOutcome.reason ?? `Domain "${domainId}" initialize() returned initialized=false.`);
        }
        entry.state = DOMAIN_LIFECYCLE_STATE.RUNNING;
        entry.started_at = nowFn();
        recordTransition(domainId, DOMAIN_LIFECYCLE_STATE.INITIALIZING, DOMAIN_LIFECYCLE_STATE.RUNNING);
        initializedInOrder.push(domainId);
      } catch (err) {
        const message = err instanceof Error ? err.message : "initialize_failed";
        entry.state = DOMAIN_LIFECYCLE_STATE.FAILED;
        entry.last_error = message;
        recordTransition(domainId, DOMAIN_LIFECYCLE_STATE.INITIALIZING, DOMAIN_LIFECYCLE_STATE.FAILED, message);

        // Roll back previously started domains in reverse dependency order
        const rollbackOrder = initializedInOrder.slice().reverse();
        await stopInitializedDomains(rollbackOrder, context);
        throw new Error(`DOMAIN_STARTUP_FAILED: Domain "${domainId}" failed to initialize: ${message}`);
      }
    }

    return Object.freeze({
      started: true,
      startup_order: plan.startup_order
    });
  }

  async function stopAll(context = {}) {
    const plan = registry.validateDependencyGraph();
    const results = await stopInitializedDomains(plan.shutdown_order, context);
    return Object.freeze({
      stopped: results.every((r) => r.stopped),
      shutdown_order: plan.shutdown_order,
      results: Object.freeze(results)
    });
  }

  async function evaluateHealthAndReadiness(context = {}) {
    const plan = registry.validateDependencyGraph();
    const domains = {};
    const degradedDomains = [];
    const failedDomains = [];
    let platformReady = true;

    for (const domainId of plan.startup_order) {
      const contract = registry.getDomain(domainId);
      const entry = ensureDomainEntry(domainId);
      const isCritical = contract.health.critical_for_platform_readiness;

      if (
        entry.state !== DOMAIN_LIFECYCLE_STATE.RUNNING &&
        entry.state !== DOMAIN_LIFECYCLE_STATE.DEGRADED
      ) {
        if (isCritical) {
          platformReady = false;
          failedDomains.push(domainId);
        } else {
          degradedDomains.push(domainId);
        }
        domains[domainId] = Object.freeze({
          domain_id: domainId,
          state: entry.state,
          ready: false,
          healthy: false,
          critical: isCritical,
          reason: entry.last_error ?? `domain_in_state_${entry.state}`
        });
        continue;
      }

      let healthResult;
      try {
        healthResult = await contract.health.check(context);
      } catch (err) {
        healthResult = { healthy: false, reason: err instanceof Error ? err.message : "health_check_threw" };
      }

      let readinessResult;
      try {
        readinessResult = await contract.lifecycle.readiness(context);
      } catch (err) {
        readinessResult = { ready: false, reason: err instanceof Error ? err.message : "readiness_check_threw" };
      }

      const healthy = Boolean(healthResult && healthResult.healthy === true);
      const ready = Boolean(readinessResult && readinessResult.ready === true);
      const reason = readinessResult?.reason ?? healthResult?.reason ?? null;

      if (healthy && ready) {
        if (entry.state === DOMAIN_LIFECYCLE_STATE.DEGRADED) {
          entry.state = DOMAIN_LIFECYCLE_STATE.RUNNING;
          entry.health_reason = null;
          recordTransition(domainId, DOMAIN_LIFECYCLE_STATE.DEGRADED, DOMAIN_LIFECYCLE_STATE.RUNNING, "recovered");
        }
      } else {
        const prevState = entry.state;
        entry.state = DOMAIN_LIFECYCLE_STATE.DEGRADED;
        entry.health_reason = reason ?? "degraded_or_unready";
        if (prevState !== DOMAIN_LIFECYCLE_STATE.DEGRADED) {
          recordTransition(domainId, prevState, DOMAIN_LIFECYCLE_STATE.DEGRADED, entry.health_reason);
        }
        if (isCritical) {
          platformReady = false;
          failedDomains.push(domainId);
        } else {
          degradedDomains.push(domainId);
        }
      }

      domains[domainId] = Object.freeze({
        domain_id: domainId,
        state: entry.state,
        ready,
        healthy,
        critical: isCritical,
        reason
      });
    }

    const status = !platformReady
      ? "UNAVAILABLE"
      : degradedDomains.length > 0
        ? "DEGRADED"
        : "HEALTHY";

    return Object.freeze({
      status,
      ready: platformReady,
      degraded_domains: Object.freeze(degradedDomains),
      failed_domains: Object.freeze(failedDomains),
      domains: Object.freeze(domains)
    });
  }

  function assertDomainAvailable(domainId) {
    const contract = registry.getDomain(domainId);
    if (!contract) {
      throw new Error(`UNKNOWN_DOMAIN: Domain "${domainId}" is not registered.`);
    }
    const entry = ensureDomainEntry(domainId);
    if (
      entry.state !== DOMAIN_LIFECYCLE_STATE.RUNNING &&
      entry.state !== DOMAIN_LIFECYCLE_STATE.DEGRADED
    ) {
      throw new Error(
        `DOMAIN_NOT_RUNNING: Domain "${domainId}" cannot execute in lifecycle state "${entry.state}".`
      );
    }
    return entry.state;
  }

  function getDomainState(domainId) {
    const entry = ensureDomainEntry(domainId);
    return Object.freeze({ ...entry });
  }

  function getLifecycleHistory() {
    return Object.freeze(auditTrail.slice());
  }

  return Object.freeze({
    startAll,
    stopAll,
    evaluateHealthAndReadiness,
    assertDomainAvailable,
    getDomainState,
    getLifecycleHistory
  });
}
