import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  createUniversalDomainRegistry,
  createDomainLifecycleManager,
  createDomainDispatcher
} from "../../src/domain/index.mjs";

async function setup() {
  const registry = createUniversalDomainRegistry({ availablePlatformServices: [] });
  registry.registerDomain({
    domain_id: "records",
    contract_version: "1.0.0",
    dependencies: { domains: [], platform_services: [] },
    capabilities: {
      commands: { record_entry: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] } },
      queries: { get_entry: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] } },
      events: { entry_recorded: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] } }
    },
    data_ownership: { namespaces: ["records.entries"] },
    authority: { decision_owner: "institution", policy_scope: "institution.records", requires_uep_authorization: true, can_self_authorize: false },
    execution_modes: [EXECUTION_MODES.ONLINE],
    lifecycle: { initialize: async () => ({}), readiness: async () => ({ ready: true }), shutdown: async () => ({}) },
    health: { check: async () => ({ healthy: true }), critical_for_platform_readiness: false }
  });
  const lifecycleManager = createDomainLifecycleManager({ registry });
  await lifecycleManager.startAll();
  const calls = { provider: 0, handler: 0 };
  const dispatcher = createDomainDispatcher({
    registry,
    lifecycleManager,
    authorizeDispatch: async () => {
      calls.provider += 1;
      return { permitted: true, decision: "PERMIT", evidence_ref: "ev-1" };
    }
  });
  const handler = async () => {
    calls.handler += 1;
    return { data: { ok: true } };
  };
  dispatcher.registerCommandHandler({ domain_id: "records", command_name: "record_entry", handler });
  dispatcher.registerQueryHandler({ domain_id: "records", query_name: "get_entry", handler });
  return { dispatcher, calls };
}

const actor = { actor_ref: "actor:registrar", tenant_id: "t-1", institution_id: "inst-1" };

test("a payload naming another tenant is denied before the provider or handler runs", async () => {
  const { dispatcher, calls } = await setup();
  await assert.rejects(
    () => dispatcher.dispatchCommand({ domain_id: "records", command_name: "record_entry", actor_context: actor, payload: { tenant_id: "t-2", learner_ref: "l-1" } }),
    /UEP_AUTHORIZATION_DENIED: TENANT_SCOPE_MISMATCH/
  );
  await assert.rejects(
    () => dispatcher.dispatchQuery({ domain_id: "records", query_name: "get_entry", actor_context: actor, payload: { tenant_id: "t-2", learner_ref: "l-1" } }),
    /TENANT_SCOPE_MISMATCH/
  );
  assert.deepEqual(calls, { provider: 0, handler: 0 });
});

test("an actor without a tenant context is denied", async () => {
  const { dispatcher, calls } = await setup();
  await assert.rejects(
    () => dispatcher.dispatchCommand({ domain_id: "records", command_name: "record_entry", actor_context: { actor_ref: "a" }, payload: { tenant_id: "t-1", learner_ref: "l-1" } }),
    /TENANT_CONTEXT_REQUIRED/
  );
  assert.equal(calls.provider, 0);
});

test("a payload naming another institution is denied", async () => {
  const { dispatcher, calls } = await setup();
  await assert.rejects(
    () => dispatcher.dispatchCommand({ domain_id: "records", command_name: "record_entry", actor_context: actor, payload: { tenant_id: "t-1", institution_id: "inst-2", learner_ref: "l-1" } }),
    /INSTITUTION_SCOPE_MISMATCH/
  );
  assert.equal(calls.handler, 0);
});

test("an actor without an institution cannot act on institution-scoped payloads", async () => {
  const { dispatcher, calls } = await setup();
  await assert.rejects(
    () => dispatcher.dispatchCommand({ domain_id: "records", command_name: "record_entry", actor_context: { actor_ref: "a", tenant_id: "t-1" }, payload: { tenant_id: "t-1", institution_id: "inst-1", learner_ref: "l-1" } }),
    /INSTITUTION_CONTEXT_REQUIRED/
  );
  assert.equal(calls.handler, 0);
});

test("matching tenant and institution still dispatch through the provider", async () => {
  const { dispatcher, calls } = await setup();
  const res = await dispatcher.dispatchCommand({ domain_id: "records", command_name: "record_entry", actor_context: actor, payload: { tenant_id: "t-1", institution_id: "inst-1", learner_ref: "l-1" } });
  assert.equal(res.status, "EXECUTED");
  assert.deepEqual(calls, { provider: 1, handler: 1 });
});
