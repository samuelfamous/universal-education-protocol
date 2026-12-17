// Cross-border transfer controls (UEP-PRIVACY-001 section 12, UEP-ADR-009
// 5.14; master plan Stage 10.3). Both documents are proposed, not approved,
// and no conformance is claimed.
//
// "A global platform MUST NOT assume one jurisdiction's legal basis applies
// everywhere." So nothing here knows any law. Each institution's jurisdiction
// is a configured fact. Residency rules (a data category must stay in its
// jurisdiction) and transfer authorities (a named mechanism that allows a
// category to go from one jurisdiction to another, for named recipients and
// purposes, until a stated date) are proposed by one person and approved by
// another, and can be revoked.
//
// A transfer out of a jurisdiction is permitted only when an approved,
// unexpired, unrevoked authority covers every category, the recipient and the
// purpose, and no residency rule keeps a category in place. Anything unknown
// (either jurisdiction, any category) is refused.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const TRANSFER_DECISION = Object.freeze({ NOT_CROSS_BORDER: "NOT_CROSS_BORDER", PERMITTED: "PERMITTED", REFUSED: "REFUSED" });

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`INVALID_FIELD: ${label} is required.`);
  return value.trim();
}

function textList(value, label) {
  if (!Array.isArray(value) || value.length === 0 || value.some((x) => typeof x !== "string" || x.trim() === "")) throw new Error(`INVALID_FIELD: ${label} must list at least one value.`);
  return [...new Set(value.map((x) => x.trim()))].sort();
}

