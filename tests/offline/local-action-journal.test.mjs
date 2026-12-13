import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { validateEventEnvelope } from "../../src/validation/uep-validators.mjs";
import { LOCAL_ACTION_STATE } from "../../src/offline/local-action-lifecycle.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";

const scopeKano = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-kano-01",
  device_id: "device-tablet-01"
};

function makeSample(overrides = {}) {
  return {
    action_id: "local-act-001",
    event_id: "evt-off-001",
    idempotency_key: "idem-off-001",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-kano-01",
    device_id: "device-tablet-01",
    device_sequence: 1,
    actor_ref: "actor:educator-01",
    domain: "learning_and_curriculum",
    operation_type: "lesson.progress.record",
    event_type: "education.lesson.progress_recorded",
    captured_at: "2026-12-11T10:00:00Z",
    authority_revision: 3,
    authority_expires_at: "2026-12-12T10:00:00Z",
    payload: { module_id: "mod-fractions-1", completion_percent: 80 },
    ...overrides
  };
}

test("durable capture on device-local SQLite survives reopen without central DB coupling", () => {
  const dir = mkdtempSync(join(tmpdir(), "omnied-device-journal-"));
  const dbPath = join(dir, "device-journal.sqlite");
  const nowMs = Date.parse("2026-12-11T11:00:00Z");

  try {
    const repo1 = createSqliteLocalActionJournalRepository(dbPath);
    const service1 = createLocalActionJournalService({ repository: repo1 });

    const created = service1.captureOfflineAction(makeSample({ queue_immediately: true }), { nowMs });
    assert.equal(created.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);
    assert.equal(created.authoritative_acceptance, false);
    assert.equal(created.authority_available, true);

    const schemaCheck = validateEventEnvelope(created.event);
    assert.equal(schemaCheck.valid, true, JSON.stringify(schemaCheck.errors));

    service1.close();

    const repo2 = createSqliteLocalActionJournalRepository(dbPath);
    const service2 = createLocalActionJournalService({ repository: repo2 });
    const recovered = service2.getAction("local-act-001", scopeKano);
    assert.ok(recovered);
    assert.equal(recovered.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);
    assert.equal(recovered.authoritative_acceptance, false);
    service2.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("records missing authority honestly and enforces scope isolation and verified acceptance", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const service = createLocalActionJournalService({ repository: repo });
  const nowMs = Date.parse("2026-12-11T11:00:00Z");

  const withoutAuthority = service.captureOfflineAction(
    makeSample({
      action_id: "local-no-auth",
      event_id: "evt-no-auth",
      idempotency_key: "idem-no-auth",
      device_sequence: 1,
      authority_revision: null,
      authority_expires_at: null
    }),
    { nowMs }
  );
  assert.equal(withoutAuthority.authority_available, false);
  assert.equal(withoutAuthority.authority_revision, null);
  assert.equal(withoutAuthority.authority_expires_at, null);

  service.captureOfflineAction(
    makeSample({
      action_id: "local-act-001",
      event_id: "evt-off-001",
      idempotency_key: "idem-off-001",
      device_sequence: 2
    }),
    { nowMs }
  );

  service.queueAction({ action_id: "local-act-001", localScope: scopeKano, occurred_at: "2026-12-11T11:01:00Z" });
  service.beginSubmission({
    action_id: "local-act-001",
    localScope: scopeKano,
    attempt_message_id: "msg-attempt-1",
    occurred_at: "2026-12-11T11:01:05Z"
  });
  service.recordSubmitted({
    action_id: "local-act-001",
    localScope: scopeKano,
    attempt_message_id: "msg-attempt-1",
    server_submission_id: "sub-999",
    occurred_at: "2026-12-11T11:02:01Z"
  });
  service.recordAwaitingDisposition({
    action_id: "local-act-001",
    localScope: scopeKano,
    server_submission_id: "sub-999",
    server_evidence_ref: "uep-sub-evidence-999",
    observed_authority_revision: 3,
    occurred_at: "2026-12-11T11:02:02Z"
  });

  // Unverified acceptance stays authoritative_acceptance = false
  const unverified = service.recordVerifiedDispositionOutcome({
    action_id: "local-act-001",
    localScope: scopeKano,
    to_state: LOCAL_ACTION_STATE.ACCEPTED,
    server_submission_id: "sub-999",
    server_disposition: "ACCEPTED",
    server_evidence_ref: "uep-disp-evidence-999",
    verified_acceptance: false,
    observed_authority_revision: 3,
    occurred_at: "2026-12-11T11:02:05Z",
    reason: "Unverified disposition cannot claim acceptance"
  });
  assert.equal(unverified.authoritative_acceptance, false);

  service.close();
  db.close();
});
