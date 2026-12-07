import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SCHEMA_VERSIONS = Object.freeze({
  "0.1.0": new URL(
    "../../schemas/authorization/v0.1.0/authorization-decision-evidence.schema.json",
    import.meta.url,
  ),
  "0.2.0": new URL(
    "../../schemas/authorization/v0.2.0/authorization-decision-evidence.schema.json",
    import.meta.url,
  ),
  "0.3.0": new URL(
    "../../schemas/authorization/v0.3.0/authorization-decision-evidence.schema.json",
    import.meta.url,
  ),
  "0.4.0": new URL(
    "../../schemas/authorization/v0.4.0/authorization-decision-evidence.schema.json",
    import.meta.url,
  ),
  "0.5.0": new URL(
    "../../schemas/authorization/v0.5.0/authorization-decision-evidence.schema.json",
    import.meta.url,
  ),
});

const DEFAULT_SCHEMA_VERSION = "0.1.0";

function loadSchema(schemaUrl) {
  return JSON.parse(
    readFileSync(fileURLToPath(schemaUrl), "utf8"),
  );
}

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
});

addFormats(ajv);

const validators = new Map(
  Object.entries(SCHEMA_VERSIONS).map(([version, schemaUrl]) => [
    version,
    ajv.compile(loadSchema(schemaUrl)),
  ]),
);

function freezeErrors(errors = []) {
  return Object.freeze(
    errors.map((error) =>
      Object.freeze({
        ...error,
        params:
          error.params && typeof error.params === "object"
            ? Object.freeze({ ...error.params })
            : error.params,
      }),
    ),
  );
}

function result(valid, errors = []) {
  return Object.freeze({
    valid,
    errors: freezeErrors(errors),
    validation_scope: "structural_only",
  });
}

function unsupportedVersionError(version) {
  return {
    instancePath: "/evidence_schema_version",
    schemaPath: "#/properties/evidence_schema_version",
    keyword: "supportedVersion",
    params: {
      supportedVersions: Object.keys(SCHEMA_VERSIONS),
      receivedVersion: version,
    },
    message: "must identify a supported authorization evidence schema version",
  };
}

/**
 * Performs structural validation only.
 *
 * Evidence without an explicit schema version is interpreted as v0.1.0
 * for backward compatibility. Explicit versions must match a registered
 * schema exactly. This function does not establish authenticity,
 * authorization, policy approval, dependency freshness, or revocation.
 */
export function validateAuthorizationDecisionEvidence(input) {
  const hasExplicitVersion =
    input !== null &&
    typeof input === "object" &&
    !Array.isArray(input) &&
    Object.hasOwn(input, "evidence_schema_version");

  const version = hasExplicitVersion
    ? input.evidence_schema_version
    : DEFAULT_SCHEMA_VERSION;

  const validate = validators.get(version);

  if (!validate) {
    return result(false, [unsupportedVersionError(version)]);
  }

  const valid = validate(input);
  const errors = valid ? [] : [...(validate.errors ?? [])];

  return result(valid, errors);
}
