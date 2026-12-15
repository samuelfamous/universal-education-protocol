import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  initializeLocalDeviceJournalDatabase,
  createSqliteLocalActionJournalRepository,
  createLocalActionJournalService,
  createOfflineSynchronizationService,
  createUniversalOfflineRuntime,
  LOCAL_ACTION_STATE
} from "../../src/offline/index.mjs";
import {
  EXECUTION_MODES,
  createOmniEdDomainPlatform
} from "../../src/domain/index.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-p376-01"
};

function countJournalRows(db, tenantId) {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM local_action_journal WHERE tenant_id = ?")
    .get(tenantId);
  return Number(row?.count ?? 0);
}

function createTestPlatform({ allowUep = true, safeguardingReady = true } = {}) {
  const db = new DatabaseSync(":memory:");
  initializeLocalDeviceJournalDatabase(db);
  const repo = createSqliteLocalActionJournalRepository(db);
  const journal = createLocalActionJournalService({ repository: repo });

  const syncService = createOfflineSynchronizationService({
    journalService: journal,
    submitAuthorizedEvent: async ({ event }) => ({
      submission_id: `srv-${event.event_id}`,
      identity_result: "FIRST_SEEN",
      disposition: "PENDING",
      server_evidence_ref: `ev-${event.event_id}`
    }),
    resolveTrustedScope: async (action) => ({
      tenant_id: action.tenant_id,
      institution_id: action.institution_id,
      actor_ref: action.actor_ref
    }),
    resolveAuthorizationEvidence: async () => "uep-local-auth-token",
    verifyServerDisposition: async () => ({ verified: true })
  });

  const offlineRuntime = createUniversalOfflineRuntime({
    journalService: journal,
    synchronizationService: syncService
  });

  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    offlineRuntime,
    domainToOfflineTypeMap: {
      teaching_and_curriculum: "teaching_and_curriculum",
      assessment: "assessment",
      safeguarding: "child_safeguarding"
    },
    authorizeUepAction: async ({ domain_id, policy_scope, actor_context }) => {
      if (!allowUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      if (actor_context.tenant_id !== scope.tenant_id) {
        return { permitted: false, decision: "DENY", reason: "tenant_mismatch" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-proof-${domain_id}-${policy_scope}`
      };
    }
  });

  platform.registerDomain({
    domain_id: "teaching_and_curriculum",
    contract_version: "1.0.0",
    dependencies: { domains: [], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
    capabilities: {
      commands: {
        record_lesson_plan: {
          version: "1.0.0",
          required_fields: ["tenant_id", "educator_ref", "lesson_id", "plan_revision", "title"]
        }
      }
    },
    data_ownership: { namespaces: ["teaching.lesson_plans"] },
    authority: {
      decision_owner: "institution",
      policy_scope: "institution.teaching",
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: true }),
      shutdown: async () => ({ stopped: true })
    },
    health: { check: async () => ({ healthy: true }), critical_for_platform_readiness: true }
  });

  platform.registerDomain({
    domain_id: "assessment",
    contract_version: "1.0.0",
    dependencies: { domains: ["teaching_and_curriculum"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
    capabilities: {
      commands: {
        record_score: {
          version: "1.0.0",
          required_fields: ["tenant_id", "assessment_id", "learner_ref", "attempt_number", "score"]
        }
      }
    },
    data_ownership: { namespaces: ["assessment.scores"] },
    authority: {
      decision_owner: "institution",
      policy_scope: "institution.assessment",
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: true }),
      shutdown: async () => ({ stopped: true })
    },
    health: { check: async () => ({ healthy: true }), critical_for_platform_readiness: true }
  });

  platform.registerDomain({
    domain_id: "safeguarding",
    contract_version: "1.0.0",
    dependencies: { domains: [], platform_services: ["uep_trust"] },
    capabilities: {
      events: {
        score_audited: {
          version: "1.0.0",
          required_fields: ["tenant_id", "learner_ref", "assessment_id"]
        }
      }
    },
    data_ownership: { namespaces: ["safeguarding.audit"] },
    authority: {
      decision_owner: "institution",
      policy_scope: "institution.safeguarding",
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({
        ready: safeguardingReady,
        reason: safeguardingReady ? null : "custody_verifier_offline"
      }),
      shutdown: async () => ({ stopped: true })
    },
    health: { check: async () => ({ healthy: safeguardingReady }), critical_for_platform_readiness: true }
  });

  platform.registerCommandHandler({
    domain_id: "teaching_and_curriculum",
    command_name: "record_lesson_plan",
    handler: async ({ payload }) => ({
      authoritative_acceptance: true,
      data: {
        educator_ref: payload.educator_ref,
        lesson_id: payload.lesson_id,
        plan_revision: payload.plan_revision,
        title: payload.title
      }
    })
  });

  platform.registerCommandHandler({
    domain_id: "assessment",
    command_name: "record_score",
    handler: async ({ payload }) => ({
      authoritative_acceptance: true,
      data: {
        assessment_id: payload.assessment_id,
        learner_ref: payload.learner_ref,
        attempt_number: payload.attempt_number,
        score: payload.score
      }
    })
  });

  return { db, repo, journal, syncService, platform };
}

// Capture checks authority expiry against the wall clock, so the fixture must stay
// in the future. A fixed date here made this test start failing once it passed.
const AUTHORITY_EXPIRES_AT = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

test("Phase 37.6: bridges domain command execution into SQLite offline journal and UEP sync reconciliation", async () => {
  const { db, syncService, platform } = createTestPlatform({ allowUep: true });
  await platform.start();

  const actor = {
    actor_ref: "actor:teacher-01",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id
  };

  // 1. Execute offline domain command -> validated by domain contract + namespace guard + UEP -> persisted in SQLite journal
  const captured = await platform.executeOfflineDomainCommand({
    domain_id: "teaching_and_curriculum",
    command_name: "record_lesson_plan",
    namespace: "teaching.lesson_plans",
    actor_context: actor,
    local_scope: scope,
    device_sequence: 1,
    authority_revision: 5,
    authority_expires_at: AUTHORITY_EXPIRES_AT,
    captured_at: "2026-12-13T12:00:00Z",
    payload: {
      tenant_id: scope.tenant_id,
      educator_ref: "actor:teacher-01",
      lesson_id: "lesson-fractions-01",
      plan_revision: 1,
      title: "Introduction to Equivalent Fractions"
    }
  });

  assert.equal(captured.status, "CAPTURED_OFFLINE");
  assert.equal(captured.authoritative_acceptance, false);
  assert.equal(captured.offline_capture.authoritative_acceptance, false);
  assert.equal(captured.offline_capture.action.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);

  // 2. Cross-domain namespace forgery fails closed without touching SQLite journal
  await assert.rejects(
    () =>
      platform.executeOfflineDomainCommand({
        domain_id: "assessment",
        command_name: "record_score",
        namespace: "teaching.lesson_plans",
        actor_context: actor,
        local_scope: scope,
        device_sequence: 2,
        authority_revision: 5,
        authority_expires_at: AUTHORITY_EXPIRES_AT,
        payload: {
          tenant_id: scope.tenant_id,
          assessment_id: "quiz-1",
          learner_ref: "learner-501",
          attempt_number: 1,
          score: 88
        }
      }),
    /CROSS_DOMAIN_WRITE_FORBIDDEN/
  );
  assert.equal(countJournalRows(db, scope.tenant_id), 1);

  // 3. Synchronize offline actions -> PENDING -> reconcile verified ACCEPTED disposition
  const syncBatch = await platform.synchronizeOfflineActions({
    localScope: scope,
    nowIso: "2026-12-13T12:05:00Z"
  });
  assert.equal(syncBatch.synchronized_count, 1);
  const firstResult = syncBatch.outcomes[0].result;
  assert.equal(firstResult.action.lifecycle_state, LOCAL_ACTION_STATE.PENDING);

  const actionId = captured.offline_capture.action.action_id;
  const reconciled = await syncService.reconcileDispositionUpdate({
    action_id: actionId,
    localScope: scope,
    actor_ref: actor.actor_ref,
    server_submission_id: firstResult.action.server_submission_id,
    disposition: "ACCEPTED",
    server_evidence_ref: `ev-${actionId}`,
    disposition_proof: { verified_by_test: true },
    observed_authority_revision: 5,
    occurred_at: "2026-12-13T12:06:00Z"
  });
  assert.equal(reconciled.authoritative_acceptance, true);
  assert.equal(reconciled.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);

  db.close();
});

test("Phase 37.6: blocks offline capture on UEP denial and blocks sync when critical domain becomes unready", async () => {
  const deniedSetup = createTestPlatform({ allowUep: false });
  await deniedSetup.platform.start();

  await assert.rejects(
    () =>
      deniedSetup.platform.executeOfflineDomainCommand({
        domain_id: "teaching_and_curriculum",
        command_name: "record_lesson_plan",
        namespace: "teaching.lesson_plans",
        actor_context: { actor_ref: "actor:teacher-01", tenant_id: scope.tenant_id, institution_id: scope.institution_id },
        local_scope: scope,
        device_sequence: 1,
        authority_revision: 5,
        authority_expires_at: AUTHORITY_EXPIRES_AT,
        payload: {
          tenant_id: scope.tenant_id,
          educator_ref: "actor:teacher-01",
          lesson_id: "lesson-fractions-01",
          plan_revision: 1,
          title: "Introduction to Equivalent Fractions"
        }
      }),
    /UEP_AUTHORIZATION_DENIED/
  );
  assert.equal(countJournalRows(deniedSetup.db, scope.tenant_id), 0);
  deniedSetup.db.close();

  const unreadySetup = createTestPlatform({ allowUep: true, safeguardingReady: false });
  await unreadySetup.platform.start();
  await assert.rejects(
    () => unreadySetup.platform.synchronizeOfflineActions({ localScope: scope }),
    /PLATFORM_NOT_READY_FOR_SYNC/
  );
  unreadySetup.db.close();
});
