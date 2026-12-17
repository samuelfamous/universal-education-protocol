import { DatabaseSync } from "node:sqlite";
import { assertHumanAuthority } from "../../authorization/human-authority.mjs";
import { ALLOWED_ATTENDANCE_STATUSES } from "../../offline/classroom-attendance-workflow.mjs";
import { authorizeSliceRead } from "./slice-read-authorization.mjs";

export const LEARNING_AND_TEACHING_SLICE_VERSION = "v2";
export const MAX_LOW_DATA_PAYLOAD_BYTES = 4096;

function assertNonEmptyString(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  }
}

// Uses the attendance vocabulary the offline attendance workflow already enforces,
// so online and offline capture accept the same statuses. Case-insensitive.
function assertAttendanceStatus(status, field) {
  assertNonEmptyString(status, field);
  if (!ALLOWED_ATTENDANCE_STATUSES.includes(status.trim().toLowerCase())) {
    throw new Error(
      `INVALID_ATTENDANCE_STATUS: ${field} must be one of ${ALLOWED_ATTENDANCE_STATUSES.join(", ")} (case-insensitive).`
    );
  }
}

function sameAttendanceStatus(a, b) {
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

function assertContext(context) {
  if (!context || typeof context !== "object") {
    throw new Error("INVALID_CONTEXT: Execution context is required.");
  }
  assertNonEmptyString(context.tenant_id, "context.tenant_id");
  assertNonEmptyString(context.institution_id, "context.institution_id");
  assertNonEmptyString(context.actor_ref, "context.actor_ref");
}

function assertLowDataBound(payload) {
  const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (bytes > MAX_LOW_DATA_PAYLOAD_BYTES) {
    throw new Error(
      `LOW_DATA_BOUND_EXCEEDED: Payload size ${bytes}B exceeds ${MAX_LOW_DATA_PAYLOAD_BYTES}B limit.`
    );
  }
  return bytes;
}

async function authorizeAndGuardWrite({
  sharedServices,
  dataBoundary,
  domainId,
  namespace,
  action,
  resourceRef,
  context,
  mode,
  payload,
}) {
  assertContext(context);
  const bytes = assertLowDataBound(payload);

  if (context.authenticated === false) {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (UNAUTHENTICATED).`);
  }
  if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
  }

  const actorContext = {
    actor_ref: context.actor_ref,
    tenant_id: context.tenant_id,
    institution_id: context.institution_id,
    roles: Array.isArray(context.roles) ? context.roles : [],
    authenticated: context.authenticated !== false,
  };

  let evidenceRef = null;
  {
    const authz = await sharedServices.authorization.authorizeOperation({
      requesting_domain_id: domainId,
      action,
      resource_ref: resourceRef,
      actor_context: actorContext,
      execution_mode: mode,
    });
    if (!authz || authz.permitted !== true) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied.`);
    }
    evidenceRef = authz.evidence_ref ?? authz.decision_id ?? null;
  }

  if (dataBoundary && typeof dataBoundary.guardWrite === "function") {
    await dataBoundary.guardWrite({
      requesting_domain_id: domainId,
      namespace,
      scope: {
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
      },
      actor_context: actorContext,
    });
  }

  return Object.freeze({ bytes, evidenceRef });
}

