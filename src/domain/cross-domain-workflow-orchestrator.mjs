import { randomUUID } from "node:crypto";
import { EXECUTION_MODES } from "./domain-registration-contract.mjs";

export const WORKFLOW_STEP_KIND = Object.freeze({
  COMMAND: "COMMAND",
  QUERY: "QUERY",
  EVENT: "EVENT"
});

export const WORKFLOW_RUN_STATUS = Object.freeze({
  COMPLETED: "COMPLETED",
  COMPENSATED: "COMPENSATED",
  COMPENSATION_FAILED: "COMPENSATION_FAILED",
  ABORTED: "ABORTED",
  // A step's effect is unknown (timeout, transport or handler failure). No
  // compensation or retry is attempted automatically; humans must reconcile.
  REQUIRES_RECONCILIATION: "REQUIRES_RECONCILIATION",
  CANCELLED: "CANCELLED"
});

// Rejections raised before a step's handler runs: the step definitely had no effect.
const DEFINITE_NO_EFFECT_PREFIXES = Object.freeze([
  "UEP_AUTHORIZATION_DENIED",
  "AUTHORITY_BOUNDARY_VIOLATION",
  "UNKNOWN_DOMAIN",
  "UNKNOWN_DOMAIN_CAPABILITY",
  "HANDLER_NOT_REGISTERED",
  "DOMAIN_NOT_RUNNING"
]);

function isDefiniteNoEffect(err) {
  if (err && err.definite_no_effect === true) return true;
  const message = err instanceof Error ? err.message : String(err ?? "");
  return DEFINITE_NO_EFFECT_PREFIXES.some((prefix) => message.startsWith(prefix));
}

class WorkflowStepTimeoutError extends Error {}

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

