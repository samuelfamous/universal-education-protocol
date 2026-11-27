import test from "node:test";
import assert from "node:assert/strict";
import {
  validateEventDispositionTransition
} from "../../src/validation/uep-validators.mjs";

function validTransition(overrides = {}) {
  return {
    transition_id: "transition-001",
    submission_id: "submission-001",
    event_id: "event-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "person-001",
    authorization_evidence_ref: "authorization-evidence-001",
    reason: "Evidence reviewed and accepted",
    occurred_at: "2026-11-20T00:00:00Z",
    ...overrides
  };
}

test("accepts a structurally valid disposition transition", () => {
  const result = validateEventDispositionTransition(validTransition());

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("rejects each missing required transition field", () => {
  const required = [
    "transition_id",
    "submission_id",
    "event_id",
    "from_disposition",
    "to_disposition",
    "actor_ref",
    "authorization_evidence_ref",
    "reason",
    "occurred_at"
  ];

  for (const field of required) {
    const transition = validTransition();
    delete transition[field];

    const result = validateEventDispositionTransition(transition);

    assert.equal(result.valid, false, `Expected ${field} to be required`);
    assert.ok(result.errors.some((error) => error.keyword === "required"));
  }
});

test("rejects unsupported source dispositions", () => {
  const result = validateEventDispositionTransition(
    validTransition({ from_disposition: "UNKNOWN" })
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "enum"));
});

test("rejects unsupported target dispositions", () => {
  const result = validateEventDispositionTransition(
    validTransition({ to_disposition: "UNKNOWN" })
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "enum"));
});

test("rejects an invalid occurrence timestamp", () => {
  const result = validateEventDispositionTransition(
    validTransition({ occurred_at: "not-a-timestamp" })
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "format"));
});

test("rejects undeclared transition properties", () => {
  const result = validateEventDispositionTransition(
    validTransition({ tenant_id: "tenant-001" })
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "additionalProperties"));
});

test("returns immutable structural validation results", () => {
  const result = validateEventDispositionTransition(
    validTransition({ to_disposition: "UNKNOWN" })
  );

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.errors), true);

  if (result.errors.length > 0) {
    assert.equal(Object.isFrozen(result.errors[0]), true);
    assert.equal(Object.isFrozen(result.errors[0].params), true);
  }
});

test("does not claim structural validation establishes authorization", () => {
  const result = validateEventDispositionTransition(validTransition());

  assert.equal(result.valid, true);
  assert.equal(result.validation_scope, "structural_only");
});
