// Offline capability classification (UEP-OFFLINE-001 section 3; master plan
// Stage 3.1 and Part IV "Offline capability classification").
//
// UEP-OFFLINE-001 is proposed, not approved, so nothing here claims
// conformance to it. It says every workflow needs an explicit classification
// approved by its responsible domain:
// - OFFLINE_SAFE: may complete locally; institutional acceptance stays pending;
// - OFFLINE_CONDITIONAL: only with a verified, unexpired, unrevoked offline
//   grant that covers the workflow;
// - ONLINE_REQUIRED: never proceeds offline;
// - EMERGENCY_GOVERNED: only under the named emergency procedure, with a
//   justification and an accountable authority, and it must be reviewed.
//
// Classifications are proposed by one person and approved by another for the
// responsible domain. No classification is pre-filled: until one is approved,
// a workflow is treated as ONLINE_REQUIRED, and the workflow is not ready for
// production enablement. Freshness and clock limits are references to
// approved policy, never numbers chosen here.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const OFFLINE_CLASSIFICATION = Object.freeze({
  OFFLINE_SAFE: "OFFLINE_SAFE",
  OFFLINE_CONDITIONAL: "OFFLINE_CONDITIONAL",
  ONLINE_REQUIRED: "ONLINE_REQUIRED",
  EMERGENCY_GOVERNED: "EMERGENCY_GOVERNED",
});

const TEXT_FIELDS = ["record_owner_institution_id", "failure_behavior", "expiry_and_revocation_behavior", "recovery_behavior", "reconciliation_authority", "safeguarding_requirements", "retention_ref"];
const LIST_FIELDS = ["permitted_local_actions", "prohibited_actions", "cacheable_data"];

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`INVALID_FIELD: ${label} is required.`);
  return value.trim();
}

