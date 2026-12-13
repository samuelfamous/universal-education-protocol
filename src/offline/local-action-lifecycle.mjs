/**
 * OmniEd Local Action Journal lifecycle.
 *
 * This is a local synchronization lifecycle, not an institutional
 * authorization mechanism and not a replacement for UEP event dispositions.
 *
 * Local state records what happened to an action on a device.
 * Only verified server-side evidence can establish an institutional
 * disposition such as ACCEPTED, REJECTED or QUARANTINED.
 */

export const LOCAL_ACTION_STATE = Object.freeze({
  CAPTURED: "CAPTURED",
  QUEUED: "QUEUED",
  SUBMITTING: "SUBMITTING",
  SUBMITTED: "SUBMITTED",
  PENDING: "PENDING",
  ACCEPTED: "ACCEPTED",
  REJECTED: "REJECTED",
  QUARANTINED: "QUARANTINED",
  RETRY_REQUIRED: "RETRY_REQUIRED",
  CONFLICTED: "CONFLICTED"
});

const TERMINAL_STATES = new Set([
  LOCAL_ACTION_STATE.ACCEPTED,
  LOCAL_ACTION_STATE.REJECTED,
  LOCAL_ACTION_STATE.CONFLICTED
]);

const ALLOWED_TRANSITIONS = new Map([
  [LOCAL_ACTION_STATE.CAPTURED, new Set([
    LOCAL_ACTION_STATE.QUEUED
  ])],
  [LOCAL_ACTION_STATE.QUEUED, new Set([
    LOCAL_ACTION_STATE.SUBMITTING
  ])],
  [LOCAL_ACTION_STATE.SUBMITTING, new Set([
    LOCAL_ACTION_STATE.SUBMITTED,
    LOCAL_ACTION_STATE.RETRY_REQUIRED,
    LOCAL_ACTION_STATE.CONFLICTED
  ])],
  [LOCAL_ACTION_STATE.SUBMITTED, new Set([
    LOCAL_ACTION_STATE.PENDING,
    LOCAL_ACTION_STATE.RETRY_REQUIRED,
    LOCAL_ACTION_STATE.CONFLICTED
  ])],
  [LOCAL_ACTION_STATE.PENDING, new Set([
    LOCAL_ACTION_STATE.ACCEPTED,
    LOCAL_ACTION_STATE.REJECTED,
    LOCAL_ACTION_STATE.QUARANTINED
  ])],
  [LOCAL_ACTION_STATE.QUARANTINED, new Set([
    LOCAL_ACTION_STATE.PENDING,
    LOCAL_ACTION_STATE.REJECTED
  ])],
  [LOCAL_ACTION_STATE.RETRY_REQUIRED, new Set([
    LOCAL_ACTION_STATE.QUEUED,
    LOCAL_ACTION_STATE.CONFLICTED
  ])],
  [LOCAL_ACTION_STATE.ACCEPTED, new Set()],
  [LOCAL_ACTION_STATE.REJECTED, new Set()],
  [LOCAL_ACTION_STATE.CONFLICTED, new Set()]
]);

const SERVER_EVIDENCE_REQUIRED_STATES = new Set([
  LOCAL_ACTION_STATE.PENDING,
  LOCAL_ACTION_STATE.ACCEPTED,
  LOCAL_ACTION_STATE.REJECTED,
  LOCAL_ACTION_STATE.QUARANTINED
]);

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
}

function requireTimestamp(value, fieldName) {
  requireNonEmptyString(value, fieldName);

  if (!Number.isFinite(Date.parse(value))) {
    throw new TypeError(`${fieldName} must be a valid date-time string.`);
  }
}

export function isLocalActionState(value) {
  return Object.values(LOCAL_ACTION_STATE).includes(value);
}

export function isTerminalLocalActionState(value) {
  return TERMINAL_STATES.has(value);
}

export function getAllowedLocalActionTransitions(state) {
  if (!isLocalActionState(state)) {
    throw new TypeError(`Unsupported local action state: ${state}`);
  }

  return Object.freeze([
    ...(ALLOWED_TRANSITIONS.get(state) ?? [])
  ]);
}

export function assertLocalActionTransition(input) {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new TypeError("A local action transition object is required.");
  }

  requireNonEmptyString(input.action_id, "action_id");
  requireNonEmptyString(input.from_state, "from_state");
  requireNonEmptyString(input.to_state, "to_state");
  requireNonEmptyString(input.transition_id, "transition_id");
  requireNonEmptyString(input.actor_ref, "actor_ref");
  requireTimestamp(input.occurred_at, "occurred_at");
  requireNonEmptyString(input.reason, "reason");

  if (!isLocalActionState(input.from_state)) {
    throw new TypeError(`Unsupported source state: ${input.from_state}`);
  }

  if (!isLocalActionState(input.to_state)) {
    throw new TypeError(`Unsupported destination state: ${input.to_state}`);
  }

  const allowed = ALLOWED_TRANSITIONS.get(input.from_state);

  if (!allowed?.has(input.to_state)) {
    throw new Error(`Illegal local action transition: ${input.from_state} -> ${input.to_state}`);
  }

  if (SERVER_EVIDENCE_REQUIRED_STATES.has(input.to_state)) {
    requireNonEmptyString(input.server_evidence_ref, "server_evidence_ref");
  }

  return Object.freeze({
    action_id: input.action_id,
    from_state: input.from_state,
    to_state: input.to_state,
    transition_id: input.transition_id,
    actor_ref: input.actor_ref,
    occurred_at: input.occurred_at,
    reason: input.reason,
    ...(input.server_evidence_ref !== undefined
      ? { server_evidence_ref: input.server_evidence_ref }
      : {})
  });
}
