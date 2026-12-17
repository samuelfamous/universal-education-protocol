// Stage 8.2 AI interaction with educational data, and Stage 8.4 "AI
// recommendations must be distinguishable from authoritative decisions" and
// "human overrides must be attributable and auditable".
//
// - Purpose-bound access: an AI system sees data only for an approved purpose
//   that names the AI systems, the data category and the exact fields allowed.
// - Minimization: everything outside those fields is removed before the AI
//   sees it.
// - Provenance: every access records which records were used (with a digest of
//   what the AI saw); every output records which accesses it was built from.
// - Uncertainty: every output carries a written uncertainty statement.
// - Authority: outputs are always labelled AI-generated and non-authoritative.
//   Only a named person can adopt, modify or reject one, with a reason.
// No purposes, fields, confidence thresholds or retention periods are set here.
//
// Model governance follows UEP-ADR-017, which is PROPOSED and not approved; no
// conformance is claimed:
// - 5.4 model identity: AI systems are registered with their provider, and
//   each model version with its model id, version, configuration profile and
//   risk tier. Accesses and outputs record the exact version used.
// - 5.9 and 5.14 evaluation and vendor change: a new version is unusable until
//   a person other than its proposer records an evaluation. A failed
//   evaluation blocks it and the previous approved version stays in use.
// - 5.6 training: data is used for training only under a purpose that names a
//   documented training basis.
// - 5.10 risk tiering: purposes and versions carry the risk tier governance
//   gave them. The tiers themselves are not defined here.
// - 5.13 incidents: anyone can report an AI incident, and a person can
//   suspend an AI system, which stops all its data access at once.
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const AI_OUTPUT_KINDS = Object.freeze(["RECOMMENDATION", "SUMMARY", "DRAFT", "ANALYSIS", "FORECAST", "SEARCH_RESULT"]);
export const AI_OUTPUT_DISPOSITIONS = Object.freeze(["ADOPTED", "MODIFIED", "REJECTED"]);
const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/;

// Record times are the server's. A caller-supplied time could backdate a
// record, so it is refused rather than ignored.
function refuseCallerTimes(record, fields, label) {
  for (const field of fields) {
    if (record?.[field] !== undefined && record?.[field] !== null) {
      throw new Error(`CALLER_TIMESTAMP_REFUSED: ${label}.${field} is set by the server and cannot be supplied.`);
    }
  }
}

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  return value.trim();
}

