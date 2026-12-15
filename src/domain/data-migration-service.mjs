// Stage 9.3 data migration from an institution's existing systems.
//
// The plan's limits for this stage: no silent migration loss, no false
// ownership reassignment, and no assumption that successful transport means
// successful reconciliation. So:
// - A migration follows a plan that a person proposes and a different person
//   approves. The plan maps each source record class to a target domain and
//   record class, names the classification governance gave it, maps every
//   source field or excludes it with a reason, and names a source assessment
//   and a recovery plan.
// - Every source record ends in exactly one outcome: written, excluded by a
//   named person with a reason, or an exception. Nothing is dropped.
// - Ownership is carried from the source. A record whose owner is unknown or
//   differs from the plan's institution is an exception, never reassigned.
// - Identity matching goes through the institution's matcher. No match or an
//   ambiguous match is an exception, never a guess.
// - A real run needs a clean dry run of the same source data first, and writes
//   carry provenance and an idempotency key. Failed writes are not retried.
// - A run that wrote everything is APPLIED, not finished. Only verification
//   against the target domains marks it VERIFIED.
// No quality thresholds, batch sizes or matching rules are set here.
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const MIGRATION_RUN_MODE = Object.freeze({ DRY_RUN: "DRY_RUN", APPLY: "APPLY" });
export const MIGRATION_RUN_STATUS = Object.freeze({
  DRY_RUN_COMPLETE: "DRY_RUN_COMPLETE",
  APPLIED: "APPLIED",
  APPLIED_WITH_EXCEPTIONS: "APPLIED_WITH_EXCEPTIONS",
  VERIFIED: "VERIFIED",
  RECONCILIATION_FAILED: "RECONCILIATION_FAILED",
  ROLLED_BACK: "ROLLED_BACK",
  ROLLBACK_INCOMPLETE: "ROLLBACK_INCOMPLETE",
});
export const MIGRATION_OUTCOME = Object.freeze({ WOULD_WRITE: "WOULD_WRITE", WRITTEN: "WRITTEN", EXCLUDED: "EXCLUDED", EXCEPTION: "EXCEPTION" });

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  return value.trim();
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

