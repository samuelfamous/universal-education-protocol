import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyEventLedgerMigrations } from "../helpers/sqlite-event-ledger-database.mjs";

function withDatabase(run) {
  const directory = mkdtempSync(join(tmpdir(), "uep-scope-integrity-"));
  const databasePath = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(databasePath);
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA foreign_keys = ON");

  try {
    run(database);
  } finally {
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

function insertIdentity(database) {
  database.prepare(`
    INSERT INTO event_identities (
      tenant_id, event_id, record_scope,
      record_owner_institution_id, platform_system_scope,
      canonical_content, first_submission_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    "tenant-1", "event-1", "institution_scoped",
    "institution-A", null, "canonical", "submission-1"
  );
}

function insertSubmission(database, submissionId, owner) {
  database.prepare(`
    INSERT INTO event_submissions (
      submission_id, tenant_id, event_id, record_scope,
      record_owner_institution_id, platform_system_scope,
      event_json, canonical_content, disposition,
      identity_result, received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    submissionId, "tenant-1", "event-1", "institution_scoped",
    owner, null, "{}", "canonical", "PENDING",
    "FIRST_SEEN", "2026-11-27T00:00:00.000Z"
  );
}

function insertTransition(database, owner) {
  database.prepare(`
    INSERT INTO event_disposition_transitions (
      transition_id, submission_id, tenant_id, event_id,
      record_scope, record_owner_institution_id, platform_system_scope,
      from_disposition, to_disposition, actor_ref,
      authorization_evidence_ref, reason, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "transition-1", "submission-1", "tenant-1", "event-1",
    "institution_scoped", owner, null,
    "PENDING", "ACCEPTED", "actor-1",
    "authorization-1", "test", "2026-11-27T00:00:00.000Z"
  );
}

test("database rejects a transition whose ownership scope differs from its submission", () => {
  withDatabase((database) => {
    insertIdentity(database);
    insertSubmission(database, "submission-1", "institution-A");

    assert.throws(
      () => insertTransition(database, "institution-B"),
      /transition scope does not match its submission/
    );

    assert.equal(
      database.prepare(
        "SELECT COUNT(*) AS count FROM event_disposition_transitions"
      ).get().count,
      0
    );
  });
});

test("database preserves submissions with changed ownership for integrity-conflict handling", () => {
  withDatabase((database) => {
    insertIdentity(database);
    insertSubmission(database, "submission-1", "institution-A");

    assert.doesNotThrow(() => {
      insertSubmission(database, "submission-2", "institution-B");
    });

    assert.equal(
      database.prepare(
        "SELECT COUNT(*) AS count FROM event_submissions"
      ).get().count,
      2
    );
  });
});
