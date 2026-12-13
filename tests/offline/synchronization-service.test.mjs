import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { validateMessageEnvelope } from "../../src/validation/uep-validators.mjs";
import { LOCAL_ACTION_STATE } from "../../src/offline/local-action-lifecycle.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import {
  buildSynchronizationCommandEnvelope,
  createOfflineSynchronizationService
} from "../../src/offline/synchronization-service.mjs";

const scopeLagos = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-android-07"
};

function createTestHarness() {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });
  return { db, journalService };
}

function sampleActionInput(overrides = {}) {
  return {
    action_id: "act-sync-001",
    event_id: "evt-sync-001",
    idempotency_key: "idem-sync-001",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    device_id: "device-android-07",
    device_sequence: 1,
    actor_ref: "actor:teacher-07",
    domain: "learning_and_curriculum",
    operation_type: "lesson.progress.record",
    event_type: "education.lesson.progress_recorded",
    captured_at: "2026-12-11T09:00:00Z",
    authority_revision: 4,
    authority_expires_at: "2026-12-12T09:00:00Z",
    queue_immediately: true,
    payload: { lesson_id: "les-01", status: "completed" },
    ...overrides
  };
}

test("synchronizes queued action to PENDING, rejects unverified acceptance, and accepts only after independent disposition verification", async () => {
  const { db, journalService } = createTestHarness();
  const nowMs = Date.parse("2026-12-11T10:00:00Z");

  const captured = journalService.captureOfflineAction(sampleActionInput(), { nowMs });
  const previewEnvelope = buildSynchronizationCommandEnvelope(captured, {
    nowIso: "2026-12-11T10:05:00Z",
    messageId: "msg-preview-01"
  });
  assert.equal(validateMessageEnvelope(previewEnvelope).valid, true);

  const syncService = createOfflineSynchronizationService({
    journalService,
    getCurrentAuthorityRevision: async () => 4,
    resolveTrustedScope: async () => ({
      tenant_id: "tenant-ng-01",
      record_scope: "institution_scoped",
      record_owner_institution_id: "inst-lagos-01"
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: async ({ action, server_submission_id, disposition, disposition_proof }) => ({
      verified:
        disposition_proof === `sig:${action.tenant_id}:${action.institution_id}:${action.event_id}:${server_submission_id}:${disposition}`
    }),
    submitAuthorizedEvent: async () => ({
      status: "accepted",
      submission_id: "sub-uep-001",
      server_evidence_ref: "uep-ev-sub-001",
      disposition: "PENDING",
      identity_result: "FIRST_SEEN",
      authoritative_acceptance: false
    })
  });

  const syncResult = await syncService.synchronizeAction("act-sync-001", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:05:00Z"
  });

  assert.equal(syncResult.status, "awaiting_disposition");
  assert.equal(syncResult.authoritative_acceptance, false);
  assert.equal(syncResult.action.lifecycle_state, LOCAL_ACTION_STATE.PENDING);

  // Forged or unverified disposition proof is rejected before updating local acceptance
  await assert.rejects(
    () =>
      syncService.reconcileDispositionUpdate({
        action_id: "act-sync-001",
        localScope: scopeLagos,
        server_submission_id: "sub-uep-001",
        disposition: "ACCEPTED",
        server_evidence_ref: "uep-ev-disp-001",
        disposition_proof: "forged-proof",
        observed_authority_revision: 4,
        occurred_at: "2026-12-11T10:09:00Z"
      }),
    /Server disposition verification failed/
  );

  // Cryptographically bound proof succeeds and marks authoritative_acceptance = true
  const reconciled = await syncService.reconcileDispositionUpdate({
    action_id: "act-sync-001",
    localScope: scopeLagos,
    server_submission_id: "sub-uep-001",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-disp-001",
    disposition_proof: "sig:tenant-ng-01:inst-lagos-01:evt-sync-001:sub-uep-001:ACCEPTED",
    observed_authority_revision: 4,
    occurred_at: "2026-12-11T10:10:00Z"
  });

  assert.equal(reconciled.status, "accepted");
  assert.equal(reconciled.authoritative_acceptance, true);
  assert.equal(reconciled.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);

  journalService.close();
  db.close();
});

test("blocks synchronization when offline authority is missing or stale and preserves retry identity", async () => {
  const { db, journalService } = createTestHarness();
  const nowMs = Date.parse("2026-12-11T10:00:00Z");

  journalService.captureOfflineAction(
    sampleActionInput({
      action_id: "act-no-auth",
      event_id: "evt-no-auth",
      idempotency_key: "idem-no-auth",
      device_sequence: 1,
      authority_revision: null,
      authority_expires_at: null
    }),
    { nowMs }
  );
  journalService.captureOfflineAction(
    sampleActionInput({
      action_id: "act-retry",
      event_id: "evt-retry",
      idempotency_key: "idem-retry",
      device_sequence: 2
    }),
    { nowMs }
  );

  let attempt = 0;
  const syncService = createOfflineSynchronizationService({
    journalService,
    messageIdFactory: () => `msg-attempt-${attempt + 1}`,
    resolveTrustedScope: async () => ({
      tenant_id: "tenant-ng-01",
      record_scope: "institution_scoped",
      record_owner_institution_id: "inst-lagos-01"
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: async () => ({ verified: true }),
    submitAuthorizedEvent: async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error("socket hang up");
      }
      return {
        status: "accepted",
        submission_id: "sub-uep-002",
        server_evidence_ref: "uep-ev-sub-002",
        disposition: "PENDING",
        identity_result: "FIRST_SEEN",
        authoritative_acceptance: false
      };
    }
  });

  const missingAuthRes = await syncService.synchronizeAction("act-no-auth", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:05:00Z"
  });
  assert.equal(missingAuthRes.status, "blocked_missing_authority");
  assert.equal(missingAuthRes.authoritative_acceptance, false);

  const firstRetry = await syncService.synchronizeAction("act-retry", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:05:00Z"
  });
  assert.equal(firstRetry.status, "retry_required");
  assert.equal(firstRetry.action.lifecycle_state, LOCAL_ACTION_STATE.RETRY_REQUIRED);

  const secondRetry = await syncService.synchronizeAction("act-retry", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:06:00Z"
  });
  assert.equal(secondRetry.status, "awaiting_disposition");
  assert.equal(secondRetry.action.attempt_count, 2);
  assert.equal(secondRetry.action.event_id, "evt-retry");

  journalService.close();
  db.close();
});

