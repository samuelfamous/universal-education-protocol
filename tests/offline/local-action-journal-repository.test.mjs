import test from "node:test";
import assert from "node:assert/strict";

import {
  LOCAL_ACTION_REPOSITORY_METHODS,
  LOCAL_ACTION_REPOSITORY_RESULT,
  assertLocalActionScope,
  assertLocalActionRecord,
  assertLocalActionJournalRepository,
  assertLocalActionRepositoryTransition
} from "../../src/offline/local-action-journal-repository.mjs";

import { LOCAL_ACTION_STATE as STATE } from "../../src/offline/local-action-lifecycle.mjs";

const scope = {
  tenant_id: "tenant-a",
  institution_id: "institution-a",
  device_id: "device-a"
};

const action = {
  action_id: "action-001",
  action_type: "attendance.record",
  action_schema_version: "1.0.0",
  actor_ref: "staff-001",
  occurred_at: "2026-12-11T12:00:00.000Z",
  payload: {
    learner_ref: "learner-001",
    attendance_status: "present"
  }
};

test("defines the complete repository method contract", () => {
  assert.deepEqual(LOCAL_ACTION_REPOSITORY_METHODS, [
    "appendAction",
    "getAction",
    "listActions",
    "appendTransition",
    "getTransitionHistory",
    "getQueuedActions"
  ]);
});

test("defines explicit append outcomes", () => {
  assert.deepEqual(LOCAL_ACTION_REPOSITORY_RESULT, {
    FIRST_SEEN: "FIRST_SEEN",
    DUPLICATE: "DUPLICATE",
    INTEGRITY_CONFLICT: "INTEGRITY_CONFLICT"
  });
});

test("accepts a complete local scope", () => {
  assert.equal(assertLocalActionScope(scope), scope);
});

test("rejects incomplete local scope", () => {
  assert.throws(
    () => assertLocalActionScope({
      tenant_id: "tenant-a",
      device_id: "device-a"
    }),
    /institution_id/
  );
});

test("accepts a valid local action record", () => {
  const result = assertLocalActionRecord(action);

  assert.equal(result.action_id, action.action_id);
  assert.equal(result.initial_state, STATE.CAPTURED);
  assert.deepEqual(result.payload, action.payload);
});

test("snapshots the payload instead of retaining caller ownership", () => {
  const result = assertLocalActionRecord(action);

  action.payload.attendance_status = "absent";

  assert.equal(result.payload.attendance_status, "present");
});

test("rejects missing action identity", () => {
  assert.throws(
    () => assertLocalActionRecord({
      ...action,
      action_id: ""
    }),
    /action_id/
  );
});

test("rejects missing action type", () => {
  assert.throws(
    () => assertLocalActionRecord({
      ...action,
      action_type: ""
    }),
    /action_type/
  );
});

test("rejects invalid occurrence time", () => {
  assert.throws(
    () => assertLocalActionRecord({
      ...action,
      occurred_at: "invalid"
    }),
    /valid date-time/
  );
});

test("rejects array payloads", () => {
  assert.throws(
    () => assertLocalActionRecord({
      ...action,
      payload: []
    }),
    /non-null object/
  );
});

test("rejects non-JSON-compatible payloads", () => {
  const payload = {};
  payload.self = payload;

  assert.throws(
    () => assertLocalActionRecord({
      ...action,
      payload
    }),
    /JSON-compatible/
  );
});

test("accepts a repository implementing the full contract", () => {
  const repository = Object.fromEntries(
    LOCAL_ACTION_REPOSITORY_METHODS.map(method => [
      method,
      () => ({ status: "not-implemented" })
    ])
  );

  assert.equal(
    assertLocalActionJournalRepository(repository),
    repository
  );
});

test("rejects an incomplete repository", () => {
  assert.throws(
    () => assertLocalActionJournalRepository({
      appendAction() {},
      getAction() {}
    }),
    /missing methods/
  );
});

test("validates transition input through the lifecycle contract", () => {
  const result = assertLocalActionRepositoryTransition({
    action_id: "action-001",
    from_state: STATE.CAPTURED,
    to_state: STATE.QUEUED,
    transition_id: "transition-001",
    actor_ref: "device-actor-001",
    occurred_at: "2026-12-11T12:00:00.000Z",
    reason: "Queued for synchronization"
  });

  assert.equal(result.to_state, STATE.QUEUED);
});
