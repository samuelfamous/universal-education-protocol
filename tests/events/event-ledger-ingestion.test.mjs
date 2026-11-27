import test from "node:test";
import assert from "node:assert/strict";

import {
  ingestEventSubmission
} from "../../src/events/event-ledger-ingestion.mjs";

import {
  createInMemoryEventLedgerRepository
} from "../../src/events/in-memory-event-ledger-repository.mjs";

import {
  EVENT_LEDGER_REPOSITORY_RESULT
} from "../../src/events/event-ledger-repository.mjs";

const trustedScope = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: "institution_scoped",
  record_owner_institution_id: "school-A"
});

async function ingest(supplied, repository, scope = trustedScope) {
  return ingestEventSubmission(supplied, repository, scope);
}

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
    payload: { learner_ref: "learner-001", status: "present" },
    ...overrides
  };
}

function input(overrides = {}) {
  const event = validEvent();
  return {
    submission_id: "submission-001",
    event,
    canonical_content: JSON.stringify(event),
    received_at: "2026-11-19T10:00:02Z",
    ...overrides
  };
}

test("records a structurally valid event as pending", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const result = await ingest(input(), repository);

  assert.equal(result.ledger_record.disposition, "PENDING");
  assert.equal(result.authoritative_acceptance, false);
});

test("derives quarantine disposition for explicitly unverifiable provenance", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const event = validEvent({
    provenance_metadata: { verification_status: "unverifiable" }
  });

  const result = await ingest(input({
    event,
    canonical_content: JSON.stringify(event)
  }), repository);

  assert.equal(result.ledger_record.disposition, "QUARANTINED");
});

test("derives rejected disposition for structurally invalid events", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const event = validEvent({ occurred_at: "not-a-date-time" });

  const result = await ingest(input({
    event,
    canonical_content: JSON.stringify(event)
  }), repository);

  assert.equal(result.assessment.disposition, "REJECTED");
  assert.equal(result.ledger_record.disposition, "REJECTED");
});

test("does not allow caller to choose an initial disposition", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const supplied = input({ disposition: "ACCEPTED" });

  const result = await ingest(supplied, repository);

  assert.equal(result.ledger_record.disposition, "PENDING");
});

test("records duplicate submissions without creating another first-seen identity", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await ingest(input(), repository);

  const second = await ingest(input({
    submission_id: "submission-002"
  }), repository);

  assert.equal(
    second.ledger_record.identity_result,
    EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE
  );
});

test("records changed canonical content as an integrity conflict", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await ingest(input(), repository);

  const result = await ingest(input({
    submission_id: "submission-002",
    canonical_content: "{different canonical content}"
  }), repository);

  assert.equal(
    result.ledger_record.identity_result,
    EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT
  );
});

test("reports duplicate identity and quarantine consistently in final assessment", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await ingest(input(), repository);
  const result = await ingest(input({
    submission_id: "submission-duplicate"
  }), repository);

  assert.equal(result.assessment.disposition, "PENDING");
  assert.equal(result.final_assessment.decision, "DUPLICATE_SUBMISSION");
  assert.equal(result.final_assessment.disposition, "QUARANTINED");
  assert.equal(result.ledger_record.disposition, "QUARANTINED");
  assert.equal(result.final_assessment.identity_result, "DUPLICATE");
});

test("reports integrity conflict and quarantine consistently in final assessment", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await ingest(input(), repository);
  const result = await ingest(input({
    submission_id: "submission-conflict",
    canonical_content: "{different canonical content}"
  }), repository);

  assert.equal(result.final_assessment.decision, "INTEGRITY_CONFLICT");
  assert.equal(result.final_assessment.disposition, "QUARANTINED");
  assert.equal(result.ledger_record.disposition, "QUARANTINED");
  assert.equal(result.final_assessment.identity_result, "INTEGRITY_CONFLICT");
});

test("preserves structural rejection in the final assessment", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const event = validEvent({ occurred_at: "not-a-date-time" });

  const result = await ingest(input({
    event,
    canonical_content: JSON.stringify(event)
  }), repository);

  assert.equal(result.assessment.disposition, "REJECTED");
  assert.equal(result.final_assessment.disposition, "REJECTED");
  assert.equal(result.ledger_record.disposition, "REJECTED");
});

test("preserves structural rejection while retaining an identity conflict", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const event = validEvent({ occurred_at: "not-a-date-time" });

  await ingest(input({
    event,
    canonical_content: JSON.stringify(event)
  }), repository);

  const result = await ingest(input({
    submission_id: "submission-conflict",
    event,
    canonical_content: "{different canonical content}"
  }), repository);

  assert.equal(result.ledger_record.identity_result, "INTEGRITY_CONFLICT");
  assert.equal(result.ledger_record.disposition, "REJECTED");
  assert.equal(result.final_assessment.decision, "REJECTED");
  assert.equal(result.final_assessment.disposition, "REJECTED");
  assert.equal(result.final_assessment.identity_result, "INTEGRITY_CONFLICT");
  assert.ok(
    result.final_assessment.reasons.some((reason) =>
      reason.includes("Different canonical content")
    )
  );
});

test("rejects submissions without an event identity", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const event = validEvent();
  delete event.event_id;

  await assert.rejects(
    ingest(input({ event }), repository),
    /event_id is required/
  );
});

test("rejects missing canonical content", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const supplied = input();
  delete supplied.canonical_content;

  await assert.rejects(
    ingest(supplied, repository),
    /canonical_content/
  );
});

test("rejects a missing repository", async () => {
  await assert.rejects(
    ingestEventSubmission(input(), null, trustedScope),
    /repository must be an object/
  );
});

test("rejects a missing trusted scope", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await assert.rejects(
    ingestEventSubmission(input(), repository)
  );
});

test("rejects an invalid trusted scope", async () => {
  const repository = createInMemoryEventLedgerRepository();

  await assert.rejects(
    ingest(input(), repository, {
      tenant_id: "tenant-001",
      record_scope: "unsupported"
    })
  );
});

test("does not allow event tenant claims to override trusted tenant scope", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const event = validEvent({ tenant_id: "tenant-attacker" });

  await assert.rejects(
    ingest(input({
      event,
      canonical_content: JSON.stringify(event)
    }), repository)
  );

  assert.equal(
    (await repository.getSubmissionsByEventId("event-001", trustedScope)).length,
    0
  );
});

test("does not allow event ownership claims to override trusted institution scope", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const event = validEvent({
    record_owner_institution_id: "school-B"
  });

  await assert.rejects(
    ingest(input({
      event,
      canonical_content: JSON.stringify(event)
    }), repository)
  );

  assert.equal(
    (await repository.getSubmissionsByEventId("event-001", trustedScope)).length,
    0
  );
});

test("does not claim authoritative acceptance", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const result = await ingest(input(), repository);

  assert.equal(result.authoritative_acceptance, false);
  assert.notEqual(result.ledger_record.disposition, "ACCEPTED");
  assert.equal(Object.isFrozen(result), true);
});

test("preserves received time separately from event occurrence and recording times", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const result = await ingest(input(), repository);

  assert.equal(result.ledger_record.received_at, "2026-11-19T10:00:02Z");
  assert.equal(result.ledger_record.event.occurred_at, "2026-11-19T10:00:00Z");
  assert.equal(result.ledger_record.event.recorded_at, "2026-11-19T10:00:01Z");
});
