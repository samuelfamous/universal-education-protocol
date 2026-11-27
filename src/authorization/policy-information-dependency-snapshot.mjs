import {
  collectAuthorizationDependencyDescriptors,
  normalizeAuthorizationDependencySnapshot
} from "./authorization-dependency-snapshot.mjs";

function indeterminate(reason, errors = []) {
  return Object.freeze({
    valid: false,
    status: "indeterminate",
    reason,
    dependencies: Object.freeze([]),
    errors: Object.freeze([...errors]),
    validation_scope: "structural_and_temporal_only"
  });
}

/**
 * Builds the dependency snapshot consumed by policy-information resolution.
 *
 * Provider envelopes must already have passed the PIP's evidence validation.
 * This function does not authenticate providers, verify signatures, establish
 * authorization, or infer dependencies from provider facts.
 */
export function resolvePolicyInformationDependencySnapshot(
  providerEvidence,
  { now = new Date() } = {}
) {
  const extracted = collectAuthorizationDependencyDescriptors(
    providerEvidence
  );

  if (!extracted.valid) {
    return indeterminate(
      "dependency_descriptor_invalid",
      extracted.errors
    );
  }

  const normalized = normalizeAuthorizationDependencySnapshot(
    extracted.dependencies,
    { now }
  );

  if (!normalized.valid) {
    return indeterminate(
      "dependency_snapshot_invalid",
      normalized.errors
    );
  }

  return Object.freeze({
    valid: true,
    status: "resolved",
    dependencies: normalized.dependencies,
    errors: Object.freeze([]),
    extraction_scope: extracted.extraction_scope,
    validation_scope: normalized.validation_scope,
    authorization_granted: false
  });
}
