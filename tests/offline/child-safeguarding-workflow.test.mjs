import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  createSqliteLocalActionJournalRepository,
  createLocalActionJournalService,
  createOfflineSynchronizationService,
  createOfflineConflictRegistry,
  createChildSafeguardingWorkflow,
  SAFEGUARDING_EVENT_TYPES,
  OFFLINE_CONFLICT_CLASSIFICATION,
  CONFLICT_RESOLUTION_DISPOSITION,
  LOCAL_ACTION_STATE
} from "../../src/offline/index.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "tablet-gate-sg-01"
};

function makeHarness({ trustState = "ACTIVE", verifyLiveSafeguardingToken = null } = {}) {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });
  const conflictRegistry = createOfflineConflictRegistry();

  const syncService = createOfflineSynchronizationService({
    journalService,
    getCurrentAuthorityRevision: async () => 8,
    resolveTrustedScope: async (action) => ({
      tenant_id: action.tenant_id,
      record_scope: "institution_scoped",
      record_owner_institution_id: action.record_owner_institution_id
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: async ({ disposition_proof }) => ({
      verified: disposition_proof === "verified-sg-proof"
    }),
    submitAuthorizedEvent: async () => ({
      status: "accepted",
      submission_id: "sub-sg-001",
      server_evidence_ref: "ev-sg-sub-001",
      disposition: "PENDING",
      identity_result: "FIRST_SEEN",
      authoritative_acceptance: false
    })
  });

  const workflow = createChildSafeguardingWorkflow({
    journalService,
    synchronizationService: syncService,
    conflictRegistry,
    verifyLiveSafeguardingToken,
    requireFreshAuthority: true,
    getDeviceTrustState: () => trustState
  });

  return { db, journalService, conflictRegistry, workflow };
}

test("child safeguarding workflow allows unverified pickup intake as PENDING_INSTITUTIONAL_VERIFICATION and blocks unverified pickup authorization", async () => {
  const { db, journalService, conflictRegistry, workflow } = makeHarness();
  const nowMs = Date.parse("2026-12-13T12:00:00Z");

  assert.equal(SAFEGUARDING_EVENT_TYPES.includes("pickup_request_intake"), true);

  // 1. Offline unverified pickup claim with pickup_authorized=true is blocked fail-closed and logged as SAFEGUARDING_HOLD
  assert.throws(
    () =>
      workflow.recordOfflineSafeguardingEvent(
        {
          ...scope,
          device_sequence: 1,
          actor_ref: "actor:gate-staff-01",
          learner_ref: "learner:child-77",
          safeguarding_event_type: "pickup_request_intake",
          incident_ref: "inc-pickup-01",
          pickup_authorized: true,
          captured_at: "2026-12-13T11:55:00Z",
          authority_revision: 8,
          authority_expires_at: "2026-12-14T11:55:00Z"
        },
        { nowMs }
      ),
    /cannot authorize child pickup/i
  );

  const openHolds = conflictRegistry.listConflicts(scope, { status: "OPEN" });
  assert.equal(openHolds.length, 1);
  assert.equal(openHolds[0].classification, OFFLINE_CONFLICT_CLASSIFICATION.SAFEGUARDING_HOLD);
  assert.equal(openHolds[0].requires_dual_reviewer, true);

  // Dual human reviewer signoff resolves the safeguarding hold
  const r1 = conflictRegistry.resolveConflict({
    conflict_id: openHolds[0].conflict_id,
    localScope: scope,
    reviewer_actor_ref: "actor:dsl-01",
    reviewer_role: "designated_safeguarding_lead",
    disposition: CONFLICT_RESOLUTION_DISPOSITION.REJECT_LOCAL_ACTION,
    rationale: "Blocked offline unverified pickup authorization"
  });
  assert.equal(r1.status, "PENDING_SECOND_REVIEWER");

  const r2 = conflictRegistry.resolveConflict({
    conflict_id: openHolds[0].conflict_id,
    localScope: scope,
    reviewer_actor_ref: "actor:principal-01",
    reviewer_role: "headteacher",
    disposition: CONFLICT_RESOLUTION_DISPOSITION.REJECT_LOCAL_ACTION,
    rationale: "Confirmed safeguarding hold closure"
  });
  assert.equal(r2.status, "RESOLVED");

  // 2. Unverified pickup intake (without claiming authorization) succeeds idempotently and syncs to PENDING
  const intakeInput = {
    ...scope,
    device_sequence: 2,
    actor_ref: "actor:gate-staff-01",
    learner_ref: "learner:child-77",
    safeguarding_event_type: "pickup_request_intake",
    incident_ref: "inc-pickup-02",
    guardian_ref: "guardian:uncle-02",
    notes: "Awaiting live guardian verification",
    captured_at: "2026-12-13T11:58:00Z",
    authority_revision: 8,
    authority_expires_at: "2026-12-14T11:58:00Z"
  };

  const first = workflow.recordOfflineSafeguardingEvent(intakeInput, { nowMs });
  assert.equal(first.deduplicated, false);
  assert.equal(first.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);
  assert.equal(first.authoritative_acceptance, false);

  const replay = workflow.recordOfflineSafeguardingEvent(intakeInput, { nowMs });
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.action.action_id, first.action.action_id);

  const synced = await workflow.syncSafeguardingAction(first.action.action_id, {
    localScope: scope,
    nowIso: "2026-12-13T12:02:00Z"
  });
  assert.equal(synced.status, "awaiting_disposition");
  assert.equal(synced.authoritative_acceptance, false);

  journalService.close();
  db.close();
});

test("child safeguarding workflow blocks capture when device trust state is REVOKED or authority is expired", () => {
  const revokedHarness = makeHarness({ trustState: "REVOKED" });
  const nowMs = Date.parse("2026-12-13T12:00:00Z");

  assert.throws(
    () =>
      revokedHarness.workflow.recordOfflineSafeguardingEvent(
        {
          ...scope,
          device_sequence: 1,
          actor_ref: "actor:gate-staff-01",
          learner_ref: "learner:child-77",
          safeguarding_event_type: "welfare_check",
          incident_ref: "inc-welfare-01",
          captured_at: "2026-12-13T11:55:00Z",
          authority_revision: 8,
          authority_expires_at: "2026-12-14T11:55:00Z"
        },
        { nowMs }
      ),
    /Device trust state REVOKED blocks offline domain action capture/i
  );
  revokedHarness.journalService.close();
  revokedHarness.db.close();

  const activeHarness = makeHarness({ trustState: "ACTIVE" });
  assert.throws(
    () =>
      activeHarness.workflow.recordOfflineSafeguardingEvent(
        {
          ...scope,
          device_sequence: 1,
          actor_ref: "actor:gate-staff-01",
          learner_ref: "learner:child-77",
          safeguarding_event_type: "welfare_check",
          incident_ref: "inc-welfare-02",
          captured_at: "2026-12-13T11:55:00Z",
          authority_revision: 8,
          authority_expires_at: "2026-12-13T11:59:00Z"
        },
        { nowMs }
      ),
    /authority snapshot has expired/i
  );
  activeHarness.journalService.close();
  activeHarness.db.close();
});
