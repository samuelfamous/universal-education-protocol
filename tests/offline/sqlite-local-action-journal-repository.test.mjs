import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { LOCAL_ACTION_STATE as STATE } from "../../src/offline/local-action-lifecycle.mjs";
import {
  LOCAL_ACTION_REPOSITORY_RESULT as RESULT,
  assertLocalActionJournalRepository
} from "../../src/offline/local-action-journal-repository.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";

const scopeA = {
  tenant_id: "tenant-alpha",
  institution_id: "inst-alpha-01",
  device_id: "device-alpha-01"
};

const scopeB = {
  tenant_id: "tenant-alpha",
  institution_id: "inst-beta-02",
  device_id: "device-beta-01"
};

function sampleRecord(overrides = {}) {
  return {
    action_id: "act-sqlite-001",
    action_type: "attendance.record",
    action_schema_version: "1.0.0",
    actor_ref: "staff-001",
    occurred_at: "2026-12-11T12:00:00.000Z",
    payload: {
      learner_ref: "learner-001",
      attendance_status: "present"
    },
    ...overrides
  };
}

test("satisfies the repository interface contract", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  assert.equal(assertLocalActionJournalRepository(repo), repo);
  repo.close();
  db.close();
});

test("does not invent authority revision or expiry when institutional authority is absent", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);

  const first = repo.appendAction(sampleRecord(), scopeA);
  assert.equal(first.outcome, RESULT.FIRST_SEEN);
  assert.equal(first.action.authority_revision, null);
  assert.equal(first.action.authority_expires_at, null);
  assert.equal(first.action.authority_available, false);
  assert.equal(first.action.authoritative_acceptance, false);

  repo.close();
  db.close();
});

test("returns FIRST_SEEN, DUPLICATE, and INTEGRITY_CONFLICT deterministically without overwriting", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);

  const first = repo.appendAction(sampleRecord(), scopeA);
  assert.equal(first.outcome, RESULT.FIRST_SEEN);
  assert.equal(first.action.lifecycle_state, STATE.CAPTURED);

  const duplicate = repo.appendAction(sampleRecord(), scopeA);
  assert.equal(duplicate.outcome, RESULT.DUPLICATE);
  assert.equal(repo.getTransitionHistory("act-sqlite-001", scopeA).length, 1);

  const payloadConflict = repo.appendAction(
    sampleRecord({
      payload: {
        learner_ref: "learner-001",
        attendance_status: "absent"
      }
    }),
    scopeA
  );
  assert.equal(payloadConflict.outcome, RESULT.INTEGRITY_CONFLICT);
  assert.equal(payloadConflict.action.payload.attendance_status, "present");

  const scopeConflict = repo.appendAction(sampleRecord(), scopeB);
  assert.equal(scopeConflict.outcome, RESULT.INTEGRITY_CONFLICT);
  assert.equal(repo.getAction("act-sqlite-001", scopeB), null);

  repo.close();
  db.close();
});

test("enforces mandatory localScope on all repository methods and blocks caller server disposition fields", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);

  repo.appendAction(sampleRecord({ action_id: "act-a-1" }), scopeA);
  repo.appendAction(sampleRecord({ action_id: "act-b-1" }), scopeB);

  // Missing localScope fails closed on getAction, appendTransition, and getTransitionHistory
  assert.throws(() => repo.getAction("act-a-1"), /local action scope object is required/);
  assert.throws(() => repo.getTransitionHistory("act-a-1"), /local action scope object is required/);
  assert.throws(
    () =>
      repo.appendTransition({
        action_id: "act-a-1",
        from_state: STATE.CAPTURED,
        to_state: STATE.QUEUED,
        transition_id: "tr-unscoped",
        actor_ref: "staff-001",
        occurred_at: "2026-12-11T12:01:00.000Z",
        reason: "Unscoped call"
      }),
    /local action scope object is required/
  );

  // Caller-supplied server disposition fields are rejected by appendTransition
  assert.throws(
    () =>
      repo.appendTransition(
        {
          action_id: "act-a-1",
          from_state: STATE.CAPTURED,
          to_state: STATE.QUEUED,
          transition_id: "tr-spoof-server",
          actor_ref: "staff-001",
          server_disposition: "ACCEPTED",
          occurred_at: "2026-12-11T12:01:00.000Z",
          reason: "Spoofed server disposition"
        },
        scopeA
      ),
    /Server disposition field "server_disposition" cannot be supplied/
  );

  repo.appendTransition(
    {
      action_id: "act-a-1",
      from_state: STATE.CAPTURED,
      to_state: STATE.QUEUED,
      transition_id: "tr-a-q1",
      actor_ref: "staff-001",
      occurred_at: "2026-12-11T12:01:00.000Z",
      reason: "Queued in scope A"
    },
    scopeA
  );

  assert.equal(repo.getAction("act-a-1", scopeB), null);
  assert.equal(repo.getQueuedActions(10, scopeA).length, 1);
  assert.equal(repo.getQueuedActions(10, scopeB).length, 0);

  repo.close();
  db.close();
});

