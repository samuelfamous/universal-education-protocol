import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../../authorization/human-authority.mjs";
import { authorizeSliceRead } from "./slice-read-authorization.mjs";
import { createHash } from "node:crypto";

export const SLICE_LOW_DATA_MAX_BYTES = 4096;

const PROHIBITED_PII_KEYS = new Set([
  "studentName",
  "student_name",
  "learnerName",
  "learner_name",
  "fullName",
  "full_name",
  "firstName",
  "first_name",
  "lastName",
  "last_name",
  "ssn",
  "socialSecurityNumber",
  "dateOfBirth",
  "date_of_birth",
  "dob",
  "email",
  "emailAddress",
  "phone",
  "phoneNumber",
]);

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${fieldName} must be a non-empty string.`);
  }
}

function assertLowDataBound(payload, label) {
  const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (bytes > SLICE_LOW_DATA_MAX_BYTES) {
    throw new Error(`LOW_DATA_BOUND_EXCEEDED: ${label} payload (${bytes}B) exceeds ${SLICE_LOW_DATA_MAX_BYTES}B limit.`);
  }
  return bytes;
}

function assertNoProhibitedPii(obj, pathPrefix = "") {
  if (!obj || typeof obj !== "object") return;
  for (const [k, v] of Object.entries(obj)) {
    if (PROHIBITED_PII_KEYS.has(k)) {
      throw new Error(`PROHIBITED_PII_FIELD: Field "${pathPrefix}${k}" is prohibited in academic records payloads.`);
    }
    if (v && typeof v === "object") {
      assertNoProhibitedPii(v, `${pathPrefix}${k}.`);
    }
  }
}

function assertHumanAccountableActor(context, operationLabel) {
  // Shared definition (Stage 8.4): AI, bots, extensions, services and system actors.
  if (isAutomatedActor(context)) {
    throw new Error(`AI_ACADEMIC_DECISION_FORBIDDEN: AI or automated actors cannot execute ${operationLabel}.`);
  }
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
  assertNoProhibitedPii(payload);
  const payloadBytes = assertLowDataBound(payload, `${domainId}.${action}`);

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
      evidence_ref: authz.evidence_ref ?? null,
    });
  }

  return authz;
}

export function createAssessmentAndRecordsSlice({
  dbPath = ":memory:",
  sharedServices,
  dataBoundary,
  offlineBridge = null,
  now = () => Date.now(),
} = {}) {
  if (!sharedServices || !dataBoundary) {
    throw new Error("SLICE_DEPENDENCY_MISSING: sharedServices and dataBoundary are required.");
  }
  const db = openSliceDb(dbPath);
  // Authoritative (online) records are timed by the server; a caller-supplied
  // time could backdate a submission, a grade, a transcript entry or a
  // credential. An offline capture may carry the device's time, which stays
  // provisional until it is synchronized.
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
    CREATE TABLE IF NOT EXISTS assessment_definitions (
      assessment_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      course_code TEXT NOT NULL,
      unit_id TEXT,
      pathway_id TEXT,
      title TEXT NOT NULL,
      assessment_type TEXT NOT NULL,
      max_score REAL NOT NULL,
      rubric_json TEXT NOT NULL,
      grading_scale_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, assessment_id)
    );

    CREATE TABLE IF NOT EXISTS assessment_attempts (
      attempt_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      assessment_id TEXT NOT NULL,
      assessment_version INTEGER NOT NULL,
      learner_ref TEXT NOT NULL,
      artifact_digest TEXT NOT NULL,
      attempt_number INTEGER NOT NULL,
      sync_status TEXT NOT NULL,
      submitted_by TEXT NOT NULL,
      submitted_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, attempt_id)
    );

    CREATE TABLE IF NOT EXISTS assessment_evaluations (
      evaluation_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      assessment_id TEXT,
      attempt_id TEXT,
      learner_ref TEXT NOT NULL,
      course_code TEXT NOT NULL,
      score REAL NOT NULL,
      max_score REAL NOT NULL,
      rubric_breakdown_json TEXT NOT NULL DEFAULT "[]",
      feedback_summary TEXT NOT NULL DEFAULT "",
      revision INTEGER NOT NULL DEFAULT 1,
      approval_status TEXT NOT NULL DEFAULT "PROVISIONAL_MARKED",
      approved_by TEXT,
      approved_at TEXT,
      graded_by TEXT NOT NULL,
      graded_at TEXT NOT NULL,
      sync_status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS learner_transcript_entries (
      entry_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      term_id TEXT NOT NULL,
      course_code TEXT NOT NULL,
      pathway_id TEXT,
      source_evaluation_id TEXT,
      grade TEXT NOT NULL,
      credits REAL NOT NULL,
      record_status TEXT NOT NULL DEFAULT "ACTIVE",
      supersedes_entry_id TEXT,
      correction_reason TEXT,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS issued_credentials (
      credential_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      credential_type TEXT NOT NULL,
      pathway_id TEXT,
      evidence_entry_ids_json TEXT NOT NULL DEFAULT "[]",
      digest_sha256 TEXT NOT NULL,
      status TEXT NOT NULL,
      revocation_reason TEXT,
      issued_by TEXT NOT NULL,
      issued_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS learning_evidence_handoffs (
      handoff_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      contract_type TEXT NOT NULL,
      submissions_count INTEGER NOT NULL,
      checkpoints_count INTEGER NOT NULL,
      moderation_status TEXT NOT NULL,
      ingested_by TEXT NOT NULL,
      ingested_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, handoff_id)
    );
  `);

  const insertTranscript = db.prepare(`
    INSERT INTO learner_transcript_entries (
      entry_id, tenant_id, institution_id, learner_ref, term_id, course_code, pathway_id, source_evaluation_id,
      grade, credits, record_status, supersedes_entry_id, correction_reason, recorded_by, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertCredential = db.prepare(`
    INSERT INTO issued_credentials (
      credential_id, tenant_id, institution_id, learner_ref, credential_type, pathway_id, evidence_entry_ids_json,
      digest_sha256, status, revocation_reason, issued_by, issued_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  async function captureOfflineIfNeeded({ mode, domainId, action, context, payload }) {
    if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
      await offlineBridge.captureOfflineCommand({
        domain_id: domainId,
        action,
        context,
        payload,
      });
    }
  }

  function readTranscriptRows({ tenantId, institutionId, learnerRef, includeSuperseded = false }) {
    const sql = includeSuperseded
      ? `SELECT entry_id, term_id, course_code, pathway_id, source_evaluation_id, grade, credits,
               record_status, supersedes_entry_id, correction_reason, recorded_by, recorded_at
         FROM learner_transcript_entries
         WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
         ORDER BY term_id ASC, course_code ASC, recorded_at ASC`
      : `SELECT entry_id, term_id, course_code, pathway_id, source_evaluation_id, grade, credits,
               record_status, supersedes_entry_id, correction_reason, recorded_by, recorded_at
         FROM learner_transcript_entries
         WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND record_status = 'ACTIVE'
         ORDER BY term_id ASC, course_code ASC, recorded_at ASC`;
    const rows = db.prepare(sql).all(tenantId, institutionId, learnerRef);
    return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
  }

  function buildExchangePackage({ tenantId, institutionId, recipientInstitutionId, learnerRef, purpose }) {
    if (institutionId === recipientInstitutionId) {
      throw new Error("INVALID_EXCHANGE_TARGET: issuer and recipient institution must differ.");
    }

    const activeTranscript = readTranscriptRows({
      tenantId,
      institutionId,
      learnerRef,
      includeSuperseded: false,
    });
    const activeCredentials = db.prepare(`
      SELECT credential_id, credential_type, pathway_id, digest_sha256, status, issued_at
      FROM issued_credentials
      WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND status = 'ACTIVE'
      ORDER BY issued_at ASC
    `).all(tenantId, institutionId, learnerRef);

    const canonicalPayload = {
      tenantId,
      issuerInstitutionId: institutionId,
      recipientInstitutionId,
      recordReference: `learner-record:${learnerRef}`,
      recordType: "ACADEMIC_TRANSCRIPT_AND_CREDENTIALS_V1",
      purpose,
      transcriptEntries: activeTranscript.map((e) => ({
        entry_id: e.entry_id,
        term_id: e.term_id,
        course_code: e.course_code,
        pathway_id: e.pathway_id,
        grade: e.grade,
        credits: e.credits,
      })),
      credentials: activeCredentials.map((c) => ({
        credential_id: c.credential_id,
        credential_type: c.credential_type,
        digest_sha256: c.digest_sha256,
      })),
    };

    const packageDigestSha256 = createHash("sha256")
      .update(JSON.stringify(canonicalPayload))
      .digest("hex");

    return Object.freeze({
      ...canonicalPayload,
      package_digest_sha256: packageDigestSha256,
      automatic_credit_transfer_granted: false,
      requires_recipient_reconciliation: true,
    });
  }

  return Object.freeze({
    // 39.4.1 — Assessment Design, Rubrics, Grading Criteria & Versioning
    async defineAssessment({ context, assessment, mode = "ONLINE" }) {
      checkCallerTime(assessment, "updated_at", mode, "assessment");
      assertNonEmptyString(assessment?.assessment_id, "assessment.assessment_id");
      assertNonEmptyString(assessment?.course_code, "assessment.course_code");
      assertNonEmptyString(assessment?.title, "assessment.title");
      if (typeof assessment.max_score !== "number" || !Number.isFinite(assessment.max_score) || assessment.max_score <= 0) {
        throw new Error("INVALID_ASSESSMENT_MAX_SCORE: max_score must be a positive finite number.");
      }

      const expectedVersion = assessment.expected_version ?? 0;
      const existing = db.prepare(`
        SELECT version FROM assessment_definitions
        WHERE tenant_id = ? AND institution_id = ? AND assessment_id = ?
      `).get(context.tenant_id, context.institution_id, assessment.assessment_id);

      if (existing && existing.version !== expectedVersion) {
        throw new Error(
          `ASSESSMENT_DEFINITION_CONFLICT: Expected version ${expectedVersion}, found ${existing.version}. Last-write-wins is prohibited.`
        );
      }

      const nextVersion = (existing?.version ?? 0) + 1;
      const rubric = Array.isArray(assessment.rubric_criteria) ? assessment.rubric_criteria : [];
      const gradingScaleId = assessment.grading_scale_id ?? "INSTITUTION_DEFAULT_SCALE";
      const assessmentType = assessment.assessment_type ?? "SUMMATIVE";

      const payload = {
        assessment_id: assessment.assessment_id,
        course_code: assessment.course_code,
        unit_id: assessment.unit_id ?? null,
        pathway_id: assessment.pathway_id ?? null,
        title: assessment.title,
        assessment_type: assessmentType,
        max_score: assessment.max_score,
        rubric_criteria: rubric,
        grading_scale_id: gradingScaleId,
        version: nextVersion,
      };

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "assessment",
        namespace: "assessment.scores",
        action: "assessment.define_assessment",
        resourceRef: `assessment_def:${assessment.assessment_id}`,
        context,
        mode,
        payload,
      });

      const status = mode === "ONLINE" ? "PUBLISHED" : "PROVISIONAL_OFFLINE";
      const now = writeTime(assessment, "updated_at", mode, "assessment");

      const definitionWrite = db.prepare(`
        INSERT INTO assessment_definitions (
          assessment_id, tenant_id, institution_id, course_code, unit_id, pathway_id, title,
          assessment_type, max_score, rubric_json, grading_scale_id, version, status, created_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(tenant_id, institution_id, assessment_id) DO UPDATE SET
          course_code = excluded.course_code,
          unit_id = excluded.unit_id,
          pathway_id = excluded.pathway_id,
          title = excluded.title,
          assessment_type = excluded.assessment_type,
          max_score = excluded.max_score,
          rubric_json = excluded.rubric_json,
          grading_scale_id = excluded.grading_scale_id,
          version = excluded.version,
          status = excluded.status,
          updated_at = excluded.updated_at
        WHERE assessment_definitions.version = excluded.version - 1
      `).run(
        assessment.assessment_id,
        context.tenant_id,
        context.institution_id,
        assessment.course_code,
        assessment.unit_id ?? null,
        assessment.pathway_id ?? null,
        assessment.title,
        assessmentType,
        assessment.max_score,
        JSON.stringify(rubric),
        gradingScaleId,
        nextVersion,
        status,
        context.actor_ref,
        now
      );
      // The version check above ran before the authorization await; the write
      // only lands if the definition is still at the version that was checked.
      if (definitionWrite.changes !== 1) {
        throw new Error(`ASSESSMENT_DEFINITION_CONFLICT: ${assessment.assessment_id} changed while this write was being authorized. Last-write-wins is prohibited.`);
      }

      await captureOfflineIfNeeded({
        mode,
        domainId: "assessment",
        action: "assessment.define_assessment",
        context,
        payload,
      });

      return Object.freeze({
        assessment_id: assessment.assessment_id,
        version: nextVersion,
        status,
        authoritative_acceptance: mode === "ONLINE",
        official_academic_result_created: false,
      });
    },

    // 39.4.1 & 39.4.5 — Learner Assessment Attempt & Submission Capture (retains exact assessment_version)
    async submitAssessmentAttempt({ context, attempt, mode = "ONLINE" }) {
      checkCallerTime(attempt, "submitted_at", mode, "attempt");
      assertNonEmptyString(attempt?.attempt_id, "attempt.attempt_id");
      assertNonEmptyString(attempt?.assessment_id, "attempt.assessment_id");
      assertNonEmptyString(attempt?.learner_ref, "attempt.learner_ref");
      assertNonEmptyString(attempt?.artifact_digest, "attempt.artifact_digest");

      const def = db.prepare(`
        SELECT version FROM assessment_definitions
        WHERE tenant_id = ? AND institution_id = ? AND assessment_id = ?
      `).get(context.tenant_id, context.institution_id, attempt.assessment_id);

      const boundVersion = attempt.assessment_version ?? def?.version ?? 1;
      const attemptNumber = attempt.attempt_number ?? 1;

      const payload = {
        attempt_id: attempt.attempt_id,
        assessment_id: attempt.assessment_id,
        assessment_version: boundVersion,
        learner_ref: attempt.learner_ref,
        artifact_digest: attempt.artifact_digest,
        attempt_number: attemptNumber,
      };

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "assessment",
        namespace: "assessment.scores",
        action: "assessment.submit_attempt",
        resourceRef: `attempt:${attempt.attempt_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "SUBMITTED" : "PROVISIONAL_OFFLINE";
      const submittedAt = writeTime(attempt, "submitted_at", mode, "attempt");

      db.prepare(`
        INSERT INTO assessment_attempts (
          attempt_id, tenant_id, institution_id, assessment_id, assessment_version,
          learner_ref, artifact_digest, attempt_number, sync_status, submitted_by, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        attempt.attempt_id,
        context.tenant_id,
        context.institution_id,
        attempt.assessment_id,
        boundVersion,
        attempt.learner_ref,
        attempt.artifact_digest,
        attemptNumber,
        syncStatus,
        context.actor_ref,
        submittedAt
      );

      await captureOfflineIfNeeded({
        mode,
        domainId: "assessment",
        action: "assessment.submit_attempt",
        context,
        payload,
      });

      return Object.freeze({
        attempt_id: attempt.attempt_id,
        assessment_id: attempt.assessment_id,
        assessment_version: boundVersion,
        sync_status: syncStatus,
        authoritative_acceptance: mode === "ONLINE",
        official_academic_result_created: false,
      });
    },

    // 39.4.2 & 39.4.5 — Educator Marking & Scoring (optimistic concurrency; never overwrites silently; not yet official transcript)
    async recordAssessmentEvaluation({ context, evaluation, mode = "ONLINE" }) {
      checkCallerTime(evaluation, "graded_at", mode, "evaluation");
      assertNonEmptyString(evaluation?.evaluation_id, "evaluation.evaluation_id");
      assertNonEmptyString(evaluation?.learner_ref, "evaluation.learner_ref");
      assertNonEmptyString(evaluation?.course_code, "evaluation.course_code");

      if (
        typeof evaluation.max_score !== "number" ||
        typeof evaluation.score !== "number" ||
        evaluation.max_score <= 0 ||
        evaluation.score < 0 ||
        evaluation.score > evaluation.max_score
      ) {
        throw new Error("INVALID_ASSESSMENT_SCORE: score must be within [0, max_score].");
      }

      const existing = db.prepare(`
        SELECT tenant_id, institution_id, revision, approval_status FROM assessment_evaluations
        WHERE evaluation_id = ?
      `).get(evaluation.evaluation_id);

      if (existing) {
        if (existing.tenant_id !== context.tenant_id || existing.institution_id !== context.institution_id) {
          throw new Error("CROSS_TENANT_ASSESSMENT_CONFLICT: evaluation_id belongs to another tenant or institution.");
        }
        if (existing.approval_status === "APPROVED_OFFICIAL_RESULT") {
          throw new Error(
            "APPROVED_RESULT_IMMUTABLE: Cannot overwrite an institutionally approved assessment result; issue a formal correction."
          );
        }
        const expectedRevision = evaluation.expected_revision ?? 0;
        if (existing.revision !== expectedRevision) {
          throw new Error(
            `ASSESSMENT_REVISION_CONFLICT: Expected revision ${expectedRevision}, found ${existing.revision}. Last-write-wins is prohibited.`
          );
        }
      }

      const nextRevision = (existing?.revision ?? 0) + 1;
      const rubricBreakdown = Array.isArray(evaluation.rubric_breakdown) ? evaluation.rubric_breakdown : [];
      const feedbackSummary = evaluation.feedback_summary ?? "";

      const payload = {
        evaluation_id: evaluation.evaluation_id,
        assessment_id: evaluation.assessment_id ?? null,
        attempt_id: evaluation.attempt_id ?? null,
        learner_ref: evaluation.learner_ref,
        course_code: evaluation.course_code,
        score: evaluation.score,
        max_score: evaluation.max_score,
        rubric_breakdown: rubricBreakdown,
        feedback_summary: feedbackSummary,
        revision: nextRevision,
      };

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "assessment",
        namespace: "assessment.scores",
        action: "assessment.record_evaluation",
        resourceRef: `assessment:${evaluation.evaluation_id}`,
        context,
        mode,
        payload,
      });

      const syncStatus = mode === "ONLINE" ? "ACCEPTED" : "PROVISIONAL_OFFLINE";
      const gradedAt = writeTime(evaluation, "graded_at", mode, "evaluation");

      const evaluationWrite = db.prepare(`
        INSERT INTO assessment_evaluations (
          evaluation_id, tenant_id, institution_id, assessment_id, attempt_id, learner_ref, course_code,
          score, max_score, rubric_breakdown_json, feedback_summary, revision, approval_status, approved_by, approved_at, graded_by, graded_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)
        ON CONFLICT(evaluation_id) DO UPDATE SET
          score = excluded.score,
          max_score = excluded.max_score,
          rubric_breakdown_json = excluded.rubric_breakdown_json,
          feedback_summary = excluded.feedback_summary,
          revision = excluded.revision,
          graded_by = excluded.graded_by,
          graded_at = excluded.graded_at,
          sync_status = excluded.sync_status
        WHERE assessment_evaluations.revision = excluded.revision - 1
          AND assessment_evaluations.tenant_id = excluded.tenant_id
          AND assessment_evaluations.institution_id = excluded.institution_id
          AND assessment_evaluations.approval_status <> 'APPROVED_OFFICIAL_RESULT'
      `).run(
        evaluation.evaluation_id,
        context.tenant_id,
        context.institution_id,
        evaluation.assessment_id ?? null,
        evaluation.attempt_id ?? null,
        evaluation.learner_ref,
        evaluation.course_code,
        evaluation.score,
        evaluation.max_score,
        JSON.stringify(rubricBreakdown),
        feedbackSummary,
        nextRevision, "PROVISIONAL_MARKED", context.actor_ref,
        gradedAt,
        syncStatus
      );
      // Checks above ran before the authorization await. The update lands only
      // if the result is still the same tenant's, unapproved, and at the
      // revision that was checked.
      if (evaluationWrite.changes !== 1) {
        throw new Error(`ASSESSMENT_REVISION_CONFLICT: ${evaluation.evaluation_id} changed while this write was being authorized. Last-write-wins is prohibited.`);
      }

      await captureOfflineIfNeeded({
        mode,
        domainId: "assessment",
        action: "assessment.record_evaluation",
        context,
        payload,
      });

      return Object.freeze({
        evaluation_id: evaluation.evaluation_id,
        learner_ref: evaluation.learner_ref,
        course_code: evaluation.course_code,
        score: evaluation.score,
        max_score: evaluation.max_score,
        revision: nextRevision,
        approval_status: "PROVISIONAL_MARKED",
        official_result_approved: false,
        authoritative_acceptance: mode === "ONLINE",
        sync_status: syncStatus,
      });
    },

    // 39.4.3 & 39.4.6 — Institutional Moderation & Official Result Approval (Online + Human-Accountable Only)
    // Authorization runs before any lookup, so an unauthorized caller learns
    // nothing about which evaluations exist. An approved result is immutable:
    // approving it again is refused rather than re-stamping approver and time.
    // expectedRevision, when given, binds the approval to the revision reviewed.
    async approveAssessmentResult({ context, evaluationId, moderationNotes = "", mode = "ONLINE", expectedRevision }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_RESULT_APPROVAL_FORBIDDEN: Official academic result approval requires ONLINE institutional authority.");
      }
      assertHumanAccountableActor(context, "assessment.approve_result");
      assertNonEmptyString(evaluationId, "evaluationId");
      if (expectedRevision !== undefined && (!Number.isInteger(expectedRevision) || expectedRevision < 1)) {
        throw new Error("INVALID_FIELD: expectedRevision must be a positive integer.");
      }

      const payload = {
        evaluation_id: evaluationId,
        moderation_notes: moderationNotes,
        approved_by: context.actor_ref,
      };

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "assessment",
        namespace: "assessment.scores",
        action: "assessment.approve_result",
        resourceRef: `assessment:${evaluationId}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const row = db.prepare(`
        SELECT evaluation_id, learner_ref, course_code, score, max_score, sync_status, approval_status, revision, graded_by
        FROM assessment_evaluations
        WHERE tenant_id = ? AND institution_id = ? AND evaluation_id = ?
      `).get(context.tenant_id, context.institution_id, evaluationId);

      if (!row) {
        throw new Error(`ASSESSMENT_EVALUATION_NOT_FOUND: ${evaluationId}`);
      }
      if (row.sync_status !== "ACCEPTED") {
        throw new Error(
          "UNSYNCHRONIZED_EVALUATION_APPROVAL_FORBIDDEN: Cannot approve an offline provisional evaluation prior to verified server sync."
        );
      }
      if (row.approval_status === "APPROVED_OFFICIAL_RESULT") {
        throw new Error(`RESULT_ALREADY_APPROVED: ${evaluationId} is already an approved official result.`);
      }
      // Moderation needs a second person (decided by Samuel, 2026-12-15): whoever
      // graded the current revision cannot approve it. Which roles may approve is
      // the institution's authorization policy for assessment.approve_result.
      if (row.graded_by === context.actor_ref) {
        throw new Error(`RESULT_SELF_APPROVAL_FORBIDDEN: ${context.actor_ref} graded ${evaluationId} and cannot also approve it.`);
      }
      if (expectedRevision !== undefined && row.revision !== expectedRevision) {
        throw new Error(
          `ASSESSMENT_REVISION_CONFLICT: Approval was for revision ${expectedRevision}, current revision is ${row.revision}.`
        );
      }

      const approvedAt = new Date(now()).toISOString();
      const updated = db.prepare(`
        UPDATE assessment_evaluations
        SET approval_status = ?,
            approved_by = ?,
            approved_at = ?
        WHERE tenant_id = ? AND institution_id = ? AND evaluation_id = ?
          AND approval_status <> 'APPROVED_OFFICIAL_RESULT' AND revision = ?
      `).run("APPROVED_OFFICIAL_RESULT", context.actor_ref, approvedAt, context.tenant_id, context.institution_id, evaluationId, row.revision);
      if (updated.changes !== 1) {
        throw new Error(`ASSESSMENT_REVISION_CONFLICT: ${evaluationId} changed during approval.`);
      }

      return Object.freeze({
        evaluation_id: evaluationId,
        learner_ref: row.learner_ref,
        course_code: row.course_code,
        score: row.score,
        max_score: row.max_score,
        approval_status: "APPROVED_OFFICIAL_RESULT",
        official_result_approved: true,
        approved_by: context.actor_ref,
        approved_at: approvedAt,
      });
    },

    // 39.4.3 & 39.4.4 — Official Academic Transcript Entry (Online + Human-Accountable Only)
    async appendTranscriptEntry({ context, entry, mode = "ONLINE" }) {
      checkCallerTime(entry, "recorded_at", mode, "entry");
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_TRANSCRIPT_FINALIZATION_FORBIDDEN: Official transcript entries require ONLINE UEP authority.");
      }
      assertHumanAccountableActor(context, "records.append_transcript");
      assertNonEmptyString(entry?.entry_id, "entry.entry_id");
      assertNonEmptyString(entry?.learner_ref, "entry.learner_ref");
      assertNonEmptyString(entry?.term_id, "entry.term_id");
      assertNonEmptyString(entry?.course_code, "entry.course_code");
      assertNonEmptyString(entry?.grade, "entry.grade");
      if (typeof entry.credits !== "number" || !Number.isFinite(entry.credits) || entry.credits < 0) {
        throw new Error("INVALID_FIELD: entry.credits must be a non-negative number.");
      }

      if (entry.source_evaluation_id) {
        const evalRow = db.prepare(`
          SELECT approval_status FROM assessment_evaluations
          WHERE tenant_id = ? AND institution_id = ? AND evaluation_id = ?
        `).get(context.tenant_id, context.institution_id, entry.source_evaluation_id);
        if (!evalRow || evalRow.approval_status !== "APPROVED_OFFICIAL_RESULT") {
          throw new Error(
            "UNAPPROVED_SOURCE_EVALUATION: source_evaluation_id must be approved via approveAssessmentResult before transcript entry."
          );
        }
      }

      const payload = {
        entry_id: entry.entry_id,
        learner_ref: entry.learner_ref,
        term_id: entry.term_id,
        course_code: entry.course_code,
        pathway_id: entry.pathway_id ?? null,
        source_evaluation_id: entry.source_evaluation_id ?? null,
        grade: entry.grade,
        credits: entry.credits,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "learner_records",
        namespace: "records.transcripts",
        action: "records.append_transcript",
        resourceRef: `transcript:${entry.entry_id}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const recordedAt = writeTime(entry, "recorded_at", "ONLINE", "entry");
      insertTranscript.run(
        entry.entry_id,
        context.tenant_id,
        context.institution_id,
        entry.learner_ref,
        entry.term_id,
        entry.course_code,
        entry.pathway_id ?? null,
        entry.source_evaluation_id ?? null,
        entry.grade,
        entry.credits,
        "ACTIVE",
        null,
        null,
        context.actor_ref,
        recordedAt
      );

      return Object.freeze({
        entry_id: entry.entry_id,
        learner_ref: entry.learner_ref,
        term_id: entry.term_id,
        course_code: entry.course_code,
        grade: entry.grade,
        credits: entry.credits,
        record_status: "ACTIVE",
        authoritative_acceptance: true,
      });
    },

    // 39.4.4 & 39.4.6 — Append-Only Academic Record Correction (No Silent Overwrites)
    async correctTranscriptEntry({ context, correction, mode = "ONLINE" }) {
      checkCallerTime(correction, "recorded_at", mode, "correction");
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_TRANSCRIPT_CORRECTION_FORBIDDEN: Official academic record corrections require ONLINE UEP authority.");
      }
      assertHumanAccountableActor(context, "records.correct_transcript");
      assertNonEmptyString(correction?.new_entry_id, "correction.new_entry_id");
      assertNonEmptyString(correction?.supersedes_entry_id, "correction.supersedes_entry_id");
      assertNonEmptyString(correction?.grade, "correction.grade");
      assertNonEmptyString(correction?.reason, "correction.reason");
      if (correction.credits !== undefined && (typeof correction.credits !== "number" || !Number.isFinite(correction.credits) || correction.credits < 0)) {
        throw new Error("INVALID_FIELD: correction.credits must be a non-negative number.");
      }

      const payload = {
        new_entry_id: correction.new_entry_id,
        supersedes_entry_id: correction.supersedes_entry_id,
        grade: correction.grade,
        credits: correction.credits ?? null,
        reason: correction.reason,
      };

      // Authorization runs before any lookup, so an unauthorized caller learns
      // nothing about which transcript entries exist.
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "learner_records",
        namespace: "records.transcripts",
        action: "records.correct_transcript",
        resourceRef: `transcript:${correction.new_entry_id}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const prior = db.prepare(`
        SELECT entry_id, learner_ref, term_id, course_code, pathway_id, source_evaluation_id, credits, record_status
        FROM learner_transcript_entries
        WHERE tenant_id = ? AND institution_id = ? AND entry_id = ?
      `).get(context.tenant_id, context.institution_id, correction.supersedes_entry_id);

      if (!prior) {
        throw new Error(`TRANSCRIPT_ENTRY_NOT_FOUND: ${correction.supersedes_entry_id}`);
      }
      if (prior.record_status !== "ACTIVE") {
        throw new Error(`TRANSCRIPT_ENTRY_ALREADY_SUPERSEDED: ${correction.supersedes_entry_id} is no longer ACTIVE.`);
      }

      const credits = typeof correction.credits === "number" ? correction.credits : prior.credits;
      const recordedAt = writeTime(correction, "recorded_at", "ONLINE", "correction");

      // Superseding the old entry and inserting its replacement happen together.
      // If the insert fails (for example a reused entry id), the old entry stays
      // ACTIVE instead of leaving the learner with no record for the course.
      db.exec("BEGIN IMMEDIATE");
      try {
        const superseded = db.prepare(`
          UPDATE learner_transcript_entries
          SET record_status = 'SUPERSEDED'
          WHERE tenant_id = ? AND institution_id = ? AND entry_id = ? AND record_status = 'ACTIVE'
        `).run(context.tenant_id, context.institution_id, correction.supersedes_entry_id);
        if (superseded.changes !== 1) {
          throw new Error(`TRANSCRIPT_ENTRY_ALREADY_SUPERSEDED: ${correction.supersedes_entry_id} is no longer ACTIVE.`);
        }

        insertTranscript.run(
          correction.new_entry_id,
          context.tenant_id,
          context.institution_id,
          prior.learner_ref,
          prior.term_id,
          prior.course_code,
          prior.pathway_id,
          prior.source_evaluation_id,
          correction.grade,
          credits,
          "ACTIVE",
          correction.supersedes_entry_id,
          correction.reason,
          context.actor_ref,
          recordedAt
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }

      return Object.freeze({
        entry_id: correction.new_entry_id,
        supersedes_entry_id: correction.supersedes_entry_id,
        learner_ref: prior.learner_ref,
        term_id: prior.term_id,
        course_code: prior.course_code,
        grade: correction.grade,
        credits,
        record_status: "ACTIVE",
        authoritative_acceptance: true,
      });
    },

    // 39.4.3 & 39.4.4 — Verifiable Credential Issuance & Revocation (Course Completion != Qualification; Explicit Award)
    async issueCredential({ context, credential, mode = "ONLINE" }) {
      checkCallerTime(credential, "issued_at", mode, "credential");
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_CREDENTIAL_ISSUANCE_FORBIDDEN: Verifiable credentials require ONLINE UEP authority.");
      }
      assertHumanAccountableActor(context, "credentials.issue");
      assertNonEmptyString(credential?.credential_id, "credential.credential_id");
      assertNonEmptyString(credential?.learner_ref, "credential.learner_ref");
      assertNonEmptyString(credential?.credential_type, "credential.credential_type");

      const evidenceEntryIds = Array.isArray(credential.evidence_entry_ids) ? credential.evidence_entry_ids : [];
      const canonicalClaim = JSON.stringify({
        credential_id: credential.credential_id,
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        learner_ref: credential.learner_ref,
        credential_type: credential.credential_type,
        pathway_id: credential.pathway_id ?? null,
        evidence_entry_ids: evidenceEntryIds,
      });
      const digestSha256 = createHash("sha256").update(canonicalClaim).digest("hex");

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "credentials_and_certification",
        namespace: "credentials.awards",
        action: "credentials.issue",
        resourceRef: `credential:${credential.credential_id}`,
        context,
        mode: "ONLINE",
        payload: {
          credential_id: credential.credential_id,
          pathway_id: credential.pathway_id ?? null,
          evidence_entry_ids: evidenceEntryIds,
          digest_sha256: digestSha256,
        },
      });

      const issuedAt = writeTime(credential, "issued_at", "ONLINE", "credential");
      insertCredential.run(
        credential.credential_id,
        context.tenant_id,
        context.institution_id,
        credential.learner_ref,
        credential.credential_type,
        credential.pathway_id ?? null,
        JSON.stringify(evidenceEntryIds),
        digestSha256,
        "ACTIVE",
        null,
        context.actor_ref,
        issuedAt
      );

      return Object.freeze({
        credential_id: credential.credential_id,
        learner_ref: credential.learner_ref,
        credential_type: credential.credential_type,
        pathway_id: credential.pathway_id ?? null,
        evidence_entry_ids: Object.freeze([...evidenceEntryIds]),
        digest_sha256: digestSha256,
        status: "ACTIVE",
        authoritative_acceptance: true,
      });
    },

    async revokeCredential({ context, credentialId, reason }) {
      assertHumanAccountableActor(context, "credentials.revoke");
      if (!reason || typeof reason !== "string") {
        throw new Error("REVOCATION_REASON_REQUIRED: Revoking a credential requires an explicit reason.");
      }
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "credentials_and_certification",
        namespace: "credentials.awards",
        action: "credentials.revoke",
        resourceRef: `credential:${credentialId}`,
        context,
        mode: "ONLINE",
        payload: { credential_id: credentialId, reason },
      });

      const res = db.prepare(`
        UPDATE issued_credentials
        SET status = 'REVOKED', revocation_reason = ?
        WHERE credential_id = ? AND tenant_id = ? AND institution_id = ?
      `).run(reason, credentialId, context.tenant_id, context.institution_id);
      if (res.changes === 0) {
        throw new Error(`CREDENTIAL_NOT_FOUND: ${credentialId}`);
      }
      return Object.freeze({ credential_id: credentialId, status: "REVOKED", reason });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async verifyCredential({ context, credentialId }) {
      assertNonEmptyString(credentialId, "credentialId");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeSliceRead({
        sharedServices,
        dataBoundary,
        context,
        action: "credentials.verify_credential",
        resourceRef: `credential:${credentialId}`,
        targets: [{ domainId: "credentials_and_certification", namespace: "credentials.verifications" }],
      });
      const row = db.prepare(`
        SELECT credential_id, learner_ref, credential_type, pathway_id, evidence_entry_ids_json,
               digest_sha256, status, revocation_reason, issued_by, issued_at
        FROM issued_credentials
        WHERE tenant_id = ? AND institution_id = ? AND credential_id = ?
      `).get(tenantId, institutionId, credentialId);
      if (!row) {
        return Object.freeze({ verified: false, reason: "NOT_FOUND" });
      }
      const evidenceEntryIds = JSON.parse(row.evidence_entry_ids_json ?? "[]");
      const expectedDigest = createHash("sha256")
        .update(
          JSON.stringify({
            credential_id: row.credential_id,
            tenant_id: tenantId,
            institution_id: institutionId,
            learner_ref: row.learner_ref,
            credential_type: row.credential_type,
            pathway_id: row.pathway_id ?? null,
            evidence_entry_ids: evidenceEntryIds,
          })
        )
        .digest("hex");
      const valid = row.status === "ACTIVE" && row.digest_sha256 === expectedDigest;
      return Object.freeze({
        verified: valid,
        status: row.status,
        credential_id: row.credential_id,
        learner_ref: row.learner_ref,
        pathway_id: row.pathway_id ?? null,
        digest_sha256: row.digest_sha256,
        reason: valid ? "VERIFIED_ACTIVE" : row.status !== "ACTIVE" ? "CREDENTIAL_REVOKED" : "DIGEST_MISMATCH",
      });
    },

    // 39.4.2 & 39.4.6 — Governed Cross-Domain Intake from Learning & Curriculum (Phase 39.3 Handoff)
    async ingestLearningHandoffEnvelope({ context, handoffId, envelope, mode = "ONLINE" }) {
      assertNonEmptyString(handoffId, "handoffId");
      if (!envelope || envelope.contract_type !== "learning_to_assessment_evidence_v1") {
        throw new Error("INVALID_HANDOFF_ENVELOPE: Expected contract_type learning_to_assessment_evidence_v1.");
      }
      if (envelope.tenant_id !== context.tenant_id || envelope.institution_id !== context.institution_id) {
        throw new Error("CROSS_TENANT_HANDOFF_FORBIDDEN: Envelope scope does not match authorization context.");
      }
      assertNonEmptyString(envelope.learner_ref, "envelope.learner_ref");

      const submissionsCount = Array.isArray(envelope.activity_submissions) ? envelope.activity_submissions.length : 0;
      const checkpointsCount = Array.isArray(envelope.mastery_checkpoints) ? envelope.mastery_checkpoints.length : 0;

      const payload = {
        handoff_id: handoffId,
        learner_ref: envelope.learner_ref,
        contract_type: envelope.contract_type,
        submissions_count: submissionsCount,
        checkpoints_count: checkpointsCount,
      };

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "assessment",
        namespace: "assessment.scores",
        action: "assessment.ingest_learning_handoff",
        resourceRef: `handoff:${handoffId}`,
        context,
        mode,
        payload,
      });

      const ingestedAt = new Date(now()).toISOString();
      db.prepare(`
        INSERT INTO learning_evidence_handoffs (
          handoff_id, tenant_id, institution_id, learner_ref, contract_type,
          submissions_count, checkpoints_count, moderation_status, ingested_by, ingested_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        handoffId,
        context.tenant_id,
        context.institution_id,
        envelope.learner_ref,
        envelope.contract_type,
        submissionsCount,
        checkpointsCount, "PENDING_ASSESSMENT_MODERATION", context.actor_ref, ingestedAt
      );

      return Object.freeze({
        handoff_id: handoffId,
        learner_ref: envelope.learner_ref,
        moderation_status: "PENDING_ASSESSMENT_MODERATION",
        official_grade_created: false,
        submissions_count: submissionsCount,
        checkpoints_count: checkpointsCount,
      });
    },

    // 39.4.4 — Coherent Academic History & Cross-Institution Records Exchange Package

    // Authorized read. Tenant and institution come from the caller's context.
    async getTranscript({ context, learnerRef, includeSuperseded = false }) {
      assertNonEmptyString(learnerRef, "learnerRef");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeSliceRead({
        sharedServices,
        dataBoundary,
        context,
        action: "records.read_transcript",
        resourceRef: `learner-record:${learnerRef}`,
        targets: [{ domainId: "learner_records", namespace: "records.transcripts" }],
      });
      return readTranscriptRows({ tenantId, institutionId, learnerRef, includeSuperseded });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async getLearnerAcademicHistory({ context, learnerRef }) {
      assertNonEmptyString(learnerRef, "learnerRef");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeSliceRead({
        sharedServices,
        dataBoundary,
        context,
        action: "records.read_academic_history",
        resourceRef: `learner-record:${learnerRef}`,
        targets: [
          { domainId: "assessment", namespace: "assessment.scores" },
          { domainId: "learner_records", namespace: "records.transcripts" },
          { domainId: "credentials_and_certification", namespace: "credentials.awards" },
        ],
      });
      const assessments = db.prepare(`
        SELECT evaluation_id, assessment_id, attempt_id, course_code, score, max_score,
               revision, approval_status, approved_by, graded_by, graded_at, sync_status
        FROM assessment_evaluations
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY graded_at ASC
      `).all(tenantId, institutionId, learnerRef);

      const transcript = readTranscriptRows({
        tenantId,
        institutionId,
        learnerRef,
        includeSuperseded: true,
      });

      const credentials = db.prepare(`
        SELECT credential_id, credential_type, pathway_id, digest_sha256, status, revocation_reason, issued_by, issued_at
        FROM issued_credentials
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY issued_at ASC
      `).all(tenantId, institutionId, learnerRef);

      const activeEntries = transcript.filter((t) => t.record_status === "ACTIVE");
      const totalCreditsEarned = activeEntries.reduce((sum, item) => sum + Number(item.credits || 0), 0);

      return Object.freeze({
        tenant_id: tenantId,
        institution_id: institutionId,
        learner_ref: learnerRef,
        total_active_credits: totalCreditsEarned,
        evaluations: Object.freeze(assessments.map((a) => Object.freeze({ ...a }))),
        transcript_history: transcript,
        credentials: Object.freeze(credentials.map((c) => Object.freeze({ ...c }))),
      });
    },

    // Authorized read. The issuing institution is the caller's own institution.
    async buildRecordsExchangePackage({ context, recipientInstitutionId, learnerRef, purpose = "academic_transfer" }) {
      assertNonEmptyString(recipientInstitutionId, "recipientInstitutionId");
      assertNonEmptyString(learnerRef, "learnerRef");
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeSliceRead({
        sharedServices,
        dataBoundary,
        context,
        action: "records.build_exchange_package",
        resourceRef: `learner-record:${learnerRef}`,
        targets: [
          { domainId: "learner_records", namespace: "records.transcripts" },
          { domainId: "credentials_and_certification", namespace: "credentials.awards" },
        ],
      });
      return buildExchangePackage({ tenantId, institutionId, recipientInstitutionId, learnerRef, purpose });
    },

    close() {
      db.close();
    },
  });
}
