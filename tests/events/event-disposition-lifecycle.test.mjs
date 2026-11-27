import test from "node:test";
import assert from "node:assert/strict";

import {
  createInMemoryEventLedgerRepository
} from "../../src/events/in-memory-event-ledger-repository.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "school-A"
});

function submission(overrides = {}) {
  return {
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      tenant_id: "tenant-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "school-A",
      payload: { status: "present" }
    },
    canonical_content: JSON.stringify({
      event_id: "event-001",
      status: "present"
    }),
    disposition: "PENDING",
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
    authorization_evidence_ref: "authorization-evidence-001",
    reason: "Verified institutional review",
    occurred_at: "2026-11-19T12:00:00.000Z",
    ...overrides
  };
}

async function createRepositoryWithSubmission(overrides = {}) {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission(overrides), trustedScope);
  return repository;
}

test("returns empty disposition history for a new submission", async () => {
  const repository = await createRepositoryWithSubmission();

  const history = await repository.getDispositionHistory(
    "submission-001",
    trustedScope
  );

  assert.deepEqual(history, []);
  assert.equal(Object.isFrozen(history), true);
});

test("returns empty disposition history for an unknown submission", async () => {
  const repository = createInMemoryEventLedgerRepository();

  assert.deepEqual(
    await repository.getDispositionHistory(
      "missing-submission",
      trustedScope
    ),
    []
  );
});

test("appends a valid pending-to-accepted transition", async () => {
  const repository = await createRepositoryWithSubmission();

  const result = await repository.appendDispositionTransition(
    transition(),
    trustedScope
  );

  assert.equal(result.transition_id, "transition-001");
  assert.equal(result.to_disposition, "ACCEPTED");

  const history = await repository.getDispositionHistory(
    "submission-001",
    trustedScope
  );

  assert.equal(history.length, 1);
  assert.equal(history[0].transition_id, "transition-001");
});

test("does not mutate the original submission after a transition", async () => {
  const repository = await createRepositoryWithSubmission();

  await repository.appendDispositionTransition(
    transition(),
    trustedScope
  );

  const records = await repository.getSubmissionsByEventId(
    "event-001",
    trustedScope
  );

  assert.equal(records.length, 1);
  assert.equal(records[0].disposition, "PENDING");
});

test("appends multiple legal transitions in order", async () => {
  const repository = await createRepositoryWithSubmission();

  await repository.appendDispositionTransition(
    transition({
      transition_id: "transition-001",
      to_disposition: "QUARANTINED"
    }),
    trustedScope
  );

  await repository.appendDispositionTransition(
    transition({
      transition_id: "transition-002",
      from_disposition: "QUARANTINED",
      to_disposition: "PENDING"
    }),
    trustedScope
  );

  await repository.appendDispositionTransition(
    transition({
      transition_id: "transition-003",
      from_disposition: "PENDING",
      to_disposition: "REJECTED"
    }),
    trustedScope
  );

  const history = await repository.getDispositionHistory(
    "submission-001",
    trustedScope
  );

  assert.deepEqual(
    history.map((item) => item.to_disposition),
    ["QUARANTINED", "PENDING", "REJECTED"]
  );
});

test("rejects a stale transition whose expected state is outdated", async () => {
  const repository = await createRepositoryWithSubmission();

  await repository.appendDispositionTransition(
    transition({
      to_disposition: "QUARANTINED"
    }),
    trustedScope
  );

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        transition_id: "transition-002",
        to_disposition: "ACCEPTED"
      }),
      trustedScope
    ),
    /Stale disposition transition/
  );
});

test("rejects illegal pending-to-superseded transition", async () => {
  const repository = await createRepositoryWithSubmission();

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        to_disposition: "SUPERSEDED"
      }),
      trustedScope
    ),
    /Illegal disposition transition/
  );
});

test("rejects transitions from terminal accepted state", async () => {
  const repository = await createRepositoryWithSubmission();

  await repository.appendDispositionTransition(
    transition(),
    trustedScope
  );

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        transition_id: "transition-002",
        from_disposition: "ACCEPTED",
        to_disposition: "REJECTED"
      }),
      trustedScope
    ),
    /Illegal disposition transition/
  );
});

