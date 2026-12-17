// Stage 11.2 reliability objectives: service profiles, SLO/RPO/RTO and queue
// backlog objectives, SLI evaluation and recovery-drill verification.
//
// The plan says numerical values "must be established and approved by the
// responsible reliability decision. They must not be guessed." So this module
// holds no numbers. Every objective is proposed with the evidence it was
// chosen from and only counts once a different person approves it. Until then
// every evaluation says NO_APPROVED_OBJECTIVE, never MET.
//
// Reference behaviour for UEP-ADR-015, which is PROPOSED and not approved; no
// conformance is claimed:
// - 5.1 each service declares criticality, boundary, dependencies and SLIs;
// - 5.3 stale, unauthorized or integrity-failed results are never good events;
// - 5.4 indeterminate outcomes are reported separately, never as success;
// - 5.5 RPO and RTO per service and data class, with how they are measured;
// - scenario 3: a recovery drill meets its objectives only if event identity
//   and audit continuity survive too;
// - scenario 4: queue backlog beyond its approved limit raises an alert.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const OBJECTIVE_KIND = Object.freeze({
  SLO_TARGET: "SLO_TARGET",
  RPO_MS: "RPO_MS",
  RTO_MS: "RTO_MS",
  QUEUE_BACKLOG_MAX: "QUEUE_BACKLOG_MAX",
});
export const SLI_OUTCOME = Object.freeze({
  SUCCESS: "SUCCESS",
  ERROR: "ERROR",
  STALE: "STALE",
  UNAUTHORIZED: "UNAUTHORIZED",
  INTEGRITY_FAILED: "INTEGRITY_FAILED",
  INDETERMINATE: "INDETERMINATE",
});

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  return value.trim();
}

