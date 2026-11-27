import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createSqliteEventLedgerRepository
} from "../../src/events/sqlite-event-ledger-repository.mjs";
import {
  EVENT_LEDGER_REPOSITORY_RESULT
} from "../../src/events/event-ledger-repository.mjs";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "school-A"
});

function createDatabase() {
  const directory = mkdtempSync(join(tmpdir(), "uep-ledger-"));
  const databasePath = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(databasePath);
  return {
    databasePath,
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

function submission(overrides = {}) {
  return {
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      event_type: "student.record.updated",
      tenant_id: "tenant-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "school-A"
    },
    canonical_content: "{\"event_id\":\"event-001\"}",
    disposition: "PENDING",
    received_at: "2026-11-20T05:00:00.000Z",
    ...overrides
  };
}

function transition(overrides = {}) {
  return {
    transition_id: "transition-001",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Authorized review",
    occurred_at: "2026-11-20T05:01:00.000Z",
    ...overrides
  };
}

test("persists submissions and lifecycle history across repository restarts", async () => {
  const fixture = createDatabase();
  let repository = createSqliteEventLedgerRepository(fixture.databasePath);
  try {
    await repository.appendSubmission(submission(), trustedScope);
    await repository.appendDispositionTransition(transition(), trustedScope);
    repository.close();
    repository = createSqliteEventLedgerRepository(fixture.databasePath);

    const records = await repository.getSubmissionsByEventId("event-001", trustedScope);
    const history = await repository.getDispositionHistory("submission-001", trustedScope);
    const eligible = await repository.getEligibleAcceptedSubmissionsByEventId("event-001", trustedScope);

    assert.equal(records.length, 1);
    assert.equal(records[0].disposition, "PENDING");
    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
    assert.equal(eligible.length, 1);
    assert.equal(eligible[0].current_disposition, "ACCEPTED");
    assert.equal(Object.isFrozen(eligible), true);
    assert.equal(Object.isFrozen(eligible[0]), true);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("records duplicate identity without accepting a second submission", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  try {
    const first = await repository.appendSubmission(submission(), trustedScope);
    const duplicate = await repository.appendSubmission(submission({
      submission_id: "submission-002"
    }), trustedScope);

    assert.equal(first.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN);
    assert.equal(duplicate.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE);
    assert.equal(duplicate.disposition, "QUARANTINED");

    await repository.appendDispositionTransition(transition({
      transition_id: "transition-duplicate-pending",
      submission_id: "submission-002",
      from_disposition: "QUARANTINED",
      to_disposition: "PENDING"
    }), trustedScope);

    await assert.rejects(
      repository.appendDispositionTransition(transition({
        transition_id: "transition-duplicate-accept",
        submission_id: "submission-002",
        from_disposition: "PENDING",
        to_disposition: "ACCEPTED"
      }), trustedScope),
      /Duplicate or conflicting event submissions cannot independently be accepted/
    );
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("integrity conflicts persist and suppress previously accepted eligibility", async () => {
  const fixture = createDatabase();
  let repository = createSqliteEventLedgerRepository(fixture.databasePath);
  try {
    await repository.appendSubmission(submission(), trustedScope);
    await repository.appendDispositionTransition(transition(), trustedScope);

    const conflict = await repository.appendSubmission(submission({
      submission_id: "submission-conflict",
      canonical_content: "{\"different\":true}"
    }), trustedScope);

    assert.equal(conflict.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT);
    assert.equal(conflict.disposition, "QUARANTINED");

    repository.close();
    repository = createSqliteEventLedgerRepository(fixture.databasePath);

    const identity = await repository.getEventIdentity("event-001", trustedScope);
    const eligible = await repository.getEligibleAcceptedSubmissionsByEventId("event-001", trustedScope);
    const history = await repository.getDispositionHistory("submission-001", trustedScope);

    assert.equal(identity.integrity_conflict_detected, true);
    assert.deepEqual(eligible, []);
    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects duplicate submission and transition identifiers", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  try {
    await repository.appendSubmission(submission(), trustedScope);
    await assert.rejects(
      repository.appendSubmission(submission(), trustedScope),
      /Submission identity already exists/
    );
    await repository.appendDispositionTransition(transition(), trustedScope);
    await assert.rejects(
      repository.appendDispositionTransition(transition(), trustedScope),
      /Disposition transition identity already exists/
    );
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects stale transitions without changing accepted history", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  try {
    await repository.appendSubmission(submission(), trustedScope);
    await repository.appendDispositionTransition(transition(), trustedScope);

    await assert.rejects(
      repository.appendDispositionTransition(transition({
        transition_id: "transition-stale",
        from_disposition: "PENDING",
        to_disposition: "REJECTED"
      }), trustedScope),
      /Stale disposition transition/
    );

    const history = await repository.getDispositionHistory("submission-001", trustedScope);
    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("returns empty immutable collections for unknown records", async () => {
  const fixture = createDatabase();
  const repository = createSqliteEventLedgerRepository(fixture.databasePath);
  try {
    assert.equal(await repository.getEventIdentity("missing-event", trustedScope), null);
    const records = await repository.getSubmissionsByEventId("missing-event", trustedScope);
    const eligible = await repository.getEligibleAcceptedSubmissionsByEventId("missing-event", trustedScope);
    const history = await repository.getDispositionHistory("missing-submission", trustedScope);

    assert.deepEqual(records, []);
    assert.deepEqual(eligible, []);
    assert.deepEqual(history, []);
    assert.equal(Object.isFrozen(records), true);
    assert.equal(Object.isFrozen(eligible), true);
    assert.equal(Object.isFrozen(history), true);
  } finally {
    repository.close();
    fixture.cleanup();
  }
});

test("rejects invalid database paths", () => {
  assert.throws(
    () => createSqliteEventLedgerRepository(""),
    /databasePath must be a non-empty string/
  );
});
