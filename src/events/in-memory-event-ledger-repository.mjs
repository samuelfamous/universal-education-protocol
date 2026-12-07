import { markTestFixture } from "../security/production-provenance.mjs";
import {
  EVENT_LEDGER_REPOSITORY_RESULT,
  EVENT_LEDGER_RECORD_SCOPE,
  assertTrustedLedgerScope,
  assertEventLedgerRepository
} from "./event-ledger-repository.mjs";

const IDENTITY_PROFILES = new Set(["legacy-unversioned-v0", "uep-event-identity-jcs-v1"]);
const LEGACY_IDENTITY_PROFILE = "legacy-unversioned-v0";

const INITIAL_DISPOSITIONS = new Set([
  "PENDING",
  "REJECTED",
  "QUARANTINED"
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  PENDING: new Set(["ACCEPTED", "REJECTED", "QUARANTINED"]),
  QUARANTINED: new Set(["PENDING", "REJECTED"]),
  ACCEPTED: new Set(),
  REJECTED: new Set(),
  SUPERSEDED: new Set()
});

const TRANSITION_REQUIRED_FIELDS = [
  "transition_id",
  "submission_id",
  "event_id",
  "from_disposition",
  "to_disposition",
  "actor_ref",
  "authorization_evidence_ref",
  "reason",
  "occurred_at"
];

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }

  for (const child of Object.values(value)) {
    deepFreeze(child);
  }

  return Object.freeze(value);
}

function immutableSnapshot(value) {
  return deepFreeze(structuredClone(value));
}

function normalizeScope(scope) {
  assertTrustedLedgerScope(scope);

  return Object.freeze({
    tenant_id: scope.tenant_id,
    record_scope: scope.record_scope,
    record_owner_institution_id:
      scope.record_scope === EVENT_LEDGER_RECORD_SCOPE.INSTITUTION
        ? scope.record_owner_institution_id
        : null,
    platform_system_scope:
      scope.record_scope === EVENT_LEDGER_RECORD_SCOPE.PLATFORM_SYSTEM
        ? scope.platform_system_scope
        : null
  });
}

function scopeKey(scope) {
  return JSON.stringify([
    scope.tenant_id,
    scope.record_scope,
    scope.record_owner_institution_id,
    scope.platform_system_scope
  ]);
}

function identityKey(tenantId, eventId) {
  return JSON.stringify([tenantId, eventId]);
}

function sameScope(left, right) {
  return (
    left.tenant_id === right.tenant_id &&
    left.record_scope === right.record_scope &&
    left.record_owner_institution_id === right.record_owner_institution_id &&
    left.platform_system_scope === right.platform_system_scope
  );
}

function validateEventAgainstScope(event, scope) {
  if (event.tenant_id !== scope.tenant_id) {
    throw new Error("Event tenant_id does not match trusted ledger scope.");
  }

  if (event.record_scope !== scope.record_scope) {
    throw new Error("Event record_scope does not match trusted ledger scope.");
  }

  if (
    (event.record_owner_institution_id ?? null) !==
    scope.record_owner_institution_id
  ) {
    throw new Error(
      "Event record owner does not match trusted ledger scope."
    );
  }

  if (
    (event.platform_system_scope ?? null) !==
    scope.platform_system_scope
  ) {
    throw new Error(
      "Event platform-system scope does not match trusted ledger scope."
    );
  }
}

function validateSubmission(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Submission must be an object.");
  }

  if (
    typeof input.submission_id !== "string" ||
    input.submission_id.trim().length === 0
  ) {
    throw new TypeError("Submission requires a non-empty submission_id.");
  }

  if (
    input.event === null ||
    typeof input.event !== "object" ||
    Array.isArray(input.event)
  ) {
    throw new TypeError("Submission requires an event object.");
  }

  if (
    typeof input.event.event_id !== "string" ||
    input.event.event_id.trim().length === 0
  ) {
    throw new TypeError("Event requires a non-empty event_id.");
  }

  if (typeof input.canonical_content !== "string") {
    throw new TypeError("Submission requires canonical_content as a string.");
  }

  const identityProfile = input.identity_profile ?? LEGACY_IDENTITY_PROFILE;
  if (typeof identityProfile !== "string" || !IDENTITY_PROFILES.has(identityProfile)) {
    throw new TypeError("Submission contains an unsupported identity_profile.");
  }

  if (!INITIAL_DISPOSITIONS.has(input.disposition)) {
    throw new TypeError(
      "Initial disposition must be PENDING, REJECTED, or QUARANTINED."
    );
  }

  return true;
}

function validateTransition(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Disposition transition must be an object.");
  }

  for (const field of TRANSITION_REQUIRED_FIELDS) {
    if (typeof input[field] !== "string" || input[field].trim().length === 0) {
      throw new TypeError(
        "Disposition transition requires a non-empty " + field + "."
      );
    }
  }

  if (
    !Object.hasOwn(ALLOWED_TRANSITIONS, input.from_disposition) ||
    !Object.hasOwn(ALLOWED_TRANSITIONS, input.to_disposition)
  ) {
    throw new TypeError("Disposition transition contains an unknown state.");
  }

  if (input.from_disposition === input.to_disposition) {
    throw new Error("Disposition transition must change the current state.");
  }

  if (
    !ALLOWED_TRANSITIONS[input.from_disposition].has(input.to_disposition)
  ) {
    throw new Error(
      "Illegal disposition transition: " +
      input.from_disposition +
      " -> " +
      input.to_disposition +
      "."
    );
  }

  return true;
}

