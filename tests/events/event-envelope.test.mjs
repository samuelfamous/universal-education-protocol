import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemaPath = fileURLToPath(
  new URL("../../schemas/events/v0.1.0/event-envelope.schema.json", import.meta.url)
);

const schema = JSON.parse(readFileSync(schemaPath, "utf8"));
const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  validateFormats: true
});

addFormats(ajv);

const validate = ajv.compile(schema);

function validInstitutionEvent(overrides = {}) {
  return {
    event_id: "evt-0001",
    event_type: "education.attendance.recorded",
    schema_version: "0.1.0",
    record_scope: "institution_scoped",
    tenant_id: "tenant-001",
    origin_institution_id: "school-001",
    record_owner_institution_id: "school-001",
    actor_institution_context: "school-001",
    actor_ref: "person-001",
    subject_ref: "learner-001",
    occurred_at: "2026-11-19T14:00:00Z",
    recorded_at: "2026-11-19T14:01:00Z",
    payload: {
      attendance_status: "present"
    },
    ...overrides
  };
}

function validPlatformEvent(overrides = {}) {
  return {
    event_id: "evt-platform-001",
    event_type: "platform.security.audit_recorded",
    schema_version: "0.1.0",
    record_scope: "platform_system_scoped",
    tenant_id: "tenant-platform",
    platform_system_scope: "identity-service",
    actor_ref: "system-identity-service",
    occurred_at: "2026-11-19T14:00:00Z",
    recorded_at: "2026-11-19T14:00:01Z",
    payload: {
      action: "credential_validation"
    },
    ...overrides
  };
}

test("event schema uses JSON Schema draft 2020-12", () => {
  assert.equal(
    schema.$schema,
    "https://json-schema.org/draft/2020-12/schema"
  );
});

test("accepts a structurally valid institution-scoped event", () => {
  assert.equal(validate(validInstitutionEvent()), true);
});

test("accepts a structurally valid platform/system-scoped event", () => {
  assert.equal(validate(validPlatformEvent()), true);
});

test("rejects an institution-scoped event without record owner", () => {
  const event = validInstitutionEvent();
  delete event.record_owner_institution_id;

  assert.equal(validate(event), false);
});

test("rejects a platform/system-scoped event without explicit system scope", () => {
  const event = validPlatformEvent();
  delete event.platform_system_scope;

  assert.equal(validate(event), false);
});

test("does not require institutional record ownership for platform/system scope", () => {
  assert.equal(validate(validPlatformEvent()), true);
});

test("rejects an unsupported record scope", () => {
  assert.equal(
    validate(validInstitutionEvent({ record_scope: "global" })),
    false
  );
});

test("requires a tenant context claim", () => {
  const event = validInstitutionEvent();
  delete event.tenant_id;

  assert.equal(validate(event), false);
});

test("requires an actor reference", () => {
  const event = validInstitutionEvent();
  delete event.actor_ref;

  assert.equal(validate(event), false);
});

test("requires occurred_at and recorded_at separately", () => {
  const missingOccurred = validInstitutionEvent();
  delete missingOccurred.occurred_at;

  const missingRecorded = validInstitutionEvent();
  delete missingRecorded.recorded_at;

  assert.equal(validate(missingOccurred), false);
  assert.equal(validate(missingRecorded), false);
});

test("rejects malformed event timestamps", () => {
  assert.equal(
    validate(validInstitutionEvent({ occurred_at: "yesterday" })),
    false
  );

  assert.equal(
    validate(validInstitutionEvent({ recorded_at: "not-a-date" })),
    false
  );
});

test("accepts separate receiving and processing timestamps", () => {
  assert.equal(
    validate(validInstitutionEvent({
      received_at: "2026-11-19T14:02:00Z",
      processed_at: "2026-11-19T14:03:00Z"
    })),
    true
  );
});

test("accepts optional provenance, integrity, and authorization references", () => {
  assert.equal(
    validate(validInstitutionEvent({
      source_device_ref: "device-001",
      authorization_context_ref: "authz-decision-001",
      idempotency_key: "attendance-submit-001",
      provenance_metadata: {
        capture_method: "offline",
        source_application: "classroom-client"
      },
      integrity_metadata: {
        verification_status: "pending"
      }
    })),
    true
  );
});

test("rejects empty event identity and actor references", () => {
  assert.equal(validate(validInstitutionEvent({ event_id: "" })), false);
  assert.equal(validate(validInstitutionEvent({ actor_ref: "" })), false);
});

test("rejects unknown top-level event properties", () => {
  assert.equal(
    validate(validInstitutionEvent({ trusted: true })),
    false
  );
});

test("keeps event identity distinct from idempotency and correlation identifiers", () => {
  const event = validInstitutionEvent({
    correlation_id: "workflow-001",
    idempotency_key: "submission-001"
  });

  assert.equal(validate(event), true);
  assert.notEqual(event.event_id, event.correlation_id);
  assert.notEqual(event.event_id, event.idempotency_key);
});

test("structural validation does not establish institutional authority", () => {
  assert.equal(
    schema.description.includes("does not authenticate actors"),
    true
  );

  assert.equal(
    schema.properties.tenant_id.description.includes("trusted server-side verification"),
    true
  );
});
