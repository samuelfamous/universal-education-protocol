import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { LOCAL_ACTION_STATE } from "./local-action-lifecycle.mjs";
import {
  LOCAL_ACTION_REPOSITORY_RESULT,
  assertLocalActionRecord,
  assertLocalActionRepositoryTransition,
  assertLocalActionScope
} from "./local-action-journal-repository.mjs";
import {
  encryptLocalRecordAtRest,
  decryptLocalRecordAtRest
} from "./device-at-rest-cipher.mjs";
import { LOCAL_DATA_CLASSIFICATION } from "./local-data-protection.mjs";

const GENESIS_CHAIN_HASH = "0".repeat(64);

const LOCAL_JOURNAL_DDL = `
  CREATE TABLE IF NOT EXISTS local_action_journal (
    action_id TEXT PRIMARY KEY CHECK (length(trim(action_id)) > 0),
    tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
    record_scope TEXT NOT NULL CHECK (record_scope IN ('institution_scoped', 'platform_system_scoped')),
    record_owner_institution_id TEXT,
    platform_system_scope TEXT,
    device_id TEXT NOT NULL CHECK (length(trim(device_id)) > 0),
    device_sequence INTEGER NOT NULL CHECK (device_sequence > 0),
    actor_ref TEXT NOT NULL CHECK (length(trim(actor_ref)) > 0),
    domain TEXT NOT NULL CHECK (length(trim(domain)) > 0),
    operation_type TEXT NOT NULL CHECK (length(trim(operation_type)) > 0),
    action_schema_version TEXT NOT NULL DEFAULT '1.0.0' CHECK (length(trim(action_schema_version)) > 0),
    event_id TEXT NOT NULL CHECK (length(trim(event_id)) > 0),
    idempotency_key TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0),
    correlation_id TEXT,
    causation_id TEXT,
    payload_digest TEXT NOT NULL CHECK (length(trim(payload_digest)) > 0),
    payload_json TEXT NOT NULL CHECK (length(trim(payload_json)) > 0),
    event_json TEXT NOT NULL CHECK (length(trim(event_json)) > 0),
    prev_chain_hash TEXT NOT NULL CHECK (length(prev_chain_hash) = 64),
    chain_hash TEXT NOT NULL CHECK (length(chain_hash) = 64),
    authority_revision INTEGER CHECK (authority_revision IS NULL OR authority_revision > 0),
    authority_expires_at TEXT CHECK (authority_expires_at IS NULL OR length(trim(authority_expires_at)) > 0),
    lifecycle_state TEXT NOT NULL CHECK (lifecycle_state IN (
      'CAPTURED',
      'QUEUED',
      'SUBMITTING',
      'SUBMITTED',
      'PENDING',
      'ACCEPTED',
      'REJECTED',
      'QUARANTINED',
      'RETRY_REQUIRED',
      'CONFLICTED'
    )),
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    last_message_id TEXT,
    server_submission_id TEXT,
    server_disposition TEXT,
    last_server_evidence_ref TEXT,
    authoritative_acceptance INTEGER NOT NULL DEFAULT 0 CHECK (authoritative_acceptance IN (0, 1)),
    occurred_at TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (tenant_id, event_id),
    UNIQUE (tenant_id, device_id, device_sequence),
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

  CREATE INDEX IF NOT EXISTS local_action_journal_scope_state_idx
    ON local_action_journal(tenant_id, record_scope, record_owner_institution_id, device_id, lifecycle_state, device_sequence);

  CREATE TABLE IF NOT EXISTS local_action_transitions (
    transition_id TEXT PRIMARY KEY CHECK (length(trim(transition_id)) > 0),
    action_id TEXT NOT NULL REFERENCES local_action_journal(action_id),
    tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
    institution_id TEXT,
    device_id TEXT NOT NULL CHECK (length(trim(device_id)) > 0),
    actor_ref TEXT NOT NULL CHECK (length(trim(actor_ref)) > 0),
    from_state TEXT,
    to_state TEXT NOT NULL,
    attempt_message_id TEXT,
    server_submission_id TEXT,
    server_disposition TEXT,
    server_evidence_ref TEXT,
    reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
    occurred_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS local_action_transitions_action_idx
    ON local_action_transitions(action_id, occurred_at);

  CREATE TABLE IF NOT EXISTS local_journal_retention_audit (
    purge_id TEXT PRIMARY KEY CHECK (length(trim(purge_id)) > 0),
    tenant_id TEXT NOT NULL,
    institution_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    purged_action_ids_json TEXT NOT NULL,
    purged_count INTEGER NOT NULL CHECK (purged_count >= 0),
    cutoff_iso TEXT NOT NULL,
    reason TEXT NOT NULL,
    occurred_at TEXT NOT NULL
  );

  CREATE TRIGGER IF NOT EXISTS local_action_journal_immutable_identity
  BEFORE UPDATE ON local_action_journal
  WHEN
    OLD.action_id IS NOT NEW.action_id
    OR OLD.tenant_id IS NOT NEW.tenant_id
    OR OLD.record_scope IS NOT NEW.record_scope
    OR OLD.record_owner_institution_id IS NOT NEW.record_owner_institution_id
    OR OLD.platform_system_scope IS NOT NEW.platform_system_scope
    OR OLD.device_id IS NOT NEW.device_id
    OR OLD.device_sequence IS NOT NEW.device_sequence
    OR OLD.action_schema_version IS NOT NEW.action_schema_version
    OR OLD.event_id IS NOT NEW.event_id
    OR OLD.idempotency_key IS NOT NEW.idempotency_key
    OR OLD.payload_digest IS NOT NEW.payload_digest
    OR OLD.payload_json IS NOT NEW.payload_json
    OR OLD.event_json IS NOT NEW.event_json
    OR OLD.prev_chain_hash IS NOT NEW.prev_chain_hash
    OR OLD.chain_hash IS NOT NEW.chain_hash
    OR OLD.occurred_at IS NOT NEW.occurred_at
  BEGIN
    SELECT RAISE(ABORT, 'local action identity and canonical payload are immutable');
  END;

  CREATE TRIGGER IF NOT EXISTS local_action_journal_no_delete
  BEFORE DELETE ON local_action_journal
  BEGIN
    SELECT RAISE(ABORT, 'local action journal records cannot be deleted');
  END;

  CREATE TRIGGER IF NOT EXISTS local_action_transitions_no_update
  BEFORE UPDATE ON local_action_transitions
  BEGIN
    SELECT RAISE(ABORT, 'local action transitions are append-only');
  END;

  CREATE TRIGGER IF NOT EXISTS local_action_transitions_no_delete
  BEFORE DELETE ON local_action_transitions
  BEGIN
    SELECT RAISE(ABORT, 'local action transitions are append-only');
  END;
`;

