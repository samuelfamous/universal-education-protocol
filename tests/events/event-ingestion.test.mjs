import test from "node:test";
import assert from "node:assert/strict";

import {
  evaluateEventForIngestion,
  INGESTION_DECISION
} from "../../src/events/event-ingestion.mjs";

function validEvent(overrides = {}) {
  return {
    event_id: "event-001",
    event_type: "attendance.recorded",
    schema_version: "0.1.0",
    record_scope: "institution_scoped",
    tenant_id: "tenant-001",
    origin_institution_id: "school-A",
    record_owner_institution_id: "school-A",
    actor_institution_context: "school-A",
    actor_ref: "person-001",
    source_device_ref: "device-001",
    occurred_at: "2026-11-19T10:00:00Z",
    recorded_at: "2026-11-19T10:00:01Z",
    payload: {
      learner_ref: "learner-001",
      status: "present"
    },
    ...overrides
  };
}

test("rejects malformed event envelopes", () => {
  const event = validEvent();
  delete event.record_owner_institution_id;

  const result = evaluateEventForIngestion(event);

  assert.equal(result.decision, INGESTION_DECISION.REJECTED);
  assert.equal(result.authoritative_acceptance, false);
});

test("does not accept structurally valid events without trusted verification", () => {
  const result = evaluateEventForIngestion(validEvent());

  assert.equal(
    result.decision,
    INGESTION_DECISION.REQUIRES_TRUSTED_VERIFICATION
  );
  assert.equal(result.disposition, "PENDING");
  assert.equal(result.authoritative_acceptance, false);
});

test("does not treat structural validation as authorization", () => {
  const result = evaluateEventForIngestion(validEvent());

  assert.ok(result.reasons.some((reason) =>
    reason.includes("authorization services")
  ));
  assert.equal(result.authoritative_acceptance, false);
});

test("does not accept events with missing provenance claims", () => {
  const event = validEvent();
  delete event.source_device_ref;

  const result = evaluateEventForIngestion(event);

  assert.equal(
    result.decision,
    INGESTION_DECISION.REQUIRES_TRUSTED_VERIFICATION
  );
  assert.ok(
    result.provenance.missing.includes("source")
  );
});

test("routes explicitly unverifiable provenance to review", () => {
  const result = evaluateEventForIngestion(validEvent({
    provenance_metadata: {
      verification_status: "unverifiable"
    }
  }));

  assert.equal(
    result.decision,
    INGESTION_DECISION.REQUIRES_PROVENANCE_REVIEW
  );
  assert.equal(result.disposition, "QUARANTINED");
  assert.equal(result.authoritative_acceptance, false);
});

test("rejects unsupported record scope", () => {
  const result = evaluateEventForIngestion(validEvent({
    record_scope: "global"
  }));

  assert.equal(result.decision, INGESTION_DECISION.REJECTED);
});

test("does not infer target institution authority from tenant identity", () => {
  const result = evaluateEventForIngestion(validEvent({
    target_record_owner_institution_id: "school-B"
  }));

  assert.equal(
    result.decision,
    INGESTION_DECISION.REQUIRES_TRUSTED_VERIFICATION
  );
  assert.ok(result.ownership.verification_requirements.some((item) =>
    item.includes("target resource ownership")
  ));
});

test("does not produce an accepted institutional disposition", () => {
  const result = evaluateEventForIngestion(validEvent());

  assert.notEqual(result.disposition, "ACCEPTED");
  assert.equal(result.authoritative_acceptance, false);
});

test("returns immutable top-level decisions", () => {
  const result = evaluateEventForIngestion(validEvent());

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.reasons), true);
});
