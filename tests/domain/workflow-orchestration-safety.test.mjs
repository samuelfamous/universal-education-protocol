import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKFLOW_RUN_STATUS,
  createCrossDomainWorkflowOrchestrator,
} from "../../src/domain/index.mjs";

// Minimal stubs: the orchestrator's safety behavior is independent of the domain runtime.
function harness(behaviors = {}) {
  const log = [];
  const dispatch = async (name, request) => {
    log.push(name);
    const behavior = behaviors[name];
    if (typeof behavior === "function") return behavior(request);
    return { dispatch_id: `d-${name}`, authoritative_acceptance: true, data: { ok: name } };
  };
  const orchestrator = createCrossDomainWorkflowOrchestrator({
    registry: { resolveExecutionEnvelope: () => ({}) },
    lifecycleManager: { assertDomainAvailable: () => "RUNNING" },
    dispatcher: {
      dispatchCommand: (r) => dispatch(r.command_name, r),
      dispatchQuery: (r) => dispatch(r.query_name, r),
      dispatchEvent: (r) => dispatch(r.event_name, r),
    },
  });
  return { orchestrator, log };
}

const actor = { actor_ref: "actor:1", tenant_id: "t", institution_id: "i" };

function definition(extra = {}) {
  return {
    workflow_id: "wf-enrol",
    steps: [
      { step_id: "s1", domain_id: "learning", capability_name: "complete_unit", compensation: { command_name: "revert_unit" } },
      { step_id: "s2", domain_id: "assessment", capability_name: "unlock_exam", compensation: { command_name: "revoke_unlock" }, ...extra },
    ],
  };
}

test("a step whose outcome is unknown requires reconciliation: no retry and no automatic compensation", async () => {
  const { orchestrator, log } = harness({
    unlock_exam: async () => { throw new Error("ECONNRESET: socket hang up"); },
  });
  const run = await orchestrator.executeWorkflow({ definition: definition(), actor_context: actor });
  assert.equal(run.status, WORKFLOW_RUN_STATUS.REQUIRES_RECONCILIATION);
  assert.equal(run.authoritative_acceptance, false);
  assert.equal(run.uncertain_step_id, "s2");
  assert.deepEqual([...run.reconciliation_required.completed_step_ids], ["s1"]);
  assert.equal(run.reconciliation_required.automatic_retry, false);
  assert.equal(run.compensations.length, 0);
  assert.deepEqual(log, ["complete_unit", "unlock_exam"]);
});

test("a declared step timeout yields reconciliation, never completion", async () => {
  const { orchestrator, log } = harness({
    unlock_exam: () => new Promise(() => {}),
  });
  const run = await orchestrator.executeWorkflow({ definition: definition({ timeout_ms: 20 }), actor_context: actor });
  assert.equal(run.status, WORKFLOW_RUN_STATUS.REQUIRES_RECONCILIATION);
  assert.match(run.failure_reason, /WORKFLOW_STEP_TIMEOUT/);
  assert.equal(log.filter((n) => n === "unlock_exam").length, 1);
  assert.equal(log.includes("revert_unit"), false);
});

test("timeouts are never invented and must be valid when declared", async () => {
  const { orchestrator } = harness();
  for (const bad of [0, -5, 1.5, "100"]) {
    await assert.rejects(
      () => orchestrator.executeWorkflow({ definition: definition({ timeout_ms: bad }), actor_context: actor }),
      /timeout_ms must be a positive integer/
    );
  }
  const run = await orchestrator.executeWorkflow({ definition: definition(), actor_context: actor });
  assert.equal(run.status, WORKFLOW_RUN_STATUS.COMPLETED);
});

test("a rejection before the handler runs is definite and still compensates completed steps", async () => {
  const { orchestrator, log } = harness({
    unlock_exam: async () => { throw new Error("UEP_AUTHORIZATION_DENIED: denied"); },
  });
  const run = await orchestrator.executeWorkflow({ definition: definition(), actor_context: actor });
  assert.equal(run.status, WORKFLOW_RUN_STATUS.COMPENSATED);
  assert.deepEqual(log, ["complete_unit", "unlock_exam", "revert_unit"]);

  const marked = harness({
    unlock_exam: async () => { const e = new Error("LAB_SAFETY_CLEARANCE_REQUIRED"); e.definite_no_effect = true; throw e; },
  });
  const run2 = await marked.orchestrator.executeWorkflow({ definition: definition(), actor_context: actor });
  assert.equal(run2.status, WORKFLOW_RUN_STATUS.COMPENSATED);
});

test("cancellation stops before the next step and compensates completed work", async () => {
  const controller = new AbortController();
  const { orchestrator, log } = harness({
    complete_unit: async () => {
      controller.abort();
      return { dispatch_id: "d1", authoritative_acceptance: true, data: {} };
    },
  });
  const run = await orchestrator.executeWorkflow({ definition: definition(), actor_context: actor, signal: controller.signal });
  assert.equal(run.status, WORKFLOW_RUN_STATUS.CANCELLED);
  assert.equal(run.authoritative_acceptance, false);
  assert.deepEqual(log, ["complete_unit", "revert_unit"]);
});

test("a failing compensation payload builder is recorded, not lost", async () => {
  const { orchestrator } = harness({
    unlock_exam: async () => { throw new Error("UEP_AUTHORIZATION_DENIED: denied"); },
  });
  const def = definition();
  def.steps[0].compensation = { command_name: "revert_unit", build_payload: () => { throw new Error("cannot build"); } };
  const run = await orchestrator.executeWorkflow({ definition: def, actor_context: actor });
  assert.equal(run.status, WORKFLOW_RUN_STATUS.COMPENSATION_FAILED);
  assert.equal(run.compensations[0].compensated, false);
  assert.match(run.compensations[0].error, /cannot build/);
  assert.ok(orchestrator.getRunHistory().some((r) => r.run_id === run.run_id));
});
