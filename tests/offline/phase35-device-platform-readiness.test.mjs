import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCipheriv, createDecipheriv, generateKeyPairSync, randomBytes, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  createAndroidKeystoreDeviceKeyProvider,
  createHostPlatformDeviceKeyProvider,
  createMacOsSecurityCliBridge,
  createDeviceRegistrationService,
  createSqliteDeviceRegistrationStore,
  DEVICE_REGISTRATION_STATE,
  auditOfflineStorageAndBackupBoundary,
  verifySecureDeviceWipe,
  generateDeviceValidationRecord,
  verifyDeviceValidationRecord,
  runConstrainedLowDataSimulation,
  createChildSafeguardingWorkflow,
  createLocalActionJournalService,
  createOfflineConflictRegistry,
  verifyClassroomSafeguardingReadiness,
  createLocalDataProtection,
  createEphemeralTestDeviceKeyProvider,
  LOCAL_DATA_CLASSIFICATION,
  LOCAL_ACTION_STATE
} from "../../src/offline/index.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-p35-01"
};

function makeBridge(extra = {}) {
  const keys = new Map();
  return {
    ...extra,
    isAvailable: () => true,
    createHardwareKey: ({ key_id }) => {
      const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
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

test("Phase 35.1: Android Keystore adapter, host platform detector, and macOS security CLI bridge fail closed when unavailable", () => {
  const androidProvider = createAndroidKeystoreDeviceKeyProvider({
    ...scope,
    runtime_platform: "android",
    nativeBridge: makeBridge()
  });
  assert.equal(androidProvider.getCapabilities().provider_id, "android-keystore-strongbox-v1");

  const unsupportedHost = createHostPlatformDeviceKeyProvider({
    ...scope,
    runtime_platform: "freebsd"
  });
  assert.equal(unsupportedHost.getCapabilities().protection_level, "unavailable");

  const failingCliBridge = createMacOsSecurityCliBridge({
    runtimePlatform: "darwin",
    execFn: () => {
      throw new Error("security CLI missing");
    }
  });
  assert.equal(failingCliBridge.isAvailable(), false);
});

test("Phase 35.2: SQLite-backed device registration survives restart, supports replacement, and detects version rollback", () => {
  const db = new DatabaseSync(":memory:");
  const store = createSqliteDeviceRegistrationStore(db);
  const svc1 = createDeviceRegistrationService({ registrationStore: store });

  svc1.beginProvisioning({
    ...scope,
    credential_key_id: "cred-k1",
    permitted_operations: ["attendance.record"],
    registration_evidence_ref: "ev-reg-1",
    actor_ref: "actor:admin-01",
    occurred_at: "2026-12-13T12:00:00Z"
  });
  svc1.activateDevice({
    tenant_id: scope.tenant_id,
    device_id: scope.device_id,
    credential_key_id: "cred-k1",
    actor_ref: "actor:admin-01",
    occurred_at: "2026-12-13T12:01:00Z"
  });

  const svc2 = createDeviceRegistrationService({ registrationStore: store });
  const recovered = svc2.recoverDeviceRegistration({
    tenant_id: scope.tenant_id,
    device_id: scope.device_id,
    expected_min_credential_version: 1,
    actor_ref: "actor:admin-01",
    occurred_at: "2026-12-13T12:02:00Z"
  });
  assert.equal(recovered.state, DEVICE_REGISTRATION_STATE.ACTIVE);
  assert.throws(() =>
    svc2.recoverDeviceRegistration({
      tenant_id: scope.tenant_id,
      device_id: scope.device_id,
      expected_min_credential_version: 5,
      actor_ref: "actor:admin-01",
      occurred_at: "2026-12-13T12:03:00Z"
    })
  );

  const replaced = svc2.replaceDevice({
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    previous_device_id: scope.device_id,
    replacement_device_id: "device-p35-02",
    new_credential_key_id: "cred-k2",
    permitted_operations: ["attendance.record"],
    replacement_evidence_ref: "ev-rep-1",
    actor_ref: "actor:admin-01",
    occurred_at: "2026-12-13T12:04:00Z"
  });
  assert.equal(replaced.state, DEVICE_REGISTRATION_STATE.ACTIVE);
  assert.equal(svc2.getDeviceRegistration({ tenant_id: scope.tenant_id, device_id: scope.device_id }).state, DEVICE_REGISTRATION_STATE.RETIRED);
  db.close();
});

test("Phase 35.3–35.6: storage/wipe boundary, low-data simulation, safeguarding readiness, and device validation record", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-p35-"));
  const dbPath = path.join(tmpDir, "db", "journal.sqlite");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(dbPath, "sqlite-placeholder", { mode: 0o600 });

  const badAudit = auditOfflineStorageAndBackupBoundary({
    dbPath,
    backupDir: path.join(path.dirname(dbPath), "backup-inside-db-dir")
  });
  assert.equal(badAudit.compliant, false);

  const goodAudit = auditOfflineStorageAndBackupBoundary({
    dbPath,
    backupDir: path.join(tmpDir, "safe-backups")
  });
  assert.equal(goodAudit.compliant, true);

  const keyProvider = createEphemeralTestDeviceKeyProvider(scope);
  keyProvider.provisionKey({ key_id: "wipe-k1" });
  const ldp = createLocalDataProtection({ deviceKeyProvider: keyProvider, allowEphemeralTestProvider: true });
  const aad = { ...scope, action_id: "act-w1", event_id: "evt-w1", payload_digest: "dig-w1", data_classification: LOCAL_DATA_CLASSIFICATION.SAFEGUARDING_SENSITIVE };
  const env = ldp.protectRecord({ plaintext: JSON.stringify({ note: "secret" }), aadContext: aad });
  keyProvider.retireKey({ key_id: "wipe-k1", compromised: true });
  const wipeRes = verifySecureDeviceWipe({
    deviceKeyProvider: keyProvider,
    keyId: "wipe-k1",
    wrappedDekBundle: env.wrapped_dek_bundle,
    aadContext: aad,
    localDataProtection: ldp
  });
  assert.equal(wipeRes.wipe_verified, true);

  const lowData = runConstrainedLowDataSimulation({
    localScope: scope,
    actions: [
      {
        action_id: "act-ld-1",
        event_id: "evt-ld-1",
        idempotency_key: "idem-ld-1",
        ...scope,
        device_sequence: 1,
        domain: "learning_and_curriculum",
        operation_type: "lesson.progress.record",
        event_type: "education.lesson.progress_recorded",
        captured_at: "2026-12-13T12:00:00Z",
        authority_revision: 6,
        authority_expires_at: "2026-12-14T12:00:00Z",
        lifecycle_state: LOCAL_ACTION_STATE.QUEUED,
        payload_digest: "dig-ld-1",
        payload: { lesson_id: "m1", score: 88 }
      },
      {
        action_id: "act-ld-2",
        event_id: "evt-ld-2",
        idempotency_key: "idem-ld-2",
        ...scope,
        device_sequence: 2,
        domain: "child_safeguarding",
        operation_type: "safeguarding.event.record",
        event_type: "education.safeguarding.event_recorded",
        captured_at: "2026-12-13T12:01:00Z",
        authority_revision: 6,
        authority_expires_at: "2026-12-14T12:00:00Z",
        lifecycle_state: LOCAL_ACTION_STATE.QUEUED,
        payload_digest: "dig-ld-2",
        payload: { safeguarding_event_type: "pickup_request_intake", incident_ref: "inc-1" }
      }
    ]
  });
  assert.equal(lowData.offline_drop_selected_count, 0);
  assert.equal(lowData.no_duplicate_on_resume, true);
  assert.equal(lowData.safeguarding_prioritized, true);

  const journal = createLocalActionJournalService({ repository: { appendAction: () => ({}), appendIdempotentAction: () => ({ status: "FIRST_SEEN" }), appendTransition: () => ({}), getAction: () => null, getQueuedActions: () => [], listActions: () => [], getTransitionHistory: () => [] } });
  const conflictRegistry = createOfflineConflictRegistry();
  const sgWorkflow = createChildSafeguardingWorkflow({
    journalService: journal,
    synchronizationService: { synchronizeAction: async () => ({}), synchronizePendingBatch: async () => ({}) },
    conflictRegistry
  });
  const sgCheck = verifyClassroomSafeguardingReadiness({
    safeguardingWorkflow: sgWorkflow,
    conflictRegistry,
    sampleIncidentInput: {
      ...scope,
      device_sequence: 1,
      actor_ref: "actor:staff-01",
      learner_ref: "learner-001",
      safeguarding_event_type: "handover_request_intake",
      incident_ref: "inc-2",
      captured_at: "2026-12-13T12:00:00Z",
      authority_revision: 6,
      authority_expires_at: "2026-12-14T12:00:00Z"
    }
  });
  assert.equal(sgCheck.ready, true);

  const valRecord = generateDeviceValidationRecord({
    device_id: scope.device_id,
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    platform: process.platform,
    providerCapabilities: keyProvider.getCapabilities(),
    lifecycleChecksPassed: true,
    storageBoundaryPassed: goodAudit.compliant,
    lowDataSimulationPassed: lowData.no_duplicate_on_resume,
    safeguardingReadinessPassed: sgCheck.ready
  });
  const valCheck = verifyDeviceValidationRecord(valRecord);
  assert.equal(valCheck.valid, true);
  assert.equal(valRecord.hardware_evidence_mode, "SIMULATED_CONTRACT_TEST");
  assert.equal(valRecord.independent_institutional_acceptance, "PENDING_INDEPENDENT_EVIDENCE");

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
