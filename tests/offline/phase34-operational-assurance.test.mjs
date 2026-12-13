import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  createSqliteLocalActionJournalRepository,
  createLocalActionJournalService,
  createOfflineSynchronizationService,
  createCryptographicServerDispositionVerifier,
  createSqliteDispositionReplayStore,
  signServerDispositionProof,
  createOfflineAuthoritySnapshotVerifier,
  createSqliteAuthorityHighWaterMarkStore,
  signOfflineAuthoritySnapshot,
  AUTHORITY_SNAPSHOT_STATUS,
  SYNC_FAILURE_CLASSIFICATION,
  LOCAL_ACTION_STATE
} from "../../src/offline/index.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "tablet-phase34-01"
};

test("Phase 34.1: rejects mismatched caller payload_digest in both journal service and SQLite repository", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  assert.throws(
    () =>
      journalService.captureOfflineAction(
        {
          ...scope,
          action_id: "act-p34-dig-1",
          event_id: "evt-p34-dig-1",
          idempotency_key: "idem-p34-dig-1",
          device_sequence: 1,
          actor_ref: "actor:teacher-01",
          domain: "institutional_operations",
          operation_type: "attendance.record",
          event_type: "education.classroom.attendance_recorded",
          payload_digest: "0000000000000000000000000000000000000000000000000000000000000000",
          payload: { learner_ref: "learner:stu-1", status: "present" },
          occurred_at: "2026-12-13T12:00:00Z"
        },
        { nowMs: Date.parse("2026-12-13T12:01:00Z") }
      ),
    /payload_digest does not match/i
  );

  journalService.close();
  db.close();
});

test("Phase 34.2: non-retryable authorization denial and revoked device quarantine instead of entering RETRY_REQUIRED", async () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  const action = journalService.captureOfflineAction(
    {
      ...scope,
      action_id: "act-p34-deny-1",
      event_id: "evt-p34-deny-1",
      idempotency_key: "idem-p34-deny-1",
      device_sequence: 1,
      actor_ref: "actor:teacher-01",
      domain: "institutional_operations",
      operation_type: "attendance.record",
      event_type: "education.classroom.attendance_recorded",
      payload: { learner_ref: "learner:stu-1", status: "present" },
      authority_revision: 4,
      authority_expires_at: "2026-12-14T12:00:00Z",
      occurred_at: "2026-12-13T12:00:00Z",
      queue_immediately: true
    },
    { nowMs: Date.parse("2026-12-13T12:01:00Z") }
  );

  const syncService = createOfflineSynchronizationService({
    journalService,
    resolveTrustedScope: async () => ({
      tenant_id: scope.tenant_id,
      record_scope: "institution_scoped",
      record_owner_institution_id: scope.institution_id
    }),
    resolveAuthorizationEvidence: async () => {
      const err = new Error("Actor permission revoked by institution PDP");
      err.code = "AUTHORIZATION_DENIED";
      err.retryable = false;
      throw err;
    },
    verifyServerDisposition: async () => ({ verified: true }),
    submitAuthorizedEvent: async () => ({
      submission_id: "should-not-run",
      disposition: "PENDING",
      identity_result: "FIRST_SEEN"
    })
  });

  const res = await syncService.synchronizeAction(action.action_id, {
    localScope: scope,
    nowIso: "2026-12-13T12:05:00Z"
  });
  assert.equal(res.status, "quarantined_permanent_denial");
  assert.equal(res.classification, SYNC_FAILURE_CLASSIFICATION.PERMANENT_AUTHORIZATION_DENIAL);
  assert.equal(res.action.lifecycle_state, LOCAL_ACTION_STATE.QUARANTINED);
  assert.equal(res.action.authoritative_acceptance, false);

  journalService.close();
  db.close();
});