function requireTextList(list, field) {
  if (!Array.isArray(list) || list.length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty list.`);
  return [...new Set(list.map((v) => requireText(v, `${field}[]`)))].sort();
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS ai_purposes (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, purpose_id TEXT NOT NULL,
      description TEXT NOT NULL, use_case TEXT NOT NULL, lawful_basis TEXT NOT NULL, risk_tier TEXT NOT NULL, training_basis_ref TEXT,
      data_category TEXT NOT NULL, allowed_fields_json TEXT NOT NULL, ai_systems_json TEXT NOT NULL,
      status TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, decision_note TEXT,
      PRIMARY KEY (tenant_id, institution_id, purpose_id)
    );
    CREATE TABLE IF NOT EXISTS ai_data_accesses (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, access_id TEXT NOT NULL,
      purpose_id TEXT NOT NULL, ai_system_ref TEXT NOT NULL, data_category TEXT NOT NULL,
      inputs_json TEXT NOT NULL, removed_fields_json TEXT NOT NULL, accessed_at TEXT NOT NULL, evidence_ref TEXT,
      system_version_no INTEGER NOT NULL, data_use TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, access_id)
    );
    CREATE TABLE IF NOT EXISTS ai_outputs (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, output_id TEXT NOT NULL,
      ai_system_ref TEXT NOT NULL, purpose_id TEXT NOT NULL, output_kind TEXT NOT NULL,
      output_digest TEXT NOT NULL, access_ids_json TEXT NOT NULL, uncertainty_statement TEXT NOT NULL,
      known_limitations TEXT, created_at TEXT NOT NULL, system_version_no INTEGER NOT NULL, model_identity_json TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, output_id)
    );
    CREATE TABLE IF NOT EXISTS ai_output_dispositions (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, output_id TEXT NOT NULL,
      disposition TEXT NOT NULL, decided_by TEXT NOT NULL, decision_ref TEXT, reason TEXT NOT NULL, decided_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, output_id)
    );
    CREATE TABLE IF NOT EXISTS ai_systems (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, system_ref TEXT NOT NULL,
      provider_ref TEXT NOT NULL, description TEXT NOT NULL, status TEXT NOT NULL,
      registered_by TEXT NOT NULL, registered_at TEXT NOT NULL, suspended_by TEXT, suspended_at TEXT, suspension_reason TEXT,
      PRIMARY KEY (tenant_id, institution_id, system_ref)
    );
    CREATE TABLE IF NOT EXISTS ai_system_versions (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, system_ref TEXT NOT NULL, version_no INTEGER NOT NULL,
      model_id TEXT NOT NULL, model_version TEXT NOT NULL, configuration_profile_ref TEXT NOT NULL, risk_tier TEXT NOT NULL,
      change_summary TEXT NOT NULL, status TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      evaluation_ref TEXT, evaluated_by TEXT, evaluated_at TEXT, evaluation_note TEXT,
      PRIMARY KEY (tenant_id, institution_id, system_ref, version_no)
    );
    CREATE TABLE IF NOT EXISTS ai_incidents (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, incident_id TEXT NOT NULL,
      system_ref TEXT NOT NULL, output_id TEXT, description TEXT NOT NULL, reported_by TEXT NOT NULL, reported_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, incident_id)
    );
    CREATE TRIGGER IF NOT EXISTS trg_ai_versions_terms_fixed
    BEFORE UPDATE OF model_id, model_version, configuration_profile_ref, risk_tier, change_summary, proposed_by, proposed_at ON ai_system_versions
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: a model version cannot be changed; propose a new one.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_versions_no_delete BEFORE DELETE ON ai_system_versions
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: model versions cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_incidents_immutable BEFORE UPDATE ON ai_incidents
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: AI incidents are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_incidents_no_delete BEFORE DELETE ON ai_incidents
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: AI incidents cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_accesses_immutable BEFORE UPDATE ON ai_data_accesses
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: AI data accesses are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_accesses_no_delete BEFORE DELETE ON ai_data_accesses
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: AI data accesses cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_outputs_immutable BEFORE UPDATE ON ai_outputs
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: AI outputs are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_outputs_no_delete BEFORE DELETE ON ai_outputs
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: AI outputs cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_dispositions_immutable BEFORE UPDATE ON ai_output_dispositions
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: human dispositions are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_ai_dispositions_no_delete BEFORE DELETE ON ai_output_dispositions
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: human dispositions cannot be deleted.'); END;
  `);
}

