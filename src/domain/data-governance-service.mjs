// Stage 7.12 data governance: classification, retention, legal holds and
// evidenced disposition.
//
// Reference behaviour for UEP-ADR-009, which is PROPOSED and not approved; no
// conformance is claimed. ADR-009 5.5 says UEP must not invent one global
// retention period, and the plan leaves classification and retention values to
// governance. So this service holds no values of its own: each record class's
// classification, retention trigger, duration or criteria, disposition method
// and legal basis come from the institution, and a rule only takes effect once
// someone other than its author approves it. A record with no approved rule is
// never disposed of.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const DISPOSITION_METHODS = Object.freeze(["DELETE", "DEIDENTIFY", "ARCHIVE", "CRYPTOGRAPHIC_ERASURE"]);
export const RETENTION_RULE_STATUS = Object.freeze({ PROPOSED: "PROPOSED", APPROVED: "APPROVED", REJECTED: "REJECTED" });
const DAY_MS = 24 * 60 * 60 * 1000;

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  }
  return value.trim();
}

function requireTime(value, field) {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) throw new Error(`INVALID_FIELD: ${field} must be a timestamp.`);
  return new Date(value).toISOString();
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS dg_retention_rules (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      record_class TEXT NOT NULL,
      revision INTEGER NOT NULL,
      owning_domain_id TEXT NOT NULL,
      namespace TEXT NOT NULL,
      classification TEXT NOT NULL,
      accountable_owner_ref TEXT NOT NULL,
      retention_trigger TEXT NOT NULL,
      retention_days INTEGER,
      retention_criteria TEXT,
      disposition_method TEXT NOT NULL,
      legal_basis TEXT NOT NULL,
      status TEXT NOT NULL,
      proposed_by TEXT NOT NULL,
      proposed_at TEXT NOT NULL,
      decided_by TEXT,
      decided_at TEXT,
      decision_note TEXT,
      PRIMARY KEY (tenant_id, institution_id, record_class, revision),
      CHECK (retention_days IS NOT NULL OR retention_criteria IS NOT NULL)
    );

    CREATE TABLE IF NOT EXISTS dg_records (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      record_ref TEXT NOT NULL,
      record_class TEXT NOT NULL,
      subject_ref TEXT,
      trigger_at TEXT,
      disposed_at TEXT,
      disposition_method TEXT,
      disposed_by TEXT,
      disposition_evidence TEXT,
      PRIMARY KEY (tenant_id, institution_id, record_ref)
    );

    CREATE TABLE IF NOT EXISTS dg_legal_holds (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      hold_id TEXT NOT NULL,
      scope_type TEXT NOT NULL CHECK (scope_type IN ('RECORDS', 'SUBJECT', 'RECORD_CLASS')),
      scope_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      issued_by TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      review_by TEXT NOT NULL,
      released_by TEXT,
      released_at TEXT,
      release_reason TEXT,
      PRIMARY KEY (tenant_id, institution_id, hold_id)
    );

    CREATE TABLE IF NOT EXISTS dg_events (
      event_id INTEGER PRIMARY KEY AUTOINCREMENT,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      subject TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dg_secondary_removals (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      record_ref TEXT NOT NULL,
      store TEXT NOT NULL,
      status TEXT NOT NULL,
      evidence_ref TEXT,
      last_error TEXT,
      attempts INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, record_ref, store)
    );

    CREATE TRIGGER IF NOT EXISTS trg_dg_events_no_update BEFORE UPDATE ON dg_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: data governance events are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dg_events_no_delete BEFORE DELETE ON dg_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: data governance events cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dg_holds_no_delete BEFORE DELETE ON dg_legal_holds
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: legal holds are released, never deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dg_rules_no_delete BEFORE DELETE ON dg_retention_rules
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: retention rules cannot be deleted.'); END;
  `);
}

// secondaryStores: { [storeName]: async ({ tenant_id, institution_id, record_ref, namespace })
//   => ({ removed: true, evidence_ref }) } for copies outside the owning domain:
// search indexes, caches, analytics stores (UEP-PRIVACY-001 section 13). A
// record counts as disposed only when the owning domain and every secondary
// store have confirmed removal.
export function createDataGovernanceService({ dbPath = ":memory:", sharedServices = null, dispositionHandlers = {}, secondaryStores = {}, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);

  function scope(context) {
    return [requireText(context?.tenant_id, "context.tenant_id"), requireText(context?.institution_id, "context.institution_id")];
  }

  function assertHuman(context, label) {
    if (isAutomatedActor(context)) {
      throw new Error(`DATA_GOVERNANCE_HUMAN_DECISION_REQUIRED: ${label} must be made by an accountable person.`);
    }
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
        requesting_domain_id: "institution_governance",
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

  function event(context, type, subject, detail) {
    db.prepare("INSERT INTO dg_events (tenant_id, institution_id, event_type, subject, actor_ref, detail_json, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(...scope(context), type, subject, context.actor_ref, JSON.stringify(detail ?? {}), new Date(now()).toISOString());
  }

  function approvedRule(context, recordClass) {
    return db.prepare(`
      SELECT * FROM dg_retention_rules
      WHERE tenant_id = ? AND institution_id = ? AND record_class = ? AND status = 'APPROVED'
      ORDER BY revision DESC LIMIT 1
    `).get(...scope(context), recordClass) ?? null;
  }

  function activeHoldsFor(context, record) {
    const holds = db.prepare(`
      SELECT * FROM dg_legal_holds WHERE tenant_id = ? AND institution_id = ? AND released_at IS NULL
    `).all(...scope(context));
    return holds.filter((h) => {
      const s = JSON.parse(h.scope_json);
      if (h.scope_type === "RECORDS") return s.includes(record.record_ref);
      if (h.scope_type === "SUBJECT") return record.subject_ref !== null && s === record.subject_ref;
      return s === record.record_class;
    });
  }

  // Dispositions under way in this process. A second request for the same
  // record is refused rather than calling the destruction handler twice.
  const disposing = new Set();

  function pendingSecondary(context, recordRef) {
    return db.prepare("SELECT store FROM dg_secondary_removals WHERE tenant_id = ? AND institution_id = ? AND record_ref = ? AND status != 'REMOVED' ORDER BY store")
      .all(...scope(context), recordRef).map((r) => r.store);
  }

  async function removeFromSecondaryStores(context, record, namespace, stores) {
    const [tenantId, institutionId] = scope(context);
    const results = {};
    for (const store of stores) {
      let res;
      try {
        res = await secondaryStores[store]({ tenant_id: tenantId, institution_id: institutionId, record_ref: record, namespace });
      } catch (err) {
        res = { removed: false, error: err instanceof Error ? err.message : "store_error" };
      }
      const ok = res?.removed === true && typeof res.evidence_ref === "string" && res.evidence_ref.trim() !== "";
      db.prepare(`
        INSERT INTO dg_secondary_removals (tenant_id, institution_id, record_ref, store, status, evidence_ref, last_error, attempts, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT (tenant_id, institution_id, record_ref, store) DO UPDATE SET status = excluded.status, evidence_ref = excluded.evidence_ref,
          last_error = excluded.last_error, attempts = dg_secondary_removals.attempts + 1, updated_at = excluded.updated_at
      `).run(tenantId, institutionId, record, store, ok ? "REMOVED" : "PENDING", ok ? res.evidence_ref : null, ok ? null : (res?.error ?? "NO_EVIDENCE"), new Date(now()).toISOString());
      results[store] = ok ? { removed: true, evidence_ref: res.evidence_ref } : { removed: false, error: res?.error ?? "NO_EVIDENCE" };
    }
    return results;
  }

  function assess(context, record, atMs) {
    if (record.disposed_at) {
      const pending = pendingSecondary(context, record.record_ref);
      return pending.length > 0 ? { state: "SECONDARY_REMOVAL_PENDING", pending_stores: pending } : { state: "DISPOSED" };
    }
    const rule = approvedRule(context, record.record_class);
    if (!rule) return { state: "NO_APPROVED_RULE" };
    if (!record.trigger_at) return { state: "TRIGGER_NOT_REACHED", rule };
    if (rule.retention_days === null) return { state: "NEEDS_CRITERIA_DECISION", rule };
    const dueAt = Date.parse(record.trigger_at) + rule.retention_days * DAY_MS;
    if (atMs < dueAt) return { state: "RETAINED", rule, due_at: new Date(dueAt).toISOString() };
    const holds = activeHoldsFor(context, record);
    if (holds.length > 0) return { state: "HELD", rule, due_at: new Date(dueAt).toISOString(), hold_ids: holds.map((h) => h.hold_id) };
    return { state: "DUE", rule, due_at: new Date(dueAt).toISOString() };
  }

  return Object.freeze({
    // A rule proposal: every value comes from the institution's governance.
    async proposeRetentionRule({ context, rule }) {
      const [tenantId, institutionId] = scope(context);
      assertHuman(context, "data_governance.propose_retention_rule");
      const recordClass = requireText(rule?.record_class, "rule.record_class");
      const fields = {
        owning_domain_id: requireText(rule.owning_domain_id, "rule.owning_domain_id"),
        namespace: requireText(rule.namespace, "rule.namespace"),
        classification: requireText(rule.classification, "rule.classification"),
        accountable_owner_ref: requireText(rule.accountable_owner_ref, "rule.accountable_owner_ref"),
        retention_trigger: requireText(rule.retention_trigger, "rule.retention_trigger"),
        legal_basis: requireText(rule.legal_basis, "rule.legal_basis"),
      };
      const days = rule.retention_days ?? null;
      const criteria = rule.retention_criteria ?? null;
      if (days === null && criteria === null) throw new Error("INVALID_FIELD: a rule needs retention_days or retention_criteria.");
      if (days !== null && (!Number.isSafeInteger(days) || days <= 0)) throw new Error("INVALID_FIELD: rule.retention_days must be a positive whole number.");
      if (criteria !== null) requireText(criteria, "rule.retention_criteria");
      if (!DISPOSITION_METHODS.includes(rule.disposition_method)) throw new Error(`INVALID_FIELD: rule.disposition_method must be one of ${DISPOSITION_METHODS.join(", ")}.`);
      await authorize(context, "data_governance.propose_retention_rule", `record_class:${recordClass}`);
      const last = db.prepare("SELECT MAX(revision) AS r FROM dg_retention_rules WHERE tenant_id = ? AND institution_id = ? AND record_class = ?").get(tenantId, institutionId, recordClass);
      const revision = (last?.r ?? 0) + 1;
      db.prepare(`
        INSERT INTO dg_retention_rules (
          tenant_id, institution_id, record_class, revision, owning_domain_id, namespace, classification, accountable_owner_ref,
          retention_trigger, retention_days, retention_criteria, disposition_method, legal_basis, status, proposed_by, proposed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED', ?, ?)
      `).run(tenantId, institutionId, recordClass, revision, fields.owning_domain_id, fields.namespace, fields.classification,
        fields.accountable_owner_ref, fields.retention_trigger, days, criteria, rule.disposition_method, fields.legal_basis,
        context.actor_ref, new Date(now()).toISOString());
      event(context, "RULE_PROPOSED", recordClass, { revision });
      return Object.freeze({ record_class: recordClass, revision, status: RETENTION_RULE_STATUS.PROPOSED });
    },

    async decideRetentionRule({ context, recordClass, revision, approve, note }) {
      const [tenantId, institutionId] = scope(context);
      assertHuman(context, "data_governance.decide_retention_rule");
      const row = db.prepare("SELECT * FROM dg_retention_rules WHERE tenant_id = ? AND institution_id = ? AND record_class = ? AND revision = ?")
        .get(tenantId, institutionId, requireText(recordClass, "recordClass"), revision);
      if (!row) throw new Error(`RETENTION_RULE_NOT_FOUND: ${recordClass} revision ${revision}`);
      if (row.status !== "PROPOSED") throw new Error(`RETENTION_RULE_NOT_PENDING: ${recordClass} revision ${revision} is ${row.status}.`);
      if (row.proposed_by === context.actor_ref) throw new Error("RETENTION_RULE_INDEPENDENT_APPROVAL_REQUIRED: the author cannot approve their own rule.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "data_governance.decide_retention_rule", `record_class:${recordClass}`);
      db.prepare(`
        UPDATE dg_retention_rules SET status = ?, decided_by = ?, decided_at = ?, decision_note = ?
        WHERE tenant_id = ? AND institution_id = ? AND record_class = ? AND revision = ? AND status = 'PROPOSED'
      `).run(approve ? "APPROVED" : "REJECTED", context.actor_ref, new Date(now()).toISOString(), text, tenantId, institutionId, recordClass, revision);
      event(context, approve ? "RULE_APPROVED" : "RULE_REJECTED", recordClass, { revision, note: text });
      return Object.freeze({ record_class: recordClass, revision, status: approve ? "APPROVED" : "REJECTED" });
    },

    async trackRecord({ context, recordRef, recordClass, subjectRef = null }) {
      const [tenantId, institutionId] = scope(context);
      const ref = requireText(recordRef, "recordRef");
      const cls = requireText(recordClass, "recordClass");
      await authorize(context, "data_governance.track_record", `record:${ref}`);
      const existing = db.prepare("SELECT record_class FROM dg_records WHERE tenant_id = ? AND institution_id = ? AND record_ref = ?").get(tenantId, institutionId, ref);
      if (existing) throw new Error(`RECORD_ALREADY_TRACKED: ${ref}`);
      db.prepare("INSERT INTO dg_records (tenant_id, institution_id, record_ref, record_class, subject_ref) VALUES (?, ?, ?, ?, ?)")
        .run(tenantId, institutionId, ref, cls, subjectRef);
      return Object.freeze({ record_ref: ref, record_class: cls, subject_ref: subjectRef });
    },

    // The rule's trigger event happened for a record, e.g. a learner left.
    async recordRetentionTrigger({ context, recordRef, triggeredAt }) {
      const [tenantId, institutionId] = scope(context);
      const at = requireTime(triggeredAt, "triggeredAt");
      if (Date.parse(at) > now()) throw new Error("INVALID_FIELD: a trigger cannot be in the future.");
      await authorize(context, "data_governance.record_trigger", `record:${recordRef}`);
      const res = db.prepare("UPDATE dg_records SET trigger_at = ? WHERE tenant_id = ? AND institution_id = ? AND record_ref = ? AND trigger_at IS NULL")
        .run(at, tenantId, institutionId, requireText(recordRef, "recordRef"));
      if (res.changes !== 1) throw new Error(`RETENTION_TRIGGER_NOT_RECORDED: ${recordRef} is unknown or already triggered.`);
      event(context, "TRIGGER_RECORDED", recordRef, { triggered_at: at });
      return Object.freeze({ record_ref: recordRef, trigger_at: at });
    },

    // ADR-009 5.8: holds name exactly what they cover, and carry a review date.
    async issueLegalHold({ context, holdId, scopeType, scope: holdScope, reason, reviewBy }) {
      const [tenantId, institutionId] = scope(context);
      assertHuman(context, "data_governance.issue_legal_hold");
      const id = requireText(holdId, "holdId");
      let scopeValue;
      if (scopeType === "RECORDS") {
        if (!Array.isArray(holdScope) || holdScope.length === 0) throw new Error("INVALID_FIELD: a RECORDS hold lists the records it covers.");
        scopeValue = [...new Set(holdScope.map((r) => requireText(r, "scope[]")))];
      } else if (scopeType === "SUBJECT" || scopeType === "RECORD_CLASS") {
        scopeValue = requireText(holdScope, "scope");
      } else {
        throw new Error("INVALID_FIELD: scopeType must be RECORDS, SUBJECT or RECORD_CLASS.");
      }
      if (JSON.stringify(scopeValue).match(/[*%]/)) throw new Error("LEGAL_HOLD_SCOPE_TOO_BROAD: a hold must name its records, subject or class exactly.");
      const why = requireText(reason, "reason");
      const review = requireTime(reviewBy, "reviewBy");
      if (Date.parse(review) <= now()) throw new Error("INVALID_FIELD: reviewBy must be in the future.");
      await authorize(context, "data_governance.issue_legal_hold", `legal_hold:${id}`);
      if (db.prepare("SELECT 1 FROM dg_legal_holds WHERE tenant_id = ? AND institution_id = ? AND hold_id = ?").get(tenantId, institutionId, id)) {
        throw new Error(`LEGAL_HOLD_EXISTS: ${id}`);
      }
      db.prepare(`
        INSERT INTO dg_legal_holds (tenant_id, institution_id, hold_id, scope_type, scope_json, reason, issued_by, issued_at, review_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(tenantId, institutionId, id, scopeType, JSON.stringify(scopeValue), why, context.actor_ref, new Date(now()).toISOString(), review);
      event(context, "HOLD_ISSUED", id, { scope_type: scopeType, scope: scopeValue, reason: why, review_by: review });
      return Object.freeze({ hold_id: id, scope_type: scopeType, review_by: review });
    },

    async releaseLegalHold({ context, holdId, reason }) {
      const [tenantId, institutionId] = scope(context);
      assertHuman(context, "data_governance.release_legal_hold");
      const why = requireText(reason, "reason");
      await authorize(context, "data_governance.release_legal_hold", `legal_hold:${holdId}`);
      const res = db.prepare(`
        UPDATE dg_legal_holds SET released_by = ?, released_at = ?, release_reason = ?
        WHERE tenant_id = ? AND institution_id = ? AND hold_id = ? AND released_at IS NULL
      `).run(context.actor_ref, new Date(now()).toISOString(), why, tenantId, institutionId, requireText(holdId, "holdId"));
      if (res.changes !== 1) throw new Error(`LEGAL_HOLD_NOT_ACTIVE: ${holdId}`);
      event(context, "HOLD_RELEASED", holdId, { reason: why });
      return Object.freeze({ hold_id: holdId, released: true });
    },

    // Where every tracked record stands. Holds past their review date still hold,
    // and are listed for review; nothing is released automatically.
    async getRetentionStatus({ context, asOf = null }) {
      const [tenantId, institutionId] = scope(context);
      const atMs = asOf === null ? now() : Date.parse(asOf);
      if (Number.isNaN(atMs)) throw new Error("INVALID_FIELD: asOf must be a timestamp.");
      await authorize(context, "data_governance.read_retention_status", `institution:${institutionId}`);
      const records = db.prepare("SELECT * FROM dg_records WHERE tenant_id = ? AND institution_id = ? ORDER BY record_ref").all(tenantId, institutionId);
      const holds = db.prepare("SELECT hold_id, review_by FROM dg_legal_holds WHERE tenant_id = ? AND institution_id = ? AND released_at IS NULL ORDER BY hold_id").all(tenantId, institutionId);
      return Object.freeze({
        as_of: new Date(atMs).toISOString(),
        records: Object.freeze(records.map((r) => {
          const a = assess(context, r, atMs);
          return Object.freeze({ record_ref: r.record_ref, record_class: r.record_class, state: a.state, due_at: a.due_at ?? null, hold_ids: Object.freeze(a.hold_ids ?? []), pending_stores: Object.freeze(a.pending_stores ?? []) });
        })),
        holds_needing_review: Object.freeze(holds.filter((h) => Date.parse(h.review_by) <= atMs).map((h) => h.hold_id)),
      });
    },

    // Disposes of one due record through the owning domain's handler and keeps
    // the evidence. A failure is recorded and not retried automatically.
    async disposeRecord({ context, recordRef }) {
      const [tenantId, institutionId] = scope(context);
      assertHuman(context, "data_governance.dispose_record");
      const ref = requireText(recordRef, "recordRef");
      const record = db.prepare("SELECT * FROM dg_records WHERE tenant_id = ? AND institution_id = ? AND record_ref = ?").get(tenantId, institutionId, ref);
      if (!record) throw new Error(`RECORD_NOT_TRACKED: ${ref}`);
      const a = assess(context, record, now());
      if (a.state !== "DUE") throw new Error(`DISPOSITION_NOT_PERMITTED: ${ref} is ${a.state}${a.hold_ids ? ` (holds: ${a.hold_ids.join(", ")})` : ""}.`);
      await authorize(context, "data_governance.dispose_record", `record:${ref}`);
      // Re-assess after authorization: a legal hold may have been placed, or the
      // record disposed, while this call waited.
      const again = assess(context, db.prepare("SELECT * FROM dg_records WHERE tenant_id = ? AND institution_id = ? AND record_ref = ?").get(tenantId, institutionId, ref), now());
      if (again.state !== "DUE") throw new Error(`DISPOSITION_NOT_PERMITTED: ${ref} is ${again.state}${again.hold_ids ? ` (holds: ${again.hold_ids.join(", ")})` : ""}.`);
      const key = `${tenantId}\u0000${institutionId}\u0000${ref}`;
      if (disposing.has(key)) throw new Error(`DISPOSITION_IN_PROGRESS: ${ref} is already being disposed.`);
      const handler = dispositionHandlers[a.rule.namespace];
      if (typeof handler !== "function") {
        event(context, "DISPOSITION_FAILED", ref, { reason: "HANDLER_UNAVAILABLE", namespace: a.rule.namespace });
        throw new Error(`DISPOSITION_HANDLER_UNAVAILABLE: no handler for ${a.rule.namespace}; nothing was disposed.`);
      }
      let result;
      disposing.add(key);
      try {
        result = await handler({ tenant_id: tenantId, institution_id: institutionId, record_ref: ref, method: a.rule.disposition_method });
      } catch (err) {
        result = { disposed: false, error: err instanceof Error ? err.message : "handler_error" };
      } finally {
        disposing.delete(key);
      }
      if (result?.disposed !== true || typeof result.evidence_ref !== "string" || !result.evidence_ref.trim()) {
        event(context, "DISPOSITION_FAILED", ref, { reason: result?.error ?? "NO_EVIDENCE", automatic_retry: false });
        throw new Error(`DISPOSITION_FAILED: ${ref} was not confirmed disposed; recorded for follow-up, not retried.`);
      }
      const at = new Date(now()).toISOString();
      db.prepare(`
        UPDATE dg_records SET disposed_at = ?, disposition_method = ?, disposed_by = ?, disposition_evidence = ?
        WHERE tenant_id = ? AND institution_id = ? AND record_ref = ? AND disposed_at IS NULL
      `).run(at, a.rule.disposition_method, context.actor_ref, result.evidence_ref, tenantId, institutionId, ref);
      event(context, "DISPOSED", ref, { method: a.rule.disposition_method, rule_revision: a.rule.revision, evidence_ref: result.evidence_ref });
      // The owning domain's copy is gone; now every secondary copy. A store
      // that does not confirm stays pending and is retried only by a person.
      const secondary = await removeFromSecondaryStores(context, ref, a.rule.namespace, Object.keys(secondaryStores).sort());
      const pending = Object.entries(secondary).filter(([, r]) => !r.removed).map(([name]) => name);
      if (Object.keys(secondary).length > 0) event(context, pending.length > 0 ? "SECONDARY_REMOVAL_PENDING" : "SECONDARY_REMOVAL_COMPLETE", ref, { stores: secondary, automatic_retry: false });
      return Object.freeze({
        record_ref: ref, disposed_at: at, method: a.rule.disposition_method, evidence_ref: result.evidence_ref,
        state: pending.length > 0 ? "SECONDARY_REMOVAL_PENDING" : "DISPOSED",
        secondary_stores: Object.freeze(secondary), pending_stores: Object.freeze(pending),
      });
    },

    // A person retries the secondary stores that have not confirmed removal.
    async retrySecondaryRemoval({ context, recordRef }) {
      const [tenantId, institutionId] = scope(context);
      assertHuman(context, "data_governance.retry_secondary_removal");
      const ref = requireText(recordRef, "recordRef");
      const record = db.prepare("SELECT * FROM dg_records WHERE tenant_id = ? AND institution_id = ? AND record_ref = ?").get(tenantId, institutionId, ref);
      if (!record) throw new Error(`RECORD_NOT_TRACKED: ${ref}`);
      if (!record.disposed_at) throw new Error(`RECORD_NOT_DISPOSED: ${ref}`);
      const pending = pendingSecondary(context, ref);
      if (pending.length === 0) throw new Error(`SECONDARY_REMOVAL_NOT_PENDING: ${ref}`);
      await authorize(context, "data_governance.dispose_record", `record:${ref}`);
      const rule = approvedRule(context, record.record_class);
      const results = await removeFromSecondaryStores(context, ref, rule?.namespace ?? null, pending);
      const still = pendingSecondary(context, ref);
      event(context, still.length > 0 ? "SECONDARY_REMOVAL_PENDING" : "SECONDARY_REMOVAL_COMPLETE", ref, { stores: results, retried: pending });
      return Object.freeze({ record_ref: ref, state: still.length > 0 ? "SECONDARY_REMOVAL_PENDING" : "DISPOSED", pending_stores: Object.freeze(still) });
    },

    async listDataGovernanceEvents({ context, subject }) {
      const [tenantId, institutionId] = scope(context);
      await authorize(context, "data_governance.read_events", `subject:${subject}`);
      return Object.freeze(db.prepare("SELECT event_type, subject, actor_ref, detail_json, recorded_at FROM dg_events WHERE tenant_id = ? AND institution_id = ? AND subject = ? ORDER BY event_id")
        .all(tenantId, institutionId, requireText(subject, "subject")).map(({ detail_json, ...e }) => Object.freeze({ ...e, detail: JSON.parse(detail_json) })));
    },

    close() {
      db.close();
    },
  });
}
