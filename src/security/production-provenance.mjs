const PROVENANCE_REGISTRY = new WeakMap();
const TEST_FIXTURE_REGISTRY = new WeakMap();

export const PROVENANCE_KIND = Object.freeze({
  DATABASE_LIFECYCLE: "database_lifecycle",
  EVENT_LEDGER_LIFECYCLE: "event_ledger_lifecycle",
  IDENTITY_AUTHORITY_LIFECYCLE: "identity_authority_lifecycle",
  POLICY_AUTHORITY_LIFECYCLE: "policy_authority_lifecycle",
  EVENT_LEDGER_REPOSITORY: "event_ledger_repository",
  IDENTITY_AUTHORITY_REPOSITORY: "identity_authority_repository",
  POLICY_AUTHORITY_REPOSITORY: "policy_authority_repository",
  KEY_LIFECYCLE_LIFECYCLE: "key_lifecycle_lifecycle",
  KEY_LIFECYCLE_REPOSITORY: "key_lifecycle_repository",
  KEY_LIFECYCLE_SERVICE: "key_lifecycle_service",
  GOVERNANCE_ENVELOPE_AUTHORING_SERVICE: "governance_envelope_authoring_service",
  OIDC_AUTHENTICATOR: "oidc_authenticator",
  POLICY_AUTHORITY_RESOLVER: "policy_authority_resolver",
  POLICY_AUTHORITY_VERIFIER: "policy_authority_verifier",
  POLICY_INFORMATION_PROVIDERS: "policy_information_providers",
  TRUSTED_CONTEXT_PROVIDERS: "trusted_context_providers",
  EVENT_SUBMISSION_SERVICE: "event_submission_service",
  APPLICATION_COMPOSITION: "application_composition",
  SECURITY_VERIFIER: "security_verifier",
  SERVER_RUNTIME: "server_runtime"
});

function isObjectLike(value) {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function")
  );
}

/**
 * Stamps a constructed production component with unforgeable module-private
 * capability provenance. Cannot be spoofed via object properties, symbols,
 * or prototype manipulation.
 */
export function registerProductionProvenance(target, {
  kind,
  sourceModule,
  ownerToken = null,
  dependencies = null
} = {}) {
  if (!isObjectLike(target)) {
    throw new TypeError("Provenance target must be an object or function");
  }

  if (typeof kind !== "string" || kind.length === 0) {
    throw new TypeError("Provenance kind is required");
  }

  if (typeof sourceModule !== "string" || sourceModule.length === 0) {
    throw new TypeError("Provenance sourceModule is required");
  }

  if (TEST_FIXTURE_REGISTRY.has(target)) {
    throw new Error(
      `Refusing to register test fixture (${TEST_FIXTURE_REGISTRY.get(target)}) as a production component`
    );
  }

  const record = Object.freeze({
    kind,
    sourceModule,
    ownerToken,
    dependencies: dependencies ? Object.freeze({ ...dependencies }) : null
  });

  PROVENANCE_REGISTRY.set(target, record);
  return target;
}

/**
 * Marks a test/in-memory fixture so production boundaries can explicitly
 * detect and reject accidental fixture substitution.
 */
export function markTestFixture(target, label = "test_fixture") {
  if (!isObjectLike(target)) {
    return target;
  }

  TEST_FIXTURE_REGISTRY.set(target, String(label));
  return target;
}

export function isTestFixture(target) {
  return isObjectLike(target) && TEST_FIXTURE_REGISTRY.has(target);
}

export function getProductionProvenance(target) {
  if (!isObjectLike(target)) {
    return null;
  }

  return PROVENANCE_REGISTRY.get(target) ?? null;
}

export function hasProductionProvenance(target, expectedKind) {
  const record = getProductionProvenance(target);
  if (!record) {
    return false;
  }

  if (expectedKind !== undefined && record.kind !== expectedKind) {
    return false;
  }

  return true;
}

/**
 * Asserts that a component was constructed via an approved production factory
 * and optionally shares the expected persistence/lifecycle owner token.
 */
export function assertProductionProvenance(
  target,
  { expectedKind, requiredOwnerToken, label = "component" } = {}
) {
  if (!isObjectLike(target)) {
    throw new TypeError(`${label} must be a valid object`);
  }

  if (isTestFixture(target)) {
    throw new TypeError(
      `${label} is a test fixture (${TEST_FIXTURE_REGISTRY.get(target)}) and cannot be used in production composition`
    );
  }

  const record = getProductionProvenance(target);
  if (!record) {
    throw new TypeError(
      `${label} lacks verified production construction provenance`
    );
  }

  if (expectedKind !== undefined && record.kind !== expectedKind) {
    throw new TypeError(
      `${label} has unexpected provenance kind "${record.kind}" (expected "${expectedKind}")`
    );
  }

  if (
    requiredOwnerToken !== undefined &&
    record.ownerToken !== requiredOwnerToken
  ) {
    throw new TypeError(
      `${label} does not belong to the expected persistence lifecycle owner`
    );
  }

  return record;
}

/**
 * Stamps a security-critical verification or policy callback with unforgeable
 * authority and implementation provenance.
 */
export function registerSecurityVerifier(fn, {
  name,
  authority,
  sourceModule
} = {}) {
  if (typeof fn !== "function") {
    throw new TypeError("Security verifier must be a function");
  }
  if (typeof name !== "string" || name.trim().length === 0) {
    throw new TypeError("Security verifier name is required");
  }
  if (typeof authority !== "string" || authority.trim().length === 0) {
    throw new TypeError("Security verifier owning authority is required");
  }
  if (typeof sourceModule !== "string" || sourceModule.trim().length === 0) {
    throw new TypeError("Security verifier sourceModule is required");
  }

  return registerProductionProvenance(fn, {
    kind: PROVENANCE_KIND.SECURITY_VERIFIER,
    sourceModule,
    dependencies: { name, authority }
  });
}

export function assertSecurityVerifier(fn, { label = "securityVerifier" } = {}) {
  if (typeof fn !== "function") {
    throw new TypeError(`${label} must be a function`);
  }
  if (isTestFixture(fn)) {
    throw new TypeError(
      `${label} is a test fixture (${TEST_FIXTURE_REGISTRY.get(fn)}) and cannot be used in production composition`
    );
  }
  if (fn.length === 0) {
    throw new TypeError(
      `${label} accepts zero parameters and cannot inspect authoritative verification input`
    );
  }
  const record = getProductionProvenance(fn);
  if (!record || record.kind !== PROVENANCE_KIND.SECURITY_VERIFIER) {
    throw new TypeError(
      `${label} lacks verified security verifier provenance and owning authority`
    );
  }
  return record;
}
