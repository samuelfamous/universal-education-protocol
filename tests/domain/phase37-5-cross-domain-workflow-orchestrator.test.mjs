import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  createUniversalDomainRegistry,
  createDomainLifecycleManager,
  createDomainDispatcher,
  WORKFLOW_STEP_KIND,
  WORKFLOW_RUN_STATUS,
  createCrossDomainWorkflowOrchestrator
} from "../../src/domain/index.mjs";

function setupMultiDomainRuntime({ allowSafeguarding = true } = {}) {
  const registry = createUniversalDomainRegistry({
    availablePlatformServices: ["uep_trust", "local_journal"]
  });

  registry.registerDomain({
    domain_id: "learning",
    contract_version: "1.0.0",
    dependencies: { domains: [], platform_services: ["uep_trust", "local_journal"] },
    capabilities: {
      commands: {
        complete_unit: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "unit_id"] },
        revert_unit: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "unit_id"] }
      }
    },
    data_ownership: { namespaces: ["learning.units"] },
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
    health: { check: async () => ({ healthy: true }), critical_for_platform_readiness: true }
  });

  registry.registerDomain({
    domain_id: "assessment",
    contract_version: "1.0.0",
    dependencies: { domains: ["learning"], platform_services: ["uep_trust", "local_journal"] },
    capabilities: {
      commands: {
        unlock_exam: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "exam_id"] },
        revoke_exam_unlock: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "exam_id"] }
      }
    },
    data_ownership: { namespaces: ["assessment.eligibility"] },
    authority: {
      decision_owner: "institution",
      policy_scope: "institution.assessment",
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: true }),
      shutdown: async () => ({ stopped: true })
    },
    health: { check: async () => ({ healthy: true }), critical_for_platform_readiness: true }
  });

  registry.registerDomain({
    domain_id: "safeguarding",
    contract_version: "1.0.0",
    dependencies: { domains: [], platform_services: ["uep_trust", "local_journal"] },
    capabilities: {
      events: {
        exam_eligibility_granted: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "exam_id"] }
      }
    },
    data_ownership: { namespaces: ["safeguarding.audit"] },
    authority: {
      decision_owner: "institution",
      policy_scope: "institution.safeguarding",
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: true }),
      shutdown: async () => ({ stopped: true })
    },
    health: { check: async () => ({ healthy: true }), critical_for_platform_readiness: true }
  });

  const lifecycleManager = createDomainLifecycleManager({ registry });
  const executionLog = [];

  const dispatcher = createDomainDispatcher({
    registry,
    lifecycleManager,
    authorizeDispatch: async ({ domain_id, capability_name }) => {
      if (domain_id === "safeguarding" && !allowSafeguarding) {
        return { permitted: false, decision: "DENY", reason: "safeguarding_hold_active" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `ev-${domain_id}-${capability_name}`
      };
    }
  });

  dispatcher.registerCommandHandler({
    domain_id: "learning",
    command_name: "complete_unit",
    handler: async ({ payload }) => {
      executionLog.push(`learning.complete_unit:${payload.unit_id}`);
      return { authoritative_acceptance: true, data: { exam_id: `exam-${payload.unit_id}` } };
    }
  });

  dispatcher.registerCommandHandler({
    domain_id: "learning",
    command_name: "revert_unit",
    handler: async ({ payload }) => {
      executionLog.push(`learning.revert_unit:${payload.unit_id}`);
      return { authoritative_acceptance: true, data: { reverted: true } };
    }
  });

  dispatcher.registerCommandHandler({
    domain_id: "assessment",
    command_name: "unlock_exam",
    handler: async ({ payload }) => {
      executionLog.push(`assessment.unlock_exam:${payload.exam_id}`);
      return { authoritative_acceptance: true, data: { unlocked: true, exam_id: payload.exam_id } };
    }
  });

  dispatcher.registerCommandHandler({
    domain_id: "assessment",
    command_name: "revoke_exam_unlock",
    handler: async ({ payload }) => {
      executionLog.push(`assessment.revoke_exam_unlock:${payload.exam_id}`);
      return { authoritative_acceptance: true, data: { revoked: true } };
    }
  });

  dispatcher.registerEventHandler({
    domain_id: "safeguarding",
    event_name: "exam_eligibility_granted",
    handler: async ({ payload }) => {
      executionLog.push(`safeguarding.exam_eligibility_granted:${payload.exam_id}`);
      return { logged: true };
    }
  });

  const orchestrator = createCrossDomainWorkflowOrchestrator({
    registry,
    lifecycleManager,
    dispatcher
  });

  orchestrator.registerWorkflow({
    workflow_id: "unit_completion_to_exam_unlock",
    steps: [
      {
        step_id: "step_complete_unit",
        domain_id: "learning",
        kind: WORKFLOW_STEP_KIND.COMMAND,
        capability_name: "complete_unit",
        build_payload: ({ input }) => ({
          tenant_id: input.tenant_id,
          learner_ref: input.learner_ref,
          unit_id: input.unit_id
        }),
        compensation: {
          command_name: "revert_unit",
          build_payload: ({ input }) => ({
            tenant_id: input.tenant_id,
            learner_ref: input.learner_ref,
            unit_id: input.unit_id
          })
        }
      },
      {
        step_id: "step_unlock_exam",
        domain_id: "assessment",
        kind: WORKFLOW_STEP_KIND.COMMAND,
        capability_name: "unlock_exam",
        build_payload: ({ input, completed_outputs }) => ({
          tenant_id: input.tenant_id,
          learner_ref: input.learner_ref,
          exam_id: completed_outputs.step_complete_unit.exam_id
        }),
        compensation: {
          command_name: "revoke_exam_unlock",
          build_payload: ({ input, step_output }) => ({
            tenant_id: input.tenant_id,
            learner_ref: input.learner_ref,
            exam_id: step_output.exam_id
          })
        }
      },
      {
        step_id: "step_notify_safeguarding",
        domain_id: "safeguarding",
        kind: WORKFLOW_STEP_KIND.EVENT,
        capability_name: "exam_eligibility_granted",
        build_payload: ({ input, completed_outputs }) => ({
          tenant_id: input.tenant_id,
          learner_ref: input.learner_ref,
          exam_id: completed_outputs.step_unlock_exam.exam_id
        })
      }
    ]
  });

  return { lifecycleManager, orchestrator, executionLog };
}

