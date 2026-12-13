import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  createDeviceTrustManager,
  DEVICE_TRUST_STATE
} from "../../src/offline/device-trust-manager.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import { createOfflineSynchronizationService } from "../../src/offline/synchronization-service.mjs";
import { createDeviceRegistrationService } from "../../src/offline/device-registration-service.mjs";
import {
  signOfflineAuthoritySnapshot,
  createOfflineAuthoritySnapshotVerifier
} from "../../src/offline/offline-authority-snapshot.mjs";
import { createCryptographicServerDispositionVerifier } from "../../src/offline/server-disposition-verifier.mjs";
import { LOCAL_DATA_CLASSIFICATION } from "../../src/offline/local-data-protection.mjs";
import {
  createLocalRetentionService,
  createSecureSynchronizationBoundary
} from "../../src/offline/local-security-boundary.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-cap-01"
};

test("SecureSynchronizationBoundary blocks REVOKED, REPLACED, and LOST_WIPED devices via assertDeviceTrustCapability", async () => {
  const authorityKeys = generateKeyPairSync("ed25519");
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  journalService.captureOfflineAction(
    {
      action_id: "act-cap-sync-01",
      event_id: "evt-cap-sync-01",
      idempotency_key: "idem-cap-sync-01",
      ...scope,
      device_sequence: 1,
      actor_ref: "actor:teacher-01",
      domain: "learning_and_curriculum",
      operation_type: "lesson.progress.record",
      captured_at: "2026-12-13T10:00:00Z",
      authority_revision: 1,
      authority_expires_at: "2026-12-14T10:00:00Z",
      payload: { lesson_id: "math-1", status: "completed" }
    },
    { nowMs: Date.parse("2026-12-13T10:01:00Z") }
  );

  const deviceRegistrationService = createDeviceRegistrationService({
    nowFn: () => "2026-12-13T10:00:00Z"
  });
  deviceRegistrationService.beginProvisioning({
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id,
    credential_key_id: "dev-k1",
    permitted_operations: ["lesson.progress.record"],
    registration_evidence_ref: "ev-reg-1",
    actor_ref: "actor:admin-1"
  });
  deviceRegistrationService.activateDevice({
    tenant_id: scope.tenant_id,
    device_id: scope.device_id,
    actor_ref: "actor:admin-1"
  });

  const authoritySnapshotVerifier = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async () => authorityKeys.publicKey,
    nowFn: () => "2026-12-13T10:30:00Z"
  });

  const snapshot = signOfflineAuthoritySnapshot({
    snapshot_id: "snap-cap-01",
    ...scope,
    actor_ref: "actor:teacher-01",
    allowed_operations: ["lesson.progress.record"],
    authority_revision: 1,
    issued_at: "2026-12-13T09:30:00Z",
    expires_at: "2026-12-14T09:30:00Z",
    key_id: "auth-key-1",
    privateKey: authorityKeys.privateKey
  });

  const synchronizationService = createOfflineSynchronizationService({
    journalService,
    getCurrentAuthorityRevision: async () => 1,
    resolveTrustedScope: async () => ({
      tenant_id: scope.tenant_id,
      record_scope: "institution_scoped",
      record_owner_institution_id: scope.institution_id
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: createCryptographicServerDispositionVerifier({
      resolveVerificationKey: async () => authorityKeys.publicKey,
      nowFn: () => "2026-12-13T10:31:00Z"
    }),
    submitAuthorizedEvent: async () => {
      throw new Error("Transport should never be reached for non-active device trust states.");
    }
  });

  for (const terminalState of [
    DEVICE_TRUST_STATE.REVOKED,
    DEVICE_TRUST_STATE.REPLACED,
    DEVICE_TRUST_STATE.LOST_WIPED
  ]) {
    const trustManager = createDeviceTrustManager(scope);
    if (terminalState === DEVICE_TRUST_STATE.REVOKED) {
      trustManager.revokeDevice({ reason: "Administrative revocation" });
    } else if (terminalState === DEVICE_TRUST_STATE.REPLACED) {
      trustManager.replaceDevice({ replacement_device_id: "device-tablet-cap-02", reason: "Hardware upgrade" });
    } else {
      trustManager.declareLostAndCryptoShred({ reason: "Device reported lost" });
    }

    const boundary = createSecureSynchronizationBoundary({
      journalService,
      deviceTrustManager: trustManager,
      deviceRegistrationService,
      authoritySnapshotVerifier,
      synchronizationService
    });

    await assert.rejects(
      () =>
        boundary.authorizeAndSynchronizeAction({
          action_id: "act-cap-sync-01",
          localScope: scope,
          expected_credential_version: 1,
          authority_snapshot: snapshot,
          nowIso: "2026-12-13T10:30:00Z"
        }),
      new RegExp(`Device in ${terminalState} state`, "i")
    );
  }

  journalService.close();
  db.close();
});

test("LocalRetentionService enforces RETAIN capability across terminal trust states and rejects unrecognized trust states", () => {
  const retention = createLocalRetentionService({
    nowFn: () => "2026-12-13T18:00:00Z"
  });

  for (const state of [
    DEVICE_TRUST_STATE.REVOKED,
    DEVICE_TRUST_STATE.REPLACED,
    DEVICE_TRUST_STATE.LOST_WIPED
  ]) {
    const purged = [];
    const audit = retention.executeGovernedPurge({
      localScope: scope,
      trustState: state,
      actions: [
        {
          action_id: `act-settled-${state}`,
          lifecycle_state: "ACCEPTED",
          data_classification: LOCAL_DATA_CLASSIFICATION.SAFEGUARDING_SENSITIVE,
          updated_at: "2026-12-13T12:00:00Z"
        },
        {
          action_id: `act-queued-${state}`,
          lifecycle_state: "QUEUED",
          data_classification: LOCAL_DATA_CLASSIFICATION.SAFEGUARDING_SENSITIVE,
          updated_at: "2026-12-13T12:00:00Z"
        }
      ],
      deleteSettledActionFn: (id) => purged.push(id),
      actor_ref: "actor:system-retention"
    });
    assert.deepEqual(purged, [`act-settled-${state}`]);
    assert.deepEqual(audit.retained_unsynced_action_ids, [`act-queued-${state}`]);
  }

  assert.throws(
    () =>
      retention.executeGovernedPurge({
        localScope: scope,
        trustState: "UNTRUSTED_UNKNOWN",
        actions: [],
        deleteSettledActionFn: () => {},
        actor_ref: "actor:system-retention"
      }),
    /unrecognized or untrusted/i
  );
});
