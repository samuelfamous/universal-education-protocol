// Data subject requests (UEP-PRIVACY-001 section 11, UEP-ADR-009 5.11;
// master plan Stage 10.3). Both documents are proposed, not approved, and no
// conformance is claimed.
//
// A request is authenticated and evaluated against identity, authority,
// record ownership, third-party rights, legal restrictions and safeguarding,
// and the decision, scope, responsible authority, completion evidence and any
// reasons for refusal or limitation are recorded.
//
// Which rights apply depends on jurisdiction, and response deadlines come from
// law and institutional policy. Neither is assumed here: the institution's
// rights configuration names the request types it accepts, and a deadline is
// computed only from a configured policy.
//
// Each domain in scope supplies an assessor. A domain with no assessor leaves
// the assessment incomplete, and an incomplete assessment cannot be decided.
// Records under a legal hold or a retention duty are never promised for
// deletion. A request that touches safeguarding information needs a separate
// safeguarding review before it is decided.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const DATA_SUBJECT_REQUEST_TYPE = Object.freeze({
  ACCESS: "ACCESS", CORRECTION: "CORRECTION", PORTABILITY: "PORTABILITY", OBJECTION: "OBJECTION",
  RESTRICTION: "RESTRICTION", DELETION: "DELETION", REVIEW: "REVIEW",
});
export const DATA_SUBJECT_REQUEST_DECISION = Object.freeze({ GRANTED: "GRANTED", PARTIALLY_GRANTED: "PARTIALLY_GRANTED", REFUSED: "REFUSED" });
const RELATIONSHIPS = ["SELF", "PARENT_OR_GUARDIAN", "AUTHORIZED_REPRESENTATIVE"];
const DAY_MS = 24 * 60 * 60 * 1000;

function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`INVALID_FIELD: ${label} is required.`);
  return value.trim();
}

