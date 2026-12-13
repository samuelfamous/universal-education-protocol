import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  createUniversalDomainRegistry,
  createDomainLifecycleManager,
  createDomainDispatcher
} from "../../src/domain/index.mjs";

function setupLearningDomain() {
  const registry = createUniversalDomainRegistry({
    availablePlatformServices: ["uep_trust", "local_journal"]
  });

  registry.registerDomain({
    domain_id: "learning",
    contract_version: "1.0.0",
    dependencies: {
      domains: [],
      platform_services: ["uep_trust", "local_journal"]
    },
    capabilities: {
      commands: {
        record_progress: {
          version: "1.0.0",
          required_fields: ["tenant_id", "learner_ref", "module_id"]
        }
      },
      queries: {
        get_mastery: {
          version: "1.0.0",
          required_fields: ["tenant_id", "learner_ref"]
        }
      },
      events: {
        progress_recorded: {
          version: "1.0.0",
          required_fields: ["tenant_id", "learner_ref", "module_id"]
        }
      }
    },
    data_ownership: {
      namespaces: ["learning.progress"]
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
    }
  });

  const lifecycleManager = createDomainLifecycleManager({ registry });
  return { registry, lifecycleManager };
}

test("Phase 37.3: enforces required fields and fail-closed UEP authorization before running handlers", async () => {
  const { registry, lifecycleManager } = setupLearningDomain();
  await lifecycleManager.startAll();

  let handlerInvoked = false;
  let allowPolicy = false;

  const dispatcher = createDomainDispatcher({
    registry,
    lifecycleManager,
    authorizeDispatch: async ({ domain_id, policy_scope, actor_context }) => {
      assert.equal(domain_id, "learning");
      assert.equal(policy_scope, "institution.learning");
      if (!allowPolicy || actor_context.actor_ref !== "actor:teacher-01") {
        return { permitted: false, decision: "DENY", reason: "policy_denied" };
      }
      return { permitted: true, decision: "PERMIT", evidence_ref: "uep-ev-373" };
    }
  });

  dispatcher.registerCommandHandler({
    domain_id: "learning",
    command_name: "record_progress",
    handler: async ({ payload, context }) => {
      handlerInvoked = true;
      context.assertOwnedNamespace("learning.progress");
      return {
        authoritative_acceptance: true,
        data: { recorded: true, learner_ref: payload.learner_ref }
      };
    }
  });

  // 1. Missing required field fails before authorization/execution
  await assert.rejects(
    () =>
      dispatcher.dispatchCommand({
        domain_id: "learning",
        command_name: "record_progress",
        execution_mode: EXECUTION_MODES.ONLINE,
        actor_context: { actor_ref: "actor:teacher-01", tenant_id: "t-01" },
        payload: { tenant_id: "t-01", learner_ref: "learner-01" }
      }),
    /MISSING_REQUIRED_FIELDS/
  );
  assert.equal(handlerInvoked, false);

  // 2. Denied UEP authorization fails closed without invoking handler
  await assert.rejects(
    () =>
      dispatcher.dispatchCommand({
        domain_id: "learning",
        command_name: "record_progress",
        execution_mode: EXECUTION_MODES.ONLINE,
        actor_context: { actor_ref: "actor:teacher-01", tenant_id: "t-01" },
        payload: { tenant_id: "t-01", learner_ref: "learner-01", module_id: "mod-1" }
      }),
    /UEP_AUTHORIZATION_DENIED/
  );
  assert.equal(handlerInvoked, false);

  // 3. Permitted UEP authorization executes handler with bound evidence
  allowPolicy = true;
  const onlineRes = await dispatcher.dispatchCommand({
    domain_id: "learning",
    command_name: "record_progress",
    execution_mode: EXECUTION_MODES.ONLINE,
    actor_context: { actor_ref: "actor:teacher-01", tenant_id: "t-01" },
    payload: { tenant_id: "t-01", learner_ref: "learner-01", module_id: "mod-1" }
  });
  assert.equal(handlerInvoked, true);
  assert.equal(onlineRes.status, "EXECUTED");
  assert.equal(onlineRes.authoritative_acceptance, true);
  assert.equal(onlineRes.authorization_evidence_ref, "uep-ev-373");
});

test("Phase 37.3: preserves online/offline parity while keeping offline commands provisional", async () => {
  const { registry, lifecycleManager } = setupLearningDomain();
  await lifecycleManager.startAll();

  const publishedEvents = [];
  const store = new Map();

  const dispatcher = createDomainDispatcher({
    registry,
    lifecycleManager,
    authorizeDispatch: async () => ({
      permitted: true,
      decision: "PERMIT",
      evidence_ref: "uep-ev-offline-01"
    }),
    publishDomainEvent: async (evt) => {
      publishedEvents.push(evt);
      return { queued: true };
    }
  });

  dispatcher.registerCommandHandler({
    domain_id: "learning",
    command_name: "record_progress",
    handler: async ({ payload }) => {
      store.set(payload.learner_ref, payload.module_id);
      // Even if a handler returns authoritative_acceptance: true, OFFLINE mode must downgrade it to false
      return { authoritative_acceptance: true, data: { module_id: payload.module_id } };
    }
  });

  dispatcher.registerQueryHandler({
    domain_id: "learning",
    query_name: "get_mastery",
    handler: async ({ payload }) => ({
      learner_ref: payload.learner_ref,
      latest_module: store.get(payload.learner_ref) ?? null
    })
  });

  const actor = { actor_ref: "actor:teacher-01", tenant_id: "t-01" };

  const offlineCmd = await dispatcher.dispatchCommand({
    domain_id: "learning",
    command_name: "record_progress",
    execution_mode: EXECUTION_MODES.OFFLINE,
    actor_context: actor,
    payload: { tenant_id: "t-01", learner_ref: "learner-99", module_id: "algebra-1" }
  });
  assert.equal(offlineCmd.execution_mode, EXECUTION_MODES.OFFLINE);
  assert.equal(offlineCmd.authoritative_acceptance, false);

  const queryRes = await dispatcher.dispatchQuery({
    domain_id: "learning",
    query_name: "get_mastery",
    execution_mode: EXECUTION_MODES.OFFLINE,
    actor_context: actor,
    payload: { tenant_id: "t-01", learner_ref: "learner-99" }
  });
  assert.equal(queryRes.data.latest_module, "algebra-1");

  const eventRes = await dispatcher.dispatchEvent({
    domain_id: "learning",
    event_name: "progress_recorded",
    execution_mode: EXECUTION_MODES.OFFLINE,
    actor_context: actor,
    payload: { tenant_id: "t-01", learner_ref: "learner-99", module_id: "algebra-1" }
  });
  assert.equal(eventRes.status, "PUBLISHED");
  assert.equal(publishedEvents.length, 1);
  assert.equal(publishedEvents[0].authority.policy_scope, "institution.learning");
  assert.equal(dispatcher.getDispatchHistory().length, 3);
});
