import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  DEVICE_KEY_STATUS,
  KEY_PROTECTION_LEVEL,
  createEphemeralTestDeviceKeyProvider,
  createUnavailableDeviceKeyProvider,
  createDeviceTrustManager,
  DEVICE_TRUST_STATE,
  createLocalDataProtection,
  LOCAL_DATA_CLASSIFICATION,
  createSqliteLocalActionJournalRepository,
  LOCAL_ACTION_STATE,
  signOfflineAuthoritySnapshot,
  createOfflineAuthoritySnapshotVerifier,
  AUTHORITY_SNAPSHOT_STATUS,
  createLocalIntegrityVerifier,
  createSecureSynchronizationBoundary,
  auditJournalMetadataExposure,
  minimizeJournalRecordForExport,
  enforceSqliteStorageBoundary,
  auditStorageBoundaryArtifacts,
  evaluatePlatformKeyProviderReadiness
} from "../../src/offline/index.mjs";

const scope = { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", device_id: "device-tablet-life-01" };

// Pillar 1: Key lifecycle (provisioning, rotation, replacement, revocation, retirement, lost-device crypto-shredding)
test("Pillar 1: Key lifecycle covers provisioning, rotation, retirement, replacement, revocation, and crypto-shredding", () => {
  const provider = createEphemeralTestDeviceKeyProvider(scope);
  provider.provisionKey({ key_id: "k-v1" });
  const ldp = createLocalDataProtection({ deviceKeyProvider: provider, allowEphemeralTestProvider: true });
  const aad = { ...scope, action_id: "act-k1", event_id: "evt-k1", payload_digest: "dig-k1", data_classification: LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD };
  const envV1 = ldp.protectRecord({ plaintext: JSON.stringify({ grade: "A" }), aadContext: aad });

  // Rotate without retiring previous: old records still decrypt, old key cannot wrap new records
  provider.rotateKey({ new_key_id: "k-v2", retire_previous: false });
  assert.equal(provider.getKeyStatus("k-v1").status, DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY);
  assert.equal(JSON.parse(ldp.unprotectRecord({ protectedRecord: envV1, aadContext: aad })).grade, "A");
  assert.throws(() => provider.wrapDataKey({ key_id: "k-v1", plaintext_dek: randomBytes(32) }));

  // Rewrap onto k-v2 and retire k-v1 (crypto-shredding k-v1)
  const envV2 = ldp.rewrapRecord({ protectedRecord: envV1, aadContext: aad, newWrappingKeyId: "k-v2" });
  provider.retireKey({ key_id: "k-v1", compromised: false });
  assert.equal(provider.getKeyStatus("k-v1").status, DEVICE_KEY_STATUS.RETIRED);
  assert.throws(() => ldp.unprotectRecord({ protectedRecord: envV1, aadContext: aad }));
  assert.equal(JSON.parse(ldp.unprotectRecord({ protectedRecord: envV2, aadContext: aad })).grade, "A");

  // Device trust manager replacement, revocation, and lost-device crypto-shredding
  const tmReplace = createDeviceTrustManager(scope);
  tmReplace.replaceDevice({ replacement_device_id: "device-tablet-life-02", reason: "Hardware refresh" });
  assert.equal(tmReplace.getStatus().trust_state, DEVICE_TRUST_STATE.REPLACED);
  assert.throws(() => tmReplace.assertOperational("sync"));

  const tmLost = createDeviceTrustManager(scope);
  const activeKeyId = tmLost.getActiveEncryptionKey().key_id;
  tmLost.declareLostAndCryptoShred({ reason: "Tablet stolen" });
  assert.equal(tmLost.getStatus().trust_state, DEVICE_TRUST_STATE.LOST_WIPED);
  assert.equal(tmLost.resolveDekByKeyId(activeKeyId), null);
});

// Pillar 2: Authority lifecycle (stale authority snapshots, membership removal, policy changes, revocation while offline)
test("Pillar 2: Authority lifecycle blocks stale snapshots, membership removal, policy revision lag, and offline revocation", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const revokedSnapshots = new Set();
  let currentClock = "2026-12-13T10:00:00.000Z";
  const verifier = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async () => ({ publicKey, revoked: false }),
    isSnapshotRevoked: async (id) => revokedSnapshots.has(id),
    nowFn: () => currentClock
  });

  const snapshot = signOfflineAuthoritySnapshot({
    snapshot_id: "snap-life-01",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id,
    actor_ref: "actor:educator-01",
    allowed_operations: ["attendance.record"],
    authority_revision: 4,
    issued_at: "2026-12-13T09:00:00.000Z",
    expires_at: "2026-12-13T13:00:00.000Z",
    key_id: "auth-k1",
    privateKey
  });

  // Valid within window and matching membership/policy
  const ok = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:educator-01",
    required_operation: "attendance.record",
    minimum_authority_revision: 4
  });
  assert.equal(ok.verified, true);

  // Membership removal (different actor_ref) rejected
  const removedMember = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:educator-02",
    required_operation: "attendance.record",
    minimum_authority_revision: 4
  });
  assert.equal(removedMember.verified, false);
  assert.equal(removedMember.status, AUTHORITY_SNAPSHOT_STATUS.SCOPE_OR_OPERATION_DENIED);

  // Policy revision bump while offline rejected
  const stalePolicy = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:educator-01",
    required_operation: "attendance.record",
    minimum_authority_revision: 5
  });
  assert.equal(stalePolicy.verified, false);
  assert.equal(stalePolicy.status, AUTHORITY_SNAPSHOT_STATUS.STALE_REVISION);

  // Offline revocation list update blocks previously valid snapshot
  revokedSnapshots.add("snap-life-01");
  const revoked = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:educator-01",
    required_operation: "attendance.record",
    minimum_authority_revision: 4
  });
  assert.equal(revoked.verified, false);
  assert.equal(revoked.status, AUTHORITY_SNAPSHOT_STATUS.REVOKED);

  // Expired snapshot rejected when clock advances
  revokedSnapshots.delete("snap-life-01");
  currentClock = "2026-12-13T14:00:00.000Z";
  const expired = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:educator-01",
    required_operation: "attendance.record",
    minimum_authority_revision: 4
  });
  assert.equal(expired.verified, false);
  assert.equal(expired.status, AUTHORITY_SNAPSHOT_STATUS.EXPIRED);
});