export function createCrossDomainWorkflowOrchestrator({
  registry,
  lifecycleManager,
  dispatcher,
  nowFn = () => new Date().toISOString()
}) {
  if (!registry || typeof registry.resolveExecutionEnvelope !== "function") {
    throw new TypeError("A valid universal domain registry is required.");
  }
  if (!lifecycleManager || typeof lifecycleManager.assertDomainAvailable !== "function") {
    throw new TypeError("A valid domain lifecycleManager is required.");
  }
  if (
    !dispatcher ||
    typeof dispatcher.dispatchCommand !== "function" ||
    typeof dispatcher.dispatchQuery !== "function" ||
    typeof dispatcher.dispatchEvent !== "function"
  ) {
    throw new TypeError("A valid domain dispatcher is required.");
  }
  if (typeof nowFn !== "function") {
    throw new TypeError("nowFn must be a function.");
  }

  const workflowsById = new Map();
  const runHistory = [];

  function validateWorkflowDefinition(definition) {
    if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
      throw new TypeError("Workflow definition must be a non-null plain object.");
    }
    const workflowId = requireNonEmptyString(definition.workflow_id, "workflow_id");
    if (!Array.isArray(definition.steps) || definition.steps.length === 0) {
      throw new TypeError(`Workflow "${workflowId}" must declare at least one step.`);
    }

    const seenStepIds = new Set();
    const normalizedSteps = definition.steps.map((rawStep, idx) => {
      if (!rawStep || typeof rawStep !== "object" || Array.isArray(rawStep)) {
        throw new TypeError(`Workflow "${workflowId}" steps[${idx}] must be a plain object.`);
      }
      const stepId = requireNonEmptyString(rawStep.step_id, `steps[${idx}].step_id`);
      if (seenStepIds.has(stepId)) {
        throw new Error(`DUPLICATE_WORKFLOW_STEP_ID: Duplicate step_id "${stepId}" in workflow "${workflowId}".`);
      }
      seenStepIds.add(stepId);

      const domainId = requireNonEmptyString(rawStep.domain_id, `steps[${idx}].domain_id`);
      const kind = requireNonEmptyString(rawStep.kind ?? WORKFLOW_STEP_KIND.COMMAND, `steps[${idx}].kind`);
      if (!Object.values(WORKFLOW_STEP_KIND).includes(kind)) {
        throw new TypeError(`Unsupported workflow step kind "${kind}" in step "${stepId}".`);
      }

      const capabilityName = requireNonEmptyString(rawStep.capability_name, `steps[${idx}].capability_name`);
      if (rawStep.build_payload !== undefined && typeof rawStep.build_payload !== "function") {
        throw new TypeError(`steps[${idx}].build_payload must be a function when provided.`);
      }

      let compensation = null;
      if (rawStep.compensation !== undefined && rawStep.compensation !== null) {
        if (typeof rawStep.compensation !== "object" || Array.isArray(rawStep.compensation)) {
          throw new TypeError(`steps[${idx}].compensation must be an object.`);
        }
        const compCommand = requireNonEmptyString(
          rawStep.compensation.command_name,
          `steps[${idx}].compensation.command_name`
        );
        if (
          rawStep.compensation.build_payload !== undefined &&
          typeof rawStep.compensation.build_payload !== "function"
        ) {
          throw new TypeError(`steps[${idx}].compensation.build_payload must be a function when provided.`);
        }
        compensation = Object.freeze({
          command_name: compCommand,
          build_payload: rawStep.compensation.build_payload ?? null
        });
      }

      // Timeouts are never invented: a step only has one when its definition declares it.
      let timeoutMs = null;
      if (rawStep.timeout_ms !== undefined && rawStep.timeout_ms !== null) {
        if (!Number.isInteger(rawStep.timeout_ms) || rawStep.timeout_ms <= 0) {
          throw new TypeError(`steps[${idx}].timeout_ms must be a positive integer when provided.`);
        }
        timeoutMs = rawStep.timeout_ms;
      }

      return Object.freeze({
        step_id: stepId,
        domain_id: domainId,
        kind,
        capability_name: capabilityName,
        build_payload: rawStep.build_payload ?? null,
        compensation,
        timeout_ms: timeoutMs
      });
    });

    return Object.freeze({
      workflow_id: workflowId,
      steps: Object.freeze(normalizedSteps)
    });
  }

  function registerWorkflow(definition) {
    const normalized = validateWorkflowDefinition(definition);
    if (workflowsById.has(normalized.workflow_id)) {
      throw new Error(`DUPLICATE_WORKFLOW_ID: Workflow "${normalized.workflow_id}" is already registered.`);
    }
    workflowsById.set(normalized.workflow_id, normalized);
    return normalized;
  }

  function preflightSteps(steps, executionMode) {
    for (const step of steps) {
      lifecycleManager.assertDomainAvailable(step.domain_id);
      const capabilityKind =
        step.kind === WORKFLOW_STEP_KIND.COMMAND
          ? "commands"
          : step.kind === WORKFLOW_STEP_KIND.QUERY
            ? "queries"
            : "events";
      registry.resolveExecutionEnvelope({
        domain_id: step.domain_id,
        capability_kind: capabilityKind,
        capability_name: step.capability_name,
        execution_mode: executionMode
      });
      if (step.compensation) {
        registry.resolveExecutionEnvelope({
          domain_id: step.domain_id,
          capability_kind: "commands",
          capability_name: step.compensation.command_name,
          execution_mode: executionMode
        });
      }
    }
  }

  async function runCompensations({
    completedEntries,
    executionMode,
    actorContext,
    frozenInput,
    completedOutputs
  }) {
    const compensationResults = [];
    for (let i = completedEntries.length - 1; i >= 0; i -= 1) {
      const entry = completedEntries[i];
      if (!entry.step.compensation) {
        continue;
      }
      try {
        const compPayload = entry.step.compensation.build_payload
          ? await entry.step.compensation.build_payload({
              input: frozenInput,
              step_output: entry.output,
              completed_outputs: deepFreeze({ ...completedOutputs })
            })
          : entry.payload;
        const compOutcome = await dispatcher.dispatchCommand({
          domain_id: entry.step.domain_id,
          command_name: entry.step.compensation.command_name,
          execution_mode: executionMode,
          actor_context: actorContext,
          payload: compPayload
        });
        compensationResults.push(
          Object.freeze({
            step_id: entry.step.step_id,
            domain_id: entry.step.domain_id,
            command_name: entry.step.compensation.command_name,
            compensated: true,
            dispatch_id: compOutcome.dispatch_id,
            error: null
          })
        );
      } catch (err) {
        compensationResults.push(
          Object.freeze({
            step_id: entry.step.step_id,
            domain_id: entry.step.domain_id,
            command_name: entry.step.compensation.command_name,
            compensated: false,
            dispatch_id: null,
            error: err instanceof Error ? err.message : "compensation_failed"
          })
        );
      }
    }
    return Object.freeze(compensationResults);
  }

  async function executeWorkflow({
    workflow_id,
    definition = null,
    execution_mode = EXECUTION_MODES.ONLINE,
    actor_context,
    input = {},
    signal = null
  }) {
    const runId = randomUUID();
    const workflow = definition
      ? validateWorkflowDefinition(definition)
      : workflowsById.get(requireNonEmptyString(workflow_id, "workflow_id"));

    if (!workflow) {
      throw new Error(`UNKNOWN_WORKFLOW: Workflow "${workflow_id}" is not registered.`);
    }
    if (!actor_context || typeof actor_context !== "object" || Array.isArray(actor_context)) {
      throw new Error("UEP_AUTHORIZATION_DENIED: actor_context is required to execute a cross-domain workflow.");
    }

    preflightSteps(workflow.steps, execution_mode);

    const frozenInput = deepFreeze({ ...(input && typeof input === "object" ? input : {}) });
    const completedOutputs = {};
    const completedEntries = [];
    const stepRecords = [];
    const startedAt = nowFn();

    async function finishWithCompensation(step, reason, cancelled = false) {
      const compensations = await runCompensations({
        completedEntries,
        executionMode: execution_mode,
        actorContext: actor_context,
        frozenInput,
        completedOutputs
      });
      const allCompensated = compensations.every((c) => c.compensated);
      const status = !allCompensated
        ? WORKFLOW_RUN_STATUS.COMPENSATION_FAILED
        : cancelled
          ? WORKFLOW_RUN_STATUS.CANCELLED
          : compensations.length === 0
            ? WORKFLOW_RUN_STATUS.ABORTED
            : WORKFLOW_RUN_STATUS.COMPENSATED;
      const record = Object.freeze({
        run_id: runId,
        workflow_id: workflow.workflow_id,
        status,
        execution_mode,
        authoritative_acceptance: false,
        failed_step_id: step ? step.step_id : null,
        failure_reason: reason,
        uncertain_step_id: null,
        steps: Object.freeze(stepRecords),
        compensations,
        started_at: startedAt,
        finished_at: nowFn()
      });
      runHistory.push(record);
      return record;
    }

    function finishRequiringReconciliation(step, reason) {
      const record = Object.freeze({
        run_id: runId,
        workflow_id: workflow.workflow_id,
        status: WORKFLOW_RUN_STATUS.REQUIRES_RECONCILIATION,
        execution_mode,
        authoritative_acceptance: false,
        failed_step_id: step.step_id,
        failure_reason: reason,
        uncertain_step_id: step.step_id,
        reconciliation_required: Object.freeze({
          uncertain_step_id: step.step_id,
          domain_id: step.domain_id,
          capability_name: step.capability_name,
          completed_step_ids: Object.freeze(completedEntries.map((e) => e.step.step_id)),
          automatic_retry: false,
          automatic_compensation: false
        }),
        steps: Object.freeze(stepRecords),
        compensations: Object.freeze([]),
        started_at: startedAt,
        finished_at: nowFn()
      });
      runHistory.push(record);
      return record;
    }

    function withTimeout(step, promise) {
      if (!step.timeout_ms) return promise;
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new WorkflowStepTimeoutError(`WORKFLOW_STEP_TIMEOUT: Step "${step.step_id}" exceeded ${step.timeout_ms}ms; outcome unknown.`)),
          step.timeout_ms
        );
      });
      return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
    }

    for (const step of workflow.steps) {
      if (signal && signal.aborted) {
        return finishWithCompensation(step, "WORKFLOW_CANCELLED: Cancellation requested before step execution.", true);
      }
      let stepPayload;
      try {
        stepPayload = step.build_payload
          ? await step.build_payload({
              input: frozenInput,
              completed_outputs: deepFreeze({ ...completedOutputs })
            })
          : frozenInput;
      } catch (err) {
        // The payload builder runs before dispatch, so the step had no effect.
        const reason = err instanceof Error ? err.message : "payload_builder_failed";
        return finishWithCompensation(step, reason);
      }

      try {
        let outcome;
        if (step.kind === WORKFLOW_STEP_KIND.COMMAND) {
          outcome = await withTimeout(step, dispatcher.dispatchCommand({
            domain_id: step.domain_id,
            command_name: step.capability_name,
            execution_mode,
            actor_context,
            payload: stepPayload
          }));
        } else if (step.kind === WORKFLOW_STEP_KIND.QUERY) {
          outcome = await withTimeout(step, dispatcher.dispatchQuery({
            domain_id: step.domain_id,
            query_name: step.capability_name,
            execution_mode,
            actor_context,
            payload: stepPayload
          }));
        } else {
          outcome = await withTimeout(step, dispatcher.dispatchEvent({
            domain_id: step.domain_id,
            event_name: step.capability_name,
            execution_mode,
            actor_context,
            payload: stepPayload
          }));
        }

        const stepOutput = outcome.data ?? outcome.published_outcome ?? outcome.handler_outcome ?? null;
        completedOutputs[step.step_id] = stepOutput;
        completedEntries.push({
          step,
          payload: stepPayload,
          output: stepOutput
        });
        stepRecords.push(
          Object.freeze({
            step_id: step.step_id,
            domain_id: step.domain_id,
            kind: step.kind,
            capability_name: step.capability_name,
            dispatch_id: outcome.dispatch_id,
            authorization_evidence_ref: outcome.authorization_evidence_ref,
            authoritative_acceptance: Boolean(outcome.authoritative_acceptance),
            output: stepOutput
          })
        );
      } catch (err) {
        const reason = err instanceof Error ? err.message : "workflow_step_failed";
        // Only a rejection known to happen before the handler runs is treated as
        // "no effect". Anything else (timeout, transport, handler failure) leaves the
        // step's outcome unknown: no blind retry, no automatic compensation.
        if (!isDefiniteNoEffect(err)) {
          return finishRequiringReconciliation(step, reason);
        }
        return finishWithCompensation(step, reason);
      }
    }

    const commandSteps = stepRecords.filter((s) => s.kind === WORKFLOW_STEP_KIND.COMMAND);
    const authoritativeAcceptance =
      execution_mode === EXECUTION_MODES.ONLINE &&
      commandSteps.length > 0 &&
      commandSteps.every((s) => s.authoritative_acceptance === true);

    const completedRecord = Object.freeze({
      run_id: runId,
      workflow_id: workflow.workflow_id,
      status: WORKFLOW_RUN_STATUS.COMPLETED,
      execution_mode,
      authoritative_acceptance: authoritativeAcceptance,
      failed_step_id: null,
      failure_reason: null,
      uncertain_step_id: null,
      steps: Object.freeze(stepRecords),
      outputs: deepFreeze(completedOutputs),
      compensations: Object.freeze([]),
      started_at: startedAt,
      finished_at: nowFn()
    });
    runHistory.push(completedRecord);
    return completedRecord;
  }

  function getRunHistory() {
    return Object.freeze(runHistory.slice());
  }

  return Object.freeze({
    registerWorkflow,
    executeWorkflow,
    getRunHistory
  });
}