function requireIso(value, label) {
  const t = Date.parse(requireText(value, label));
  if (!Number.isFinite(t)) throw new Error(`INVALID_FIELD: ${label} must be an ISO-8601 time.`);
  return new Date(t).toISOString();
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS xb_rules (
      tenant_id TEXT NOT NULL, rule_id TEXT NOT NULL, kind TEXT NOT NULL, body_json TEXT NOT NULL,
      status TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, decision_note TEXT, revoked_by TEXT, revoked_at TEXT, revocation_reason TEXT,
      PRIMARY KEY (tenant_id, rule_id)
    );
    CREATE TABLE IF NOT EXISTS xb_assessments (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, actor_ref TEXT NOT NULL, transfer_json TEXT NOT NULL,
      decision TEXT NOT NULL, reasons_json TEXT NOT NULL, authority_ids_json TEXT NOT NULL, assessed_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS trg_xb_assessments_no_update BEFORE UPDATE ON xb_assessments
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: transfer assessments are kept as made.'); END;
  `);
}

// institutionJurisdictions: { [institutionId]: jurisdiction_ref }, from the
// institutions' own records. Never inferred from hosting location.
export function createCrossBorderTransferControls({ dbPath = ":memory:", sharedServices = null, institutionJurisdictions = {}, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();
  const tenantOf = (context) => requireText(context?.tenant_id, "context.tenant_id");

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

  async function propose(context, kind, ruleId, body) {
    const tenantId = tenantOf(context);
    requireHuman(context, `privacy.propose_${kind.toLowerCase()}`);
    await authorize(context, `privacy.propose_${kind.toLowerCase()}`, `transfer_rule:${ruleId}`);
    if (db.prepare("SELECT 1 FROM xb_rules WHERE tenant_id = ? AND rule_id = ?").get(tenantId, ruleId)) throw new Error(`TRANSFER_RULE_EXISTS: ${ruleId}`);
    db.prepare("INSERT INTO xb_rules (tenant_id, rule_id, kind, body_json, status, proposed_by, proposed_at) VALUES (?, ?, ?, ?, 'PROPOSED', ?, ?)")
      .run(tenantId, ruleId, kind, JSON.stringify(body), context.actor_ref, iso());
    return Object.freeze({ rule_id: ruleId, kind, status: "PROPOSED" });
  }

  function approvedRules(tenantId, kind) {
    return db.prepare("SELECT * FROM xb_rules WHERE tenant_id = ? AND kind = ? AND status = 'APPROVED'").all(tenantId, kind).map((r) => ({ rule_id: r.rule_id, ...JSON.parse(r.body_json) }));
  }

  return Object.freeze({
    // A named legal mechanism allowing categories to move between two
    // jurisdictions, for named recipients and purposes, until a stated time.
    async proposeTransferAuthority({ context, authority }) {
      const a = authority ?? {};
      const id = requireText(a.authority_id, "authority.authority_id");
      const body = {
        source_jurisdiction: requireText(a.source_jurisdiction, "authority.source_jurisdiction"),
        destination_jurisdiction: requireText(a.destination_jurisdiction, "authority.destination_jurisdiction"),
        data_categories: textList(a.data_categories, "authority.data_categories"),
        recipients: textList(a.recipients, "authority.recipients"),
        purposes: textList(a.purposes, "authority.purposes"),
        mechanism_ref: requireText(a.mechanism_ref, "authority.mechanism_ref"),
        legal_basis_ref: requireText(a.legal_basis_ref, "authority.legal_basis_ref"),
        valid_until: requireIso(a.valid_until, "authority.valid_until"),
      };
      if (body.source_jurisdiction === body.destination_jurisdiction) throw new Error("INVALID_FIELD: a transfer authority is between two different jurisdictions.");
      if (body.recipients.includes("*") || body.data_categories.includes("*") || body.purposes.includes("*")) throw new Error("TRANSFER_AUTHORITY_TOO_BROAD: name the recipients, categories and purposes.");
      return propose(context, "TRANSFER_AUTHORITY", id, body);
    },

    // A data category that must stay in its jurisdiction, whatever authority exists.
    async proposeResidencyRule({ context, rule }) {
      const r = rule ?? {};
      const id = requireText(r.rule_id, "rule.rule_id");
      return propose(context, "RESIDENCY_RULE", id, {
        jurisdiction: requireText(r.jurisdiction, "rule.jurisdiction"),
        data_categories: textList(r.data_categories, "rule.data_categories"),
        basis_ref: requireText(r.basis_ref, "rule.basis_ref"),
      });
    },

    async decideTransferRule({ context, ruleId, approve, note }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "privacy.decide_transfer_rule");
      const row = db.prepare("SELECT * FROM xb_rules WHERE tenant_id = ? AND rule_id = ?").get(tenantId, requireText(ruleId, "ruleId"));
      if (!row) throw new Error(`TRANSFER_RULE_NOT_FOUND: ${ruleId}`);
      if (row.status !== "PROPOSED") throw new Error(`TRANSFER_RULE_NOT_PENDING: ${ruleId} is ${row.status}.`);
      if (row.proposed_by === context.actor_ref) throw new Error("TRANSFER_RULE_INDEPENDENT_APPROVAL_REQUIRED: the proposer cannot approve their own rule.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "privacy.decide_transfer_rule", `transfer_rule:${ruleId}`);
      const changed = db.prepare("UPDATE xb_rules SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND rule_id = ? AND status = 'PROPOSED'")
        .run(approve ? "APPROVED" : "REJECTED", context.actor_ref, iso(), text, tenantId, ruleId).changes;
      if (changed !== 1) throw new Error(`TRANSFER_RULE_NOT_PENDING: ${ruleId} was decided by someone else meanwhile.`);
      return Object.freeze({ rule_id: ruleId, status: approve ? "APPROVED" : "REJECTED" });
    },

    async revokeTransferRule({ context, ruleId, reason }) {
      const tenantId = tenantOf(context);
      requireHuman(context, "privacy.revoke_transfer_rule");
      const why = requireText(reason, "reason");
      await authorize(context, "privacy.revoke_transfer_rule", `transfer_rule:${ruleId}`);
      const changed = db.prepare("UPDATE xb_rules SET status = 'REVOKED', revoked_by = ?, revoked_at = ?, revocation_reason = ? WHERE tenant_id = ? AND rule_id = ? AND status = 'APPROVED'")
        .run(context.actor_ref, iso(), why, tenantId, requireText(ruleId, "ruleId")).changes;
      if (changed !== 1) throw new Error(`TRANSFER_RULE_NOT_ACTIVE: ${ruleId}`);
      return Object.freeze({ rule_id: ruleId, status: "REVOKED" });
    },

    // Decides one proposed transfer and records the assessment.
    async assessTransfer({ context, transfer }) {
      const tenantId = tenantOf(context);
      const t = transfer ?? {};
      const sourceInstitution = requireText(t.source_institution_id, "transfer.source_institution_id");
      const destination = typeof t.destination_jurisdiction === "string" && t.destination_jurisdiction.trim() !== "" ? t.destination_jurisdiction.trim() : null;
      const recipient = requireText(t.recipient_ref, "transfer.recipient_ref");
      const purpose = requireText(t.purpose, "transfer.purpose");
      const categories = textList(t.data_categories, "transfer.data_categories");
      await authorize(context, "privacy.assess_transfer", `institution:${sourceInstitution}`);
      const source = typeof institutionJurisdictions[sourceInstitution] === "string" && institutionJurisdictions[sourceInstitution].trim() !== "" ? institutionJurisdictions[sourceInstitution].trim() : null;
      const reasons = [];
      let decision;
      let authorityIds = [];
      if (!source) reasons.push("SOURCE_JURISDICTION_UNKNOWN");
      if (!destination) reasons.push("DESTINATION_JURISDICTION_UNKNOWN");
      if (reasons.length > 0) decision = TRANSFER_DECISION.REFUSED;
      else if (source === destination) decision = TRANSFER_DECISION.NOT_CROSS_BORDER;
      else {
        const at = now();
        for (const r of approvedRules(tenantId, "RESIDENCY_RULE")) {
          if (r.jurisdiction !== source) continue;
          for (const c of categories) if (r.data_categories.includes(c)) reasons.push(`RESIDENCY_REQUIRED:${c}:${r.rule_id}`);
        }
        const authorities = approvedRules(tenantId, "TRANSFER_AUTHORITY").filter((a) => a.source_jurisdiction === source && a.destination_jurisdiction === destination
          && Date.parse(a.valid_until) > at && a.recipients.includes(recipient) && a.purposes.includes(purpose));
        for (const c of categories) {
          const cover = authorities.find((a) => a.data_categories.includes(c));
          if (cover) authorityIds.push(cover.rule_id);
          else reasons.push(`NO_TRANSFER_AUTHORITY:${c}`);
        }
        authorityIds = [...new Set(authorityIds)].sort();
        decision = reasons.length === 0 ? TRANSFER_DECISION.PERMITTED : TRANSFER_DECISION.REFUSED;
      }
      const record = { source_institution_id: sourceInstitution, source_jurisdiction: source, destination_jurisdiction: destination, recipient_ref: recipient, purpose, data_categories: categories };
      db.prepare("INSERT INTO xb_assessments (tenant_id, actor_ref, transfer_json, decision, reasons_json, authority_ids_json, assessed_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(tenantId, context.actor_ref, JSON.stringify(record), decision, JSON.stringify(reasons), JSON.stringify(decision === TRANSFER_DECISION.PERMITTED ? authorityIds : []), iso());
      return Object.freeze({ decision, reasons: Object.freeze(reasons), authority_ids: Object.freeze(decision === TRANSFER_DECISION.PERMITTED ? authorityIds : []), ...record });
    },

    close() { db.close(); },
  });
}
