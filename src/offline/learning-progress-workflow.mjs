import {
  defineDomainActionContract,
  createContractOfflineWorkflow
} from "./domain-action-contract.mjs";

const ALLOWED_PROGRESS_STATUSES = new Set([
  "in_progress",
  "completed",
  "needs_review"
]);

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

export const learningProgressActionContract = defineDomainActionContract({
  contract_name: "learning_progress_record_v1",
  domain: "learning_and_curriculum",
  operation_type: "lesson.progress.record",
  event_type: "education.lesson.progress_recorded",
  action_id_prefix: "lpa",
  event_id_prefix: "evt-lpa",
  idempotency_key_prefix: "idem-lpa",
  identity_seed_fields: ["learner_ref", "lesson_id"],
  validate_payload(input) {
    const learnerRef = requireNonEmpty(input.learner_ref, "learner_ref");
    const lessonId = requireNonEmpty(input.lesson_id, "lesson_id");
    const status = requireNonEmpty(input.status, "status");

    if (!ALLOWED_PROGRESS_STATUSES.has(status)) {
      throw new TypeError(
        `Unsupported learning progress status: ${status}. Expected one of: in_progress, completed, needs_review.`
      );
    }

    const completionPercent = input.completion_percent;
    if (
      typeof completionPercent !== "number" ||
      !Number.isFinite(completionPercent) ||
      completionPercent < 0 ||
      completionPercent > 100
    ) {
      throw new TypeError("completion_percent must be a number between 0 and 100.");
    }

    return {
      learner_ref: learnerRef,
      lesson_id: lessonId,
      status,
      completion_percent: completionPercent,
      ...(typeof input.notes === "string" && input.notes.trim().length > 0
        ? { notes: input.notes.trim() }
        : {})
    };
  }
});

export function deriveProgressActionIdentity(input) {
  return learningProgressActionContract.deriveIdentity(input);
}

export function createLearningProgressWorkflow({
  journalService,
  synchronizationService
}) {
  const baseWorkflow = createContractOfflineWorkflow({
    contract: learningProgressActionContract,
    journalService,
    synchronizationService
  });

  return Object.freeze({
    contract: learningProgressActionContract,
    recordOfflineProgress: baseWorkflow.recordOfflineAction,
    listInstitutionProgressActions: (localScope, filters) =>
      baseWorkflow.listActions(localScope, filters),
    syncProgressAction: baseWorkflow.syncAction,
    syncInstitutionProgressQueue: baseWorkflow.syncPendingBatch,
    reconcileProgressDisposition: baseWorkflow.reconcileDisposition,
    isTerminalState: baseWorkflow.isTerminalState
  });
}