function validateEvidence(domainId, classification, evidence) {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) throw new Error("INVALID_FIELD: evidence is required.");
  if (evidence.responsible_domain !== domainId) throw new Error(`INVALID_FIELD: evidence.responsible_domain must be ${domainId}.`);
  const out = { responsible_domain: domainId };
  for (const f of TEXT_FIELDS) out[f] = requireText(evidence[f], `evidence.${f}`);
  for (const f of LIST_FIELDS) {
    if (!Array.isArray(evidence[f]) || evidence[f].some((x) => typeof x !== "string" || x.trim() === "")) throw new Error(`INVALID_FIELD: evidence.${f} must be a list of text.`);
    out[f] = evidence[f].map((x) => x.trim());
  }
  if (classification !== OFFLINE_CLASSIFICATION.ONLINE_REQUIRED && out.permitted_local_actions.length === 0) {
    throw new Error("INVALID_FIELD: evidence.permitted_local_actions must name what may be done offline.");
  }
  if (classification === OFFLINE_CLASSIFICATION.ONLINE_REQUIRED && out.permitted_local_actions.length > 0) {
    throw new Error("INVALID_FIELD: an ONLINE_REQUIRED workflow permits no local actions.");
  }
  if (classification === OFFLINE_CLASSIFICATION.OFFLINE_CONDITIONAL) {
    out.grant_requirement_ref = requireText(evidence.grant_requirement_ref, "evidence.grant_requirement_ref");
    out.freshness_policy_ref = requireText(evidence.freshness_policy_ref, "evidence.freshness_policy_ref");
  }
  if (classification === OFFLINE_CLASSIFICATION.EMERGENCY_GOVERNED) {
    out.emergency_procedure_ref = requireText(evidence.emergency_procedure_ref, "evidence.emergency_procedure_ref");
  }
  return out;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS offline_classifications (
      tenant_id TEXT NOT NULL, proposal_id TEXT NOT NULL, domain_id TEXT NOT NULL, workflow TEXT NOT NULL,
      classification TEXT NOT NULL, evidence_json TEXT NOT NULL, proposed_by TEXT NOT NULL, proposed_at TEXT NOT NULL,
      status TEXT NOT NULL, decided_by TEXT, decided_at TEXT, decision_note TEXT,
      PRIMARY KEY (tenant_id, proposal_id)
    );
    CREATE TRIGGER IF NOT EXISTS trg_offline_classifications_no_delete BEFORE DELETE ON offline_classifications
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: classification records are kept.'); END;
  `);
}

// `workflows` lists every workflow that needs a classification, as
// { domain_id, workflow }. Use workflowsFromCatalog() for the domain catalogue.
export function workflowsFromCatalog(catalog) {
  const out = [];
  for (const d of catalog.listDomains()) {
    for (const command of Object.keys(d.contract?.capabilities?.commands ?? {}).sort()) out.push(Object.freeze({ domain_id: d.domain_id, workflow: command }));
  }
  return Object.freeze(out);
}

export function createOfflineCapabilityClassification({ workflows, sharedServices = null, dbPath = ":memory:", now = () => Date.now() } = {}) {
  if (!Array.isArray(workflows) || workflows.length === 0) throw new Error("INVALID_INPUT: workflows to classify are required.");
  const known = new Set(workflows.map((w) => `${requireText(w?.domain_id, "workflow.domain_id")}\u0000${requireText(w?.workflow, "workflow.workflow")}`));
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
        requesting_domain_id: "offline_operations", action, resource_ref: resourceRef,
        actor_context: { actor_ref: context.actor_ref, tenant_id: context.tenant_id, institution_id: context.institution_id ?? null, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${decision?.reason ?? "DENY"}).`);
  }

  function requireKnown(domainId, workflow) {
    if (!known.has(`${domainId}\u0000${workflow}`)) throw new Error(`UNKNOWN_WORKFLOW: ${domainId}/${workflow} is not in the catalogue.`);
  }

  function approved(tenantId, domainId, workflow) {
    const row = db.prepare("SELECT * FROM offline_classifications WHERE tenant_id = ? AND domain_id = ? AND workflow = ? AND status = 'APPROVED'").get(tenantId, domainId, workflow);
    return row ? { ...row, evidence: JSON.parse(row.evidence_json) } : null;
  }

  return Object.freeze({
    async proposeClassification({ context, proposalId, domainId, workflow, classification, evidence }) {
      const tenantId = tenantOf(context);
      const id = requireText(proposalId, "proposalId");
      requireKnown(requireText(domainId, "domainId"), requireText(workflow, "workflow"));
      if (!Object.values(OFFLINE_CLASSIFICATION).includes(classification)) throw new Error(`INVALID_FIELD: classification must be one of ${Object.values(OFFLINE_CLASSIFICATION).join(", ")}.`);
      if (isAutomatedActor(context)) throw new Error("HUMAN_AUTHORITY_REQUIRED: offline classifications are proposed by an accountable person.");
      const ev = validateEvidence(domainId, classification, evidence);
      await authorize(context, "offline.propose_classification", `offline_workflow:${domainId}/${workflow}`);
      if (db.prepare("SELECT 1 FROM offline_classifications WHERE tenant_id = ? AND proposal_id = ?").get(tenantId, id)) throw new Error(`CLASSIFICATION_PROPOSAL_EXISTS: ${id}`);
      db.prepare("INSERT INTO offline_classifications (tenant_id, proposal_id, domain_id, workflow, classification, evidence_json, proposed_by, proposed_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED')")
        .run(tenantId, id, domainId, workflow, classification, JSON.stringify(ev), context.actor_ref, iso());
      return Object.freeze({ proposal_id: id, status: "PROPOSED" });
    },

    // Approval for the responsible domain, by someone other than the proposer.
    // An approval replaces the workflow's earlier approved classification.
    async decideClassification({ context, proposalId, approve, note }) {
      const tenantId = tenantOf(context);
      const row = db.prepare("SELECT * FROM offline_classifications WHERE tenant_id = ? AND proposal_id = ?").get(tenantId, requireText(proposalId, "proposalId"));
      if (!row) throw new Error(`CLASSIFICATION_PROPOSAL_NOT_FOUND: ${proposalId}`);
      if (row.status !== "PROPOSED") throw new Error(`CLASSIFICATION_ALREADY_DECIDED: ${proposalId} is ${row.status}.`);
      if (isAutomatedActor(context)) throw new Error("HUMAN_AUTHORITY_REQUIRED: offline classifications are approved by an accountable person.");
      if (context.actor_ref === row.proposed_by) throw new Error("INDEPENDENT_APPROVAL_REQUIRED: the proposer cannot approve their own classification.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "offline.approve_classification", `offline_workflow:${row.domain_id}/${row.workflow}`);
      const at = iso();
      db.exec("BEGIN");
      try {
        // Decided only if still PROPOSED, so two people deciding at once cannot both win.
        const changed = db.prepare("UPDATE offline_classifications SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND proposal_id = ? AND status = 'PROPOSED'")
          .run(approve ? "APPROVED_PENDING" : "REJECTED", context.actor_ref, at, text, tenantId, row.proposal_id).changes;
        if (changed !== 1) throw new Error(`CLASSIFICATION_ALREADY_DECIDED: ${row.proposal_id} was decided by someone else meanwhile.`);
        if (approve) {
          db.prepare("UPDATE offline_classifications SET status = 'SUPERSEDED' WHERE tenant_id = ? AND domain_id = ? AND workflow = ? AND status = 'APPROVED'").run(tenantId, row.domain_id, row.workflow);
          db.prepare("UPDATE offline_classifications SET status = 'APPROVED' WHERE tenant_id = ? AND proposal_id = ?").run(tenantId, row.proposal_id);
        }
        db.exec("COMMIT");
      } catch (err) { db.exec("ROLLBACK"); throw err; }
      return Object.freeze({ proposal_id: row.proposal_id, status: approve ? "APPROVED" : "REJECTED" });
    },

    // Whether a workflow may run in a mode. Online execution is not decided
    // here: it still needs current authorization from the domain.
    decideExecution({ tenantId, domainId, workflow, mode, grant = null, emergency = null }) {
      requireText(tenantId, "tenantId");
      requireKnown(requireText(domainId, "domainId"), requireText(workflow, "workflow"));
      if (mode === "ONLINE") return Object.freeze({ permitted: true, basis: "ONLINE_AUTHORIZATION_STILL_REQUIRED" });
      if (mode !== "OFFLINE") throw new Error("INVALID_FIELD: mode must be ONLINE or OFFLINE.");
      const c = approved(tenantId, domainId, workflow);
      const deny = (reason) => Object.freeze({ permitted: false, reason, classification: c?.classification ?? null });
      if (!c) return deny("UNCLASSIFIED_TREATED_AS_ONLINE_REQUIRED");
      switch (c.classification) {
        case OFFLINE_CLASSIFICATION.ONLINE_REQUIRED:
          return deny("ONLINE_REQUIRED");
        case OFFLINE_CLASSIFICATION.OFFLINE_SAFE:
          return Object.freeze({ permitted: true, classification: c.classification, acceptance: "PENDING_INSTITUTIONAL_ACCEPTANCE", permitted_local_actions: c.evidence.permitted_local_actions });
        case OFFLINE_CLASSIFICATION.OFFLINE_CONDITIONAL: {
          if (!grant || typeof grant !== "object") return deny("OFFLINE_GRANT_REQUIRED");
          if (grant.verified !== true) return deny("OFFLINE_GRANT_UNVERIFIED");
          if (grant.revoked !== false) return deny("OFFLINE_GRANT_REVOKED_OR_UNKNOWN");
          if (grant.tenant_id !== tenantId || grant.domain_id !== domainId || !Array.isArray(grant.workflows) || !grant.workflows.includes(workflow)) return deny("OFFLINE_GRANT_DOES_NOT_COVER_WORKFLOW");
          if (grant.grant_requirement_ref !== c.evidence.grant_requirement_ref) return deny("OFFLINE_GRANT_WRONG_REQUIREMENT");
          const expires = Date.parse(grant.expires_at ?? "");
          if (!Number.isFinite(expires) || expires <= now()) return deny("OFFLINE_GRANT_EXPIRED");
          return Object.freeze({ permitted: true, classification: c.classification, acceptance: "PENDING_INSTITUTIONAL_ACCEPTANCE", grant_id: grant.grant_id ?? null, permitted_local_actions: c.evidence.permitted_local_actions });
        }
        case OFFLINE_CLASSIFICATION.EMERGENCY_GOVERNED: {
          if (!emergency || emergency.procedure_ref !== c.evidence.emergency_procedure_ref) return deny("EMERGENCY_PROCEDURE_REQUIRED");
          if (typeof emergency.justification !== "string" || emergency.justification.trim() === "" || typeof emergency.authority_ref !== "string" || emergency.authority_ref.trim() === "") return deny("EMERGENCY_JUSTIFICATION_AND_AUTHORITY_REQUIRED");
          return Object.freeze({ permitted: true, classification: c.classification, acceptance: "PENDING_INSTITUTIONAL_ACCEPTANCE", retrospective_review_required: true, permitted_local_actions: c.evidence.permitted_local_actions });
        }
        default:
          return deny("UNKNOWN_CLASSIFICATION");
      }
    },

    // Every catalogue workflow and where its classification stands. A workflow
    // with no approved classification blocks production enablement.
    coverage({ tenantId }) {
      requireText(tenantId, "tenantId");
      const rows = workflows.map((w) => {
        const c = approved(tenantId, w.domain_id, w.workflow);
        const pending = db.prepare("SELECT COUNT(*) AS n FROM offline_classifications WHERE tenant_id = ? AND domain_id = ? AND workflow = ? AND status = 'PROPOSED'").get(tenantId, w.domain_id, w.workflow).n;
        return Object.freeze({ domain_id: w.domain_id, workflow: w.workflow, status: c ? "APPROVED" : pending > 0 ? "PROPOSED" : "UNCLASSIFIED", classification: c?.classification ?? null });
      });
      const unapproved = rows.filter((r) => r.status !== "APPROVED").length;
      return Object.freeze({ workflows: Object.freeze(rows), unapproved, production_enablement: unapproved === 0 ? "CLASSIFICATIONS_COMPLETE" : "BLOCKED_UNCLASSIFIED_WORKFLOWS" });
    },

    close() { db.close(); },
  });
}
