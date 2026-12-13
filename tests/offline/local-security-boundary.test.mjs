import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import { createOfflineSynchronizationService } from "../../src/offline/synchronization-service.mjs";
import { createDeviceRegistrationService } from "../../src/offline/device-registration-service.mjs";
import {
  signOfflineAuthoritySnapshot,
  createOfflineAuthoritySnapshotVerifier
} from "../../src/offline/offline-authority-snapshot.mjs";
import {
  signServerDispositionProof,
  createCryptographicServerDispositionVerifier
} from "../../src/offline/server-disposition-verifier.mjs";
import { LOCAL_DATA_CLASSIFICATION } from "../../src/offline/local-data-protection.mjs";
import {
  createLocalIntegrityVerifier,
  createLocalRetentionService,
  createSecureSynchronizationBoundary
} from "../../src/offline/local-security-boundary.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-01"
};

test("LocalIntegrityVerifier verifies valid journal and detects database rollback or tampered payloads", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journal = createLocalActionJournalService({ repository: repo });

  journal.captureOfflineAction(
    {
      action_id: "act-int-1",
      event_id: "evt-int-1",
      idempotency_key: "idem-int-1",
      ...scope,
      device_sequence: 1,
      actor_ref: "actor:teacher-01",
      domain: "learning_and_curriculum",
      operation_type: "lesson.progress.record",
      captured_at: "2026-12-13T10:00:00Z",
      payload: { lesson_id: "math-1", status: "completed" }
    },
    { nowMs: Date.parse("2026-12-13T10:01:00Z") }
  );

  const verifier = createLocalIntegrityVerifier({ repository: repo });
  const ok = verifier.verifyScopeIntegrity({
    localScope: scope,
    expected_credential_version: 2,
    observed_credential_version: 2
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.checked_action_count, 1);

  // Detects backup rollback when observed credential_version is older than expected
  const rollback = verifier.verifyScopeIntegrity({
    localScope: scope,
    expected_credential_version: 2,
    observed_credential_version: 1
  });
  assert.equal(rollback.valid, false);
  assert.equal(rollback.status, "DATABASE_ROLLBACK_DETECTED");

  // Detects raw SQLite payload tampering
  db.exec("DROP TRIGGER IF EXISTS local_action_journal_immutable_identity;");
  db.prepare("UPDATE local_action_journal SET payload_json = ? WHERE action_id = ?").run(
    JSON.stringify({ lesson_id: "math-1", status: "tampered" }),
    "act-int-1"
  );
  const tampered = verifier.verifyScopeIntegrity({ localScope: scope });
  assert.equal(tampered.valid, false);
  assert.equal(tampered.status, "CORRUPT_JOURNAL_READ");

  journal.close();
  db.close();
});

test("LocalRetentionService purges only expired settled records, protects unsynced actions, and clears shared sessions", () => {
  const retention = createLocalRetentionService({
    nowFn: () => "2026-12-13T18:00:00Z"
  });

  const deleted = [];
  const actions = [
    {
      action_id: "act-safeguarding-settled",
      lifecycle_state: "ACCEPTED",
      data_classification: LOCAL_DATA_CLASSIFICATION.SAFEGUARDING_SENSITIVE,
      updated_at: "2026-12-13T12:00:00Z" // 6h old > 4h max -> eligible
    },
    {
      action_id: "act-safeguarding-unsynced",
      lifecycle_state: "QUEUED",
      data_classification: LOCAL_DATA_CLASSIFICATION.SAFEGUARDING_SENSITIVE,
      updated_at: "2026-12-13T12:00:00Z" // 6h old but QUEUED -> protected from deletion
    },
    {
      action_id: "act-edu-fresh",
      lifecycle_state: "ACCEPTED",
      data_classification: LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD,
      updated_at: "2026-12-10T12:00:00Z" // 3d old < 14d max -> retained
    }
  ];

  const audit = retention.executeGovernedPurge({
    localScope: scope,
    actions,
    deleteSettledActionFn: (id) => deleted.push(id),
    actor_ref: "actor:system-retention"
  });

  assert.deepEqual(deleted, ["act-safeguarding-settled"]);
  assert.deepEqual(audit.purged_action_ids, ["act-safeguarding-settled"]);
  assert.deepEqual(audit.retained_unsynced_action_ids, ["act-safeguarding-unsynced"]);
  assert.equal(retention.getDeletionAuditLog().length, 1);

  // Shared-device session switch clears caches and zeroizes sensitive buffers
  const sessionCache = new Map([["activeLearner", "learner:child-01"]]);
  const secretBuffer = Buffer.from("sensitive-session-token");
  const handoff = retention.clearSharedDeviceSessionContext({
    previous_actor_ref: "actor:teacher-a",
    next_actor_ref: "actor:teacher-b",
    sessionCacheMap: sessionCache,
    sensitiveBuffers: [secretBuffer]
  });
  assert.equal(handoff.cleared, true);
  assert.equal(sessionCache.size, 0);
  assert.equal(secretBuffer.every((b) => b === 0), true);
});

