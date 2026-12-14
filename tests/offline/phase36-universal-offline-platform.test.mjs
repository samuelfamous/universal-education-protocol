import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  initializeLocalDeviceJournalDatabase,
  createSqliteLocalActionJournalRepository,
  createLocalActionJournalService,
  createOfflineSynchronizationService,
  createUniversalOfflineRuntime,
  DOMAIN_SYNC_PRIORITY,
  OFFLINE_UX_STATUS,
  assertCrossDomainBoundary,
  projectOfflineUserExperienceState,
  LOCAL_ACTION_STATE
} from "../../src/offline/index.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-p36-01"
};

function makeHarness() {
  const db = new DatabaseSync(":memory:");
  initializeLocalDeviceJournalDatabase(db);
  const repo = createSqliteLocalActionJournalRepository(db);
  const journal = createLocalActionJournalService({ repository: repo });
  const syncedOrder = [];
  const syncService = createOfflineSynchronizationService({
    journalService: journal,
    resolveTrustedScope: async (action) => ({
      tenant_id: action.tenant_id,
      institution_id: action.record_owner_institution_id,
      platform_system_scope: action.platform_system_scope,
      actor_ref: action.actor_ref
    }),
    resolveAuthorizationEvidence: async () => ({ token: "ev-tok-01" }),
    submitAuthorizedEvent: async ({ command_envelope }) => {
      syncedOrder.push(command_envelope.payload.action_id);
      return {
        submission_id: "sub-" + command_envelope.payload.action_id,
        disposition: "PENDING",
        identity_result: "FIRST_SEEN",
        server_evidence_ref: "ev-" + command_envelope.payload.action_id
      };
    },
    verifyServerDisposition: async () => ({ verified: true })
  });
  return { db, journal, syncService, syncedOrder };
}

test("Phase 36.1–36.3: universal runtime captures multi-domain actions and orchestrates priority + dependencies", async () => {
  const { db, journal, syncService, syncedOrder } = makeHarness();
  const runtime = createUniversalOfflineRuntime({
    journalService: journal,
    synchronizationService: syncService
  });

  const collab = runtime.recordDomainAction("collaboration", {
    ...scope,
    device_sequence: 1,
    actor_ref: "actor:teacher-01",
    thread_id: "thr-1",
    contributor_ref: "actor:teacher-01",
    note_seq: 1,
    summary: "Peer note on lesson pacing",
    captured_at: "2026-12-13T13:00:00Z",
    authority_revision: 8,
    authority_expires_at: "2026-12-14T13:00:00Z"
  }, { nowMs: Date.parse("2026-12-13T13:05:00Z") });

  const ops = runtime.recordDomainAction("institutional_operations", {
    ...scope,
    device_sequence: 2,
    actor_ref: "actor:ops-01",
    facility_ref: "fac-north",
    task_code: "GENERATOR-CHECK",
    cycle_ref: "2026-W50",
    status_label: "FUEL-VERIFIED",
    captured_at: "2026-12-13T13:01:00Z",
    authority_revision: 8,
    authority_expires_at: "2026-12-14T13:00:00Z"
  }, { nowMs: Date.parse("2026-12-13T13:05:00Z") });

  const assessment = runtime.recordDomainAction("assessment", {
    ...scope,
    device_sequence: 3,
    actor_ref: "actor:teacher-01",
    assessment_id: "quiz-101",
    learner_ref: "learner-042",
    attempt_number: 1,
    score: 92,
    captured_at: "2026-12-13T13:02:00Z",
    authority_revision: 8,
    authority_expires_at: "2026-12-14T13:00:00Z"
  }, { nowMs: Date.parse("2026-12-13T13:05:00Z") });

  assert.equal(collab.authoritative_acceptance, false);
  assert.ok(DOMAIN_SYNC_PRIORITY.child_safeguarding > DOMAIN_SYNC_PRIORITY.institutional_operations);
  assert.ok(DOMAIN_SYNC_PRIORITY.institutional_operations > DOMAIN_SYNC_PRIORITY.assessment);
  assert.ok(DOMAIN_SYNC_PRIORITY.assessment > DOMAIN_SYNC_PRIORITY.collaboration);

  const result = await runtime.orchestrateCrossDomainSync({
    localScope: scope,
    dependsOnByActionId: {
      [collab.action.action_id]: [assessment.action.action_id]
    },
    nowIso: "2026-12-13T13:05:00Z"
  });

  assert.equal(result.synchronized_count, 3);
  assert.equal(syncedOrder[0], ops.action.action_id);
  assert.equal(syncedOrder[1], assessment.action.action_id);
  assert.equal(syncedOrder[2], collab.action.action_id);
  db.close();
});

test("Phase 36.4–36.6: multi-device continuity handoff, offline UX projection, and cross-domain boundary guards", () => {
  const { db, journal, syncService } = makeHarness();
  const runtime = createUniversalOfflineRuntime({
    journalService: journal,
    synchronizationService: syncService
  });

  const cache = new Map([["draft-1", { value: "transient-educator-draft" }]]);
  const handoff = runtime.createDeviceContinuityHandoff({
    sourceScope: scope,
    targetDeviceId: "device-p36-02",
    nextActorRef: "actor:teacher-02",
    sessionCacheMap: cache,
    issuedAt: "2026-12-13T13:10:00Z"
  });
  assert.equal(cache.size, 0);
  assert.equal(handoff.session_cache_cleared, true);

  const accepted = runtime.acceptDeviceContinuityHandoff({
    handoff,
    targetScope: { ...scope, device_id: "device-p36-02" }
  });
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.actor_ref, "actor:teacher-02");

  assert.throws(() =>
    runtime.acceptDeviceContinuityHandoff({
      handoff,
      targetScope: { ...scope, tenant_id: "tenant-other-99", device_id: "device-p36-02" }
    })
  );

  const uxState = projectOfflineUserExperienceState({
    actions: [
      { lifecycle_state: LOCAL_ACTION_STATE.QUEUED, authoritative_acceptance: false },
      { lifecycle_state: LOCAL_ACTION_STATE.PENDING, authoritative_acceptance: false },
      { lifecycle_state: LOCAL_ACTION_STATE.ACCEPTED, authoritative_acceptance: true }
    ],
    connectionProfile: "METERED_CONSTRAINED",
    hasActiveDeviceTrust: true
  });
  assert.equal(uxState.primary_status, OFFLINE_UX_STATUS.PENDING_SERVER_DISPOSITION);
  assert.equal(uxState.authoritative_acceptance_guaranteed, false);
  assert.equal(uxState.counts.saved_locally_unverified, 1);
  assert.equal(uxState.counts.pending_server_disposition, 1);
  assert.equal(uxState.counts.institutionally_accepted, 1);

  assert.throws(() =>
    assertCrossDomainBoundary({
      localScope: scope,
      action: { ...scope, record_owner_institution_id: "inst-other-01", domain: "assessment" }
    })
  );
  db.close();
});