test("Phase 37.5: executes cross-domain workflow steps in sequence with output chaining and mode honesty", async () => {
  const { lifecycleManager, orchestrator, executionLog } = setupMultiDomainRuntime({ allowSafeguarding: true });
  await lifecycleManager.startAll();

  const actor = { actor_ref: "actor:educator-01", tenant_id: "tenant-ng-01" };
  const input = { tenant_id: "tenant-ng-01", learner_ref: "learner-42", unit_id: "bio-101" };

  // Online execution -> authoritative_acceptance = true
  const onlineRun = await orchestrator.executeWorkflow({
    workflow_id: "unit_completion_to_exam_unlock",
    execution_mode: EXECUTION_MODES.ONLINE,
    actor_context: actor,
    input
  });

  assert.equal(onlineRun.status, WORKFLOW_RUN_STATUS.COMPLETED);
  assert.equal(onlineRun.authoritative_acceptance, true);
  assert.deepEqual(executionLog, [
    "learning.complete_unit:bio-101",
    "assessment.unlock_exam:exam-bio-101",
    "safeguarding.exam_eligibility_granted:exam-bio-101"
  ]);

  // Offline execution -> authoritative_acceptance = false
  const offlineRun = await orchestrator.executeWorkflow({
    workflow_id: "unit_completion_to_exam_unlock",
    execution_mode: EXECUTION_MODES.OFFLINE,
    actor_context: actor,
    input
  });

  assert.equal(offlineRun.status, WORKFLOW_RUN_STATUS.COMPLETED);
  assert.equal(offlineRun.authoritative_acceptance, false);
});

test("Phase 37.5: triggers reverse-order compensating rollback when a downstream step fails UEP authorization", async () => {
  const { lifecycleManager, orchestrator, executionLog } = setupMultiDomainRuntime({ allowSafeguarding: false });
  await lifecycleManager.startAll();

  const run = await orchestrator.executeWorkflow({
    workflow_id: "unit_completion_to_exam_unlock",
    execution_mode: EXECUTION_MODES.ONLINE,
    actor_context: { actor_ref: "actor:educator-01", tenant_id: "tenant-ng-01" },
    input: { tenant_id: "tenant-ng-01", learner_ref: "learner-42", unit_id: "chem-201" }
  });

  assert.equal(run.status, WORKFLOW_RUN_STATUS.COMPENSATED);
  assert.equal(run.authoritative_acceptance, false);
  assert.equal(run.failed_step_id, "step_notify_safeguarding");
  assert.match(run.failure_reason, /UEP_AUTHORIZATION_DENIED/);

  assert.deepEqual(executionLog, [
    "learning.complete_unit:chem-201",
    "assessment.unlock_exam:exam-chem-201",
    "assessment.revoke_exam_unlock:exam-chem-201",
    "learning.revert_unit:chem-201"
  ]);
  assert.equal(run.compensations.length, 2);
  assert.equal(run.compensations[0].step_id, "step_unlock_exam");
  assert.equal(run.compensations[1].step_id, "step_complete_unit");
});