/**
 * Creates a process-local in-memory reference adapter.
 *
 * Event identity is tenant-scoped. Submission reads and lifecycle operations
 * are additionally restricted to the trusted record-owner or platform scope.
 *
 * Identity comparison and insertion are synchronous within each operation.
 * Submissions and disposition transitions are stored separately and remain
 * immutable. An integrity conflict blocks acceptance for the affected
 * tenant-scoped event identity.
 *
 * This adapter structurally validates fenced submission evidence, but it
 * does not provide transactional authority-revision freshness or
 * cross-process concurrency guarantees; those guarantees belong to the
 * SQLite implementation.
 *
 * This adapter also does not provide durable persistence, cryptographic
 * canonicalization, authentication, or authorization.
 */
function validateFencedSubmissionEvidence(
  input,
  scope,
  evidence,
  trustedResourceRef
) {
  if (
    evidence === null ||
    typeof evidence !== "object" ||
    Array.isArray(evidence)
  ) {
    throw new TypeError("Authorization evidence is required.");
  }

  if (evidence.evidence_schema_version !== "0.5.0") {
    throw new Error("Event submission requires authorization evidence schema v0.5.0.");
  }

  if (
    evidence.outcome !== "PERMIT" ||
    evidence.action !== "event.submission.create" ||
    evidence.tenant_scope !== scope.tenant_id ||
    evidence.actor_ref !== input.event.actor_ref ||
    typeof trustedResourceRef !== "string" ||
    !trustedResourceRef.trim() ||
    evidence.resource_ref !== trustedResourceRef ||
    evidence.authority_revision?.tenant_id !== scope.tenant_id ||
    !Number.isSafeInteger(evidence.authority_revision?.revision) ||
    evidence.authority_revision.revision <= 0
  ) {
    throw new Error("Event submission authorization evidence is invalid.");
  }
}

