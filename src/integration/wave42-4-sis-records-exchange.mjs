import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { classifyIssuerEndpoint } from "./wave42-4-institutional-oidc-verifier.mjs";
import { computeRetryBackoff } from "../offline/synchronization-conflict-assurance.mjs";

const PROHIBITED_PII_FIELDS = Object.freeze([
  "ssn",
  "socialSecurityNumber",
  "email",
  "studentEmail",
  "dateOfBirth",
  "dob",
  "phoneNumber",
  "homeAddress",
  "legalName",
  "fullName",
]);

function scanForProhibitedPii(obj) {
  if (!obj || typeof obj !== "object") return [];
  const found = [];
  for (const [key, value] of Object.entries(obj)) {
    if (PROHIBITED_PII_FIELDS.includes(key)) {
      found.push(key);
    }
    if (typeof value === "string" && /^[^s@]+@[^s@]+.[^s@]+$/.test(value)) {
      found.push(key + "(email_pattern)");
    }
    if (value && typeof value === "object") {
      found.push(...scanForProhibitedPii(value));
    }
  }
  return found;
}

export function validateInstitutionalSisRecordPayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw new Error("SIS payload must be an object");
  }
  const piiViolations = scanForProhibitedPii(payload);
  if (piiViolations.length > 0) {
    throw new Error("SIS payload rejected due to raw student PII fields: " + piiViolations.join(", "));
  }
  if (payload.autoGrantAcademicCredit === true || payload.automatedCreditDecision === true) {
    throw new Error("Automated academic credit decisions are prohibited; human institutional review is required");
  }
  if (typeof payload.tenantId !== "string" || !payload.tenantId.trim()) {
    throw new Error("SIS payload requires tenantId");
  }
  if (typeof payload.issuerInstitutionId !== "string" || !payload.issuerInstitutionId.trim()) {
    throw new Error("SIS payload requires issuerInstitutionId");
  }
  if (typeof payload.recipientInstitutionId !== "string" || !payload.recipientInstitutionId.trim()) {
    throw new Error("SIS payload requires recipientInstitutionId");
  }
  if (payload.issuerInstitutionId === payload.recipientInstitutionId) {
    throw new Error("Issuer and recipient institution must be distinct");
  }
  if (typeof payload.pseudonymousLearnerRef !== "string" || !payload.pseudonymousLearnerRef.trim()) {
    throw new Error("SIS payload requires pseudonymousLearnerRef");
  }
  if (typeof payload.canonicalRecordId !== "string" || !payload.canonicalRecordId.trim()) {
    throw new Error("SIS payload requires canonicalRecordId");
  }

  const canonicalDigest = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        tenantId: payload.tenantId,
        issuerInstitutionId: payload.issuerInstitutionId,
        recipientInstitutionId: payload.recipientInstitutionId,
        pseudonymousLearnerRef: payload.pseudonymousLearnerRef,
        canonicalRecordId: payload.canonicalRecordId,
        recordType: payload.recordType ?? "ENROLLMENT_AND_COMPLETION_SUMMARY",
        termCode: payload.termCode ?? "2026-FALL",
      })
    )
    .digest("hex");

  return Object.freeze({
    valid: true,
    canonicalDigest,
  });
}

