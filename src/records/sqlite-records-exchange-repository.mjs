import { DatabaseSync } from "node:sqlite";
import {
  ExchangeConflictError,
  ExchangeNotFoundError,
  InvalidExchangeTransitionError,
  RECORDS_EXCHANGE_STATES,
  validateExchangeRequest
} from "./records-exchange.mjs";

const TRANSITIONS = Object.freeze({
  RECEIVED: ["VALIDATING", "QUARANTINED"],
  VALIDATING: ["VERIFIED", "REJECTED", "QUARANTINED"],
  VERIFIED: ["EVALUATION_PENDING", "QUARANTINED"],
  EVALUATION_PENDING: ["COMPLETED", "REJECTED", "QUARANTINED"],
  COMPLETED: [],
  REJECTED: [],
  QUARANTINED: []
});

const TERMINAL_STATES = Object.freeze(["COMPLETED", "REJECTED", "QUARANTINED"]);

const MIGRATIONS = Object.freeze([
  Object.freeze({
    version: 1,
    name: "create_records_exchange_tables_and_append_only_triggers",
    sql: `
      CREATE TABLE IF NOT EXISTS records_exchanges (
        exchange_seq INTEGER PRIMARY KEY AUTOINCREMENT,
        exchange_id TEXT NOT NULL UNIQUE CHECK (length(trim(exchange_id)) > 0),
        tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
        issuer_institution_id TEXT NOT NULL CHECK (length(trim(issuer_institution_id)) > 0),
        recipient_institution_id TEXT NOT NULL CHECK (length(trim(recipient_institution_id)) > 0),
        record_reference TEXT NOT NULL CHECK (length(trim(record_reference)) > 0 AND length(record_reference) <= 256),
        record_type TEXT NOT NULL CHECK (length(trim(record_type)) > 0),
        purpose TEXT NOT NULL CHECK (length(trim(purpose)) > 0),
        idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0 AND length(idempotency_key) <= 128),
        state TEXT NOT NULL CHECK (state IN ('RECEIVED', 'VALIDATING', 'VERIFIED', 'EVALUATION_PENDING', 'COMPLETED', 'REJECTED', 'QUARANTINED')),
        version INTEGER NOT NULL CHECK (version >= 1),
        created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
        updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
        CHECK (issuer_institution_id <> recipient_institution_id),
        UNIQUE (tenant_id, idempotency_key)
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_records_exchanges_tenant
        ON records_exchanges (tenant_id, exchange_id);

      CREATE TABLE IF NOT EXISTS records_exchange_events (
        event_seq INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT NOT NULL UNIQUE CHECK (length(trim(event_id)) > 0),
        exchange_id TEXT NOT NULL REFERENCES records_exchanges(exchange_id),
        tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
        event_type TEXT NOT NULL CHECK (length(trim(event_type)) > 0),
        from_state TEXT NOT NULL CHECK (from_state IN ('RECEIVED', 'VALIDATING', 'VERIFIED', 'EVALUATION_PENDING', 'COMPLETED', 'REJECTED', 'QUARANTINED')),
        to_state TEXT NOT NULL CHECK (to_state IN ('RECEIVED', 'VALIDATING', 'VERIFIED', 'EVALUATION_PENDING', 'COMPLETED', 'REJECTED', 'QUARANTINED')),
        actor TEXT NOT NULL CHECK (length(trim(actor)) > 0),
        reason TEXT,
        occurred_at TEXT NOT NULL CHECK (length(trim(occurred_at)) > 0),
        version INTEGER,
        details_json TEXT
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_records_exchange_events_exchange
        ON records_exchange_events (tenant_id, exchange_id, event_seq);

      CREATE TRIGGER IF NOT EXISTS trg_records_exchange_events_no_update
      BEFORE UPDATE ON records_exchange_events
      BEGIN
        SELECT RAISE(ABORT, 'records_exchange_events is append-only: updates are forbidden');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_exchange_events_no_delete
      BEFORE DELETE ON records_exchange_events
      BEGIN
        SELECT RAISE(ABORT, 'records_exchange_events is append-only: deletes are forbidden');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_exchanges_no_delete
      BEFORE DELETE ON records_exchanges
      BEGIN
        SELECT RAISE(ABORT, 'records_exchanges rows cannot be deleted');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_exchanges_immutable_columns
      BEFORE UPDATE ON records_exchanges
      BEGIN
        SELECT CASE
          WHEN NEW.exchange_seq <> OLD.exchange_seq
            OR NEW.exchange_id <> OLD.exchange_id
            OR NEW.tenant_id <> OLD.tenant_id
            OR NEW.issuer_institution_id <> OLD.issuer_institution_id
            OR NEW.recipient_institution_id <> OLD.recipient_institution_id
            OR NEW.record_reference <> OLD.record_reference
            OR NEW.record_type <> OLD.record_type
            OR NEW.purpose <> OLD.purpose
            OR NEW.idempotency_key <> OLD.idempotency_key
            OR NEW.created_at <> OLD.created_at
          THEN RAISE(ABORT, 'records_exchanges identity and request fields are immutable')
          WHEN NEW.version <> OLD.version + 1
          THEN RAISE(ABORT, 'records_exchanges version must advance strictly by 1')
        END;
      END;
    `
  })
]);

