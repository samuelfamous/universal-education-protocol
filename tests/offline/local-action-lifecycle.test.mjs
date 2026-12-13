import test from "node:test";
import assert from "node:assert/strict";

import {
  LOCAL_ACTION_STATE as STATE,
  assertLocalActionTransition,
  getAllowedLocalActionTransitions,
  isLocalActionState,
  isTerminalLocalActionState
} from "../../src/offline/local-action-lifecycle.mjs";

function transition(overrides = {}) {
  return {
    action_id: "action-001",
    from_state: STATE.CAPTURED,
    to_state: STATE.QUEUED,
    transition_id: "transition-001",
    actor_ref: "device-actor-001",
    occurred_at: "2026-12-11T12:00:00.000Z",
    reason: "Action queued for synchronization",
    ...overrides
  };
}

test("defines the complete local action state vocabulary", () => {
  assert.deepEqual(Object.values(STATE), [
    "CAPTURED",
    "QUEUED",
    "SUBMITTING",
    "SUBMITTED",
    "PENDING",
    "ACCEPTED",
    "REJECTED",
    "QUARANTINED",
    "RETRY_REQUIRED",
    "CONFLICTED"
  ]);
});

test("recognizes supported and unsupported states", () => {
  assert.equal(isLocalActionState(STATE.CAPTURED), true);
  assert.equal(isLocalActionState("UNKNOWN"), false);
});

test("accepts a valid initial queue transition", () => {
  const result = assertLocalActionTransition(transition());
  assert.equal(result.action_id, "action-001");
  assert.equal(result.from_state, STATE.CAPTURED);
  assert.equal(result.to_state, STATE.QUEUED);
  assert.equal(Object.isFrozen(result), true);
});

test("rejects missing transition evidence", () => {
  assert.throws(
    () => assertLocalActionTransition({ ...transition(), actor_ref: "" }),
    /actor_ref/
  );
});

test("rejects invalid timestamps", () => {
  assert.throws(
    () => assertLocalActionTransition({ ...transition(), occurred_at: "not-a-date" }),
    /valid date-time/
  );
});

test("rejects unknown states", () => {
  assert.throws(
    () => assertLocalActionTransition({ ...transition(), to_state: "INSTITUTIONALLY_APPROVED" }),
    /Unsupported destination state/
  );
});

test("rejects illegal transitions", () => {
  assert.throws(
    () => assertLocalActionTransition({
      ...transition(),
      from_state: STATE.CAPTURED,
      to_state: STATE.ACCEPTED,
      server_evidence_ref: "server-evidence-001"
    }),
    /Illegal local action transition/
  );
});

test("requires server evidence before entering PENDING", () => {
  assert.throws(
    () => assertLocalActionTransition({
      ...transition(),
      from_state: STATE.SUBMITTED,
      to_state: STATE.PENDING
    }),
    /server_evidence_ref/
  );
});

test("requires server evidence before entering ACCEPTED", () => {
  assert.throws(
    () => assertLocalActionTransition({
      ...transition(),
      from_state: STATE.PENDING,
      to_state: STATE.ACCEPTED
    }),
    /server_evidence_ref/
  );
});

test("accepts an evidence-backed institutional disposition", () => {
  const result = assertLocalActionTransition({
    ...transition(),
    from_state: STATE.PENDING,
    to_state: STATE.ACCEPTED,
    server_evidence_ref: "verified-disposition-001"
  });
  assert.equal(result.to_state, STATE.ACCEPTED);
  assert.equal(result.server_evidence_ref, "verified-disposition-001");
});

test("supports retry without silently accepting an action", () => {
  assert.doesNotThrow(() => assertLocalActionTransition({
    ...transition(),
    from_state: STATE.SUBMITTING,
    to_state: STATE.RETRY_REQUIRED
  }));

  assert.doesNotThrow(() => assertLocalActionTransition({
    ...transition(),
    from_state: STATE.RETRY_REQUIRED,
    to_state: STATE.QUEUED
  }));
});

test("does not permit automatic conflict resolution", () => {
  assert.throws(
    () => assertLocalActionTransition({
      ...transition(),
      from_state: STATE.CONFLICTED,
      to_state: STATE.QUEUED
    }),
    /Illegal local action transition/
  );
});

test("allows quarantine review to return to pending with server evidence", () => {
  assert.doesNotThrow(() => assertLocalActionTransition({
    ...transition(),
    from_state: STATE.QUARANTINED,
    to_state: STATE.PENDING,
    server_evidence_ref: "verified-review-001"
  }));
});

test("identifies terminal states", () => {
  assert.equal(isTerminalLocalActionState(STATE.ACCEPTED), true);
  assert.equal(isTerminalLocalActionState(STATE.REJECTED), true);
  assert.equal(isTerminalLocalActionState(STATE.CONFLICTED), true);
  assert.equal(isTerminalLocalActionState(STATE.QUEUED), false);
});

test("returns immutable allowed transition lists", () => {
  const allowed = getAllowedLocalActionTransitions(STATE.CAPTURED);
  assert.deepEqual(allowed, [STATE.QUEUED]);
  assert.equal(Object.isFrozen(allowed), true);
});
