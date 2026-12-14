import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  createSqliteLocalActionJournalRepository,
  createLocalActionJournalService,
  createOfflineSynchronizationService,
  createResumableSyncCoordinator,
  createOfflineConflictRegistry,
  OFFLINE_CONFLICT_CLASSIFICATION,
  CONFLICT_RESOLUTION_DISPOSITION,
  LOCAL_ACTION_STATE
} from '../../src/offline/index.mjs';

const scope = { tenant_id: 'tenant-ng-01', institution_id: 'inst-lagos-01', device_id: 'device-sync-01' };

function makeAction(seq, overrides = {}) {
  return {
    action_id: 'act-res-' + seq,
    event_id: 'evt-res-' + seq,
    idempotency_key: 'idem-res-' + seq,
    ...scope,
    device_sequence: seq,
    actor_ref: 'actor:teacher-01',
    domain: 'learning_and_curriculum',
    operation_type: 'lesson.progress.record',
    event_type: 'education.lesson.progress_recorded',
    captured_at: '2026-12-13T12:00:00Z',
    authority_revision: 5,
    authority_expires_at: '2026-12-14T12:00:00Z',
    queue_immediately: true,
    payload: { lesson_id: 'les-' + seq, status: 'completed' },
    ...overrides
  };
}

test('resumable sync halts at interrupted transfer, records backoff checkpoint, and resumes without duplicate upload', async () => {
  const db = new DatabaseSync(':memory:');
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  journalService.captureOfflineAction(makeAction(1), {
    nowMs: Date.parse('2026-12-13T12:00:00Z')
  });
  journalService.captureOfflineAction(makeAction(2), {
    nowMs: Date.parse('2026-12-13T12:00:00Z')
  });
  journalService.captureOfflineAction(makeAction(3), {
    nowMs: Date.parse('2026-12-13T12:00:00Z')
  });

  const submittedEventIds = [];
  let failNext = false;
  const syncService = createOfflineSynchronizationService({
    journalService,
    resolveTrustedScope: async () => ({ tenant_id: scope.tenant_id, record_scope: 'institution_scoped', record_owner_institution_id: scope.institution_id }),
    resolveAuthorizationEvidence: async () => ({ evidence_schema_version: '0.5.0', outcome: 'PERMIT' }),
    verifyServerDisposition: async () => ({ verified: true }),
    submitAuthorizedEvent: async ({ event }) => {
      if (event.event_id === 'evt-res-2' && !failNext) {
        failNext = true;
        throw new Error('ETIMEDOUT');
      }
      submittedEventIds.push(event.event_id);
      return { submission_id: 'sub-' + event.event_id, disposition: 'PENDING', identity_result: 'FIRST_SEEN' };
    }
  });

  const coordinator = createResumableSyncCoordinator({ journalService, synchronizationService: syncService, chunkSize: 10 });
  const firstRun = await coordinator.synchronizeResumable({ localScope: scope, nowIso: '2026-12-13T12:05:00Z' });
  assert.equal(firstRun.interrupted, true);
  assert.equal(firstRun.last_checkpoint_action_id, 'act-res-1');
  assert.equal(firstRun.retry_schedule.length, 1);
  assert.equal(firstRun.retry_schedule[0].action_id, 'act-res-2');
  assert.deepEqual(submittedEventIds, ['evt-res-1']);

  // Resume after connectivity returns: act-res-1 is not re-uploaded; act-res-2 and act-res-3 complete
  const secondRun = await coordinator.synchronizeResumable({ localScope: scope, nowIso: '2026-12-13T12:06:00Z' });
  assert.equal(secondRun.interrupted, false);
  assert.deepEqual(submittedEventIds, ['evt-res-1', 'evt-res-2', 'evt-res-3']);
  assert.equal(journalService.getAction('act-res-2', scope).lifecycle_state, LOCAL_ACTION_STATE.PENDING);
  assert.equal(journalService.getAction('act-res-2', scope).authoritative_acceptance, false);
  journalService.close();
  db.close();
});

