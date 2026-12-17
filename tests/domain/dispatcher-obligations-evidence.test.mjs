import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  createUniversalDomainRegistry,
  createDomainLifecycleManager,
  createDomainDispatcher
} from "../../src/domain/index.mjs";

// Item 71: the domain dispatcher had the same two gaps items 59 and 70 closed in
// the shared authorization service. It dropped obligations attached to a
// PERMIT and accepted a PERMIT with no decision evidence.

async function setup(decision, options = {}) {
  const registry = createUniversalDomainRegistry({ availablePlatformServices: [] });
  registry.registerDomain({
    domain_id: "records",
    contract_version: "1.0.0",
    dependencies: { domains: [], platform_services: [] },
    capabilities: {
      commands: { record_entry: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] } },
      queries: {},
      events: {}
    },
    data_ownership: { namespaces: ["records.entries"] },
    authority: { decision_owner: "institution", policy_scope: "institution.records", requires_uep_authorization: true, can_self_authorize: false },
    execution_modes: [EXECUTION_MODES.ONLINE],
    lifecycle: { initialize: async () => ({}), readiness: async () => ({ ready: true }), shutdown: async () => ({}) },
    health: { check: async () => ({ healthy: true }), critical_for_platform_readiness: false }
  });
  const lifecycleManager = createDomainLifecycleManager({ registry });
  await lifecycleManager.startAll();
  const calls = { handler: 0 };
  const dispatcher = createDomainDispatcher({ registry, lifecycleManager, authorizeDispatch: async () => decision, ...options });
  dispatcher.registerCommandHandler({ domain_id: "records", command_name: "record_entry", handler: async () => { calls.handler += 1; return { data: { ok: true } }; } });
  return { dispatcher, calls };
}

const actor = { actor_ref: "actor:registrar", tenant_id: "t-1", institution_id: "inst-1" };
const run = (dispatcher) => dispatcher.dispatchCommand({ domain_id: "records", command_name: "record_entry", actor_context: actor, payload: { tenant_id: "t-1", institution_id: "inst-1", learner_ref: "l-1" } });
const permitWithObligations = { permitted: true, decision: "PERMIT", evidence_ref: "ev-1", obligations: [{ type: "NOTIFY_GUARDIAN" }] };

test("a PERMIT with obligations does not run the handler without a verifier", async () => {
  const { dispatcher, calls } = await setup(permitWithObligations, { requireDecisionEvidence: false });
  await assert.rejects(run(dispatcher), /OBLIGATION_VERIFIER_UNAVAILABLE/);
  assert.equal(calls.handler, 0);
});

test("a PERMIT with obligations does not run when the verifier fails or says no", async () => {
  for (const verifyObligations of [async () => ({ satisfied: false, verified: true }), async () => { throw new Error("down"); }]) {
    const { dispatcher, calls } = await setup(permitWithObligations, { verifyObligations, requireDecisionEvidence: false });
    await assert.rejects(run(dispatcher), /OBLIGATION_VERIFICATION_FAILED/);
    assert.equal(calls.handler, 0);
  }
});

test("satisfied obligations let the handler run", async () => {
  const { dispatcher, calls } = await setup(permitWithObligations, { verifyObligations: async () => ({ satisfied: true, verified: true }) });
  assert.equal((await run(dispatcher)).status, "EXECUTED");
  assert.equal(calls.handler, 1);
});

test("when decision evidence is required, a PERMIT without it does not run", async () => {
  const { dispatcher, calls } = await setup({ permitted: true, decision: "PERMIT" }, { requireDecisionEvidence: true });
  await assert.rejects(run(dispatcher), /DECISION_EVIDENCE_MISSING/);
  assert.equal(calls.handler, 0);
});
