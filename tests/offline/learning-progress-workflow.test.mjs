import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { LOCAL_ACTION_STATE } from "../../src/offline/local-action-lifecycle.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import { createOfflineSynchronizationService } from "../../src/offline/synchronization-service.mjs";
import { createLearningProgressWorkflow } from "../../src/offline/learning-progress-workflow.mjs";

const scopeAbuja = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-abuja-01",
  device_id: "tablet-classroom-02"
};

function makeHarness({ authorityRevision = 2 } = {}) {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });
  const syncService = createOfflineSynchronizationService({
    journalService,
    getCurrentAuthorityRevision: async () => authorityRevision,
    resolveTrustedScope: async (action) => ({
      tenant_id: action.tenant_id,
      record_scope: action.record_scope,
      record_owner_institution_id: action.record_owner_institution_id
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: async ({ disposition_proof }) => ({
      verified: disposition_proof === "verified-progress-proof"
    }),
    submitAuthorizedEvent: async () => ({
      status: "accepted",
      submission_id: "sub-progress-001",
      server_evidence_ref: "ev-progress-sub-001",
      disposition: "PENDING",
      identity_result: "FIRST_SEEN",
      authoritative_acceptance: false
    })
  });
  const workflow = createLearningProgressWorkflow({
    journalService,
    synchronizationService: syncService
  });
  return { db, journalService, workflow };
}

test("records offline learning progress while disconnected without claiming institutional acceptance", async () => {
  const { db, journalService, workflow } = makeHarness();
  const nowMs = Date.parse("2026-12-11T14:00:00Z");

  const captured = workflow.recordOfflineProgress(
    {
      tenant_id: "tenant-ng-01",
      institution_id: "inst-abuja-01",
      device_id: "tablet-classroom-02",
      device_sequence: 1,
      actor_ref: "actor:educator-12",
      learner_ref: "learner:student-401",
      lesson_id: "lesson-fractions-part-2",
      status: "completed",
      completion_percent: 100,
      notes: "Completed offline worksheet",
      captured_at: "2026-12-11T13:45:00Z",
      authority_revision: 2,
      authority_expires_at: "2026-12-12T13:45:00Z"
    },
    { nowMs }
  );

  assert.equal(captured.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);
  assert.equal(captured.authoritative_acceptance, false);

  const scopedActions = workflow.listInstitutionProgressActions(scopeAbuja);
  assert.equal(scopedActions.length, 1);

  const syncResult = await workflow.syncProgressAction(captured.action.action_id, {
    localScope: scopeAbuja,
    nowIso: "2026-12-11T14:05:00Z"
  });
  assert.equal(syncResult.status, "awaiting_disposition");
  assert.equal(syncResult.authoritative_acceptance, false);

  const accepted = await workflow.reconcileProgressDisposition({
    action_id: captured.action.action_id,
    localScope: scopeAbuja,
    server_submission_id: "sub-progress-001",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-progress-disp-001",
    disposition_proof: "verified-progress-proof",
    observed_authority_revision: 2,
    occurred_at: "2026-12-11T14:10:00Z"
  });
  assert.equal(accepted.authoritative_acceptance, true);
  assert.equal(accepted.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);

  journalService.close();
  db.close();
});