test('child safeguarding blocks offline unverified pickup/handover and requires dual human reviewer resolution', async () => {
  const db = new DatabaseSync(':memory:');
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  const sgAction = journalService.captureOfflineAction(makeAction(1, {
    action_id: 'act-sg-pickup-01',
    event_id: 'evt-sg-pickup-01',
    idempotency_key: 'idem-sg-pickup-01',
    domain: 'child_safeguarding',
    operation_type: 'pickup.handover.record',
    event_type: 'education.safeguarding.pickup_recorded',
    payload: { learner_ref: 'learner:child-09', pickup_authorized: true }
  }), {
    nowMs: Date.parse('2026-12-13T12:00:00Z')
  });

  let serverCalled = false;
  const syncService = createOfflineSynchronizationService({
    journalService,
    resolveTrustedScope: async () => ({ tenant_id: scope.tenant_id, record_scope: 'institution_scoped', record_owner_institution_id: scope.institution_id }),
    resolveAuthorizationEvidence: async () => ({ evidence_schema_version: '0.5.0', outcome: 'PERMIT' }),
    verifyServerDisposition: async () => ({ verified: true }),
    submitAuthorizedEvent: async () => { serverCalled = true; return {}; }
  });

  const coordinator = createResumableSyncCoordinator({ journalService, synchronizationService: syncService });
  const res = await coordinator.synchronizeResumable({ localScope: scope, nowIso: '2026-12-13T12:10:00Z' });
  assert.equal(serverCalled, false);
  assert.equal(res.conflicts_created.length, 1);
  const conflict = res.conflicts_created[0];
  assert.equal(conflict.classification, OFFLINE_CONFLICT_CLASSIFICATION.SAFEGUARDING_HOLD);
  assert.equal(conflict.requires_dual_reviewer, true);
  assert.equal(conflict.silent_lww_forbidden, true);

  // Service actors cannot resolve conflicts
  assert.throws(() => coordinator.conflictRegistry.resolveConflict({
    conflict_id: conflict.conflict_id,
    localScope: scope,
    reviewer_actor_ref: 'service:auto-resolver',
    reviewer_role: 'system',
    disposition: CONFLICT_RESOLUTION_DISPOSITION.REJECT_LOCAL_ACTION,
    rationale: 'auto'
  }), /human reviewer required/i);

  // First human reviewer moves safeguarding conflict to PENDING_SECOND_REVIEWER
  const step1 = coordinator.conflictRegistry.resolveConflict({
    conflict_id: conflict.conflict_id,
    localScope: scope,
    reviewer_actor_ref: 'actor:safeguarding-lead-01',
    reviewer_role: 'safeguarding_officer',
    disposition: CONFLICT_RESOLUTION_DISPOSITION.REJECT_LOCAL_ACTION,
    rationale: 'Offline device lacked online guardian custody verification'
  });
  assert.equal(step1.status, 'PENDING_SECOND_REVIEWER');

  // Same reviewer cannot approve twice; second independent human reviewer completes resolution
  assert.throws(() => coordinator.conflictRegistry.resolveConflict({
    conflict_id: conflict.conflict_id,
    localScope: scope,
    reviewer_actor_ref: 'actor:safeguarding-lead-01',
    reviewer_role: 'safeguarding_officer',
    disposition: CONFLICT_RESOLUTION_DISPOSITION.REJECT_LOCAL_ACTION,
    rationale: 'duplicate signoff'
  }), /already signed off/i);

  const step2 = coordinator.conflictRegistry.resolveConflict({
    conflict_id: conflict.conflict_id,
    localScope: scope,
    reviewer_actor_ref: 'actor:headteacher-01',
    reviewer_role: 'principal',
    disposition: CONFLICT_RESOLUTION_DISPOSITION.REJECT_LOCAL_ACTION,
    rationale: 'Confirmed rejection of unverified offline pickup claim'
  });
  assert.equal(step2.status, 'RESOLVED');
  assert.equal(step2.resolutions.length, 2);
  journalService.close();
  db.close();
});
