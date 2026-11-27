import test from "node:test";
import assert from "node:assert/strict";

import {
  EVENT_IDENTITY_RESULT,
  evaluateEventIdentity
} from "../../src/events/event-identity.mjs";

const existing = {
  event_id: "evt-001",
  canonical_content: "{\"event_id\":\"evt-001\",\"status\":\"present\"}"
};

test("classifies an unseen event identity as first seen", () => {
  const result = evaluateEventIdentity(null, existing);

  assert.equal(result.result, EVENT_IDENTITY_RESULT.FIRST_SEEN);
  assert.equal(result.preserve_incoming_as_new_event, true);
  assert.equal(result.create_additional_institutional_effect, false);
});

test("classifies same identity and same canonical content as duplicate", () => {
  const incoming = { ...existing };

  const result = evaluateEventIdentity(existing, incoming);

  assert.equal(result.result, EVENT_IDENTITY_RESULT.DUPLICATE);
  assert.equal(result.preserve_incoming_as_new_event, false);
  assert.equal(result.create_additional_institutional_effect, false);
});

test("classifies same identity with different canonical content as integrity conflict", () => {
  const incoming = {
    event_id: "evt-001",
    canonical_content: "{\"event_id\":\"evt-001\",\"status\":\"absent\"}"
  };

  const result = evaluateEventIdentity(existing, incoming);

  assert.equal(result.result, EVENT_IDENTITY_RESULT.INTEGRITY_CONFLICT);
  assert.equal(result.preserve_incoming_as_new_event, false);
  assert.equal(result.create_additional_institutional_effect, false);
});

test("rejects comparison of different event identities", () => {
  assert.throws(
    () => evaluateEventIdentity(
      existing,
      {
        event_id: "evt-002",
        canonical_content: existing.canonical_content
      }
    ),
    /matching event_id/
  );
});

test("rejects incoming records without required identity", () => {
  assert.throws(
    () => evaluateEventIdentity(null, { canonical_content: "{}" }),
    /event_id/
  );
});

test("rejects incoming records without canonical content", () => {
  assert.throws(
    () => evaluateEventIdentity(null, { event_id: "evt-001" }),
    /canonical_content/
  );
});

test("rejects malformed existing records", () => {
  assert.throws(
    () => evaluateEventIdentity(
      { event_id: "evt-001" },
      existing
    ),
    /Existing event/
  );
});

test("identity result constants are immutable", () => {
  assert.equal(Object.isFrozen(EVENT_IDENTITY_RESULT), true);
});

test("result objects are immutable", () => {
  const result = evaluateEventIdentity(existing, { ...existing });

  assert.equal(Object.isFrozen(result), true);
});
