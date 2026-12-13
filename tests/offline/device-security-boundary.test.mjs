import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  createDeviceTrustManager,
  DEVICE_TRUST_STATE
} from "../../src/offline/device-trust-manager.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import {
  signOfflineAuthoritySnapshot,
  createOfflineAuthoritySnapshotVerifier
} from "../../src/offline/offline-authority-snapshot.mjs";
import {
  signServerDispositionProof,
  createCryptographicServerDispositionVerifier
} from "../../src/offline/server-disposition-verifier.mjs";
import { createOfflineSynchronizationService } from "../../src/offline/synchronization-service.mjs";
import { LOCAL_ACTION_STATE } from "../../src/offline/local-action-lifecycle.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-secure-01"
};

test("encrypts sensitive educational data at rest with AES-256-GCM, rotates DEKs, and crypto-shreds on lost device", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-offline-sec-"));
  const dbPath = path.join(tmpDir, "device-journal.sqlite");

  const trustManager = createDeviceTrustManager({
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id
  });

  const repo = createSqliteLocalActionJournalRepository(dbPath, {
    deviceTrustManager: trustManager,
    requireAtRestEncryption: true
  });
  const journalService = createLocalActionJournalService({ repository: repo });

  const action1 = journalService.captureOfflineAction(
    {
      action_id: "act-enc-001",
      event_id: "evt-enc-001",
      idempotency_key: "idem-enc-001",
      ...scope,
      device_sequence: 1,
      actor_ref: "actor:teacher-01",
      domain: "learning_and_curriculum",
      operation_type: "lesson.progress.record",
      captured_at: "2026-12-13T10:00:00Z",
      authority_revision: 3,
      authority_expires_at: "2026-12-14T10:00:00Z",
      payload: { learner_ref: "learner:child-secret-01", lesson_id: "math-1", status: "completed" }
    },
    { nowMs: Date.parse("2026-12-13T10:01:00Z") }
  );
  assert.equal(action1.payload.learner_ref, "learner:child-secret-01");

  // Rotate device keys and capture second record under new DEK
  trustManager.rotateKeys({
    new_dek_id: "dek-v2",
    new_signing_key_id: "dev-sig-v2"
  });

  journalService.captureOfflineAction(
    {
      action_id: "act-enc-002",
      event_id: "evt-enc-002",
      idempotency_key: "idem-enc-002",
      ...scope,
      device_sequence: 2,
      actor_ref: "actor:teacher-01",
      domain: "learning_and_curriculum",
      operation_type: "lesson.progress.record",
      captured_at: "2026-12-13T10:05:00Z",
      authority_revision: 3,
      authority_expires_at: "2026-12-14T10:05:00Z",
      payload: { learner_ref: "learner:child-secret-02", lesson_id: "math-2", status: "in_progress" }
    },
    { nowMs: Date.parse("2026-12-13T10:06:00Z") }
  );

  // Verify raw SQLite bytes do NOT contain plaintext child identifier
  const rawDbInspect = new DatabaseSync(dbPath);
  const rawRow = rawDbInspect
    .prepare("SELECT payload_json, event_json FROM local_action_journal WHERE action_id = ?")
    .get("act-enc-001");
  assert.equal(rawRow.payload_json.includes("child-secret-01"), false);
  assert.equal(rawRow.event_json.includes("child-secret-01"), false);
  assert.match(rawRow.payload_json, /"__encrypted_at_rest":true/);
  rawDbInspect.close();

  // Verify POSIX 0600 permissions on SQLite file
  const mode = fs.statSync(dbPath).mode & 0o777;
  assert.equal(mode, 0o600);

  // Both v1 and v2 encrypted rows decrypt and pass chain integrity verification
  const integrity = repo.verifyScopeIntegrity(scope);
  assert.equal(integrity.valid, true);
  assert.equal(integrity.verified_count, 2);

  // Lost device triggers crypto-shredding: reads fail closed and new writes are blocked
  trustManager.declareLostAndCryptoShred();
  assert.equal(trustManager.getStatus().trust_state, DEVICE_TRUST_STATE.LOST_WIPED);
  assert.throws(() => repo.getAction("act-enc-001", scope), /crypto-shredded|unavailable/i);
  assert.throws(
    () =>
      journalService.captureOfflineAction(
        {
          action_id: "act-enc-003",
          event_id: "evt-enc-003",
          idempotency_key: "idem-enc-003",
          ...scope,
          device_sequence: 3,
          actor_ref: "actor:teacher-01",
          domain: "learning_and_curriculum",
          operation_type: "lesson.progress.record",
          captured_at: "2026-12-13T10:10:00Z",
          payload: { learner_ref: "learner:child-secret-03", lesson_id: "math-3", status: "completed" }
        },
        { nowMs: Date.parse("2026-12-13T10:11:00Z") }
      ),
    /LOST_WIPED/i
  );

  journalService.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("detects local SQLite tampering via AEAD authentication and hash-chain verification", () => {
  const db = new DatabaseSync(":memory:");
  const trustManager = createDeviceTrustManager({
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id
  });
  const repo = createSqliteLocalActionJournalRepository(db, {
    deviceTrustManager: trustManager,
    requireAtRestEncryption: true
  });
  const journalService = createLocalActionJournalService({ repository: repo });

  journalService.captureOfflineAction(
    {
      action_id: "act-tamper-001",
      event_id: "evt-tamper-001",
      idempotency_key: "idem-tamper-001",
      ...scope,
      device_sequence: 1,
      actor_ref: "actor:teacher-01",
      domain: "institutional_operations",
      operation_type: "attendance.record",
      captured_at: "2026-12-13T10:00:00Z",
      payload: { learner_ref: "learner:stu-1", attendance_status: "present" }
    },
    { nowMs: Date.parse("2026-12-13T10:01:00Z") }
  );

  // Simulate offline attacker bypassing app layer and mutating ciphertext in SQLite
  db.exec("DROP TRIGGER IF EXISTS local_action_journal_immutable_identity;");
  const row = db.prepare("SELECT payload_json FROM local_action_journal WHERE action_id = ?").get("act-tamper-001");
  const env = JSON.parse(row.payload_json);
  env.ct = env.ct.slice(0, -4) + "ZZZZ";
  db.prepare("UPDATE local_action_journal SET payload_json = ? WHERE action_id = ?").run(
    JSON.stringify(env),
    "act-tamper-001"
  );

  assert.throws(() => repo.getAction("act-tamper-001", scope), /AEAD integrity verification failed/i);
  const integrity = repo.verifyScopeIntegrity(scope);
  assert.equal(integrity.valid, false);
  assert.equal(integrity.broken_action_id, "act-tamper-001");

  journalService.close();
  db.close();
});

test("verifies signed offline authority snapshots, blocks disposition proof replay, and purges only expired terminal records", async () => {
  const authorityKeys = generateKeyPairSync("ed25519");
  const revokedSnapshots = new Set();

  const snapshotVerifier = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async ({ tenant_id, institution_id, key_id }) =>
      tenant_id === scope.tenant_id && institution_id === scope.institution_id && key_id === "auth-key-1"
        ? authorityKeys.publicKey
        : null,
    isSnapshotRevoked: async (id) => revokedSnapshots.has(id),
    nowFn: () => "2026-12-13T10:15:00Z"
  });

  const snapshot = signOfflineAuthoritySnapshot({
    privateKey: authorityKeys.privateKey,
    key_id: "auth-key-1",
    snapshot_id: "snap-001",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id,
    actor_ref: "actor:teacher-01",
    authority_revision: 9,
    allowed_operations: ["lesson.progress.record"],
    issued_at: "2026-12-13T10:00:00Z",
    expires_at: "2026-12-13T18:00:00Z"
  });

  const validSnap = await snapshotVerifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:teacher-01",
    required_operation: "lesson.progress.record",
    minimum_authority_revision: 9
  });
  assert.equal(validSnap.verified, true);

  revokedSnapshots.add("snap-001");
  const revokedSnap = await snapshotVerifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:teacher-01",
    required_operation: "lesson.progress.record",
    minimum_authority_revision: 9
  });
  assert.equal(revokedSnap.verified, false);
  assert.match(revokedSnap.reason, /revoked/i);

  // Test disposition proof replay protection and retention purge
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  const captured = journalService.captureOfflineAction(
    {
      action_id: "act-ret-001",
      event_id: "evt-ret-001",
      idempotency_key: "idem-ret-001",
      ...scope,
      device_sequence: 1,
      actor_ref: "actor:teacher-01",
      domain: "learning_and_curriculum",
      operation_type: "lesson.progress.record",
      captured_at: "2026-12-01T10:00:00Z",
      authority_revision: 9,
      authority_expires_at: "2026-12-20T10:00:00Z",
      queue_immediately: true,
      payload: { lesson_id: "l-1", status: "completed" }
    },
    { nowMs: Date.parse("2026-12-01T10:01:00Z") }
  );

  // Unsynced queued action is NOT purged by retention cleanup
  const earlyPurge = repo.purgeExpiredTerminalActions({
    localScope: scope,
    cutoff_iso: "2026-12-10T00:00:00Z"
  });
  assert.equal(earlyPurge.purged_count, 0);

  const dispVerifier = createCryptographicServerDispositionVerifier({
    resolveVerificationKey: async () => authorityKeys.publicKey,
    nowFn: () => "2026-12-02T10:05:00Z",
    preventProofReplay: true
  });

  const syncService = createOfflineSynchronizationService({
    journalService,
    getCurrentAuthorityRevision: async () => 9,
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
    submitAuthorizedEvent: async () => ({
      status: "accepted",
      submission_id: "sub-ret-001",
      server_evidence_ref: "ev-sub-ret-001",
      disposition: "PENDING",
      identity_result: "FIRST_SEEN",
      authoritative_acceptance: false
    })
  });

  await syncService.synchronizeAction("act-ret-001", {
    localScope: scope,
    nowIso: "2026-12-02T10:00:00Z"
  });

  const proof = signServerDispositionProof({
    privateKey: authorityKeys.privateKey,
    key_id: "auth-key-1",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    action_id: captured.action_id,
    event_id: captured.event_id,
    idempotency_key: captured.idempotency_key,
    payload_digest: captured.payload_digest,
    server_submission_id: "sub-ret-001",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-disp-ret-001",
    authority_revision: 9,
    issued_at: "2026-12-02T10:01:00Z",
    expires_at: "2026-12-02T11:01:00Z"
  });

  const reconciled = await syncService.reconcileDispositionUpdate({
    action_id: "act-ret-001",
    localScope: scope,
    server_submission_id: "sub-ret-001",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-disp-ret-001",
    disposition_proof: proof,
    observed_authority_revision: 9,
    occurred_at: "2026-12-02T10:02:00Z"
  });
  assert.equal(reconciled.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);

  // Replaying the exact same proof fails closed
  const replayCheck = await dispVerifier({
    action: reconciled.action,
    localScope: scope,
    server_submission_id: "sub-ret-001",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-disp-ret-001",
    disposition_proof: proof,
    observed_authority_revision: 9
  });
  assert.equal(replayCheck.verified, false);
  assert.match(replayCheck.reason, /replay detected/i);

  // Now that the action is terminal ACCEPTED and older than cutoff_iso, governed retention purges it cleanly
  const settledPurge = repo.purgeExpiredTerminalActions({
    localScope: scope,
    cutoff_iso: "2026-12-10T00:00:00Z"
  });
  assert.equal(settledPurge.purged_count, 1);
  assert.deepEqual(settledPurge.purged_action_ids, ["act-ret-001"]);
  assert.equal(repo.getAction("act-ret-001", scope), null);

  journalService.close();
  db.close();
});
