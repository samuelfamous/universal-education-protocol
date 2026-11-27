import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const schemaPath = new URL(
  "../../schemas/protocol/v0.1.0/message-envelope.schema.json",
  import.meta.url,
);

const schema = JSON.parse(
  readFileSync(fileURLToPath(schemaPath), "utf8"),
);

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  validateFormats: true,
});

addFormats(ajv);

const validateEnvelope = ajv.compile(schema);

function validEnvelope(messageType = "command") {
  return {
    message_id: "msg-0001",
    message_type: messageType,
    protocol_version: "0.1.0",
    contract_id: "education.attendance.record",
    contract_version: "1.0.0",
    producer_identity: "service:attendance-reference",
    created_at: "2026-11-19T15:00:00Z",
    payload: {
      learner_reference: "learner-example-001",
    },
  };
}

function assertValid(message, description) {
  const valid = validateEnvelope(message);
  assert.equal(
    valid,
    true,
    `${description}: ${JSON.stringify(validateEnvelope.errors)}`,
  );
}

function assertInvalid(message, description) {
  const valid = validateEnvelope(message);
  assert.equal(valid, false, description);
}

test("schema declares JSON Schema Draft 2020-12", () => {
  assert.equal(
    schema.$schema,
    "https://json-schema.org/draft/2020-12/schema",
  );
});

test("accepts a structurally valid command envelope", () => {
  assertValid(validEnvelope("command"), "valid command");
});

test("accepts a structurally valid event envelope", () => {
  assertValid(validEnvelope("event"), "valid shared event envelope");
});

test("accepts a structurally valid query envelope", () => {
  assertValid(validEnvelope("query"), "valid query");
});

test("accepts optional correlation and causation references", () => {
  const message = validEnvelope();
  message.correlation_id = "workflow-0001";
  message.causation_id = "msg-parent-0001";

  assertValid(message, "optional message references");
});

test("accepts context references as untrusted structural metadata", () => {
  const message = validEnvelope();
  message.context_references = {
    tenant: "tenant-claimed-001",
    institution: "institution-claimed-001",
    actor: "actor-claimed-001",
  };

  assertValid(message, "untrusted context references");

  assert.match(
    schema.properties.context_references.description,
    /Untrusted references requiring independent validation/,
  );
});

test("rejects a missing required field", () => {
  const message = validEnvelope();
  delete message.producer_identity;

  assertInvalid(message, "producer_identity is required");
});

test("rejects an unsupported message type", () => {
  const message = validEnvelope();
  message.message_type = "notification";

  assertInvalid(message, "message_type must be command, event or query");
});

test("rejects empty message identifiers", () => {
  const message = validEnvelope();
  message.message_id = "";

  assertInvalid(message, "message_id cannot be empty");
});

test("rejects malformed date-time values", () => {
  const message = validEnvelope();
  message.created_at = "yesterday afternoon";

  assertInvalid(message, "created_at must be a valid date-time");
});

test("rejects additional envelope properties", () => {
  const message = validEnvelope();
  message.authorization_granted = true;

  assertInvalid(message, "unknown envelope properties are rejected");
});

test("rejects non-string context references", () => {
  const message = validEnvelope();
  message.context_references = {
    tenant: 12345,
  };

  assertInvalid(message, "context references must be strings");
});

test("does not confuse message identity with event identity", () => {
  assert.equal(
    Object.hasOwn(schema.properties, "message_id"),
    true,
  );
  assert.equal(
    Object.hasOwn(schema.properties, "event_id"),
    false,
  );
  assert.equal(
    Object.hasOwn(schema.properties, "idempotency_key"),
    false,
  );
});

test("does not claim structural validation establishes authorization", () => {
  assert.match(
    schema.description,
    /does not establish authentication, authorization/,
  );
});