// Pillar 3: Recovery (interrupted writes, process termination/reopen, corrupted encrypted records, interrupted sync)
test("Pillar 3: Recovery handles interrupted writes, WAL reopen, corrupted ciphertext detection, and interrupted sync", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-life-rec-"));
  const dbPath = path.join(tmpDir, "journal.sqlite");
  try {
    const keyProvider = createEphemeralTestDeviceKeyProvider(scope);
    keyProvider.provisionKey({ key_id: "rec-k1" });
    const ldp = createLocalDataProtection({ deviceKeyProvider: keyProvider, allowEphemeralTestProvider: true });

    const repo = createSqliteLocalActionJournalRepository(dbPath, { localDataProtection: ldp, requireAtRestEncryption: true });
    repo.appendAction({
      action_id: "act-rec-01",
      action_type: "attendance.record",
      action_schema_version: "1.0.0",
      actor_ref: "actor:teacher-01",
      occurred_at: "2026-12-13T10:00:00.000Z",
      payload: { learner_ref: "learner:01", status: "PRESENT" }
    }, scope);

    // Simulate interrupted/rejected duplicate write preserving original committed action
    const conflictRes = repo.appendAction({
      action_id: "act-rec-01",
      action_type: "attendance.record",
      action_schema_version: "1.0.0",
      actor_ref: "actor:teacher-01",
      occurred_at: "2026-12-13T10:00:00.000Z",
      payload: { learner_ref: "learner:01", status: "ABSENT" }
    }, scope);
    assert.equal(conflictRes.outcome, "INTEGRITY_CONFLICT");

    // Simulate interrupted sync transition to SUBMITTING followed by recovery to RETRY_REQUIRED
    repo.appendTransition({ action_id: "act-rec-01", to_state: LOCAL_ACTION_STATE.QUEUED, actor_ref: "actor:teacher-01", reason: "Queued for sync", occurred_at: "2026-12-13T10:01:00.000Z" }, scope);
    repo.appendTransition({ action_id: "act-rec-01", to_state: LOCAL_ACTION_STATE.SUBMITTING, actor_ref: "actor:teacher-01", reason: "Network transmission started", occurred_at: "2026-12-13T10:02:00.000Z" }, scope);
    repo.close();

    // Reopen after simulated process termination
    const reopenedRepo = createSqliteLocalActionJournalRepository(dbPath, { localDataProtection: ldp, requireAtRestEncryption: true });
    const recovered = reopenedRepo.getAction("act-rec-01", scope);
    assert.equal(recovered.lifecycle_state, LOCAL_ACTION_STATE.SUBMITTING);
    assert.equal(recovered.payload.status, "PRESENT");
    assert.equal(recovered.authoritative_acceptance, false);
    reopenedRepo.appendTransition({ action_id: "act-rec-01", to_state: LOCAL_ACTION_STATE.RETRY_REQUIRED, actor_ref: "actor:teacher-01", reason: "Recovered interrupted sync after restart", occurred_at: "2026-12-13T10:03:00.000Z" }, scope);
    assert.equal(reopenedRepo.getAction("act-rec-01", scope).lifecycle_state, LOCAL_ACTION_STATE.RETRY_REQUIRED);

    // Corrupt encrypted ciphertext on disk and verify LocalIntegrityVerifier fails closed
    const rawDb = new DatabaseSync(dbPath);
    rawDb.exec("DROP TRIGGER IF EXISTS local_action_journal_immutable_identity;");
    const row = rawDb.prepare("SELECT payload_json FROM local_action_journal WHERE action_id = ?").get("act-rec-01");
    const parsed = JSON.parse(row.payload_json);
    parsed.envelope.ciphertext = "AAAA" + parsed.envelope.ciphertext.slice(4);
    rawDb.prepare("UPDATE local_action_journal SET payload_json = ? WHERE action_id = ?").run(JSON.stringify(parsed), "act-rec-01");
    rawDb.close();

    const integrityVerifier = createLocalIntegrityVerifier({ repository: reopenedRepo, localDataProtection: ldp });
    const report = integrityVerifier.verifyScopeIntegrity({ localScope: scope });
    assert.equal(report.valid, false);
    assert.equal(report.status, "CORRUPT_JOURNAL_READ");
    reopenedRepo.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// Pillar 4: Metadata protection (classification audit and export minimization)
test("Pillar 4: Metadata protection audits plaintext exposure and pseudonymizes/strips identifiers on export", () => {
  const db = new DatabaseSync(":memory:");
  const keyProvider = createEphemeralTestDeviceKeyProvider(scope);
  keyProvider.provisionKey({ key_id: "meta-k1" });
  const ldp = createLocalDataProtection({ deviceKeyProvider: keyProvider, allowEphemeralTestProvider: true });
  const repo = createSqliteLocalActionJournalRepository(db, { localDataProtection: ldp, requireAtRestEncryption: true });

  repo.appendAction({
    action_id: "act-meta-01",
    action_type: "lesson.progress.record",
    action_schema_version: "1.0.0",
    actor_ref: "actor:teacher-real-name",
    correlation_id: "corr-secret-99",
    occurred_at: "2026-12-13T10:00:00.000Z",
    payload: { learner_ref: "learner:student-secret", score: 98 }
  }, scope);

  const rawRow = db.prepare("SELECT * FROM local_action_journal WHERE action_id = ?").get("act-meta-01");
  const audit = auditJournalMetadataExposure(rawRow);
  assert.equal(audit.compliant, true);
  assert.equal(audit.unencrypted_sensitive_columns.length, 0);
  assert.ok(audit.exposed_plaintext_columns.includes("actor_ref"));

  const minimized = minimizeJournalRecordForExport(rawRow, { pseudonymSalt: "institutional-salt-2026-xyz" });
  assert.match(minimized.actor_ref, /^anon:[0-9a-f]{16}$/);
  assert.match(minimized.device_id, /^anon:[0-9a-f]{16}$/);
  assert.equal(minimized.correlation_id, undefined);
  assert.equal(minimized.idempotency_key, undefined);
  repo.close();
  db.close();
});

// Pillar 5: Storage boundary (SQLite DB, WAL/SHM files, backups, temporary artifacts)
test("Pillar 5: Storage boundary locks down DB/WAL/SHM permissions and flags loose permissions or temp artifacts", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-life-store-"));
  const secureDir = path.join(tmpDir, "vault");
  const dbPath = path.join(secureDir, "device.sqlite");
  try {
    const repo = createSqliteLocalActionJournalRepository(dbPath);
    fs.writeFileSync(`${dbPath}-wal`, "dummy-wal", { mode: 0o644 });
    fs.writeFileSync(`${dbPath}-shm`, "dummy-shm", { mode: 0o644 });

    // Loose WAL/SHM permissions detected before hardening
    const preAudit = auditStorageBoundaryArtifacts(dbPath);
    assert.equal(preAudit.compliant, false);

    // Enforce storage boundary locks down directory (0700) and DB + WAL + SHM (0600)
    enforceSqliteStorageBoundary(dbPath);
    const postAudit = auditStorageBoundaryArtifacts(dbPath);
    assert.equal(postAudit.compliant, true);

    // Unscrubbed .tmp / .bak artifact triggers storage boundary violation
    fs.writeFileSync(path.join(secureDir, "device.sqlite.bak"), "leak", { mode: 0o600 });
    const backupAudit = auditStorageBoundaryArtifacts(dbPath);
    assert.equal(backupAudit.compliant, false);
    assert.ok(backupAudit.violations.some((v) => v.includes("device.sqlite.bak")));
    repo.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// Pillar 6: Platform readiness (distinguishes ephemeral test provider from OS keychain / hardware-backed providers)
test("Pillar 6: Platform readiness rejects test/unavailable providers and validates OS keychain / hardware contracts", () => {
  const testProvider = createEphemeralTestDeviceKeyProvider(scope);
  const testReadiness = evaluatePlatformKeyProviderReadiness(testProvider);
  assert.equal(testReadiness.production_ready, false);
  assert.equal(testReadiness.hardware_backed, false);
  assert.equal(testReadiness.protection_level, KEY_PROTECTION_LEVEL.EPHEMERAL_TEST_MEMORY);

  const unavailable = createUnavailableDeviceKeyProvider({ runtime_platform: "linux", reason: "No TPM" });
  assert.equal(evaluatePlatformKeyProviderReadiness(unavailable).production_ready, false);

  const mockHardwareProvider = Object.freeze({
    getCapabilities: () => Object.freeze({
      provider_id: "apple-secure-enclave-v1",
      runtime_platform: "darwin",
      protection_level: KEY_PROTECTION_LEVEL.HARDWARE_BACKED,
      hardware_backed: true,
      exportable_private_keys: false,
      supported_algorithms: Object.freeze(["AES-256-GCM", "Ed25519"])
    }),
    provisionKey: () => {},
    rotateKey: () => {},
    retireKey: () => {},
    getKeyStatus: () => null,
    wrapDataKey: () => ({}),
    unwrapDataKey: () => Buffer.alloc(32),
    signWithDeviceKey: () => "sig",
    verifyWithDeviceKey: () => true
  });
  const hwReadiness = evaluatePlatformKeyProviderReadiness(mockHardwareProvider);
  assert.equal(hwReadiness.production_ready, true);
  assert.equal(hwReadiness.hardware_backed, true);
});
