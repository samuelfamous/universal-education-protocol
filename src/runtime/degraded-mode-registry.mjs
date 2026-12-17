// Stage 11.1 service degradation: degraded modes are approved in advance and
// can never weaken protected controls.
//
// Reference behaviour for UEP-ADR-015 5.11, which is PROPOSED and not
// approved; no conformance is claimed: "Degraded modes MUST be explicitly
// approved by workflow and risk. Safeguarding and authorization requirements
// MUST NOT be silently weakened to preserve availability."
// - A mode names its service, the workflows it affects, exactly what it
//   relaxes, and the risk acceptance it rests on. It is usable only once a
//   person other than its author approves it.
// - A mode that relaxes a protected control (authorization, safeguarding,
//   audit, tenant isolation, human decision authority) is refused outright.
// - Activation is recorded with its reason. Automation may activate a mode
//   only if its approval allowed that; ending a mode is always recorded.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const PROTECTED_CONTROLS = Object.freeze([
  "AUTHORIZATION",
  "AUTHENTICATION",
  "SAFEGUARDING_ALERTING",
  "SAFEGUARDING_ACCESS_RESTRICTION",
  "AUDIT",
  "TENANT_ISOLATION",
  "HUMAN_DECISION_AUTHORITY",
]);

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  return value.trim();
}

