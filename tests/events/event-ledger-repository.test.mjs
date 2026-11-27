import test from "node:test";
import assert from "node:assert/strict";

import {
  EVENT_LEDGER_REPOSITORY_METHODS,
  EVENT_LEDGER_REPOSITORY_RESULT,
  assertEventLedgerRepository
} from "../../src/events/event-ledger-repository.mjs";

function validRepository() {
  return {
    appendSubmission: async () => {},
    getEventIdentity: async () => {},
    getSubmissionsByEventId: async () => {},
    getEligibleAcceptedSubmissionsByEventId: async () => {},
    appendDispositionTransition: async () => {},
    getDispositionHistory: async () => {}
  };
}

test("defines the required repository operations", () => {
  assert.deepEqual(EVENT_LEDGER_REPOSITORY_METHODS, [
    "appendSubmission",
    "getEventIdentity",
    "getSubmissionsByEventId",
    "getEligibleAcceptedSubmissionsByEventId",
    "appendDispositionTransition",
    "getDispositionHistory"
  ]);
});

test("accepts an adapter implementing every required operation", () => {
  const repository = validRepository();

  assert.equal(assertEventLedgerRepository(repository), repository);
});

test("rejects null repository input", () => {
  assert.throws(
    () => assertEventLedgerRepository(null),
    /must be an object/
  );
});

test("rejects non-object repository input", () => {
  assert.throws(
    () => assertEventLedgerRepository("repository"),
    /must be an object/
  );
});

test("rejects an adapter missing appendSubmission", () => {
  const repository = validRepository();
  delete repository.appendSubmission;

  assert.throws(
    () => assertEventLedgerRepository(repository),
    /appendSubmission/
  );
});

test("rejects an adapter missing getEventIdentity", () => {
  const repository = validRepository();
  delete repository.getEventIdentity;

  assert.throws(
    () => assertEventLedgerRepository(repository),
    /getEventIdentity/
  );
});

test("rejects an adapter missing getSubmissionsByEventId", () => {
  const repository = validRepository();
  delete repository.getSubmissionsByEventId;

  assert.throws(
    () => assertEventLedgerRepository(repository),
    /getSubmissionsByEventId/
  );
});

test("rejects an adapter missing appendDispositionTransition", () => {
  const repository = validRepository();
  delete repository.appendDispositionTransition;

  assert.throws(
    () => assertEventLedgerRepository(repository),
    /appendDispositionTransition/
  );
});

test("rejects an adapter missing getDispositionHistory", () => {
  const repository = validRepository();
  delete repository.getDispositionHistory;

  assert.throws(
    () => assertEventLedgerRepository(repository),
    /getDispositionHistory/
  );
});

test("reports all missing operations together", () => {
  assert.throws(
    () => assertEventLedgerRepository({}),
    (error) => {
      for (const method of EVENT_LEDGER_REPOSITORY_METHODS) {
        assert.ok(error.message.includes(method));
      }
      return true;
    }
  );
});

test("exposes explicit identity outcomes", () => {
  assert.deepEqual(EVENT_LEDGER_REPOSITORY_RESULT, {
    FIRST_SEEN: "FIRST_SEEN",
    DUPLICATE: "DUPLICATE",
    INTEGRITY_CONFLICT: "INTEGRITY_CONFLICT"
  });
});

test("repository contract constants are immutable", () => {
  assert.equal(Object.isFrozen(EVENT_LEDGER_REPOSITORY_METHODS), true);
  assert.equal(Object.isFrozen(EVENT_LEDGER_REPOSITORY_RESULT), true);
});
