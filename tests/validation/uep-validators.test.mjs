import test from "node:test";
import assert from "node:assert/strict";
import {
  validateMessageEnvelope,
  validateEventEnvelope
} from "../../src/validation/uep-validators.mjs";

function validMessage(overrides = {}) {
  return {
    message_id: "msg-validation-001",
    message_type: "event",
    protocol_version: "0.1.0",
    contract_id: "education.attendance.record",
    contract_version: "1.0.0",
    producer_identity: "service:attendance-reference",
    created_at: "2026-11-19T15:00:00Z",
    payload: {
      learner_ref: "learner-001"
    },
    ...overrides
  };
}

function validEvent(overrides = {}) {
  return {
    event_id: "evt-validation-001",
    event_type: "education.attendance.recorded",
    schema_version: "0.1.0",
    record_scope: "institution_scoped",
    tenant_id: "tenant-001",
    record_owner_institution_id: "school-001",
    actor_ref: "person-001",
    occurred_at: "2026-11-19T15:00:00Z",
    recorded_at: "2026-11-19T15:01:00Z",
    payload: {
      attendance_status: "present"
    },
    ...overrides
  };
}

test("public message validator accepts a valid message envelope", () => {
  const result = validateMessageEnvelope(validMessage());

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("public event validator accepts a valid event envelope", () => {
  const result = validateEventEnvelope(validEvent());

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("message validator returns structured errors for invalid input", () => {
  const result = validateMessageEnvelope({
    ...validMessage(),
    message_type: "unknown"
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);
  assert.ok(result.errors.some((error) => error.keyword === "enum"));
});

test("event validator returns structured errors for missing ownership", () => {
  const event = validEvent();
  delete event.record_owner_institution_id;

  const result = validateEventEnvelope(event);

  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);
  assert.ok(result.errors.some((error) => error.keyword === "required"));
});

test("validation errors remain stable after another validation call", () => {
  const first = validateEventEnvelope({
    ...validEvent(),
    record_scope: "institution_scoped",
    record_owner_institution_id: undefined
  });

  const firstErrors = structuredClone(first.errors);

  validateEventEnvelope(validEvent());
  validateMessageEnvelope({ invalid: true });

  assert.deepEqual(first.errors, firstErrors);
  assert.equal(first.valid, false);
});

test("validation result and error collections are immutable", () => {
  const result = validateMessageEnvelope({
    ...validMessage(),
    message_type: "invalid"
  });

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.errors), true);

  if (result.errors.length > 0) {
    assert.equal(Object.isFrozen(result.errors[0]), true);
    assert.equal(Object.isFrozen(result.errors[0].params), true);
  }
});

test("validators do not claim to establish authorization", () => {
  const messageResult = validateMessageEnvelope(validMessage());
  const eventResult = validateEventEnvelope(validEvent());

  assert.equal(messageResult.validation_scope, "structural_only");
  assert.equal(eventResult.validation_scope, "structural_only");
});
