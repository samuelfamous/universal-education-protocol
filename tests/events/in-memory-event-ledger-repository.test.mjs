import test from "node:test";
import assert from "node:assert/strict";

import {
  createInMemoryEventLedgerRepository as createRepository
} from "../../src/events/in-memory-event-ledger-repository.mjs";

import {
  EVENT_LEDGER_REPOSITORY_RESULT,
  EVENT_LEDGER_RECORD_SCOPE
} from "../../src/events/event-ledger-repository.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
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

function createInMemoryEventLedgerRepository() {
  const repository = createRepository();

  return new Proxy(repository, {
    get(target, property) {
      const method = Reflect.get(target, property, target);

      if (scopedMethods.has(property)) {
        return (...args) =>
          method.apply(target, [...args, trustedScope]);
      }

      return typeof method === "function"
        ? method.bind(target)
        : method;
    }
  });
}

function submission(overrides = {}) {
  const { event: eventOverrides = {}, ...submissionOverrides } = overrides;

  return {
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      event_type: "attendance.recorded",
      payload: {
        learner_ref: "learner-001",
        status: "present"
      },
      tenant_id: trustedScope.tenant_id,
      record_scope: trustedScope.record_scope,
      record_owner_institution_id:
        trustedScope.record_owner_institution_id,
      platform_system_scope: null,
      ...eventOverrides
    },
    canonical_content: JSON.stringify({
      event_id: "event-001",
      status: "present"
    }),
    disposition: "PENDING",
    received_at: "2026-11-19T10:00:00Z",
    ...submissionOverrides
  };
}

test("records a first-seen event identity", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const result = await repository.appendSubmission(submission());

  assert.equal(result.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN);
  assert.equal(result.event_id, "event-001");
});

test("stores the first canonical content as the identity baseline", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  const identity = await repository.getEventIdentity("event-001");

  assert.equal(identity.canonical_content, submission().canonical_content);
  assert.equal(identity.first_submission_id, "submission-001");
});

test("classifies identical event identity and content as duplicate", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  const result = await repository.appendSubmission(submission({
    submission_id: "submission-002"
  }));

  assert.equal(result.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE);
});

test("classifies changed content under the same event ID as integrity conflict", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  const result = await repository.appendSubmission(submission({
    submission_id: "submission-003",
    canonical_content: JSON.stringify({
      event_id: "event-001",
      status: "absent"
    })
  }));

  assert.equal(result.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT);
});

test("preserves the original identity after an integrity conflict", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  await repository.appendSubmission(submission({
    submission_id: "submission-002",
    canonical_content: JSON.stringify({
      event_id: "event-001",
      status: "absent"
    })
  }));

  const identity = await repository.getEventIdentity("event-001");

  assert.equal(identity.canonical_content, submission().canonical_content);
  assert.equal(identity.first_submission_id, "submission-001");
});

test("preserves every submission for an event identity", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  await repository.appendSubmission(submission({
    submission_id: "submission-002"
  }));

  await repository.appendSubmission(submission({
    submission_id: "submission-003",
    canonical_content: JSON.stringify({
      event_id: "event-001",
      status: "absent"
    })
  }));

  const records = await repository.getSubmissionsByEventId("event-001");

  assert.equal(records.length, 3);
  assert.deepEqual(
    records.map((record) => record.identity_result),
    [
      EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN,
      EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE,
      EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT
    ]
  );
});

test("keeps independent event identities separate", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  const result = await repository.appendSubmission(submission({
    submission_id: "submission-002",
    event: {
      event_id: "event-002",
      payload: {}
    },
    canonical_content: JSON.stringify({ event_id: "event-002" })
  }));

  assert.equal(result.identity_result, EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN);
  assert.equal((await repository.getSubmissionsByEventId("event-001")).length, 1);
  assert.equal((await repository.getSubmissionsByEventId("event-002")).length, 1);
});

test("rejects reuse of a submission ID", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  await assert.rejects(
    repository.appendSubmission(submission()),
    /Submission identity already exists/
  );
});

test("rejects accepted disposition as an initial submission", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await assert.rejects(
    repository.appendSubmission(submission({ disposition: "ACCEPTED" })),
    /Initial disposition/
  );
});

test("rejects superseded disposition as an initial submission", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await assert.rejects(
    repository.appendSubmission(submission({ disposition: "SUPERSEDED" })),
    /Initial disposition/
  );
});

test("rejects malformed submission input", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await assert.rejects(
    repository.appendSubmission(null),
    /Submission must be an object/
  );
});

test("rejects missing canonical content", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const input = submission();
  delete input.canonical_content;

  await assert.rejects(
    repository.appendSubmission(input),
    /canonical_content/
  );
});

test("returns immutable records and nested event data", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const result = await repository.appendSubmission(submission());

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.event), true);
  assert.equal(Object.isFrozen(result.event.payload), true);
  assert.equal(result.event.payload.status, "present");
});

test("does not expose mutable identity state", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  const identity = await repository.getEventIdentity("event-001");

  assert.equal(Object.isFrozen(identity), true);
  assert.throws(() => {
    identity.canonical_content = "tampered";
  }, TypeError);

  const reread = await repository.getEventIdentity("event-001");
  assert.notEqual(reread.canonical_content, "tampered");
});

test("returns an empty collection for an unknown event", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const records = await repository.getSubmissionsByEventId("missing-event");

  assert.deepEqual(records, []);
  assert.equal(Object.isFrozen(records), true);
});

