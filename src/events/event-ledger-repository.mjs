/**
 * UEP provisional event-ledger repository port.
 *
 * Repository operations require a separately resolved trusted_scope.
 * Event payload fields are claims and MUST NOT be used as the source of
 * trusted tenant or institutional ownership context.
 *
 * trusted_scope is supplied by the trusted application service after
 * authentication, tenant resolution, resource resolution and authorization
 * context establishment. This module validates its structure only; it
 * cannot authenticate the caller or establish authorization.
 *
 * Identity comparison and submission recording must be atomic.
 * Submissions and lifecycle transitions are append-only.
 * Existing records must never be overwritten.
 *
 * Event identity is scoped by tenant in this reference implementation.
 * This is an implementation-profile decision, not a universal UEP rule.
 */

export const EVENT_LEDGER_REPOSITORY_METHODS = Object.freeze([
  "appendSubmission",
  "getEventIdentity",
  "getSubmissionsByEventId",
  "getEligibleAcceptedSubmissionsByEventId",
  "appendDispositionTransition",
  "getDispositionHistory"
]);

export const EVENT_LEDGER_REPOSITORY_RESULT = Object.freeze({
  FIRST_SEEN: "FIRST_SEEN",
  DUPLICATE: "DUPLICATE",
  INTEGRITY_CONFLICT: "INTEGRITY_CONFLICT"
});

export const EVENT_LEDGER_RECORD_SCOPE = Object.freeze({
  INSTITUTION: "institution_scoped",
  PLATFORM_SYSTEM: "platform_system_scoped"
});

/**
 * Validates the structural shape of a separately resolved repository scope.
 *
 * This function does not prove that the scope is trusted. Only an internal
 * application service may pass a scope resolved from trusted identity,
 * tenant and resource authorities.
 */
export function assertTrustedLedgerScope(scope) {
  if (
    scope === null ||
    typeof scope !== "object" ||
    Array.isArray(scope)
  ) {
    throw new TypeError("A trusted ledger scope object is required.");
  }

  if (
    typeof scope.tenant_id !== "string" ||
    scope.tenant_id.trim().length === 0
  ) {
    throw new TypeError(
      "Trusted ledger scope requires a non-empty tenant_id."
    );
  }

  if (scope.record_scope === EVENT_LEDGER_RECORD_SCOPE.INSTITUTION) {
    if (
      typeof scope.record_owner_institution_id !== "string" ||
      scope.record_owner_institution_id.trim().length === 0
    ) {
      throw new TypeError(
        "Institution-scoped ledger operations require a trusted record_owner_institution_id."
      );
    }
  } else if (
    scope.record_scope === EVENT_LEDGER_RECORD_SCOPE.PLATFORM_SYSTEM
  ) {
    if (
      typeof scope.platform_system_scope !== "string" ||
      scope.platform_system_scope.trim().length === 0
    ) {
      throw new TypeError(
        "Platform-system-scoped ledger operations require a platform_system_scope."
      );
    }
  } else {
    throw new TypeError(
      "Trusted ledger scope requires a supported record_scope."
    );
  }

  return scope;
}

/**
 * Repository operation contract:
 *
 * appendSubmission(input, trustedScope)
 * getEventIdentity(eventId, trustedScope)
 * getSubmissionsByEventId(eventId, trustedScope)
 * getEligibleAcceptedSubmissionsByEventId(eventId, trustedScope)
 * appendDispositionTransition(input, trustedScope)
 * getDispositionHistory(submissionId, trustedScope)
 *
 * Every operation MUST enforce tenant scope. Institution-scoped operations
 * MUST also enforce record-owner scope. Platform-system operations MUST
 * enforce platform-system scope.
 *
 * Adapters MUST perform scope-sensitive checks and writes atomically where
 * the operation changes persistent state.
 */
export function assertEventLedgerRepository(repository) {
  if (
    repository === null ||
    typeof repository !== "object" ||
    Array.isArray(repository)
  ) {
    throw new TypeError(
      "Event ledger repository must be an object."
    );
  }

  const missing = EVENT_LEDGER_REPOSITORY_METHODS.filter(
    (method) => typeof repository[method] !== "function"
  );

  if (missing.length > 0) {
    throw new TypeError(
      "Event ledger repository is missing required methods: " +
      missing.join(", ")
    );
  }

  return repository;
}
