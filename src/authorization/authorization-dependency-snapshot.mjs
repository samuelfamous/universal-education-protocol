const DEPENDENCY_TYPES = new Set([
  "institutional_membership",
  "platform_system_authority",
  "service_principal_authority",
  "relationship",
  "delegation",
  "policy",
  "credential_status",
  "revocation_status",
]);

const DEPENDENCY_FIELDS = new Set([
  "authority_ref",
  "dependency_type",
  "dependency_scope",
  "revision",
  "observed_at",
  "valid_from",
  "valid_until",
  "evidence_ref",
]);

const DEPENDENCY_DESCRIPTOR_FIELDS = new Set([
  "authority_ref",
  "dependency_type",
  "dependency_scope",
  "revision",
]);

const MAX_SCOPE_PROPERTIES = 32;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value, maxLength = 512) {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength
  );
}

function parseTimestamp(value) {
  if (!nonEmptyString(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function cloneAndFreeze(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map(cloneAndFreeze));
  }

  if (isObject(value)) {
    const copy = {};
    for (const [key, nestedValue] of Object.entries(value)) {
      copy[key] = cloneAndFreeze(nestedValue);
    }
    return Object.freeze(copy);
  }

  return value;
}

function scopeIdentity(scope) {
  return JSON.stringify(
    Object.entries(scope).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
}

function dependencyIdentity(dependency) {
  return JSON.stringify([
    dependency.authority_ref,
    dependency.dependency_type,
    scopeIdentity(dependency.dependency_scope),
  ]);
}

function validateDependency(dependency, index, now) {
  const errors = [];
  const prefix = `/dependencies/${index}`;

  if (!isObject(dependency)) {
    return [`${prefix}: must be an object`];
  }

  for (const field of Object.keys(dependency)) {
    if (!DEPENDENCY_FIELDS.has(field)) {
      errors.push(`${prefix}/${field}: unsupported dependency field`);
    }
  }

  for (const field of DEPENDENCY_FIELDS) {
    if (!Object.hasOwn(dependency, field)) {
      errors.push(`${prefix}/${field}: required field is missing`);
    }
  }

  if (!nonEmptyString(dependency.authority_ref)) {
    errors.push(`${prefix}/authority_ref: must be a non-empty string`);
  }

  if (
    !nonEmptyString(dependency.dependency_type, 128) ||
    !DEPENDENCY_TYPES.has(dependency.dependency_type)
  ) {
    errors.push(`${prefix}/dependency_type: unsupported dependency type`);
  }

  const scope = dependency.dependency_scope;

  if (!isObject(scope)) {
    errors.push(`${prefix}/dependency_scope: must be an object`);
  } else {
    const entries = Object.entries(scope);

    if (entries.length === 0 || entries.length > MAX_SCOPE_PROPERTIES) {
      errors.push(
        `${prefix}/dependency_scope: must contain between 1 and ${MAX_SCOPE_PROPERTIES} properties`,
      );
    }

    for (const [key, value] of entries) {
      if (!/^[a-z][a-z0-9_]{0,63}$/.test(key)) {
        errors.push(`${prefix}/dependency_scope/${key}: invalid scope key`);
      }

      if (!nonEmptyString(value)) {
        errors.push(
          `${prefix}/dependency_scope/${key}: must be a non-empty string`,
        );
      }
    }
  }

  if (!nonEmptyString(dependency.revision, 256)) {
    errors.push(`${prefix}/revision: must be a non-empty string`);
  }

  if (!nonEmptyString(dependency.evidence_ref)) {
    errors.push(`${prefix}/evidence_ref: must be a non-empty string`);
  }

  const observedAt = parseTimestamp(dependency.observed_at);
  const validFrom = parseTimestamp(dependency.valid_from);
  const validUntil = parseTimestamp(dependency.valid_until);

  if (observedAt === null) {
    errors.push(`${prefix}/observed_at: must be a valid timestamp`);
  }

  if (validFrom === null) {
    errors.push(`${prefix}/valid_from: must be a valid timestamp`);
  }

  if (validUntil === null) {
    errors.push(`${prefix}/valid_until: must be a valid timestamp`);
  }

  if (
    observedAt !== null &&
    validFrom !== null &&
    validUntil !== null
  ) {
    if (validFrom >= validUntil) {
      errors.push(`${prefix}: valid_from must not exceed valid_until`);
    }

    if (observedAt > now) {
      errors.push(`${prefix}/observed_at: cannot be in the future`);
    }

    if (validFrom > now) {
      errors.push(`${prefix}: dependency evidence is not yet valid`);
    }

    if (validUntil <= now) {
      errors.push(`${prefix}: dependency evidence has expired`);
    }
  }

  return errors;
}

/**
 * Extracts explicitly declared dependency descriptors from provider evidence.
 *
 * The provider evidence envelope supplies provenance and temporal fields.
 * This function does not infer dependencies from provider values and does
 * not establish cryptographic authenticity or authorization.
 *
 * The caller must first validate provider evidence using the PIP contract.
 */
export function collectAuthorizationDependencyDescriptors(providerEvidence) {
  if (!isObject(providerEvidence)) {
    return Object.freeze({
      valid: false,
      dependencies: Object.freeze([]),
      errors: Object.freeze([
        "providerEvidence: must be an object of provider evidence envelopes",
      ]),
      extraction_scope: "explicit_descriptors_only",
    });
  }

  const dependencies = [];
  const errors = [];

  for (const [providerName, envelope] of Object.entries(providerEvidence)) {
    if (!isObject(envelope)) {
      errors.push(`${providerName}: provider evidence envelope must be an object`);
      continue;
    }

    if (!Object.hasOwn(envelope, "dependency")) {
      continue;
    }

    const descriptor = envelope.dependency;

    if (!isObject(descriptor)) {
      errors.push(
        `${providerName}/dependency: explicitly supplied descriptor must be an object`,
      );
      continue;
    }

    for (const field of Object.keys(descriptor)) {
      if (!DEPENDENCY_DESCRIPTOR_FIELDS.has(field)) {
        errors.push(
          `${providerName}/dependency/${field}: unsupported descriptor field`,
        );
      }
    }

    for (const field of DEPENDENCY_DESCRIPTOR_FIELDS) {
      if (!Object.hasOwn(descriptor, field)) {
        errors.push(
          `${providerName}/dependency/${field}: required descriptor field is missing`,
        );
      }
    }

    const provenance = Object.hasOwn(envelope, "provenance") ? envelope.provenance : envelope;

    if (
      !isObject(provenance) ||
      !nonEmptyString(provenance.source_ref) ||
      !nonEmptyString(provenance.observed_at) ||
      !nonEmptyString(provenance.valid_from) ||
      !nonEmptyString(provenance.valid_until)
    ) {
      errors.push(
        `${providerName}: dependency provenance and validity must come from a complete provider evidence envelope`,
      );
      continue;
    }

    dependencies.push({
      authority_ref: descriptor.authority_ref,
      dependency_type: descriptor.dependency_type,
      dependency_scope: descriptor.dependency_scope,
      revision: descriptor.revision,
      observed_at: provenance.observed_at,
      valid_from: provenance.valid_from,
      valid_until: provenance.valid_until,
      evidence_ref: provenance.source_ref,
    });
  }

  if (errors.length > 0) {
    return Object.freeze({
      valid: false,
      dependencies: Object.freeze([]),
      errors: Object.freeze(errors),
      extraction_scope: "explicit_descriptors_only",
    });
  }

  return Object.freeze({
    valid: true,
    dependencies: Object.freeze(dependencies.map(cloneAndFreeze)),
    errors: Object.freeze([]),
    extraction_scope: "explicit_descriptors_only",
  });
}

/**
 * Validates and normalizes authority-issued dependency revisions.
 *
 * Structural and temporal validation only. This does not establish
 * authority identity, signature authenticity, revision authenticity,
 * revocation status, policy approval, or authorization.
 */
export function normalizeAuthorizationDependencySnapshot(
  input,
  { now = new Date() } = {},
) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    return Object.freeze({
      valid: false,
      dependencies: Object.freeze([]),
      errors: Object.freeze(["now: must be a valid Date"]),
      validation_scope: "structural_and_temporal_only",
    });
  }

  if (!Array.isArray(input)) {
    return Object.freeze({
      valid: false,
      dependencies: Object.freeze([]),
      errors: Object.freeze(["dependencies: must be an array"]),
      validation_scope: "structural_and_temporal_only",
    });
  }

  const errors = [];
  const identities = new Map();
  const nowTimestamp = now.getTime();

  for (let index = 0; index < input.length; index += 1) {
    const dependency = input[index];

    errors.push(...validateDependency(dependency, index, nowTimestamp));

    if (
      !isObject(dependency) ||
      !nonEmptyString(dependency.authority_ref) ||
      !nonEmptyString(dependency.dependency_type, 128) ||
      !isObject(dependency.dependency_scope) ||
      !nonEmptyString(dependency.revision, 256)
    ) {
      continue;
    }

    const identity = dependencyIdentity(dependency);
    const previousRevision = identities.get(identity);

    if (
      previousRevision !== undefined &&
      previousRevision !== dependency.revision
    ) {
      errors.push(
        `/dependencies/${index}: conflicting revisions for the same authority and dependency scope`,
      );
    } else {
      identities.set(identity, dependency.revision);
    }
  }

  if (errors.length > 0) {
    return Object.freeze({
      valid: false,
      dependencies: Object.freeze([]),
      errors: Object.freeze(errors),
      validation_scope: "structural_and_temporal_only",
    });
  }

  return Object.freeze({
    valid: true,
    dependencies: Object.freeze(input.map(cloneAndFreeze)),
    errors: Object.freeze([]),
    validation_scope: "structural_and_temporal_only",
  });
}
