import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";
import { createImmutableSnapshot } from "../security/immutable-snapshot.mjs";

import { DatabaseSync } from "node:sqlite";
import {
  EVENT_LEDGER_REPOSITORY_RESULT,
  EVENT_LEDGER_RECORD_SCOPE,
  assertEventLedgerRepository,
  assertTrustedLedgerScope
} from "./event-ledger-repository.mjs";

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

const SUPPORTED_AUTHORIZATION_EVIDENCE_SCHEMA_VERSIONS = Object.freeze([
  "0.4.0",
  "0.5.0"
]);
const DISPOSITION_TRANSITION_ACTION = "event.disposition.transition";

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }

  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

function immutableSnapshot(value) {
  return deepFreeze(structuredClone(value));
}

function validateSubmission(input) {
  if (!isObject(input)) {
    throw new TypeError("Submission must be an object.");
  }

  if (!nonEmpty(input.submission_id)) {
    throw new TypeError("Submission requires a non-empty submission_id.");
  }

  if (!isObject(input.event)) {
    throw new TypeError("Submission requires an event object.");
  }

  if (!nonEmpty(input.event.event_id)) {
    throw new TypeError("Event requires a non-empty event_id.");
  }

  if (typeof input.canonical_content !== "string") {
    throw new TypeError("Submission requires canonical_content as a string.");
  }

  if (!INITIAL_DISPOSITIONS.has(input.disposition)) {
    throw new TypeError(
      "Initial disposition must be PENDING, REJECTED, or QUARANTINED."
    );
  }
}