export function executeWave42Point4RecordsExchangeRoundtrip({
  verifiedPrincipal,
  sisPayload,
  now = () => new Date().toISOString(),
} = {}) {
  if (!verifiedPrincipal || verifiedPrincipal.verified !== true) {
    throw new Error("Verified OIDC principal is required before SIS records exchange");
  }
  const validation = validateInstitutionalSisRecordPayload(sisPayload);
  if (verifiedPrincipal.tenantId && verifiedPrincipal.tenantId !== sisPayload.tenantId) {
    throw new Error("Cross-tenant SIS exchange blocked: principal tenant mismatch");
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-wave42-4-"));
  const dbPath = path.join(tempDir, "records-exchange.sqlite");
  try {
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(`
      CREATE TABLE institutional_exchanges (
        exchange_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        issuer_institution_id TEXT NOT NULL,
        recipient_institution_id TEXT NOT NULL,
        canonical_record_id TEXT NOT NULL,
        canonical_digest TEXT NOT NULL,
        state TEXT NOT NULL,
        version INTEGER NOT NULL
      );
      CREATE TABLE exchange_audit_events (
        event_id TEXT PRIMARY KEY,
        exchange_id TEXT NOT NULL REFERENCES institutional_exchanges(exchange_id),
        from_state TEXT,
        to_state TEXT NOT NULL,
        actor_subject TEXT NOT NULL,
        occurred_at TEXT NOT NULL
      );
      CREATE TRIGGER block_exchange_audit_mutation
      BEFORE UPDATE ON exchange_audit_events
      BEGIN
        SELECT RAISE(ABORT, "exchange_audit_events is append-only");
      END;
    `);

    const exchangeId = "exch-" + crypto.randomUUID();
    db.prepare(`
      INSERT INTO institutional_exchanges
      (exchange_id, tenant_id, issuer_institution_id, recipient_institution_id, canonical_record_id, canonical_digest, state, version)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      exchangeId,
      sisPayload.tenantId,
      sisPayload.issuerInstitutionId,
      sisPayload.recipientInstitutionId,
      sisPayload.canonicalRecordId,
      validation.canonicalDigest,
      "RECEIVED",
      1
    );

    const insertAudit = db.prepare(`
      INSERT INTO exchange_audit_events (event_id, exchange_id, from_state, to_state, actor_subject, occurred_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertAudit.run("evt-" + crypto.randomUUID(), exchangeId, null, "RECEIVED", verifiedPrincipal.subject, now());

    // Transition 1: RECEIVED -> ISSUER_VERIFIED
    db.prepare("UPDATE institutional_exchanges SET state = ?, version = 2 WHERE exchange_id = ? AND version = 1").run(
      "ISSUER_VERIFIED",
      exchangeId
    );
    insertAudit.run("evt-" + crypto.randomUUID(), exchangeId, "RECEIVED", "ISSUER_VERIFIED", verifiedPrincipal.subject, now());

    // Transition 2: ISSUER_VERIFIED -> RECIPIENT_EVALUATED (human review queued, never auto-credited)
    db.prepare("UPDATE institutional_exchanges SET state = ?, version = 3 WHERE exchange_id = ? AND version = 2").run(
      "RECIPIENT_EVALUATED",
      exchangeId
    );
    insertAudit.run(
      "evt-" + crypto.randomUUID(),
      exchangeId,
      "ISSUER_VERIFIED",
      "RECIPIENT_EVALUATED",
      verifiedPrincipal.subject,
      now()
    );

    const finalRow = db.prepare("SELECT * FROM institutional_exchanges WHERE exchange_id = ?").get(exchangeId);
    const auditCount = db.prepare("SELECT COUNT(*) AS c FROM exchange_audit_events WHERE exchange_id = ?").get(exchangeId).c;
    db.close();

    return Object.freeze({
      exchangeId,
      finalState: finalRow.state,
      canonicalDigest: finalRow.canonical_digest,
      auditEventCount: auditCount,
      requiresHumanAcademicReview: true,
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}



export function createDurableSisDispatchStore({ dbPath, database: existingDb } = {}) {
  const ownsDb = !existingDb;
  const db = existingDb ?? new DatabaseSync(dbPath);
  if (ownsDb) {
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA foreign_keys = ON;");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS sis_dispatch_attempts (
      idempotency_key TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      canonical_digest TEXT NOT NULL,
      status TEXT NOT NULL,
      quarantined INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_http_status INTEGER,
      last_error TEXT,
      response_digest TEXT,
      next_retry_at TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  function getAttemptRecord(idempotencyKey) {
    return db.prepare("SELECT * FROM sis_dispatch_attempts WHERE idempotency_key = ?").get(idempotencyKey) ?? null;
  }

  function upsertAttemptRecord(record) {
    db.prepare(`
      INSERT INTO sis_dispatch_attempts (
        idempotency_key, tenant_id, institution_id, canonical_digest,
        status, quarantined, attempts, last_http_status, last_error,
        response_digest, next_retry_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(idempotency_key) DO UPDATE SET
        canonical_digest = excluded.canonical_digest,
        status = excluded.status,
        quarantined = excluded.quarantined,
        attempts = excluded.attempts,
        last_http_status = excluded.last_http_status,
        last_error = excluded.last_error,
        response_digest = excluded.response_digest,
        next_retry_at = excluded.next_retry_at,
        updated_at = excluded.updated_at
    `).run(
      record.idempotencyKey,
      record.tenantId,
      record.institutionId,
      record.canonicalDigest,
      record.status,
      record.quarantined ? 1 : 0,
      record.attempts,
      record.lastHttpStatus ?? null,
      record.lastError ?? null,
      record.responseDigest ?? null,
      record.nextRetryAt ?? null,
      record.updatedAt
    );
  }

  function close() {
    if (ownsDb) {
      db.close();
    }
  }

  return Object.freeze({ getAttemptRecord, upsertAttemptRecord, close });
}

export async function dispatchAuthenticatedSisExchange({
  sisEndpointUrl,
  sisAuthToken,
  sisPayload,
  idempotencyKey,
  tenantId,
  institutionId,
  fetchImpl = globalThis.fetch,
  maxAttempts = 3,
  timeoutMs = 10000,
  allowLocalHarness = false,
  dispatchDbPath = null,
  dispatchStore = null,
  nowMs = Date.now(),
} = {}) {
  if (typeof sisEndpointUrl !== "string" || !sisEndpointUrl.trim()) {
    throw new Error("sisEndpointUrl is required for authenticated SIS exchange");
  }
  const endpointCheck = classifyIssuerEndpoint(sisEndpointUrl, { allowLocalHarness });
  if (!endpointCheck.valid) {
    throw new Error("SIS endpoint rejected: " + endpointCheck.reason);
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("fetchImpl is required for authenticated SIS exchange");
  }

  const normalizedPayload = {
    ...sisPayload,
    tenantId: sisPayload?.tenantId ?? tenantId,
    issuerInstitutionId: sisPayload?.issuerInstitutionId ?? institutionId,
    recipientInstitutionId: sisPayload?.recipientInstitutionId ?? "recipient-institution",
    pseudonymousLearnerRef: sisPayload?.pseudonymousLearnerRef ?? "lrn-pseudonymous-001",
    canonicalRecordId: sisPayload?.canonicalRecordId ?? "rec-canonical-001",
  };
  const validation = validateInstitutionalSisRecordPayload(normalizedPayload);
  if (tenantId && normalizedPayload.tenantId !== tenantId) {
    throw new Error("SIS exchange tenant mismatch");
  }
  if (institutionId && normalizedPayload.issuerInstitutionId !== institutionId) {
    throw new Error("SIS exchange issuer institution mismatch");
  }

  const headers = {
    "content-type": "application/json",
    "x-omnied-tenant-id": normalizedPayload.tenantId,
    "x-omnied-institution-id": normalizedPayload.issuerInstitutionId,
    "x-omnied-record-digest": validation.canonicalDigest,
  };
  if (typeof idempotencyKey === "string" && idempotencyKey.trim()) {
    headers["idempotency-key"] = idempotencyKey.trim();
  }
  if (typeof sisAuthToken === "string" && sisAuthToken.trim()) {
    headers["authorization"] = "Bearer " + sisAuthToken.trim();
  }

  const retryKey = idempotencyKey && idempotencyKey.trim()
    ? idempotencyKey.trim()
    : validation.canonicalDigest;
  const managedStore = !dispatchStore && dispatchDbPath ? createDurableSisDispatchStore({ dbPath: dispatchDbPath }) : null;
  const activeStore = dispatchStore ?? managedStore;
  const effectiveIdempotencyKey = typeof idempotencyKey === "string" && idempotencyKey.trim()
    ? idempotencyKey.trim()
    : null;
  const priorRecord = activeStore && effectiveIdempotencyKey
    ? activeStore.getAttemptRecord(effectiveIdempotencyKey)
    : null;

  if (priorRecord && priorRecord.canonical_digest !== validation.canonicalDigest) {
    if (managedStore) managedStore.close();
    throw new Error("SIS idempotency key reused with different canonical payload digest");
  }
  if (priorRecord && priorRecord.status === "VERIFIED") {
    if (managedStore) managedStore.close();
    return Object.freeze({
      delivered: true,
      status: "VERIFIED",
      quarantined: false,
      deduplicated: true,
      httpStatus: priorRecord.last_http_status,
      attempts: priorRecord.attempts,
      canonicalDigest: validation.canonicalDigest,
      responseDigest: priorRecord.response_digest,
      isSimulatedOrLocal: endpointCheck.isSimulatedOrLocal,
      retrySchedule: [],
    });
  }
  if (priorRecord && priorRecord.quarantined === 1) {
    if (managedStore) managedStore.close();
    return Object.freeze({
      delivered: false,
      status: "QUARANTINED",
      quarantined: true,
      deduplicated: true,
      httpStatus: priorRecord.last_http_status,
      attempts: priorRecord.attempts,
      canonicalDigest: validation.canonicalDigest,
      responseDigest: priorRecord.response_digest,
      isSimulatedOrLocal: endpointCheck.isSimulatedOrLocal,
      reason: priorRecord.last_error || "non_retryable_sis_response_quarantined",
      retrySchedule: [],
    });
  }

  const retrySchedule = [];
  let attempt = priorRecord ? Number(priorRecord.attempts) : 0;
  const persistState = ({ status, quarantined, httpStatus, lastError, responseDigest, nextRetryAt }) => {
    if (!activeStore || !effectiveIdempotencyKey) return;
    activeStore.upsertAttemptRecord({
      idempotencyKey: effectiveIdempotencyKey,
      tenantId: normalizedPayload.tenantId,
      institutionId: normalizedPayload.issuerInstitutionId,
      canonicalDigest: validation.canonicalDigest,
      status,
      quarantined,
      attempts: attempt,
      lastHttpStatus: httpStatus ?? null,
      lastError: lastError ?? null,
      responseDigest: responseDigest ?? null,
      nextRetryAt: nextRetryAt ?? null,
      updatedAt: new Date(nowMs).toISOString(),
    });
  };

  while (attempt < maxAttempts) {
    attempt += 1;
    const signal = typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(timeoutMs) : undefined;
    try {
      const res = await fetchImpl(sisEndpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(normalizedPayload),
        ...(signal ? { signal } : {}),
      });
      const bodyText = typeof res?.text === "function"
        ? await res.text()
        : (typeof res?.json === "function" ? JSON.stringify(await res.json()) : "");
      const responseDigest = crypto.createHash("sha256").update(bodyText || "").digest("hex");

      if (res && res.ok) {
        persistState({ status: "VERIFIED", quarantined: false, httpStatus: res.status, lastError: null, responseDigest, nextRetryAt: null });
        if (managedStore) managedStore.close();
        return Object.freeze({
          delivered: true,
          status: "VERIFIED",
          quarantined: false,
          httpStatus: res.status,
          attempts: attempt,
          canonicalDigest: validation.canonicalDigest,
          responseDigest,
          isSimulatedOrLocal: endpointCheck.isSimulatedOrLocal,
          retrySchedule,
        });
      }

      const httpStatus = Number(res?.status ?? 0);
      const isNonRetryable = httpStatus === 400 || httpStatus === 401 || httpStatus === 403 || httpStatus === 409 || httpStatus === 422;
      if (isNonRetryable || attempt >= maxAttempts) {
        const finalStatus = isNonRetryable ? "QUARANTINED" : "FAILED_EXHAUSTED";
        const finalReason = isNonRetryable ? "non_retryable_sis_response_quarantined" : "sis_retry_budget_exhausted";
        persistState({ status: finalStatus, quarantined: isNonRetryable, httpStatus, lastError: finalReason, responseDigest, nextRetryAt: null });
        if (managedStore) managedStore.close();
        return Object.freeze({
          delivered: false,
          status: finalStatus,
          quarantined: isNonRetryable,
          httpStatus,
          attempts: attempt,
          canonicalDigest: validation.canonicalDigest,
          responseDigest,
          isSimulatedOrLocal: endpointCheck.isSimulatedOrLocal,
          reason: finalReason,
          retrySchedule,
        });
      }

      const backoff = computeRetryBackoff({
        attemptCount: attempt,
        idempotencyKey: retryKey,
        nowIso: new Date(nowMs).toISOString(),
      });
      retrySchedule.push(backoff);
      persistState({ status: "RETRY_PENDING", quarantined: false, httpStatus, lastError: "transient_sis_http_" + httpStatus, responseDigest, nextRetryAt: backoff.next_retry_at });
    } catch (err) {
      const safeReason = err instanceof Error ? err.message.replace(/Bearers+[^s]+/gi, "Bearer [REDACTED]") : "transport_error";
      if (attempt >= maxAttempts) {
        persistState({ status: "FAILED_EXHAUSTED", quarantined: false, httpStatus: null, lastError: safeReason, responseDigest: null, nextRetryAt: null });
        if (managedStore) managedStore.close();
        return Object.freeze({
          delivered: false,
          status: "FAILED_EXHAUSTED",
          quarantined: false,
          httpStatus: null,
          attempts: attempt,
          canonicalDigest: validation.canonicalDigest,
          responseDigest: null,
          isSimulatedOrLocal: endpointCheck.isSimulatedOrLocal,
          reason: safeReason,
          retrySchedule,
        });
      }
      const backoff = computeRetryBackoff({
        attemptCount: attempt,
        idempotencyKey: retryKey,
        nowIso: new Date(nowMs).toISOString(),
      });
      retrySchedule.push(backoff);
      persistState({ status: "RETRY_PENDING", quarantined: false, httpStatus: null, lastError: safeReason, responseDigest: null, nextRetryAt: backoff.next_retry_at });
    }
  }
  if (managedStore) managedStore.close();
}
