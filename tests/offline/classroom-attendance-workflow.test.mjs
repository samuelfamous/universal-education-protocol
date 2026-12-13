import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { LOCAL_ACTION_STATE } from "../../src/offline/local-action-lifecycle.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import { createOfflineSynchronizationService } from "../../src/offline/synchronization-service.mjs";
import {
  ALLOWED_ATTENDANCE_STATUSES,
  createClassroomAttendanceWorkflow
} from "../../src/offline/classroom-attendance-workflow.mjs";

const scopeLagosGate = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-02",
  device_id: "tablet-gate-01"
};

function makeHarness({ authorityRevision = 3 } = {}) {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });
  let counter = 0;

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
      verified: disposition_proof === "verified-attendance-proof"
    }),
    submitAuthorizedEvent: async () => {
      counter += 1;
      return {
        status: "accepted",
        submission_id: `sub-att-00${counter}`,
        server_evidence_ref: `ev-att-sub-00${counter}`,
        disposition: "PENDING",
        identity_result: "FIRST_SEEN",
        authoritative_acceptance: false
      };
    }
  });

  const workflow = createClassroomAttendanceWorkflow({
    journalService,
    synchronizationService: syncService
  });

  return { db, journalService, workflow };
}

function sampleAttendance(overrides = {}) {
  return {
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-02",
    device_id: "tablet-gate-01",
    device_sequence: 1,
    actor_ref: "actor:teacher-09",
    session_id: "class-math-101-morning",
    session_date: "2026-12-11",
    learner_ref: "learner:student-105",
    attendance_status: "present",
    captured_at: "2026-12-11T08:15:00Z",
    authority_revision: 3,
    authority_expires_at: "2026-12-12T08:15:00Z",
    ...overrides
  };
}

test("records offline classroom attendance, syncs batch to PENDING, and reconciles verified ACCEPTED disposition", async () => {
  const { db, journalService, workflow } = makeHarness();
  const nowMs = Date.parse("2026-12-11T08:20:00Z");

  assert.deepEqual(ALLOWED_ATTENDANCE_STATUSES, [
    "present",
    "absent",
    "late",
    "excused"
  ]);

  const first = workflow.recordOfflineAttendance(sampleAttendance(), { nowMs });
  const second = workflow.recordOfflineAttendance(
    sampleAttendance({
      device_sequence: 2,
      learner_ref: "learner:student-106",
      attendance_status: "late",
      minutes_late: 12,
      notes: "Bus delay"
    }),
    { nowMs }
  );

  assert.equal(first.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);
  assert.equal(first.authoritative_acceptance, false);
  assert.equal(second.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);

  const listed = workflow.listInstitutionAttendanceActions(scopeLagosGate);
  assert.equal(listed.length, 2);

  const batchResults = await workflow.syncInstitutionAttendanceQueue({
    localScope: scopeLagosGate,
    nowIso: "2026-12-11T09:00:00Z"
  });
  assert.equal(batchResults.length, 2);
  assert.equal(batchResults[0].status, "awaiting_disposition");
  assert.equal(batchResults[0].authoritative_acceptance, false);

  const accepted = await workflow.reconcileAttendanceDisposition({
    action_id: first.action.action_id,
    localScope: scopeLagosGate,
    server_submission_id: "sub-att-001",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-att-disp-001",
    disposition_proof: "verified-attendance-proof",
    observed_authority_revision: 3,
    occurred_at: "2026-12-11T09:05:00Z"
  });
  assert.equal(accepted.authoritative_acceptance, true);
  assert.equal(accepted.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);

  journalService.close();
  db.close();
});
