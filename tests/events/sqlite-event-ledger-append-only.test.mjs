
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";
import {
  createSqliteEventLedgerRepository
} from "../../src/events/sqlite-event-ledger-repository.mjs";
import {
  EVENT_LEDGER_RECORD_SCOPE
} from "../../src/events/event-ledger-repository.mjs";

const TRUSTED_SCOPE = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
  record_owner_institution_id: "institution-001"
});

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "uep-append-only-"));
  const path = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(path);
  return {
    path,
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
      event_type: "record.updated",
      tenant_id: TRUSTED_SCOPE.tenant_id,
      record_scope: TRUSTED_SCOPE.record_scope,
      record_owner_institution_id:
        TRUSTED_SCOPE.record_owner_institution_id
    },
    canonical_content: "{event:001}",
    disposition: "PENDING"
  };
}

function acceptedTransition() {
  return {
    transition_id: "transition-001",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Approved",
    occurred_at: "2026-11-20T05:00:00.000Z"
  };
}

test("database prevents submission and transition updates and deletes", async () => {
  const data = fixture();
  const repository = createSqliteEventLedgerRepository(data.path);

  try {
    await repository.appendSubmission(submission(), TRUSTED_SCOPE);
    await repository.appendDispositionTransition(
      acceptedTransition(),
      TRUSTED_SCOPE
    );
    repository.close();

    const database = new DatabaseSync(data.path);

    try {
      assert.throws(
        () => database.prepare(
          "UPDATE event_submissions SET disposition = ?"
        ).run("REJECTED"),
        /event submissions are append-only/
      );

      assert.throws(
        () => database.exec("DELETE FROM event_submissions"),
        /event submissions are append-only/
      );

      assert.throws(
        () => database.prepare(
          "UPDATE event_disposition_transitions SET reason = ?"
        ).run("changed"),
        /event disposition transitions are append-only/
      );

      assert.throws(
        () => database.exec("DELETE FROM event_disposition_transitions"),
        /event disposition transitions are append-only/
      );
    } finally {
      database.close();
    }
  } finally {
    data.cleanup();
  }
});

test("database protects event identity baseline and conflict monotonicity", async () => {
  const data = fixture();
  const repository = createSqliteEventLedgerRepository(data.path);

  try {
    await repository.appendSubmission(submission(), TRUSTED_SCOPE);
    repository.close();

    const database = new DatabaseSync(data.path);

    try {
      assert.throws(
        () => database.prepare(
          "UPDATE event_identities SET canonical_content = ?"
        ).run("tampered"),
        /event identity baseline is immutable/
      );

      assert.throws(
        () => database.prepare(
          "UPDATE event_identities SET first_submission_id = ?"
        ).run("other"),
        /event identity baseline is immutable/
      );

      database.exec(
        "UPDATE event_identities SET integrity_conflict_detected = 1"
      );

      assert.throws(
        () => database.exec(
          "UPDATE event_identities SET integrity_conflict_detected = 0"
        ),
        /event identity baseline is immutable/
      );

      assert.throws(
        () => database.exec("DELETE FROM event_identities"),
        /event identities cannot be deleted/
      );
    } finally {
      database.close();
    }
  } finally {
    data.cleanup();
  }
});