test("Phase 34.3 & 34.4: disposition replay protection and authority snapshot high-water marks survive verifier recreation", async () => {
  const db = new DatabaseSync(":memory:");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");

  // Durable replay store survives creating a brand-new verifier instance
  const replayStore = createSqliteDispositionReplayStore(db);
  const verifier1 = createCryptographicServerDispositionVerifier({
    resolveVerificationKey: async () => publicKey,
    nowFn: () => "2026-12-13T12:10:00Z",
    replayStore
  });

  const actionRecord = {
    action_id: "act-p34-rep-1",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    event_id: "evt-p34-rep-1",
    idempotency_key: "idem-p34-rep-1",
    payload_digest: "sha256-test-digest-p34",
    authority_revision: 5
  };

  const proof = signServerDispositionProof({
    privateKey,
    key_id: "inst-key-1",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    action_id: actionRecord.action_id,
    event_id: actionRecord.event_id,
    idempotency_key: actionRecord.idempotency_key,
    payload_digest: actionRecord.payload_digest,
    server_submission_id: "sub-p34-rep-1",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-p34-rep-1",
    authority_revision: 5,
    issued_at: "2026-12-13T12:08:00Z",
    expires_at: "2026-12-13T13:08:00Z"
  });

  const firstVerify = await verifier1({
    action: actionRecord,
    localScope: scope,
    server_submission_id: "sub-p34-rep-1",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-p34-rep-1",
    disposition_proof: proof,
    observed_authority_revision: 5
  });
  assert.equal(firstVerify.verified, true);

  // Simulate process restart with fresh in-memory Set backed by the same SQLite replayStore
  const verifier2 = createCryptographicServerDispositionVerifier({
    resolveVerificationKey: async () => publicKey,
    nowFn: () => "2026-12-13T12:11:00Z",
    replayStore
  });
  const replayVerify = await verifier2({
    action: actionRecord,
    localScope: scope,
    server_submission_id: "sub-p34-rep-1",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-p34-rep-1",
    disposition_proof: proof,
    observed_authority_revision: 5
  });
  assert.equal(replayVerify.verified, false);
  assert.match(replayVerify.reason, /replay detected/i);

  // Durable authority high-water mark store survives verifier recreation
  const hwmStore = createSqliteAuthorityHighWaterMarkStore(db, { scopeKey: scope.device_id });
  const snapVerifier1 = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async () => publicKey,
    nowFn: () => "2026-12-13T12:30:00Z",
    highWaterMarkStore: hwmStore
  });

  const snapRev6 = signOfflineAuthoritySnapshot({
    privateKey,
    key_id: "inst-key-1",
    snapshot_id: "snap-p34-rev6",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id,
    actor_ref: "actor:teacher-01",
    authority_revision: 6,
    allowed_operations: ["attendance.record"],
    issued_at: "2026-12-13T12:00:00Z",
    expires_at: "2026-12-14T12:00:00Z"
  });

  const snapOk = await snapVerifier1.verifySnapshot({
    snapshot: snapRev6,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:teacher-01",
    required_operation: "attendance.record"
  });
  assert.equal(snapOk.verified, true);

  // Simulate device restart with rolled-back system clock (11:00Z < 12:30Z persisted HWM)
  const snapVerifier2 = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async () => publicKey,
    nowFn: () => "2026-12-13T11:00:00Z",
    highWaterMarkStore: hwmStore
  });
  const rollbackRes = await snapVerifier2.verifySnapshot({
    snapshot: snapRev6,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:teacher-01",
    required_operation: "attendance.record"
  });
  assert.equal(rollbackRes.verified, false);
  assert.equal(rollbackRes.status, AUTHORITY_SNAPSHOT_STATUS.CLOCK_ROLLBACK_DETECTED);

  // Also rejects older revision (rev 5 < persisted rev 6 floor) even when caller passes minimum_authority_revision: 1
  const snapVerifier3 = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async () => publicKey,
    nowFn: () => "2026-12-13T12:35:00Z",
    highWaterMarkStore: hwmStore
  });
  const snapRev5 = signOfflineAuthoritySnapshot({
    privateKey,
    key_id: "inst-key-1",
    snapshot_id: "snap-p34-rev5",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id,
    actor_ref: "actor:teacher-01",
    authority_revision: 5,
    allowed_operations: ["attendance.record"],
    issued_at: "2026-12-13T12:00:00Z",
    expires_at: "2026-12-14T12:00:00Z"
  });
  const staleRevRes = await snapVerifier3.verifySnapshot({
    snapshot: snapRev5,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: "actor:teacher-01",
    required_operation: "attendance.record",
    minimum_authority_revision: 1
  });
  assert.equal(staleRevRes.verified, false);
  assert.equal(staleRevRes.status, AUTHORITY_SNAPSHOT_STATUS.STALE_REVISION);

  db.close();
});

