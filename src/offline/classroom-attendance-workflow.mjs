import {
  defineDomainActionContract,
  createContractOfflineWorkflow
} from "./domain-action-contract.mjs";

export const ALLOWED_ATTENDANCE_STATUSES = Object.freeze([
  "present",
  "absent",
  "late",
  "excused"
]);

const ALLOWED_STATUS_SET = new Set(ALLOWED_ATTENDANCE_STATUSES);

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireSessionDate(value, fieldName = "session_date") {
  const dateText = requireNonEmpty(value, fieldName);
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateText) || Number.isNaN(Date.parse(`${dateText}T00:00:00Z`))) {
    throw new TypeError(`${fieldName} must be a valid YYYY-MM-DD date string.`);
  }
  return dateText;
}

export const classroomAttendanceActionContract = defineDomainActionContract({
  contract_name: "classroom_attendance_record_v1",
  domain: "institutional_operations",
  operation_type: "attendance.record",
  event_type: "education.classroom.attendance_recorded",
  action_id_prefix: "att",
  event_id_prefix: "evt-att",
  idempotency_key_prefix: "idem-att",
  identity_seed_fields: ["session_id", "session_date", "learner_ref"],
  validate_payload(input) {
    const sessionId = requireNonEmpty(input.session_id, "session_id");
    const sessionDate = requireSessionDate(input.session_date, "session_date");
    const learnerRef = requireNonEmpty(input.learner_ref, "learner_ref");
    const attendanceStatus = requireNonEmpty(input.attendance_status, "attendance_status");

    if (!ALLOWED_STATUS_SET.has(attendanceStatus)) {
      throw new TypeError(
        `Unsupported attendance_status: ${attendanceStatus}. Expected one of: ${ALLOWED_ATTENDANCE_STATUSES.join(", ")}.`
      );
    }

    if (input.minutes_late !== undefined && input.minutes_late !== null) {
      if (
        typeof input.minutes_late !== "number" ||
        !Number.isSafeInteger(input.minutes_late) ||
        input.minutes_late < 0
      ) {
        throw new TypeError("minutes_late must be a non-negative integer when provided.");
      }
    }

    return {
      session_id: sessionId,
      session_date: sessionDate,
      learner_ref: learnerRef,
      attendance_status: attendanceStatus,
      ...(typeof input.minutes_late === "number" ? { minutes_late: input.minutes_late } : {}),
      ...(typeof input.notes === "string" && input.notes.trim().length > 0
        ? { notes: input.notes.trim() }
        : {})
    };
  }
});

export function deriveAttendanceActionIdentity(input) {
  return classroomAttendanceActionContract.deriveIdentity(input);
}

export function createClassroomAttendanceWorkflow({
  journalService,
  synchronizationService
}) {
  const baseWorkflow = createContractOfflineWorkflow({
    contract: classroomAttendanceActionContract,
    journalService,
    synchronizationService
  });

  return Object.freeze({
    contract: classroomAttendanceActionContract,
    recordOfflineAttendance: baseWorkflow.recordOfflineAction,
    listInstitutionAttendanceActions: (localScope, filters) =>
      baseWorkflow.listActions(localScope, filters),
    syncAttendanceAction: baseWorkflow.syncAction,
    syncInstitutionAttendanceQueue: baseWorkflow.syncPendingBatch,
    reconcileAttendanceDisposition: baseWorkflow.reconcileDisposition,
    isTerminalState: baseWorkflow.isTerminalState
  });
}
