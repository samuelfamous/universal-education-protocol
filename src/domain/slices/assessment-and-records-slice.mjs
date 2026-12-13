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

export function createAssessmentAndRecordsSlice({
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
    CREATE TABLE IF NOT EXISTS assessment_evaluations (
      evaluation_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      course_code TEXT NOT NULL,
      score REAL NOT NULL,
      max_score REAL NOT NULL,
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
      grade TEXT NOT NULL,
      credits REAL NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS issued_credentials (
      credential_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      credential_type TEXT NOT NULL,
      digest_sha256 TEXT NOT NULL,
      status TEXT NOT NULL,
      issued_by TEXT NOT NULL,
      issued_at TEXT NOT NULL
    );
  `);

  const insertEval = db.prepare(`
    INSERT INTO assessment_evaluations (
      evaluation_id, tenant_id, institution_id, learner_ref, course_code, score, max_score, graded_by, graded_at, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(evaluation_id) DO UPDATE SET
      score = excluded.score,
      max_score = excluded.max_score,
      graded_by = excluded.graded_by,
      graded_at = excluded.graded_at,
      sync_status = excluded.sync_status
  `);

  const insertTranscript = db.prepare(`
    INSERT INTO learner_transcript_entries (
      entry_id, tenant_id, institution_id, learner_ref, term_id, course_code, grade, credits, recorded_by, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertCredential = db.prepare(`
    INSERT INTO issued_credentials (
      credential_id, tenant_id, institution_id, learner_ref, credential_type, digest_sha256, status, issued_by, issued_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  return Object.freeze({
    async recordAssessmentEvaluation({ context, evaluation, mode = "ONLINE" }) {
      if (evaluation.max_score <= 0 || evaluation.score < 0 || evaluation.score > evaluation.max_score) {
        throw new Error("INVALID_ASSESSMENT_SCORE: score must be within [0, max_score].");
      }
      const payload = {
        evaluation_id: evaluation.evaluation_id,
        learner_ref: evaluation.learner_ref,
        course_code: evaluation.course_code,
        score: evaluation.score,
        max_score: evaluation.max_score,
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
      const gradedAt = evaluation.graded_at ?? new Date().toISOString();
      insertEval.run(
        evaluation.evaluation_id,
        context.tenant_id,
        context.institution_id,
        evaluation.learner_ref,
        evaluation.course_code,
        evaluation.score,
        evaluation.max_score,
        context.actor_ref,
        gradedAt,
        syncStatus
      );

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "assessment",
          action: "assessment.record_evaluation",
          context,
          payload,
        });
      }

      return Object.freeze({
        evaluation_id: evaluation.evaluation_id,
        learner_ref: evaluation.learner_ref,
        course_code: evaluation.course_code,
        score: evaluation.score,
        max_score: evaluation.max_score,
        authoritative_acceptance: mode === "ONLINE",
        sync_status: syncStatus,
      });
    },

    async appendTranscriptEntry({ context, entry, mode = "ONLINE" }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_TRANSCRIPT_FINALIZATION_FORBIDDEN: Official transcript entries require ONLINE UEP authority.");
      }
      const payload = {
        entry_id: entry.entry_id,
        learner_ref: entry.learner_ref,
        term_id: entry.term_id,
        course_code: entry.course_code,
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

      const recordedAt = entry.recorded_at ?? new Date().toISOString();
      insertTranscript.run(
        entry.entry_id,
        context.tenant_id,
        context.institution_id,
        entry.learner_ref,
        entry.term_id,
        entry.course_code,
        entry.grade,
        entry.credits,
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
        authoritative_acceptance: true,
      });
    },

    async issueCredential({ context, credential, mode = "ONLINE" }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_CREDENTIAL_ISSUANCE_FORBIDDEN: Verifiable credentials require ONLINE UEP authority.");
      }
      const canonicalClaim = JSON.stringify({
        credential_id: credential.credential_id,
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        learner_ref: credential.learner_ref,
        credential_type: credential.credential_type,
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
        payload: { credential_id: credential.credential_id, digest_sha256: digestSha256 },
      });

      const issuedAt = credential.issued_at ?? new Date().toISOString();
      insertCredential.run(
        credential.credential_id,
        context.tenant_id,
        context.institution_id,
        credential.learner_ref,
        credential.credential_type,
        digestSha256,
        "ACTIVE",
        context.actor_ref,
        issuedAt
      );

      return Object.freeze({
        credential_id: credential.credential_id,
        learner_ref: credential.learner_ref,
        credential_type: credential.credential_type,
        digest_sha256: digestSha256,
        status: "ACTIVE",
        authoritative_acceptance: true,
      });
    },

    async revokeCredential({ context, credentialId, reason }) {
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
        SET status = ?
        WHERE credential_id = ? AND tenant_id = ? AND institution_id = ?
      `).run("REVOKED", credentialId, context.tenant_id, context.institution_id);
      if (res.changes === 0) {
        throw new Error(`CREDENTIAL_NOT_FOUND: ${credentialId}`);
      }
      return Object.freeze({ credential_id: credentialId, status: "REVOKED" });
    },

    verifyCredential({ tenantId, institutionId, credentialId }) {
      const row = db.prepare(`
        SELECT credential_id, learner_ref, credential_type, digest_sha256, status, issued_by, issued_at
        FROM issued_credentials
        WHERE tenant_id = ? AND institution_id = ? AND credential_id = ?
      `).get(tenantId, institutionId, credentialId);
      if (!row) {
        return Object.freeze({ verified: false, reason: "NOT_FOUND" });
      }
      const expectedDigest = createHash("sha256")
        .update(
          JSON.stringify({
            credential_id: row.credential_id,
            tenant_id: tenantId,
            institution_id: institutionId,
            learner_ref: row.learner_ref,
            credential_type: row.credential_type,
          })
        )
        .digest("hex");
      const valid = row.status === "ACTIVE" && row.digest_sha256 === expectedDigest;
      return Object.freeze({
        verified: valid,
        status: row.status,
        credential_id: row.credential_id,
        learner_ref: row.learner_ref,
        digest_sha256: row.digest_sha256,
        reason: valid ? "VERIFIED_ACTIVE" : row.status !== "ACTIVE" ? "CREDENTIAL_REVOKED" : "DIGEST_MISMATCH",
      });
    },

    getTranscript({ tenantId, institutionId, learnerRef }) {
      const rows = db.prepare(`
        SELECT entry_id, term_id, course_code, grade, credits, recorded_by, recorded_at
        FROM learner_transcript_entries
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY term_id ASC, course_code ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
    },

    close() {
      db.close();
    },
  });
}