import { generateKeyPairSync as genEcKeyPair, createCipheriv, createDecipheriv, randomBytes, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";
import {
NETWORK_CONNECTION_PROFILE,
createBandwidthBudgetTracker,
createSqliteBandwidthBudgetStore,
createMeteredSyncPolicyController,
HARDWARE_BRIDGE_EVIDENCE_MODE,
createMacOsKeychainDeviceKeyProvider,
LOCAL_ACTION_STATE as STATE_P34
} from "../../src/offline/index.mjs";

test("Phase 34.5: metered network policy defers non-safeguarding records under METERED_CONSTRAINED and persists budget across restarts", () => {
const db = new DatabaseSync(":memory:");
const budgetStore = createSqliteBandwidthBudgetStore(db, { scopeKey: scope.device_id });
const tracker1 = createBandwidthBudgetTracker({
maxBytesPerWindow: 4096,
maxBytesPerBatch: 2048,
budgetStore
});
const policyController = createMeteredSyncPolicyController({
budgetTracker: tracker1,
initialProfile: NETWORK_CONNECTION_PROFILE.METERED_CONSTRAINED
});

const actions = [
{
action_id: "act-m-1",
event_id: "evt-m-1",
idempotency_key: "idem-m-1",
...scope,
device_sequence: 1,
domain: "learning_and_curriculum",
operation_type: "lesson.progress.record",
event_type: "education.lesson.progress_recorded",
captured_at: "2026-12-13T12:00:00Z",
authority_revision: 6,
authority_expires_at: "2026-12-14T12:00:00Z",
lifecycle_state: STATE_P34.QUEUED,
payload_digest: "dig-m-1",
payload: { lesson_id: "l1", score: 90 }
},
{
action_id: "act-m-2",
event_id: "evt-m-2",
idempotency_key: "idem-m-2",
...scope,
device_sequence: 2,
domain: "child_safeguarding",
operation_type: "safeguarding.event.record",
event_type: "education.safeguarding.event_recorded",
captured_at: "2026-12-13T12:01:00Z",
authority_revision: 6,
authority_expires_at: "2026-12-14T12:00:00Z",
lifecycle_state: STATE_P34.QUEUED,
payload_digest: "dig-m-2",
payload: { safeguarding_event_type: "pickup_request_intake", incident_ref: "inc-9" }
}
];

// Under METERED_CONSTRAINED, only child_safeguarding transmits; curriculum progress is deferred
const constrainedPlan = policyController.planPolicyAwareSync({
localScope: scope,
actions,
nowIso: "2026-12-13T12:05:00Z"
});
assert.deepEqual(constrainedPlan.selected_action_ids, ["act-m-2"]);
assert.deepEqual(constrainedPlan.deferred_due_to_metered_policy, ["act-m-1"]);

tracker1.recordTransmission({
bytes: constrainedPlan.batch.compressed_bytes,
nowIso: "2026-12-13T12:05:01Z"
});

// Simulate process restart with new tracker backed by the same SQLite budgetStore
const tracker2 = createBandwidthBudgetTracker({
maxBytesPerWindow: 4096,
maxBytesPerBatch: 2048,
budgetStore
});
const remainingAfterRestart = tracker2.getRemainingBudget("2026-12-13T12:06:00Z");
assert.equal(remainingAfterRestart.used_bytes, constrainedPlan.batch.compressed_bytes);

// Under OFFLINE profile, zero bytes transmit
policyController.setConnectionProfile(NETWORK_CONNECTION_PROFILE.OFFLINE);
const offlinePlan = policyController.planPolicyAwareSync({
localScope: scope,
actions,
nowIso: "2026-12-13T12:07:00Z"
});
assert.equal(offlinePlan.selected_action_ids.length, 0);
assert.equal(offlinePlan.effective_budget_cap_bytes, 0);

db.close();
});

test("Phase 34.6: distinguishes simulated contract-test hardware bridges from verified native OS subsystem evidence", () => {
function makeBridge(extra = {}) {
const keys = new Map();
return {
...extra,
isAvailable: () => true,
createHardwareKey: ({ key_id }) => {
const { publicKey, privateKey } = genEcKeyPair("ec", { namedCurve: "prime256v1" });
keys.set(key_id, { kek: randomBytes(32), publicKey, privateKey });
return { hardware_handle: key_id, extractable: false };
},
deleteHardwareKey: ({ key_id }) => keys.delete(key_id),
wrapWithHardwareKey: ({ hardware_handle, plaintext_dek }) => {
const e = keys.get(hardware_handle);
const iv = randomBytes(12);
const c = createCipheriv("aes-256-gcm", e.kek, iv);
return { iv: iv.toString("base64url"), tag: c.getAuthTag().toString("base64url"), ct: Buffer.concat([c.update(plaintext_dek), c.final()]).toString("base64url") };
},
unwrapWithHardwareKey: ({ hardware_handle, wrapped_payload }) => {
const e = keys.get(hardware_handle);
const d = createDecipheriv("aes-256-gcm", e.kek, Buffer.from(wrapped_payload.iv, "base64url"));
d.setAuthTag(Buffer.from(wrapped_payload.tag, "base64url"));
return Buffer.concat([d.update(Buffer.from(wrapped_payload.ct, "base64url")), d.final()]);
},
signWithHardwareKey: ({ hardware_handle, payload }) =>
cryptoSign("sha256", payload, keys.get(hardware_handle).privateKey).toString("base64url"),
verifyWithHardwareKey: ({ hardware_handle, payload, signature }) =>
cryptoVerify("sha256", payload, keys.get(hardware_handle).publicKey, Buffer.from(signature, "base64url"))
};
}

const simulatedProvider = createMacOsKeychainDeviceKeyProvider({
...scope,
runtime_platform: "darwin",
nativeBridge: makeBridge()
});
const simCaps = simulatedProvider.getCapabilities();
assert.equal(simCaps.bridge_evidence_mode, HARDWARE_BRIDGE_EVIDENCE_MODE.SIMULATED_CONTRACT_TEST);
assert.equal(simCaps.hardware_evidence_verified, false);

const nativeProvider = createMacOsKeychainDeviceKeyProvider({
...scope,
runtime_platform: "darwin",
nativeBridge: makeBridge({
bridge_evidence_mode: HARDWARE_BRIDGE_EVIDENCE_MODE.NATIVE_OS_SUBSYSTEM,
subsystem_vendor: "Apple Inc.",
subsystem_binding_ref: "com.apple.setoken:slot-0"
})
});
const nativeCaps = nativeProvider.getCapabilities();
assert.equal(nativeCaps.bridge_evidence_mode, HARDWARE_BRIDGE_EVIDENCE_MODE.NATIVE_OS_SUBSYSTEM);
assert.equal(nativeCaps.hardware_evidence_verified, true);
assert.equal(nativeCaps.subsystem_vendor, "Apple Inc.");
});
