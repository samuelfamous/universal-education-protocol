import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import schema from "../../schemas/authorization/v0.1.0/authorization-decision-request.schema.json" with { type: "json" };

const ajv = new Ajv2020({
  allErrors: true,
  strict: true
});

addFormats(ajv);

const validateDecisionRequest = ajv.compile(schema);

function freezeValidationErrors(errors) {
  return Object.freeze(
    (errors ?? []).map((error) => Object.freeze({
      ...error,
      params: Object.freeze({ ...error.params })
    }))
  );
}

export function validateAuthorizationDecisionRequest(input) {
  const valid = validateDecisionRequest(input);
  const errors = freezeValidationErrors(validateDecisionRequest.errors);

  return Object.freeze({
    valid,
    errors,
    validation_scope: "structural_only"
  });
}
