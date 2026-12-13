import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";

export const SLICE_LOW_DATA_MAX_BYTES = 4096;

function assertLowDataBound(payload, label) {
  const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (bytes > SLICE_LOW_DATA_MAX_BYTES) {
    throw new Error(`LOW_DATA_BOUND_EXCEEDED: ${label} payload (${bytes}B) exceeds ${SLICE_LOW_DATA_MAX_BYTES}B limit.`);
  }
  return bytes;
}

function openSliceDb(dbPath = ":memory:") {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

async function authorizeAndGuardWrite({
  sharedServices,
  dataBoundary,
  domainId,
  namespace,
  action,
  resourceRef,
  context,
  mode = "ONLINE",
  payload = {},
}) {
  if (!context?.tenant_id || !context?.institution_id || !context?.actor_ref) {
    throw new Error("INVALID_AUTHORIZATION_CONTEXT: tenant_id, institution_id, and actor_ref are required.");
  }
  const payloadBytes = assertLowDataBound(payload, `${domainId}.${action}`);

  const actorContext = {
    actor_ref: context.actor_ref,
    tenant_id: context.tenant_id,
    institution_id: context.institution_id,
    roles: Array.isArray(context.roles) ? context.roles : ["educator"],
    authenticated: context.authenticated !== false,
  };

  const authz = await sharedServices.authorization.authorizeOperation({
    requesting_domain_id: domainId,
    action,
    resource_ref: resourceRef,
    actor_context: actorContext,
    execution_mode: mode,
  });

  if (!authz || authz.permitted === false) {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied.`);
  }

  await dataBoundary.guardWrite({
    requesting_domain_id: domainId,
    namespace,
    scope: {
      tenant_id: context.tenant_id,
      institution_id: context.institution_id,
    },
    actor_context: actorContext,
  });

  if (sharedServices?.audit?.recordAuditEvent) {
    await sharedServices.audit.recordAuditEvent({
      domain_id: domainId,
      namespace,
      action,
      resource_ref: resourceRef,
      tenant_id: context.tenant_id,
      institution_id: context.institution_id,
      actor_ref: context.actor_ref,
      execution_mode: mode,
      payload_bytes: payloadBytes,
      evidence_ref: authz.evidence_ref ?? "uep-verified",
    });
  }

  return authz;
}

export function createLearningAndTeachingSlice({
  dbPath = ":memory:",
  sharedServices,
  dataBoundary,
  offlineBridge = null,
} = {}) {
  if (!sharedServices || !dataBoundary) {
    throw new Error("SLICE_DEPENDENCY_MISSING: sharedServices and dataBoundary are required.");
  }
  const db = openSliceDb(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS curriculum_lesson_plans (
      lesson_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      course_code TEXT NOT NULL,
      title TEXT NOT NULL,
      objectives_json TEXT NOT NULL,
      published_by TEXT NOT NULL,
      published_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS attendance_marks (
      mark_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      status TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      sync_status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS learning_progress_checkpoints (
      checkpoint_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      mastery_score REAL NOT NULL,
      completed_at TEXT NOT NULL,
      sync_status TEXT NOT NULL
    );
  `);

  const insertLesson = db.prepare(`
    INSERT INTO curriculum_lesson_plans (
      lesson_id, tenant_id, institution_id, course_code, title, objectives_json, published_by, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(lesson_id) DO UPDATE SET
      title = excluded.title,
      objectives_json = excluded.objectives_json,
      published_by = excluded.published_by,
      published_at = excluded.published_at
  `);

  const insertAttendance = db.prepare(`
    INSERT INTO attendance_marks (
      mark_id, tenant_id, institution_id, session_id, learner_ref, status, recorded_by, recorded_at, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(mark_id) DO UPDATE SET
      status = excluded.status,
      recorded_by = excluded.recorded_by,
      recorded_at = excluded.recorded_at,
      sync_status = excluded.sync_status
  `);

  const insertProgress = db.prepare(`
    INSERT INTO learning_progress_checkpoints (
      checkpoint_id, tenant_id, institution_id, learner_ref, lesson_id, mastery_score, completed_at, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(checkpoint_id) DO UPDATE SET
      mastery_score = excluded.mastery_score,
      completed_at = excluded.completed_at,
      sync_status = excluded.sync_status
  `);

  return Object.freeze({
    async publishLessonPlan({ context, lesson, mode = "ONLINE" }) {
      const payload = {
        lesson_id: lesson.lesson_id,
        course_code: lesson.course_code,
        title: lesson.title,
        objectives: lesson.objectives ?? [],
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "teaching_and_curriculum",
        namespace: "teaching.lesson_plans",
        action: "curriculum.publish_lesson",
        resourceRef: `lesson:${lesson.lesson_id}`,
        context,
        mode,
        payload,
      });

      const publishedAt = lesson.published_at ?? new Date().toISOString();
      insertLesson.run(
        lesson.lesson_id,
        context.tenant_id,
        context.institution_id,
        lesson.course_code,
        lesson.title,
        JSON.stringify(lesson.objectives ?? []),
        context.actor_ref,
        publishedAt
      );

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "teaching_and_curriculum",
          action: "curriculum.publish_lesson",
          context,
          payload,
        });
      }

      return Object.freeze({
        lesson_id: lesson.lesson_id,
        course_code: lesson.course_code,
        title: lesson.title,
        authoritative_acceptance: mode === "ONLINE",
        sync_status: mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE",
      });
    },

    async recordAttendanceMark({ context, mark, mode = "ONLINE" }) {
      const validStatuses = new Set(["PRESENT", "ABSENT", "LATE", "EXCUSED"]);
      if (!validStatuses.has(mark.status)) {
        throw new Error(`INVALID_ATTENDANCE_STATUS: ${mark.status}`);
      }
      const payload = {
        mark_id: mark.mark_id,
        session_id: mark.session_id,
        learner_ref: mark.learner_ref,
        status: mark.status,
      };
      await authorizeAndGuardWrite({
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

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const recordedAt = mark.recorded_at ?? new Date().toISOString();
      insertAttendance.run(
        mark.mark_id,
        context.tenant_id,
        context.institution_id,
        mark.session_id,
        mark.learner_ref,
        mark.status,
        context.actor_ref,
        recordedAt,
        syncStatus
      );

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "classroom_attendance",
          action: "attendance.record_mark",
          context,
          payload,
        });
      }

      return Object.freeze({
        mark_id: mark.mark_id,
        session_id: mark.session_id,
        learner_ref: mark.learner_ref,
        status: mark.status,
        authoritative_acceptance: mode === "ONLINE",
        sync_status: syncStatus,
      });
    },

    async recordMasteryCheckpoint({ context, checkpoint, mode = "ONLINE" }) {
      if (typeof checkpoint.mastery_score !== "number" || checkpoint.mastery_score < 0 || checkpoint.mastery_score > 1) {
        throw new Error("INVALID_MASTERY_SCORE: mastery_score must be between 0 and 1.");
      }
      const payload = {
        checkpoint_id: checkpoint.checkpoint_id,
        learner_ref: checkpoint.learner_ref,
        lesson_id: checkpoint.lesson_id,
        mastery_score: checkpoint.mastery_score,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "learning_progress",
        namespace: "learning.mastery",
        action: "learning.record_checkpoint",
        resourceRef: `checkpoint:${checkpoint.checkpoint_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const completedAt = checkpoint.completed_at ?? new Date().toISOString();
      insertProgress.run(
        checkpoint.checkpoint_id,
        context.tenant_id,
        context.institution_id,
        checkpoint.learner_ref,
        checkpoint.lesson_id,
        checkpoint.mastery_score,
        completedAt,
        syncStatus
      );

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "learning_progress",
          action: "learning.record_checkpoint",
          context,
          payload,
        });
      }

      return Object.freeze({
        checkpoint_id: checkpoint.checkpoint_id,
        learner_ref: checkpoint.learner_ref,
        lesson_id: checkpoint.lesson_id,
        mastery_score: checkpoint.mastery_score,
        authoritative_acceptance: mode === "ONLINE",
        sync_status: syncStatus,
      });
    },

    listLearnerProgress({ tenantId, institutionId, learnerRef }) {
      const rows = db.prepare(`
        SELECT checkpoint_id, learner_ref, lesson_id, mastery_score, completed_at, sync_status
        FROM learning_progress_checkpoints
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY completed_at ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
    },

    listSessionAttendance({ tenantId, institutionId, sessionId }) {
      const rows = db.prepare(`
        SELECT mark_id, session_id, learner_ref, status, recorded_by, recorded_at, sync_status
        FROM attendance_marks
        WHERE tenant_id = ? AND institution_id = ? AND session_id = ?
        ORDER BY learner_ref ASC
      `).all(tenantId, institutionId, sessionId);
      return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
    },

    close() {
      db.close();
    },
  });
}