test("eligible accepted reads return only currently accepted submissions", async () => {
  const repository = createInMemoryEventLedgerRepository();
  await repository.appendSubmission(submission());

  await repository.appendDispositionTransition({
    transition_id: "transition-accepted",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Authorized review",
    occurred_at: "2026-11-20T05:00:00.000Z"
  });

  const eligible = await repository.getEligibleAcceptedSubmissionsByEventId(
    "event-001"
  );

  assert.equal(eligible.length, 1);
  assert.equal(eligible[0].submission_id, "submission-001");
  assert.equal(eligible[0].disposition, "PENDING");
  assert.equal(eligible[0].current_disposition, "ACCEPTED");
  assert.equal(Object.isFrozen(eligible), true);
  assert.equal(Object.isFrozen(eligible[0]), true);
});

test("eligible accepted reads exclude all submissions after an identity conflict", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await repository.appendSubmission(submission({
    submission_id: "submission-001"
  }));

  await repository.appendDispositionTransition({
    transition_id: "transition-accepted",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Authorized review",
    occurred_at: "2026-11-20T05:00:00.000Z"
  });

  await repository.appendSubmission(submission({
    submission_id: "submission-conflict",
    canonical_content: "{different content}"
  }));

  const eligible = await repository.getEligibleAcceptedSubmissionsByEventId(
    "event-001"
  );

  assert.deepEqual(eligible, []);

  const originalHistory = await repository.getDispositionHistory(
    "submission-001"
  );

  assert.equal(originalHistory.length, 1);
  assert.equal(originalHistory[0].to_disposition, "ACCEPTED");

  const allSubmissions = await repository.getSubmissionsByEventId("event-001");
  assert.equal(allSubmissions.length, 2);
});

test("eligible accepted reads return an empty collection for an unknown event", async () => {
  const repository = createInMemoryEventLedgerRepository();

  const eligible = await repository.getEligibleAcceptedSubmissionsByEventId(
    "missing-event"
  );

  assert.deepEqual(eligible, []);
  assert.equal(Object.isFrozen(eligible), true);
});

test("concurrent identical submissions produce exactly one first-seen identity", async () => {
  const repository = createInMemoryEventLedgerRepository();

  const results = await Promise.all(
    Array.from({ length: 50 }, (_, index) =>
      repository.appendSubmission(submission({
        submission_id: "submission-" + index
      }))
    )
  );

  assert.equal(
    results.filter((result) =>
      result.identity_result === EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
    ).length,
    1
  );

  assert.equal(
    results.filter((result) =>
      result.identity_result === EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE
    ).length,
    49
  );

  assert.equal((await repository.getSubmissionsByEventId("event-001")).length, 50);
});

test("concurrent conflicting submissions preserve one identity baseline", async () => {
  const repository = createInMemoryEventLedgerRepository();

  const results = await Promise.all(
    Array.from({ length: 20 }, (_, index) =>
      repository.appendSubmission(submission({
        submission_id: "submission-" + index,
        canonical_content: JSON.stringify({
          event_id: "event-001",
          version: index
        })
      }))
    )
  );

  assert.equal(
    results.filter((result) =>
      result.identity_result === EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
    ).length,
    1
  );

  assert.equal(
    results.filter((result) =>
      result.identity_result === EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT
    ).length,
    19
  );

  const identity = await repository.getEventIdentity("event-001");
  assert.equal(typeof identity.canonical_content, "string");
  assert.equal(identity.first_submission_id, "submission-0");
});

test("in-memory adapter validates fenced submission authorization evidence", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const trustedScope = {
    tenant_id: "tenant-001",
    record_scope: "institution_scoped",
    record_owner_institution_id: "institution-002"
  };
  const resourceRef = "resource-001";
  const item = submission({
    submission_id: "submission-fenced-001",
    event: {
      event_id: "event-fenced-001",
      event_type: "student.record.updated",
      tenant_id: "tenant-001",
      actor_ref: "actor-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "institution-002"
    }
  });

  const validEvidence = {
    evidence_schema_version: "0.5.0",
    decision_id: "decision-001",
    decision_request_id: "request-001",
    actor_ref: "actor-001",
    action: "event.submission.create",
    resource_ref: resourceRef,
    tenant_scope: "tenant-001",
    outcome: "PERMIT",
    authority_revision: {
      tenant_id: "tenant-001",
      revision: 1
    }
  };

  await assert.rejects(
    repository.appendFencedSubmission(item, trustedScope, null, resourceRef),
    /Authorization evidence is required/
  );

  await assert.rejects(
    repository.appendFencedSubmission(
      item,
      trustedScope,
      { ...validEvidence, evidence_schema_version: "0.4.0" },
      resourceRef
    ),
    /schema v0\.5\.0/
  );

  await assert.rejects(
    repository.appendFencedSubmission(
      item,
      trustedScope,
      { ...validEvidence, resource_ref: "resource-wrong" },
      resourceRef
    ),
    /authorization evidence is invalid/
  );

  assert.equal(
    (await repository.getSubmissionsByEventId("event-fenced-001", trustedScope)).length,
    0
  );

  const stored = await repository.appendFencedSubmission(
    item,
    trustedScope,
    validEvidence,
    resourceRef
  );

  assert.equal(stored.submission_id, "submission-fenced-001");
  assert.equal(
    (await repository.getSubmissionsByEventId("event-fenced-001", trustedScope)).length,
    1
  );
});
