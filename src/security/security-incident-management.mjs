// Stage 10.2 / 11.4 security incident management.
//
// Reference behaviour for OMNIED-ARCH-SECOPS-001 (proposed, not approved) and
// UEP-ADR-015 5.13 (proposed); no conformance is claimed:
// - lifecycle states and transitions follow section 8; nothing closes itself
//   (8.2): only a person can close an incident, after it is resolved, with
//   closure criteria and a post-incident review by someone other than the
//   response owner (ADR-015 5.13 incident learning);
// - a report is not a confirmed finding until triaged and classified (9.3);
//   severity must come from the institution's severity taxonomy (7.7), and
//   with no taxonomy classification is refused;
// - only the response owner and assigned investigators can read an incident
//   (9.4, 10.4); the reporter is withheld from everyone but the owner (9.5);
// - evidence keeps source, collector, times, a sha256 digest and known
//   limitations, in a hash chain (10.3);
// - containment uses the listed controls (11.2), names its scope (11.3), and
//   cannot weaken safeguarding without a named fallback (11.4); emergency
//   containment needs a later review by someone else (11.5);
// - external notifications need the authority that approved them (13.3, 13.4);
// - nothing is described as resolved before it is (13.5).
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const INCIDENT_STATUS = Object.freeze({
  REPORTED: "REPORTED", TRIAGE: "TRIAGE", CLASSIFIED: "CLASSIFIED", ASSIGNED: "ASSIGNED", INVESTIGATING: "INVESTIGATING",
  CONTAINMENT_IN_PROGRESS: "CONTAINMENT_IN_PROGRESS", CONTAINED: "CONTAINED", ERADICATION_IN_PROGRESS: "ERADICATION_IN_PROGRESS",
  RECOVERY_IN_PROGRESS: "RECOVERY_IN_PROGRESS", MONITORING: "MONITORING", RESOLVED: "RESOLVED", CLOSED: "CLOSED", REOPENED: "REOPENED",
});
const S = INCIDENT_STATUS;
// Section 8 order. CLASSIFIED and ASSIGNED have their own methods; CLOSED and
// REOPENED too.
const TRANSITIONS = Object.freeze({
  REPORTED: ["TRIAGE"],
  TRIAGE: [],
  CLASSIFIED: [],
  ASSIGNED: ["INVESTIGATING"],
  INVESTIGATING: ["CONTAINMENT_IN_PROGRESS", "RESOLVED"],
  CONTAINMENT_IN_PROGRESS: ["CONTAINED"],
  CONTAINED: ["ERADICATION_IN_PROGRESS", "RECOVERY_IN_PROGRESS"],
  ERADICATION_IN_PROGRESS: ["RECOVERY_IN_PROGRESS"],
  RECOVERY_IN_PROGRESS: ["MONITORING"],
  MONITORING: ["RESOLVED", "INVESTIGATING"],
  RESOLVED: [],
  CLOSED: [],
  REOPENED: ["INVESTIGATING"],
});
export const CONTAINMENT_CONTROLS = Object.freeze([
  "REVOKE_CREDENTIALS", "SUSPEND_ACCOUNTS", "RESTRICT_DEVICES", "BLOCK_INTEGRATIONS", "DISABLE_EXTENSIONS", "ISOLATE_SERVICES",
  "RESTRICT_NETWORK", "SUSPEND_EXPORTS", "REVOKE_SIGNING_KEYS", "ROTATE_SECRETS", "RESTRICT_WORKFLOWS", "SUSPEND_DEPLOYMENT_ARTIFACTS",
]);
const GENESIS = "0".repeat(64);
const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/;

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  return value.trim();
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS sec_incidents (
      tenant_id TEXT NOT NULL, incident_id TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL,
      reported_by TEXT, reported_anonymously INTEGER NOT NULL, reported_at TEXT NOT NULL,
      classification_json TEXT, owner_ref TEXT, closure_json TEXT,
      PRIMARY KEY (tenant_id, incident_id)
    );
    CREATE TABLE IF NOT EXISTS sec_incident_investigators (
      tenant_id TEXT NOT NULL, incident_id TEXT NOT NULL, investigator_ref TEXT NOT NULL, scope TEXT NOT NULL, added_by TEXT NOT NULL,
      PRIMARY KEY (tenant_id, incident_id, investigator_ref)
    );
    CREATE TABLE IF NOT EXISTS sec_incident_entries (
      tenant_id TEXT NOT NULL, incident_id TEXT NOT NULL, sequence INTEGER NOT NULL, entry_type TEXT NOT NULL,
      actor_ref TEXT NOT NULL, recorded_at TEXT NOT NULL, detail_json TEXT NOT NULL, prev_hash TEXT NOT NULL, entry_hash TEXT NOT NULL,
      PRIMARY KEY (tenant_id, incident_id, sequence)
    );
    CREATE TRIGGER IF NOT EXISTS trg_sec_entries_immutable BEFORE UPDATE ON sec_incident_entries
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: incident entries are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_sec_entries_no_delete BEFORE DELETE ON sec_incident_entries
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: incident entries cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_sec_incidents_no_delete BEFORE DELETE ON sec_incidents
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: incidents cannot be deleted.'); END;
  `);
}

export function createSecurityIncidentManagement({ dbPath = ":memory:", sharedServices = null, severityTaxonomy = null, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();
  const tenantOf = (context) => requireText(context?.tenant_id, "context.tenant_id");

  async function authorize(context, action, incidentId) {
    requireText(context?.actor_ref, "context.actor_ref");
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "security_operations", action, resource_ref: `security_incident:${incidentId}`,
        actor_context: { actor_ref: context.actor_ref, actor_type: context.actor_type ?? null, tenant_id: context.tenant_id, institution_id: context.institution_id ?? null, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${decision?.reason ?? "DENY"}).`);
  }

  function requireHuman(context, label) {
    if (isAutomatedActor(context)) throw new Error(`HUMAN_AUTHORITY_REQUIRED: ${label} must be done by an accountable person.`);
  }

  function load(tenantId, incidentId) {
    const row = db.prepare("SELECT * FROM sec_incidents WHERE tenant_id = ? AND incident_id = ?").get(tenantId, incidentId);
    if (!row) throw new Error(`SECURITY_INCIDENT_NOT_FOUND: ${incidentId}`);
    return row;
  }

  function isInvestigator(tenantId, incidentId, ref) {
    return Boolean(db.prepare("SELECT 1 FROM sec_incident_investigators WHERE tenant_id = ? AND incident_id = ? AND investigator_ref = ?").get(tenantId, incidentId, ref));
  }

  // 9.4 and 10.4: before assignment, the people the institution authorizes to
  // triage; after, only the owner and the investigators they add.
  async function requireAccess(context, row, action) {
    await authorize(context, action, row.incident_id);
    if (row.owner_ref && row.owner_ref !== context.actor_ref && !isInvestigator(row.tenant_id, row.incident_id, context.actor_ref)) {
      throw new Error(`SECURITY_INCIDENT_ACCESS_RESTRICTED: ${context.actor_ref} is not on incident ${row.incident_id}.`);
    }
  }

  function append(tenantId, incidentId, type, actorRef, detail) {
    const last = db.prepare("SELECT sequence, entry_hash FROM sec_incident_entries WHERE tenant_id = ? AND incident_id = ? ORDER BY sequence DESC LIMIT 1").get(tenantId, incidentId);
    const sequence = last ? last.sequence + 1 : 1;
    const prev = last ? last.entry_hash : GENESIS;
    const at = iso();
    const body = { incident_id: incidentId, sequence, entry_type: type, actor_ref: actorRef, recorded_at: at, detail };
    const hash = createHash("sha256").update(prev).update(canonical(body)).digest("hex");
    db.prepare("INSERT INTO sec_incident_entries (tenant_id, incident_id, sequence, entry_type, actor_ref, recorded_at, detail_json, prev_hash, entry_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(tenantId, incidentId, sequence, type, actorRef, at, canonical(detail), prev, hash);
  }

  // Moves the incident only if it is still in the state the caller checked.
  // Two people acting at once cannot both win: the second is refused.
  function setStatus(tenantId, incidentId, fromStatus, status, actorRef, detail = {}) {
    const changed = db.prepare("UPDATE sec_incidents SET status = ? WHERE tenant_id = ? AND incident_id = ? AND status = ?").run(status, tenantId, incidentId, fromStatus).changes;
    if (changed !== 1) throw new Error(`SECURITY_INCIDENT_CONCURRENT_CHANGE: ${incidentId} is no longer ${fromStatus}.`);
    append(tenantId, incidentId, `STATUS_${status}`, actorRef, detail);
  }

  function entries(tenantId, incidentId) {
    return db.prepare("SELECT * FROM sec_incident_entries WHERE tenant_id = ? AND incident_id = ? ORDER BY sequence").all(tenantId, incidentId);
  }

  return Object.freeze({
    // People and detection systems can report. Reporting confirms nothing.
    async reportIncident({ context, incidentId, title, description, anonymous = false }) {
      const tenantId = tenantOf(context);
      const id = requireText(incidentId, "incidentId");
      const t = requireText(title, "title");
      const d = requireText(description, "description");
      await authorize(context, "security.report_incident", id);
      if (db.prepare("SELECT 1 FROM sec_incidents WHERE tenant_id = ? AND incident_id = ?").get(tenantId, id)) throw new Error(`SECURITY_INCIDENT_EXISTS: ${id}`);
      db.prepare("INSERT INTO sec_incidents (tenant_id, incident_id, title, status, reported_by, reported_anonymously, reported_at) VALUES (?, ?, ?, 'REPORTED', ?, ?, ?)")
        .run(tenantId, id, t, anonymous ? null : context.actor_ref, anonymous ? 1 : 0, iso());
      append(tenantId, id, "REPORTED", anonymous ? "anonymous" : context.actor_ref, { description: d, reported_by_automation: isAutomatedActor(context) });
      return Object.freeze({ incident_id: id, status: S.REPORTED, confirmed: false });
    },

    async transitionIncident({ context, incidentId, toStatus, note }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.transition_incident");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      const text = requireText(note, "note");
      if (!(TRANSITIONS[row.status] ?? []).includes(toStatus)) throw new Error(`SECURITY_INCIDENT_TRANSITION_FORBIDDEN: ${row.status} cannot move to ${toStatus}.`);
      await requireAccess(context, row, "security.transition_incident");
      setStatus(tenantId, incidentId, row.status, toStatus, context.actor_ref, { note: text });
      return Object.freeze({ incident_id: incidentId, status: toStatus });
    },

    // 7.6 and 7.7: an authorized person classifies after triage, using the
    // institution's severity taxonomy.
    async classifyIncident({ context, incidentId, classification }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.classify_incident");
      if (!Array.isArray(severityTaxonomy) || severityTaxonomy.length === 0) throw new Error("INCIDENT_SEVERITY_TAXONOMY_MISSING: the institution has not defined severity classes.");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if (row.status !== S.TRIAGE && row.status !== S.REOPENED) throw new Error(`SECURITY_INCIDENT_TRANSITION_FORBIDDEN: classify after triage, not from ${row.status}.`);
      const c = classification ?? {};
      if (!severityTaxonomy.includes(c.severity)) throw new Error(`INVALID_FIELD: severity must be one of the institution's classes (${severityTaxonomy.join(", ")}).`);
      for (const f of ["personal_data_involved", "learner_safety_at_risk", "compromise_ongoing"]) {
        if (typeof c[f] !== "boolean") throw new Error(`INVALID_FIELD: classification.${f} must be true or false.`);
      }
      const value = {
        severity: c.severity, category: requireText(c.category, "classification.category"), scope: requireText(c.scope, "classification.scope"),
        confidence: requireText(c.confidence, "classification.confidence"),
        affected_assets: (c.affected_assets ?? []).map((a) => requireText(a, "affected_assets[]")),
        affected_institutions: (c.affected_institutions ?? []).map((a) => requireText(a, "affected_institutions[]")),
        personal_data_involved: c.personal_data_involved, learner_safety_at_risk: c.learner_safety_at_risk, compromise_ongoing: c.compromise_ongoing,
      };
      await requireAccess(context, row, "security.classify_incident");
      setStatus(tenantId, incidentId, row.status, S.CLASSIFIED, context.actor_ref, value);
      db.prepare("UPDATE sec_incidents SET classification_json = ? WHERE tenant_id = ? AND incident_id = ?").run(JSON.stringify(value), tenantId, incidentId);
      return Object.freeze({ incident_id: incidentId, status: S.CLASSIFIED, classification: Object.freeze(value) });
    },

    async assignIncident({ context, incidentId, ownerRef }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.assign_incident");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if (row.status !== S.CLASSIFIED) throw new Error(`SECURITY_INCIDENT_TRANSITION_FORBIDDEN: assign after classification, not from ${row.status}.`);
      const owner = requireText(ownerRef, "ownerRef");
      if (isAutomatedActor({ actor_ref: owner })) throw new Error("HUMAN_AUTHORITY_REQUIRED: an incident owner must be a person.");
      await requireAccess(context, row, "security.assign_incident");
      setStatus(tenantId, incidentId, S.CLASSIFIED, S.ASSIGNED, context.actor_ref, { owner_ref: owner });
      db.prepare("UPDATE sec_incidents SET owner_ref = ? WHERE tenant_id = ? AND incident_id = ?").run(owner, tenantId, incidentId);
      return Object.freeze({ incident_id: incidentId, status: S.ASSIGNED, owner_ref: owner });
    },

    // 10.2 and 10.4: the owner adds investigators for a stated scope.
    async addInvestigator({ context, incidentId, investigatorRef, scope }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.add_investigator");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if (row.owner_ref !== context.actor_ref) throw new Error("SECURITY_INCIDENT_OWNER_REQUIRED: only the response owner adds investigators.");
      const ref = requireText(investigatorRef, "investigatorRef");
      const why = requireText(scope, "scope");
      await authorize(context, "security.add_investigator", incidentId);
      db.prepare("INSERT OR IGNORE INTO sec_incident_investigators (tenant_id, incident_id, investigator_ref, scope, added_by) VALUES (?, ?, ?, ?, ?)").run(tenantId, incidentId, ref, why, context.actor_ref);
      append(tenantId, incidentId, "INVESTIGATOR_ADDED", context.actor_ref, { investigator_ref: ref, scope: why });
      return Object.freeze({ incident_id: incidentId, investigator_ref: ref });
    },

    // 10.3: evidence with its source, collector, times, digest and limits.
    async addEvidence({ context, incidentId, evidence }) {
      const tenantId = tenantOf(context);
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if (row.status === S.CLOSED) throw new Error("SECURITY_INCIDENT_CLOSED: reopen the incident to add evidence.");
      const e = evidence ?? {};
      if (typeof e.digest !== "string" || !SHA256_DIGEST.test(e.digest)) throw new Error("INVALID_FIELD: evidence.digest must be sha256: followed by 64 lowercase hex characters.");
      const value = {
        evidence_ref: requireText(e.evidence_ref, "evidence.evidence_ref"), source: requireText(e.source, "evidence.source"),
        collected_at: requireText(e.collected_at, "evidence.collected_at"), event_time: e.event_time ?? null, digest: e.digest,
        known_limitations: requireText(e.known_limitations, "evidence.known_limitations"),
        collected_by_automation: isAutomatedActor(context),
      };
      await requireAccess(context, row, "security.add_evidence");
      if (load(tenantId, incidentId).status === S.CLOSED) throw new Error("SECURITY_INCIDENT_CLOSED: the incident closed while this evidence was being added; reopen it first.");
      append(tenantId, incidentId, "EVIDENCE_ADDED", context.actor_ref, value);
      return Object.freeze({ incident_id: incidentId, evidence_ref: value.evidence_ref });
    },

    // 11.1 to 11.5.
    async recordContainmentAction({ context, incidentId, action }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.contain");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if (row.status !== S.CONTAINMENT_IN_PROGRESS && !(action?.emergency === true && [S.REPORTED, S.TRIAGE, S.CLASSIFIED, S.ASSIGNED, S.INVESTIGATING].includes(row.status))) {
        throw new Error(`SECURITY_INCIDENT_TRANSITION_FORBIDDEN: containment is recorded during containment, or as emergency containment, not from ${row.status}.`);
      }
      const a = action ?? {};
      if (!CONTAINMENT_CONTROLS.includes(a.control)) throw new Error(`INVALID_FIELD: control must be one of ${CONTAINMENT_CONTROLS.join(", ")}.`);
      if (!Array.isArray(a.scope) || a.scope.length === 0) throw new Error("INVALID_FIELD: containment must name its scope (11.3).");
      if (typeof a.affects_safeguarding !== "boolean") throw new Error("INVALID_FIELD: affects_safeguarding must be true or false.");
      if (a.affects_safeguarding) requireText(a.safeguarding_fallback_ref, "safeguarding_fallback_ref (11.4: containment cannot silently remove safeguarding)");
      const value = {
        action_id: requireText(a.action_id, "action.action_id"), control: a.control, scope: a.scope.map((s) => requireText(s, "scope[]")),
        justification: requireText(a.justification, "action.justification"), emergency: a.emergency === true,
        affects_safeguarding: a.affects_safeguarding, safeguarding_fallback_ref: a.safeguarding_fallback_ref ?? null,
        authority_ref: requireText(a.authority_ref, "action.authority_ref"),
      };
      await requireAccess(context, row, a.emergency === true ? "security.emergency_contain" : "security.contain");
      if (load(tenantId, incidentId).status !== row.status) throw new Error(`SECURITY_INCIDENT_CONCURRENT_CHANGE: ${incidentId} is no longer ${row.status}.`);
      if (entries(tenantId, incidentId).some((x) => x.entry_type === "CONTAINMENT_ACTION" && JSON.parse(x.detail_json).action_id === value.action_id)) {
        throw new Error(`SECURITY_CONTAINMENT_ACTION_EXISTS: ${value.action_id}`);
      }
      append(tenantId, incidentId, "CONTAINMENT_ACTION", context.actor_ref, value);
      return Object.freeze({ incident_id: incidentId, action_id: value.action_id, review_required: value.emergency });
    },

    async reviewEmergencyContainment({ context, incidentId, actionId, upheld, note }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.review_emergency_containment");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      const all = entries(tenantId, incidentId);
      const act = all.find((x) => x.entry_type === "CONTAINMENT_ACTION" && JSON.parse(x.detail_json).action_id === actionId);
      if (!act || JSON.parse(act.detail_json).emergency !== true) throw new Error(`SECURITY_EMERGENCY_ACTION_NOT_FOUND: ${actionId}`);
      if (act.actor_ref === context.actor_ref) throw new Error("SECURITY_REVIEW_INDEPENDENCE_REQUIRED: the person who acted cannot review the emergency action.");
      if (all.some((x) => x.entry_type === "EMERGENCY_CONTAINMENT_REVIEWED" && JSON.parse(x.detail_json).action_id === actionId)) throw new Error(`SECURITY_EMERGENCY_ACTION_ALREADY_REVIEWED: ${actionId}`);
      if (typeof upheld !== "boolean") throw new Error("INVALID_FIELD: upheld must be true or false.");
      const text = requireText(note, "note");
      await requireAccess(context, row, "security.review_emergency_containment");
      if (entries(tenantId, incidentId).some((x) => x.entry_type === "EMERGENCY_CONTAINMENT_REVIEWED" && JSON.parse(x.detail_json).action_id === actionId)) throw new Error(`SECURITY_EMERGENCY_ACTION_ALREADY_REVIEWED: ${actionId}`);
      append(tenantId, incidentId, "EMERGENCY_CONTAINMENT_REVIEWED", context.actor_ref, { action_id: actionId, upheld, note: text });
      return Object.freeze({ incident_id: incidentId, action_id: actionId, upheld });
    },

    // 13.3 and 13.4: an external notification records who authorized it, to
    // whom, how, and which content version.
    async recordNotification({ context, incidentId, notification }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.record_notification");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if ([S.REPORTED, S.TRIAGE].includes(row.status)) throw new Error("SECURITY_INCIDENT_NOT_ASSESSED: notifications follow classification.");
      const n = notification ?? {};
      if (typeof n.content_digest !== "string" || !SHA256_DIGEST.test(n.content_digest)) throw new Error("INVALID_FIELD: notification.content_digest must be a sha256 digest of the content sent.");
      const value = {
        authority_ref: requireText(n.authority_ref, "notification.authority_ref"), recipient: requireText(n.recipient, "notification.recipient"),
        channel: requireText(n.channel, "notification.channel"), sent_at: requireText(n.sent_at, "notification.sent_at"),
        content_digest: n.content_digest, delivery_evidence_ref: n.delivery_evidence_ref ?? null,
      };
      await requireAccess(context, row, "security.record_notification");
      append(tenantId, incidentId, "NOTIFICATION_RECORDED", context.actor_ref, value);
      return Object.freeze({ incident_id: incidentId, recorded: true });
    },

    // 8.2 and ADR-015 5.13: only a person closes, only once resolved, with
    // closure criteria, corrective actions and a review by someone other than
    // the response owner. Emergency actions must all have been reviewed.
    async closeIncident({ context, incidentId, closureCriteria, postIncidentReview }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.close_incident");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if (row.status !== S.RESOLVED) throw new Error(`SECURITY_INCIDENT_NOT_RESOLVED: ${incidentId} is ${row.status}; it cannot close.`);
      const criteria = requireText(closureCriteria, "closureCriteria");
      const r = postIncidentReview ?? {};
      const reviewer = requireText(r.reviewer_ref, "postIncidentReview.reviewer_ref");
      if (reviewer !== context.actor_ref) throw new Error("INVALID_FIELD: the post-incident reviewer must be the person closing the incident.");
      if (reviewer === row.owner_ref) throw new Error("SECURITY_REVIEW_INDEPENDENCE_REQUIRED: the response owner cannot review their own incident.");
      if (!Array.isArray(r.corrective_actions)) throw new Error("INVALID_FIELD: postIncidentReview.corrective_actions must be a list (it may be empty only with a reason).");
      if (r.corrective_actions.length === 0) requireText(r.no_action_reason, "postIncidentReview.no_action_reason");
      const all = entries(tenantId, incidentId);
      const emergencies = all.filter((x) => x.entry_type === "CONTAINMENT_ACTION" && JSON.parse(x.detail_json).emergency === true).map((x) => JSON.parse(x.detail_json).action_id);
      const reviewed = new Set(all.filter((x) => x.entry_type === "EMERGENCY_CONTAINMENT_REVIEWED").map((x) => JSON.parse(x.detail_json).action_id));
      const pending = emergencies.filter((a) => !reviewed.has(a));
      if (pending.length > 0) throw new Error(`SECURITY_EMERGENCY_REVIEW_PENDING: ${pending.join(", ")}`);
      await authorize(context, "security.close_incident", incidentId);
      const closure = {
        closure_criteria: criteria, reviewer_ref: reviewer,
        corrective_actions: r.corrective_actions.map((a) => requireText(a, "corrective_actions[]")),
        no_action_reason: r.no_action_reason ?? null, risk_and_recovery_plan_updates: r.risk_and_recovery_plan_updates ?? null,
      };
      const now2 = entries(tenantId, incidentId);
      const reviewedNow = new Set(now2.filter((x) => x.entry_type === "EMERGENCY_CONTAINMENT_REVIEWED").map((x) => JSON.parse(x.detail_json).action_id));
      const pendingNow = now2.filter((x) => x.entry_type === "CONTAINMENT_ACTION" && JSON.parse(x.detail_json).emergency === true).map((x) => JSON.parse(x.detail_json).action_id).filter((a) => !reviewedNow.has(a));
      if (pendingNow.length > 0) throw new Error(`SECURITY_EMERGENCY_REVIEW_PENDING: ${pendingNow.join(", ")}`);
      setStatus(tenantId, incidentId, S.RESOLVED, S.CLOSED, context.actor_ref, closure);
      db.prepare("UPDATE sec_incidents SET closure_json = ? WHERE tenant_id = ? AND incident_id = ?").run(JSON.stringify(closure), tenantId, incidentId);
      return Object.freeze({ incident_id: incidentId, status: S.CLOSED });
    },

    async reopenIncident({ context, incidentId, reason }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "security.reopen_incident");
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      if (row.status !== S.RESOLVED && row.status !== S.CLOSED) throw new Error(`SECURITY_INCIDENT_TRANSITION_FORBIDDEN: only resolved or closed incidents reopen, not ${row.status}.`);
      const why = requireText(reason, "reason");
      await authorize(context, "security.reopen_incident", incidentId);
      setStatus(tenantId, incidentId, row.status, S.REOPENED, context.actor_ref, { reason: why });
      return Object.freeze({ incident_id: incidentId, status: S.REOPENED });
    },

    async getIncident({ context, incidentId }) {
      const tenantId = tenantOf(context);
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      await requireAccess(context, row, "security.read_incident");
      const ownerView = row.owner_ref === context.actor_ref;
      return Object.freeze({
        incident_id: row.incident_id, title: row.title, status: row.status, owner_ref: row.owner_ref,
        reported_by: row.reported_anonymously ? "ANONYMOUS" : ownerView ? row.reported_by : "WITHHELD",
        classification: row.classification_json ? JSON.parse(row.classification_json) : null,
        closure: row.closure_json ? JSON.parse(row.closure_json) : null,
        entries: Object.freeze(entries(tenantId, incidentId).map((e) => Object.freeze({
          sequence: e.sequence, entry_type: e.entry_type, actor_ref: e.entry_type === "REPORTED" && !ownerView ? "WITHHELD" : e.actor_ref,
          recorded_at: e.recorded_at, detail: JSON.parse(e.detail_json),
        }))),
      });
    },

    // 13.5: what may be said about the incident to people outside the response.
    async getPublicAssurance({ context, incidentId }) {
      const tenantId = tenantOf(context);
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      await authorize(context, "security.read_incident_status", incidentId);
      const settled = row.status === S.RESOLVED || row.status === S.CLOSED;
      return Object.freeze({ incident_id: incidentId, assurance: settled ? row.status : "ASSESSMENT_INCOMPLETE", may_describe_as_resolved: settled });
    },

    async verifyIncidentEvidence({ context, incidentId }) {
      const tenantId = tenantOf(context);
      const row = load(tenantId, requireText(incidentId, "incidentId"));
      await requireAccess(context, row, "security.read_incident");
      let prev = GENESIS;
      const list = entries(tenantId, incidentId);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const body = { incident_id: e.incident_id, sequence: e.sequence, entry_type: e.entry_type, actor_ref: e.actor_ref, recorded_at: e.recorded_at, detail: JSON.parse(e.detail_json) };
        const hash = createHash("sha256").update(prev).update(canonical(body)).digest("hex");
        if (e.sequence !== i + 1 || e.prev_hash !== prev || e.entry_hash !== hash) return Object.freeze({ intact: false, broken_at_sequence: e.sequence });
        prev = e.entry_hash;
      }
      return Object.freeze({ intact: true, entries_checked: list.length, head_hash: prev });
    },

    // Chain heads for evidence checkpoints (threat model G-03). Returns only
    // hashes, lengths and integrity, never incident content, so the
    // checkpointing role does not need to be on each restricted incident.
    async listEvidenceChainHeads({ context }) {
      const tenantId = tenantOf(context);
      await authorize(context, "security.checkpoint_evidence", "*");
      const ids = db.prepare("SELECT incident_id FROM sec_incidents WHERE tenant_id = ? ORDER BY incident_id").all(tenantId).map((r) => r.incident_id);
      return Object.freeze(ids.map((incidentId) => {
        let prev = GENESIS;
        let broken = null;
        const list = entries(tenantId, incidentId);
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          const body = { incident_id: e.incident_id, sequence: e.sequence, entry_type: e.entry_type, actor_ref: e.actor_ref, recorded_at: e.recorded_at, detail: JSON.parse(e.detail_json) };
          const hash = createHash("sha256").update(prev).update(canonical(body)).digest("hex");
          if (broken === null && (e.sequence !== i + 1 || e.prev_hash !== prev || e.entry_hash !== hash)) broken = e.sequence;
          prev = e.entry_hash;
        }
        return Object.freeze({ chain_id: incidentId, length: list.length, head_hash: prev, intact: broken === null, broken_at_sequence: broken });
      }));
    },

    async evidenceHashAt({ context, chainId, sequence }) {
      const tenantId = tenantOf(context);
      await authorize(context, "security.checkpoint_evidence", "*");
      const row = db.prepare("SELECT entry_hash FROM sec_incident_entries WHERE tenant_id = ? AND incident_id = ? AND sequence = ?").get(tenantId, requireText(chainId, "chainId"), sequence);
      return row ? row.entry_hash : null;
    },

    close() {
      db.close();
    },
  });
}
