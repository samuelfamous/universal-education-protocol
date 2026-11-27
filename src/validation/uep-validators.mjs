import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  validateFormats: true
});

addFormats(ajv);

function loadSchema(relativePath) {
  const schemaPath = fileURLToPath(
    new URL(relativePath, import.meta.url)
  );

  return JSON.parse(readFileSync(schemaPath, "utf8"));
}

const messageEnvelopeSchema = loadSchema(
  "../../schemas/protocol/v0.1.0/message-envelope.schema.json"
);

const eventEnvelopeSchema = loadSchema(
  "../../schemas/events/v0.1.0/event-envelope.schema.json"
);

const eventDispositionTransitionSchema = loadSchema(
  "../../schemas/events/v0.1.0/event-disposition-transition.schema.json"
);

const validateMessage = ajv.compile(messageEnvelopeSchema);
const validateEvent = ajv.compile(eventEnvelopeSchema);
const validateEventDispositionTransitionSchema = ajv.compile(
  eventDispositionTransitionSchema
);

function runStructuralValidation(validator, input) {
  const valid = validator(input);

  // Ajv replaces validator.errors on every invocation.
  // Copy errors before another call can overwrite them.
  const errors = (validator.errors ?? []).map((error) =>
    Object.freeze({
      instancePath: error.instancePath,
      schemaPath: error.schemaPath,
      keyword: error.keyword,
      message: error.message,
      params: Object.freeze({ ...error.params })
    })
  );

  return Object.freeze({
    valid,
    errors: Object.freeze(errors),
    validation_scope: "structural_only"
  });
}

export function validateMessageEnvelope(input) {
  return runStructuralValidation(validateMessage, input);
}

export function validateEventEnvelope(input) {
  return runStructuralValidation(validateEvent, input);
}

export function validateEventDispositionTransition(input) {
  return runStructuralValidation(
    validateEventDispositionTransitionSchema,
    input
  );
}
