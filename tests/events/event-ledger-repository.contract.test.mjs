
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";
import { createInMemoryEventLedgerRepository } from "../../src/events/in-memory-event-ledger-repository.mjs";
import { createSqliteEventLedgerRepository } from "../../src/events/sqlite-event-ledger-repository.mjs";
import { EVENT_LEDGER_REPOSITORY_RESULT } from "../../src/events/event-ledger-repository.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "institution-001"
});

const scopedMethods = new Set([
  "appendSubmission",
  "getEventIdentity",
  "getSubmissionsByEventId",
  "getEligibleAcceptedSubmissionsByEventId",
  "appendDispositionTransition",
  "getDispositionHistory"
]);

function withTrustedScope(repository) {
  return new Proxy(repository, {
    get(target, property) {
      const value = Reflect.get(target, property, target);

      if (typeof value !== "function") {
        return value;
      }

      if (scopedMethods.has(property)) {
        return (...args) => value.apply(target, [...args, trustedScope]);
      }

      return value.bind(target);
    }
  });
}

function submission(overrides = {}) {
  const {
    event: eventOverrides = {},
    ...submissionOverrides
  } = overrides;

  return {
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      event_type: "student.record.updated",
      payload: { status: "present" },
      tenant_id: trustedScope.tenant_id,
      record_scope: trustedScope.record_scope,
      record_owner_institution_id: trustedScope.record_owner_institution_id,
      platform_system_scope: null,
      ...eventOverrides
    },
    canonical_content: JSON.stringify({
      event_id: "event-001",
      status: "present"
    }),
    disposition: "PENDING",
    received_at: "2026-11-20T05:00:00.000Z",
    ...submissionOverrides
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

function inMemoryFixture() {
  return {
    repository: withTrustedScope(createInMemoryEventLedgerRepository()),
    cleanup() {}
  };
}

function sqliteFixture() {
  const directory = mkdtempSync(join(tmpdir(), "uep-ledger-contract-"));
  const databasePath = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(databasePath);

  return {
    repository: withTrustedScope(
      createSqliteEventLedgerRepository(databasePath)
    ),
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

function defineContract(adapterName, createFixture) {
  function scenario(name, operation) {
    test(`${adapterName}: ${name}`, async () => {
      const fixture = createFixture();

      try {
        await operation(fixture.repository);
      } finally {
        fixture.repository.close?.();
        fixture.cleanup();
      }
    });
  }

  scenario("stores first-seen identity and immutable records", async (repository) => {
    const record = await repository.appendSubmission(submission());
    const identity = await repository.getEventIdentity("event-001");

    assert.equal(record.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN);
    assert.equal(identity.first_submission_id, "submission-001");
    assert.equal(identity.integrity_conflict_detected, false);
    assert.equal(Object.isFrozen(identity), true);
    assert.equal(Object.isFrozen(record.event.payload), true);
  });

  scenario("classifies identical content as a duplicate and quarantines it", async (repository) => {
    await repository.appendSubmission(submission());

    const duplicate = await repository.appendSubmission(
      submission({ submission_id: "submission-002" })
    );

    assert.equal(duplicate.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE);
    assert.equal(duplicate.disposition, "QUARANTINED");
    assert.equal((await repository.getSubmissionsByEventId("event-001")).length, 2);
  });

  scenario("classifies changed content as an integrity conflict", async (repository) => {
    await repository.appendSubmission(submission());

    const conflict = await repository.appendSubmission(submission({
      submission_id: "submission-002",
      canonical_content: JSON.stringify({
        event_id: "event-001",
        status: "absent"
      })
    }));

    const identity = await repository.getEventIdentity("event-001");

    assert.equal(conflict.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT);
    assert.equal(conflict.disposition, "QUARANTINED");
    assert.equal(identity.first_submission_id, "submission-001");
    assert.equal(identity.integrity_conflict_detected, true);
  });

  scenario("records acceptance without mutating the original submission", async (repository) => {
    await repository.appendSubmission(submission());
    await repository.appendDispositionTransition(transition());

    const records = await repository.getSubmissionsByEventId("event-001");
    const history = await repository.getDispositionHistory("submission-001");
    const eligible = await repository.getEligibleAcceptedSubmissionsByEventId("event-001");

    assert.equal(records[0].disposition, "PENDING");
    assert.equal(history[0].to_disposition, "ACCEPTED");
    assert.equal(eligible[0].current_disposition, "ACCEPTED");
    assert.equal(eligible[0].disposition, "PENDING");
    assert.equal(Object.isFrozen(history), true);
    assert.equal(Object.isFrozen(eligible[0]), true);
  });

  scenario("prevents duplicate submissions from becoming accepted", async (repository) => {
    await repository.appendSubmission(submission());

    await repository.appendSubmission(
      submission({ submission_id: "submission-002" })
    );

    await repository.appendDispositionTransition(transition({
      transition_id: "transition-duplicate-pending",
      submission_id: "submission-002",
      from_disposition: "QUARANTINED",
      to_disposition: "PENDING"
    }));

    await assert.rejects(
      repository.appendDispositionTransition(transition({
        transition_id: "transition-duplicate-accepted",
        submission_id: "submission-002"
      })),
      /Duplicate or conflicting event submissions cannot independently be accepted/
    );
  });

  scenario("suppresses accepted eligibility after a later conflict but preserves history", async (repository) => {
    await repository.appendSubmission(submission());
    await repository.appendDispositionTransition(transition());

    await repository.appendSubmission(submission({
      submission_id: "submission-conflict",
      canonical_content: JSON.stringify({ different: true })
    }));

    assert.deepEqual(
      await repository.getEligibleAcceptedSubmissionsByEventId("event-001"),
      []
    );

    const history = await repository.getDispositionHistory("submission-001");

    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
  });

  scenario("rejects stale transitions without changing history", async (repository) => {
    await repository.appendSubmission(submission());
    await repository.appendDispositionTransition(transition());

    await assert.rejects(
      repository.appendDispositionTransition(transition({
        transition_id: "transition-stale",
        from_disposition: "PENDING",
        to_disposition: "REJECTED"
      })),
      /Stale disposition transition/
    );

    const history = await repository.getDispositionHistory("submission-001");

    assert.equal(history.length, 1);
    assert.equal(history[0].to_disposition, "ACCEPTED");
  });

  scenario("rejects reused submission identifiers without adding a record", async (repository) => {
    await repository.appendSubmission(submission());

    await assert.rejects(
      repository.appendSubmission(submission()),
      /Submission identity already exists/
    );

    assert.equal((await repository.getSubmissionsByEventId("event-001")).length, 1);
  });

  scenario("returns immutable empty collections for unknown identities", async (repository) => {
    assert.equal(await repository.getEventIdentity("missing-event"), null);

    const records = await repository.getSubmissionsByEventId("missing-event");
    const eligible = await repository.getEligibleAcceptedSubmissionsByEventId("missing-event");
    const history = await repository.getDispositionHistory("missing-submission");

    assert.deepEqual(records, []);
    assert.deepEqual(eligible, []);
    assert.deepEqual(history, []);
    assert.equal(Object.isFrozen(records), true);
    assert.equal(Object.isFrozen(eligible), true);
    assert.equal(Object.isFrozen(history), true);
  });
}

defineContract("in-memory adapter", inMemoryFixture);
defineContract("SQLite adapter", sqliteFixture);