test("rejects missing server submission_id, invalid disposition/identity_result, and sanitizes raw error messages in retry history", async () => {
  const { db, journalService } = createTestHarness();
  const nowMs = Date.parse("2026-12-11T10:00:00Z");

  const captured = journalService.captureOfflineAction(
    sampleActionInput({
      action_id: "act-contract-hardening",
      event_id: "evt-contract-hardening",
      idempotency_key: "idem-contract-hardening",
      device_sequence: 1
    }),
    { nowMs }
  );

  const diagnostics = [];
  let mode = "secret_error";
  let attemptIdx = 0;

  const syncService = createOfflineSynchronizationService({
    journalService,
    messageIdFactory: () => `msg-hardening-${++attemptIdx}`,
    onDiagnosticEvent: (evt) => diagnostics.push(evt),
    resolveTrustedScope: async () => ({
      tenant_id: "tenant-ng-01",
      record_scope: "institution_scoped",
      record_owner_institution_id: "inst-lagos-01"
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: async () => ({ verified: true }),
    submitAuthorizedEvent: async () => {
      if (mode === "secret_error") {
        throw new Error("Bearer secret-jwt-token-999 leaked from upstream socket");
      }
      if (mode === "missing_sub_id") {
        return { disposition: "PENDING", identity_result: "FIRST_SEEN" };
      }
      if (mode === "unverified_accepted") {
        return { submission_id: "sub-001", disposition: "ACCEPTED", identity_result: "FIRST_SEEN" };
      }
      return {
        submission_id: "sub-hardening-001",
        disposition: "PENDING",
        identity_result: "FIRST_SEEN"
      };
    }
  });

  // 1. Sensitive error message never persists in journal transition history
  const r1 = await syncService.synchronizeAction("act-contract-hardening", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:05:00Z"
  });
  assert.equal(r1.status, "retry_required");
  assert.equal(r1.failure_code, "TRANSPORT_OR_SUBMISSION_FAILURE");
  assert.equal(r1.retry_identity.attempt_message_id, "msg-hardening-1");
  assert.equal(r1.retry_identity.event_id, "evt-contract-hardening");
  assert.equal(r1.retry_identity.idempotency_key, "idem-contract-hardening");

  const historyAfterR1 = journalService.getTransitionHistory("act-contract-hardening", scopeLagos);
  const serializedHistory = JSON.stringify(historyAfterR1);
  assert.equal(serializedHistory.includes("secret-jwt-token-999"), false);
  assert.equal(diagnostics.length, 1);

  // 2. Missing submission_id fails closed to RETRY_REQUIRED without fabricating sub-unassigned-*
  mode = "missing_sub_id";
  const r2 = await syncService.synchronizeAction("act-contract-hardening", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:06:00Z"
  });
  assert.equal(r2.status, "retry_required");
  assert.equal(r2.failure_code, "MISSING_SERVER_SUBMISSION_ID");
  assert.equal(r2.action.server_submission_id, null);

  // 3. Unverified ACCEPTED disposition during initial ingestion is rejected fail-closed
  mode = "unverified_accepted";
  const r3 = await syncService.synchronizeAction("act-contract-hardening", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:07:00Z"
  });
  assert.equal(r3.status, "retry_required");
  assert.equal(r3.failure_code, "INVALID_SERVER_INGESTION_RESPONSE");
  assert.equal(r3.action.authoritative_acceptance, false);

  // 4. Valid server response preserves original event_id, idempotency_key, and payload_digest across 4 attempts
  mode = "valid";
  const r4 = await syncService.synchronizeAction("act-contract-hardening", {
    localScope: scopeLagos,
    nowIso: "2026-12-11T10:08:00Z"
  });
  assert.equal(r4.status, "awaiting_disposition");
  assert.equal(r4.action.attempt_count, 4);
  assert.equal(r4.action.event_id, captured.event_id);
  assert.equal(r4.action.idempotency_key, captured.idempotency_key);
  assert.equal(r4.action.payload_digest, captured.payload_digest);
  assert.equal(r4.action.server_submission_id, "sub-hardening-001");

  journalService.close();
  db.close();
});