test("rejects transitions from terminal rejected state", async () => {
  const repository = await createRepositoryWithSubmission({
    disposition: "REJECTED"
  });

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        from_disposition: "REJECTED",
        to_disposition: "PENDING"
      }),
      trustedScope
    ),
    /Illegal disposition transition/
  );
});

test("rejects a transition referencing an unknown submission", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await assert.rejects(
    repository.appendDispositionTransition(
      transition(),
      trustedScope
    ),
    /unknown or out-of-scope submission/
  );
});

test("rejects a transition with a mismatched event ID", async () => {
  const repository = await createRepositoryWithSubmission();

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        event_id: "different-event"
      }),
      trustedScope
    ),
    /does not match submission/
  );
});

test("rejects duplicate transition IDs", async () => {
  const repository = await createRepositoryWithSubmission();

  await repository.appendDispositionTransition(
    transition(),
    trustedScope
  );

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        submission_id: "submission-002",
        transition_id: "transition-001"
      }),
      trustedScope
    ),
    /transition identity already exists/
  );
});

test("rejects transitions missing authorization evidence reference", async () => {
  const repository = await createRepositoryWithSubmission();
  const invalid = transition();
  delete invalid.authorization_evidence_ref;

  await assert.rejects(
    repository.appendDispositionTransition(invalid, trustedScope),
    /authorization_evidence_ref/
  );
});

test("rejects transitions missing actor reference", async () => {
  const repository = await createRepositoryWithSubmission();
  const invalid = transition();
  delete invalid.actor_ref;

  await assert.rejects(
    repository.appendDispositionTransition(invalid, trustedScope),
    /actor_ref/
  );
});

test("rejects transitions missing reason", async () => {
  const repository = await createRepositoryWithSubmission();
  const invalid = transition();
  delete invalid.reason;

  await assert.rejects(
    repository.appendDispositionTransition(invalid, trustedScope),
    /reason/
  );
});

test("rejects malformed transition input", async () => {
  const repository = await createRepositoryWithSubmission();

  await assert.rejects(
    repository.appendDispositionTransition(null, trustedScope),
    /must be an object/
  );
});

test("rejects unknown disposition values", async () => {
  const repository = await createRepositoryWithSubmission();

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        to_disposition: "ARCHIVED"
      }),
      trustedScope
    ),
    /unknown state/
  );
});

test("rejects transitions that do not change disposition", async () => {
  const repository = await createRepositoryWithSubmission();

  await assert.rejects(
    repository.appendDispositionTransition(
      transition({
        to_disposition: "PENDING"
      }),
      trustedScope
    ),
    /must change the current state/
  );
});

test("returns immutable transition records and history", async () => {
  const repository = await createRepositoryWithSubmission();

  const result = await repository.appendDispositionTransition(
    transition(),
    trustedScope
  );

  const history = await repository.getDispositionHistory(
    "submission-001",
    trustedScope
  );

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(history), true);
  assert.equal(Object.isFrozen(history[0]), true);

  assert.throws(() => {
    history[0].reason = "tampered";
  }, TypeError);

  const reread = await repository.getDispositionHistory(
    "submission-001",
    trustedScope
  );

  assert.equal(reread[0].reason, "Verified institutional review");
});

test("concurrent competing transitions allow only one expected-state winner", async () => {
  const repository = await createRepositoryWithSubmission();

  const results = await Promise.allSettled([
    repository.appendDispositionTransition(
      transition({
        transition_id: "transition-accepted",
        to_disposition: "ACCEPTED"
      }),
      trustedScope
    ),
    repository.appendDispositionTransition(
      transition({
        transition_id: "transition-rejected",
        to_disposition: "REJECTED"
      }),
      trustedScope
    )
  ]);

  assert.equal(
    results.filter((result) => result.status === "fulfilled").length,
    1
  );

  assert.equal(
    results.filter((result) => result.status === "rejected").length,
    1
  );

  const history = await repository.getDispositionHistory(
    "submission-001",
    trustedScope
  );

  assert.equal(history.length, 1);
});
