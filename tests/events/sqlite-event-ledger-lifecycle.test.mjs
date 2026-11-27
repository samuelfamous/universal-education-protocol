import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createSqliteEventLedgerRepository
} from "../../src/events/sqlite-event-ledger-repository.mjs";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "school-A"
});

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "uep-lifecycle-"));
  const databasePath = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(databasePath);

  return {
    databasePath,
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

function submission() {
  return {
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      tenant_id: "tenant-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "school-A"
    },
    canonical_content: "{\"event_id\":\"event-001\"}",
    disposition: "PENDING"
  };
}

function transition() {
  return {
    transition_id: "transition-001",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Authorized review",
    occurred_at: "2026-11-20T05:01:00.000Z"
  };
}

test("close is idempotent", () => {
  const db = fixture();
  const repository = createSqliteEventLedgerRepository(db.databasePath);

  try {
    assert.doesNotThrow(() => repository.close());
    assert.doesNotThrow(() => repository.close());
  } finally {
    db.cleanup();
  }
});

test("all repository operations reject calls after close", async () => {
  const db = fixture();
  const repository = createSqliteEventLedgerRepository(db.databasePath);

  repository.close();

  try {
    const operations = [
      () => repository.appendSubmission(submission(), trustedScope),
      () => repository.getEventIdentity("event-001", trustedScope),
      () => repository.getSubmissionsByEventId("event-001", trustedScope),
      () => repository.getEligibleAcceptedSubmissionsByEventId("event-001", trustedScope),
      () => repository.appendDispositionTransition(transition(), trustedScope),
      () => repository.getDispositionHistory("submission-001", trustedScope)
    ];

    for (const operation of operations) {
      await assert.rejects(
        operation(),
        /SQLite event ledger repository is closed/
      );
    }
  } finally {
    db.cleanup();
  }
});

test("failed transaction preserves its original error and repository remains usable", async () => {
  const db = fixture();
  const repository = createSqliteEventLedgerRepository(db.databasePath);

  try {
    await repository.appendSubmission(submission(), trustedScope);

    await assert.rejects(
      repository.appendSubmission(submission(), trustedScope),
      /Submission identity already exists/
    );

    const identity = await repository.getEventIdentity("event-001", trustedScope);
    const records = await repository.getSubmissionsByEventId("event-001", trustedScope);

    assert.equal(identity.first_submission_id, "submission-001");
    assert.equal(records.length, 1);
  } finally {
    repository.close();
    db.cleanup();
  }
});


test("rejects an unmigrated database without creating schema objects", () => {
  const directory = mkdtempSync(join(tmpdir(), "uep-unmigrated-"));
  const databasePath = join(directory, "ledger.sqlite");

  try {
    assert.throws(
      () => createSqliteEventLedgerRepository(databasePath),
      /Apply the required database migration/
    );

    const database = new DatabaseSync(databasePath);

    try {
      const schemaObjects = database.prepare(
        "SELECT type, name FROM sqlite_master " +
        "WHERE name NOT LIKE ? ORDER BY type, name"
      ).all("sqlite_%");

      assert.deepEqual(schemaObjects, []);
    } finally {
      database.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