function validateValue(kind, value) {
  if (kind === OBJECTIVE_KIND.SLO_TARGET) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1) throw new Error("INVALID_FIELD: an SLO target is a ratio greater than 0 and at most 1.");
  } else if (!Number.isInteger(value) || value < 0) {
    throw new Error(`INVALID_FIELD: ${kind} must be a whole number of 0 or more.`);
  }
  return value;
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS rel_service_profiles (
      tenant_id TEXT NOT NULL, service_id TEXT NOT NULL, revision INTEGER NOT NULL,
      profile_json TEXT NOT NULL, status TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, decision_note TEXT,
      PRIMARY KEY (tenant_id, service_id, revision)
    );
    CREATE TABLE IF NOT EXISTS rel_objectives (
      tenant_id TEXT NOT NULL, service_id TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, revision INTEGER NOT NULL,
      value REAL NOT NULL, measurement_method TEXT NOT NULL, evidence_ref TEXT NOT NULL,
      status TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, decision_note TEXT,
      PRIMARY KEY (tenant_id, service_id, kind, subject, revision)
    );
    CREATE TABLE IF NOT EXISTS rel_drills (
      tenant_id TEXT NOT NULL, drill_id TEXT NOT NULL, service_id TEXT NOT NULL, data_class TEXT NOT NULL,
      result_json TEXT NOT NULL, recorded_by TEXT NOT NULL, recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, drill_id)
    );
    CREATE TRIGGER IF NOT EXISTS trg_rel_objectives_value_fixed
    BEFORE UPDATE OF value, measurement_method, evidence_ref, proposed_by, kind, subject ON rel_objectives
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: an objective cannot be changed; propose a new revision.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_rel_objectives_no_delete BEFORE DELETE ON rel_objectives
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: objectives cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_rel_drills_immutable BEFORE UPDATE ON rel_drills
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: drill results are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_rel_drills_no_delete BEFORE DELETE ON rel_drills
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: drill results cannot be deleted.'); END;
  `);
}

export function createReliabilityObjectives({ dbPath = ":memory:", sharedServices = null, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();
  const tenantOf = (context) => requireText(context?.tenant_id, "context.tenant_id");

  async function authorize(context, action, resourceRef) {
    requireText(context?.actor_ref, "context.actor_ref");
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "reliability_operations", action, resource_ref: resourceRef,
        actor_context: { actor_ref: context.actor_ref, tenant_id: context.tenant_id, institution_id: context.institution_id ?? null, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${decision?.reason ?? "DENY"}).`);
    return decision;
  }

  function requireHuman(context, label) {
    if (isAutomatedActor(context)) throw new Error(`HUMAN_AUTHORITY_REQUIRED: ${label} must be decided by an accountable person.`);
  }

  function approvedProfile(tenantId, serviceId) {
    const row = db.prepare("SELECT * FROM rel_service_profiles WHERE tenant_id = ? AND service_id = ? AND status = 'APPROVED' ORDER BY revision DESC LIMIT 1").get(tenantId, serviceId);
    return row ? JSON.parse(row.profile_json) : null;
  }

  function approvedObjective(tenantId, serviceId, kind, subject) {
    return db.prepare("SELECT * FROM rel_objectives WHERE tenant_id = ? AND service_id = ? AND kind = ? AND subject = ? AND status = 'APPROVED' ORDER BY revision DESC LIMIT 1")
      .get(tenantId, serviceId, kind, subject) ?? null;
  }

  function decide(table, keyWhere, keyArgs, context, approve, note, label) {
    requireHuman(context, label);
    if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
    const text = requireText(note, "note");
    const row = db.prepare(`SELECT * FROM ${table} WHERE ${keyWhere}`).get(...keyArgs);
    if (!row) throw new Error("RELIABILITY_ITEM_NOT_FOUND");
    if (row.status !== "PROPOSED") throw new Error(`RELIABILITY_ITEM_NOT_PENDING: it is ${row.status}.`);
    if (row.proposed_by === context.actor_ref) throw new Error("RELIABILITY_INDEPENDENT_APPROVAL_REQUIRED: the proposer cannot approve their own proposal.");
    return { text, status: approve ? "APPROVED" : "REJECTED" };
  }

  return Object.freeze({
    // 5.1: what the service is, how critical governance says it is, what it
    // depends on, and how each SLI is measured.
    async proposeServiceProfile({ context, profile }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "reliability.propose_profile");
      const serviceId = requireText(profile?.service_id, "profile.service_id");
      if (!Array.isArray(profile.slis) || profile.slis.length === 0) throw new Error("INVALID_FIELD: profile.slis must define at least one SLI.");
      const p = {
        service_id: serviceId,
        criticality: requireText(profile.criticality, "profile.criticality"),
        service_boundary: requireText(profile.service_boundary, "profile.service_boundary"),
        operating_window: requireText(profile.operating_window, "profile.operating_window"),
        dependencies: (profile.dependencies ?? []).map((d) => requireText(d, "dependencies[]")),
        data_classes: (profile.data_classes ?? []).map((d) => requireText(d, "data_classes[]")),
        slis: profile.slis.map((s) => ({ name: requireText(s?.name, "slis[].name"), good_event: requireText(s.good_event, "slis[].good_event"), measurement_method: requireText(s.measurement_method, "slis[].measurement_method") })),
        queues: (profile.queues ?? []).map((q) => requireText(q, "queues[]")),
      };
      await authorize(context, "reliability.propose_profile", `service:${serviceId}`);
      const last = db.prepare("SELECT MAX(revision) AS n FROM rel_service_profiles WHERE tenant_id = ? AND service_id = ?").get(tenantId, serviceId);
      const revision = (last?.n ?? 0) + 1;
      db.prepare("INSERT INTO rel_service_profiles (tenant_id, service_id, revision, profile_json, status, proposed_by, proposed_at) VALUES (?, ?, ?, ?, 'PROPOSED', ?, ?)")
        .run(tenantId, serviceId, revision, JSON.stringify(p), context.actor_ref, iso());
      return Object.freeze({ service_id: serviceId, revision, status: "PROPOSED" });
    },

    async decideServiceProfile({ context, serviceId, revision, approve, note }) {
      const tenantId = tenantOf(context);
      const d = decide("rel_service_profiles", "tenant_id = ? AND service_id = ? AND revision = ?", [tenantId, serviceId, revision], context, approve, note, "reliability.decide_profile");
      await authorize(context, "reliability.decide_profile", `service:${serviceId}`);
      db.prepare("UPDATE rel_service_profiles SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND service_id = ? AND revision = ?")
        .run(d.status, context.actor_ref, iso(), d.text, tenantId, serviceId, revision);
      return Object.freeze({ service_id: serviceId, revision, status: d.status });
    },

    // 5.2 and 5.5: a number, how it is measured and the evidence it was chosen
    // from. The subject is the SLI name, data class or queue it applies to.
    async proposeObjective({ context, serviceId, kind, subject, value, measurementMethod, evidenceRef }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "reliability.propose_objective");
      if (!Object.values(OBJECTIVE_KIND).includes(kind)) throw new Error(`INVALID_FIELD: kind must be one of ${Object.values(OBJECTIVE_KIND).join(", ")}.`);
      const sid = requireText(serviceId, "serviceId");
      const subj = requireText(subject, "subject");
      const v = validateValue(kind, value);
      const method = requireText(measurementMethod, "measurementMethod");
      const evidence = requireText(evidenceRef, "evidenceRef (the workload or risk evidence the value was chosen from)");
      const profile = approvedProfile(tenantId, sid);
      if (!profile) throw new Error(`RELIABILITY_PROFILE_NOT_APPROVED: ${sid} has no approved service profile.`);
      const known = kind === "SLO_TARGET" ? profile.slis.map((s) => s.name) : kind === "QUEUE_BACKLOG_MAX" ? profile.queues : profile.data_classes;
      if (!known.includes(subj)) throw new Error(`RELIABILITY_SUBJECT_UNKNOWN: ${subj} is not declared in ${sid}'s profile for ${kind}.`);
      await authorize(context, "reliability.propose_objective", `service:${sid}`);
      const last = db.prepare("SELECT MAX(revision) AS n FROM rel_objectives WHERE tenant_id = ? AND service_id = ? AND kind = ? AND subject = ?").get(tenantId, sid, kind, subj);
      const revision = (last?.n ?? 0) + 1;
      db.prepare("INSERT INTO rel_objectives (tenant_id, service_id, kind, subject, revision, value, measurement_method, evidence_ref, status, proposed_by, proposed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED', ?, ?)")
        .run(tenantId, sid, kind, subj, revision, v, method, evidence, context.actor_ref, iso());
      return Object.freeze({ service_id: sid, kind, subject: subj, revision, status: "PROPOSED" });
    },

    async decideObjective({ context, serviceId, kind, subject, revision, approve, note }) {
      const tenantId = tenantOf(context);
      const d = decide("rel_objectives", "tenant_id = ? AND service_id = ? AND kind = ? AND subject = ? AND revision = ?", [tenantId, serviceId, kind, subject, revision], context, approve, note, "reliability.decide_objective");
      await authorize(context, "reliability.decide_objective", `service:${serviceId}`);
      db.prepare("UPDATE rel_objectives SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND service_id = ? AND kind = ? AND subject = ? AND revision = ?")
        .run(d.status, context.actor_ref, iso(), d.text, tenantId, serviceId, kind, subject, revision);
      return Object.freeze({ service_id: serviceId, kind, subject, revision, status: d.status });
    },

    // 5.3 and 5.4: only SUCCESS is a good event. Indeterminate outcomes are
    // counted apart and never as success.
    async evaluateSli({ context, serviceId, sli, outcomes }) {
      const tenantId = tenantOf(context);
      await authorize(context, "reliability.read", `service:${serviceId}`);
      if (!Array.isArray(outcomes)) throw new Error("INVALID_FIELD: outcomes must be a list.");
      const counts = Object.fromEntries(Object.values(SLI_OUTCOME).map((k) => [k, 0]));
      for (const o of outcomes) {
        if (!(o in counts)) throw new Error(`INVALID_FIELD: unknown SLI outcome ${o}.`);
        counts[o] += 1;
      }
      const determinate = outcomes.length - counts.INDETERMINATE;
      const ratio = determinate === 0 ? null : counts.SUCCESS / determinate;
      const objective = approvedObjective(tenantId, serviceId, "SLO_TARGET", sli);
      let status;
      if (!objective) status = "NO_APPROVED_OBJECTIVE";
      else if (ratio === null) status = "NO_DETERMINATE_EVENTS";
      else status = ratio >= objective.value ? "MET" : "NOT_MET";
      return Object.freeze({ service_id: serviceId, sli, status, good_ratio: ratio, counts: Object.freeze(counts), indeterminate_unresolved: counts.INDETERMINATE, objective: objective ? objective.value : null });
    },

    // Scenario 4: compare a queue's backlog with its approved limit.
    async evaluateQueueBacklog({ context, serviceId, queue, backlog }) {
      const tenantId = tenantOf(context);
      await authorize(context, "reliability.read", `service:${serviceId}`);
      if (!Number.isInteger(backlog) || backlog < 0) throw new Error("INVALID_FIELD: backlog must be a whole number of 0 or more.");
      const objective = approvedObjective(tenantId, serviceId, "QUEUE_BACKLOG_MAX", queue);
      const status = !objective ? "NO_APPROVED_OBJECTIVE" : backlog > objective.value ? "ALERT" : "WITHIN_LIMIT";
      return Object.freeze({ service_id: serviceId, queue, backlog, status, limit: objective ? objective.value : null });
    },

    // Scenario 3: a recovery drill meets its objectives only if measured
    // recovery time and data-loss window are within the approved RTO and RPO
    // and every expected event came back with its identity and the audit
    // chain intact. The result is recorded either way.
    async recordRecoveryDrill({ context, drillId, serviceId, dataClass, drill }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "reliability.record_drill");
      const id = requireText(drillId, "drillId");
      const sid = requireText(serviceId, "serviceId");
      const dc = requireText(dataClass, "dataClass");
      for (const f of ["rto_measured_ms", "rpo_measured_ms"]) {
        if (typeof drill?.[f] !== "number" || !Number.isFinite(drill[f]) || drill[f] < 0) throw new Error(`INVALID_FIELD: drill.${f} must be a measured number of milliseconds.`);
      }
      const evidence = requireText(drill.evidence_ref, "drill.evidence_ref");
      if (!Array.isArray(drill.expected_event_ids) || !Array.isArray(drill.restored_event_ids)) throw new Error("INVALID_FIELD: drill must list expected and restored event ids.");
      if (typeof drill.audit_chain_intact !== "boolean") throw new Error("INVALID_FIELD: drill.audit_chain_intact must be true or false.");
      await authorize(context, "reliability.record_drill", `service:${sid}`);
      if (db.prepare("SELECT 1 FROM rel_drills WHERE tenant_id = ? AND drill_id = ?").get(tenantId, id)) throw new Error(`RELIABILITY_DRILL_EXISTS: ${id}`);
      const rto = approvedObjective(tenantId, sid, "RTO_MS", dc);
      const rpo = approvedObjective(tenantId, sid, "RPO_MS", dc);
      const restored = new Set(drill.restored_event_ids);
      const missing = drill.expected_event_ids.filter((e) => !restored.has(e));
      const findings = [];
      if (!rto) findings.push("NO_APPROVED_RTO");
      else if (drill.rto_measured_ms > rto.value) findings.push("RTO_EXCEEDED");
      if (!rpo) findings.push("NO_APPROVED_RPO");
      else if (drill.rpo_measured_ms > rpo.value) findings.push("RPO_EXCEEDED");
      if (missing.length > 0) findings.push("EVENTS_MISSING_AFTER_RESTORE");
      if (!drill.audit_chain_intact) findings.push("AUDIT_CONTINUITY_BROKEN");
      const status = !rto || !rpo ? "NO_APPROVED_OBJECTIVE" : findings.length === 0 ? "MET" : "NOT_MET";
      const result = {
        drill_id: id, service_id: sid, data_class: dc, status, findings, missing_event_ids: missing,
        rto_measured_ms: drill.rto_measured_ms, rpo_measured_ms: drill.rpo_measured_ms,
        rto_objective_ms: rto ? rto.value : null, rpo_objective_ms: rpo ? rpo.value : null, evidence_ref: evidence,
      };
      db.prepare("INSERT INTO rel_drills (tenant_id, drill_id, service_id, data_class, result_json, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(tenantId, id, sid, dc, JSON.stringify(result), context.actor_ref, iso());
      return Object.freeze({ ...result, findings: Object.freeze(findings), missing_event_ids: Object.freeze(missing) });
    },

    close() {
      db.close();
    },
  });
}
