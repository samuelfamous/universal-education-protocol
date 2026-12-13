import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createDeviceTrustManager } from "../../src/offline/device-trust-manager.mjs";
import { createEphemeralTestDeviceKeyProvider } from "../../src/offline/device-key-provider.mjs";
import { createLocalDataProtection } from "../../src/offline/local-data-protection.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-mig-01"
};

test("SQLite repository reads legacy __encrypted_at_rest records while writing new records via LocalDataProtection", () => {
  const db = new DatabaseSync(":memory:");
  const trustManager = createDeviceTrustManager(scope);
  const keyProvider = createEphemeralTestDeviceKeyProvider(scope);
  keyProvider.provisionKey({ key_id: "master-mig-k1" });
  const ldp = createLocalDataProtection({
    deviceKeyProvider: keyProvider,
    allowEphemeralTestProvider: true
  });

  const legacyRepo = createSqliteLocalActionJournalRepository(db, {
    deviceTrustManager: trustManager,
    requireAtRestEncryption: true
  });

  const legacyRes = legacyRepo.appendAction({
    action_id: "act-legacy-01",
    action_type: "lesson.progress.record",
    action_schema_version: "1.0.0",
    actor_ref: "actor:teacher-01",
    occurred_at: "2026-12-13T10:00:00.000Z",
    payload: { learner_ref: "learner:legacy-01", lesson_id: "math-1" }
  }, scope);
  assert.equal(legacyRes.outcome, "FIRST_SEEN");

  const legacyRaw = db.prepare("SELECT payload_json FROM local_action_journal WHERE action_id = ?").get("act-legacy-01");
  assert.equal(JSON.parse(legacyRaw.payload_json).__encrypted_at_rest, true);

  const migratedRepo = createSqliteLocalActionJournalRepository(db, {
    deviceTrustManager: trustManager,
    localDataProtection: ldp,
    requireAtRestEncryption: true
  });

  const newRes = migratedRepo.appendAction({
    action_id: "act-ldp-02",
    action_type: "lesson.progress.record",
    action_schema_version: "1.0.0",
    actor_ref: "actor:teacher-01",
    occurred_at: "2026-12-13T10:05:00.000Z",
    payload: { learner_ref: "learner:ldp-02", lesson_id: "math-2" }
  }, scope);
  assert.equal(newRes.outcome, "FIRST_SEEN");

  const ldpRaw = db.prepare("SELECT payload_json FROM local_action_journal WHERE action_id = ?").get("act-ldp-02");
  assert.equal(JSON.parse(ldpRaw.payload_json).__local_data_protection, true);
  assert.equal(ldpRaw.payload_json.includes("learner:ldp-02"), false);

  assert.equal(migratedRepo.getAction("act-legacy-01", scope).payload.learner_ref, "learner:legacy-01");
  assert.equal(migratedRepo.getAction("act-ldp-02", scope).payload.learner_ref, "learner:ldp-02");

  migratedRepo.close();
  db.close();
});


test("createSqliteLocalActionJournalRepository works with localDataProtection alone when requireAtRestEncryption is true", () => {
  const db = new DatabaseSync(":memory:");
  const keyProvider = createEphemeralTestDeviceKeyProvider(scope);
  keyProvider.provisionKey({ key_id: "master-only-ldp-k1" });
  const ldp = createLocalDataProtection({
    deviceKeyProvider: keyProvider,
    allowEphemeralTestProvider: true
  });

  const repo = createSqliteLocalActionJournalRepository(db, {
    localDataProtection: ldp,
    requireAtRestEncryption: true
  });

  const appended = repo.appendAction({
    action_id: "act-ldp-only-01",
    action_type: "lesson.progress.record",
    action_schema_version: "1.0.0",
    actor_ref: "actor:teacher-02",
    occurred_at: "2026-12-13T11:00:00.000Z",
    payload: { learner_ref: "learner:ldp-only-01", lesson_id: "sci-2" }
  }, scope);
  assert.equal(appended.outcome, "FIRST_SEEN");

  const rawRow = db.prepare("SELECT payload_json FROM local_action_journal WHERE action_id = ?").get("act-ldp-only-01");
  assert.equal(JSON.parse(rawRow.payload_json).__local_data_protection, true);
  assert.equal(rawRow.payload_json.includes("learner:ldp-only-01"), false);

  const loaded = repo.getAction("act-ldp-only-01", scope);
  assert.equal(loaded.payload.learner_ref, "learner:ldp-only-01");
  assert.equal(loaded.payload.lesson_id, "sci-2");

  repo.close();
  db.close();
});


test("getAction throws when requireAtRestEncryption is true and a row contains unencrypted plaintext JSON", () => {
  const db = new DatabaseSync(":memory:");
  const plaintextRepo = createSqliteLocalActionJournalRepository(db, {
    requireAtRestEncryption: false
  });

  const appended = plaintextRepo.appendAction({
    action_id: "act-plaintext-01",
    action_type: "lesson.progress.record",
    action_schema_version: "1.0.0",
    actor_ref: "actor:teacher-03",
    occurred_at: "2026-12-13T12:00:00.000Z",
    payload: { learner_ref: "learner:plain-01", lesson_id: "eng-1" }
  }, scope);
  assert.equal(appended.outcome, "FIRST_SEEN");

  const keyProvider = createEphemeralTestDeviceKeyProvider(scope);
  keyProvider.provisionKey({ key_id: "master-enforce-k1" });
  const ldp = createLocalDataProtection({
    deviceKeyProvider: keyProvider,
    allowEphemeralTestProvider: true
  });

  const strictRepo = createSqliteLocalActionJournalRepository(db, {
    localDataProtection: ldp,
    requireAtRestEncryption: true
  });

  assert.throws(
    () => strictRepo.getAction("act-plaintext-01", scope),
    /plaintext record found while requireAtRestEncryption is enabled/i
  );

  strictRepo.close();
  db.close();
});
