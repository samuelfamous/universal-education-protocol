// Processor accountability (UEP-PRIVACY-001, UEP-ADR-009; master plan Stage
// 10.3 "Processor accountability"). Both documents are proposed, and no
// conformance is claimed.
//
// A processor is an outside party that handles personal data for the
// institution: an AI provider, a connector vendor, a hosting or messaging
// service. Each one is recorded with the services it provides, the data
// categories it may receive, where it processes them, its agreement, its
// sub-processors, a security assessment and the date by which it must be
// reviewed again. One person proposes, another approves, and anyone with
// authority can suspend it at once.
//
// A processor may receive a data category only while it is approved, its
// review date has not passed and the category is in its approved list. Which
// processors are acceptable, and how often they are reviewed, are the
// institution's decisions; nothing here chooses them.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`INVALID_FIELD: ${label} is required.`);
  return value.trim();
}

function textList(value, label, { allowEmpty = false } = {}) {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0) || value.some((x) => typeof x !== "string" || x.trim() === "")) throw new Error(`INVALID_FIELD: ${label} must be a list of text${allowEmpty ? "" : " with at least one entry"}.`);
  return [...new Set(value.map((x) => x.trim()))].sort();
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS processors (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, processor_ref TEXT NOT NULL, revision INTEGER NOT NULL,
      body_json TEXT NOT NULL, status TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, decision_note TEXT, suspended_by TEXT, suspended_at TEXT, suspension_reason TEXT,
      PRIMARY KEY (tenant_id, institution_id, processor_ref, revision)
    );
  `);
}

export function createProcessorRegister({ dbPath = ":memory:", sharedServices = null, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();
  const scope = (context) => [requireText(context?.tenant_id, "context.tenant_id"), requireText(context?.institution_id, "context.institution_id")];

  async function authorize(context, action, resourceRef) {
    requireText(context?.actor_ref, "context.actor_ref");
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "privacy_operations", action, resource_ref: resourceRef,
        actor_context: { actor_ref: context.actor_ref, tenant_id: context.tenant_id, institution_id: context.institution_id ?? null, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true },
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

  function latest(tenantId, institutionId, ref, status = null) {
    const row = status
      ? db.prepare("SELECT * FROM processors WHERE tenant_id = ? AND institution_id = ? AND processor_ref = ? AND status = ? ORDER BY revision DESC LIMIT 1").get(tenantId, institutionId, ref, status)
      : db.prepare("SELECT * FROM processors WHERE tenant_id = ? AND institution_id = ? AND processor_ref = ? ORDER BY revision DESC LIMIT 1").get(tenantId, institutionId, ref);
    return row ? { ...row, body: JSON.parse(row.body_json) } : null;
  }

  // Answers whether this processor may receive this data category now.
  function check(tenantId, institutionId, processorRef, dataCategory) {
    const ref = requireText(processorRef, "processorRef");
    const category = requireText(dataCategory, "dataCategory");
    const suspended = latest(tenantId, institutionId, ref);
    if (suspended?.status === "SUSPENDED") return { permitted: false, reason: "PROCESSOR_SUSPENDED" };
    const p = latest(tenantId, institutionId, ref, "APPROVED");
    if (!p) return { permitted: false, reason: "PROCESSOR_NOT_APPROVED" };
    if (Date.parse(p.body.review_by) <= now()) return { permitted: false, reason: "PROCESSOR_REVIEW_OVERDUE" };
    if (!p.body.data_categories.includes(category)) return { permitted: false, reason: "PROCESSOR_CATEGORY_NOT_APPROVED" };
    return { permitted: true, revision: p.revision, agreement_ref: p.body.agreement_ref, processing_locations: p.body.processing_locations };
  }

  return Object.freeze({
    async proposeProcessor({ context, processor }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "privacy.propose_processor");
      const p = processor ?? {};
      const ref = requireText(p.processor_ref, "processor.processor_ref");
      const reviewBy = Date.parse(requireText(p.review_by, "processor.review_by"));
      if (!Number.isFinite(reviewBy) || reviewBy <= now()) throw new Error("INVALID_FIELD: processor.review_by must be a future ISO-8601 time.");
      const body = {
        legal_name: requireText(p.legal_name, "processor.legal_name"),
        services: textList(p.services, "processor.services"),
        data_categories: textList(p.data_categories, "processor.data_categories"),
        processing_locations: textList(p.processing_locations, "processor.processing_locations"),
        agreement_ref: requireText(p.agreement_ref, "processor.agreement_ref"),
        sub_processors: textList(p.sub_processors ?? [], "processor.sub_processors", { allowEmpty: true }),
        security_assessment_ref: requireText(p.security_assessment_ref, "processor.security_assessment_ref"),
        review_by: new Date(reviewBy).toISOString(),
      };
      if (body.data_categories.includes("*")) throw new Error("PROCESSOR_SCOPE_TOO_BROAD: name the data categories.");
      await authorize(context, "privacy.propose_processor", `processor:${ref}`);
      const prev = latest(tenantId, institutionId, ref);
      if (prev?.status === "PROPOSED") throw new Error(`PROCESSOR_PROPOSAL_PENDING: ${ref} revision ${prev.revision} is still pending.`);
      const revision = (prev?.revision ?? 0) + 1;
      db.prepare("INSERT INTO processors (tenant_id, institution_id, processor_ref, revision, body_json, status, proposed_by, proposed_at) VALUES (?, ?, ?, ?, ?, 'PROPOSED', ?, ?)")
        .run(tenantId, institutionId, ref, revision, JSON.stringify(body), context.actor_ref, iso());
      return Object.freeze({ processor_ref: ref, revision, status: "PROPOSED" });
    },

    // An approval replaces the earlier approved revision. A suspension stays
    // until a newer revision is approved.
    async decideProcessor({ context, processorRef, revision, approve, note }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "privacy.decide_processor");
      const ref = requireText(processorRef, "processorRef");
      const row = db.prepare("SELECT * FROM processors WHERE tenant_id = ? AND institution_id = ? AND processor_ref = ? AND revision = ?").get(tenantId, institutionId, ref, revision);
      if (!row) throw new Error(`PROCESSOR_NOT_FOUND: ${ref} revision ${revision}`);
      if (row.status !== "PROPOSED") throw new Error(`PROCESSOR_NOT_PENDING: ${ref} revision ${revision} is ${row.status}.`);
      if (row.proposed_by === context.actor_ref) throw new Error("PROCESSOR_INDEPENDENT_APPROVAL_REQUIRED: the proposer cannot approve their own processor.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "privacy.decide_processor", `processor:${ref}`);
      db.exec("BEGIN IMMEDIATE");
      try {
        const changed = db.prepare("UPDATE processors SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND institution_id = ? AND processor_ref = ? AND revision = ? AND status = 'PROPOSED'")
          .run(approve ? "APPROVED" : "REJECTED", context.actor_ref, iso(), text, tenantId, institutionId, ref, revision).changes;
        if (changed !== 1) throw new Error(`PROCESSOR_NOT_PENDING: ${ref} revision ${revision} was decided by someone else meanwhile.`);
        if (approve) db.prepare("UPDATE processors SET status = 'SUPERSEDED' WHERE tenant_id = ? AND institution_id = ? AND processor_ref = ? AND revision < ? AND status IN ('APPROVED', 'SUSPENDED')").run(tenantId, institutionId, ref, revision);
        db.exec("COMMIT");
      } catch (err) { db.exec("ROLLBACK"); throw err; }
      return Object.freeze({ processor_ref: ref, revision, status: approve ? "APPROVED" : "REJECTED" });
    },

    // Takes effect at once, for example after a breach report.
    async suspendProcessor({ context, processorRef, reason }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "privacy.suspend_processor");
      const ref = requireText(processorRef, "processorRef");
      const why = requireText(reason, "reason");
      await authorize(context, "privacy.suspend_processor", `processor:${ref}`);
      const changed = db.prepare("UPDATE processors SET status = 'SUSPENDED', suspended_by = ?, suspended_at = ?, suspension_reason = ? WHERE tenant_id = ? AND institution_id = ? AND processor_ref = ? AND status = 'APPROVED'")
        .run(context.actor_ref, iso(), why, tenantId, institutionId, ref).changes;
      if (changed !== 1) throw new Error(`PROCESSOR_NOT_APPROVED: ${ref}`);
      return Object.freeze({ processor_ref: ref, status: "SUSPENDED" });
    },

    checkProcessor({ tenantId, institutionId, processorRef, dataCategory }) {
      return Object.freeze(check(requireText(tenantId, "tenantId"), requireText(institutionId, "institutionId"), processorRef, dataCategory));
    },

    // Every processor's current standing, including overdue reviews.
    async listProcessors({ context }) {
      const [tenantId, institutionId] = scope(context);
      await authorize(context, "privacy.read_processors", "processor:*");
      const refs = db.prepare("SELECT DISTINCT processor_ref FROM processors WHERE tenant_id = ? AND institution_id = ? ORDER BY processor_ref").all(tenantId, institutionId).map((r) => r.processor_ref);
      return Object.freeze(refs.map((ref) => {
        const cur = latest(tenantId, institutionId, ref);
        const approved = latest(tenantId, institutionId, ref, "APPROVED");
        return Object.freeze({
          processor_ref: ref, latest_status: cur.status, approved_revision: approved?.revision ?? null,
          review_by: approved?.body.review_by ?? null, review_overdue: approved ? Date.parse(approved.body.review_by) <= now() : null,
        });
      }));
    },

    close() { db.close(); },
  });
}
