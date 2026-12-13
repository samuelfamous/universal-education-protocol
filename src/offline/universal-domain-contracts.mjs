import { defineDomainActionContract } from "./domain-action-contract.mjs";

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

export const assessmentActionContract = defineDomainActionContract({
  contract_name: "assessment_submission_v1",
  domain: "assessment",
  operation_type: "assessment.submission.record",
  event_type: "education.assessment.submission_recorded",
  action_id_prefix: "asm",
  event_id_prefix: "evt-asm",
  idempotency_key_prefix: "idem-asm",
  identity_seed_fields: ["assessment_id", "learner_ref", "attempt_number"],
  validate_payload(input) {
    const assessmentId = requireNonEmpty(input.assessment_id, "assessment_id");
    const learnerRef = requireNonEmpty(input.learner_ref, "learner_ref");
    const attemptNumber = Number(input.attempt_number ?? 1);
    if (!Number.isSafeInteger(attemptNumber) || attemptNumber < 1) {
      throw new TypeError("attempt_number must be a positive integer.");
    }
    const score = Number(input.score ?? 0);
    if (!Number.isFinite(score) || score < 0) {
      throw new TypeError("score must be a non-negative finite number.");
    }
    return {
      assessment_id: assessmentId,
      learner_ref: learnerRef,
      attempt_number: attemptNumber,
      score,
      submitted_offline: true
    };
  }
});

export const teachingLessonPrepContract = defineDomainActionContract({
  contract_name: "teaching_lesson_prep_v1",
  domain: "teaching_and_curriculum",
  operation_type: "teaching.lesson_plan.record",
  event_type: "education.teaching.lesson_plan_recorded",
  action_id_prefix: "tch",
  event_id_prefix: "evt-tch",
  idempotency_key_prefix: "idem-tch",
  identity_seed_fields: ["educator_ref", "lesson_id", "plan_revision"],
  validate_payload(input) {
    const educatorRef = requireNonEmpty(input.educator_ref, "educator_ref");
    const lessonId = requireNonEmpty(input.lesson_id, "lesson_id");
    const planRevision = Number(input.plan_revision ?? 1);
    if (!Number.isSafeInteger(planRevision) || planRevision < 1) {
      throw new TypeError("plan_revision must be a positive integer.");
    }
    const title = requireNonEmpty(input.title, "title");
    return {
      educator_ref: educatorRef,
      lesson_id: lessonId,
      plan_revision: planRevision,
      title
    };
  }
});

export const collaborationActionContract = defineDomainActionContract({
  contract_name: "collaboration_thread_note_v1",
  domain: "collaboration",
  operation_type: "collaboration.note.record",
  event_type: "education.collaboration.note_recorded",
  action_id_prefix: "col",
  event_id_prefix: "evt-col",
  idempotency_key_prefix: "idem-col",
  identity_seed_fields: ["thread_id", "contributor_ref", "note_seq"],
  validate_payload(input) {
    const threadId = requireNonEmpty(input.thread_id, "thread_id");
    const contributorRef = requireNonEmpty(input.contributor_ref, "contributor_ref");
    const noteSeq = Number(input.note_seq ?? 1);
    if (!Number.isSafeInteger(noteSeq) || noteSeq < 1) {
      throw new TypeError("note_seq must be a positive integer.");
    }
    const summary = requireNonEmpty(input.summary, "summary");
    return {
      thread_id: threadId,
      contributor_ref: contributorRef,
      note_seq: noteSeq,
      summary
    };
  }
});

export const familyCommunicationContract = defineDomainActionContract({
  contract_name: "family_communication_notice_v1",
  domain: "family_communication",
  operation_type: "family.notice.record",
  event_type: "education.family.notice_recorded",
  action_id_prefix: "fam",
  event_id_prefix: "evt-fam",
  idempotency_key_prefix: "idem-fam",
  identity_seed_fields: ["guardian_ref", "learner_ref", "notice_ref"],
  validate_payload(input) {
    const guardianRef = requireNonEmpty(input.guardian_ref, "guardian_ref");
    const learnerRef = requireNonEmpty(input.learner_ref, "learner_ref");
    const noticeRef = requireNonEmpty(input.notice_ref, "notice_ref");
    const topic = requireNonEmpty(input.topic, "topic");
    return {
      guardian_ref: guardianRef,
      learner_ref: learnerRef,
      notice_ref: noticeRef,
      topic
    };
  }
});

export const institutionalOperationsContract = defineDomainActionContract({
  contract_name: "institutional_operations_task_v1",
  domain: "institutional_operations",
  operation_type: "operations.task.record",
  event_type: "education.operations.task_recorded",
  action_id_prefix: "ops",
  event_id_prefix: "evt-ops",
  idempotency_key_prefix: "idem-ops",
  identity_seed_fields: ["facility_ref", "task_code", "cycle_ref"],
  validate_payload(input) {
    const facilityRef = requireNonEmpty(input.facility_ref, "facility_ref");
    const taskCode = requireNonEmpty(input.task_code, "task_code");
    const cycleRef = requireNonEmpty(input.cycle_ref, "cycle_ref");
    const statusLabel = requireNonEmpty(input.status_label, "status_label");
    return {
      facility_ref: facilityRef,
      task_code: taskCode,
      cycle_ref: cycleRef,
      status_label: statusLabel
    };
  }
});

export const UNIVERSAL_DOMAIN_CONTRACTS = Object.freeze({
  assessment: assessmentActionContract,
  teaching_and_curriculum: teachingLessonPrepContract,
  collaboration: collaborationActionContract,
  family_communication: familyCommunicationContract,
  institutional_operations: institutionalOperationsContract
});