// processorRegister (optional): when given, an AI provider receives a data
// category only while it is an approved processor for that category.
export function createAiDataGovernance({ dbPath = ":memory:", sharedServices = null, processorRegister = null, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();

  function scope(context) {
    return [requireText(context?.tenant_id, "context.tenant_id"), requireText(context?.institution_id, "context.institution_id")];
  }

  async function authorize(context, action, resourceRef, extra = {}) {
    requireText(context?.actor_ref, "context.actor_ref");
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "ai_learning_companion",
        action,
        resource_ref: resourceRef,
        actor_context: { actor_ref: context.actor_ref, actor_type: context.actor_type ?? null, tenant_id: context.tenant_id, institution_id: context.institution_id, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true, ...extra },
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

  function loadPurpose(context, purposeId) {
    const row = db.prepare("SELECT * FROM ai_purposes WHERE tenant_id = ? AND institution_id = ? AND purpose_id = ?").get(...scope(context), purposeId);
    if (!row) throw new Error(`AI_PURPOSE_NOT_FOUND: ${purposeId}`);
    return { ...row, allowed_fields: JSON.parse(row.allowed_fields_json), ai_systems: JSON.parse(row.ai_systems_json) };
  }

  // The version an AI system may use right now: registered, not suspended, and
  // its latest version that passed evaluation.
  function activeVersion(context, systemRef) {
    const [tenantId, institutionId] = scope(context);
    const sys = db.prepare("SELECT * FROM ai_systems WHERE tenant_id = ? AND institution_id = ? AND system_ref = ?").get(tenantId, institutionId, systemRef);
    if (!sys) throw new Error(`AI_SYSTEM_NOT_REGISTERED: ${systemRef}`);
    if (sys.status !== "ACTIVE") throw new Error(`AI_SYSTEM_SUSPENDED: ${systemRef} (${sys.suspension_reason}).`);
    const v = db.prepare("SELECT * FROM ai_system_versions WHERE tenant_id = ? AND institution_id = ? AND system_ref = ? AND status = 'APPROVED' ORDER BY version_no DESC LIMIT 1")
      .get(tenantId, institutionId, systemRef);
    if (!v) throw new Error(`AI_SYSTEM_VERSION_NOT_APPROVED: ${systemRef} has no evaluated version.`);
    return { ...v, provider_ref: sys.provider_ref };
  }

  const modelIdentity = (v) => ({
    system_ref: v.system_ref, provider_ref: v.provider_ref, version_no: v.version_no, model_id: v.model_id,
    model_version: v.model_version, configuration_profile_ref: v.configuration_profile_ref, risk_tier: v.risk_tier,
  });

  return Object.freeze({
    async registerAiSystem({ context, system }) {
      const [tenantId, institutionId] = scope(context);
      refuseCallerTimes(system, ["registered_at"], "system");
      requireHuman(context, "ai.register_system");
      const ref = requireText(system?.system_ref, "system.system_ref");
      const provider = requireText(system.provider_ref, "system.provider_ref");
      const description = requireText(system.description, "system.description");
      await authorize(context, "ai.register_system", `ai_system:${ref}`);
      if (db.prepare("SELECT 1 FROM ai_systems WHERE tenant_id = ? AND institution_id = ? AND system_ref = ?").get(tenantId, institutionId, ref)) throw new Error(`AI_SYSTEM_EXISTS: ${ref}`);
      db.prepare("INSERT INTO ai_systems (tenant_id, institution_id, system_ref, provider_ref, description, status, registered_by, registered_at) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)")
        .run(tenantId, institutionId, ref, provider, description, context.actor_ref, iso());
      return Object.freeze({ system_ref: ref, provider_ref: provider, status: "ACTIVE" });
    },

    // A new model, version or configuration. Unusable until evaluated.
    async proposeAiSystemVersion({ context, systemRef, version }) {
      const [tenantId, institutionId] = scope(context);
      refuseCallerTimes(version, ["proposed_at", "evaluated_at"], "version");
      requireHuman(context, "ai.propose_system_version");
      const ref = requireText(systemRef, "systemRef");
      const row = {
        model_id: requireText(version?.model_id, "version.model_id"),
        model_version: requireText(version.model_version, "version.model_version"),
        configuration_profile_ref: requireText(version.configuration_profile_ref, "version.configuration_profile_ref"),
        risk_tier: requireText(version.risk_tier, "version.risk_tier"),
        change_summary: requireText(version.change_summary, "version.change_summary"),
      };
      if (!db.prepare("SELECT 1 FROM ai_systems WHERE tenant_id = ? AND institution_id = ? AND system_ref = ?").get(tenantId, institutionId, ref)) throw new Error(`AI_SYSTEM_NOT_REGISTERED: ${ref}`);
      await authorize(context, "ai.propose_system_version", `ai_system:${ref}`);
      const last = db.prepare("SELECT MAX(version_no) AS n FROM ai_system_versions WHERE tenant_id = ? AND institution_id = ? AND system_ref = ?").get(tenantId, institutionId, ref);
      const versionNo = (last?.n ?? 0) + 1;
      db.prepare(`
        INSERT INTO ai_system_versions (tenant_id, institution_id, system_ref, version_no, model_id, model_version, configuration_profile_ref, risk_tier, change_summary, status, proposed_by, proposed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_EVALUATION', ?, ?)
      `).run(tenantId, institutionId, ref, versionNo, row.model_id, row.model_version, row.configuration_profile_ref, row.risk_tier, row.change_summary, context.actor_ref, iso());
      return Object.freeze({ system_ref: ref, version_no: versionNo, status: "PENDING_EVALUATION" });
    },

    // A person other than the proposer records the evaluation. PASSED makes the
    // version the one in use; FAILED blocks it and keeps the previous one.
    async recordAiSystemEvaluation({ context, systemRef, versionNo, evaluationRef, outcome, note }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "ai.evaluate_system_version");
      const ref = requireText(systemRef, "systemRef");
      const v = db.prepare("SELECT * FROM ai_system_versions WHERE tenant_id = ? AND institution_id = ? AND system_ref = ? AND version_no = ?").get(tenantId, institutionId, ref, versionNo);
      if (!v) throw new Error(`AI_SYSTEM_VERSION_NOT_FOUND: ${ref} v${versionNo}`);
      if (v.status !== "PENDING_EVALUATION") throw new Error(`AI_SYSTEM_VERSION_NOT_PENDING: ${ref} v${versionNo} is ${v.status}.`);
      if (v.proposed_by === context.actor_ref) throw new Error("AI_EVALUATION_INDEPENDENCE_REQUIRED: the proposer cannot evaluate their own version.");
      if (outcome !== "PASSED" && outcome !== "FAILED") throw new Error("INVALID_FIELD: outcome must be PASSED or FAILED.");
      const evidence = requireText(evaluationRef, "evaluationRef");
      const text = requireText(note, "note");
      await authorize(context, "ai.evaluate_system_version", `ai_system:${ref}`);
      db.exec("BEGIN IMMEDIATE");
      try {
        // Only a version still pending is decided, so two evaluators acting at
        // once cannot both record an outcome.
        const changed = db.prepare("UPDATE ai_system_versions SET status = ?, evaluation_ref = ?, evaluated_by = ?, evaluated_at = ?, evaluation_note = ? WHERE tenant_id = ? AND institution_id = ? AND system_ref = ? AND version_no = ? AND status = 'PENDING_EVALUATION'")
          .run(outcome === "PASSED" ? "APPROVED" : "BLOCKED", evidence, context.actor_ref, iso(), text, tenantId, institutionId, ref, versionNo).changes;
        if (changed !== 1) throw new Error(`AI_SYSTEM_VERSION_NOT_PENDING: ${ref} v${versionNo} was evaluated by someone else meanwhile.`);
        if (outcome === "PASSED") {
          db.prepare("UPDATE ai_system_versions SET status = 'SUPERSEDED' WHERE tenant_id = ? AND institution_id = ? AND system_ref = ? AND status = 'APPROVED' AND version_no != ?").run(tenantId, institutionId, ref, versionNo);
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return Object.freeze({ system_ref: ref, version_no: versionNo, status: outcome === "PASSED" ? "APPROVED" : "BLOCKED" });
    },

    // Containment: stops all data access by the system at once.
    async suspendAiSystem({ context, systemRef, reason }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "ai.suspend_system");
      const why = requireText(reason, "reason");
      await authorize(context, "ai.suspend_system", `ai_system:${systemRef}`);
      const res = db.prepare("UPDATE ai_systems SET status = 'SUSPENDED', suspended_by = ?, suspended_at = ?, suspension_reason = ? WHERE tenant_id = ? AND institution_id = ? AND system_ref = ? AND status = 'ACTIVE'")
        .run(context.actor_ref, iso(), why, tenantId, institutionId, requireText(systemRef, "systemRef"));
      if (res.changes !== 1) throw new Error(`AI_SYSTEM_NOT_ACTIVE: ${systemRef}`);
      return Object.freeze({ system_ref: systemRef, status: "SUSPENDED" });
    },

    // Reinstating needs someone other than the person who suspended it.
    async reinstateAiSystem({ context, systemRef, reason }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "ai.reinstate_system");
      const why = requireText(reason, "reason");
      const sys = db.prepare("SELECT * FROM ai_systems WHERE tenant_id = ? AND institution_id = ? AND system_ref = ?").get(tenantId, institutionId, requireText(systemRef, "systemRef"));
      if (!sys || sys.status !== "SUSPENDED") throw new Error(`AI_SYSTEM_NOT_SUSPENDED: ${systemRef}`);
      if (sys.suspended_by === context.actor_ref) throw new Error("AI_REINSTATEMENT_INDEPENDENCE_REQUIRED: the person who suspended the system cannot reinstate it.");
      await authorize(context, "ai.reinstate_system", `ai_system:${systemRef}`);
      const changed = db.prepare("UPDATE ai_systems SET status = 'ACTIVE', suspension_reason = ? WHERE tenant_id = ? AND institution_id = ? AND system_ref = ? AND status = 'SUSPENDED' AND suspended_by = ?")
        .run(`reinstated: ${why}`, tenantId, institutionId, systemRef, sys.suspended_by).changes;
      if (changed !== 1) throw new Error(`AI_SYSTEM_NOT_SUSPENDED: ${systemRef} changed while it was being reinstated.`);
      return Object.freeze({ system_ref: systemRef, status: "ACTIVE" });
    },

    async reportAiIncident({ context, incidentId, systemRef, outputId = null, description }) {
      const [tenantId, institutionId] = scope(context);
      const id = requireText(incidentId, "incidentId");
      const what = requireText(description, "description");
      const ref = requireText(systemRef, "systemRef");
      await authorize(context, "ai.report_incident", `ai_system:${ref}`);
      if (db.prepare("SELECT 1 FROM ai_incidents WHERE tenant_id = ? AND institution_id = ? AND incident_id = ?").get(tenantId, institutionId, id)) throw new Error(`AI_INCIDENT_EXISTS: ${id}`);
      db.prepare("INSERT INTO ai_incidents (tenant_id, institution_id, incident_id, system_ref, output_id, description, reported_by, reported_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(tenantId, institutionId, id, ref, outputId, what, context.actor_ref, iso());
      return Object.freeze({ incident_id: id, system_ref: ref, recorded: true });
    },

    async listAiIncidents({ context, systemRef = null }) {
      const [tenantId, institutionId] = scope(context);
      await authorize(context, "ai.read_incidents", `ai_system:${systemRef ?? "*"}`);
      return db.prepare("SELECT incident_id, system_ref, output_id, description, reported_by, reported_at FROM ai_incidents WHERE tenant_id = ? AND institution_id = ? AND (? IS NULL OR system_ref = ?) ORDER BY reported_at, incident_id")
        .all(tenantId, institutionId, systemRef, systemRef).map((r) => Object.freeze({ ...r }));
    },

    // A purpose names its use case, lawful basis, one data category, the exact
    // fields allowed and the AI systems that may use it.
    async proposeAiPurpose({ context, purpose }) {
      const [tenantId, institutionId] = scope(context);
      refuseCallerTimes(purpose, ["proposed_at", "decided_at"], "purpose");
      requireHuman(context, "ai.propose_purpose");
      const id = requireText(purpose?.purpose_id, "purpose.purpose_id");
      const fields = requireTextList(purpose.allowed_fields, "purpose.allowed_fields");
      if (fields.some((f) => /[*%?]/.test(f))) throw new Error("AI_PURPOSE_TOO_BROAD: allowed_fields must name exact fields.");
      const systems = requireTextList(purpose.ai_systems, "purpose.ai_systems");
      if (systems.some((s) => /[*%?]/.test(s))) throw new Error("AI_PURPOSE_TOO_BROAD: ai_systems must name exact systems.");
      const row = {
        description: requireText(purpose.description, "purpose.description"),
        use_case: requireText(purpose.use_case, "purpose.use_case"),
        lawful_basis: requireText(purpose.lawful_basis, "purpose.lawful_basis"),
        data_category: requireText(purpose.data_category, "purpose.data_category"),
        risk_tier: requireText(purpose.risk_tier, "purpose.risk_tier"),
        training_basis_ref: purpose.training_basis_ref == null ? null : requireText(purpose.training_basis_ref, "purpose.training_basis_ref"),
      };
      await authorize(context, "ai.propose_purpose", `ai_purpose:${id}`);
      if (db.prepare("SELECT 1 FROM ai_purposes WHERE tenant_id = ? AND institution_id = ? AND purpose_id = ?").get(tenantId, institutionId, id)) {
        throw new Error(`AI_PURPOSE_EXISTS: ${id}; purposes are not edited, propose a new one.`);
      }
      db.prepare(`
        INSERT INTO ai_purposes (tenant_id, institution_id, purpose_id, description, use_case, lawful_basis, risk_tier, training_basis_ref, data_category, allowed_fields_json, ai_systems_json, status, proposed_by, proposed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED', ?, ?)
      `).run(tenantId, institutionId, id, row.description, row.use_case, row.lawful_basis, row.risk_tier, row.training_basis_ref, row.data_category, JSON.stringify(fields), JSON.stringify(systems), context.actor_ref, iso());
      return Object.freeze({ purpose_id: id, status: "PROPOSED", allowed_fields: Object.freeze(fields), ai_systems: Object.freeze(systems) });
    },

    async decideAiPurpose({ context, purposeId, approve, note }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "ai.decide_purpose");
      const p = loadPurpose(context, requireText(purposeId, "purposeId"));
      if (p.status !== "PROPOSED") throw new Error(`AI_PURPOSE_NOT_PENDING: ${purposeId} is ${p.status}.`);
      if (p.proposed_by === context.actor_ref) throw new Error("AI_PURPOSE_INDEPENDENT_APPROVAL_REQUIRED: the proposer cannot approve their own purpose.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "ai.decide_purpose", `ai_purpose:${purposeId}`);
      db.prepare("UPDATE ai_purposes SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND institution_id = ? AND purpose_id = ? AND status = 'PROPOSED'")
        .run(approve ? "APPROVED" : "REJECTED", context.actor_ref, iso(), text, tenantId, institutionId, purposeId);
      return Object.freeze({ purpose_id: purposeId, status: approve ? "APPROVED" : "REJECTED" });
    },

    async withdrawAiPurpose({ context, purposeId, reason }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "ai.withdraw_purpose");
      const why = requireText(reason, "reason");
      await authorize(context, "ai.withdraw_purpose", `ai_purpose:${purposeId}`);
      const res = db.prepare("UPDATE ai_purposes SET status = 'WITHDRAWN', decision_note = ? WHERE tenant_id = ? AND institution_id = ? AND purpose_id = ? AND status = 'APPROVED'")
        .run(why, tenantId, institutionId, requireText(purposeId, "purposeId"));
      if (res.changes !== 1) throw new Error(`AI_PURPOSE_NOT_ACTIVE: ${purposeId}`);
      return Object.freeze({ purpose_id: purposeId, status: "WITHDRAWN" });
    },

    // Data an authorized domain read returned, handed to an AI system for one
    // purpose. Only the purpose's fields pass; the access is recorded with a
    // digest of exactly what the AI received.
    async prepareAiInput({ context, accessId, purposeId, dataCategory, records, use = "INFERENCE" }) {
      const [tenantId, institutionId] = scope(context);
      const aiSystem = requireText(context?.actor_ref, "context.actor_ref");
      const id = requireText(accessId, "accessId");
      const p = loadPurpose(context, requireText(purposeId, "purposeId"));
      if (p.status !== "APPROVED") throw new Error(`AI_PURPOSE_NOT_APPROVED: ${purposeId} is ${p.status}.`);
      if (!p.ai_systems.includes(aiSystem)) throw new Error(`AI_SYSTEM_NOT_PERMITTED: ${aiSystem} is not named by purpose ${purposeId}.`);
      if (requireText(dataCategory, "dataCategory") !== p.data_category) {
        throw new Error(`AI_PURPOSE_CATEGORY_MISMATCH: purpose ${purposeId} covers ${p.data_category}, not ${dataCategory}.`);
      }
      if (!Array.isArray(records) || records.length === 0) throw new Error("INVALID_FIELD: records must be a non-empty list.");
      if (use !== "INFERENCE" && use !== "TRAINING") throw new Error("INVALID_FIELD: use must be INFERENCE or TRAINING.");
      if (use === "TRAINING" && !p.training_basis_ref) throw new Error(`AI_TRAINING_USE_FORBIDDEN: purpose ${purposeId} names no documented training basis.`);
      const version = activeVersion(context, aiSystem);
      if (processorRegister) {
        const pc = processorRegister.checkProcessor({ tenantId, institutionId, processorRef: version.provider_ref, dataCategory });
        if (!pc.permitted) throw new Error(`${pc.reason}: ${version.provider_ref} may not receive ${dataCategory}.`);
      }
      const decision = await authorize(context, "ai.access_data", `ai_purpose:${purposeId}`, { purpose_id: purposeId, data_category: dataCategory });
      if (processorRegister && !processorRegister.checkProcessor({ tenantId, institutionId, processorRef: version.provider_ref, dataCategory }).permitted) {
        throw new Error(`PROCESSOR_NOT_APPROVED: ${version.provider_ref} lost approval while this access was authorized.`);
      }
      if (db.prepare("SELECT 1 FROM ai_data_accesses WHERE tenant_id = ? AND institution_id = ? AND access_id = ?").get(tenantId, institutionId, id)) {
        throw new Error(`AI_ACCESS_ID_EXISTS: ${id}`);
      }
      const removed = new Set();
      const minimized = records.map((r) => {
        const recordRef = requireText(r?.record_ref, "records[].record_ref");
        const fields = r.fields && typeof r.fields === "object" ? r.fields : {};
        const kept = {};
        for (const [k, v] of Object.entries(fields)) {
          if (p.allowed_fields.includes(k)) kept[k] = v;
          else removed.add(k);
        }
        return { record_ref: recordRef, fields: kept };
      });
      const inputs = minimized.map((m) => ({ record_ref: m.record_ref, digest: `sha256:${createHash("sha256").update(canonical(m.fields)).digest("hex")}` }));
      db.prepare(`
        INSERT INTO ai_data_accesses (tenant_id, institution_id, access_id, purpose_id, ai_system_ref, data_category, inputs_json, removed_fields_json, accessed_at, evidence_ref, system_version_no, data_use)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(tenantId, institutionId, id, purposeId, aiSystem, dataCategory, JSON.stringify(inputs), JSON.stringify([...removed].sort()), iso(), decision?.evidence_ref ?? null, version.version_no, use);
      return Object.freeze({
        access_id: id,
        purpose_id: purposeId,
        records: Object.freeze(minimized.map((m) => Object.freeze({ record_ref: m.record_ref, fields: Object.freeze({ ...m.fields }) }))),
        removed_fields: Object.freeze([...removed].sort()),
        data_use: use,
        model_identity: Object.freeze(modelIdentity(version)),
        input_provenance: Object.freeze(inputs.map((i) => Object.freeze(i))),
      });
    },

    // What an AI system produced, from which accesses, with its uncertainty.
    // Always AI-generated and never authoritative.
    async recordAiOutput({ context, outputId, accessIds, outputKind, outputDigest, uncertaintyStatement, knownLimitations = null }) {
      const [tenantId, institutionId] = scope(context);
      const aiSystem = requireText(context?.actor_ref, "context.actor_ref");
      const id = requireText(outputId, "outputId");
      if (!AI_OUTPUT_KINDS.includes(outputKind)) throw new Error(`INVALID_FIELD: outputKind must be one of ${AI_OUTPUT_KINDS.join(", ")}.`);
      if (typeof outputDigest !== "string" || !SHA256_DIGEST.test(outputDigest)) throw new Error("INVALID_FIELD: outputDigest must be sha256: followed by 64 lowercase hex characters.");
      const uncertainty = requireText(uncertaintyStatement, "uncertaintyStatement");
      const ids = requireTextList(accessIds, "accessIds");
      const accesses = ids.map((a) => {
        const row = db.prepare("SELECT * FROM ai_data_accesses WHERE tenant_id = ? AND institution_id = ? AND access_id = ?").get(tenantId, institutionId, a);
        if (!row) throw new Error(`AI_ACCESS_NOT_FOUND: ${a}`);
        if (row.ai_system_ref !== aiSystem) throw new Error(`AI_PROVENANCE_MISMATCH: ${a} was made by ${row.ai_system_ref}.`);
        return row;
      });
      const purposes = [...new Set(accesses.map((a) => a.purpose_id))];
      if (purposes.length !== 1) throw new Error("AI_PURPOSE_MIXING_FORBIDDEN: one output cannot combine data accessed for different purposes.");
      const purpose = loadPurpose(context, purposes[0]);
      if (purpose.status !== "APPROVED") throw new Error(`AI_PURPOSE_NOT_APPROVED: ${purposes[0]} is ${purpose.status}.`);
      if (accesses.some((a) => a.data_use !== "INFERENCE")) throw new Error("AI_TRAINING_DATA_NOT_FOR_OUTPUTS: data accessed for training cannot back an output.");
      const version = activeVersion(context, aiSystem);
      if (accesses.some((a) => a.system_version_no !== version.version_no)) throw new Error("AI_SYSTEM_VERSION_CHANGED: the inputs were read by a different model version; read them again.");
      const identity = modelIdentity(version);
      await authorize(context, "ai.record_output", `ai_output:${id}`, { purpose_id: purposes[0] });
      if (db.prepare("SELECT 1 FROM ai_outputs WHERE tenant_id = ? AND institution_id = ? AND output_id = ?").get(tenantId, institutionId, id)) {
        throw new Error(`AI_OUTPUT_ID_EXISTS: ${id}`);
      }
      db.prepare(`
        INSERT INTO ai_outputs (tenant_id, institution_id, output_id, ai_system_ref, purpose_id, output_kind, output_digest, access_ids_json, uncertainty_statement, known_limitations, created_at, system_version_no, model_identity_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(tenantId, institutionId, id, aiSystem, purposes[0], outputKind, outputDigest, JSON.stringify(ids), uncertainty, knownLimitations, iso(), version.version_no, JSON.stringify(identity));
      return Object.freeze({
        model_identity: Object.freeze(identity),
        output_id: id, ai_system_ref: aiSystem, purpose_id: purposes[0], output_kind: outputKind,
        ai_generated: true, authoritative: false, uncertainty_statement: uncertainty, access_ids: Object.freeze(ids),
      });
    },

    // A named person adopts, modifies or rejects an AI output, with a reason.
    async decideOnAiOutput({ context, outputId, disposition, reason, decisionRef = null }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "ai.decide_on_output");
      if (!AI_OUTPUT_DISPOSITIONS.includes(disposition)) throw new Error(`INVALID_FIELD: disposition must be one of ${AI_OUTPUT_DISPOSITIONS.join(", ")}.`);
      const why = requireText(reason, "reason");
      if (disposition !== "REJECTED") requireText(decisionRef, "decisionRef (the human decision the output fed into)");
      const out = db.prepare("SELECT output_id FROM ai_outputs WHERE tenant_id = ? AND institution_id = ? AND output_id = ?").get(tenantId, institutionId, requireText(outputId, "outputId"));
      if (!out) throw new Error(`AI_OUTPUT_NOT_FOUND: ${outputId}`);
      await authorize(context, "ai.decide_on_output", `ai_output:${outputId}`);
      if (db.prepare("SELECT 1 FROM ai_output_dispositions WHERE tenant_id = ? AND institution_id = ? AND output_id = ?").get(tenantId, institutionId, outputId)) {
        throw new Error(`AI_OUTPUT_ALREADY_DECIDED: ${outputId}`);
      }
      db.prepare("INSERT INTO ai_output_dispositions (tenant_id, institution_id, output_id, disposition, decided_by, decision_ref, reason, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(tenantId, institutionId, outputId, disposition, context.actor_ref, decisionRef, why, iso());
      return Object.freeze({ output_id: outputId, disposition, decided_by: context.actor_ref, decision_ref: decisionRef });
    },

    // The output with its inputs' provenance and any human decision on it.
    async getAiOutput({ context, outputId }) {
      const [tenantId, institutionId] = scope(context);
      await authorize(context, "ai.read_output", `ai_output:${outputId}`);
      const out = db.prepare("SELECT * FROM ai_outputs WHERE tenant_id = ? AND institution_id = ? AND output_id = ?").get(tenantId, institutionId, requireText(outputId, "outputId"));
      if (!out) return null;
      const accessIds = JSON.parse(out.access_ids_json);
      const inputs = accessIds.flatMap((a) => JSON.parse(db.prepare("SELECT inputs_json FROM ai_data_accesses WHERE tenant_id = ? AND institution_id = ? AND access_id = ?").get(tenantId, institutionId, a).inputs_json));
      const disp = db.prepare("SELECT disposition, decided_by, decision_ref, reason, decided_at FROM ai_output_dispositions WHERE tenant_id = ? AND institution_id = ? AND output_id = ?").get(tenantId, institutionId, outputId);
      return Object.freeze({
        output_id: out.output_id, ai_system_ref: out.ai_system_ref, purpose_id: out.purpose_id, output_kind: out.output_kind,
        output_digest: out.output_digest, ai_generated: true, authoritative: false,
        model_identity: Object.freeze(JSON.parse(out.model_identity_json)),
        uncertainty_statement: out.uncertainty_statement, known_limitations: out.known_limitations,
        input_provenance: Object.freeze(inputs.map((i) => Object.freeze(i))),
        human_disposition: disp ? Object.freeze({ ...disp }) : null,
      });
    },

    close() {
      db.close();
    },
  });
}
