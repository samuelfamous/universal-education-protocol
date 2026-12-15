import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

function assertNonEmptyString(val, fieldName) {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${fieldName} must be a non-empty string.`);
  }
}

function assertScope(context) {
  assertNonEmptyString(context?.tenant_id, "context.tenant_id");
  assertNonEmptyString(context?.institution_id, "context.institution_id");
  assertNonEmptyString(context?.actor_ref, "context.actor_ref");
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
  `);
}

export function createWave3AiAndIntegrationsSlice({
  dbPath = ":memory:",
  sharedServices = null,
  offlineBridge = null,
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
      assertNonEmptyString(connector?.connector_id, "connector.connector_id");
      assertNonEmptyString(connector?.vendor_ref, "connector.vendor_ref");
      assertNonEmptyString(connector?.scope_digest, "connector.scope_digest");

      if (String(mode).toUpperCase() === "OFFLINE") {
        throw new Error("OFFLINE_NOT_SUPPORTED_FOR_EXTERNAL_CONNECTOR: External connector registration requires ONLINE governance verification.");
      }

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

      const connectorType = String(connector.connector_type || "WEBHOOK_EXCHANGE").toUpperCase();
      const initialStatus = "ACTIVE";
      const now = new Date().toISOString();

      const insertStmt = db.prepare(`
        INSERT INTO external_connectors (
          tenant_id,
          institution_id,
          connector_id,
          vendor_ref,
          connector_type,
          scope_digest,
          status,
          registered_by,
          registered_at,
          suspended_reason,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
      `);

      insertStmt.run(
        context.tenant_id,
        context.institution_id,
        connector.connector_id,
        connector.vendor_ref,
        connectorType,
        connector.scope_digest,
        initialStatus,
        context.actor_ref,
        now,
        now
      );

      return Object.freeze({
        connector_id: connector.connector_id,
        vendor_ref: connector.vendor_ref,
        connector_type: connectorType,
        scope_digest: connector.scope_digest,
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

    async recordConnectorExchange({ context, exchange }) {
      assertScope(context);
      assertNonEmptyString(exchange?.connector_id, "exchange.connector_id");
      assertNonEmptyString(exchange?.payload_digest, "exchange.payload_digest");
      const direction = String(exchange.direction || "INBOUND").toUpperCase();
      if (!["INBOUND", "OUTBOUND"].includes(direction)) {
        throw new Error(`INVALID_FIELD: Unsupported exchange.direction ${exchange.direction}`);
      }

      const conn = readConnector(context.tenant_id, context.institution_id, exchange.connector_id);
      if (!conn) {
        throw new Error(`UNKNOWN_EXTERNAL_CONNECTOR: ${exchange.connector_id}`);
      }
      if (conn.status !== "ACTIVE") {
        throw new Error(`CONNECTOR_NOT_ACTIVE: Connector ${exchange.connector_id} is ${conn.status}.`);
      }

      await authorize({
        domainId: "integration_and_marketplace",
        action: "integrations.record_connector_exchange",
        resourceRef: `connector:${exchange.connector_id}`,
        context,
        mode: "ONLINE",
      });

      const exchangeId =
        typeof exchange.exchange_id === "string" && exchange.exchange_id.trim()
          ? exchange.exchange_id.trim()
          : `xch-${crypto.randomUUID()}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO connector_exchange_logs (
          tenant_id, institution_id, exchange_id, connector_id, direction,
          payload_digest, recorded_by, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        exchangeId,
        exchange.connector_id,
        direction,
        exchange.payload_digest,
        context.actor_ref,
        now
      );

      return Object.freeze({
        exchange_id: exchangeId,
        connector_id: exchange.connector_id,
        direction,
        payload_digest: exchange.payload_digest,
        recorded_at: now,
      });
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
