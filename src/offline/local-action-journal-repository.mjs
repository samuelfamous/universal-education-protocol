import {
  LOCAL_ACTION_STATE,
  assertLocalActionTransition
} from "./local-action-lifecycle.mjs";

export const LOCAL_ACTION_REPOSITORY_METHODS = Object.freeze([
  "appendAction",
  "getAction",
  "listActions",
  "appendTransition",
  "getTransitionHistory",
  "getQueuedActions"
]);

export const LOCAL_ACTION_REPOSITORY_RESULT = Object.freeze({
  FIRST_SEEN: "FIRST_SEEN",
  DUPLICATE: "DUPLICATE",
  INTEGRITY_CONFLICT: "INTEGRITY_CONFLICT"
});

function requireString(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string.`);
  }
}

function requireDateTime(value, field) {
  requireString(value, field);

  if (!Number.isFinite(Date.parse(value))) {
    throw new TypeError(`${field} must be a valid date-time.`);
  }
}

/**
 * Validates the local device scope.
 *
 * These values establish local partitioning only. They do not establish
 * authenticated identity or institutional authority.
 */
export function assertLocalActionScope(scope) {
  if (
    scope === null ||
    typeof scope !== "object" ||
    Array.isArray(scope)
  ) {
    throw new TypeError("A local action scope object is required.");
  }

  requireString(scope.tenant_id, "tenant_id");
  requireString(scope.institution_id, "institution_id");
  requireString(scope.device_id, "device_id");

  return scope;
}

/**
 * Validates a new action before durable local capture.
 *
 * payload must be JSON-serializable. The repository must snapshot it
 * before persistence and must never allow later mutation to alter
 * the recorded action.
 */
export function assertLocalActionRecord(input) {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new TypeError("A local action record is required.");
  }

  requireString(input.action_id, "action_id");
  requireString(input.action_type, "action_type");
  requireString(input.action_schema_version, "action_schema_version");
  requireString(input.actor_ref, "actor_ref");
  requireDateTime(input.occurred_at, "occurred_at");

  if (
    input.payload === null ||
    typeof input.payload !== "object" ||
    Array.isArray(input.payload)
  ) {
    throw new TypeError("payload must be a non-null object.");
  }

  try {
    const serialized = JSON.stringify(input.payload);

    if (serialized === undefined) {
      throw new TypeError("payload is not serializable.");
    }

    JSON.parse(serialized);
  } catch {
    throw new TypeError("payload must contain only JSON-compatible data.");
  }

  return Object.freeze({
    action_id: input.action_id,
    action_type: input.action_type,
    action_schema_version: input.action_schema_version,
    actor_ref: input.actor_ref,
    occurred_at: input.occurred_at,
    payload: JSON.parse(JSON.stringify(input.payload)),
    initial_state: LOCAL_ACTION_STATE.CAPTURED
  });
}

/**
 * Validates the repository interface.
 *
 * Adapters must:
 * - enforce complete local scope on every read and write;
 * - atomically compare action identity and record content;
 * - never overwrite an existing action;
 * - append transitions rather than editing transition history;
 * - enforce expected-state transitions atomically;
 * - return explicit duplicate and integrity-conflict outcomes;
 * - never interpret local state as institutional authority.
 */
export function assertLocalActionJournalRepository(repository) {
  if (
    repository === null ||
    typeof repository !== "object" ||
    Array.isArray(repository)
  ) {
    throw new TypeError("Local action repository must be an object.");
  }

  const missing = LOCAL_ACTION_REPOSITORY_METHODS.filter(
    method => typeof repository[method] !== "function"
  );

  if (missing.length > 0) {
    throw new TypeError(
      "Local action repository is missing methods: " +
      missing.join(", ")
    );
  }

  return repository;
}

/**
 * Required repository operations:
 *
 * appendAction(input, localScope)
 * getAction(actionId, localScope)
 * listActions(filters, localScope)
 * appendTransition(input, localScope)
 * getTransitionHistory(actionId, localScope)
 * getQueuedActions(limit, localScope)
 *
 * appendAction outcomes:
 * FIRST_SEEN, DUPLICATE, INTEGRITY_CONFLICT.
 *
 * Reusing an action identity with materially different content or scope
 * must never silently overwrite the original action.
 *
 * appendTransition must validate the transition and atomically ensure
 * that from_state matches the currently persisted state.
 */
export function assertLocalActionRepositoryTransition(input) {
  return assertLocalActionTransition(input);
}
