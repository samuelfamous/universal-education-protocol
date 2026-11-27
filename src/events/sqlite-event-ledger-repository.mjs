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
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Submission must be an object.");
  }

  if (typeof input.submission_id !== "string" || !input.submission_id.trim()) {
    throw new TypeError("Submission requires a non-empty submission_id.");
  }

  if (input.event === null || typeof input.event !== "object" ||
      Array.isArray(input.event)) {
    throw new TypeError("Submission requires an event object.");
  }

  if (typeof input.event.event_id !== "string" ||
      !input.event.event_id.trim()) {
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
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Disposition transition must be an object.");
  }

  for (const field of TRANSITION_REQUIRED_FIELDS) {
    if (typeof input[field] !== "string" || !input[field].trim()) {
      throw new TypeError(
        "Disposition transition requires a non-empty " + field + "."
      );
    }
  }

  if (!Object.hasOwn(ALLOWED_TRANSITIONS, input.from_disposition) ||
      !Object.hasOwn(ALLOWED_TRANSITIONS, input.to_disposition)) {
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

function validateEventAgainstScope(event, scope) {
  if (event.tenant_id !== scope.tenant_id) {
    throw new Error("Event tenant_id does not match trusted tenant scope.");
  }

  if (event.record_scope !== scope.record_scope) {
    throw new Error("Event record_scope does not match trusted scope.");
  }

  if (scope.record_scope === EVENT_LEDGER_RECORD_SCOPE.INSTITUTION) {
    if (event.record_owner_institution_id !==
        scope.record_owner_institution_id) {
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

function assertExistingSchemaCompatible(database) {
  const required = {
    event_identities: [
      "tenant_id",
      "event_id",
      "record_scope",
      "record_owner_institution_id",
      "platform_system_scope"
    ],
    event_submissions: [
      "tenant_id",
      "event_id",
      "record_scope",
      "record_owner_institution_id",
      "platform_system_scope"
    ],
    event_disposition_transitions: [
      "tenant_id",
      "event_id",
      "record_scope",
      "record_owner_institution_id",
      "platform_system_scope"
    ]
  };

  for (const [table, columns] of Object.entries(required)) {
    const exists = database.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?"
    ).get(table);

    if (!exists) continue;

    const actual = new Set(
      database.prepare("PRAGMA table_info(" + table + ")")
        .all()
        .map((column) => column.name)
    );

    const missing = columns.filter((column) => !actual.has(column));

    if (missing.length > 0) {
      throw new Error(
        "Existing SQLite table " + table +
        " lacks tenant-scope columns: " + missing.join(", ") +
        ". An explicit data-preserving migration is required."
      );
    }
  }
}

function initializeSchema(database) {
  database.exec("PRAGMA foreign_keys = ON");
  database.exec("PRAGMA busy_timeout = 5000");
  assertExistingSchemaCompatible(database);

  database.exec(`
    CREATE TABLE IF NOT EXISTS event_identities (
      tenant_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      record_scope TEXT NOT NULL,
      record_owner_institution_id TEXT,
      platform_system_scope TEXT,
      canonical_content TEXT NOT NULL,
      first_submission_id TEXT NOT NULL,
      integrity_conflict_detected INTEGER NOT NULL DEFAULT 0
        CHECK (integrity_conflict_detected IN (0, 1)),
      PRIMARY KEY (tenant_id, event_id),
      CHECK (
        (record_scope = 'institution_scoped'
          AND record_owner_institution_id IS NOT NULL
          AND length(trim(record_owner_institution_id)) > 0
          AND platform_system_scope IS NULL)
        OR
        (record_scope = 'platform_system_scoped'
          AND platform_system_scope IS NOT NULL
          AND length(trim(platform_system_scope)) > 0
          AND record_owner_institution_id IS NULL)
      )
    );

    CREATE TABLE IF NOT EXISTS event_submissions (
      submission_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      record_scope TEXT NOT NULL,
      record_owner_institution_id TEXT,
      platform_system_scope TEXT,
      event_json TEXT NOT NULL,
      canonical_content TEXT NOT NULL,
      disposition TEXT NOT NULL,
      identity_result TEXT NOT NULL,
      received_at TEXT,
      FOREIGN KEY (tenant_id, event_id)
        REFERENCES event_identities(tenant_id, event_id),
      CHECK (
        (record_scope = 'institution_scoped'
          AND record_owner_institution_id IS NOT NULL
          AND platform_system_scope IS NULL)
        OR
        (record_scope = 'platform_system_scoped'
          AND platform_system_scope IS NOT NULL
          AND record_owner_institution_id IS NULL)
      )
    );

    CREATE INDEX IF NOT EXISTS event_submissions_scope_event_idx
      ON event_submissions(
        tenant_id, record_scope, record_owner_institution_id,
        platform_system_scope, event_id
      );

    CREATE TABLE IF NOT EXISTS event_disposition_transitions (
      transition_id TEXT PRIMARY KEY,
      submission_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      event_id TEXT NOT NULL,
      record_scope TEXT NOT NULL,
      record_owner_institution_id TEXT,
      platform_system_scope TEXT,
      from_disposition TEXT NOT NULL,
      to_disposition TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      authorization_evidence_ref TEXT NOT NULL,
      reason TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      FOREIGN KEY (submission_id)
        REFERENCES event_submissions(submission_id),
      CHECK (
        (record_scope = 'institution_scoped'
          AND record_owner_institution_id IS NOT NULL
          AND platform_system_scope IS NULL)
        OR
        (record_scope = 'platform_system_scoped'
          AND platform_system_scope IS NOT NULL
          AND record_owner_institution_id IS NULL)
      )
    );

    CREATE INDEX IF NOT EXISTS event_transitions_submission_idx
      ON event_disposition_transitions(submission_id);

    CREATE TRIGGER IF NOT EXISTS event_submissions_no_update
    BEFORE UPDATE ON event_submissions
    BEGIN
      SELECT RAISE(ABORT, 'event submissions are append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS event_submissions_no_delete
    BEFORE DELETE ON event_submissions
    BEGIN
      SELECT RAISE(ABORT, 'event submissions are append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS event_transitions_no_update
    BEFORE UPDATE ON event_disposition_transitions
    BEGIN
      SELECT RAISE(ABORT, 'event disposition transitions are append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS event_transitions_no_delete
    BEFORE DELETE ON event_disposition_transitions
    BEGIN
      SELECT RAISE(ABORT, 'event disposition transitions are append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS event_identities_protect_baseline
    BEFORE UPDATE ON event_identities
    WHEN
      NEW.tenant_id IS NOT OLD.tenant_id OR
      NEW.event_id IS NOT OLD.event_id OR
      NEW.record_scope IS NOT OLD.record_scope OR
      NEW.record_owner_institution_id IS NOT OLD.record_owner_institution_id OR
      NEW.platform_system_scope IS NOT OLD.platform_system_scope OR
      NEW.canonical_content IS NOT OLD.canonical_content OR
      NEW.first_submission_id IS NOT OLD.first_submission_id OR
      (OLD.integrity_conflict_detected = 1 AND
       NEW.integrity_conflict_detected = 0)
    BEGIN
      SELECT RAISE(ABORT, 'event identity baseline is immutable');
    END;

    CREATE TRIGGER IF NOT EXISTS event_identities_no_delete
    BEFORE DELETE ON event_identities
    BEGIN
      SELECT RAISE(ABORT, 'event identities cannot be deleted');
    END;
  `);
}

function parseSubmission(row) {
  return {
    submission_id: row.submission_id,
    event_id: row.event_id,
    event: JSON.parse(row.event_json),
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
 * Commit-time authorization against mutable external policy state requires
 * an appropriate transaction boundary or equivalent fencing mechanism.
 */
export function createSqliteEventLedgerRepository(databasePath) {
  if (typeof databasePath !== "string" || !databasePath) {
    throw new TypeError("databasePath must be a non-empty string.");
  }

  const database = new DatabaseSync(databasePath);
  initializeSchema(database);
  let closed = false;

  function assertOpen() {
    if (closed) throw new Error("SQLite event ledger repository is closed.");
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

  const repository = {
    async appendSubmission(input, trustedScope) {
      assertOpen();
      validateSubmission(input);
      const scope = resolveScope(trustedScope);
      validateEventAgainstScope(input.event, scope);

      return transaction(() => {
        const existingSubmission = database.prepare(
          "SELECT submission_id FROM event_submissions WHERE submission_id = ?"
        ).get(input.submission_id);

        if (existingSubmission !== undefined) {
          throw new Error("Submission identity already exists.");
        }

        const eventId = input.event.event_id;
        const existingIdentity = tenantIdentity(eventId, scope.tenant_id);
        let identityResult;

        if (existingIdentity === undefined) {
          identityResult = EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN;

          database.prepare(`
            INSERT INTO event_identities (
              tenant_id, event_id, record_scope,
              record_owner_institution_id, platform_system_scope,
              canonical_content, first_submission_id,
              integrity_conflict_detected
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
          `).run(
            scope.tenant_id,
            eventId,
            scope.record_scope,
            scope.record_owner_institution_id ?? null,
            scope.platform_system_scope ?? null,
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
            existingIdentity.canonical_content === input.canonical_content
          ) {
            identityResult = EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE;
          } else {
            identityResult = EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT;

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
          canonical_content: input.canonical_content,
          disposition: effectiveDisposition,
          identity_result: identityResult,
          received_at: input.received_at ?? null
        };

        database.prepare(`
          INSERT INTO event_submissions (
            submission_id, tenant_id, event_id, record_scope,
            record_owner_institution_id, platform_system_scope,
            event_json, canonical_content, disposition,
            identity_result, received_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          record.submission_id,
          scope.tenant_id,
          record.event_id,
          scope.record_scope,
          scope.record_owner_institution_id ?? null,
          scope.platform_system_scope ?? null,
          JSON.stringify(record.event),
          record.canonical_content,
          record.disposition,
          record.identity_result,
          record.received_at
        );

        return immutableSnapshot(record);
      });
    },

    async getEventIdentity(eventId, trustedScope) {
      assertOpen();
      if (typeof eventId !== "string" || !eventId) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = resolveScope(trustedScope);
      return immutableSnapshot(parseIdentity(scopedIdentity(eventId, scope)));
    },

    async getSubmissionsByEventId(eventId, trustedScope) {
      assertOpen();
      if (typeof eventId !== "string" || !eventId) {
        throw new TypeError("eventId must be a non-empty string.");
      }

      const scope = resolveScope(trustedScope);
      const rows = database.prepare(`
        SELECT * FROM event_submissions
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
          ON i.tenant_id = s.tenant_id AND i.event_id = s.event_id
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

    async appendDispositionTransition(input, trustedScope) {
      assertOpen();
      validateTransition(input);
      const scope = resolveScope(trustedScope);

      return transaction(() => {
        const existingTransition = database.prepare(
          "SELECT transition_id FROM event_disposition_transitions " +
          "WHERE transition_id = ?"
        ).get(input.transition_id);

        if (existingTransition !== undefined) {
          throw new Error("Disposition transition identity already exists.");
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
            currentDisposition + ", received " + input.from_disposition + "."
          );
        }

        if (input.to_disposition === "ACCEPTED") {
          const identity = tenantIdentity(submission.event_id, scope.tenant_id);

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
            transition_id, submission_id, tenant_id, event_id,
            record_scope, record_owner_institution_id, platform_system_scope,
            from_disposition, to_disposition, actor_ref,
            authorization_evidence_ref, reason, occurred_at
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
          t.transition_id, t.submission_id, t.event_id,
          t.from_disposition, t.to_disposition, t.actor_ref,
          t.authorization_evidence_ref, t.reason, t.occurred_at
        FROM event_disposition_transitions t
        INNER JOIN event_submissions s
          ON s.submission_id = t.submission_id
        WHERE t.submission_id = ? AND ${scopePredicate("s")}
        ORDER BY t.rowid
      `).all(submissionId, ...scopeValues(scope));

      return Object.freeze(
        rows.map((row) => immutableSnapshot(row))
      );
    },

    close() {
      if (closed) return;
      database.close();
      closed = true;
    }
  };

  return assertEventLedgerRepository(repository);
}