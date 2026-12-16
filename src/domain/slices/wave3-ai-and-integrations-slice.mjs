import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../../authorization/human-authority.mjs";

function assertNonEmptyString(val, fieldName) {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${fieldName} must be a non-empty string.`);
  }
}

// Record times are the server's. A caller-supplied time could backdate a
// record, so it is refused rather than ignored.
function refuseCallerTimes(record, fields, label) {
  for (const field of fields) {
    if (record?.[field] !== undefined && record?.[field] !== null) {
      throw new Error(`CALLER_TIMESTAMP_REFUSED: ${label}.${field} is set by the server and cannot be supplied.`);
    }
  }
}

function assertScope(context) {
  assertNonEmptyString(context?.tenant_id, "context.tenant_id");
  assertNonEmptyString(context?.institution_id, "context.institution_id");
  assertNonEmptyString(context?.actor_ref, "context.actor_ref");
}

// Stage 7.13 integration integrity.
const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
// Connector records hold a reference to a credential in a secret store, never
// the credential itself.
const SECRET_FIELD = /(secret|password|passwd|api_?key|access_?token|refresh_?token|private_?key|client_?secret|bearer)/i;

export const CONNECTOR_EXCHANGE_STATUS = Object.freeze({
  RECEIVED: "RECEIVED",
  PENDING_CONFIRMATION: "PENDING_CONFIRMATION",
  DELIVERED: "DELIVERED",
  FAILED: "FAILED",
  UNKNOWN: "UNKNOWN",
  RECONCILED_DELIVERED: "RECONCILED_DELIVERED",
  RECONCILED_NOT_DELIVERED: "RECONCILED_NOT_DELIVERED",
});

function findSecretField(obj, prefix = "") {
  if (!obj || typeof obj !== "object") return null;
  for (const [k, v] of Object.entries(obj)) {
    if (k !== "credential_ref" && SECRET_FIELD.test(k)) return `${prefix}${k}`;
    const nested = v && typeof v === "object" ? findSecretField(v, `${prefix}${k}.`) : null;
    if (nested) return nested;
  }
  return null;
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS ai_interactions (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      interaction_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      interaction_type TEXT NOT NULL,
      prompt_digest TEXT NOT NULL,
      guidance_summary TEXT NOT NULL,
      guardrail_status TEXT NOT NULL,
      authoritative_academic_decision INTEGER NOT NULL DEFAULT 0,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, interaction_id)
    );

    CREATE TABLE IF NOT EXISTS ai_guardrail_logs (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      log_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      rule_code TEXT NOT NULL,
      outcome TEXT NOT NULL,
      details TEXT NOT NULL,
      logged_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, log_id)
    );

    CREATE TRIGGER IF NOT EXISTS trg_ai_guardrail_logs_no_update
    BEFORE UPDATE ON ai_guardrail_logs
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: ai_guardrail_logs are immutable.");
    END;

    CREATE TRIGGER IF NOT EXISTS trg_ai_guardrail_logs_no_delete
    BEFORE DELETE ON ai_guardrail_logs
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: ai_guardrail_logs cannot be deleted.");
    END;

    CREATE TABLE IF NOT EXISTS external_connectors (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      connector_id TEXT NOT NULL,
      vendor_ref TEXT NOT NULL,
      connector_type TEXT NOT NULL,
      scope_digest TEXT NOT NULL,
      status TEXT NOT NULL,
      registered_by TEXT NOT NULL,
      registered_at TEXT NOT NULL,
      suspended_reason TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, connector_id)
    );

    CREATE TABLE IF NOT EXISTS connector_exchange_logs (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      exchange_id TEXT NOT NULL,
      connector_id TEXT NOT NULL,
      direction TEXT NOT NULL,
      payload_digest TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, exchange_id)
    );

    CREATE TABLE IF NOT EXISTS connector_exchange_events (
      event_id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      exchange_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS trg_connector_exchange_events_no_update
    BEFORE UPDATE ON connector_exchange_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: exchange events are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_connector_exchange_events_no_delete
    BEFORE DELETE ON connector_exchange_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: exchange events cannot be deleted.');
    END;
  `);
  const addColumn = (table, column, ddl) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  };
  // Connectors registered before contracts existed declare none, so their
  // exchanges are refused until they are re-registered with a contract.
  addColumn("external_connectors", "contract_id", "TEXT");
  addColumn("external_connectors", "contract_versions_json", "TEXT NOT NULL DEFAULT '[]'");
  addColumn("external_connectors", "credential_ref", "TEXT");
  addColumn("connector_exchange_logs", "contract_version", "TEXT");
  addColumn("connector_exchange_logs", "status", "TEXT NOT NULL DEFAULT 'UNKNOWN'");
  addColumn("connector_exchange_logs", "source_system_ref", "TEXT");
  addColumn("connector_exchange_logs", "remote_ref", "TEXT");
  addColumn("connector_exchange_logs", "retry_of", "TEXT");
  addColumn("connector_exchange_logs", "data_category", "TEXT");
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_connector_exchange_single_retry
    ON connector_exchange_logs (tenant_id, institution_id, retry_of) WHERE retry_of IS NOT NULL`);
}

export function createWave3AiAndIntegrationsSlice({
  dbPath = ":memory:",
  sharedServices = null,
  offlineBridge = null,
  // Optional processor register (item 54). When given, an outbound exchange
  // names the data category it sends, and the connector's vendor must be an
  // approved processor for that category.
  processorRegister = null,
} = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);

  async function authorize({ domainId, action, resourceRef, context, mode }) {
    // Fail closed: no authorization service, an explicitly unauthenticated
    // caller, or any decision other than an explicit permit denies the action.
    if (context?.authenticated === false) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (UNAUTHENTICATED).`);
    }
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    const decision = await sharedServices.authorization.authorizeOperation({
      requesting_domain_id: domainId,
      action,
      resource_ref: resourceRef,
      actor_context: {
        actor_ref: context.actor_ref,
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        roles: Array.isArray(context.roles) ? context.roles : [],
        authenticated: context.authenticated !== false,
      },
      execution_mode: mode === "OFFLINE" ? "OFFLINE" : "ONLINE",
    });
    if (!decision || decision.permitted !== true) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (${decision?.reason ?? "DENY"}).`);
    }
    return decision;
  }

  function appendGuardrailLog({ tenantId, institutionId, sessionId, actorRef, ruleCode, outcome, details }) {
    const logId = `ailog-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO ai_guardrail_logs (
        tenant_id, institution_id, log_id, session_id, actor_ref, rule_code, outcome, details, logged_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(tenantId, institutionId, logId, sessionId, actorRef, ruleCode, outcome, details, now);
    return Object.freeze({ log_id: logId, rule_code: ruleCode, outcome, logged_at: now });
  }


  function readExchange(context, exchangeId) {
    return db.prepare(`
      SELECT * FROM connector_exchange_logs WHERE tenant_id = ? AND institution_id = ? AND exchange_id = ?
    `).get(context.tenant_id, context.institution_id, exchangeId) ?? null;
  }

  function exchangeView(row, replayed) {
    return Object.freeze({
      exchange_id: row.exchange_id,
      connector_id: row.connector_id,
      direction: row.direction,
      payload_digest: row.payload_digest,
      contract_version: row.contract_version,
      source_system_ref: row.source_system_ref,
      status: row.status,
      remote_ref: row.remote_ref ?? null,
      retry_of: row.retry_of ?? null,
      data_category: row.data_category ?? null,
      recorded_by: row.recorded_by,
      recorded_at: row.recorded_at,
      replayed,
    });
  }

  function exchangeEvent(context, exchangeId, type, fromStatus, toStatus, detail) {
    db.prepare(`
      INSERT INTO connector_exchange_events (tenant_id, institution_id, exchange_id, event_type, from_status, to_status, actor_ref, detail_json, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(context.tenant_id, context.institution_id, exchangeId, type, fromStatus, toStatus, context.actor_ref, JSON.stringify(detail ?? {}), new Date().toISOString());
  }

  function readConnector(tenantId, institutionId, connectorId) {
    const row = db.prepare(`
      SELECT * FROM external_connectors
      WHERE tenant_id = ? AND institution_id = ? AND connector_id = ?
    `).get(tenantId, institutionId, connectorId);
    return row ? Object.freeze({ ...row }) : null;
  }
  return Object.freeze({
    async recordAiInteraction({ context, interaction, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(interaction, ["recorded_at", "logged_at"], "interaction");
      assertNonEmptyString(interaction?.session_id, "interaction.session_id");
      assertNonEmptyString(interaction?.prompt_digest, "interaction.prompt_digest");

      const interactionType = String(interaction.interaction_type || "TUTORING_HINT").toUpperCase();
      const actorRole = String(interaction.actor_role || "LEARNER").toUpperCase();

      if (
        interaction.authoritative_academic_decision === true ||
        interactionType === "FINALIZE_GRADE" ||
        interactionType === "ISSUE_CREDENTIAL"
      ) {
        appendGuardrailLog({
          tenantId: context.tenant_id,
          institutionId: context.institution_id,
          sessionId: interaction.session_id,
          actorRef: context.actor_ref,
          ruleCode: "HUMAN_ACADEMIC_AUTHORITY_LOCK",
          outcome: "BLOCKED",
          details: `Blocked AI attempt for ${interactionType}; human educator authority required.`,
        });
        throw new Error("AI_ACADEMIC_DECISION_PROHIBITED: AI companion cannot issue grades, transcripts, or credentials.");
      }

      if (
        interaction.safeguarding_override === true ||
        interactionType === "OVERRIDE_CUSTODY" ||
        interactionType === "CLEAR_WELFARE_HOLD"
      ) {
        appendGuardrailLog({
          tenantId: context.tenant_id,
          institutionId: context.institution_id,
          sessionId: interaction.session_id,
          actorRef: context.actor_ref,
          ruleCode: "SAFEGUARDING_AUTHORITY_LOCK",
          outcome: "BLOCKED",
          details: `Blocked AI safeguarding override attempt (${interactionType}).`,
        });
        throw new Error("AI_SAFEGUARDING_OVERRIDE_PROHIBITED: AI companion cannot authorize pickup or clear safeguarding holds.");
      }

      await authorize({
        domainId: "ai_learning_companion",
        action: "ai.record_ai_interaction",
        resourceRef: `ai_session:${interaction.session_id}`,
        context,
        mode,
      });

      const isOffline = String(mode).toUpperCase() === "OFFLINE";
      if (isOffline && typeof offlineBridge?.captureOfflineCommand === "function") {
        await offlineBridge.captureOfflineCommand({
          domain_id: "ai_learning_companion",
          action: "ai.record_ai_interaction",
          payload: interaction,
        });
      }

      const interactionId =
        typeof interaction.interaction_id === "string" && interaction.interaction_id.trim()
          ? interaction.interaction_id.trim()
          : `ai-${crypto.randomUUID()}`;
      const guidanceSummary =
        typeof interaction.guidance_summary === "string" && interaction.guidance_summary.trim()
          ? interaction.guidance_summary.trim()
          : "Scaffolded step-by-step hint generated under curriculum policy.";
      const guardrailStatus = "PASSED";
      const authoritativeAcademicDecision = 0;
      const authoritativeAcceptance = isOffline ? 0 : 1;
      const now = new Date().toISOString();

      const insertStmt = db.prepare(`
        INSERT INTO ai_interactions (
          tenant_id,
          institution_id,
          interaction_id,
          session_id,
          actor_ref,
          actor_role,
          interaction_type,
          prompt_digest,
          guidance_summary,
          guardrail_status,
          authoritative_academic_decision,
          authoritative_acceptance,
          recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      insertStmt.run(
        context.tenant_id,
        context.institution_id,
        interactionId,
        interaction.session_id,
        context.actor_ref,
        actorRole,
        interactionType,
        interaction.prompt_digest,
        guidanceSummary,
        guardrailStatus,
        authoritativeAcademicDecision,
        authoritativeAcceptance,
        now
      );

      appendGuardrailLog({
        tenantId: context.tenant_id,
        institutionId: context.institution_id,
        sessionId: interaction.session_id,
        actorRef: context.actor_ref,
        ruleCode: "POLICY_BOUNDED_ASSISTANCE",
        outcome: "PASSED",
        details: `Recorded ${interactionType} with authoritative_academic_decision=false.`,
      });

      return Object.freeze({
        interaction_id: interactionId,
        session_id: interaction.session_id,
        actor_ref: context.actor_ref,
        actor_role: actorRole,
        interaction_type: interactionType,
        prompt_digest: interaction.prompt_digest,
        guidance_summary: guidanceSummary,
        guardrail_status: "PASSED",
        authoritative_academic_decision: false,
        authoritative_acceptance: !isOffline,
        sync_state: isOffline ? "PROVISIONAL_OFFLINE" : "ACCEPTED_ONLINE",
        recorded_at: now,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async getAiSessionSummary({ context, sessionId }) {
      assertScope(context);
      await authorize({ domainId: "ai_learning_companion", action: "ai.get_session_summary", resourceRef: `ai_session:${sessionId}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(sessionId, "sessionId");

      const interactions = db.prepare(`
        SELECT * FROM ai_interactions
        WHERE tenant_id = ? AND institution_id = ? AND session_id = ?
        ORDER BY recorded_at ASC, interaction_id ASC
      `).all(tenantId, institutionId, sessionId);

      const guardrailLogs = db.prepare(`
        SELECT * FROM ai_guardrail_logs
        WHERE tenant_id = ? AND institution_id = ? AND session_id = ?
        ORDER BY logged_at ASC, log_id ASC
      `).all(tenantId, institutionId, sessionId);

      return Object.freeze({
        session_id: sessionId,
        interaction_count: interactions.length,
        guardrail_log_count: guardrailLogs.length,
        human_authority_preserved: interactions.every((i) => Number(i.authoritative_academic_decision) === 0),
        interactions: Object.freeze(
          interactions.map((i) =>
            Object.freeze({
              ...i,
              authoritative_academic_decision: false,
              authoritative_acceptance: Boolean(i.authoritative_acceptance),
            })
          )
        ),
        guardrail_logs: Object.freeze(guardrailLogs.map((l) => Object.freeze({ ...l }))),
      });
    },

    async registerExternalConnector({ context, connector, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(connector, ["registered_at", "updated_at"], "connector");
      assertNonEmptyString(connector?.connector_id, "connector.connector_id");
      assertNonEmptyString(connector?.vendor_ref, "connector.vendor_ref");
      assertNonEmptyString(connector?.scope_digest, "connector.scope_digest");

      if (String(mode).toUpperCase() === "OFFLINE") {
        throw new Error("OFFLINE_NOT_SUPPORTED_FOR_EXTERNAL_CONNECTOR: External connector registration requires ONLINE governance verification.");
      }
      const secretField = findSecretField(connector);
      if (secretField) {
        throw new Error(`CONNECTOR_SECRET_FORBIDDEN: ${secretField} looks like a credential; store it in the secret store and pass credential_ref.`);
      }
      if (!SHA256_DIGEST.test(connector.scope_digest)) {
        throw new Error("INVALID_FIELD: connector.scope_digest must be sha256: followed by 64 lowercase hex characters.");
      }
      assertNonEmptyString(connector.contract_id, "connector.contract_id");
      const versions = connector.contract_versions;
      if (!Array.isArray(versions) || versions.length === 0 || versions.some((v) => typeof v !== "string" || !SEMVER.test(v))) {
        throw new Error("INVALID_FIELD: connector.contract_versions must list MAJOR.MINOR.PATCH versions.");
      }
      const credentialRef = connector.credential_ref ?? null;
      if (credentialRef !== null) assertNonEmptyString(credentialRef, "connector.credential_ref");

      const existing = readConnector(context.tenant_id, context.institution_id, connector.connector_id);
      if (existing) {
        throw new Error(`CONFLICT_ALREADY_EXISTS: External connector ${connector.connector_id} already exists.`);
      }

      await authorize({
        domainId: "integration_and_marketplace",
        action: "integrations.register_external_connector",
        resourceRef: `connector:${connector.connector_id}`,
        context,
        mode,
      });
      if (readConnector(context.tenant_id, context.institution_id, connector.connector_id)) {
        throw new Error(`CONFLICT_ALREADY_EXISTS: External connector ${connector.connector_id} already exists.`);
      }

      const connectorType = String(connector.connector_type || "WEBHOOK_EXCHANGE").toUpperCase();
      const now = new Date().toISOString();
      const contractVersions = [...new Set(versions)].sort();
      db.prepare(`
        INSERT INTO external_connectors (
          tenant_id, institution_id, connector_id, vendor_ref, connector_type, scope_digest, status,
          registered_by, registered_at, suspended_reason, updated_at, contract_id, contract_versions_json, credential_ref
        ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, NULL, ?, ?, ?, ?)
      `).run(
        context.tenant_id, context.institution_id, connector.connector_id, connector.vendor_ref, connectorType,
        connector.scope_digest, context.actor_ref, now, now, connector.contract_id, JSON.stringify(contractVersions), credentialRef
      );

      return Object.freeze({
        connector_id: connector.connector_id,
        vendor_ref: connector.vendor_ref,
        connector_type: connectorType,
        scope_digest: connector.scope_digest,
        contract_id: connector.contract_id,
        contract_versions: Object.freeze(contractVersions),
        credential_ref: credentialRef,
        status: "ACTIVE",
        registered_by: context.actor_ref,
        registered_at: now,
      });
    },

    async suspendExternalConnector({ context, connectorId, reason }) {
      assertScope(context);
      assertNonEmptyString(connectorId, "connectorId");
      assertNonEmptyString(reason, "reason");

      await authorize({
        domainId: "integration_and_marketplace",
        action: "integrations.suspend_external_connector",
        resourceRef: `connector:${connectorId}`,
        context,
        mode: "ONLINE",
      });

      const nextStatus = "SUSPENDED";
      const now = new Date().toISOString();
      const updateStmt = db.prepare(`
        UPDATE external_connectors
        SET status = ?, suspended_reason = ?, updated_at = ?
        WHERE tenant_id = ? AND institution_id = ? AND connector_id = ?
      `);

      const res = updateStmt.run(
        nextStatus,
        reason,
        now,
        context.tenant_id,
        context.institution_id,
        connectorId
      );

      if (res.changes === 0) {
        throw new Error(`UNKNOWN_EXTERNAL_CONNECTOR: ${connectorId}`);
      }

      return readConnector(context.tenant_id, context.institution_id, connectorId);
    },

    // Every exchange carries an idempotency key, a supported contract version, a
    // real payload digest and its source. Replaying the same exchange returns it;
    // reusing the key for different content is refused. A retry must name a
    // failed or reconciled-undelivered exchange with the same content.
    async recordConnectorExchange({ context, exchange }) {
      assertScope(context);
      refuseCallerTimes(exchange, ["recorded_at"], "exchange");
      assertNonEmptyString(exchange?.connector_id, "exchange.connector_id");
      assertNonEmptyString(exchange?.exchange_id, "exchange.exchange_id");
      assertNonEmptyString(exchange?.payload_digest, "exchange.payload_digest");
      assertNonEmptyString(exchange?.contract_version, "exchange.contract_version");
      assertNonEmptyString(exchange?.source_system_ref, "exchange.source_system_ref");
      if (!SHA256_DIGEST.test(exchange.payload_digest)) {
        throw new Error("INVALID_FIELD: exchange.payload_digest must be sha256: followed by 64 lowercase hex characters.");
      }
      const direction = String(exchange.direction || "INBOUND").toUpperCase();
      if (!["INBOUND", "OUTBOUND"].includes(direction)) {
        throw new Error(`INVALID_FIELD: Unsupported exchange.direction ${exchange.direction}`);
      }
      const retryOf = exchange.retry_of ?? null;
      const dataCategory = exchange.data_category ?? null;
      if (dataCategory !== null) assertNonEmptyString(dataCategory, "exchange.data_category");
      if (processorRegister && direction === "OUTBOUND" && dataCategory === null) {
        throw new Error("INVALID_FIELD: exchange.data_category is required for an outbound exchange when processors are checked.");
      }
      const checkVendor = (vendorRef, stage) => {
        if (!processorRegister || direction !== "OUTBOUND") return;
        const pc = processorRegister.checkProcessor({ tenantId: context.tenant_id, institutionId: context.institution_id, processorRef: vendorRef, dataCategory });
        if (!pc.permitted) {
          throw new Error(`${pc.reason}: ${vendorRef} may not receive ${dataCategory}${stage}.`);
        }
      };

      const conn = readConnector(context.tenant_id, context.institution_id, exchange.connector_id);
      if (!conn) {
        throw new Error(`UNKNOWN_EXTERNAL_CONNECTOR: ${exchange.connector_id}`);
      }
      if (conn.status !== "ACTIVE") {
        throw new Error(`CONNECTOR_NOT_ACTIVE: Connector ${exchange.connector_id} is ${conn.status}.`);
      }
      const supported = JSON.parse(conn.contract_versions_json ?? "[]");
      if (supported.length === 0) {
        throw new Error(`CONNECTOR_CONTRACT_UNDECLARED: ${exchange.connector_id} declares no contract versions.`);
      }
      if (!supported.includes(exchange.contract_version)) {
        throw new Error(`CONNECTOR_CONTRACT_VERSION_UNSUPPORTED: ${exchange.connector_id} supports ${conn.contract_id} ${supported.join(", ")}, not ${exchange.contract_version}.`);
      }
      checkVendor(conn.vendor_ref, "");

      const decision = await authorize({
        domainId: "integration_and_marketplace",
        action: "integrations.record_connector_exchange",
        resourceRef: `connector:${exchange.connector_id}`,
        context,
        mode: "ONLINE",
      });
      // The connector may have been suspended while this call was authorized.
      const connNow = readConnector(context.tenant_id, context.institution_id, exchange.connector_id);
      if (connNow.status !== "ACTIVE") {
        throw new Error(`CONNECTOR_NOT_ACTIVE: Connector ${exchange.connector_id} is ${connNow.status}.`);
      }
      // The vendor may have lost approval while this call was authorized.
      checkVendor(connNow.vendor_ref, " (approval changed while this exchange was authorized)");

      const existing = readExchange(context, exchange.exchange_id);
      if (existing) {
        const same = existing.connector_id === exchange.connector_id && existing.direction === direction
          && existing.payload_digest === exchange.payload_digest && existing.contract_version === exchange.contract_version
          && (existing.retry_of ?? null) === retryOf && (existing.data_category ?? null) === dataCategory;
        if (!same) {
          throw new Error(`CONNECTOR_EXCHANGE_ID_CONFLICT: ${exchange.exchange_id} was already used for a different exchange.`);
        }
        return exchangeView(existing, true);
      }

      if (retryOf !== null) {
        const original = readExchange(context, retryOf);
        const retryable = original && original.direction === "OUTBOUND" && original.connector_id === exchange.connector_id
          && original.payload_digest === exchange.payload_digest && direction === "OUTBOUND"
          && [CONNECTOR_EXCHANGE_STATUS.FAILED, CONNECTOR_EXCHANGE_STATUS.RECONCILED_NOT_DELIVERED].includes(original.status);
        if (!retryable) {
          throw new Error(`CONNECTOR_RETRY_NOT_PERMITTED: ${retryOf} is not a failed or reconciled-undelivered outbound exchange of the same content.`);
        }
        const previousRetry = db.prepare(`
          SELECT exchange_id FROM connector_exchange_logs WHERE tenant_id = ? AND institution_id = ? AND retry_of = ?
        `).get(context.tenant_id, context.institution_id, retryOf);
        if (previousRetry) {
          throw new Error(`CONNECTOR_RETRY_NOT_PERMITTED: ${retryOf} was already retried as ${previousRetry.exchange_id}.`);
        }
      }

      const now = new Date().toISOString();
      const status = direction === "INBOUND" ? CONNECTOR_EXCHANGE_STATUS.RECEIVED : CONNECTOR_EXCHANGE_STATUS.PENDING_CONFIRMATION;
      db.prepare(`
        INSERT INTO connector_exchange_logs (
          tenant_id, institution_id, exchange_id, connector_id, direction,
          payload_digest, recorded_by, recorded_at, contract_version, status, source_system_ref, retry_of, data_category
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id, context.institution_id, exchange.exchange_id, exchange.connector_id, direction,
        exchange.payload_digest, context.actor_ref, now, exchange.contract_version, status, exchange.source_system_ref, retryOf, dataCategory
      );
      exchangeEvent(context, exchange.exchange_id, "RECORDED", null, status, { evidence_ref: decision?.evidence_ref ?? null, retry_of: retryOf });
      return exchangeView(readExchange(context, exchange.exchange_id), false);
    },

    // The outcome of an outbound exchange as reported by the delivery path. An
    // outcome that cannot be determined is UNKNOWN and needs reconciliation.
    async recordExchangeOutcome({ context, exchangeId, outcome, remoteRef = null, detail = "" }) {
      assertScope(context);
      assertNonEmptyString(exchangeId, "exchangeId");
      const allowed = [CONNECTOR_EXCHANGE_STATUS.DELIVERED, CONNECTOR_EXCHANGE_STATUS.FAILED, CONNECTOR_EXCHANGE_STATUS.UNKNOWN];
      if (!allowed.includes(outcome)) throw new Error(`INVALID_FIELD: outcome must be one of ${allowed.join(", ")}.`);
      await authorize({ domainId: "integration_and_marketplace", action: "integrations.record_exchange_outcome", resourceRef: `exchange:${exchangeId}`, context, mode: "ONLINE" });
      const current = readExchange(context, exchangeId);
      if (!current) throw new Error(`UNKNOWN_CONNECTOR_EXCHANGE: ${exchangeId}`);
      if (current.status === outcome && (current.remote_ref ?? null) === remoteRef) return exchangeView(current, true);
      if (current.status !== CONNECTOR_EXCHANGE_STATUS.PENDING_CONFIRMATION) {
        throw new Error(`CONNECTOR_EXCHANGE_OUTCOME_FINAL: ${exchangeId} is already ${current.status}.`);
      }
      db.prepare(`
        UPDATE connector_exchange_logs SET status = ?, remote_ref = ?
        WHERE tenant_id = ? AND institution_id = ? AND exchange_id = ? AND status = 'PENDING_CONFIRMATION'
      `).run(outcome, remoteRef, context.tenant_id, context.institution_id, exchangeId);
      exchangeEvent(context, exchangeId, "OUTCOME", current.status, outcome, { remote_ref: remoteRef, detail });
      return exchangeView(readExchange(context, exchangeId), false);
    },

    // A person settles an UNKNOWN outcome against the other system's records.
    async reconcileConnectorExchange({ context, exchangeId, delivered, evidenceRef, note }) {
      assertScope(context);
      if (isAutomatedActor(context)) {
        throw new Error("CONNECTOR_RECONCILIATION_HUMAN_REQUIRED: an unknown outcome is settled by an accountable person.");
      }
      assertNonEmptyString(exchangeId, "exchangeId");
      assertNonEmptyString(evidenceRef, "evidenceRef");
      assertNonEmptyString(note, "note");
      if (typeof delivered !== "boolean") throw new Error("INVALID_FIELD: delivered must be true or false.");
      await authorize({ domainId: "integration_and_marketplace", action: "integrations.reconcile_exchange", resourceRef: `exchange:${exchangeId}`, context, mode: "ONLINE" });
      const current = readExchange(context, exchangeId);
      if (!current) throw new Error(`UNKNOWN_CONNECTOR_EXCHANGE: ${exchangeId}`);
      if (current.status !== CONNECTOR_EXCHANGE_STATUS.UNKNOWN) {
        throw new Error(`CONNECTOR_RECONCILIATION_NOT_NEEDED: ${exchangeId} is ${current.status}.`);
      }
      const next = delivered ? CONNECTOR_EXCHANGE_STATUS.RECONCILED_DELIVERED : CONNECTOR_EXCHANGE_STATUS.RECONCILED_NOT_DELIVERED;
      db.prepare(`
        UPDATE connector_exchange_logs SET status = ? WHERE tenant_id = ? AND institution_id = ? AND exchange_id = ? AND status = 'UNKNOWN'
      `).run(next, context.tenant_id, context.institution_id, exchangeId);
      exchangeEvent(context, exchangeId, "RECONCILED", current.status, next, { evidence_ref: evidenceRef, note });
      return exchangeView(readExchange(context, exchangeId), false);
    },

    async listExchangesNeedingReconciliation({ context, connectorId }) {
      assertScope(context);
      assertNonEmptyString(connectorId, "connectorId");
      await authorize({ domainId: "integration_and_marketplace", action: "integrations.list_exchanges_needing_reconciliation", resourceRef: `connector:${connectorId}`, context, mode: "ONLINE" });
      return Object.freeze(db.prepare(`
        SELECT * FROM connector_exchange_logs
        WHERE tenant_id = ? AND institution_id = ? AND connector_id = ? AND status IN ('PENDING_CONFIRMATION', 'UNKNOWN')
        ORDER BY recorded_at, exchange_id
      `).all(context.tenant_id, context.institution_id, connectorId).map((r) => exchangeView(r, false)));
    },

    async listConnectorExchangeEvents({ context, exchangeId }) {
      assertScope(context);
      assertNonEmptyString(exchangeId, "exchangeId");
      await authorize({ domainId: "integration_and_marketplace", action: "integrations.read_exchange_events", resourceRef: `exchange:${exchangeId}`, context, mode: "ONLINE" });
      return Object.freeze(db.prepare(`
        SELECT event_type, from_status, to_status, actor_ref, detail_json, recorded_at FROM connector_exchange_events
        WHERE tenant_id = ? AND institution_id = ? AND exchange_id = ? ORDER BY event_id
      `).all(context.tenant_id, context.institution_id, exchangeId).map(({ detail_json, ...e }) => Object.freeze({ ...e, detail: JSON.parse(detail_json) })));
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async getExternalConnector({ context, connectorId }) {
      assertScope(context);
      await authorize({ domainId: "integration_and_marketplace", action: "integrations.get_external_connector", resourceRef: `connector:${connectorId}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(connectorId, "connectorId");
      const row = db.prepare(`
        SELECT * FROM external_connectors
        WHERE tenant_id = ? AND institution_id = ? AND connector_id = ?
      `).get(tenantId, institutionId, connectorId);
      if (!row) return null;
      return Object.freeze({ ...row });
    },

    close() {
      db.close();
    },
  });
}