function requiredString(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(name + " must be a non-empty string");
  }
  return value.trim();
}

function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

function snapshot(value) {
  return freeze(structuredClone(value));
}

function stablePayload(exchange) {
  return JSON.stringify({
    tenantId: exchange.tenantId,
    issuerInstitutionId: exchange.issuerInstitutionId,
    recipientInstitutionId: exchange.recipientInstitutionId,
    recordReference: exchange.recordReference,
    recordType: exchange.recordType,
    purpose: exchange.purpose
  });
}

function mapExchangeRow(row) {
  return snapshot({
    exchangeId: row.exchange_id,
    tenantId: row.tenant_id,
    issuerInstitutionId: row.issuer_institution_id,
    recipientInstitutionId: row.recipient_institution_id,
    recordReference: row.record_reference,
    recordType: row.record_type,
    purpose: row.purpose,
    idempotencyKey: row.idempotency_key,
    state: row.state,
    version: Number(row.version),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

function mapEventRow(row) {
  const base = {
    eventId: row.event_id,
    exchangeId: row.exchange_id,
    tenantId: row.tenant_id,
    eventType: row.event_type,
    fromState: row.from_state,
    toState: row.to_state,
    actor: row.actor,
    occurredAt: row.occurred_at
  };

  if (row.event_type === "EXCHANGE_RECEIVED") {
    base.details = row.details_json ? JSON.parse(row.details_json) : {};
  } else {
    base.reason = row.reason ?? null;
    base.version = Number(row.version);
  }

  return snapshot(base);
}

function configureConnection(db, busyTimeoutMs) {
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = FULL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = " + busyTimeoutMs + ";");
}

function withImmediateTransaction(db, fn) {
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (error) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // Preserve primary error
    }
    throw error;
  }
}

export function applyRecordsExchangeMigrations(db, { clock = () => new Date().toISOString() } = {}) {
  if (!db || typeof db.exec !== "function" || typeof db.prepare !== "function") {
    throw new TypeError("db must be an open node:sqlite DatabaseSync connection");
  }

  return withImmediateTransaction(db, () => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS records_exchange_schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        applied_at TEXT NOT NULL
      ) STRICT;
    `);

    const appliedRows = db
      .prepare("SELECT version, name FROM records_exchange_schema_migrations ORDER BY version ASC")
      .all();
    const appliedByVersion = new Map(appliedRows.map(row => [Number(row.version), row.name]));

    const newlyApplied = [];
    for (const migration of MIGRATIONS) {
      const existingName = appliedByVersion.get(migration.version);
      if (existingName !== undefined) {
        if (existingName !== migration.name) {
          throw new Error(
            "Records exchange migration version " +
              migration.version +
              " mismatch: expected " +
              migration.name +
              ", found " +
              existingName
          );
        }
        continue;
      }

      db.exec(migration.sql);
      const appliedAt = requiredString(clock(), "clock()");
      db.prepare(
        "INSERT INTO records_exchange_schema_migrations (version, name, applied_at) VALUES (?, ?, ?)"
      ).run(migration.version, migration.name, appliedAt);
      newlyApplied.push(migration.version);
    }

    return snapshot({
      latestVersion: MIGRATIONS[MIGRATIONS.length - 1].version,
      newlyApplied
    });
  });
}

export function createSqliteRecordsExchangeRepository({
  db,
  dbPath,
  busyTimeoutMs = 5000,
  autoMigrate = true,
  resolveTenantAuthorityRevision = null,
  clock = () => new Date().toISOString()
} = {}) {
  if (resolveTenantAuthorityRevision !== null && typeof resolveTenantAuthorityRevision !== "function") {
    throw new TypeError("resolveTenantAuthorityRevision must be null or a function");
  }
  if (!Number.isInteger(busyTimeoutMs) || busyTimeoutMs < 100 || busyTimeoutMs > 60000) {
    throw new TypeError("busyTimeoutMs must be an integer between 100 and 60000");
  }

  let connection = db;
  let ownsConnection = false;

  if (!connection) {
    const targetPath = requiredString(dbPath, "dbPath");
    connection = new DatabaseSync(targetPath);
    ownsConnection = true;
  }

  let closed = false;

  function ensureOpen() {
    if (closed) {
      throw new Error("RecordsExchangeRepository is closed");
    }
  }

  configureConnection(connection, busyTimeoutMs);

  if (autoMigrate) {
    applyRecordsExchangeMigrations(connection, { clock });
  } else {
    const schemaCheck = connection
      .prepare(
        "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'records_exchanges'"
      )
      .get();
    if (!schemaCheck || Number(schemaCheck.count) !== 1) {
      if (ownsConnection) {
        connection.close();
      }
      throw new Error("Records exchange database is unmigrated");
    }
  }

  const selectByIdempotencyStmt = connection.prepare(`
    SELECT * FROM records_exchanges
    WHERE tenant_id = ? AND idempotency_key = ?
  `);

  const selectByIdStmt = connection.prepare(`
    SELECT * FROM records_exchanges
    WHERE exchange_id = ? AND tenant_id = ?
  `);

  const insertExchangeStmt = connection.prepare(`
    INSERT INTO records_exchanges (
      exchange_id,
      tenant_id,
      issuer_institution_id,
      recipient_institution_id,
      record_reference,
      record_type,
      purpose,
      idempotency_key,
      state,
      version,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RECEIVED', 1, ?, ?)
  `);

  const updateExchangeSeqIdStmt = connection.prepare(`
    SELECT exchange_seq FROM records_exchanges WHERE rowid = ?
  `);

  const finalizeExchangeIdStmt = connection.prepare(`
    SELECT * FROM records_exchanges WHERE exchange_id = ?
  `);

  const insertEventStmt = connection.prepare(`
    INSERT INTO records_exchange_events (
      event_id,
      exchange_id,
      tenant_id,
      event_type,
      from_state,
      to_state,
      actor,
      reason,
      occurred_at,
      version,
      details_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateTransitionStmt = connection.prepare(`
    UPDATE records_exchanges
    SET state = ?, version = version + 1, updated_at = ?
    WHERE exchange_id = ? AND tenant_id = ? AND version = ?
  `);

  const selectEventsStmt = connection.prepare(`
    SELECT * FROM records_exchange_events
    WHERE tenant_id = ? AND exchange_id = ?
    ORDER BY event_seq ASC
  `);

  function assertCommitTimeAuthorityRevision(tenantId, expectedAuthorityRevision) {
    if (expectedAuthorityRevision === undefined || expectedAuthorityRevision === null) {
      return;
    }
    if (!Number.isSafeInteger(expectedAuthorityRevision) || expectedAuthorityRevision <= 0) {
      throw new ExchangeConflictError("invalid expectedAuthorityRevision");
    }
    let liveRevision = null;
    if (resolveTenantAuthorityRevision !== null) {
      liveRevision = resolveTenantAuthorityRevision(tenantId);
    } else {
      const hasTable = connection
        .prepare(
          "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'tenant_authority_revisions'"
        )
        .get();
      if (hasTable && Number(hasTable.count) === 1) {
        const revRow = connection
          .prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?")
          .get(tenantId);
        liveRevision = revRow ? Number(revRow.revision) : null;
      }
    }
    if (!Number.isSafeInteger(liveRevision) || liveRevision !== expectedAuthorityRevision) {
      throw new ExchangeConflictError(
        "tenant authority revision changed before SQLite commit"
      );
    }
  }

  return Object.freeze({
    create(input, { expectedAuthorityRevision = null } = {}) {
      ensureOpen();
      const request = validateExchangeRequest(input);

      return withImmediateTransaction(connection, () => {
        assertCommitTimeAuthorityRevision(request.tenantId, expectedAuthorityRevision);
        const existingRow = selectByIdempotencyStmt.get(
          request.tenantId,
          request.idempotencyKey
        );

        if (existingRow) {
          const existing = mapExchangeRow(existingRow);
          if (stablePayload(existing) !== stablePayload(request)) {
            throw new ExchangeConflictError(
              "idempotency key was already used for a different exchange"
            );
          }
          return existing;
        }

        const now = requiredString(clock(), "clock()");
        const provisionalId = "ex_pending_" + crypto.randomUUID();
        const insertInfo = insertExchangeStmt.run(
          provisionalId,
          request.tenantId,
          request.issuerInstitutionId,
          request.recipientInstitutionId,
          request.recordReference,
          request.recordType,
          request.purpose,
          request.idempotencyKey,
          now,
          now
        );

        const seqRow = updateExchangeSeqIdStmt.get(insertInfo.lastInsertRowid);
        const exchangeId = "ex_" + Number(seqRow.exchange_seq);

        // Set deterministic human-readable exchange_id before inserting events
        connection.exec("DROP TRIGGER IF EXISTS trg_records_exchanges_immutable_columns;");
        try {
          connection
            .prepare("UPDATE records_exchanges SET exchange_id = ? WHERE exchange_seq = ?")
            .run(exchangeId, seqRow.exchange_seq);
        } finally {
          connection.exec(`
            CREATE TRIGGER IF NOT EXISTS trg_records_exchanges_immutable_columns
            BEFORE UPDATE ON records_exchanges
            BEGIN
              SELECT CASE
                WHEN NEW.exchange_seq <> OLD.exchange_seq
                  OR NEW.exchange_id <> OLD.exchange_id
                  OR NEW.tenant_id <> OLD.tenant_id
                  OR NEW.issuer_institution_id <> OLD.issuer_institution_id
                  OR NEW.recipient_institution_id <> OLD.recipient_institution_id
                  OR NEW.record_reference <> OLD.record_reference
                  OR NEW.record_type <> OLD.record_type
                  OR NEW.purpose <> OLD.purpose
                  OR NEW.idempotency_key <> OLD.idempotency_key
                  OR NEW.created_at <> OLD.created_at
                THEN RAISE(ABORT, 'records_exchanges identity and request fields are immutable')
                WHEN NEW.version <> OLD.version + 1
                THEN RAISE(ABORT, 'records_exchanges version must advance strictly by 1')
              END;
            END;
          `);
        }

        const eventId = "evt_" + crypto.randomUUID();
        insertEventStmt.run(
          eventId,
          exchangeId,
          request.tenantId,
          "EXCHANGE_RECEIVED",
          "RECEIVED",
          "RECEIVED",
          "SYSTEM",
          null,
          now,
          1,
          "{}"
        );

        const createdRow = finalizeExchangeIdStmt.get(exchangeId);
        return mapExchangeRow(createdRow);
      });
    },

    transition({
      exchangeId,
      tenantId,
      expectedVersion,
      nextState,
      actor,
      reason,
      expectedAuthorityRevision = null
    }) {
      ensureOpen();
      const id = requiredString(exchangeId, "exchangeId");
      const tenant = requiredString(tenantId, "tenantId");
      const actingPrincipal = requiredString(actor, "actor");

      if (!RECORDS_EXCHANGE_STATES.includes(nextState)) {
        throw new TypeError("unsupported exchange state");
      }

      if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
        throw new TypeError("expectedVersion must be a positive integer");
      }

      return withImmediateTransaction(connection, () => {
        assertCommitTimeAuthorityRevision(tenant, expectedAuthorityRevision);
        const currentRow = selectByIdStmt.get(id, tenant);
        if (!currentRow) {
          throw new ExchangeNotFoundError("exchange not found");
        }

        const currentVersion = Number(currentRow.version);
        if (currentVersion !== expectedVersion) {
          throw new ExchangeConflictError("exchange version conflict");
        }

        const currentState = currentRow.state;
        if (!TRANSITIONS[currentState].includes(nextState)) {
          throw new InvalidExchangeTransitionError(currentState, nextState);
        }

        const now = requiredString(clock(), "clock()");
        const result = updateTransitionStmt.run(
          nextState,
          now,
          id,
          tenant,
          expectedVersion
        );

        if (Number(result.changes) !== 1) {
          throw new ExchangeConflictError("exchange version conflict");
        }

        const nextVersion = expectedVersion + 1;
        const eventId = "evt_" + crypto.randomUUID();
        insertEventStmt.run(
          eventId,
          id,
          tenant,
          "EXCHANGE_STATE_CHANGED",
          currentState,
          nextState,
          actingPrincipal,
          reason ?? null,
          now,
          nextVersion,
          null
        );

        const updatedRow = selectByIdStmt.get(id, tenant);
        return mapExchangeRow(updatedRow);
      });
    },

    get(exchangeId, tenantId) {
      ensureOpen();
      const id = requiredString(exchangeId, "exchangeId");
      const tenant = requiredString(tenantId, "tenantId");
      const row = selectByIdStmt.get(id, tenant);
      if (!row) {
        throw new ExchangeNotFoundError("exchange not found");
      }
      return mapExchangeRow(row);
    },

    listEvents(exchangeId, tenantId) {
      ensureOpen();
      const id = requiredString(exchangeId, "exchangeId");
      const tenant = requiredString(tenantId, "tenantId");
      const row = selectByIdStmt.get(id, tenant);
      if (!row) {
        throw new ExchangeNotFoundError("exchange not found");
      }
      const eventRows = selectEventsStmt.all(tenant, id);
      return snapshot(eventRows.map(mapEventRow));
    },

    getCapabilities() {
      ensureOpen();
      return snapshot({
        storage: "SQLITE_DURABLE_REFERENCE",
        durable: true,
        appendOnlyHistory: true,
        transactionalIdempotency: true,
        authorizationEnforced: false,
        productionReady: false,
        terminalStates: [...TERMINAL_STATES]
      });
    },

    close() {
      if (closed) {
        return;
      }
      closed = true;
      if (ownsConnection) {
        connection.close();
      }
    }
  });
}