const SERVER_CONTROLLED_FIELDS = [
  "server_submission_id",
  "server_disposition",
  "server_evidence_ref",
  "authoritative_acceptance"
];

function requireNonEmpty(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

function canonicalPayloadDigest(payload) {
  const canonical = JSON.stringify(payload, (_, item) => {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      return Object.keys(item)
        .sort()
        .reduce((acc, key) => {
          acc[key] = item[key];
          return acc;
        }, {});
    }
    return item;
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function computeActionChainHash({
  prev_chain_hash,
  action_id,
  tenant_id,
  institution_id,
  device_id,
  device_sequence,
  event_id,
  idempotency_key,
  payload_digest,
  occurred_at
}) {
  const material = [
    prev_chain_hash,
    action_id,
    tenant_id,
    institution_id,
    device_id,
    String(device_sequence),
    event_id,
    idempotency_key,
    payload_digest,
    occurred_at
  ].join("|");
  return createHash("sha256").update(material).digest("hex");
}

function assertNoCallerServerFields(input) {
  if (!input || typeof input !== "object") return;
  for (const field of SERVER_CONTROLLED_FIELDS) {
    if (input[field] !== undefined && input[field] !== null) {
      throw new TypeError(
        `Server disposition field "${field}" cannot be supplied via general-purpose appendTransition; use verified synchronization reconciliation.`
      );
    }
  }
}

function enforcePosixFileSecurity(dbPath) {
  if (typeof dbPath !== "string" || dbPath === ":memory:" || dbPath.startsWith("file:")) {
    return;
  }
  const resolved = path.resolve(dbPath);
  const parentDir = path.dirname(resolved);
  fs.mkdirSync(parentDir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(parentDir, 0o700);
  } catch {
    // Ignore on filesystems that do not support POSIX chmod
  }
  for (const candidate of [resolved, `${resolved}-wal`, `${resolved}-shm`, `${resolved}-journal`]) {
    if (fs.existsSync(candidate)) {
      try {
        fs.chmodSync(candidate, 0o600);
      } catch {
        // Ignore on non-POSIX filesystems
      }
    }
  }
}

export function initializeLocalDeviceJournalDatabase(db) {
  if (!db || typeof db.exec !== "function" || typeof db.prepare !== "function") {
    throw new TypeError("A valid SQLite database instance is required.");
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(LOCAL_JOURNAL_DDL);
    db.exec("COMMIT");
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Preserve initial error
    }
    throw error;
  }
}

export function createSqliteLocalActionJournalRepository(
  databaseOrPath,
  { deviceTrustManager = null, localDataProtection = null, requireAtRestEncryption = false } = {}
) {
  const ownsDatabase = typeof databaseOrPath === "string";
  if (ownsDatabase && databaseOrPath.trim().length === 0) {
    throw new TypeError("databasePath must be a non-empty string.");
  }
  if (requireAtRestEncryption && !deviceTrustManager && !localDataProtection) {
    throw new TypeError("deviceTrustManager or localDataProtection is required when requireAtRestEncryption is enabled.");
  }

  if (ownsDatabase) {
    enforcePosixFileSecurity(databaseOrPath);
  }

  const db = ownsDatabase ? new DatabaseSync(databaseOrPath) : databaseOrPath;
  if (!db || typeof db.prepare !== "function" || typeof db.exec !== "function") {
    throw new TypeError("A valid SQLite database instance or path is required.");
  }

  initializeLocalDeviceJournalDatabase(db);
  if (ownsDatabase) {
    enforcePosixFileSecurity(databaseOrPath);
  }

  let closed = false;

  function assertOpen() {
    if (closed) {
      throw new Error("Device local action journal repository is closed.");
    }
  }

  function inImmediateTx(fn) {
    assertOpen();
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Preserve primary error
      }
      throw error;
    }
  }

  function decodeStoredJson(rawText, row) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      throw new Error(`Local integrity error on action ${row.action_id}: corrupt JSON (${err.message}).`);
    }

    const rowAadContext = {
      tenant_id: row.tenant_id,
      institution_id: row.record_owner_institution_id,
      device_id: row.device_id,
      action_id: row.action_id,
      event_id: row.event_id,
      payload_digest: row.payload_digest
    };

    if (parsed && parsed.__local_data_protection === true) {
      if (!localDataProtection || typeof localDataProtection.unprotectRecord !== "function") {
        throw new Error(
          `Action ${row.action_id} is protected with LocalDataProtection, but no localDataProtection instance was provided.`
        );
      }
      const ldpAadContext = {
        ...rowAadContext,
        data_classification: parsed.data_classification ?? LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD
      };
      const unprotected = localDataProtection.unprotectRecord({
        protectedRecord: parsed.envelope,
        aadContext: ldpAadContext
      });
      const decryptedText = typeof unprotected === "string" ? unprotected : JSON.stringify(unprotected);
      return JSON.parse(decryptedText);
    }

    if (parsed && parsed.__encrypted_at_rest === true) {
      if (!deviceTrustManager) {
        throw new Error(
          `Action ${row.action_id} is encrypted at rest, but no deviceTrustManager was provided.`
        );
      }
      const decryptedText = decryptLocalRecordAtRest({
        encryptedEnvelopeJson: rawText,
        resolveDekByKeyId: (keyId) => deviceTrustManager.resolveDekByKeyId(keyId),
        aadContext: rowAadContext
      });
      return JSON.parse(decryptedText);
    }

    if (requireAtRestEncryption) {
      throw new Error(
        `Local integrity error on action ${row.action_id}: plaintext record found while requireAtRestEncryption is enabled.`
      );
    }

    return parsed;
  }

  function mapRow(row) {
    if (!row) return null;
    const payload = decodeStoredJson(row.payload_json, row);
    const event = decodeStoredJson(row.event_json, row);

    // Re-verify payload digest on read to detect unencrypted local tampering
    const recomputedDigest = canonicalPayloadDigest(payload);
    if (recomputedDigest !== row.payload_digest) {
      throw new Error(
        `Local integrity failure on action ${row.action_id}: stored payload_digest mismatch.`
      );
    }

    const hasAuthority =
      typeof row.authority_revision === "number" &&
      row.authority_revision > 0 &&
      typeof row.authority_expires_at === "string" &&
      row.authority_expires_at.length > 0;

    return Object.freeze({
      action_id: row.action_id,
      tenant_id: row.tenant_id,
      institution_id: row.record_owner_institution_id ?? null,
      record_scope: row.record_scope,
      record_owner_institution_id: row.record_owner_institution_id ?? null,
      platform_system_scope: row.platform_system_scope ?? null,
      device_id: row.device_id,
      device_sequence: row.device_sequence,
      actor_ref: row.actor_ref,
      domain: row.domain,
      operation_type: row.operation_type,
      action_type: row.operation_type,
      action_schema_version: row.action_schema_version,
      event_id: row.event_id,
      idempotency_key: row.idempotency_key,
      correlation_id: row.correlation_id ?? null,
      causation_id: row.causation_id ?? null,
      payload_digest: row.payload_digest,
      payload,
      event,
      prev_chain_hash: row.prev_chain_hash,
      chain_hash: row.chain_hash,
      authority_revision: row.authority_revision ?? null,
      authority_expires_at: row.authority_expires_at ?? null,
      authority_available: hasAuthority,
      lifecycle_state: row.lifecycle_state,
      attempt_count: row.attempt_count,
      last_message_id: row.last_message_id ?? null,
      server_submission_id: row.server_submission_id ?? null,
      server_disposition: row.server_disposition ?? null,
      last_server_evidence_ref: row.last_server_evidence_ref ?? null,
      authoritative_acceptance: row.authoritative_acceptance === 1,
      occurred_at: row.occurred_at,
      captured_at: row.captured_at,
      updated_at: row.updated_at
    });
  }

  function nextDeviceSequence(tenantId, deviceId) {
    const row = db
      .prepare(
        `SELECT COALESCE(MAX(device_sequence), 0) AS max_seq
         FROM local_action_journal
         WHERE tenant_id = ? AND device_id = ?`
      )
      .get(tenantId, deviceId);
    return Number(row.max_seq) + 1;
  }

  function resolveScopedRow(actionId, localScope) {
    const scope = assertLocalActionScope(localScope);
    return db
      .prepare(
        `SELECT * FROM local_action_journal
         WHERE action_id = ? AND tenant_id = ? AND record_owner_institution_id = ? AND device_id = ?`
      )
      .get(actionId, scope.tenant_id, scope.institution_id, scope.device_id);
  }

  function appendAction(input, localScope) {
    const scope = assertLocalActionScope(localScope);
    if (deviceTrustManager) {
      deviceTrustManager.assertOperational("local action capture");
    }

    const record = assertLocalActionRecord(input);
    const computedPayloadDigest = canonicalPayloadDigest(record.payload);
    if (typeof input.payload_digest === "string" && input.payload_digest.trim().length > 0) {
      if (input.payload_digest.trim() !== computedPayloadDigest) {
        throw new TypeError("Supplied payload_digest does not match canonical payload SHA-256 digest.");
      }
    }
    const payloadDigest = computedPayloadDigest;
    const eventId =
      typeof input.event_id === "string" && input.event_id.trim().length > 0
        ? input.event_id.trim()
        : `evt-${record.action_id}`;
    const idempotencyKey =
      typeof input.idempotency_key === "string" && input.idempotency_key.trim().length > 0
        ? input.idempotency_key.trim()
        : `idem-${record.action_id}`;

    return inImmediateTx(() => {
      const existingByActionId = db
        .prepare("SELECT * FROM local_action_journal WHERE action_id = ?")
        .get(record.action_id);

      if (existingByActionId) {
        const sameScope =
          existingByActionId.tenant_id === scope.tenant_id &&
          existingByActionId.record_owner_institution_id === scope.institution_id &&
          existingByActionId.device_id === scope.device_id;
        const sameMaterialContent =
          sameScope &&
          existingByActionId.operation_type === record.action_type &&
          existingByActionId.action_schema_version === record.action_schema_version &&
          existingByActionId.actor_ref === record.actor_ref &&
          existingByActionId.occurred_at === record.occurred_at &&
          existingByActionId.payload_digest === payloadDigest &&
          existingByActionId.event_id === eventId;

        if (sameMaterialContent) {
          return Object.freeze({
            outcome: LOCAL_ACTION_REPOSITORY_RESULT.DUPLICATE,
            action: mapRow(existingByActionId)
          });
        }

        return Object.freeze({
          outcome: LOCAL_ACTION_REPOSITORY_RESULT.INTEGRITY_CONFLICT,
          action: mapRow(existingByActionId)
        });
      }

      const existingByEventId = db
        .prepare("SELECT * FROM local_action_journal WHERE tenant_id = ? AND event_id = ?")
        .get(scope.tenant_id, eventId);
      if (existingByEventId) {
        return Object.freeze({
          outcome: LOCAL_ACTION_REPOSITORY_RESULT.INTEGRITY_CONFLICT,
          action: mapRow(existingByEventId)
        });
      }

      const sequence =
        Number.isSafeInteger(input.device_sequence) && input.device_sequence > 0
          ? input.device_sequence
          : nextDeviceSequence(scope.tenant_id, scope.device_id);

      const latestDeviceRow = db
        .prepare(
          `SELECT device_sequence, chain_hash
           FROM local_action_journal
           WHERE tenant_id = ? AND device_id = ?
           ORDER BY device_sequence DESC
           LIMIT 1`
        )
        .get(scope.tenant_id, scope.device_id);

      const maxSeq = latestDeviceRow ? latestDeviceRow.device_sequence : 0;
      if (sequence <= maxSeq) {
        throw new Error(
          `Non-monotonic device_sequence ${sequence} for device ${scope.device_id}; expected > ${maxSeq}.`
        );
      }

      const prevChainHash = latestDeviceRow ? latestDeviceRow.chain_hash : GENESIS_CHAIN_HASH;
      const chainHash = computeActionChainHash({
        prev_chain_hash: prevChainHash,
        action_id: record.action_id,
        tenant_id: scope.tenant_id,
        institution_id: scope.institution_id,
        device_id: scope.device_id,
        device_sequence: sequence,
        event_id: eventId,
        idempotency_key: idempotencyKey,
        payload_digest: payloadDigest,
        occurred_at: record.occurred_at
      });

      const domain =
        typeof input.domain === "string" && input.domain.trim().length > 0
          ? input.domain.trim()
          : "learning_and_curriculum";
      const capturedAt =
        typeof input.captured_at === "string" && input.captured_at.trim().length > 0
          ? input.captured_at.trim()
          : record.occurred_at;

      let authorityRevision = null;
      if (input.authority_revision !== undefined && input.authority_revision !== null) {
        if (!Number.isSafeInteger(input.authority_revision) || input.authority_revision <= 0) {
          throw new TypeError("authority_revision must be a positive safe integer when provided.");
        }
        authorityRevision = input.authority_revision;
      }

      let authorityExpiresAt = null;
      if (input.authority_expires_at !== undefined && input.authority_expires_at !== null) {
        if (
          typeof input.authority_expires_at !== "string" ||
          input.authority_expires_at.trim().length === 0 ||
          !Number.isFinite(Date.parse(input.authority_expires_at))
        ) {
          throw new TypeError("authority_expires_at must be a valid ISO-8601 timestamp when provided.");
        }
        authorityExpiresAt = input.authority_expires_at.trim();
      }

      const eventEnvelope =
        input.event && typeof input.event === "object"
          ? input.event
          : {
              event_id: eventId,
              event_type: record.action_type,
              schema_version: "0.1.0",
              record_scope: "institution_scoped",
              tenant_id: scope.tenant_id,
              record_owner_institution_id: scope.institution_id,
              actor_ref: record.actor_ref,
              source_device_ref: scope.device_id,
              device_sequence: sequence,
              idempotency_key: idempotencyKey,
              occurred_at: record.occurred_at,
              recorded_at: capturedAt,
              payload: record.payload
            };

      let storedPayloadJson = JSON.stringify(record.payload);
      let storedEventJson = JSON.stringify(eventEnvelope);

      if (localDataProtection && typeof localDataProtection.protectRecord === "function") {
        const dataClassification =
          input.data_classification ??
          record.payload?.data_classification ??
          LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD;
        const aadContext = {
          tenant_id: scope.tenant_id,
          institution_id: scope.institution_id,
          device_id: scope.device_id,
          action_id: record.action_id,
          event_id: eventId,
          payload_digest: payloadDigest,
          data_classification: dataClassification
        };
        storedPayloadJson = JSON.stringify({
          __local_data_protection: true,
          data_classification: dataClassification,
          envelope: localDataProtection.protectRecord({
            plaintext: storedPayloadJson,
            aadContext
          })
        });
        storedEventJson = JSON.stringify({
          __local_data_protection: true,
          data_classification: dataClassification,
          envelope: localDataProtection.protectRecord({
            plaintext: storedEventJson,
            aadContext
          })
        });
      } else if (deviceTrustManager) {
        const { key_id, dek } = deviceTrustManager.getActiveEncryptionKey();
        try {
          const aadContext = {
            tenant_id: scope.tenant_id,
            institution_id: scope.institution_id,
            device_id: scope.device_id,
            action_id: record.action_id,
            event_id: eventId,
            payload_digest: payloadDigest
          };
          storedPayloadJson = encryptLocalRecordAtRest({
            plaintextJson: storedPayloadJson,
            keyId: key_id,
            dek,
            aadContext
          });
          storedEventJson = encryptLocalRecordAtRest({
            plaintextJson: storedEventJson,
            keyId: key_id,
            dek,
            aadContext
          });
        } finally {
          if (Buffer.isBuffer(dek)) {
            dek.fill(0);
          }
        }
      }

      db.prepare(`
        INSERT INTO local_action_journal (
          action_id, tenant_id, record_scope, record_owner_institution_id, platform_system_scope,
          device_id, device_sequence, actor_ref, domain, operation_type, action_schema_version,
          event_id, idempotency_key, correlation_id, causation_id, payload_digest, payload_json, event_json,
          prev_chain_hash, chain_hash,
          authority_revision, authority_expires_at, lifecycle_state, attempt_count,
          last_message_id, server_submission_id, server_disposition, last_server_evidence_ref,
          authoritative_acceptance, occurred_at, captured_at, updated_at
        ) VALUES (?, ?, 'institution_scoped', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL, NULL, 0, ?, ?, ?)
      `).run(
        record.action_id,
        scope.tenant_id,
        scope.institution_id,
        scope.device_id,
        sequence,
        record.actor_ref,
        domain,
        record.action_type,
        record.action_schema_version,
        eventId,
        idempotencyKey,
        input.correlation_id ?? null,
        input.causation_id ?? null,
        payloadDigest,
        storedPayloadJson,
        storedEventJson,
        prevChainHash,
        chainHash,
        authorityRevision,
        authorityExpiresAt,
        LOCAL_ACTION_STATE.CAPTURED,
        record.occurred_at,
        capturedAt,
        capturedAt
      );

      db.prepare(`
        INSERT INTO local_action_transitions (
          transition_id, action_id, tenant_id, institution_id, device_id, actor_ref, from_state, to_state,
          attempt_message_id, server_submission_id, server_disposition, server_evidence_ref, reason, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, NULL, NULL, ?, ?)
      `).run(
        `tr-cap-${record.action_id}`,
        record.action_id,
        scope.tenant_id,
        scope.institution_id,
        scope.device_id,
        record.actor_ref,
        LOCAL_ACTION_STATE.CAPTURED,
        "Captured durably on device",
        capturedAt
      );

      return Object.freeze({
        outcome: LOCAL_ACTION_REPOSITORY_RESULT.FIRST_SEEN,
        action: mapRow(db.prepare("SELECT * FROM local_action_journal WHERE action_id = ?").get(record.action_id))
      });
    });
  }

  function getAction(actionId, localScope) {
    assertOpen();
    const id = requireNonEmpty(actionId, "actionId");
    const row = resolveScopedRow(id, localScope);
    return mapRow(row);
  }

  function listActions(filters = {}, localScope) {
    assertOpen();
    const scope = assertLocalActionScope(localScope);
    const clauses = [
      "tenant_id = ?",
      "record_scope = 'institution_scoped'",
      "record_owner_institution_id = ?",
      "device_id = ?"
    ];
    const params = [scope.tenant_id, scope.institution_id, scope.device_id];

    if (filters && typeof filters === "object") {
      if (typeof filters.state === "string" && filters.state.trim().length > 0) {
        clauses.push("lifecycle_state = ?");
        params.push(filters.state.trim());
      }
      if (typeof filters.action_type === "string" && filters.action_type.trim().length > 0) {
        clauses.push("operation_type = ?");
        params.push(filters.action_type.trim());
      }
    }

    const rows = db
      .prepare(
        `SELECT * FROM local_action_journal
         WHERE ${clauses.join(" AND ")}
         ORDER BY device_sequence ASC`
      )
      .all(...params);
    return Object.freeze(rows.map(mapRow));
  }

  function executeTransitionInternal(input, localScope, { allowServerDisposition = false, verifiedAcceptance = false } = {}) {
    const scope = assertLocalActionScope(localScope);
    if (!allowServerDisposition) {
      assertNoCallerServerFields(input);
    }

    const actionId = requireNonEmpty(input?.action_id, "action_id");
    const toState = requireNonEmpty(input?.to_state, "to_state");
    const reason = requireNonEmpty(input?.reason, "reason");
    const occurredAt = requireNonEmpty(input?.occurred_at, "occurred_at");
    const transitionId = requireNonEmpty(
      input?.transition_id ?? `tr-${actionId}-${randomUUID()}`,
      "transition_id"
    );

    return inImmediateTx(() => {
      const current = db
        .prepare(
          `SELECT * FROM local_action_journal
           WHERE action_id = ? AND tenant_id = ? AND record_owner_institution_id = ? AND device_id = ?`
        )
        .get(actionId, scope.tenant_id, scope.institution_id, scope.device_id);

      if (!current) {
        throw new Error(`Local action ${actionId} not found in scope.`);
      }

      if (input?.from_state !== undefined && input.from_state !== current.lifecycle_state) {
        throw new Error(
          `Expected state ${input.from_state} for action ${actionId}, but persisted state is ${current.lifecycle_state}.`
        );
      }

      const actorRef =
        typeof input?.actor_ref === "string" && input.actor_ref.trim().length > 0
          ? input.actor_ref.trim()
          : current.actor_ref;

      const validatedTransition = assertLocalActionRepositoryTransition({
        action_id: actionId,
        from_state: current.lifecycle_state,
        to_state: toState,
        transition_id: transitionId,
        actor_ref: actorRef,
        occurred_at: occurredAt,
        reason,
        ...(allowServerDisposition && input?.server_evidence_ref !== undefined
          ? { server_evidence_ref: input.server_evidence_ref }
          : {})
      });

      if (typeof input?.observed_authority_revision === "number") {
        if (current.authority_revision === null || input.observed_authority_revision > current.authority_revision) {
          throw new Error(
            `Stale or missing authority revision for action ${actionId}: action captured at rev ${current.authority_revision}, observed rev ${input.observed_authority_revision}.`
          );
        }
      }

      const nextAttempts =
        validatedTransition.to_state === LOCAL_ACTION_STATE.SUBMITTING
          ? current.attempt_count + 1
          : current.attempt_count;
      const nextMessageId =
        typeof input?.attempt_message_id === "string" && input.attempt_message_id.trim().length > 0
          ? input.attempt_message_id.trim()
          : current.last_message_id;

      const nextSubmissionId =
        allowServerDisposition &&
        typeof input?.server_submission_id === "string" &&
        input.server_submission_id.trim().length > 0
          ? input.server_submission_id.trim()
          : current.server_submission_id;

      const nextDisposition =
        allowServerDisposition &&
        typeof input?.server_disposition === "string" &&
        input.server_disposition.trim().length > 0
          ? input.server_disposition.trim()
          : current.server_disposition;

      const nextEvidenceRef =
        allowServerDisposition && validatedTransition.server_evidence_ref
          ? validatedTransition.server_evidence_ref
          : current.last_server_evidence_ref;

      const accepted =
        allowServerDisposition &&
        verifiedAcceptance === true &&
        validatedTransition.to_state === LOCAL_ACTION_STATE.ACCEPTED &&
        nextDisposition === "ACCEPTED" &&
        typeof nextEvidenceRef === "string" &&
        nextEvidenceRef.trim().length > 0
          ? 1
          : 0;

      db.prepare(`
        UPDATE local_action_journal
        SET lifecycle_state = ?,
            attempt_count = ?,
            last_message_id = ?,
            server_submission_id = ?,
            server_disposition = ?,
            last_server_evidence_ref = ?,
            authoritative_acceptance = ?,
            updated_at = ?
        WHERE action_id = ?
      `).run(
        validatedTransition.to_state,
        nextAttempts,
        nextMessageId,
        nextSubmissionId,
        nextDisposition,
        nextEvidenceRef,
        accepted,
        validatedTransition.occurred_at,
        actionId
      );

      db.prepare(`
        INSERT INTO local_action_transitions (
          transition_id, action_id, tenant_id, institution_id, device_id, actor_ref, from_state, to_state,
          attempt_message_id, server_submission_id, server_disposition, server_evidence_ref, reason, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        validatedTransition.transition_id,
        actionId,
        current.tenant_id,
        current.record_owner_institution_id,
        current.device_id,
        validatedTransition.actor_ref,
        validatedTransition.from_state,
        validatedTransition.to_state,
        nextMessageId,
        nextSubmissionId,
        nextDisposition,
        allowServerDisposition ? (validatedTransition.server_evidence_ref ?? null) : null,
        validatedTransition.reason,
        validatedTransition.occurred_at
      );

      return mapRow(db.prepare("SELECT * FROM local_action_journal WHERE action_id = ?").get(actionId));
    });
  }

  function appendTransition(input, localScope) {
    return executeTransitionInternal(input, localScope, {
      allowServerDisposition: false,
      verifiedAcceptance: false
    });
  }

  function applyVerifiedServerTransition(input, localScope, { verifiedAcceptance = false } = {}) {
    return executeTransitionInternal(input, localScope, {
      allowServerDisposition: true,
      verifiedAcceptance: verifiedAcceptance === true
    });
  }

  function getTransitionHistory(actionId, localScope) {
    assertOpen();
    const id = requireNonEmpty(actionId, "actionId");
    const scope = assertLocalActionScope(localScope);
    const rows = db
      .prepare(
        `SELECT * FROM local_action_transitions
         WHERE action_id = ? AND tenant_id = ? AND institution_id = ? AND device_id = ?
         ORDER BY rowid ASC`
      )
      .all(id, scope.tenant_id, scope.institution_id, scope.device_id);
    return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
  }

  function getQueuedActions(limit = 100, localScope) {
    assertOpen();
    const scope = assertLocalActionScope(localScope);
    const boundedLimit =
      Number.isSafeInteger(limit) && limit > 0 ? limit : 100;
    const rows = db
      .prepare(
        `SELECT * FROM local_action_journal
         WHERE tenant_id = ?
           AND record_scope = 'institution_scoped'
           AND record_owner_institution_id = ?
           AND device_id = ?
           AND lifecycle_state IN ('QUEUED', 'RETRY_REQUIRED')
         ORDER BY device_sequence ASC
         LIMIT ?`
      )
      .all(scope.tenant_id, scope.institution_id, scope.device_id, boundedLimit);
    return Object.freeze(rows.map(mapRow));
  }

  /**
   * Verifies the cryptographic hash chain, AEAD ciphertext authenticity, and
   * payload digests across all stored actions for a device scope.
   */
  function verifyScopeIntegrity(localScope) {
    assertOpen();
    const scope = assertLocalActionScope(localScope);
    const rows = db
      .prepare(
        `SELECT * FROM local_action_journal
         WHERE tenant_id = ? AND record_owner_institution_id = ? AND device_id = ?
         ORDER BY device_sequence ASC`
      )
      .all(scope.tenant_id, scope.institution_id, scope.device_id);

    let expectedPrevHash = GENESIS_CHAIN_HASH;
    for (const row of rows) {
      if (row.prev_chain_hash !== expectedPrevHash) {
        return Object.freeze({
          valid: false,
          broken_action_id: row.action_id,
          reason: "Chain continuity broken: prev_chain_hash mismatch or missing sequence."
        });
      }
      const expectedChainHash = computeActionChainHash({
        prev_chain_hash: row.prev_chain_hash,
        action_id: row.action_id,
        tenant_id: row.tenant_id,
        institution_id: row.record_owner_institution_id,
        device_id: row.device_id,
        device_sequence: row.device_sequence,
        event_id: row.event_id,
        idempotency_key: row.idempotency_key,
        payload_digest: row.payload_digest,
        occurred_at: row.occurred_at
      });
      if (row.chain_hash !== expectedChainHash) {
        return Object.freeze({
          valid: false,
          broken_action_id: row.action_id,
          reason: "Chain hash mismatch: action metadata tampered."
        });
      }
      try {
        mapRow(row);
      } catch (err) {
        return Object.freeze({
          valid: false,
          broken_action_id: row.action_id,
          reason: err.message
        });
      }
      expectedPrevHash = row.chain_hash;
    }

    return Object.freeze({
      valid: true,
      verified_count: rows.length,
      head_chain_hash: expectedPrevHash
    });
  }

  /**
   * Governed retention purge: deletes ONLY settled terminal records (ACCEPTED or REJECTED)
   * older than cutoff_iso inside an audited transaction. Unsynced/pending records are never purged.
   */
  function purgeExpiredTerminalActions({
    localScope,
    cutoff_iso,
    reason = "Retention policy expiration for settled terminal records",
    occurred_at = new Date().toISOString()
  }) {
    const scope = assertLocalActionScope(localScope);
    const cutoff = requireNonEmpty(cutoff_iso, "cutoff_iso");
    if (!Number.isFinite(Date.parse(cutoff))) {
      throw new TypeError("cutoff_iso must be a valid ISO-8601 timestamp.");
    }

    return inImmediateTx(() => {
      const eligible = db
        .prepare(
          `SELECT action_id FROM local_action_journal
           WHERE tenant_id = ?
             AND record_owner_institution_id = ?
             AND device_id = ?
             AND lifecycle_state IN ('ACCEPTED', 'REJECTED')
             AND updated_at < ?
           ORDER BY device_sequence ASC`
        )
        .all(scope.tenant_id, scope.institution_id, scope.device_id, cutoff);

      const actionIds = eligible.map((r) => r.action_id);
      if (actionIds.length === 0) {
        return Object.freeze({ purged_count: 0, purged_action_ids: Object.freeze([]) });
      }

      // Temporarily drop delete triggers inside BEGIN IMMEDIATE, purge settled rows, and restore triggers
      db.exec("DROP TRIGGER IF EXISTS local_action_transitions_no_delete;");
      db.exec("DROP TRIGGER IF EXISTS local_action_journal_no_delete;");

      const delTransitions = db.prepare("DELETE FROM local_action_transitions WHERE action_id = ?");
      const delJournal = db.prepare("DELETE FROM local_action_journal WHERE action_id = ?");
      for (const id of actionIds) {
        delTransitions.run(id);
        delJournal.run(id);
      }

      db.exec(`
        CREATE TRIGGER local_action_journal_no_delete
        BEFORE DELETE ON local_action_journal
        BEGIN
          SELECT RAISE(ABORT, 'local action journal records cannot be deleted');
        END;
        CREATE TRIGGER local_action_transitions_no_delete
        BEFORE DELETE ON local_action_transitions
        BEGIN
          SELECT RAISE(ABORT, 'local action transitions are append-only');
        END;
      `);

      db.prepare(`
        INSERT INTO local_journal_retention_audit (
          purge_id, tenant_id, institution_id, device_id,
          purged_action_ids_json, purged_count, cutoff_iso, reason, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `purge-${randomUUID()}`,
        scope.tenant_id,
        scope.institution_id,
        scope.device_id,
        JSON.stringify(actionIds),
        actionIds.length,
        cutoff,
        reason,
        occurred_at
      );

      return Object.freeze({
        purged_count: actionIds.length,
        purged_action_ids: Object.freeze(actionIds)
      });
    });
  }

  function close() {
    if (!closed) {
      closed = true;
      if (ownsDatabase) {
        db.close();
      }
    }
  }

  return Object.freeze({
    appendAction,
    getAction,
    listActions,
    appendTransition,
    applyVerifiedServerTransition,
    getTransitionHistory,
    getQueuedActions,
    verifyScopeIntegrity,
    purgeExpiredTerminalActions,
    close
  });
}
