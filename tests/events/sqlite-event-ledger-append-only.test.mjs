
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

function seedTenant(databasePath) {
  const database = new DatabaseSync(databasePath);

  try {
    const timestamp = "2026-11-20T05:00:00.000Z";

    database.prepare(`
      INSERT INTO tenants (
        tenant_id,
        display_name,
        status,
        created_at,
        updated_at
      ) VALUES (?, ?, 'active', ?, ?)
    `).run(
      TRUSTED_SCOPE.tenant_id,
      "Append-only test tenant",
      timestamp,
      timestamp
    );

    const revision = database.prepare(`
      SELECT revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get(TRUSTED_SCOPE.tenant_id);

    assert.equal(revision?.revision, 1);
  } finally {
    database.close();
  }
}

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "uep-append-only-"));
  const path = join(directory, "ledger.sqlite");

  applyEventLedgerMigrations(path);
  seedTenant(path);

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

function decisionEvidence(input) {
  return {
    evidence_schema_version: "0.4.0",
    decision_id: `decision:${input.transition_id}`,
    decision_request_id: `request:${input.transition_id}`,
    actor_ref: input.actor_ref,
    action: "event.disposition.transition",
    resource_ref: input.submission_id,
    tenant_scope: TRUSTED_SCOPE.tenant_id,
    outcome: "PERMIT",
    evaluated_at: "2026-11-20T04:59:30.000Z",
    policy_references: ["policy:test-append-only"],
    policy_version: "test-v1",
    evidence_references: [input.authorization_evidence_ref],
    enforcement_point_ref: "pep:test",
    obligations: [],
    validity: {
      valid_from: "2026-11-20T04:00:00.000Z",
      valid_until: "2027-11-20T04:00:00.000Z"
    },
    reason_code: "authorized",
    dependencies: [],
    principal: {
      type: "person"
    },
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id:
        TRUSTED_SCOPE.record_owner_institution_id,
      resource_owner_institution_id:
        TRUSTED_SCOPE.record_owner_institution_id
    },
    authority_revision: {
      tenant_id: TRUSTED_SCOPE.tenant_id,
      revision: 1
    },
    operation_binding: {
      type: "event_disposition_transition",
      transition_id: input.transition_id,
      submission_id: input.submission_id,
      event_id: input.event_id,
      from_disposition: input.from_disposition,
      to_disposition: input.to_disposition,
      reason: input.reason
    }
  };
}

test("database prevents submission and transition updates and deletes", async () => {
  const data = fixture();
  const repository = createSqliteEventLedgerRepository(data.path);

  try {
    await repository.appendSubmission(submission(), TRUSTED_SCOPE);

    const accepted = acceptedTransition();

    await repository.appendDispositionTransition(
      accepted,
      TRUSTED_SCOPE,
      decisionEvidence(accepted)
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