function requireList(list, field) {
  if (!Array.isArray(list) || list.length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty list.`);
  return [...new Set(list.map((v) => requireText(v, `${field}[]`)))].sort();
}

export function createDegradedModeRegistry({ dbPath = ":memory:", sharedServices = null, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS degraded_modes (
      tenant_id TEXT NOT NULL, mode_id TEXT NOT NULL, service_id TEXT NOT NULL, workflows_json TEXT NOT NULL,
      relaxes_json TEXT NOT NULL, description TEXT NOT NULL, risk_acceptance_ref TEXT NOT NULL,
      allow_automatic_activation INTEGER NOT NULL, status TEXT NOT NULL, proposed_by TEXT NOT NULL,
      decided_by TEXT, decision_note TEXT, active INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (tenant_id, mode_id)
    );
    CREATE TABLE IF NOT EXISTS degraded_mode_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, mode_id TEXT NOT NULL, event_type TEXT NOT NULL,
      actor_ref TEXT NOT NULL, detail_json TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS trg_degraded_terms_fixed
    BEFORE UPDATE OF service_id, workflows_json, relaxes_json, risk_acceptance_ref, allow_automatic_activation, proposed_by ON degraded_modes
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: a degraded mode cannot be changed; define a new one.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_degraded_events_immutable BEFORE UPDATE ON degraded_mode_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: degraded mode events are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_degraded_events_no_delete BEFORE DELETE ON degraded_mode_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: degraded mode events cannot be deleted.'); END;
  `);
  const iso = () => new Date(now()).toISOString();
  const tenantOf = (context) => requireText(context?.tenant_id, "context.tenant_id");

  async function authorize(context, action, modeId) {
    requireText(context?.actor_ref, "context.actor_ref");
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "reliability_operations", action, resource_ref: `degraded_mode:${modeId}`,
        actor_context: { actor_ref: context.actor_ref, actor_type: context.actor_type ?? null, tenant_id: context.tenant_id, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${decision?.reason ?? "DENY"}).`);
  }

  function requireHuman(context, label) {
    if (isAutomatedActor(context)) throw new Error(`HUMAN_AUTHORITY_REQUIRED: ${label} must be decided by an accountable person.`);
  }

  function load(tenantId, modeId) {
    const row = db.prepare("SELECT * FROM degraded_modes WHERE tenant_id = ? AND mode_id = ?").get(tenantId, modeId);
    if (!row) throw new Error(`DEGRADED_MODE_NOT_FOUND: ${modeId}`);
    return row;
  }

  function event(tenantId, modeId, type, actorRef, detail) {
    db.prepare("INSERT INTO degraded_mode_events (tenant_id, mode_id, event_type, actor_ref, detail_json, at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(tenantId, modeId, type, actorRef, JSON.stringify(detail ?? {}), iso());
  }

  return Object.freeze({
    async defineDegradedMode({ context, mode }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "reliability.define_degraded_mode");
      const id = requireText(mode?.mode_id, "mode.mode_id");
      const relaxes = requireList(mode.relaxes, "mode.relaxes");
      const weakened = relaxes.filter((r) => PROTECTED_CONTROLS.includes(r.toUpperCase()));
      if (weakened.length > 0) throw new Error(`DEGRADED_MODE_WEAKENS_PROTECTED_CONTROL: ${weakened.join(", ")} can never be relaxed to keep a service available.`);
      const row = {
        service_id: requireText(mode.service_id, "mode.service_id"),
        workflows: requireList(mode.workflows, "mode.workflows"),
        description: requireText(mode.description, "mode.description"),
        risk_acceptance_ref: requireText(mode.risk_acceptance_ref, "mode.risk_acceptance_ref"),
        allow_automatic_activation: mode.allow_automatic_activation === true,
      };
      await authorize(context, "reliability.define_degraded_mode", id);
      if (db.prepare("SELECT 1 FROM degraded_modes WHERE tenant_id = ? AND mode_id = ?").get(tenantId, id)) throw new Error(`DEGRADED_MODE_EXISTS: ${id}`);
      db.prepare("INSERT INTO degraded_modes (tenant_id, mode_id, service_id, workflows_json, relaxes_json, description, risk_acceptance_ref, allow_automatic_activation, status, proposed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED', ?)")
        .run(tenantId, id, row.service_id, JSON.stringify(row.workflows), JSON.stringify(relaxes), row.description, row.risk_acceptance_ref, row.allow_automatic_activation ? 1 : 0, context.actor_ref);
      event(tenantId, id, "DEFINED", context.actor_ref, { ...row, relaxes });
      return Object.freeze({ mode_id: id, status: "PROPOSED" });
    },

    async decideDegradedMode({ context, modeId, approve, note }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "reliability.decide_degraded_mode");
      const row = load(tenantId, requireText(modeId, "modeId"));
      if (row.status !== "PROPOSED") throw new Error(`DEGRADED_MODE_NOT_PENDING: ${modeId} is ${row.status}.`);
      if (row.proposed_by === context.actor_ref) throw new Error("DEGRADED_MODE_INDEPENDENT_APPROVAL_REQUIRED: the author cannot approve their own mode.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "reliability.decide_degraded_mode", modeId);
      const status = approve ? "APPROVED" : "REJECTED";
      const changed = db.prepare("UPDATE degraded_modes SET status = ?, decided_by = ?, decision_note = ? WHERE tenant_id = ? AND mode_id = ? AND status = 'PROPOSED'").run(status, context.actor_ref, text, tenantId, modeId).changes;
      if (changed !== 1) throw new Error(`DEGRADED_MODE_NOT_PENDING: ${modeId} was decided by someone else meanwhile.`);
      event(tenantId, modeId, status, context.actor_ref, { note: text });
      return Object.freeze({ mode_id: modeId, status });
    },

    async activateDegradedMode({ context, modeId, reason, triggerRef = null }) {
      const tenantId = tenantOf(context);
      const row = load(tenantId, requireText(modeId, "modeId"));
      if (row.status !== "APPROVED") throw new Error(`DEGRADED_MODE_NOT_APPROVED: ${modeId} is ${row.status}.`);
      if (isAutomatedActor(context) && row.allow_automatic_activation !== 1) throw new Error("HUMAN_AUTHORITY_REQUIRED: this degraded mode was not approved for automatic activation.");
      if (row.active === 1) throw new Error(`DEGRADED_MODE_ALREADY_ACTIVE: ${modeId}`);
      const why = requireText(reason, "reason");
      await authorize(context, "reliability.activate_degraded_mode", modeId);
      const changed = db.prepare("UPDATE degraded_modes SET active = 1 WHERE tenant_id = ? AND mode_id = ? AND status = 'APPROVED' AND active = 0").run(tenantId, modeId).changes;
      if (changed !== 1) throw new Error(`DEGRADED_MODE_ALREADY_ACTIVE: ${modeId} was activated, or its approval changed, meanwhile.`);
      event(tenantId, modeId, "ACTIVATED", context.actor_ref, { reason: why, trigger_ref: triggerRef, automatic: isAutomatedActor(context) });
      return Object.freeze({ mode_id: modeId, active: true });
    },

    async endDegradedMode({ context, modeId, reason }) {
      const tenantId = tenantOf(context);
      const row = load(tenantId, requireText(modeId, "modeId"));
      if (row.active !== 1) throw new Error(`DEGRADED_MODE_NOT_ACTIVE: ${modeId}`);
      const why = requireText(reason, "reason");
      await authorize(context, "reliability.end_degraded_mode", modeId);
      const changed = db.prepare("UPDATE degraded_modes SET active = 0 WHERE tenant_id = ? AND mode_id = ? AND active = 1").run(tenantId, modeId).changes;
      if (changed !== 1) throw new Error(`DEGRADED_MODE_NOT_ACTIVE: ${modeId} was ended by someone else meanwhile.`);
      event(tenantId, modeId, "ENDED", context.actor_ref, { reason: why });
      return Object.freeze({ mode_id: modeId, active: false });
    },

    // What a workflow may relax right now. Protected controls are never listed.
    async getWorkflowDegradation({ context, serviceId, workflow }) {
      const tenantId = tenantOf(context);
      await authorize(context, "reliability.read", `${serviceId}/${workflow}`);
      const rows = db.prepare("SELECT * FROM degraded_modes WHERE tenant_id = ? AND service_id = ? AND status = 'APPROVED' AND active = 1").all(tenantId, requireText(serviceId, "serviceId"));
      const hits = rows.filter((r) => JSON.parse(r.workflows_json).includes(workflow));
      return Object.freeze({
        service_id: serviceId, workflow, degraded: hits.length > 0,
        active_modes: Object.freeze(hits.map((r) => r.mode_id)),
        relaxed: Object.freeze([...new Set(hits.flatMap((r) => JSON.parse(r.relaxes_json)))].sort()),
        protected_controls_unchanged: PROTECTED_CONTROLS,
      });
    },

    async listDegradedModeEvents({ context, modeId }) {
      const tenantId = tenantOf(context);
      await authorize(context, "reliability.read", modeId);
      return db.prepare("SELECT event_type, actor_ref, detail_json, at FROM degraded_mode_events WHERE tenant_id = ? AND mode_id = ? ORDER BY seq").all(tenantId, modeId)
        .map((r) => Object.freeze({ event_type: r.event_type, actor_ref: r.actor_ref, detail: JSON.parse(r.detail_json), at: r.at }));
    },

    close() {
      db.close();
    },
  });
}