test("enforces expected-state atomic transitions, verified acceptance, and crash recovery across reopen", () => {
  const dir = mkdtempSync(join(tmpdir(), "omnied-sqlite-repo-"));
  const dbPath = join(dir, "local-journal.sqlite");

  try {
    const repo1 = createSqliteLocalActionJournalRepository(dbPath);
    repo1.appendAction(sampleRecord({ action_id: "act-crash-01" }), scopeA);

    assert.throws(
      () =>
        repo1.appendTransition(
          {
            action_id: "act-crash-01",
            from_state: STATE.QUEUED,
            to_state: STATE.SUBMITTING,
            transition_id: "tr-bad-expected",
            actor_ref: "staff-001",
            occurred_at: "2026-12-11T12:01:00.000Z",
            reason: "Should fail expected state check"
          },
          scopeA
        ),
      /Expected state QUEUED.*persisted state is CAPTURED/
    );

    repo1.appendTransition(
      {
        action_id: "act-crash-01",
        from_state: STATE.CAPTURED,
        to_state: STATE.QUEUED,
        transition_id: "tr-1",
        actor_ref: "staff-001",
        occurred_at: "2026-12-11T12:01:00.000Z",
        reason: "Queued"
      },
      scopeA
    );
    repo1.appendTransition(
      {
        action_id: "act-crash-01",
        from_state: STATE.QUEUED,
        to_state: STATE.SUBMITTING,
        transition_id: "tr-2",
        actor_ref: "staff-001",
        attempt_message_id: "msg-1",
        occurred_at: "2026-12-11T12:02:00.000Z",
        reason: "Submitting"
      },
      scopeA
    );
    repo1.applyVerifiedServerTransition(
      {
        action_id: "act-crash-01",
        from_state: STATE.SUBMITTING,
        to_state: STATE.SUBMITTED,
        transition_id: "tr-3",
        actor_ref: "staff-001",
        server_submission_id: "sub-1",
        occurred_at: "2026-12-11T12:03:00.000Z",
        reason: "Submitted"
      },
      scopeA
    );
    repo1.applyVerifiedServerTransition(
      {
        action_id: "act-crash-01",
        from_state: STATE.SUBMITTED,
        to_state: STATE.PENDING,
        transition_id: "tr-4",
        actor_ref: "staff-001",
        server_submission_id: "sub-1",
        server_disposition: "PENDING",
        server_evidence_ref: "ev-pending-1",
        occurred_at: "2026-12-11T12:04:00.000Z",
        reason: "Pending server disposition"
      },
      scopeA
    );
    repo1.applyVerifiedServerTransition(
      {
        action_id: "act-crash-01",
        from_state: STATE.PENDING,
        to_state: STATE.ACCEPTED,
        transition_id: "tr-5",
        actor_ref: "staff-001",
        server_submission_id: "sub-1",
        server_disposition: "ACCEPTED",
        server_evidence_ref: "ev-accepted-1",
        occurred_at: "2026-12-11T12:05:00.000Z",
        reason: "Accepted by institution"
      },
      scopeA,
      { verifiedAcceptance: true }
    );

    repo1.close();

    const repo2 = createSqliteLocalActionJournalRepository(dbPath);
    const recovered = repo2.getAction("act-crash-01", scopeA);
    assert.equal(recovered.lifecycle_state, STATE.ACCEPTED);
    assert.equal(recovered.authoritative_acceptance, true);
    assert.equal(recovered.last_server_evidence_ref, "ev-accepted-1");

    const history = repo2.getTransitionHistory("act-crash-01", scopeA);
    assert.deepEqual(
      history.map((h) => h.to_state),
      ["CAPTURED", "QUEUED", "SUBMITTING", "SUBMITTED", "PENDING", "ACCEPTED"]
    );
    repo2.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("enforces SQLite append-only triggers on local_action_journal and local_action_transitions", () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);

  repo.appendAction(sampleRecord({ action_id: "act-immutable-01" }), scopeA);

  assert.throws(
    () => {
      db.prepare("UPDATE local_action_journal SET payload_json = ? WHERE action_id = ?").run(
        JSON.stringify({ tampered: true }),
        "act-immutable-01"
      );
    },
    /local action identity and canonical payload are immutable/
  );

  assert.throws(
    () => {
      db.prepare("DELETE FROM local_action_journal WHERE action_id = ?").run("act-immutable-01");
    },
    /local action journal records cannot be deleted/
  );

  assert.throws(
    () => {
      db.prepare("UPDATE local_action_transitions SET to_state = ? WHERE action_id = ?").run(
        "ACCEPTED",
        "act-immutable-01"
      );
    },
    /local action transitions are append-only/
  );

  assert.throws(
    () => {
      db.prepare("DELETE FROM local_action_transitions WHERE action_id = ?").run("act-immutable-01");
    },
    /local action transitions are append-only/
  );

  repo.close();
  db.close();
});