export function createInMemoryEventLedgerRepository() {
  const identities = new Map();
  const submissions = new Map();
  const submissionsByIdentity = new Map();
  const currentDispositions = new Map();
  const dispositionHistory = new Map();
  const transitionIds = new Set();

  function getScopedSubmission(submissionId, scope) {
    const record = submissions.get(submissionId);

    if (record === undefined || !sameScope(record.trusted_scope, scope)) {
      return undefined;
    }

    return record;
  }

  const repository = {
    async appendFencedSubmission(
      input,
      trustedScope,
      decisionEvidence,
      trustedResourceRef
    ) {
      validateSubmission(input);

      const scope = normalizeScope(trustedScope);

      validateFencedSubmissionEvidence(
        input,
        scope,
        decisionEvidence,
        trustedResourceRef
      );

      return repository.appendSubmission(input, scope);
    },

    async appendSubmission(input, trustedScope) {
      validateSubmission(input);

      const scope = normalizeScope(trustedScope);
      validateEventAgainstScope(input.event, scope);

      if (submissions.has(input.submission_id)) {
        throw new Error("Submission identity already exists.");
      }

      const eventId = input.event.event_id;
      const identityProfile = input.identity_profile ?? LEGACY_IDENTITY_PROFILE;
      const key = identityKey(scope.tenant_id, eventId);
      const existingIdentity = identities.get(key);

      let identityResult;

      if (existingIdentity === undefined) {
        identityResult = EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN;

        identities.set(key, {
          tenant_id: scope.tenant_id,
          event_id: eventId,
          record_scope: scope.record_scope,
          record_owner_institution_id: scope.record_owner_institution_id,
          platform_system_scope: scope.platform_system_scope,
          identity_profile: identityProfile,
          canonical_content: input.canonical_content,
          first_submission_id: input.submission_id,
          integrity_conflict_detected: false
        });
      } else {
        const sameOwnershipScope =
          existingIdentity.record_scope === scope.record_scope &&
          existingIdentity.record_owner_institution_id ===
            scope.record_owner_institution_id &&
          existingIdentity.platform_system_scope ===
            scope.platform_system_scope;

        if (
          sameOwnershipScope &&
          existingIdentity.identity_profile === identityProfile &&
          existingIdentity.canonical_content === input.canonical_content
        ) {
          identityResult = EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE;
        } else {
          identityResult = EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT;
          existingIdentity.integrity_conflict_detected = true;
        }
      }

      const effectiveDisposition =
        input.disposition === "REJECTED"
          ? "REJECTED"
          : identityResult === EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
            ? input.disposition
            : "QUARANTINED";

      const record = immutableSnapshot({
        submission_id: input.submission_id,
        event_id: eventId,
        event: input.event,
        identity_profile: identityProfile,
        canonical_content: input.canonical_content,
        disposition: effectiveDisposition,
        identity_result: identityResult,
        received_at: input.received_at ?? null,
        trusted_scope: scope
      });

      submissions.set(input.submission_id, record);
      currentDispositions.set(input.submission_id, effectiveDisposition);
      dispositionHistory.set(input.submission_id, []);

      const eventSubmissions = submissionsByIdentity.get(key) ?? [];
      eventSubmissions.push(input.submission_id);
      submissionsByIdentity.set(key, eventSubmissions);

      return immutableSnapshot({
        ...record,
        trusted_scope: undefined
      });
    },

    async getEventIdentity(eventId, trustedScope) {
      if (typeof eventId !== "string" || eventId.trim().length === 0) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = normalizeScope(trustedScope);
      const identity = identities.get(identityKey(scope.tenant_id, eventId));

      if (
        identity === undefined ||
        identity.record_scope !== scope.record_scope ||
        identity.record_owner_institution_id !==
          scope.record_owner_institution_id ||
        identity.platform_system_scope !== scope.platform_system_scope
      ) {
        return null;
      }

      return immutableSnapshot(identity);
    },

    async getSubmissionsByEventId(eventId, trustedScope) {
      if (typeof eventId !== "string" || eventId.trim().length === 0) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = normalizeScope(trustedScope);
      const key = identityKey(scope.tenant_id, eventId);
      const submissionIds = submissionsByIdentity.get(key) ?? [];

      return Object.freeze(
        submissionIds
          .map((submissionId) => getScopedSubmission(submissionId, scope))
          .filter((record) => record !== undefined)
          .map((record) =>
            immutableSnapshot({
              ...record,
              trusted_scope: undefined
            })
          )
      );
    },

    async getEligibleAcceptedSubmissionsByEventId(eventId, trustedScope) {
      if (typeof eventId !== "string" || eventId.trim().length === 0) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = normalizeScope(trustedScope);
      const key = identityKey(scope.tenant_id, eventId);
      const identity = identities.get(key);

      if (
        identity === undefined ||
        identity.integrity_conflict_detected === true
      ) {
        return Object.freeze([]);
      }

      const submissionIds = submissionsByIdentity.get(key) ?? [];

      const eligible = submissionIds
        .filter((submissionId) => {
          const record = getScopedSubmission(submissionId, scope);

          return (
            record !== undefined &&
            record.identity_result === EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN &&
            currentDispositions.get(submissionId) === "ACCEPTED"
          );
        })
        .map((submissionId) => {
          const record = getScopedSubmission(submissionId, scope);

          return immutableSnapshot({
            ...record,
            trusted_scope: undefined,
            current_disposition: currentDispositions.get(submissionId)
          });
        });

      return Object.freeze(eligible);
    },

    async appendDispositionTransition(input, trustedScope) {
      validateTransition(input);

      const scope = normalizeScope(trustedScope);

      if (transitionIds.has(input.transition_id)) {
        throw new Error("Disposition transition identity already exists.");
      }

      const submission = getScopedSubmission(input.submission_id, scope);

      if (submission === undefined) {
        throw new Error(
          "Disposition transition references an unknown or out-of-scope submission."
        );
      }

      if (submission.event_id !== input.event_id) {
        throw new Error(
          "Disposition transition event_id does not match submission."
        );
      }

      const currentDisposition = currentDispositions.get(input.submission_id);

      if (currentDisposition !== input.from_disposition) {
        throw new Error(
          "Stale disposition transition: expected current disposition " +
          currentDisposition +
          ", received " +
          input.from_disposition +
          "."
        );
      }

      if (input.to_disposition === "ACCEPTED") {
        const key = identityKey(scope.tenant_id, submission.event_id);
        const identity = identities.get(key);

        if (
          submission.identity_result !==
          EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
        ) {
          throw new Error(
            "Duplicate or conflicting event submissions cannot independently be accepted."
          );
        }

        if (identity?.integrity_conflict_detected === true) {
          throw new Error(
            "Event identity has an integrity conflict; acceptance is blocked."
          );
        }
      }

      const transition = immutableSnapshot(input);
      const history = dispositionHistory.get(input.submission_id);

      history.push(transition);
      transitionIds.add(input.transition_id);
      currentDispositions.set(input.submission_id, input.to_disposition);

      return immutableSnapshot(transition);
    },

    async getDispositionHistory(submissionId, trustedScope) {
      if (typeof submissionId !== "string" || submissionId.trim().length === 0) {
        throw new TypeError("submissionId must be a non-empty string.");
      }

      const scope = normalizeScope(trustedScope);
      const submission = getScopedSubmission(submissionId, scope);

      if (submission === undefined) {
        return Object.freeze([]);
      }

      const history = dispositionHistory.get(submissionId) ?? [];

      return Object.freeze(
        history.map((transition) => immutableSnapshot(transition))
      );
    }
  };

  return markTestFixture(assertEventLedgerRepository(repository), "in_memory_event_ledger_repository");
}