function validateTransition(input) {
  if (!isObject(input)) {
    throw new TypeError("Disposition transition must be an object.");
  }

  for (const field of TRANSITION_REQUIRED_FIELDS) {
    if (!nonEmpty(input[field])) {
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

  if (!ALLOWED_TRANSITIONS[input.from_disposition].has(input.to_disposition)) {
    throw new Error(
      "Illegal disposition transition: " +
      input.from_disposition + " -> " + input.to_disposition + "."
    );
  }
}

function validateDispositionAuthorizationEvidence(
  input,
  scope,
  decisionEvidence
) {
  if (!isObject(decisionEvidence)) {
    throw new TypeError(
      "Disposition transition requires authorization decision evidence."
    );
  }

  if (
    !SUPPORTED_AUTHORIZATION_EVIDENCE_SCHEMA_VERSIONS.includes(decisionEvidence.evidence_schema_version)
  ) {
    throw new Error(
      "Disposition transition requires authorization evidence schema v0.4.0."
    );
  }

  if (decisionEvidence.outcome !== "PERMIT") {
    throw new Error(
      "Disposition transition requires a PERMIT authorization decision."
    );
  }

  if (decisionEvidence.action !== DISPOSITION_TRANSITION_ACTION) {
    throw new Error(
      "Authorization evidence action does not match the disposition transition."
    );
  }

  // PDP v0.4.0 defines tenant_scope as a string, not an object.
  if (decisionEvidence.tenant_scope !== scope.tenant_id) {
    throw new Error(
      "Authorization evidence tenant does not match trusted ledger scope."
    );
  }

  if (decisionEvidence.actor_ref !== input.actor_ref) {
    throw new Error(
      "Authorization evidence actor does not match the disposition transition."
    );
  }

  // The lifecycle resource is the submission being transitioned.
  if (decisionEvidence.resource_ref !== input.submission_id) {
    throw new Error(
      "Authorization evidence resource does not match the disposition submission."
    );
  }

  const references = decisionEvidence.evidence_references;

  if (
    !Array.isArray(references) ||
    !references.includes(input.authorization_evidence_ref)
  ) {
    throw new Error(
      "Authorization evidence does not contain the supplied evidence reference."
    );
  }

  const revision = decisionEvidence.authority_revision;

  if (
    !isObject(revision) ||
    revision.tenant_id !== scope.tenant_id ||
    !Number.isSafeInteger(revision.revision) ||
    revision.revision <= 0
  ) {
    throw new Error(
      "Authorization evidence contains an invalid tenant authority revision."
    );
  }

  const binding = decisionEvidence.operation_binding;

  if (!isObject(binding)) {
    throw new Error(
      "Authorization evidence requires a disposition operation binding."
    );
  }

  const expectedBinding = {
    type: "event_disposition_transition",
    transition_id: input.transition_id,
    submission_id: input.submission_id,
    event_id: input.event_id,
    from_disposition: input.from_disposition,
    to_disposition: input.to_disposition,
    reason: input.reason
  };

  for (const [key, expectedValue] of Object.entries(expectedBinding)) {
    if (
      typeof binding[key] !== "string" ||
      binding[key].trim().length === 0 ||
      binding[key] !== expectedValue
    ) {
      throw new Error(
        "Authorization evidence operation binding mismatch: " + key + "."
      );
    }
  }

  return Object.freeze({
    tenant_id: revision.tenant_id,
    revision: revision.revision
  });
}

function validateSubmissionAuthorizationEvidence(
  input,
  scope,
  decisionEvidence,
  trustedResourceRef
) {
  if (!isObject(decisionEvidence)) {
    throw new TypeError(
      "Event submission requires authorization decision evidence."
    );
  }

  if (decisionEvidence.evidence_schema_version !== "0.5.0") {
    throw new Error(
      "Event submission requires authorization evidence schema v0.5.0."
    );
  }

  if (decisionEvidence.outcome !== "PERMIT") {
    throw new Error(
      "Event submission requires a PERMIT authorization decision."
    );
  }

  if (decisionEvidence.action !== "event.submission.create") {
    throw new Error(
      "Authorization evidence action does not match event submission."
    );
  }

  if (decisionEvidence.tenant_scope !== scope.tenant_id) {
    throw new Error(
      "Authorization evidence tenant does not match trusted ledger scope."
    );
  }

  if (
    !nonEmpty(input.event.actor_ref) ||
    decisionEvidence.actor_ref !== input.event.actor_ref
  ) {
    throw new Error(
      "Authorization evidence actor does not match the submitted event."
    );
  }

  if (
    !nonEmpty(trustedResourceRef) ||
    decisionEvidence.resource_ref !== trustedResourceRef
  ) {
    throw new Error(
      "Authorization evidence resource does not match the trusted submission resource."
    );
  }

  const revision = decisionEvidence.authority_revision;

  if (
    !isObject(revision) ||
    revision.tenant_id !== scope.tenant_id ||
    !Number.isSafeInteger(revision.revision) ||
    revision.revision <= 0
  ) {
    throw new Error(
      "Authorization evidence contains an invalid tenant authority revision."
    );
  }

  return Object.freeze({
    tenant_id: revision.tenant_id,
    revision: revision.revision
  });
}

function validateEventAgainstScope(event, scope) {
  if (event.tenant_id !== scope.tenant_id) {
    throw new Error("Event tenant_id does not match trusted tenant scope.");
  }

  if (event.record_scope !== scope.record_scope) {
    throw new Error("Event record_scope does not match trusted scope.");
  }

  if (scope.record_scope === EVENT_LEDGER_RECORD_SCOPE.INSTITUTION) {
    if (
      event.record_owner_institution_id !==
      scope.record_owner_institution_id
    ) {
      throw new Error(
        "Event record owner does not match trusted institutional scope."
      );
    }
  } else if (event.platform_system_scope !== scope.platform_system_scope) {
    throw new Error("Event platform scope does not match trusted scope.");
  }
}

function scopeValues(scope) {
  return [
    scope.tenant_id,
    scope.record_scope,
    scope.record_owner_institution_id ?? null,
    scope.platform_system_scope ?? null
  ];
}

function scopePredicate(alias = "") {
  const prefix = alias ? alias + "." : "";

  return [
    prefix + "tenant_id = ?",
    prefix + "record_scope = ?",
    prefix + "record_owner_institution_id IS ?",
    prefix + "platform_system_scope IS ?"
  ].join(" AND ");
}

const REQUIRED_SCHEMA = Object.freeze({
  tables: Object.freeze({
    event_identities: Object.freeze([
      "tenant_id",
      "event_id",
      "record_scope",
      "record_owner_institution_id",
      "platform_system_scope",
      "identity_profile",
      "canonical_content",
      "first_submission_id",
      "integrity_conflict_detected"
    ]),

    event_submissions: Object.freeze([
      "submission_id",
      "tenant_id",
      "event_id",
      "record_scope",
      "record_owner_institution_id",
      "platform_system_scope",
      "event_json",
      "identity_profile",
      "canonical_content",
      "disposition",
      "identity_result",
      "received_at"
    ]),

    event_disposition_transitions: Object.freeze([
      "transition_id",
      "submission_id",
      "tenant_id",
      "event_id",
      "record_scope",
      "record_owner_institution_id",
      "platform_system_scope",
      "from_disposition",
      "to_disposition",
      "actor_ref",
      "authorization_evidence_ref",
      "reason",
      "occurred_at"
    ]),

    tenant_authority_revisions: Object.freeze([
      "tenant_id",
      "revision"
    ])
  }),

  indexes: Object.freeze({
    event_submissions_scope_event_idx: "event_submissions",
    event_transitions_submission_idx: "event_disposition_transitions"
  }),

  triggers: Object.freeze({
    event_submissions_no_update: "event_submissions",
    event_submissions_no_delete: "event_submissions",
    event_transitions_no_update: "event_disposition_transitions",
    event_transitions_no_delete: "event_disposition_transitions",
    event_identities_protect_baseline: "event_identities",
    event_identities_no_delete: "event_identities",
    event_transitions_scope_matches_submission:
      "event_disposition_transitions"
  })
});

function assertSchemaObjects(database, type, required) {
  for (const [name, table] of Object.entries(required)) {
    const actual = database.prepare(
      "SELECT name, tbl_name FROM sqlite_master WHERE type = ? AND name = ?"
    ).get(type, name);

    if (!actual || actual.tbl_name !== table) {
      throw new Error(
        "Required SQLite " + type + " " + name +
        " is missing or attached to the wrong table. Apply the required database migration."
      );
    }
  }
}

function assertSchemaReady(database) {
  database.exec("PRAGMA foreign_keys = ON");
  database.exec("PRAGMA busy_timeout = 5000");

  for (const [table, requiredColumns] of Object.entries(REQUIRED_SCHEMA.tables)) {
    const exists = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?"
    ).get(table);

    if (!exists) {
      throw new Error(
        "Required SQLite table " + table +
        " is missing. Apply the required database migration."
      );
    }

    const actualColumns = new Set(
      database.prepare("PRAGMA table_info(" + table + ")")
        .all()
        .map((column) => column.name)
    );

    const missing = requiredColumns.filter(
      (column) => !actualColumns.has(column)
    );

    if (missing.length > 0) {
      throw new Error(
        "SQLite table " + table + " is missing required columns: " +
        missing.join(", ") +
        ". An explicit data-preserving migration is required."
      );
    }
  }

  assertSchemaObjects(database, "index", REQUIRED_SCHEMA.indexes);
  assertSchemaObjects(database, "trigger", REQUIRED_SCHEMA.triggers);
}

function parseSubmission(row) {
  return {
    submission_id: row.submission_id,
    event_id: row.event_id,
    event: JSON.parse(row.event_json),
    identity_profile: row.identity_profile,
    canonical_content: row.canonical_content,
    disposition: row.disposition,
    identity_result: row.identity_result,
    received_at: row.received_at
  };
}

function parseIdentity(row) {
  if (row === undefined) return null;

  return {
    tenant_id: row.tenant_id,
    event_id: row.event_id,
    record_scope: row.record_scope,
    record_owner_institution_id: row.record_owner_institution_id,
    platform_system_scope: row.platform_system_scope,
    identity_profile: row.identity_profile,
    canonical_content: row.canonical_content,
    first_submission_id: row.first_submission_id,
    integrity_conflict_detected: row.integrity_conflict_detected === 1
  };
}

/**
 * Durable, single-database SQLite reference adapter.
 *
 * Every operation requires a separately resolved trusted scope. Scope
 * validation here checks consistency; it does not authenticate the caller,
 * establish institutional authority, or authorize cross-institution access.
 *
 * Canonicalization and authorization remain outside this repository.
 *
 * Disposition transitions additionally require v0.4.0 authorization evidence.
 * Its tenant authority revision is checked inside the same BEGIN IMMEDIATE
 * transaction that persists the transition. This serializes the revision
 * check with authority-revision mutations on the shared SQLite database.
 */
export function createSqliteEventLedgerRepository(databaseOrPath) {
  const ownsDatabase = typeof databaseOrPath === "string";

  if (ownsDatabase && databaseOrPath.length === 0) {
    throw new TypeError("databasePath must be a non-empty string.");
  }

  const database = ownsDatabase
    ? new DatabaseSync(databaseOrPath)
    : databaseOrPath;

  if (
    database === null ||
    typeof database !== "object" ||
    typeof database.prepare !== "function" ||
    typeof database.exec !== "function"
  ) {
    throw new TypeError(
      "A database path or ready SQLite database connection is required."
    );
  }

  try {
    assertSchemaReady(database);
  } catch (error) {
    if (ownsDatabase) {
      database.close();
    }
    throw error;
  }

  let closed = false;

  function assertOpen() {
    if (closed) {
      throw new Error("SQLite event ledger repository is closed.");
    }
  }

  function resolveScope(trustedScope) {
    return assertTrustedLedgerScope(trustedScope);
  }

  function transaction(operation) {
    assertOpen();
    database.exec("BEGIN IMMEDIATE");

    try {
      const result = operation();
      database.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        database.exec("ROLLBACK");
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          "Transaction failed and rollback also failed.",
          { cause: error }
        );
      }

      throw error;
    }
  }

  function assertCurrentAuthorityRevision(expectedRevision) {
    const current = database.prepare(`
      SELECT tenant_id, revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get(expectedRevision.tenant_id);

    if (current === undefined) {
      throw new Error(
        "Tenant authority revision is missing; authority-fenced operation is rejected."
      );
    }

    if (
      current.tenant_id !== expectedRevision.tenant_id ||
      !Number.isSafeInteger(current.revision) ||
      current.revision <= 0
    ) {
      throw new Error(
        "Stored tenant authority revision is invalid; authority-fenced operation is rejected."
      );
    }

    if (current.revision !== expectedRevision.revision) {
      throw new Error(
        "Stale authorization evidence: tenant authority revision changed from " +
        expectedRevision.revision + " to " + current.revision + "."
      );
    }
  }

  // Identity detection is tenant-wide. It must not include institutional
  // ownership, because a changed owner is itself a possible integrity conflict.
  function tenantIdentity(eventId, tenantId) {
    return database.prepare(
      "SELECT * FROM event_identities WHERE tenant_id = ? AND event_id = ?"
    ).get(tenantId, eventId);
  }

  // Identity visibility remains restricted to the complete trusted scope.
  function scopedIdentity(eventId, scope) {
    return database.prepare(
      "SELECT * FROM event_identities WHERE event_id = ? AND " +
      scopePredicate()
    ).get(eventId, ...scopeValues(scope));
  }

  function scopedSubmission(submissionId, scope) {
    return database.prepare(
      "SELECT * FROM event_submissions WHERE submission_id = ? AND " +
      scopePredicate()
    ).get(submissionId, ...scopeValues(scope));
  }

  function appendSubmissionWithinTransaction(input, scope) {
    const existingSubmission = database.prepare(
      "SELECT submission_id FROM event_submissions WHERE submission_id = ?"
    ).get(input.submission_id);

    if (existingSubmission !== undefined) {
      throw new Error("Submission identity already exists.");
    }

    const eventId = input.event.event_id;
    const identityProfile =
      input.identity_profile ?? "legacy-unversioned-v0";

    if (
      ![
        "legacy-unversioned-v0",
        "uep-event-identity-jcs-v1"
      ].includes(identityProfile)
    ) {
      throw new TypeError(
        "Submission contains an unsupported identity_profile."
      );
    }

    const existingIdentity = tenantIdentity(eventId, scope.tenant_id);
    let identityResult;

    if (existingIdentity === undefined) {
      identityResult = EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN;

      database.prepare(`
        INSERT INTO event_identities (
          tenant_id,
          event_id,
          record_scope,
          record_owner_institution_id,
          platform_system_scope,
          identity_profile,
          canonical_content,
          first_submission_id,
          integrity_conflict_detected
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        scope.tenant_id,
        eventId,
        scope.record_scope,
        scope.record_owner_institution_id ?? null,
        scope.platform_system_scope ?? null,
        identityProfile,
        input.canonical_content,
        input.submission_id
      );
    } else {
      const sameOwnershipScope =
        existingIdentity.record_scope === scope.record_scope &&
        existingIdentity.record_owner_institution_id ===
          (scope.record_owner_institution_id ?? null) &&
        existingIdentity.platform_system_scope ===
          (scope.platform_system_scope ?? null);

      if (
        sameOwnershipScope &&
        existingIdentity.identity_profile === identityProfile &&
        existingIdentity.canonical_content === input.canonical_content
      ) {
        identityResult = EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE;
      } else {
        identityResult =
          EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT;

        database.prepare(`
          UPDATE event_identities
          SET integrity_conflict_detected = 1
          WHERE tenant_id = ? AND event_id = ?
        `).run(scope.tenant_id, eventId);
      }
    }

    const effectiveDisposition =
      input.disposition === "REJECTED"
        ? "REJECTED"
        : identityResult === EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
          ? input.disposition
          : "QUARANTINED";

    const record = {
      submission_id: input.submission_id,
      event_id: eventId,
      event: input.event,
      identity_profile: identityProfile,
      canonical_content: input.canonical_content,
      disposition: effectiveDisposition,
      identity_result: identityResult,
      received_at: input.received_at ?? null
    };

    database.prepare(`
      INSERT INTO event_submissions (
        submission_id,
        tenant_id,
        event_id,
        record_scope,
        record_owner_institution_id,
        platform_system_scope,
        event_json,
        identity_profile,
        canonical_content,
        disposition,
        identity_result,
        received_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      record.submission_id,
      scope.tenant_id,
      record.event_id,
      scope.record_scope,
      scope.record_owner_institution_id ?? null,
      scope.platform_system_scope ?? null,
      JSON.stringify(record.event),
      record.identity_profile,
      record.canonical_content,
      record.disposition,
      record.identity_result,
      record.received_at
    );

    return immutableSnapshot(record);
  }

  const repository = {
    async appendSubmission(input, trustedScope) {
      assertOpen();
      validateSubmission(input);

      const scope = resolveScope(trustedScope);
      validateEventAgainstScope(input.event, scope);

      return transaction(() =>
        appendSubmissionWithinTransaction(input, scope)
      );
    },

    async appendFencedSubmission(
      input,
      trustedScope,
      decisionEvidence,
      trustedResourceRef
    ) {
      assertOpen();
      if (input !== undefined) {
        input = createImmutableSnapshot(input);
      }
      if (trustedScope !== undefined) {
        trustedScope = createImmutableSnapshot(trustedScope);
      }
      if (decisionEvidence !== undefined) {
        decisionEvidence = createImmutableSnapshot(decisionEvidence);
      }
      validateSubmission(input);

      const scope = resolveScope(trustedScope);
      validateEventAgainstScope(input.event, scope);

      const expectedRevision =
        validateSubmissionAuthorizationEvidence(
          input,
          scope,
          decisionEvidence,
          trustedResourceRef
        );

      return transaction(() => {
        // This must remain the first database operation inside BEGIN IMMEDIATE.
        // It serializes the authority check with writes using this database.
        assertCurrentAuthorityRevision(expectedRevision);

        return appendSubmissionWithinTransaction(input, scope);
      });
    },

    async getEventIdentity(eventId, trustedScope) {
      assertOpen();

      if (typeof eventId !== "string" || !eventId) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = resolveScope(trustedScope);

      return immutableSnapshot(
        parseIdentity(scopedIdentity(eventId, scope))
      );
    },

    async getSubmissionsByEventId(eventId, trustedScope) {
      assertOpen();

      if (typeof eventId !== "string" || !eventId) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = resolveScope(trustedScope);

      const rows = database.prepare(`
        SELECT *
        FROM event_submissions
        WHERE event_id = ? AND ${scopePredicate()}
        ORDER BY rowid
      `).all(eventId, ...scopeValues(scope));

      return Object.freeze(
        rows.map((row) => immutableSnapshot(parseSubmission(row)))
      );
    },

    async getEligibleAcceptedSubmissionsByEventId(eventId, trustedScope) {
      assertOpen();

      if (typeof eventId !== "string" || !eventId) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = resolveScope(trustedScope);

      const rows = database.prepare(`
        SELECT
          s.*,
          COALESCE(
            (
              SELECT t.to_disposition
              FROM event_disposition_transitions t
              WHERE t.submission_id = s.submission_id
              ORDER BY t.rowid DESC
              LIMIT 1
            ),
            s.disposition
          ) AS current_disposition
        FROM event_submissions s
        INNER JOIN event_identities i
          ON i.tenant_id = s.tenant_id
          AND i.event_id = s.event_id
        WHERE s.event_id = ?
          AND ${scopePredicate("s")}
          AND i.integrity_conflict_detected = 0
          AND COALESCE(
            (
              SELECT t.to_disposition
              FROM event_disposition_transitions t
              WHERE t.submission_id = s.submission_id
              ORDER BY t.rowid DESC
              LIMIT 1
            ),
            s.disposition
          ) = 'ACCEPTED'
        ORDER BY s.rowid
      `).all(eventId, ...scopeValues(scope));

      return Object.freeze(
        rows.map((row) => immutableSnapshot({
          ...parseSubmission(row),
          current_disposition: row.current_disposition
        }))
      );
    },

    async appendDispositionTransition(
      input,
      trustedScope,
      decisionEvidence
    ) {
      assertOpen();
      validateTransition(input);

      const scope = resolveScope(trustedScope);

      // Validate the immutable decision evidence before opening the
      // persistence transaction. The mutable authority revision itself
      // is checked again inside the transaction below.
      const expectedRevision =
        validateDispositionAuthorizationEvidence(
          input,
          scope,
          decisionEvidence
        );

      return transaction(() => {
        // This read is deliberately inside BEGIN IMMEDIATE. Authority
        // mutation writers using this same SQLite database cannot commit
        // a revision change between this comparison and our transition
        // insert.
        assertCurrentAuthorityRevision(expectedRevision);

        const existingTransition = database.prepare(
          "SELECT transition_id FROM event_disposition_transitions " +
          "WHERE transition_id = ?"
        ).get(input.transition_id);

        if (existingTransition !== undefined) {
          throw new Error(
            "Disposition transition identity already exists."
          );
        }

        const submission = scopedSubmission(input.submission_id, scope);

        if (submission === undefined) {
          throw new Error(
            "Disposition transition references an unknown submission."
          );
        }

        if (submission.event_id !== input.event_id) {
          throw new Error(
            "Disposition transition event_id does not match submission."
          );
        }

        const latestTransition = database.prepare(`
          SELECT to_disposition
          FROM event_disposition_transitions
          WHERE submission_id = ?
          ORDER BY rowid DESC
          LIMIT 1
        `).get(input.submission_id);

        const currentDisposition =
          latestTransition?.to_disposition ?? submission.disposition;

        if (currentDisposition !== input.from_disposition) {
          throw new Error(
            "Stale disposition transition: expected current disposition " +
            currentDisposition + ", received " +
            input.from_disposition + "."
          );
        }

        if (input.to_disposition === "ACCEPTED") {
          const identity = tenantIdentity(
            submission.event_id,
            scope.tenant_id
          );

          if (
            submission.identity_result !==
            EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
          ) {
            throw new Error(
              "Duplicate or conflicting event submissions cannot independently be accepted."
            );
          }

          if (identity?.integrity_conflict_detected === 1) {
            throw new Error(
              "Event identity has an integrity conflict; acceptance is blocked."
            );
          }
        }

        database.prepare(`
          INSERT INTO event_disposition_transitions (
            transition_id,
            submission_id,
            tenant_id,
            event_id,
            record_scope,
            record_owner_institution_id,
            platform_system_scope,
            from_disposition,
            to_disposition,
            actor_ref,
            authorization_evidence_ref,
            reason,
            occurred_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          input.transition_id,
          input.submission_id,
          scope.tenant_id,
          input.event_id,
          scope.record_scope,
          scope.record_owner_institution_id ?? null,
          scope.platform_system_scope ?? null,
          input.from_disposition,
          input.to_disposition,
          input.actor_ref,
          input.authorization_evidence_ref,
          input.reason,
          input.occurred_at
        );

        return immutableSnapshot(input);
      });
    },

    async getDispositionHistory(submissionId, trustedScope) {
      assertOpen();

      if (typeof submissionId !== "string" || !submissionId) {
        throw new TypeError("submissionId must be a non-empty string.");
      }

      const scope = resolveScope(trustedScope);

      const rows = database.prepare(`
        SELECT
          t.transition_id,
          t.submission_id,
          t.event_id,
          t.from_disposition,
          t.to_disposition,
          t.actor_ref,
          t.authorization_evidence_ref,
          t.reason,
          t.occurred_at
        FROM event_disposition_transitions t
        INNER JOIN event_submissions s
          ON s.submission_id = t.submission_id
        WHERE t.submission_id = ?
          AND ${scopePredicate("s")}
        ORDER BY t.rowid
      `).all(submissionId, ...scopeValues(scope));

      return Object.freeze(
        rows.map((row) => immutableSnapshot(row))
      );
    },

    close() {
      if (closed) return;

      if (ownsDatabase) {
        database.close();
      }

      closed = true;
    }
  };

  return registerProductionProvenance(assertEventLedgerRepository(repository), {
    kind: PROVENANCE_KIND.EVENT_LEDGER_REPOSITORY,
    sourceModule: "src/events/sqlite-event-ledger-repository.mjs",
    ownerToken: database
  });
}
