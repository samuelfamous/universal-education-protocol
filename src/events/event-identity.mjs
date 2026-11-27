const validRecord = (record) =>
  record !== null &&
  typeof record === "object" &&
  typeof record.event_id === "string" &&
  record.event_id.length > 0 &&
  typeof record.canonical_content === "string";

export const EVENT_IDENTITY_RESULT = Object.freeze({
  FIRST_SEEN: "FIRST_SEEN",
  DUPLICATE: "DUPLICATE",
  INTEGRITY_CONFLICT: "INTEGRITY_CONFLICT"
});

/**
 * Compares an incoming event with an existing event identity.
 *
 * canonical_content must already have been produced by the applicable
 * canonicalization profile. This function does not define serialization,
 * hashing, authenticity, authorization, or event acceptance.
 */
export function evaluateEventIdentity(existing, incoming) {
  if (!validRecord(incoming)) {
    throw new TypeError(
      "Incoming event must contain a non-empty event_id and canonical_content string."
    );
  }

  if (existing === null || existing === undefined) {
    return Object.freeze({
      result: EVENT_IDENTITY_RESULT.FIRST_SEEN,
      event_id: incoming.event_id,
      preserve_incoming_as_new_event: true,
      create_additional_institutional_effect: false
    });
  }

  if (!validRecord(existing)) {
    throw new TypeError(
      "Existing event must contain a non-empty event_id and canonical_content string."
    );
  }

  if (existing.event_id !== incoming.event_id) {
    throw new TypeError(
      "Identity comparison requires matching event_id values."
    );
  }

  const duplicate =
    existing.canonical_content === incoming.canonical_content;

  return Object.freeze({
    result: duplicate
      ? EVENT_IDENTITY_RESULT.DUPLICATE
      : EVENT_IDENTITY_RESULT.INTEGRITY_CONFLICT,
    event_id: incoming.event_id,
    preserve_incoming_as_new_event: false,
    create_additional_institutional_effect: false
  });
}