test("SecureSynchronizationBoundary enforces device registration, signed authority snapshot, safeguarding checks, and UEP sync", async () => {
  const authorityKeys = generateKeyPairSync("ed25519");
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journal = createLocalActionJournalService({ repository: repo });

  const regService = createDeviceRegistrationService({
    nowFn: () => "2026-12-13T10:00:00Z"
  });
  regService.beginProvisioning({
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id,
    credential_key_id: "dev-k1",
    permitted_operations: ["lesson.progress.record", "child.handover.release"],
    registration_evidence_ref: "ev-reg-1",
    actor_ref: "actor:admin-1"
  });
  regService.activateDevice({
    tenant_id: scope.tenant_id,
    device_id: scope.device_id,
    actor_ref: "actor:admin-1"
  });

  const snapshotVerifier = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async () => authorityKeys.publicKey,
    nowFn: () => "2026-12-13T10:30:00Z"
  });

  const dispVerifier = createCryptographicServerDispositionVerifier({
    resolveVerificationKey: async () => authorityKeys.publicKey,
    nowFn: () => "2026-12-13T10:31:00Z"
  });

  const syncService = createOfflineSynchronizationService({
    journalService: journal,
    getCurrentAuthorityRevision: async () => 5,
    resolveTrustedScope: async () => ({
      tenant_id: scope.tenant_id,
      record_scope: "institution_scoped",
      record_owner_institution_id: scope.institution_id
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: dispVerifier,
    submitAuthorizedEvent: async ({ command_envelope }) => {
      const aid = command_envelope.payload.action_id;
      return {
        status: "accepted",
        submission_id: `sub-${aid}`,
        server_evidence_ref: `ev-sub-${aid}`,
        disposition: "PENDING",
        identity_result: "FIRST_SEEN",
        authoritative_acceptance: false
      };
    }
  });

  const boundary = createSecureSynchronizationBoundary({
    journalService: journal,
    deviceRegistrationService: regService,
    authoritySnapshotVerifier: snapshotVerifier,
    synchronizationService: syncService
  });

  // Capture a high-impact child handover action
  journal.captureOfflineAction(
    {
      action_id: "act-handover-01",
      event_id: "evt-handover-01",
      idempotency_key: "idem-handover-01",
      ...scope,
      device_sequence: 1,
      actor_ref: "actor:staff-01",
      domain: "safeguarding",
      operation_type: "child.handover.release",
      captured_at: "2026-12-13T10:15:00Z",
      authority_revision: 5,
      authority_expires_at: "2026-12-13T14:00:00Z",
      queue_immediately: true,
      payload: { child_ref: "learner:child-9", guardian_ref: "guardian:g-9" }
    },
    { nowMs: Date.parse("2026-12-13T10:16:00Z") }
  );

  const snapshot = signOfflineAuthoritySnapshot({
    privateKey: authorityKeys.privateKey,
    key_id: "auth-k1",
    snapshot_id: "snap-handover-1",
    ...scope,
    actor_ref: "actor:staff-01",
    authority_revision: 5,
    allowed_operations: ["child.handover.release"],
    issued_at: "2026-12-13T10:00:00Z",
    expires_at: "2026-12-13T14:00:00Z"
  });

  // Fails closed without explicit staff + guardian verification evidence
  await assert.rejects(
    () =>
      boundary.authorizeAndSynchronizeAction({
        action_id: "act-handover-01",
        localScope: scope,
        expected_credential_version: 1,
        authority_snapshot: snapshot,
        nowIso: "2026-12-13T10:30:00Z"
      }),
    new RegExp("fails closed: missing verified guardian/staff handover evidence", "i")
  );

  // Succeeds when device registration, authority snapshot, and safeguarding verification all pass
  const result = await boundary.authorizeAndSynchronizeAction({
    action_id: "act-handover-01",
    localScope: scope,
    expected_credential_version: 1,
    authority_snapshot: snapshot,
    safeguarding_verification: {
      staff_identity_verified: true,
      guardian_authorization_verified: true,
      verification_evidence_ref: "ev-handover-pin-and-id-01"
    },
    nowIso: "2026-12-13T10:30:00Z"
  });
  assert.equal(result.sync_result.action.lifecycle_state, "PENDING");
  assert.equal(result.sync_result.authoritative_acceptance, false);

  const recordedAction = journal.getAction("act-handover-01", scope);
  const proof = signServerDispositionProof({
    privateKey: authorityKeys.privateKey,
    key_id: "auth-k1",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    action_id: recordedAction.action_id,
    event_id: recordedAction.event_id,
    idempotency_key: recordedAction.idempotency_key,
    payload_digest: recordedAction.payload_digest,
    server_submission_id: "sub-act-handover-01",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-disp-act-handover-01",
    authority_revision: 5,
    issued_at: "2026-12-13T10:30:30Z",
    expires_at: "2026-12-13T11:30:30Z"
  });

  const reconciled = await syncService.reconcileDispositionUpdate({
    action_id: "act-handover-01",
    localScope: scope,
    server_submission_id: "sub-act-handover-01",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-disp-act-handover-01",
    disposition_proof: proof,
    observed_authority_revision: 5,
    occurred_at: "2026-12-13T10:31:00Z"
  });
  assert.equal(reconciled.action.lifecycle_state, "ACCEPTED");
  assert.equal(reconciled.authoritative_acceptance, true);

  // Revoking the device immediately blocks subsequent synchronization
  regService.revokeDevice({
    tenant_id: scope.tenant_id,
    device_id: scope.device_id,
    actor_ref: "actor:admin-1",
    reason: "Device compromised",
    evidence_ref: "ev-rev-1"
  });

  journal.captureOfflineAction(
    {
      action_id: "act-handover-02",
      event_id: "evt-handover-02",
      idempotency_key: "idem-handover-02",
      ...scope,
      device_sequence: 2,
      actor_ref: "actor:staff-01",
      domain: "safeguarding",
      operation_type: "child.handover.release",
      captured_at: "2026-12-13T10:35:00Z",
      authority_revision: 5,
      authority_expires_at: "2026-12-13T14:00:00Z",
      queue_immediately: true,
      payload: { child_ref: "learner:child-10", guardian_ref: "guardian:g-10" }
    },
    { nowMs: Date.parse("2026-12-13T10:36:00Z") }
  );

  await assert.rejects(
    () =>
      boundary.authorizeAndSynchronizeAction({
        action_id: "act-handover-02",
        localScope: scope,
        expected_credential_version: 1,
        authority_snapshot: snapshot,
        safeguarding_verification: {
          staff_identity_verified: true,
          guardian_authorization_verified: true,
          verification_evidence_ref: "ev-handover-pin-and-id-02"
        },
        nowIso: "2026-12-13T10:37:00Z"
      }),
    /REVOKED/i
  );

  journal.close();
  db.close();
});