export function createLearningAndTeachingSlice({
  dbPath = ":memory:",
  sharedServices = null,
  dataBoundary = null,
  offlineBridge = null,
  learningProgressWorkflow = null,
  classroomAttendanceWorkflow = null,
  now = () => Date.now(),
} = {}) {
  const db = new DatabaseSync(dbPath);
  // Authoritative (online) teaching records are timed by the server; a
  // caller-supplied time could backdate attendance, a submission or feedback.
  // An offline capture may carry the device's time and stays provisional.
  function checkCallerTime(record, field, mode, label) {
    const supplied = record?.[field];
    if (supplied === undefined || supplied === null) return;
    if (mode === "ONLINE") {
      throw new Error(`CALLER_TIMESTAMP_REFUSED: ${label}.${field} is set by the server for an online write.`);
    }
    if (typeof supplied !== "string" || !Number.isFinite(Date.parse(supplied))) {
      throw new Error(`INVALID_SLICE_INPUT: ${label}.${field} is not a valid time.`);
    }
  }
  function writeTime(record, field, mode, label) {
    checkCallerTime(record, field, mode, label);
    return record?.[field] ?? new Date(now()).toISOString();
  }
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS learning_pathways (
      pathway_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      title TEXT NOT NULL,
      unit_ids_json TEXT NOT NULL,
      prerequisite_pathway_id TEXT,
      sync_status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, pathway_id)
    );

    CREATE TABLE IF NOT EXISTS curriculum_units (
      unit_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      subject_code TEXT NOT NULL,
      grade_band TEXT NOT NULL,
      title TEXT NOT NULL,
      outcomes_json TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      sync_status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, unit_id)
    );

    CREATE TABLE IF NOT EXISTS teaching_lesson_plans (
      lesson_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      unit_id TEXT,
      course_code TEXT NOT NULL,
      title TEXT NOT NULL,
      objectives_json TEXT NOT NULL,
      resource_refs_json TEXT NOT NULL,
      sync_status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (tenant_id, institution_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS instructional_sessions (
      session_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      cohort_id TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      delivery_mode TEXT NOT NULL,
      sync_status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, session_id)
    );

    CREATE TABLE IF NOT EXISTS instructional_assignments (
      assignment_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      title TEXT NOT NULL,
      instructions_summary TEXT NOT NULL,
      due_date TEXT NOT NULL,
      sync_status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, assignment_id)
    );

    CREATE TABLE IF NOT EXISTS classroom_attendance_marks (
      mark_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      status TEXT NOT NULL,
      sync_status TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, mark_id)
    );

    CREATE TABLE IF NOT EXISTS classroom_attendance_corrections (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      mark_id TEXT NOT NULL,
      correction_seq INTEGER NOT NULL,
      previous_status TEXT NOT NULL,
      corrected_status TEXT NOT NULL,
      reason TEXT NOT NULL,
      corrected_by TEXT NOT NULL,
      corrected_at TEXT NOT NULL,
      evidence_ref TEXT,
      PRIMARY KEY (tenant_id, institution_id, mark_id, correction_seq)
    );

    CREATE TABLE IF NOT EXISTS learner_activity_submissions (
      submission_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      assignment_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      submission_state TEXT NOT NULL,
      artifact_digest TEXT NOT NULL,
      summary_notes TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      sync_status TEXT NOT NULL,
      submitted_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, submission_id)
    );

    CREATE TABLE IF NOT EXISTS educator_formative_feedback (
      feedback_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      submission_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guidance_notes TEXT NOT NULL,
      mastery_signal TEXT NOT NULL,
      sync_status TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, feedback_id)
    );

    CREATE TABLE IF NOT EXISTS learner_progress_checkpoints (
      checkpoint_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      mastery_score REAL NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      sync_status TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, checkpoint_id)
    );

    CREATE TABLE IF NOT EXISTS learning_audit_log (
      audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      domain_id TEXT NOT NULL,
      action TEXT NOT NULL,
      resource_ref TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      mode TEXT NOT NULL,
      evidence_ref TEXT,
      recorded_at TEXT NOT NULL
    );
  `);

  // Databases created before lesson plans had a revision lack the column. Plans
  // stored then count as revision 1.
  const lessonColumns = db.prepare("PRAGMA table_info(teaching_lesson_plans)").all().map((c) => c.name);
  if (!lessonColumns.includes("revision")) {
    db.exec("ALTER TABLE teaching_lesson_plans ADD COLUMN revision INTEGER NOT NULL DEFAULT 1");
  }

  const insertAudit = db.prepare(`
    INSERT INTO learning_audit_log (
      tenant_id, institution_id, domain_id, action, resource_ref, actor_ref, mode, evidence_ref, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  async function captureOfflineIfNeeded({ mode, domainId, action, context, payload, localScope }) {
    if (mode !== "OFFLINE") return null;

    if (
      domainId === "learning_progress" &&
      learningProgressWorkflow &&
      typeof learningProgressWorkflow.recordOfflineProgress === "function" &&
      localScope
    ) {
      return learningProgressWorkflow.recordOfflineProgress(localScope, {
        learner_ref: payload.learner_ref,
        lesson_id: payload.lesson_id,
        status: payload.mastery_score >= 0.8 ? "completed" : "in_progress",
        completion_percent: Math.round((payload.mastery_score ?? 0) * 100),
      });
    }

    if (
      domainId === "classroom_attendance" &&
      classroomAttendanceWorkflow &&
      typeof classroomAttendanceWorkflow.recordOfflineAttendance === "function" &&
      localScope
    ) {
      return classroomAttendanceWorkflow.recordOfflineAttendance(localScope, {
        session_id: payload.session_id,
        session_date: (payload.recorded_at ?? new Date(now()).toISOString()).slice(0, 10),
        learner_ref: payload.learner_ref,
        attendance_status: String(payload.status || "present").toLowerCase(),
      });
    }

    if (offlineBridge && typeof offlineBridge.captureOfflineCommand === "function") {
      return offlineBridge.captureOfflineCommand({
        domain_id: domainId,
        action,
        context,
        payload,
      });
    }

    return null;
  }

  function readProgressRows({ tenantId, institutionId, learnerRef }) {
    const rows = db.prepare(`
      SELECT checkpoint_id, learner_ref, lesson_id, mastery_score, revision, sync_status, recorded_by, recorded_at
      FROM learner_progress_checkpoints
      WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
      ORDER BY recorded_at ASC
    `).all(tenantId, institutionId, learnerRef);
    return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
  }

  function readSubmissionRows({ tenantId, institutionId, learnerRef }) {
    const rows = db.prepare(`
      SELECT submission_id, assignment_id, learner_ref, submission_state, artifact_digest, summary_notes, version, sync_status, submitted_at
      FROM learner_activity_submissions
      WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
      ORDER BY submitted_at ASC
    `).all(tenantId, institutionId, learnerRef);
    return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
  }

  function authorizeRead(context, action, resourceRef, targets) {
    return authorizeSliceRead({ sharedServices, dataBoundary, context, action, resourceRef, targets });
  }

  return Object.freeze({
    // 39.3.1 — Learning & Curriculum Foundation
    async defineCurriculumUnit({ context, unit, mode = "ONLINE" }) {
      checkCallerTime(unit, "updated_at", mode, "unit");
      assertNonEmptyString(unit?.unit_id, "unit.unit_id");
      assertNonEmptyString(unit?.subject_code, "unit.subject_code");
      assertNonEmptyString(unit?.grade_band, "unit.grade_band");
      assertNonEmptyString(unit?.title, "unit.title");

      const expectedRevision = unit.expected_revision ?? 0;
      const existing = db.prepare(`
        SELECT revision FROM curriculum_units
        WHERE tenant_id = ? AND institution_id = ? AND unit_id = ?
      `).get(context.tenant_id, context.institution_id, unit.unit_id);

      if (existing && existing.revision !== expectedRevision) {
        throw new Error(
          `CURRICULUM_REVISION_CONFLICT: Expected revision ${expectedRevision}, found ${existing.revision}. Last-write-wins is prohibited.`
        );
      }

      const nextRevision = (existing?.revision ?? 0) + 1;
      const outcomes = Array.isArray(unit.outcomes) ? unit.outcomes : [];
      const payload = {
        unit_id: unit.unit_id,
        subject_code: unit.subject_code,
        grade_band: unit.grade_band,
        title: unit.title,
        outcomes,
        revision: nextRevision,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "teaching_and_curriculum",
        namespace: "teaching.syllabi",
        action: "teaching.define_curriculum_unit",
        resourceRef: `unit:${unit.unit_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(unit, "updated_at", mode, "unit");

      const unitWrite = db.prepare(`
        INSERT INTO curriculum_units (
          unit_id, tenant_id, institution_id, subject_code, grade_band, title, outcomes_json, revision, sync_status, created_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, institution_id, unit_id) DO UPDATE SET
          subject_code = excluded.subject_code,
          grade_band = excluded.grade_band,
          title = excluded.title,
          outcomes_json = excluded.outcomes_json,
          revision = excluded.revision,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at
        WHERE curriculum_units.revision = excluded.revision - 1
      `).run(
        unit.unit_id,
        context.tenant_id,
        context.institution_id,
        unit.subject_code,
        unit.grade_band,
        unit.title,
        JSON.stringify(outcomes),
        nextRevision,
        syncStatus,
        context.actor_ref,
        now
      );
      // The revision check above ran before the authorization await; the
      // write only lands if the row is still at the revision that was checked.
      if (unitWrite.changes !== 1) {
        throw new Error(`CURRICULUM_REVISION_CONFLICT: ${unit.unit_id} changed while this write was being authorized. Last-write-wins is prohibited.`);
      }

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "teaching_and_curriculum",
        "teaching.define_curriculum_unit",
        `unit:${unit.unit_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "teaching_and_curriculum",
        action: "teaching.define_curriculum_unit",
        context,
        payload,
      });

      return Object.freeze({
        unit_id: unit.unit_id,
        revision: nextRevision,
        sync_status: syncStatus,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // 39.3.2 — Teaching Execution: Lesson Preparation
    async publishLessonPlan({ context, lesson, mode = "ONLINE" }) {
      checkCallerTime(lesson, "updated_at", mode, "lesson");
      assertNonEmptyString(lesson?.lesson_id, "lesson.lesson_id");
      assertNonEmptyString(lesson?.course_code, "lesson.course_code");
      assertNonEmptyString(lesson?.title, "lesson.title");

      // Changing a published plan names the revision it changes, as curriculum
      // units do, so two edits cannot silently overwrite each other.
      const expectedRevision = lesson.expected_revision ?? 0;
      const existingLesson = db.prepare(`
        SELECT revision FROM teaching_lesson_plans
        WHERE tenant_id = ? AND institution_id = ? AND lesson_id = ?
      `).get(context.tenant_id, context.institution_id, lesson.lesson_id);
      if (existingLesson && existingLesson.revision !== expectedRevision) {
        throw new Error(
          `LESSON_PLAN_REVISION_CONFLICT: Expected revision ${expectedRevision}, found ${existingLesson.revision}. Last-write-wins is prohibited.`
        );
      }
      const nextLessonRevision = (existingLesson?.revision ?? 0) + 1;

      const objectives = Array.isArray(lesson.objectives) ? lesson.objectives : [];
      const resourceRefs = Array.isArray(lesson.resource_refs) ? lesson.resource_refs : [];
      const payload = {
        lesson_id: lesson.lesson_id,
        unit_id: lesson.unit_id ?? null,
        course_code: lesson.course_code,
        title: lesson.title,
        objectives,
        resource_refs: resourceRefs,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "teaching_and_curriculum",
        namespace: "teaching.lesson_plans",
        action: "teaching.publish_lesson_plan",
        resourceRef: `lesson:${lesson.lesson_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(lesson, "updated_at", mode, "lesson");

      const lessonWrite = db.prepare(`
        INSERT INTO teaching_lesson_plans (
          lesson_id, tenant_id, institution_id, unit_id, course_code, title, objectives_json, resource_refs_json, sync_status, created_by, updated_at, revision
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, institution_id, lesson_id) DO UPDATE SET
          unit_id = excluded.unit_id,
          course_code = excluded.course_code,
          title = excluded.title,
          objectives_json = excluded.objectives_json,
          resource_refs_json = excluded.resource_refs_json,
          sync_status = excluded.sync_status,
          updated_at = excluded.updated_at,
          revision = excluded.revision
        WHERE teaching_lesson_plans.revision = excluded.revision - 1
      `).run(
        lesson.lesson_id,
        context.tenant_id,
        context.institution_id,
        lesson.unit_id ?? null,
        lesson.course_code,
        lesson.title,
        JSON.stringify(objectives),
        JSON.stringify(resourceRefs),
        syncStatus,
        context.actor_ref,
        now,
        nextLessonRevision
      );
      if (lessonWrite.changes !== 1) {
        throw new Error(`LESSON_PLAN_REVISION_CONFLICT: ${lesson.lesson_id} changed while this write was being authorized. Last-write-wins is prohibited.`);
      }

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "teaching_and_curriculum",
        "teaching.publish_lesson_plan",
        `lesson:${lesson.lesson_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "teaching_and_curriculum",
        action: "teaching.publish_lesson_plan",
        context,
        payload,
      });

      return Object.freeze({
        lesson_id: lesson.lesson_id,
        revision: nextLessonRevision,
        sync_status: syncStatus,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // 39.3.2 — Teaching Execution: Instructional Sessions
    async scheduleInstructionalSession({ context, session, mode = "ONLINE" }) {
      checkCallerTime(session, "created_at", mode, "session");
      assertNonEmptyString(session?.session_id, "session.session_id");
      assertNonEmptyString(session?.lesson_id, "session.lesson_id");
      assertNonEmptyString(session?.cohort_id, "session.cohort_id");
      assertNonEmptyString(session?.scheduled_date, "session.scheduled_date");

      const payload = {
        session_id: session.session_id,
        lesson_id: session.lesson_id,
        cohort_id: session.cohort_id,
        scheduled_date: session.scheduled_date,
        delivery_mode: session.delivery_mode ?? "IN_PERSON_LOW_DATA",
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "teaching_and_curriculum",
        namespace: "teaching.lesson_plans",
        action: "teaching.schedule_session",
        resourceRef: `session:${session.session_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(session, "created_at", mode, "session");

      db.prepare(`
        INSERT INTO instructional_sessions (
          session_id, tenant_id, institution_id, lesson_id, cohort_id, scheduled_date, delivery_mode, sync_status, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        session.session_id,
        context.tenant_id,
        context.institution_id,
        session.lesson_id,
        session.cohort_id,
        session.scheduled_date,
        payload.delivery_mode,
        syncStatus,
        context.actor_ref,
        now
      );

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "teaching_and_curriculum",
        "teaching.schedule_session",
        `session:${session.session_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "teaching_and_curriculum",
        action: "teaching.schedule_session",
        context,
        payload,
      });

      return Object.freeze({
        session_id: session.session_id,
        sync_status: syncStatus,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // 39.3.2 — Teaching Execution: Assignments
    async publishAssignment({ context, assignment, mode = "ONLINE" }) {
      checkCallerTime(assignment, "created_at", mode, "assignment");
      assertNonEmptyString(assignment?.assignment_id, "assignment.assignment_id");
      assertNonEmptyString(assignment?.lesson_id, "assignment.lesson_id");
      assertNonEmptyString(assignment?.title, "assignment.title");
      assertNonEmptyString(assignment?.due_date, "assignment.due_date");

      const payload = {
        assignment_id: assignment.assignment_id,
        lesson_id: assignment.lesson_id,
        title: assignment.title,
        instructions_summary: assignment.instructions_summary ?? "",
        due_date: assignment.due_date,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "teaching_and_curriculum",
        namespace: "teaching.lesson_plans",
        action: "teaching.publish_assignment",
        resourceRef: `assignment:${assignment.assignment_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(assignment, "created_at", mode, "assignment");

      db.prepare(`
        INSERT INTO instructional_assignments (
          assignment_id, tenant_id, institution_id, lesson_id, title, instructions_summary, due_date, sync_status, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        assignment.assignment_id,
        context.tenant_id,
        context.institution_id,
        assignment.lesson_id,
        assignment.title,
        payload.instructions_summary,
        assignment.due_date,
        syncStatus,
        context.actor_ref,
        now
      );

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "teaching_and_curriculum",
        "teaching.publish_assignment",
        `assignment:${assignment.assignment_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "teaching_and_curriculum",
        action: "teaching.publish_assignment",
        context,
        payload,
      });

      return Object.freeze({
        assignment_id: assignment.assignment_id,
        sync_status: syncStatus,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // 39.3.2 — Classroom Attendance
    async recordAttendanceMark({ context, mark, mode = "ONLINE", localScope = null }) {
      checkCallerTime(mark, "recorded_at", mode, "mark");
      assertNonEmptyString(mark?.mark_id, "mark.mark_id");
      assertNonEmptyString(mark?.session_id, "mark.session_id");
      assertNonEmptyString(mark?.learner_ref, "mark.learner_ref");
      assertAttendanceStatus(mark?.status, "mark.status");

      const now = writeTime(mark, "recorded_at", mode, "mark");
      const payload = {
        mark_id: mark.mark_id,
        session_id: mark.session_id,
        learner_ref: mark.learner_ref,
        status: mark.status,
        recorded_at: now,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "classroom_attendance",
        namespace: "attendance.sessions",
        action: "attendance.record_mark",
        resourceRef: `attendance:${mark.mark_id}`,
        context,
        mode,
        payload,
      });

      // A re-sent mark (same id, same content) is returned as-is instead of failing
      // on the primary key. Anything else that would create a second or conflicting
      // record for the learner in this session is refused; changes go through
      // correctAttendanceMark, which keeps history.
      const existingById = db.prepare(`
        SELECT session_id, learner_ref, status, sync_status FROM classroom_attendance_marks
        WHERE tenant_id = ? AND institution_id = ? AND mark_id = ?
      `).get(context.tenant_id, context.institution_id, mark.mark_id);
      if (existingById) {
        if (
          existingById.session_id === mark.session_id &&
          existingById.learner_ref === mark.learner_ref &&
          sameAttendanceStatus(existingById.status, mark.status)
        ) {
          return Object.freeze({
            mark_id: mark.mark_id,
            sync_status: existingById.sync_status,
            authoritative_acceptance: existingById.sync_status === "ACCEPTED",
            replayed: true,
          });
        }
        throw new Error(
          `ATTENDANCE_MARK_ID_CONFLICT: Mark ${mark.mark_id} already exists with different content. Use correctAttendanceMark to change it.`
        );
      }
      const existingForLearner = db.prepare(`
        SELECT mark_id FROM classroom_attendance_marks
        WHERE tenant_id = ? AND institution_id = ? AND session_id = ? AND learner_ref = ?
      `).get(context.tenant_id, context.institution_id, mark.session_id, mark.learner_ref);
      if (existingForLearner) {
        throw new Error(
          `ATTENDANCE_ALREADY_RECORDED: Learner already has mark ${existingForLearner.mark_id} for session ${mark.session_id}. Use correctAttendanceMark to change it.`
        );
      }

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";

      db.prepare(`
        INSERT INTO classroom_attendance_marks (
          mark_id, tenant_id, institution_id, session_id, learner_ref, status, sync_status, recorded_by, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        mark.mark_id,
        context.tenant_id,
        context.institution_id,
        mark.session_id,
        mark.learner_ref,
        mark.status,
        syncStatus,
        context.actor_ref,
        now
      );

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "classroom_attendance",
        "attendance.record_mark",
        `attendance:${mark.mark_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "classroom_attendance",
        action: "attendance.record_mark",
        context,
        payload,
        localScope,
      });

      return Object.freeze({
        mark_id: mark.mark_id,
        sync_status: syncStatus,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // Stage 7.2 — Attendance correction with provenance. Online and authoritative
    // only. The caller states the status it expects to replace, so a concurrent
    // change is refused rather than overwritten.
    async correctAttendanceMark({ context, correction }) {
      checkCallerTime(correction, "corrected_at", "ONLINE", "correction");
      // Changing an official attendance record is a human decision (Stage 8.4).
      assertHumanAuthority(context, "attendance.correct_mark");
      assertNonEmptyString(correction?.mark_id, "correction.mark_id");
      assertAttendanceStatus(correction?.expected_status, "correction.expected_status");
      assertAttendanceStatus(correction?.status, "correction.status");
      assertNonEmptyString(correction?.reason, "correction.reason");
      if (sameAttendanceStatus(correction.expected_status, correction.status)) {
        throw new Error("INVALID_FIELD: correction.status must differ from correction.expected_status.");
      }

      const now = writeTime(correction, "corrected_at", "ONLINE", "correction");
      const payload = {
        mark_id: correction.mark_id,
        expected_status: correction.expected_status,
        status: correction.status,
        reason: correction.reason,
        corrected_at: now,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "classroom_attendance",
        namespace: "attendance.sessions",
        action: "attendance.correct_mark",
        resourceRef: `attendance:${correction.mark_id}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const current = db.prepare(`
        SELECT status FROM classroom_attendance_marks
        WHERE tenant_id = ? AND institution_id = ? AND mark_id = ?
      `).get(context.tenant_id, context.institution_id, correction.mark_id);
      if (!current) {
        throw new Error(`ATTENDANCE_MARK_NOT_FOUND: No mark ${correction.mark_id} in this institution.`);
      }
      if (!sameAttendanceStatus(current.status, correction.expected_status)) {
        throw new Error(
          `ATTENDANCE_CORRECTION_CONFLICT: Expected status ${correction.expected_status}, found ${current.status}. Last-write-wins is prohibited.`
        );
      }

      const seqRow = db.prepare(`
        SELECT COALESCE(MAX(correction_seq), 0) AS seq FROM classroom_attendance_corrections
        WHERE tenant_id = ? AND institution_id = ? AND mark_id = ?
      `).get(context.tenant_id, context.institution_id, correction.mark_id);
      const correctionSeq = seqRow.seq + 1;

      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(`
          INSERT INTO classroom_attendance_corrections (
            tenant_id, institution_id, mark_id, correction_seq, previous_status, corrected_status, reason, corrected_by, corrected_at, evidence_ref
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          context.tenant_id,
          context.institution_id,
          correction.mark_id,
          correctionSeq,
          current.status,
          correction.status,
          correction.reason,
          context.actor_ref,
          now,
          evidenceRef
        );
        db.prepare(`
          UPDATE classroom_attendance_marks SET status = ?, sync_status = 'ACCEPTED'
          WHERE tenant_id = ? AND institution_id = ? AND mark_id = ?
        `).run(correction.status, context.tenant_id, context.institution_id, correction.mark_id);
        insertAudit.run(
          context.tenant_id,
          context.institution_id,
          "classroom_attendance",
          "attendance.correct_mark",
          `attendance:${correction.mark_id}`,
          context.actor_ref,
          "ONLINE",
          evidenceRef,
          now
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }

      return Object.freeze({
        mark_id: correction.mark_id,
        correction_seq: correctionSeq,
        previous_status: current.status,
        status: correction.status,
        authoritative_acceptance: true,
      });
    },

    async listAttendanceCorrections({ context, mark_id }) {
      assertContext(context);
      assertNonEmptyString(mark_id, "mark_id");
      if (context.authenticated === false) {
        throw new Error("UEP_AUTHORIZATION_DENIED: classroom_attendance attendance.list_corrections denied (UNAUTHENTICATED).");
      }
      if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
        throw new Error("UEP_AUTHORIZATION_DENIED: classroom_attendance attendance.list_corrections denied (AUTHORIZATION_SERVICE_UNAVAILABLE).");
      }
      const actorContext = {
        actor_ref: context.actor_ref,
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        roles: Array.isArray(context.roles) ? context.roles : [],
        authenticated: true,
      };
      const authz = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "classroom_attendance",
        action: "attendance.list_corrections",
        resource_ref: `attendance:${mark_id}`,
        actor_context: actorContext,
        execution_mode: "ONLINE",
      });
      if (!authz || authz.permitted !== true) {
        throw new Error("UEP_AUTHORIZATION_DENIED: classroom_attendance attendance.list_corrections denied.");
      }
      if (typeof dataBoundary?.guardRead === "function") {
        await dataBoundary.guardRead({
          requesting_domain_id: "classroom_attendance",
          namespace: "attendance.sessions",
          scope: { tenant_id: context.tenant_id, institution_id: context.institution_id },
          actor_context: actorContext,
        });
      }
      return Object.freeze(
        db.prepare(`
          SELECT correction_seq, previous_status, corrected_status, reason, corrected_by, corrected_at, evidence_ref
          FROM classroom_attendance_corrections
          WHERE tenant_id = ? AND institution_id = ? AND mark_id = ?
          ORDER BY correction_seq
        `).all(context.tenant_id, context.institution_id, mark_id).map((r) => Object.freeze({ ...r }))
      );
    },

    // 39.3.3 — Learner Activity, Drafts & Participation Evidence
    async submitLearnerActivity({ context, submission, mode = "ONLINE" }) {
      checkCallerTime(submission, "submitted_at", mode, "submission");
      assertNonEmptyString(submission?.submission_id, "submission.submission_id");
      assertNonEmptyString(submission?.assignment_id, "submission.assignment_id");
      assertNonEmptyString(submission?.learner_ref, "submission.learner_ref");
      assertNonEmptyString(submission?.artifact_digest, "submission.artifact_digest");

      const state = submission.submission_state ?? "SUBMITTED";
      if (state !== "DRAFT" && state !== "SUBMITTED") {
        throw new Error(`INVALID_SUBMISSION_STATE: Expected DRAFT or SUBMITTED, got ${state}.`);
      }

      const expectedVersion = submission.expected_version ?? 0;
      const existing = db.prepare(`
        SELECT version FROM learner_activity_submissions
        WHERE tenant_id = ? AND institution_id = ? AND submission_id = ?
      `).get(context.tenant_id, context.institution_id, submission.submission_id);

      if (existing && existing.version !== expectedVersion) {
        throw new Error(
          `SUBMISSION_VERSION_CONFLICT: Expected version ${expectedVersion}, found ${existing.version}. Last-write-wins is prohibited.`
        );
      }

      const nextVersion = (existing?.version ?? 0) + 1;
      const payload = {
        submission_id: submission.submission_id,
        assignment_id: submission.assignment_id,
        learner_ref: submission.learner_ref,
        submission_state: state,
        artifact_digest: submission.artifact_digest,
        summary_notes: submission.summary_notes ?? "",
        version: nextVersion,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "learning_progress",
        namespace: "learning.activity",
        action: "learning.submit_activity",
        resourceRef: `submission:${submission.submission_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(submission, "submitted_at", mode, "submission");

      const submissionWrite = db.prepare(`
        INSERT INTO learner_activity_submissions (
          submission_id, tenant_id, institution_id, assignment_id, learner_ref, submission_state, artifact_digest, summary_notes, version, sync_status, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, institution_id, submission_id) DO UPDATE SET
          submission_state = excluded.submission_state,
          artifact_digest = excluded.artifact_digest,
          summary_notes = excluded.summary_notes,
          version = excluded.version,
          sync_status = excluded.sync_status,
          submitted_at = excluded.submitted_at
        WHERE learner_activity_submissions.version = excluded.version - 1
      `).run(
        submission.submission_id,
        context.tenant_id,
        context.institution_id,
        submission.assignment_id,
        submission.learner_ref,
        state,
        submission.artifact_digest,
        payload.summary_notes,
        nextVersion,
        syncStatus,
        now
      );
      if (submissionWrite.changes !== 1) {
        throw new Error(`SUBMISSION_VERSION_CONFLICT: ${submission.submission_id} changed while this write was being authorized. Last-write-wins is prohibited.`);
      }

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "learning_progress",
        "learning.submit_activity",
        `submission:${submission.submission_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "learning_progress",
        action: "learning.submit_activity",
        context,
        payload,
      });

      return Object.freeze({
        submission_id: submission.submission_id,
        submission_state: state,
        version: nextVersion,
        sync_status: syncStatus,
        official_grade_created: false,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // 39.3.3 — Formative Educator Feedback (Never Official Grades)
    async recordEducatorFeedback({ context, feedback, mode = "ONLINE" }) {
      checkCallerTime(feedback, "recorded_at", mode, "feedback");
      assertNonEmptyString(feedback?.feedback_id, "feedback.feedback_id");
      assertNonEmptyString(feedback?.submission_id, "feedback.submission_id");
      assertNonEmptyString(feedback?.learner_ref, "feedback.learner_ref");
      assertNonEmptyString(feedback?.guidance_notes, "feedback.guidance_notes");

      const payload = {
        feedback_id: feedback.feedback_id,
        submission_id: feedback.submission_id,
        learner_ref: feedback.learner_ref,
        guidance_notes: feedback.guidance_notes,
        mastery_signal: feedback.mastery_signal ?? "DEVELOPING",
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "learning_progress",
        namespace: "learning.activity",
        action: "learning.record_feedback",
        resourceRef: `feedback:${feedback.feedback_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(feedback, "recorded_at", mode, "feedback");

      db.prepare(`
        INSERT INTO educator_formative_feedback (
          feedback_id, tenant_id, institution_id, submission_id, learner_ref, guidance_notes, mastery_signal, sync_status, recorded_by, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        feedback.feedback_id,
        context.tenant_id,
        context.institution_id,
        feedback.submission_id,
        feedback.learner_ref,
        feedback.guidance_notes,
        payload.mastery_signal,
        syncStatus,
        context.actor_ref,
        now
      );

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "learning_progress",
        "learning.record_feedback",
        `feedback:${feedback.feedback_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "learning_progress",
        action: "learning.record_feedback",
        context,
        payload,
      });

      return Object.freeze({
        feedback_id: feedback.feedback_id,
        sync_status: syncStatus,
        official_grade_created: false,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // 39.3.3 & 39.3.4 — Self-Paced Mastery Checkpoints
    async recordMasteryCheckpoint({ context, checkpoint, mode = "ONLINE", localScope = null }) {
      checkCallerTime(checkpoint, "recorded_at", mode, "checkpoint");
      assertNonEmptyString(checkpoint?.checkpoint_id, "checkpoint.checkpoint_id");
      assertNonEmptyString(checkpoint?.learner_ref, "checkpoint.learner_ref");
      assertNonEmptyString(checkpoint?.lesson_id, "checkpoint.lesson_id");

      if (typeof checkpoint.mastery_score !== "number" || !Number.isFinite(checkpoint.mastery_score)) {
        throw new Error("INVALID_FIELD: checkpoint.mastery_score must be a finite number.");
      }

      const expectedRevision = checkpoint.expected_revision ?? 0;
      const existing = db.prepare(`
        SELECT revision FROM learner_progress_checkpoints
        WHERE tenant_id = ? AND institution_id = ? AND checkpoint_id = ?
      `).get(context.tenant_id, context.institution_id, checkpoint.checkpoint_id);

      if (existing && existing.revision !== expectedRevision) {
        throw new Error(
          `MASTERY_REVISION_CONFLICT: Expected revision ${expectedRevision}, found ${existing.revision}. Last-write-wins is prohibited.`
        );
      }

      const nextRevision = (existing?.revision ?? 0) + 1;
      const payload = {
        checkpoint_id: checkpoint.checkpoint_id,
        learner_ref: checkpoint.learner_ref,
        lesson_id: checkpoint.lesson_id,
        mastery_score: checkpoint.mastery_score,
        revision: nextRevision,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "learning_progress",
        namespace: "learning.mastery",
        action: "learning.record_mastery",
        resourceRef: `checkpoint:${checkpoint.checkpoint_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(checkpoint, "recorded_at", mode, "checkpoint");

      const checkpointWrite = db.prepare(`
        INSERT INTO learner_progress_checkpoints (
          checkpoint_id, tenant_id, institution_id, learner_ref, lesson_id, mastery_score, revision, sync_status, recorded_by, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, institution_id, checkpoint_id) DO UPDATE SET
          mastery_score = excluded.mastery_score,
          revision = excluded.revision,
          sync_status = excluded.sync_status,
          recorded_at = excluded.recorded_at
        WHERE learner_progress_checkpoints.revision = excluded.revision - 1
      `).run(
        checkpoint.checkpoint_id,
        context.tenant_id,
        context.institution_id,
        checkpoint.learner_ref,
        checkpoint.lesson_id,
        checkpoint.mastery_score,
        nextRevision,
        syncStatus,
        context.actor_ref,
        now
      );
      if (checkpointWrite.changes !== 1) {
        throw new Error(`MASTERY_REVISION_CONFLICT: ${checkpoint.checkpoint_id} changed while this write was being authorized. Last-write-wins is prohibited.`);
      }

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "learning_progress",
        "learning.record_mastery",
        `checkpoint:${checkpoint.checkpoint_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "learning_progress",
        action: "learning.record_mastery",
        context,
        payload,
        localScope,
      });

      return Object.freeze({
        checkpoint_id: checkpoint.checkpoint_id,
        revision: nextRevision,
        sync_status: syncStatus,
        official_grade_created: false,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listLearnerProgress({ context, learnerRef }) {
      assertNonEmptyString(learnerRef, "learnerRef");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeRead(
        context,
        "learning.list_progress",
        `learner:${learnerRef}`,
        [{ domainId: "learning_progress", namespace: "learning.mastery" }]
      );
      return readProgressRows({ tenantId, institutionId, learnerRef });
    },

    async listLearnerSubmissions({ context, learnerRef }) {
      assertNonEmptyString(learnerRef, "learnerRef");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeRead(
        context,
        "learning.list_submissions",
        `learner:${learnerRef}`,
        [{ domainId: "learning_progress", namespace: "learning.activity" }]
      );
      return readSubmissionRows({ tenantId, institutionId, learnerRef });
    },

    // 39.3.5 — Governed Cross-Domain Handoff Envelopes (Assessment, Family, Operations, Resources, Collaboration)
    async buildAssessmentHandoffEnvelope({ context, learnerRef }) {
      assertNonEmptyString(learnerRef, "learnerRef");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeRead(
        context,
        "learning.build_assessment_handoff",
        `learner:${learnerRef}`,
        [
          { domainId: "learning_progress", namespace: "learning.activity" },
          { domainId: "learning_progress", namespace: "learning.mastery" },
        ]
      );
      const submissions = readSubmissionRows({ tenantId, institutionId, learnerRef });
      const checkpoints = readProgressRows({ tenantId, institutionId, learnerRef });

      return Object.freeze({
        contract_type: "learning_to_assessment_evidence_v1",
        source_domain: "learning_progress",
        target_domain: "assessment",
        tenant_id: tenantId,
        institution_id: institutionId,
        learner_ref: learnerRef,
        authoritative_grade_granted: false,
        requires_assessment_domain_moderation: true,
        activity_submissions: submissions,
        mastery_checkpoints: checkpoints,
      });
    },

    async buildFamilyProgressDigest({ context, learnerRef }) {
      assertNonEmptyString(learnerRef, "learnerRef");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeRead(
        context,
        "learning.build_family_digest",
        `learner:${learnerRef}`,
        [
          { domainId: "classroom_attendance", namespace: "attendance.sessions" },
          { domainId: "learning_progress", namespace: "learning.activity" },
        ]
      );
      const attendanceCount = db.prepare(`
        SELECT COUNT(*) AS cnt FROM classroom_attendance_marks
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
      `).get(tenantId, institutionId, learnerRef).cnt;

      const feedbackRows = db.prepare(`
        SELECT feedback_id, submission_id, mastery_signal, guidance_notes, recorded_at
        FROM educator_formative_feedback
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY recorded_at ASC
      `).all(tenantId, institutionId, learnerRef);

      const digest = {
        contract_type: "learning_to_family_digest_v1",
        source_domain: "learning_progress",
        target_domain: "family_communication",
        tenant_id: tenantId,
        institution_id: institutionId,
        learner_ref: learnerRef,
        attendance_marks_recorded: attendanceCount,
        formative_feedback: feedbackRows.map((f) => ({ ...f })),
      };
      assertLowDataBound(digest);
      return Object.freeze(digest);
    },


    async defineLearningPathway({ context, pathway, mode = "ONLINE" }) {
      checkCallerTime(pathway, "created_at", mode, "pathway");
      assertNonEmptyString(pathway?.pathway_id, "pathway.pathway_id");
      assertNonEmptyString(pathway?.title, "pathway.title");
      const unitIds = Array.isArray(pathway.unit_ids) ? pathway.unit_ids : [];
      const payload = {
        pathway_id: pathway.pathway_id,
        title: pathway.title,
        unit_ids: unitIds,
        prerequisite_pathway_id: pathway.prerequisite_pathway_id ?? null,
      };

      const { evidenceRef } = await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "teaching_and_curriculum",
        namespace: "teaching.syllabi",
        action: "teaching.define_learning_pathway",
        resourceRef: `pathway:${pathway.pathway_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "PUBLISHED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(pathway, "created_at", mode, "pathway");

      db.prepare(`
        INSERT INTO learning_pathways (
          pathway_id, tenant_id, institution_id, title, unit_ids_json, prerequisite_pathway_id, sync_status, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        pathway.pathway_id,
        context.tenant_id,
        context.institution_id,
        pathway.title,
        JSON.stringify(unitIds),
        pathway.prerequisite_pathway_id ?? null,
        syncStatus,
        context.actor_ref,
        now
      );

      insertAudit.run(
        context.tenant_id,
        context.institution_id,
        "teaching_and_curriculum",
        "teaching.define_learning_pathway",
        `pathway:${pathway.pathway_id}`,
        context.actor_ref,
        mode,
        evidenceRef,
        now
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "teaching_and_curriculum",
        action: "teaching.define_learning_pathway",
        context,
        payload,
      });

      return Object.freeze({
        pathway_id: pathway.pathway_id,
        sync_status: syncStatus,
        institutional_curriculum_approval: false,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    async listCurriculumUnits({ context }) {
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeRead(
        context,
        "teaching.list_curriculum_units",
        "curriculum-units",
        [{ domainId: "teaching_and_curriculum", namespace: "teaching.syllabi" }]
      );
      const rows = db.prepare(`
        SELECT unit_id, subject_code, grade_band, title, outcomes_json, revision, sync_status, created_by, updated_at
        FROM curriculum_units
        WHERE tenant_id = ? AND institution_id = ?
        ORDER BY unit_id ASC
      `).all(tenantId, institutionId);
      return Object.freeze(
        rows.map((r) =>
          Object.freeze({
            ...r,
            outcomes: Object.freeze(JSON.parse(r.outcomes_json)),
          })
        )
      );
    },

    async listLessonPlans({ context }) {
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeRead(
        context,
        "teaching.list_lesson_plans",
        "lesson-plans",
        [{ domainId: "teaching_and_curriculum", namespace: "teaching.lesson_plans" }]
      );
      const rows = db.prepare(`
        SELECT lesson_id, unit_id, course_code, title, objectives_json, resource_refs_json, sync_status, created_by, updated_at, revision
        FROM teaching_lesson_plans
        WHERE tenant_id = ? AND institution_id = ?
        ORDER BY lesson_id ASC
      `).all(tenantId, institutionId);
      return Object.freeze(
        rows.map((r) =>
          Object.freeze({
            ...r,
            objectives: Object.freeze(JSON.parse(r.objectives_json)),
            resource_refs: Object.freeze(JSON.parse(r.resource_refs_json)),
          })
        )
      );
    },

    close() {
      db.close();
    },
  });
}
