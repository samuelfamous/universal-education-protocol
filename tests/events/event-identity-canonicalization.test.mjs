import test from "node:test";
import assert from "node:assert/strict";

import {
  canonicalizeEventIdentity,
  EVENT_IDENTITY_PROFILE
} from "../../src/events/event-identity-canonicalization.mjs";

function validEvent(overrides = {}) {
  return {
    event_id: "event-001",
    event_type: "attendance.recorded",
    schema_version: "0.1.0",
    record_scope: "institution_scoped",
    tenant_id: "tenant-001",
    record_owner_institution_id: "school-A",
    actor_ref: "person-001",
    occurred_at: "2026-11-27T10:00:00Z",
    recorded_at: "2026-11-27T10:00:01Z",
    payload: { learner_ref: "learner-001", status: "present" },
    ...overrides
  };
}

test("uses the fixed versioned JCS event identity profile", () => {
  const result = canonicalizeEventIdentity(validEvent());

  assert.equal(
    result.identity_profile,
    EVENT_IDENTITY_PROFILE.JCS_V1
  );
  assert.ok(result.canonical_content.includes(EVENT_IDENTITY_PROFILE.JCS_V1));
});

test("canonical output is independent of object property insertion order", () => {
  const first = validEvent();
  const second = Object.fromEntries(
    Object.entries(first).reverse()
  );

  assert.equal(
    canonicalizeEventIdentity(first).canonical_content,
    canonicalizeEventIdentity(second).canonical_content
  );
});

test("changes to every identity field change canonical identity", () => {
  const baseline = validEvent();
  const fields = [
    "event_id",
    "event_type",
    "schema_version",
    "record_scope",
    "tenant_id",
    "record_owner_institution_id",
    "actor_ref",
    "occurred_at",
    "recorded_at",
    "payload"
  ];

  for (const field of fields) {
    const changed = structuredClone(baseline);
    changed[field] = field === "payload"
      ? { changed: true }
      : String(changed[field]) + "-changed";

    assert.notEqual(
      canonicalizeEventIdentity(baseline).canonical_content,
      canonicalizeEventIdentity(changed).canonical_content,
      field + " must affect event identity"
    );
  }
});

test("delivery and workflow metadata do not change event identity", () => {
  const baseline = validEvent();
  const changed = validEvent({
    received_at: "2026-11-27T10:05:00Z",
    processed_at: "2026-11-27T10:06:00Z",
    correlation_id: "correlation-new",
    idempotency_key: "idempotency-new"
  });

  assert.equal(
    canonicalizeEventIdentity(baseline).canonical_content,
    canonicalizeEventIdentity(changed).canonical_content
  );
});

test("integrity, provenance, and clock evidence affect canonical identity", () => {
  const baseline = validEvent();
  const changed = validEvent({
    provenance_metadata: { capture_method: "offline" },
    integrity_metadata: { signature: "signature-value" },
    clock_quality: { uncertainty_ms: 150 }
  });

  const first = canonicalizeEventIdentity(baseline);
  const second = canonicalizeEventIdentity(changed);

  assert.notEqual(first.canonical_content, second.canonical_content);
  assert.deepEqual(second.identity_projection.provenance_metadata, {
    capture_method: "offline"
  });
  assert.deepEqual(second.identity_projection.integrity_metadata, {
    signature: "signature-value"
  });
  assert.deepEqual(second.identity_projection.clock_quality, {
    uncertainty_ms: 150
  });
});

test("rejects unsupported profile versions", () => {
  assert.throws(
    () => canonicalizeEventIdentity(validEvent(), "uep-event-identity-jcs-v2"),
    /Unsupported event identity profile/
  );
});

test("rejects events without event_id", () => {
  const event = validEvent();
  delete event.event_id;

  assert.throws(
    () => canonicalizeEventIdentity(event),
    /event_id/
  );
});

test("rejects non-object event input", () => {
  assert.throws(
    () => canonicalizeEventIdentity(null),
    /plain object/
  );
});

test("rejects values that cannot be represented as JSON", () => {
  const event = validEvent({
    payload: { amount: Number.POSITIVE_INFINITY }
  });

  assert.throws(
    () => canonicalizeEventIdentity(event),
    /RFC 8785|JSON data|non-finite number/
  );
});

test("returns immutable results and projections", () => {
  const result = canonicalizeEventIdentity(validEvent());

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.identity_projection), true);
  assert.equal(Object.isFrozen(result.identity_projection.payload), true);
});

test("does not mutate the submitted event", () => {
  const event = validEvent();
  const before = structuredClone(event);

  canonicalizeEventIdentity(event);

  assert.deepEqual(event, before);
});


test("rejects non-enumerable event properties", () => {
  const event = validEvent();
  Object.defineProperty(event, "hidden", {
    value: "hidden",
    enumerable: false
  });
  assert.throws(() => canonicalizeEventIdentity(event), /enumerable data property/);
});

test("rejects event getters without executing them", () => {
  let called = false;
  const event = validEvent();
  Object.defineProperty(event, "payload", {
    enumerable: true,
    get() {
      called = true;
      return {};
    }
  });
  assert.throws(() => canonicalizeEventIdentity(event), /enumerable data property/);
  assert.equal(called, false);
});

test("rejects symbol properties on event objects", () => {
  const event = validEvent();
  event[Symbol("hidden")] = "value";
  assert.throws(() => canonicalizeEventIdentity(event), /symbol properties/);
});

test("rejects unsupported properties on identity arrays", () => {
  const values = [1, 2, 3];
  values.extra = "hidden";
  assert.throws(
    () => canonicalizeEventIdentity(validEvent({ payload: { values } })),
    /unsupported array property/
  );
});

test("rejects array accessors without executing them", () => {
  let called = false;
  const values = [1];
  Object.defineProperty(values, "0", {
    enumerable: true,
    configurable: true,
    get() {
      called = true;
      return 1;
    }
  });
  assert.throws(
    () => canonicalizeEventIdentity(validEvent({ payload: { values } })),
    /enumerable data property/
  );
  assert.equal(called, false);
});

test("rejects symbol properties on identity arrays", () => {
  const values = [1, 2];
  values[Symbol("hidden")] = "value";
  assert.throws(
    () => canonicalizeEventIdentity(validEvent({ payload: { values } })),
    /symbol properties/
  );
});
