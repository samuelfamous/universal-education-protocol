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
