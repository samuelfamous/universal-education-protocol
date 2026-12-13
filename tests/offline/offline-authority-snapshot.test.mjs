import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import {
  AUTHORITY_SNAPSHOT_STATUS,
  signOfflineAuthoritySnapshot,
  createOfflineAuthoritySnapshotVerifier
} from "../../src/offline/offline-authority-snapshot.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-01",
  actor_ref: "actor:teacher-01"
};

test("verifies valid Ed25519 snapshot and rejects tampered, expired, stale, revoked, or over-long snapshots", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const otherKeys = generateKeyPairSync("ed25519");
  let currentTime = "2026-12-13T10:30:00Z";
  const revokedIds = new Set();

  const verifier = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async ({ tenant_id, institution_id, key_id }) => {
      if (tenant_id === scope.tenant_id && institution_id === scope.institution_id && key_id === "auth-k1") {
        return publicKey;
      }
      return null;
    },
    isSnapshotRevoked: async (snapshotId) => revokedIds.has(snapshotId),
    nowFn: () => currentTime,
    maxOfflineValidityMs: 8 * 60 * 60 * 1000 // 8 hours max offline window
  });

  const validSnapshot = signOfflineAuthoritySnapshot({
    privateKey,
    key_id: "auth-k1",
    snapshot_id: "snap-100",
    ...scope,
    policy_ref: "omnied-classroom-offline",
    policy_version: "2.1.0",
    authority_revision: 12,
    allowed_operations: ["lesson.progress.record", "attendance.record"],
    issued_at: "2026-12-13T10:00:00Z",
    expires_at: "2026-12-13T16:00:00Z"
  });

  const ok = await verifier.verifySnapshot({
    snapshot: validSnapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref,
    required_operation: "attendance.record",
    minimum_authority_revision: 12
  });
  assert.equal(ok.verified, true);
  assert.equal(ok.status, AUTHORITY_SNAPSHOT_STATUS.VERIFIED);

  // Rejects unauthorized operation
  const wrongOp = await verifier.verifySnapshot({
    snapshot: validSnapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref,
    required_operation: "child.handover.release"
  });
  assert.equal(wrongOp.verified, false);
  assert.equal(wrongOp.status, AUTHORITY_SNAPSHOT_STATUS.SCOPE_OR_OPERATION_DENIED);

  // Rejects stale revision
  const stale = await verifier.verifySnapshot({
    snapshot: validSnapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref,
    minimum_authority_revision: 13
  });
  assert.equal(stale.verified, false);
  assert.equal(stale.status, AUTHORITY_SNAPSHOT_STATUS.STALE_REVISION);

  // Rejects forged signature from different institution/key
  const forged = signOfflineAuthoritySnapshot({
    privateKey: otherKeys.privateKey,
    key_id: "auth-k1",
    snapshot_id: "snap-forged",
    ...scope,
    authority_revision: 12,
    allowed_operations: ["attendance.record"],
    issued_at: "2026-12-13T10:00:00Z",
    expires_at: "2026-12-13T16:00:00Z"
  });
  const forgedRes = await verifier.verifySnapshot({
    snapshot: forged,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref
  });
  assert.equal(forgedRes.verified, false);
  assert.equal(forgedRes.status, AUTHORITY_SNAPSHOT_STATUS.INVALID_SIGNATURE);

  // Rejects snapshot exceeding bounded maxOfflineValidityMs
  const overLong = signOfflineAuthoritySnapshot({
    privateKey,
    key_id: "auth-k1",
    snapshot_id: "snap-overlong",
    ...scope,
    authority_revision: 12,
    allowed_operations: ["attendance.record"],
    issued_at: "2026-12-13T10:00:00Z",
    expires_at: "2026-12-20T10:00:00Z"
  });
  const overLongRes = await verifier.verifySnapshot({
    snapshot: overLong,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref
  });
  assert.equal(overLongRes.verified, false);
  assert.equal(overLongRes.status, AUTHORITY_SNAPSHOT_STATUS.MALFORMED);

  // Rejects revoked snapshot
  revokedIds.add("snap-100");
  const revRes = await verifier.verifySnapshot({
    snapshot: validSnapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref
  });
  assert.equal(revRes.verified, false);
  assert.equal(revRes.status, AUTHORITY_SNAPSHOT_STATUS.REVOKED);
});

test("blocks device clock rollback from extending an expired authority snapshot", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  let deviceClock = "2026-12-13T14:00:00Z";

  const verifier = createOfflineAuthoritySnapshotVerifier({
    resolveAuthorityPublicKey: async () => publicKey,
    nowFn: () => deviceClock,
    allowedClockJitterMs: 5_000
  });

  const snapshot = signOfflineAuthoritySnapshot({
    privateKey,
    key_id: "auth-k1",
    snapshot_id: "snap-rollback-test",
    ...scope,
    authority_revision: 5,
    allowed_operations: ["lesson.progress.record"],
    issued_at: "2026-12-13T10:00:00Z",
    expires_at: "2026-12-13T15:00:00Z"
  });

  // First check at 14:00Z succeeds and advances high-water mark to 14:00Z
  const first = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref
  });
  assert.equal(first.verified, true);
  assert.equal(verifier.getClockHighWaterMark(), "2026-12-13T14:00:00.000Z");

  // Time advances past 15:00Z expiry -> EXPIRED, high-water mark becomes 16:00Z
  deviceClock = "2026-12-13T16:00:00Z";
  const expired = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref
  });
  assert.equal(expired.verified, false);
  assert.equal(expired.status, AUTHORITY_SNAPSHOT_STATUS.EXPIRED);

  // Device clock is rolled back to 13:30Z to try to make snapshot appear valid again -> CLOCK_ROLLBACK_DETECTED
  deviceClock = "2026-12-13T13:30:00Z";
  const rollback = await verifier.verifySnapshot({
    snapshot,
    expected_tenant_id: scope.tenant_id,
    expected_institution_id: scope.institution_id,
    expected_device_id: scope.device_id,
    expected_actor_ref: scope.actor_ref
  });
  assert.equal(rollback.verified, false);
  assert.equal(rollback.status, AUTHORITY_SNAPSHOT_STATUS.CLOCK_ROLLBACK_DETECTED);
});