function textList(value, label) {
  if (!Array.isArray(value) || value.some((x) => typeof x !== "string" || x.trim() === "")) throw new Error(`INVALID_FIELD: ${label} must be a list of text.`);
  return value.map((x) => x.trim());
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dsr_requests (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, request_id TEXT NOT NULL,
      request_type TEXT NOT NULL, subject_ref TEXT NOT NULL, requester_ref TEXT NOT NULL, relationship TEXT NOT NULL,
      domains_json TEXT NOT NULL, description TEXT NOT NULL, status TEXT NOT NULL,
      received_at TEXT NOT NULL, received_by TEXT NOT NULL, respond_by TEXT, deadline_policy_ref TEXT,
      identity_json TEXT, assessment_json TEXT, safeguarding_review_json TEXT, decision_json TEXT, completion_json TEXT,
      PRIMARY KEY (tenant_id, institution_id, request_id)
    );
    CREATE TABLE IF NOT EXISTS dsr_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, request_id TEXT NOT NULL,
      event_type TEXT NOT NULL, actor_ref TEXT NOT NULL, detail_json TEXT NOT NULL, recorded_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS trg_dsr_events_no_update BEFORE UPDATE ON dsr_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: request history is immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dsr_events_no_delete BEFORE DELETE ON dsr_events
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: request history is immutable.'); END;
  `);
}

// rightsConfiguration: { accepted_request_types: [...], rights_basis_ref,
//   response_deadline_days?: integer, deadline_policy_ref? } per institution,
//   keyed by institution id. Values come from the institution, never from here.
// assessors: { [domainId]: async ({ context, request }) => ({ complete, records_found,
//   held_record_refs, retention_bound_record_refs, third_party_data, safeguarding_involved }) }
export function createDataSubjectRequestService({ dbPath = ":memory:", sharedServices = null, rightsConfiguration = {}, assessors = {}, now = () => Date.now() } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();

  function scope(context) {
    return [requireText(context?.tenant_id, "context.tenant_id"), requireText(context?.institution_id, "context.institution_id")];
  }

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
    if (isAutomatedActor(context)) throw new Error(`HUMAN_AUTHORITY_REQUIRED: ${label} must be done by an accountable person.`);
  }

  function load(context, requestId) {
    const [t, i] = scope(context);
    const row = db.prepare("SELECT * FROM dsr_requests WHERE tenant_id = ? AND institution_id = ? AND request_id = ?").get(t, i, requireText(requestId, "requestId"));
    if (!row) throw new Error(`DATA_SUBJECT_REQUEST_NOT_FOUND: ${requestId}`);
    return { ...row, domains: JSON.parse(row.domains_json), identity: row.identity_json ? JSON.parse(row.identity_json) : null, assessment: row.assessment_json ? JSON.parse(row.assessment_json) : null, safeguarding_review: row.safeguarding_review_json ? JSON.parse(row.safeguarding_review_json) : null, decision: row.decision_json ? JSON.parse(row.decision_json) : null, completion: row.completion_json ? JSON.parse(row.completion_json) : null };
  }

  function event(context, requestId, type, detail) {
    const [t, i] = scope(context);
    db.prepare("INSERT INTO dsr_events (tenant_id, institution_id, request_id, event_type, actor_ref, detail_json, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(t, i, requestId, type, context.actor_ref, JSON.stringify(detail ?? {}), iso());
  }

  // Moves the request only if it is still where the caller found it.
  function move(context, requestId, from, to, column, value, type, detail) {
    const [t, i] = scope(context);
    const fromList = Array.isArray(from) ? from : [from];
    const placeholders = fromList.map(() => "?").join(", ");
    const sql = `UPDATE dsr_requests SET status = ?${column ? `, ${column} = ?` : ""} WHERE tenant_id = ? AND institution_id = ? AND request_id = ? AND status IN (${placeholders})`;
    const args = [to, ...(column ? [JSON.stringify(value)] : []), t, i, requestId, ...fromList];
    db.exec("BEGIN IMMEDIATE");
    try {
      if (db.prepare(sql).run(...args).changes !== 1) throw new Error(`DATA_SUBJECT_REQUEST_CONCURRENT_CHANGE: ${requestId} changed while this step was in progress.`);
      event(context, requestId, type, detail ?? value);
      db.exec("COMMIT");
    } catch (err) { db.exec("ROLLBACK"); throw err; }
  }

  function view(row) {
    return Object.freeze({
      request_id: row.request_id, request_type: row.request_type, subject_ref: row.subject_ref, relationship: row.relationship,
      domains: Object.freeze([...row.domains]), status: row.status, received_at: row.received_at, respond_by: row.respond_by,
      deadline_policy_ref: row.deadline_policy_ref, decision: row.decision, completion: row.completion,
    });
  }

  return Object.freeze({
    // Staff record a request as received. Only request types the institution
    // has configured for its jurisdiction are accepted.
    async receiveRequest({ context, request }) {
      const [t, i] = scope(context);
      requireHuman(context, "privacy.receive_request");
      const r = request ?? {};
      const id = requireText(r.request_id, "request.request_id");
      const config = rightsConfiguration[i];
      if (!config || !Array.isArray(config.accepted_request_types) || typeof config.rights_basis_ref !== "string" || config.rights_basis_ref.trim() === "") {
        throw new Error("DATA_SUBJECT_RIGHTS_NOT_CONFIGURED: the institution has not configured which rights apply in its jurisdiction.");
      }
      if (!Object.values(DATA_SUBJECT_REQUEST_TYPE).includes(r.request_type)) throw new Error(`INVALID_FIELD: request_type must be one of ${Object.values(DATA_SUBJECT_REQUEST_TYPE).join(", ")}.`);
      if (!config.accepted_request_types.includes(r.request_type)) throw new Error(`DATA_SUBJECT_RIGHT_NOT_APPLICABLE: ${r.request_type} is not a configured right under ${config.rights_basis_ref}.`);
      if (!RELATIONSHIPS.includes(r.relationship)) throw new Error(`INVALID_FIELD: relationship must be one of ${RELATIONSHIPS.join(", ")}.`);
      const domains = textList(r.domains, "request.domains");
      if (domains.length === 0) throw new Error("INVALID_FIELD: request.domains must name at least one domain.");
      const subject = requireText(r.subject_ref, "request.subject_ref");
      const requester = requireText(r.requester_ref, "request.requester_ref");
      if (r.relationship === "SELF" && requester !== subject) throw new Error("INVALID_FIELD: a SELF request comes from the subject.");
      const description = requireText(r.description, "request.description");
      await authorize(context, "privacy.receive_request", `subject:${subject}`);
      let respondBy = null;
      let policyRef = null;
      if (config.response_deadline_days !== undefined) {
        if (!Number.isInteger(config.response_deadline_days) || config.response_deadline_days <= 0) throw new Error("DATA_SUBJECT_DEADLINE_POLICY_INVALID: response_deadline_days must be a positive whole number.");
        policyRef = requireText(config.deadline_policy_ref, "deadline_policy_ref");
        respondBy = new Date(now() + config.response_deadline_days * DAY_MS).toISOString();
      }
      if (db.prepare("SELECT 1 FROM dsr_requests WHERE tenant_id = ? AND institution_id = ? AND request_id = ?").get(t, i, id)) throw new Error(`DATA_SUBJECT_REQUEST_EXISTS: ${id}`);
      db.prepare("INSERT INTO dsr_requests (tenant_id, institution_id, request_id, request_type, subject_ref, requester_ref, relationship, domains_json, description, status, received_at, received_by, respond_by, deadline_policy_ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECEIVED', ?, ?, ?, ?)")
        .run(t, i, id, r.request_type, subject, requester, r.relationship, JSON.stringify(domains), description, iso(), context.actor_ref, respondBy, policyRef);
      event(context, id, "RECEIVED", { request_type: r.request_type, relationship: r.relationship, domains, rights_basis_ref: config.rights_basis_ref });
      return view(load(context, id));
    },

    // The requester's identity, and for anyone but the subject their authority
    // to act, are checked by a person and the evidence is recorded.
    async verifyRequester({ context, requestId, verified, methodRef, evidenceRef, authorityEvidenceRef = null, note }) {
      requireHuman(context, "privacy.verify_requester");
      const row = load(context, requestId);
      if (row.status !== "RECEIVED") throw new Error(`DATA_SUBJECT_REQUEST_STEP_OUT_OF_ORDER: ${requestId} is ${row.status}.`);
      if (typeof verified !== "boolean") throw new Error("INVALID_FIELD: verified must be true or false.");
      const identity = { verified, method_ref: requireText(methodRef, "methodRef"), evidence_ref: requireText(evidenceRef, "evidenceRef"), authority_evidence_ref: authorityEvidenceRef, note: requireText(note, "note"), verified_by: context.actor_ref };
      if (verified && row.relationship !== "SELF") requireText(authorityEvidenceRef, "authorityEvidenceRef (someone acting for the subject must show their authority)");
      await authorize(context, "privacy.verify_requester", `data_subject_request:${row.request_id}`);
      move(context, row.request_id, "RECEIVED", verified ? "VERIFIED" : "VERIFICATION_FAILED", "identity_json", identity, verified ? "REQUESTER_VERIFIED" : "REQUESTER_NOT_VERIFIED");
      return view(load(context, row.request_id));
    },

    // Every domain in scope reports what it holds and what restricts it.
    async assessRequest({ context, requestId }) {
      const row = load(context, requestId);
      if (row.status !== "VERIFIED" && row.status !== "ASSESSMENT_INCOMPLETE") throw new Error(`DATA_SUBJECT_REQUEST_STEP_OUT_OF_ORDER: ${requestId} is ${row.status}.`);
      await authorize(context, "privacy.assess_request", `data_subject_request:${row.request_id}`);
      const perDomain = {};
      let complete = true;
      for (const d of row.domains) {
        if (typeof assessors[d] !== "function") { perDomain[d] = { complete: false, reason: "NO_ASSESSOR" }; complete = false; continue; }
        let res;
        try {
          res = await assessors[d]({ context, request: view(row) });
        } catch (err) {
          res = { complete: false, reason: err instanceof Error ? err.message : "assessor_error" };
        }
        if (res?.complete !== true) { perDomain[d] = { complete: false, reason: res?.reason ?? "NOT_CONFIRMED_COMPLETE" }; complete = false; continue; }
        if (!Number.isInteger(res.records_found) || res.records_found < 0) { perDomain[d] = { complete: false, reason: "RECORDS_FOUND_NOT_REPORTED" }; complete = false; continue; }
        perDomain[d] = {
          complete: true,
          records_found: res.records_found,
          held_record_refs: textList(res.held_record_refs ?? [], `${d} held_record_refs`),
          retention_bound_record_refs: textList(res.retention_bound_record_refs ?? [], `${d} retention_bound_record_refs`),
          third_party_data: res.third_party_data === true,
          safeguarding_involved: res.safeguarding_involved === true,
        };
      }
      const summary = {
        complete, domains: perDomain,
        safeguarding_involved: Object.values(perDomain).some((x) => x.safeguarding_involved),
        third_party_data: Object.values(perDomain).some((x) => x.third_party_data),
        restricted_record_refs: [...new Set(Object.values(perDomain).flatMap((x) => [...(x.held_record_refs ?? []), ...(x.retention_bound_record_refs ?? [])]))].sort(),
      };
      move(context, row.request_id, ["VERIFIED", "ASSESSMENT_INCOMPLETE"], complete ? "ASSESSED" : "ASSESSMENT_INCOMPLETE", "assessment_json", summary, complete ? "ASSESSED" : "ASSESSMENT_INCOMPLETE");
      return Object.freeze({ ...view(load(context, row.request_id)), assessment: Object.freeze(summary) });
    },

    // Needed before a decision whenever safeguarding information is involved.
    async recordSafeguardingReview({ context, requestId, outcome, note }) {
      requireHuman(context, "safeguarding.review_subject_request");
      const row = load(context, requestId);
      if (row.status !== "ASSESSED" || !row.assessment?.safeguarding_involved) throw new Error(`DATA_SUBJECT_SAFEGUARDING_REVIEW_NOT_NEEDED: ${requestId} is ${row.status}.`);
      if (outcome !== "NO_OBJECTION" && outcome !== "WITHHOLD_SAFEGUARDING_INFORMATION") throw new Error("INVALID_FIELD: outcome must be NO_OBJECTION or WITHHOLD_SAFEGUARDING_INFORMATION.");
      if (context.actor_ref === row.requester_ref || context.actor_ref === row.subject_ref) throw new Error("DATA_SUBJECT_CONFLICT_OF_INTEREST: the requester or subject cannot review their own request.");
      const review = { outcome, note: requireText(note, "note"), reviewed_by: context.actor_ref };
      await authorize(context, "safeguarding.review_subject_request", `data_subject_request:${row.request_id}`);
      move(context, row.request_id, "ASSESSED", "SAFEGUARDING_REVIEWED", "safeguarding_review_json", review, "SAFEGUARDING_REVIEWED");
      return view(load(context, row.request_id));
    },

    async decideRequest({ context, requestId, decision, reasons = [], legalBasisRef, responsibleAuthorityRef, limitations = [] }) {
      requireHuman(context, "privacy.decide_request");
      const row = load(context, requestId);
      const ready = row.assessment?.safeguarding_involved ? "SAFEGUARDING_REVIEWED" : "ASSESSED";
      if (row.status === "ASSESSED" && row.assessment?.safeguarding_involved) throw new Error("DATA_SUBJECT_SAFEGUARDING_REVIEW_REQUIRED: safeguarding information is involved; a safeguarding review comes first.");
      if (row.status !== ready) throw new Error(`DATA_SUBJECT_REQUEST_STEP_OUT_OF_ORDER: ${requestId} is ${row.status}.`);
      if (context.actor_ref === row.requester_ref || context.actor_ref === row.subject_ref) throw new Error("DATA_SUBJECT_CONFLICT_OF_INTEREST: the requester or subject cannot decide their own request.");
      if (!Object.values(DATA_SUBJECT_REQUEST_DECISION).includes(decision)) throw new Error(`INVALID_FIELD: decision must be one of ${Object.values(DATA_SUBJECT_REQUEST_DECISION).join(", ")}.`);
      const why = textList(reasons, "reasons");
      const limits = textList(limitations, "limitations");
      if (decision !== "GRANTED" && why.length === 0) throw new Error("INVALID_FIELD: a refusal or limitation must give reasons.");
      if (decision === "PARTIALLY_GRANTED" && limits.length === 0) throw new Error("INVALID_FIELD: a partial grant must state its limitations.");
      const restricted = row.assessment.restricted_record_refs;
      if (row.request_type === "DELETION" && decision === "GRANTED" && restricted.length > 0) {
        throw new Error(`DATA_SUBJECT_DELETION_RESTRICTED: ${restricted.join(", ")} are under a legal hold or retention duty; grant in part and state the limitation.`);
      }
      if (row.safeguarding_review?.outcome === "WITHHOLD_SAFEGUARDING_INFORMATION" && decision === "GRANTED") {
        throw new Error("DATA_SUBJECT_SAFEGUARDING_WITHHOLDING: the safeguarding review withheld information; grant in part and state the limitation.");
      }
      const value = { decision, reasons: why, limitations: limits, legal_basis_ref: requireText(legalBasisRef, "legalBasisRef"), responsible_authority_ref: requireText(responsibleAuthorityRef, "responsibleAuthorityRef"), decided_by: context.actor_ref, decided_at: iso(), restricted_record_refs: restricted };
      await authorize(context, "privacy.decide_request", `data_subject_request:${row.request_id}`);
      move(context, row.request_id, ready, decision === "REFUSED" ? "REFUSED" : "DECIDED", "decision_json", value, `DECIDED_${decision}`);
      return view(load(context, row.request_id));
    },

    // Completion needs evidence from every domain in scope.
    async recordCompletion({ context, requestId, evidence }) {
      requireHuman(context, "privacy.complete_request");
      const row = load(context, requestId);
      if (row.status !== "DECIDED") throw new Error(`DATA_SUBJECT_REQUEST_STEP_OUT_OF_ORDER: ${requestId} is ${row.status}.`);
      const ev = evidence ?? {};
      const missing = row.domains.filter((d) => typeof ev[d] !== "string" || ev[d].trim() === "");
      if (missing.length > 0) throw new Error(`DATA_SUBJECT_COMPLETION_EVIDENCE_MISSING: ${missing.join(", ")}`);
      const value = { evidence: Object.fromEntries(row.domains.map((d) => [d, ev[d].trim()])), completed_by: context.actor_ref, completed_at: iso() };
      await authorize(context, "privacy.complete_request", `data_subject_request:${row.request_id}`);
      move(context, row.request_id, "DECIDED", "COMPLETED", "completion_json", value, "COMPLETED");
      return view(load(context, row.request_id));
    },

    async getRequestTrail({ context, requestId }) {
      const row = load(context, requestId);
      await authorize(context, "privacy.read_request", `data_subject_request:${row.request_id}`);
      const [t, i] = scope(context);
      const events = db.prepare("SELECT event_type, actor_ref, detail_json, recorded_at FROM dsr_events WHERE tenant_id = ? AND institution_id = ? AND request_id = ? ORDER BY seq").all(t, i, row.request_id)
        .map(({ detail_json, ...e }) => Object.freeze({ ...e, detail: JSON.parse(detail_json) }));
      return Object.freeze({ request: view(row), events: Object.freeze(events) });
    },

    close() { db.close(); },
  });
}
