import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createDeviceTrustManager } from "../../src/offline/device-trust-manager.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";

function sampleRecord(overrides = {}) {
  return {
    action_id: "act-zeroize-001",
    action_type: "lesson.progress.record",
    action_schema_version: "1.0.0",
    actor_ref: "actor:teacher-01",
    occurred_at: "2026-12-13T10:00:00.000Z",
    payload: {
      learner_ref: "learner:child-secret-01",
      lesson_id: "math-1"
    },
    ...overrides
  };
}

test("SQLite appendAction zeroizes active DEK buffer on both success and encryption failure", () => {
  const scope = {
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    device_id: "device-tablet-secure-01"
  };

  const baseTrustManager = createDeviceTrustManager({
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id
  });

  let lastActiveDek = null;
  const spyTrustManager = {
    ...baseTrustManager,
    getActiveEncryptionKey() {
      const keyMaterial = baseTrustManager.getActiveEncryptionKey();
      lastActiveDek = keyMaterial.dek;
      return keyMaterial;
    }
  };

  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db, {
    deviceTrustManager: spyTrustManager,
    requireAtRestEncryption: true
  });

  // 1. Success path zeroizes the returned DEK copy while keeping trustManager intact
  const firstRes = repo.appendAction(sampleRecord(), scope);
  assert.equal(firstRes.outcome, "FIRST_SEEN");
  assert.ok(Buffer.isBuffer(lastActiveDek));
  assert.equal(lastActiveDek.length, 32);
  assert.ok(lastActiveDek.every((b) => b === 0));

  const loaded = repo.getAction("act-zeroize-001", scope);
  assert.equal(loaded.payload.learner_ref, "learner:child-secret-01");

  // 2. Failure path inside try block still zeroizes the DEK buffer in finally
  let badDek = null;
  const failingTrustManager = {
    ...baseTrustManager,
    getActiveEncryptionKey() {
      badDek = randomBytes(16); // Invalid key length causes encryptLocalRecordAtRest to throw
      return { key_id: "bad-dek-1", dek: badDek };
    }
  };

  const failingDb = new DatabaseSync(":memory:");
  const failingRepo = createSqliteLocalActionJournalRepository(failingDb, {
    deviceTrustManager: failingTrustManager,
    requireAtRestEncryption: true
  });

  assert.throws(() => {
    failingRepo.appendAction(sampleRecord({ action_id: "act-zeroize-fail-001" }), scope);
  });
  assert.ok(Buffer.isBuffer(badDek));
  assert.ok(badDek.every((b) => b === 0));

  failingRepo.close();
  failingDb.close();
  repo.close();
  db.close();
});
