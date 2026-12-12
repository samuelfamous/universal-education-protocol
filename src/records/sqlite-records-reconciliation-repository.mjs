import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  RECONCILIATION_DECISION_ACTIONS,
  RECONCILIATION_OUTCOMES,
  ReconciliationConflictError,
  ReconciliationNotFoundError,
  ReconciliationValidationError,
  evaluateRecordReconciliation,
  validateReconciliationCandidate,
  validateReconciliationResolution
} from "./records-reconciliation.mjs";

const MIGRATIONS = Object.freeze([
  Object.freeze({
    version: 1,
    name: "create_records_reconciliation_tables_and_append_only_triggers",
    sql: `
      CREATE TABLE IF NOT EXISTS records_reconciliation_cases (
        case_seq INTEGER PRIMARY KEY AUTOINCREMENT,
        case_id TEXT NOT NULL UNIQUE CHECK (length(trim(case_id)) > 0),
        tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
        reviewing_institution_id TEXT NOT NULL CHECK (length(trim(reviewing_institution_id)) > 0),
        issuer_institution_id TEXT NOT NULL CHECK (length(trim(issuer_institution_id)) > 0),
        record_reference TEXT NOT NULL CHECK (length(trim(record_reference)) > 0 AND length(record_reference) <= 256),
        record_type TEXT NOT NULL CHECK (length(trim(record_type)) > 0),
        canonical_digest TEXT,
        canonical_exchange_id TEXT,
        latest_outcome TEXT NOT NULL CHECK (latest_outcome IN (
          'MATCHED_CANONICAL',
          'DUPLICATE_CROSS_CHANNEL',
          'VERSION_CONFLICT',
          'MISSING_EVIDENCE',
          'REVOKED_AUTHORITY',
          'AMBIGUOUS_UNRESOLVED'
        )),
        state TEXT NOT NULL CHECK (state IN ('OPEN', 'RESOLVED', 'REOPENED')),
        version INTEGER NOT NULL CHECK (version >= 1),
        idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0 AND length(idempotency_key) <= 128),
        created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
        updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
        UNIQUE (tenant_id, idempotency_key)
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_records_recon_cases_scope
        ON records_reconciliation_cases (tenant_id, issuer_institution_id, record_reference, record_type);

      CREATE INDEX IF NOT EXISTS idx_records_recon_cases_tenant_case
        ON records_reconciliation_cases (tenant_id, case_id);

      CREATE TABLE IF NOT EXISTS records_reconciliation_evidence (
        evidence_seq INTEGER PRIMARY KEY AUTOINCREMENT,
        evidence_id TEXT NOT NULL UNIQUE CHECK (length(trim(evidence_id)) > 0),
        case_id TEXT NOT NULL REFERENCES records_reconciliation_cases(case_id),
        tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
        reviewing_institution_id TEXT NOT NULL CHECK (length(trim(reviewing_institution_id)) > 0),
        issuer_institution_id TEXT NOT NULL CHECK (length(trim(issuer_institution_id)) > 0),
        exchange_id TEXT NOT NULL CHECK (length(trim(exchange_id)) > 0),
        channel TEXT NOT NULL CHECK (length(trim(channel)) > 0),
        record_reference TEXT NOT NULL CHECK (length(trim(record_reference)) > 0),
        record_type TEXT NOT NULL CHECK (length(trim(record_type)) > 0),
        content_digest TEXT,
        canonical_digest TEXT,
        outcome TEXT NOT NULL CHECK (outcome IN (
          'MATCHED_CANONICAL',
          'DUPLICATE_CROSS_CHANNEL',
          'VERSION_CONFLICT',
          'MISSING_EVIDENCE',
          'REVOKED_AUTHORITY',
          'AMBIGUOUS_UNRESOLVED'
        )),
        reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) > 0),
        issuer_verified INTEGER NOT NULL CHECK (issuer_verified IN (0, 1)),
        issuer_authority_status TEXT NOT NULL CHECK (length(trim(issuer_authority_status)) > 0),
        attestation_ref TEXT,
        idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0),
        recorded_at TEXT NOT NULL CHECK (length(trim(recorded_at)) > 0),
        UNIQUE (tenant_id, idempotency_key)
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_records_recon_evidence_case
        ON records_reconciliation_evidence (tenant_id, case_id, evidence_seq);

      CREATE TABLE IF NOT EXISTS records_reconciliation_decisions (
        decision_seq INTEGER PRIMARY KEY AUTOINCREMENT,
        decision_id TEXT NOT NULL UNIQUE CHECK (length(trim(decision_id)) > 0),
        case_id TEXT NOT NULL REFERENCES records_reconciliation_cases(case_id),
        tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
        reviewing_institution_id TEXT NOT NULL CHECK (length(trim(reviewing_institution_id)) > 0),
        decision_action TEXT NOT NULL CHECK (decision_action IN (
          'ACCEPT_CANONICAL',
          'CONFIRM_DUPLICATE',
          'QUARANTINE_CONFLICT',
          'REJECT_CANDIDATE',
          'REOPEN_FOR_CORRECTION'
        )),
        from_state TEXT NOT NULL CHECK (from_state IN ('OPEN', 'RESOLVED', 'REOPENED')),
        to_state TEXT NOT NULL CHECK (to_state IN ('OPEN', 'RESOLVED', 'REOPENED')),
        actor_ref TEXT NOT NULL CHECK (length(trim(actor_ref)) > 0),
        rationale TEXT NOT NULL CHECK (length(trim(rationale)) > 0),
        supersedes_decision_id TEXT,
        occurred_at TEXT NOT NULL CHECK (length(trim(occurred_at)) > 0),
        version INTEGER NOT NULL CHECK (version >= 2)
      ) STRICT;

      CREATE INDEX IF NOT EXISTS idx_records_recon_decisions_case
        ON records_reconciliation_decisions (tenant_id, case_id, decision_seq);

      CREATE TRIGGER IF NOT EXISTS trg_records_recon_evidence_no_update
      BEFORE UPDATE ON records_reconciliation_evidence
      BEGIN
        SELECT RAISE(ABORT, 'records_reconciliation_evidence is append-only: updates are forbidden');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_recon_evidence_no_delete
      BEFORE DELETE ON records_reconciliation_evidence
      BEGIN
        SELECT RAISE(ABORT, 'records_reconciliation_evidence is append-only: deletes are forbidden');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_recon_decisions_no_update
      BEFORE UPDATE ON records_reconciliation_decisions
      BEGIN
        SELECT RAISE(ABORT, 'records_reconciliation_decisions is append-only: updates are forbidden');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_recon_decisions_no_delete
      BEFORE DELETE ON records_reconciliation_decisions
      BEGIN
        SELECT RAISE(ABORT, 'records_reconciliation_decisions is append-only: deletes are forbidden');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_recon_cases_no_delete
      BEFORE DELETE ON records_reconciliation_cases
      BEGIN
        SELECT RAISE(ABORT, 'records_reconciliation_cases rows cannot be deleted');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_records_recon_cases_immutable
      BEFORE UPDATE ON records_reconciliation_cases
      BEGIN
        SELECT CASE
          WHEN NEW.case_seq <> OLD.case_seq
            OR NEW.case_id <> OLD.case_id
            OR NEW.tenant_id <> OLD.tenant_id
            OR NEW.reviewing_institution_id <> OLD.reviewing_institution_id
            OR NEW.issuer_institution_id <> OLD.issuer_institution_id
            OR NEW.record_reference <> OLD.record_reference
            OR NEW.record_type <> OLD.record_type
            OR NEW.idempotency_key <> OLD.idempotency_key
            OR NEW.created_at <> OLD.created_at
          THEN RAISE(ABORT, 'records_reconciliation_cases identity fields are immutable')
          WHEN OLD.canonical_digest IS NOT NULL AND NEW.canonical_digest <> OLD.canonical_digest
          THEN RAISE(ABORT, 'records_reconciliation_cases canonical_digest cannot be overwritten')
          WHEN OLD.canonical_exchange_id IS NOT NULL AND NEW.canonical_exchange_id <> OLD.canonical_exchange_id
          THEN RAISE(ABORT, 'records_reconciliation_cases canonical_exchange_id cannot be overwritten')
          WHEN NEW.version <> OLD.version + 1
          THEN RAISE(ABORT, 'records_reconciliation_cases version must advance strictly by 1')
        END;
      END;
    `
  })
]);