const digestOf = (value) => `sha256:${createHash("sha256").update(canonical(value)).digest("hex")}`;

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS dm_plans (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, plan_id TEXT NOT NULL,
      plan_json TEXT NOT NULL, status TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, decision_note TEXT,
      PRIMARY KEY (tenant_id, institution_id, plan_id)
    );
    CREATE TABLE IF NOT EXISTS dm_runs (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, run_id TEXT NOT NULL,
      plan_id TEXT NOT NULL, mode TEXT NOT NULL, source_digest TEXT NOT NULL, record_count INTEGER NOT NULL,
      status TEXT NOT NULL, started_by TEXT NOT NULL, started_at TEXT NOT NULL, dry_run_id TEXT,
      PRIMARY KEY (tenant_id, institution_id, run_id)
    );
    CREATE TABLE IF NOT EXISTS dm_outcomes (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, run_id TEXT NOT NULL, source_ref TEXT NOT NULL,
      source_class TEXT, outcome TEXT NOT NULL, target_domain_id TEXT, target_ref TEXT, subject_ref TEXT,
      written_digest TEXT, idempotency_key TEXT, exception_code TEXT, detail TEXT,
      PRIMARY KEY (tenant_id, institution_id, run_id, source_ref)
    );
    CREATE TABLE IF NOT EXISTS dm_exclusions (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, plan_id TEXT NOT NULL, source_digest TEXT NOT NULL,
      source_ref TEXT NOT NULL, exception_code TEXT NOT NULL, reason TEXT NOT NULL, decided_by TEXT NOT NULL, decided_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, plan_id, source_digest, source_ref)
    );
    CREATE TABLE IF NOT EXISTS dm_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL,
      run_id TEXT, plan_id TEXT, event_type TEXT NOT NULL, actor_ref TEXT NOT NULL, detail_json TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS trg_dm_outcomes_immutable BEFORE UPDATE ON dm_outcomes
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: migration outcomes are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dm_outcomes_no_delete BEFORE DELETE ON dm_outcomes
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: migration outcomes cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dm_exclusions_immutable BEFORE UPDATE ON dm_exclusions
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: migration exclusions are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dm_exclusions_no_delete BEFORE DELETE ON dm_exclusions
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: migration exclusions cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dm_events_immutable BEFORE UPDATE ON dm_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: migration events are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dm_events_no_delete BEFORE DELETE ON dm_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: migration events cannot be deleted.'); END;
  `);
}

function validatePlan(plan, institutionId) {
  const out = {
    plan_id: requireText(plan?.plan_id, "plan.plan_id"),
    source_system_ref: requireText(plan.source_system_ref, "plan.source_system_ref"),
    source_assessment_ref: requireText(plan.source_assessment_ref, "plan.source_assessment_ref"),
    recovery_plan_ref: requireText(plan.recovery_plan_ref, "plan.recovery_plan_ref"),
    owning_institution_id: requireText(plan.owning_institution_id, "plan.owning_institution_id"),
    classes: [],
  };
  if (out.owning_institution_id !== institutionId) {
    throw new Error("MIGRATION_OWNERSHIP_REASSIGNMENT_FORBIDDEN: a plan can only migrate records owned by the institution running it.");
  }
  if (!Array.isArray(plan.classes) || plan.classes.length === 0) throw new Error("INVALID_FIELD: plan.classes must be a non-empty list.");
  const seen = new Set();
  for (const c of plan.classes) {
    const cls = {
      source_class: requireText(c?.source_class, "classes[].source_class"),
      target_domain_id: requireText(c.target_domain_id, "classes[].target_domain_id"),
      target_record_class: requireText(c.target_record_class, "classes[].target_record_class"),
      classification: requireText(c.classification, "classes[].classification"),
      field_map: {},
      excluded_fields: {},
      required_target_fields: [],
      identity_keys: [],
    };
    if (seen.has(cls.source_class)) throw new Error(`INVALID_FIELD: source class ${cls.source_class} is mapped twice.`);
    seen.add(cls.source_class);
    if (!c.field_map || typeof c.field_map !== "object" || Object.keys(c.field_map).length === 0) throw new Error("INVALID_FIELD: classes[].field_map must map at least one field.");
    for (const [src, tgt] of Object.entries(c.field_map)) cls.field_map[requireText(src, "field_map key")] = requireText(tgt, `field_map.${src}`);
    for (const [src, why] of Object.entries(c.excluded_fields ?? {})) {
      if (src in cls.field_map) throw new Error(`INVALID_FIELD: ${src} is both mapped and excluded.`);
      cls.excluded_fields[src] = requireText(why, `excluded_fields.${src} (the reason)`);
    }
    const targets = new Set(Object.values(cls.field_map));
    for (const f of c.required_target_fields ?? []) {
      if (!targets.has(f)) throw new Error(`INVALID_FIELD: required target field ${f} is not produced by the field map.`);
      cls.required_target_fields.push(f);
    }
    for (const k of c.identity_keys ?? []) cls.identity_keys.push(requireText(k, "identity_keys[]"));
    out.classes.push(cls);
  }
  return out;
}

export function createDataMigrationService({
  dbPath = ":memory:", sharedServices = null, identityMatcher = null,
  targetWriters = {}, targetVerifiers = {}, rollbackHandlers = {}, now = () => Date.now(),
} = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();

  function scope(context) {
    return [requireText(context?.tenant_id, "context.tenant_id"), requireText(context?.institution_id, "context.institution_id")];
  }

  function requireHuman(context, label) {
    if (isAutomatedActor(context)) throw new Error(`HUMAN_AUTHORITY_REQUIRED: ${label} must be done by an accountable person.`);
  }

  async function authorize(context, action, resourceRef) {
    requireText(context?.actor_ref, "context.actor_ref");
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "data_migration",
        action,
        resource_ref: resourceRef,
        actor_context: { actor_ref: context.actor_ref, tenant_id: context.tenant_id, institution_id: context.institution_id, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${decision?.reason ?? "DENY"}).`);
    return decision;
  }

  function event(context, { runId = null, planId = null }, type, detail) {
    db.prepare("INSERT INTO dm_events (tenant_id, institution_id, run_id, plan_id, event_type, actor_ref, detail_json, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(context.tenant_id, context.institution_id, runId, planId, type, context.actor_ref, JSON.stringify(detail ?? {}), iso());
  }

  function loadPlan(context, planId) {
    const row = db.prepare("SELECT * FROM dm_plans WHERE tenant_id = ? AND institution_id = ? AND plan_id = ?").get(...scope(context), planId);
    if (!row) throw new Error(`MIGRATION_PLAN_NOT_FOUND: ${planId}`);
    return { ...row, plan: JSON.parse(row.plan_json) };
  }

  function loadRun(context, runId) {
    const row = db.prepare("SELECT * FROM dm_runs WHERE tenant_id = ? AND institution_id = ? AND run_id = ?").get(...scope(context), requireText(runId, "runId"));
    if (!row) throw new Error(`MIGRATION_RUN_NOT_FOUND: ${runId}`);
    return row;
  }

  function setRunStatus(context, runId, status) {
    db.prepare("UPDATE dm_runs SET status = ? WHERE tenant_id = ? AND institution_id = ? AND run_id = ?").run(status, context.tenant_id, context.institution_id, runId);
  }

  function outcomes(context, runId) {
    return db.prepare("SELECT * FROM dm_outcomes WHERE tenant_id = ? AND institution_id = ? AND run_id = ? ORDER BY source_ref").all(context.tenant_id, context.institution_id, runId);
  }

  function normalizeSource(records) {
    if (!Array.isArray(records) || records.length === 0) throw new Error("INVALID_FIELD: records must be a non-empty list.");
    const refs = new Set();
    const list = records.map((r) => {
      const ref = requireText(r?.source_ref, "records[].source_ref");
      if (refs.has(ref)) throw new Error(`MIGRATION_SOURCE_REF_DUPLICATE: ${ref} appears more than once.`);
      refs.add(ref);
      return { source_ref: ref, source_class: r.source_class ?? null, owner_ref: r.owner_ref ?? null, fields: r.fields && typeof r.fields === "object" ? r.fields : {} };
    });
    list.sort((a, b) => (a.source_ref < b.source_ref ? -1 : 1));
    return { list, digest: digestOf(list) };
  }

  // Works out what would happen to one source record, without writing.
  async function evaluate(context, plan, rec) {
    const fail = (code, detail) => ({ outcome: MIGRATION_OUTCOME.EXCEPTION, exception_code: code, detail });
    const cls = plan.classes.find((c) => c.source_class === rec.source_class);
    if (!cls) return fail("UNMAPPED_SOURCE_CLASS", `No mapping for source class ${rec.source_class ?? "(none)"}.`);
    if (rec.owner_ref === null || rec.owner_ref === undefined || rec.owner_ref === "") return fail("OWNERSHIP_UNKNOWN", "The source record does not say who owns it.");
    if (rec.owner_ref !== plan.owning_institution_id) return fail("OWNERSHIP_MISMATCH", `Owned by ${rec.owner_ref} in the source, not ${plan.owning_institution_id}.`);
    const unaccounted = Object.keys(rec.fields).filter((f) => !(f in cls.field_map) && !(f in cls.excluded_fields));
    if (unaccounted.length > 0) return fail("UNMAPPED_SOURCE_FIELDS", `Fields with no mapping or recorded exclusion: ${unaccounted.sort().join(", ")}.`);
    const mapped = {};
    for (const [src, tgt] of Object.entries(cls.field_map)) if (src in rec.fields) mapped[tgt] = rec.fields[src];
    const missing = cls.required_target_fields.filter((f) => mapped[f] === undefined || mapped[f] === null || mapped[f] === "");
    if (missing.length > 0) return fail("DATA_QUALITY_REQUIRED_FIELD_MISSING", `Missing: ${missing.join(", ")}.`);
    let subjectRef = null;
    if (cls.identity_keys.length > 0) {
      const keys = {};
      for (const k of cls.identity_keys) keys[k] = rec.fields[k];
      if (Object.values(keys).some((v) => v === undefined || v === null || v === "")) return fail("IDENTITY_KEYS_MISSING", `Missing identity keys for ${rec.source_ref}.`);
      if (typeof identityMatcher !== "function") throw new Error("MIGRATION_IDENTITY_MATCHER_UNAVAILABLE: identity matching cannot be skipped.");
      let match;
      try {
        match = await identityMatcher({ context, source_class: cls.source_class, keys });
      } catch (err) {
        return fail("IDENTITY_MATCH_FAILED", err instanceof Error ? err.message : "matcher error");
      }
      if (match?.status === "AMBIGUOUS") return fail("IDENTITY_AMBIGUOUS", "More than one person matches; a person must resolve this.");
      if (match?.status !== "MATCHED" || typeof match.subject_ref !== "string" || match.subject_ref.length === 0) return fail("IDENTITY_UNMATCHED", "No person matches these keys.");
      subjectRef = match.subject_ref;
    }
    if (typeof targetWriters[cls.target_domain_id] !== "function") return fail("TARGET_WRITER_MISSING", `No writer for ${cls.target_domain_id}.`);
    const target = {
      record_class: cls.target_record_class,
      classification: cls.classification,
      owner_institution_id: plan.owning_institution_id,
      subject_ref: subjectRef,
      fields: mapped,
    };
    return { outcome: MIGRATION_OUTCOME.WOULD_WRITE, cls, target, written_digest: digestOf(target), subject_ref: subjectRef };
  }

  function insertOutcome(context, runId, rec, o, extra = {}) {
    db.prepare(`
      INSERT INTO dm_outcomes (tenant_id, institution_id, run_id, source_ref, source_class, outcome, target_domain_id, target_ref, subject_ref, written_digest, idempotency_key, exception_code, detail)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(context.tenant_id, context.institution_id, runId, rec.source_ref, rec.source_class, extra.outcome ?? o.outcome, o.cls?.target_domain_id ?? null,
      extra.target_ref ?? null, o.subject_ref ?? null, o.written_digest ?? null, extra.idempotency_key ?? null, extra.exception_code ?? o.exception_code ?? null, extra.detail ?? o.detail ?? null);
  }

  function report(context, run) {
    const rows = outcomes(context, run.run_id);
    const counts = Object.fromEntries(Object.values(MIGRATION_OUTCOME).map((k) => [k, 0]));
    for (const r of rows) counts[r.outcome] += 1;
    const accounted = rows.length === run.record_count;
    return Object.freeze({
      run_id: run.run_id, plan_id: run.plan_id, mode: run.mode, status: run.status, source_digest: run.source_digest,
      record_count: run.record_count, counts: Object.freeze(counts), all_records_accounted_for: accounted,
      exceptions: Object.freeze(rows.filter((r) => r.outcome === MIGRATION_OUTCOME.EXCEPTION).map((r) => Object.freeze({ source_ref: r.source_ref, exception_code: r.exception_code, detail: r.detail }))),
    });
  }

  return Object.freeze({
    async proposeMigrationPlan({ context, plan }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "migration.propose_plan");
      const p = validatePlan(plan, institutionId);
      await authorize(context, "migration.propose_plan", `migration_plan:${p.plan_id}`);
      if (db.prepare("SELECT 1 FROM dm_plans WHERE tenant_id = ? AND institution_id = ? AND plan_id = ?").get(tenantId, institutionId, p.plan_id)) {
        throw new Error(`MIGRATION_PLAN_EXISTS: ${p.plan_id}; plans are not edited, propose a new one.`);
      }
      db.prepare("INSERT INTO dm_plans (tenant_id, institution_id, plan_id, plan_json, status, proposed_by, proposed_at) VALUES (?, ?, ?, ?, 'PROPOSED', ?, ?)")
        .run(tenantId, institutionId, p.plan_id, JSON.stringify(p), context.actor_ref, iso());
      event(context, { planId: p.plan_id }, "PLAN_PROPOSED", {});
      return Object.freeze({ plan_id: p.plan_id, status: "PROPOSED" });
    },

    async decideMigrationPlan({ context, planId, approve, note }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "migration.decide_plan");
      const p = loadPlan(context, requireText(planId, "planId"));
      if (p.status !== "PROPOSED") throw new Error(`MIGRATION_PLAN_NOT_PENDING: ${planId} is ${p.status}.`);
      if (p.proposed_by === context.actor_ref) throw new Error("MIGRATION_PLAN_INDEPENDENT_APPROVAL_REQUIRED: the proposer cannot approve their own plan.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "migration.decide_plan", `migration_plan:${planId}`);
      const status = approve ? "APPROVED" : "REJECTED";
      const changed = db.prepare("UPDATE dm_plans SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND institution_id = ? AND plan_id = ? AND status = 'PROPOSED'")
        .run(status, context.actor_ref, iso(), text, tenantId, institutionId, planId).changes;
      if (changed !== 1) throw new Error(`MIGRATION_PLAN_NOT_PENDING: ${planId} was decided by someone else meanwhile.`);
      event(context, { planId }, `PLAN_${status}`, { note: text });
      return Object.freeze({ plan_id: planId, status });
    },

    // DRY_RUN writes nothing. APPLY needs a dry run of the same source data
    // whose exceptions have all been excluded by a person, and runs once.
    async runMigration({ context, planId, runId, mode, records }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "migration.run");
      if (!Object.values(MIGRATION_RUN_MODE).includes(mode)) throw new Error("INVALID_FIELD: mode must be DRY_RUN or APPLY.");
      const id = requireText(runId, "runId");
      const p = loadPlan(context, requireText(planId, "planId"));
      if (p.status !== "APPROVED") throw new Error(`MIGRATION_PLAN_NOT_APPROVED: ${planId} is ${p.status}.`);
      const { list, digest } = normalizeSource(records);
      if (p.plan.classes.some((c) => c.identity_keys.length > 0) && typeof identityMatcher !== "function") {
        throw new Error("MIGRATION_IDENTITY_MATCHER_UNAVAILABLE: identity matching cannot be skipped.");
      }
      await authorize(context, `migration.${mode === "APPLY" ? "apply" : "dry_run"}`, `migration_plan:${planId}`);
      if (db.prepare("SELECT 1 FROM dm_runs WHERE tenant_id = ? AND institution_id = ? AND run_id = ?").get(tenantId, institutionId, id)) throw new Error(`MIGRATION_RUN_EXISTS: ${id}`);

      const exclusions = new Map(db.prepare("SELECT source_ref, reason FROM dm_exclusions WHERE tenant_id = ? AND institution_id = ? AND plan_id = ? AND source_digest = ?")
        .all(tenantId, institutionId, planId, digest).map((r) => [r.source_ref, r.reason]));
      let dryRunId = null;
      if (mode === "APPLY") {
        const applied = db.prepare("SELECT run_id FROM dm_runs WHERE tenant_id = ? AND institution_id = ? AND plan_id = ? AND source_digest = ? AND mode = 'APPLY' AND status != 'ROLLED_BACK'")
          .get(tenantId, institutionId, planId, digest);
        if (applied) throw new Error(`MIGRATION_ALREADY_APPLIED: run ${applied.run_id} already applied this source data.`);
        const dry = db.prepare("SELECT * FROM dm_runs WHERE tenant_id = ? AND institution_id = ? AND plan_id = ? AND source_digest = ? AND mode = 'DRY_RUN' ORDER BY started_at DESC, rowid DESC LIMIT 1")
          .get(tenantId, institutionId, planId, digest);
        if (!dry) throw new Error("MIGRATION_DRY_RUN_REQUIRED: run a dry run of exactly this source data first.");
        const open = outcomes(context, dry.run_id).filter((o) => o.outcome === MIGRATION_OUTCOME.EXCEPTION && !exclusions.has(o.source_ref));
        if (open.length > 0) throw new Error(`MIGRATION_EXCEPTIONS_UNRESOLVED: ${open.length} dry-run exception(s) need a correction and a new dry run, or a recorded exclusion.`);
        dryRunId = dry.run_id;
      }

      db.prepare("INSERT INTO dm_runs (tenant_id, institution_id, run_id, plan_id, mode, source_digest, record_count, status, started_by, started_at, dry_run_id) VALUES (?, ?, ?, ?, ?, ?, ?, 'RUNNING', ?, ?, ?)")
        .run(tenantId, institutionId, id, planId, mode, digest, list.length, context.actor_ref, iso(), dryRunId);
      event(context, { runId: id, planId }, "RUN_STARTED", { mode, source_digest: digest, record_count: list.length });

      let exceptions = 0;
      for (const rec of list) {
        if (exclusions.has(rec.source_ref)) {
          insertOutcome(context, id, rec, {}, { outcome: MIGRATION_OUTCOME.EXCLUDED, detail: exclusions.get(rec.source_ref) });
          continue;
        }
        const o = await evaluate(context, p.plan, rec);
        if (o.outcome === MIGRATION_OUTCOME.EXCEPTION || mode === "DRY_RUN") {
          if (o.outcome === MIGRATION_OUTCOME.EXCEPTION) exceptions += 1;
          insertOutcome(context, id, rec, o);
          continue;
        }
        const idempotencyKey = `${planId}:${rec.source_ref}`;
        const provenance = { plan_id: planId, run_id: id, source_system_ref: p.plan.source_system_ref, source_ref: rec.source_ref, source_record_digest: digestOf(rec) };
        try {
          const res = await targetWriters[o.cls.target_domain_id]({ context, record: o.target, provenance, idempotency_key: idempotencyKey });
          const targetRef = requireText(res?.target_ref, "writer result target_ref");
          insertOutcome(context, id, rec, o, { outcome: MIGRATION_OUTCOME.WRITTEN, target_ref: targetRef, idempotency_key: idempotencyKey });
        } catch (err) {
          exceptions += 1;
          insertOutcome(context, id, rec, o, { outcome: MIGRATION_OUTCOME.EXCEPTION, exception_code: "TARGET_WRITE_FAILED", idempotency_key: idempotencyKey, detail: err instanceof Error ? err.message : "write failed" });
        }
      }
      const status = mode === "DRY_RUN" ? "DRY_RUN_COMPLETE" : exceptions > 0 ? "APPLIED_WITH_EXCEPTIONS" : "APPLIED";
      setRunStatus(context, id, status);
      const result = report(context, loadRun(context, id));
      event(context, { runId: id, planId }, "RUN_FINISHED", { status, counts: result.counts });
      return result;
    },

    // The only way past a dry-run exception without fixing the source: a person
    // records that the record is deliberately left out, and why.
    async excludeSourceRecord({ context, runId, sourceRef, reason }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "migration.exclude_record");
      const run = loadRun(context, runId);
      if (run.mode !== "DRY_RUN") throw new Error("MIGRATION_EXCLUSION_NEEDS_DRY_RUN: exclusions are decided on dry-run exceptions.");
      const o = outcomes(context, run.run_id).find((r) => r.source_ref === sourceRef);
      if (!o || o.outcome !== MIGRATION_OUTCOME.EXCEPTION) throw new Error(`MIGRATION_EXCEPTION_NOT_FOUND: ${sourceRef} is not an exception in ${runId}.`);
      const why = requireText(reason, "reason");
      if (db.prepare("SELECT 1 FROM dm_exclusions WHERE tenant_id = ? AND institution_id = ? AND plan_id = ? AND source_digest = ? AND source_ref = ?").get(tenantId, institutionId, run.plan_id, run.source_digest, sourceRef)) {
        throw new Error(`MIGRATION_RECORD_ALREADY_EXCLUDED: ${sourceRef}`);
      }
      await authorize(context, "migration.exclude_record", `migration_run:${runId}`);
      if (db.prepare("SELECT 1 FROM dm_exclusions WHERE tenant_id = ? AND institution_id = ? AND plan_id = ? AND source_digest = ? AND source_ref = ?").get(tenantId, institutionId, run.plan_id, run.source_digest, sourceRef)) {
        throw new Error(`MIGRATION_RECORD_ALREADY_EXCLUDED: ${sourceRef}`);
      }
      db.prepare("INSERT INTO dm_exclusions (tenant_id, institution_id, plan_id, source_digest, source_ref, exception_code, reason, decided_by, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(tenantId, institutionId, run.plan_id, run.source_digest, sourceRef, o.exception_code, why, context.actor_ref, iso());
      event(context, { runId: run.run_id, planId: run.plan_id }, "RECORD_EXCLUDED", { source_ref: sourceRef, exception_code: o.exception_code, reason: why });
      return Object.freeze({ source_ref: sourceRef, excluded: true, decided_by: context.actor_ref });
    },

    // Checks every written record in its target domain. Transport is not
    // reconciliation: a run is VERIFIED only if every record is present there
    // exactly as written and nothing is left as an exception.
    async verifyMigrationRun({ context, runId }) {
      requireHuman(context, "migration.verify");
      const run = loadRun(context, runId);
      if (!["APPLIED", "APPLIED_WITH_EXCEPTIONS", "RECONCILIATION_FAILED"].includes(run.status)) throw new Error(`MIGRATION_RUN_NOT_VERIFIABLE: ${runId} is ${run.status}.`);
      const rows = outcomes(context, run.run_id);
      const written = rows.filter((r) => r.outcome === MIGRATION_OUTCOME.WRITTEN);
      for (const r of written) if (typeof targetVerifiers[r.target_domain_id] !== "function") throw new Error(`MIGRATION_VERIFIER_UNAVAILABLE: ${r.target_domain_id}`);
      await authorize(context, "migration.verify", `migration_run:${runId}`);
      const problems = [];
      for (const r of written) {
        let found;
        try {
          found = await targetVerifiers[r.target_domain_id]({ context, target_ref: r.target_ref, idempotency_key: r.idempotency_key });
        } catch (err) {
          problems.push({ source_ref: r.source_ref, problem: "VERIFIER_ERROR", detail: err instanceof Error ? err.message : "error" });
          continue;
        }
        if (!found?.present) problems.push({ source_ref: r.source_ref, problem: "MISSING_IN_TARGET" });
        else if (found.record_digest !== r.written_digest) problems.push({ source_ref: r.source_ref, problem: "CONTENT_MISMATCH" });
      }
      for (const r of rows.filter((x) => x.outcome === MIGRATION_OUTCOME.EXCEPTION)) problems.push({ source_ref: r.source_ref, problem: "UNRESOLVED_EXCEPTION", detail: r.exception_code });
      if (rows.length !== run.record_count) problems.push({ source_ref: null, problem: "RECORDS_UNACCOUNTED", detail: `${run.record_count - rows.length} source record(s) have no outcome.` });
      const status = problems.length === 0 ? "VERIFIED" : "RECONCILIATION_FAILED";
      setRunStatus(context, run.run_id, status);
      event(context, { runId: run.run_id, planId: run.plan_id }, `RUN_${status}`, { checked: written.length, problems });
      return Object.freeze({ run_id: run.run_id, status, checked: written.length, problems: Object.freeze(problems.map((p) => Object.freeze(p))) });
    },

    // Undoes what a run wrote, through each target domain's own handler.
    // Nothing starts unless every needed handler exists; failures are recorded
    // and not retried.
    async rollbackMigrationRun({ context, runId, reason }) {
      requireHuman(context, "migration.rollback");
      const why = requireText(reason, "reason");
      const run = loadRun(context, runId);
      if (run.mode !== "APPLY" || run.status === "ROLLED_BACK") throw new Error(`MIGRATION_RUN_NOT_ROLLBACKABLE: ${runId} is ${run.mode} ${run.status}.`);
      const written = outcomes(context, run.run_id).filter((r) => r.outcome === MIGRATION_OUTCOME.WRITTEN);
      for (const r of written) if (typeof rollbackHandlers[r.target_domain_id] !== "function") throw new Error(`MIGRATION_ROLLBACK_HANDLER_MISSING: ${r.target_domain_id}`);
      await authorize(context, "migration.rollback", `migration_run:${runId}`);
      const failures = [];
      const evidence = [];
      for (const r of written) {
        try {
          const res = await rollbackHandlers[r.target_domain_id]({ context, target_ref: r.target_ref, idempotency_key: r.idempotency_key });
          if (res?.rolled_back !== true) throw new Error("handler did not confirm rollback");
          evidence.push({ source_ref: r.source_ref, evidence_ref: requireText(res.evidence_ref, "rollback evidence_ref") });
        } catch (err) {
          failures.push({ source_ref: r.source_ref, detail: err instanceof Error ? err.message : "error" });
        }
      }
      const status = failures.length === 0 ? "ROLLED_BACK" : "ROLLBACK_INCOMPLETE";
      setRunStatus(context, run.run_id, status);
      event(context, { runId: run.run_id, planId: run.plan_id }, status, { reason: why, evidence, failures });
      return Object.freeze({ run_id: run.run_id, status, evidence: Object.freeze(evidence), failures: Object.freeze(failures) });
    },

    async getMigrationReport({ context, runId }) {
      const run = loadRun(context, runId);
      await authorize(context, "migration.read", `migration_run:${runId}`);
      return report(context, run);
    },

    async listMigrationEvents({ context, runId = null, planId = null }) {
      const [tenantId, institutionId] = scope(context);
      await authorize(context, "migration.read", `migration:${runId ?? planId ?? "*"}`);
      return db.prepare("SELECT event_type, actor_ref, run_id, plan_id, detail_json, at FROM dm_events WHERE tenant_id = ? AND institution_id = ? AND (? IS NULL OR run_id = ?) AND (? IS NULL OR plan_id = ?) ORDER BY seq")
        .all(tenantId, institutionId, runId, runId, planId, planId)
        .map((r) => Object.freeze({ event_type: r.event_type, actor_ref: r.actor_ref, run_id: r.run_id, plan_id: r.plan_id, detail: JSON.parse(r.detail_json), at: r.at }));
    },

    close() {
      db.close();
    },
  });
}