function requiredString(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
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

function stableCandidatePayload(candidate) {
  return JSON.stringify({
    tenantId: candidate.tenantId,
    reviewingInstitutionId: candidate.reviewingInstitutionId,
    issuerInstitutionId: candidate.issuerInstitutionId,
    exchangeId: candidate.exchangeId,
    channel: candidate.channel,
    recordReference: candidate.recordReference,
    recordType: candidate.recordType,
    contentDigest: candidate.contentDigest,
    matchBasis: candidate.matchBasis,
    issuerEvidence: candidate.issuerEvidence
  });
}

function mapCaseRow(row) {
  return snapshot({
    caseId: row.case_id,
    tenantId: row.tenant_id,
    reviewingInstitutionId: row.reviewing_institution_id,
    issuerInstitutionId: row.issuer_institution_id,
    recordReference: row.record_reference,
    recordType: row.record_type,
    canonicalDigest: row.canonical_digest ?? null,
    canonicalExchangeId: row.canonical_exchange_id ?? null,
    latestOutcome: row.latest_outcome,
    state: row.state,
    version: Number(row.version),
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  });
}

function mapEvidenceRow(row) {
  return snapshot({
    evidenceId: row.evidence_id,
    caseId: row.case_id,
    tenantId: row.tenant_id,
    reviewingInstitutionId: row.reviewing_institution_id,
    issuerInstitutionId: row.issuer_institution_id,
    exchangeId: row.exchange_id,
    channel: row.channel,
    recordReference: row.record_reference,
    recordType: row.record_type,
    contentDigest: row.content_digest ?? null,
    canonicalDigest: row.canonical_digest ?? null,
    outcome: row.outcome,
    reasonCode: row.reason_code,
    issuerEvidence: {
      verified: Number(row.issuer_verified) === 1,
      authorityStatus: row.issuer_authority_status,
      attestationRef: row.attestation_ref ?? null
    },
    idempotencyKey: row.idempotency_key,
    recordedAt: row.recorded_at
  });
}

function mapDecisionRow(row) {
  return snapshot({
    decisionId: row.decision_id,
    caseId: row.case_id,
    tenantId: row.tenant_id,
    reviewingInstitutionId: row.reviewing_institution_id,
    decisionAction: row.decision_action,
    fromState: row.from_state,
    toState: row.to_state,
    actorRef: row.actor_ref,
    rationale: row.rationale,
    supersedesDecisionId: row.supersedes_decision_id ?? null,
    occurredAt: row.occurred_at,
    version: Number(row.version)
  });
}

function configureConnection(db, busyTimeoutMs) {
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = FULL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs};`);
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

export function applyRecordsReconciliationMigrations(
  db,
  { clock = () => new Date().toISOString() } = {}
) {
  if (!db || typeof db.exec !== "function" || typeof db.prepare !== "function") {
    throw new TypeError("db must be an open node:sqlite DatabaseSync connection");
  }

  return withImmediateTransaction(db, () => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS records_reconciliation_schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        applied_at TEXT NOT NULL
      ) STRICT;
    `);

    const appliedRows = db
      .prepare(
        "SELECT version, name FROM records_reconciliation_schema_migrations ORDER BY version ASC"
      )
      .all();
    const appliedByVersion = new Map(
      appliedRows.map((row) => [Number(row.version), row.name])
    );

    const newlyApplied = [];
    for (const migration of MIGRATIONS) {
      const existingName = appliedByVersion.get(migration.version);
      if (existingName !== undefined) {
        if (existingName !== migration.name) {
          throw new Error(
            `Records reconciliation migration version ${migration.version} mismatch: expected ${migration.name}, found ${existingName}`
          );
        }
        continue;
      }

      db.exec(migration.sql);
      const appliedAt = requiredString(clock(), "clock()");
      db.prepare(
        "INSERT INTO records_reconciliation_schema_migrations (version, name, applied_at) VALUES (?, ?, ?)"
      ).run(migration.version, migration.name, appliedAt);
      newlyApplied.push(migration.version);
    }

    return snapshot({
      latestVersion: MIGRATIONS[MIGRATIONS.length - 1].version,
      newlyApplied
    });
  });
}

export function createSqliteRecordsReconciliationRepository({
  db,
  dbPath,
  busyTimeoutMs = 5000,
  autoMigrate = true,
  resolveTenantAuthorityRevision = null,
  clock = () => new Date().toISOString()
} = {}) {
  if (
    resolveTenantAuthorityRevision !== null &&
    typeof resolveTenantAuthorityRevision !== "function"
  ) {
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
      throw new Error("RecordsReconciliationRepository is closed");
    }
  }

  configureConnection(connection, busyTimeoutMs);

  if (autoMigrate) {
    applyRecordsReconciliationMigrations(connection, { clock });
  } else {
    const schemaCheck = connection
      .prepare(
        "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'records_reconciliation_cases'"
      )
      .get();
    if (!schemaCheck || Number(schemaCheck.count) !== 1) {
      if (ownsConnection) {
        connection.close();
      }
      throw new Error("Records reconciliation database is unmigrated");
    }
  }

  const selectEvidenceByIdemStmt = connection.prepare(`
    SELECT *
      FROM records_reconciliation_evidence
     WHERE tenant_id = ? AND idempotency_key = ?
  `);

  const selectCaseByIdStmt = connection.prepare(`
    SELECT *
      FROM records_reconciliation_cases
     WHERE tenant_id = ? AND case_id = ?
  `);

  const selectScopedCasesStmt = connection.prepare(`
    SELECT *
      FROM records_reconciliation_cases
     WHERE tenant_id = ?
       AND reviewing_institution_id = ?
       AND issuer_institution_id = ?
       AND record_reference = ?
       AND record_type = ?
     ORDER BY case_seq ASC
  `);

  const selectTenantEvidenceForRefStmt = connection.prepare(`
    SELECT tenant_id, issuer_institution_id, exchange_id, record_reference, record_type, canonical_digest
      FROM records_reconciliation_evidence
     WHERE tenant_id = ?
       AND reviewing_institution_id = ?
       AND record_reference = ?
       AND record_type = ?
       AND canonical_digest IS NOT NULL
     ORDER BY evidence_seq ASC
  `);

  const insertCaseStmt = connection.prepare(`
    INSERT INTO records_reconciliation_cases (
      case_id,
      tenant_id,
      reviewing_institution_id,
      issuer_institution_id,
      record_reference,
      record_type,
      canonical_digest,
      canonical_exchange_id,
      latest_outcome,
      state,
      version,
      idempotency_key,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);

  const updateCaseOutcomeStmt = connection.prepare(`
    UPDATE records_reconciliation_cases
       SET canonical_digest = COALESCE(canonical_digest, ?),
           canonical_exchange_id = COALESCE(canonical_exchange_id, ?),
           latest_outcome = ?,
           state = ?,
           version = version + 1,
           updated_at = ?
     WHERE tenant_id = ? AND case_id = ? AND version = ?
  `);

  const insertEvidenceStmt = connection.prepare(`
    INSERT INTO records_reconciliation_evidence (
      evidence_id,
      case_id,
      tenant_id,
      reviewing_institution_id,
      issuer_institution_id,
      exchange_id,
      channel,
      record_reference,
      record_type,
      content_digest,
      canonical_digest,
      outcome,
      reason_code,
      issuer_verified,
      issuer_authority_status,
      attestation_ref,
      idempotency_key,
      recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDecisionStmt = connection.prepare(`
    INSERT INTO records_reconciliation_decisions (
      decision_id,
      case_id,
      tenant_id,
      reviewing_institution_id,
      decision_action,
      from_state,
      to_state,
      actor_ref,
      rationale,
      supersedes_decision_id,
      occurred_at,
      version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const updateCaseStateStmt = connection.prepare(`
    UPDATE records_reconciliation_cases
       SET state = ?,
           version = version + 1,
           updated_at = ?
     WHERE tenant_id = ? AND case_id = ? AND version = ?
  `);

  const selectEvidenceByCaseStmt = connection.prepare(`
    SELECT *
      FROM records_reconciliation_evidence
     WHERE tenant_id = ? AND case_id = ?
     ORDER BY evidence_seq ASC
  `);

  const selectDecisionsByCaseStmt = connection.prepare(`
    SELECT *
      FROM records_reconciliation_decisions
     WHERE tenant_id = ? AND case_id = ?
     ORDER BY decision_seq ASC
  `);

  const selectDecisionByIdStmt = connection.prepare(`
    SELECT *
      FROM records_reconciliation_decisions
     WHERE tenant_id = ? AND case_id = ? AND decision_id = ?
  `);

  function assertCurrentTenantAuthorityRevision(tenantId, expectedAuthorityRevision) {
    if (expectedAuthorityRevision === undefined || expectedAuthorityRevision === null) {
      return;
    }
    if (
      !Number.isSafeInteger(expectedAuthorityRevision) ||
      expectedAuthorityRevision <= 0
    ) {
      throw new TypeError("expectedAuthorityRevision must be a positive safe integer");
    }
    if (!resolveTenantAuthorityRevision) {
      throw new Error(
        "resolveTenantAuthorityRevision is required when expectedAuthorityRevision is supplied"
      );
    }
    const currentRevision = resolveTenantAuthorityRevision(tenantId);
    if (!Number.isSafeInteger(currentRevision) || currentRevision !== expectedAuthorityRevision) {
      throw new ReconciliationConflictError(
        `Stale tenant authority revision for ${tenantId}: expected ${expectedAuthorityRevision}, current ${currentRevision}`
      );
    }
  }

  function recordEvaluation(candidateInput, { expectedAuthorityRevision = null } = {}) {
    ensureOpen();
    const candidate = validateReconciliationCandidate(candidateInput);

    return withImmediateTransaction(connection, () => {
      assertCurrentTenantAuthorityRevision(candidate.tenantId, expectedAuthorityRevision);

      const existingEvidenceRow = selectEvidenceByIdemStmt.get(
        candidate.tenantId,
        candidate.idempotencyKey
      );
      if (existingEvidenceRow) {
        const mappedExisting = mapEvidenceRow(existingEvidenceRow);
        const existingPayload = stableCandidatePayload({
          tenantId: mappedExisting.tenantId,
          reviewingInstitutionId: mappedExisting.reviewingInstitutionId,
          issuerInstitutionId: mappedExisting.issuerInstitutionId,
          exchangeId: mappedExisting.exchangeId,
          channel: mappedExisting.channel,
          recordReference: mappedExisting.recordReference,
          recordType: mappedExisting.recordType,
          contentDigest: mappedExisting.contentDigest,
          matchBasis: candidate.matchBasis,
          issuerEvidence: mappedExisting.issuerEvidence
        });
        if (existingPayload !== stableCandidatePayload(candidate)) {
          throw new ReconciliationConflictError(
            "Idempotency key reused with conflicting reconciliation candidate payload"
          );
        }
        const existingCase = selectCaseByIdStmt.get(candidate.tenantId, mappedExisting.caseId);
        return snapshot({
          reconciliationCase: mapCaseRow(existingCase),
          evidence: mappedExisting,
          idempotentReplay: true
        });
      }

      // Strictly tenant-scoped lookup: foreign tenants are never queried or matched
      const priorEvidenceRows = selectTenantEvidenceForRefStmt.all(
        candidate.tenantId,
        candidate.reviewingInstitutionId,
        candidate.recordReference,
        candidate.recordType
      );

      const existingRecords = priorEvidenceRows.map((row) => ({
        tenantId: row.tenant_id,
        issuerInstitutionId: row.issuer_institution_id,
        exchangeId: row.exchange_id,
        recordReference: row.record_reference,
        recordType: row.record_type,
        canonicalDigest: row.canonical_digest
      }));

      const evaluation = evaluateRecordReconciliation({
        candidate,
        existingRecords
      });

      const now = requiredString(clock(), "clock()");
      const scopedCases = selectScopedCasesStmt.all(
        candidate.tenantId,
        candidate.reviewingInstitutionId,
        candidate.issuerInstitutionId,
        candidate.recordReference,
        candidate.recordType
      );

      let targetCaseRow;
      if (scopedCases.length === 0) {
        const caseId = `recon-case-${randomUUID()}`;
        const initialState =
          evaluation.outcome === RECONCILIATION_OUTCOMES.MATCHED_CANONICAL
            ? "RESOLVED"
            : "OPEN";
        const canonicalDigest =
          evaluation.outcome === RECONCILIATION_OUTCOMES.MATCHED_CANONICAL
            ? evaluation.canonicalDigest
            : null;
        const canonicalExchangeId =
          evaluation.outcome === RECONCILIATION_OUTCOMES.MATCHED_CANONICAL
            ? candidate.exchangeId
            : null;

        insertCaseStmt.run(
          caseId,
          candidate.tenantId,
          candidate.reviewingInstitutionId,
          candidate.issuerInstitutionId,
          candidate.recordReference,
          candidate.recordType,
          canonicalDigest,
          canonicalExchangeId,
          evaluation.outcome,
          initialState,
          candidate.idempotencyKey,
          now,
          now
        );
        targetCaseRow = selectCaseByIdStmt.get(candidate.tenantId, caseId);
      } else {
        targetCaseRow = scopedCases[0];
        const nextState =
          evaluation.outcome === RECONCILIATION_OUTCOMES.DUPLICATE_CROSS_CHANNEL &&
          targetCaseRow.state === "RESOLVED"
            ? "RESOLVED"
            : "OPEN";

        const canonicalDigest =
          evaluation.outcome === RECONCILIATION_OUTCOMES.MATCHED_CANONICAL
            ? evaluation.canonicalDigest
            : null;
        const canonicalExchangeId =
          evaluation.outcome === RECONCILIATION_OUTCOMES.MATCHED_CANONICAL
            ? candidate.exchangeId
            : null;

        const updateInfo = updateCaseOutcomeStmt.run(
          canonicalDigest,
          canonicalExchangeId,
          evaluation.outcome,
          nextState,
          now,
          candidate.tenantId,
          targetCaseRow.case_id,
          Number(targetCaseRow.version)
        );
        if (Number(updateInfo.changes) !== 1) {
          throw new ReconciliationConflictError(
            `Concurrent update detected on reconciliation case ${targetCaseRow.case_id}`
          );
        }
        targetCaseRow = selectCaseByIdStmt.get(candidate.tenantId, targetCaseRow.case_id);
      }

      const evidenceId = `recon-ev-${randomUUID()}`;
      insertEvidenceStmt.run(
        evidenceId,
        targetCaseRow.case_id,
        candidate.tenantId,
        candidate.reviewingInstitutionId,
        candidate.issuerInstitutionId,
        candidate.exchangeId,
        candidate.channel,
        candidate.recordReference,
        candidate.recordType,
        candidate.contentDigest,
        evaluation.canonicalDigest,
        evaluation.outcome,
        evaluation.reasonCode,
        candidate.issuerEvidence.verified ? 1 : 0,
        candidate.issuerEvidence.authorityStatus,
        candidate.issuerEvidence.attestationRef,
        candidate.idempotencyKey,
        now
      );

      const insertedEvidenceRow = selectEvidenceByIdemStmt.get(
        candidate.tenantId,
        candidate.idempotencyKey
      );

      return snapshot({
        reconciliationCase: mapCaseRow(targetCaseRow),
        evidence: mapEvidenceRow(insertedEvidenceRow),
        idempotentReplay: false
      });
    });
  }

  function resolveCase(resolutionInput, { actorRef, expectedAuthorityRevision = null } = {}) {
    ensureOpen();
    const validated = validateReconciliationResolution(resolutionInput);
    const resolvedActorRef = requiredString(actorRef, "actorRef");

    return withImmediateTransaction(connection, () => {
      assertCurrentTenantAuthorityRevision(validated.tenantId, expectedAuthorityRevision);

      const currentRow = selectCaseByIdStmt.get(validated.tenantId, validated.caseId);
      if (!currentRow) {
        throw new ReconciliationNotFoundError(
          `Reconciliation case ${validated.caseId} was not found in tenant ${validated.tenantId}`
        );
      }

      if (currentRow.reviewing_institution_id !== validated.reviewingInstitutionId) {
        throw new ReconciliationConflictError(
          `Reconciliation case ${validated.caseId} does not belong to reviewing institution ${validated.reviewingInstitutionId}`
        );
      }

      if (Number(currentRow.version) !== validated.expectedVersion) {
        throw new ReconciliationConflictError(
          `Stale version on reconciliation case ${validated.caseId}: expected ${validated.expectedVersion}, current ${currentRow.version}`
        );
      }

      if (validated.supersedesDecisionId) {
        const priorDecision = selectDecisionByIdStmt.get(
          validated.tenantId,
          validated.caseId,
          validated.supersedesDecisionId
        );
        if (!priorDecision) {
          throw new ReconciliationValidationError(
            `supersedesDecisionId ${validated.supersedesDecisionId} does not exist on case ${validated.caseId}`
          );
        }
      }

      const isReopen =
        validated.decisionAction === RECONCILIATION_DECISION_ACTIONS.REOPEN_FOR_CORRECTION;
      if (isReopen && currentRow.state !== "RESOLVED") {
        throw new ReconciliationConflictError(
          `Cannot reopen reconciliation case ${validated.caseId} from state ${currentRow.state}`
        );
      }
      if (!isReopen && currentRow.state === "RESOLVED") {
        throw new ReconciliationConflictError(
          `Reconciliation case ${validated.caseId} is already RESOLVED; use REOPEN_FOR_CORRECTION with supersedesDecisionId`
        );
      }

      const toState = isReopen ? "REOPENED" : "RESOLVED";
      const nextVersion = Number(currentRow.version) + 1;
      const now = requiredString(clock(), "clock()");

      const updateInfo = updateCaseStateStmt.run(
        toState,
        now,
        validated.tenantId,
        validated.caseId,
        validated.expectedVersion
      );
      if (Number(updateInfo.changes) !== 1) {
        throw new ReconciliationConflictError(
          `Concurrent resolution conflict on reconciliation case ${validated.caseId}`
        );
      }

      const decisionId = `recon-dec-${randomUUID()}`;
      insertDecisionStmt.run(
        decisionId,
        validated.caseId,
        validated.tenantId,
        validated.reviewingInstitutionId,
        validated.decisionAction,
        currentRow.state,
        toState,
        resolvedActorRef,
        validated.rationale,
        validated.supersedesDecisionId,
        now,
        nextVersion
      );

      const updatedCase = selectCaseByIdStmt.get(validated.tenantId, validated.caseId);
      const insertedDecision = selectDecisionByIdStmt.get(
        validated.tenantId,
        validated.caseId,
        decisionId
      );

      return snapshot({
        reconciliationCase: mapCaseRow(updatedCase),
        decision: mapDecisionRow(insertedDecision)
      });
    });
  }

  function getCase(caseId, tenantId) {
    ensureOpen();
    const id = requiredString(caseId, "caseId");
    const tenant = requiredString(tenantId, "tenantId");
    const row = selectCaseByIdStmt.get(tenant, id);
    if (!row) {
      throw new ReconciliationNotFoundError(
        `Reconciliation case ${id} was not found in tenant ${tenant}`
      );
    }
    return mapCaseRow(row);
  }

  function listEvidence(caseId, tenantId) {
    ensureOpen();
    const id = requiredString(caseId, "caseId");
    const tenant = requiredString(tenantId, "tenantId");
    return snapshot(selectEvidenceByCaseStmt.all(tenant, id).map(mapEvidenceRow));
  }

  function listDecisions(caseId, tenantId) {
    ensureOpen();
    const id = requiredString(caseId, "caseId");
    const tenant = requiredString(tenantId, "tenantId");
    return snapshot(selectDecisionsByCaseStmt.all(tenant, id).map(mapDecisionRow));
  }

  function close() {
    if (closed) {
      return;
    }
    closed = true;
    if (ownsConnection && connection) {
      connection.close();
    }
  }

  return Object.freeze({
    recordEvaluation,
    resolveCase,
    getCase,
    listEvidence,
    listDecisions,
    close
  });
}
