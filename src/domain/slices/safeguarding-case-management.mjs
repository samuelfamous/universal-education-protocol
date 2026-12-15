// Stage 7.7 safeguarding concerns and case lifecycle (OM-D10, safeguarding unit).
//
// Ownership decision DOMAIN-OWN-01: safeguarding is its own accountability unit
// inside OM-D10, owned by the institution's designated safeguarding lead. These
// rules implement the plan's requirements for that unit:
// - restricted access: only the case owner, people the owner adds for a stated
//   purpose, and the person an escalation goes to can read a case;
// - accountable human authority: assignments, closures and reviews are made by
//   named people, never by AI or automated actors;
// - independent review: a case closes only when someone other than its owner,
//   and not named in the concern, approves the closure;
// - non-retaliation: people named in a concern can never own, join, review or
//   receive the case, and only the owner sees who reported it;
// - evidence integrity: every step is an append-only, hash-chained case event.
// - break-glass (Stage 10.4): in an emergency, a person not on the case can
//   take time-limited read access by stating the emergency. The longest
//   allowed time comes from the institution's break-glass policy; with no
//   policy, break-glass is refused. Every use is on the case record, and
//   someone else must review it afterwards.
//
// Data classification and retention for safeguarding are still open governance
// decisions, so nothing here sets or assumes retention periods.
import { createHash } from "node:crypto";
import { authorizeSliceRead } from "./slice-read-authorization.mjs";

export const SAFEGUARDING_CASE_STATUS = Object.freeze({
  REPORTED: "REPORTED",
  ASSIGNED: "ASSIGNED",
  INVESTIGATING: "INVESTIGATING",
  REFERRED: "REFERRED",
  CLOSURE_REQUESTED: "CLOSURE_REQUESTED",
  CLOSED: "CLOSED",
});

const S = SAFEGUARDING_CASE_STATUS;
const NAMESPACE = "safeguarding.incidents";
const DOMAIN = "child_safeguarding";
const GENESIS_HASH = "0".repeat(64);

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  }
  return value.trim();
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function eventHash(prevHash, body) {
  return createHash("sha256").update(`${prevHash}\n${canonical(body)}`).digest("hex");
}

export function initSafeguardingCaseSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS safeguarding_cases (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      case_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      category TEXT NOT NULL,
      status TEXT NOT NULL,
      reported_by TEXT NOT NULL,
      reported_at TEXT NOT NULL,
      subject_refs_json TEXT NOT NULL,
      owner_ref TEXT,
      closure_outcome TEXT,
      closure_requested_by TEXT,
      closed_by_reviewer TEXT,
      closed_at TEXT,
      PRIMARY KEY (tenant_id, institution_id, case_id)
    );

    CREATE TABLE IF NOT EXISTS safeguarding_case_members (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      case_id TEXT NOT NULL,
      member_ref TEXT NOT NULL,
      purpose TEXT NOT NULL,
      added_by TEXT NOT NULL,
      added_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, case_id, member_ref)
    );

    CREATE TABLE IF NOT EXISTS safeguarding_case_events (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      case_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      evidence_ref TEXT,
      prev_hash TEXT NOT NULL,
      event_hash TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, case_id, sequence)
    );

    CREATE TRIGGER IF NOT EXISTS trg_safeguarding_case_events_no_update
    BEFORE UPDATE ON safeguarding_case_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: safeguarding case events are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_safeguarding_case_events_no_delete
    BEFORE DELETE ON safeguarding_case_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: safeguarding case events cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_safeguarding_cases_no_delete
    BEFORE DELETE ON safeguarding_cases
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: safeguarding cases cannot be deleted.');
    END;

    CREATE TABLE IF NOT EXISTS safeguarding_break_glass_grants (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      grant_id TEXT NOT NULL,
      case_id TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      reason TEXT NOT NULL,
      emergency_ref TEXT NOT NULL,
      policy_ref TEXT NOT NULL,
      granted_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      ended_at TEXT,
      ended_by TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_outcome TEXT,
      review_note TEXT,
      PRIMARY KEY (tenant_id, institution_id, grant_id)
    );

    CREATE TRIGGER IF NOT EXISTS trg_break_glass_no_delete
    BEFORE DELETE ON safeguarding_break_glass_grants
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: break-glass grants cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_break_glass_terms_fixed
    BEFORE UPDATE OF tenant_id, institution_id, grant_id, case_id, actor_ref, reason, emergency_ref, policy_ref, granted_at, expires_at
    ON safeguarding_break_glass_grants
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: break-glass terms cannot be changed.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_break_glass_review_once
    BEFORE UPDATE ON safeguarding_break_glass_grants
    WHEN OLD.reviewed_by IS NOT NULL
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: a break-glass review cannot be changed.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_safeguarding_case_members_no_delete
    BEFORE DELETE ON safeguarding_case_members
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: case access grants are recorded, never deleted.');
    END;
  `);
}

export const BREAK_GLASS_REVIEW_OUTCOME = Object.freeze({ JUSTIFIED: "JUSTIFIED", NOT_JUSTIFIED: "NOT_JUSTIFIED" });

export function createSafeguardingCaseManagement({ db, sharedServices, dataBoundary, offlineBridge = null, guardWrite, assertHuman, breakGlassPolicy = null, now = () => Date.now() }) {
  initSafeguardingCaseSchema(db);

  function activeBreakGlass(context, caseId, actorRef) {
    return db.prepare(`
      SELECT * FROM safeguarding_break_glass_grants
      WHERE tenant_id = ? AND institution_id = ? AND case_id = ? AND actor_ref = ? AND ended_at IS NULL AND expires_at > ?
      ORDER BY granted_at DESC LIMIT 1
    `).get(context.tenant_id, context.institution_id, caseId, actorRef, new Date(now()).toISOString());
  }

  function loadGrant(context, grantId) {
    const g = db.prepare(`SELECT * FROM safeguarding_break_glass_grants WHERE tenant_id = ? AND institution_id = ? AND grant_id = ?`)
      .get(context.tenant_id, context.institution_id, grantId);
    if (!g) throw new Error(`BREAK_GLASS_GRANT_NOT_FOUND: ${grantId}`);
    return g;
  }

  function loadCase(context, caseId) {
    const row = db.prepare(`SELECT * FROM safeguarding_cases WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
      .get(context.tenant_id, context.institution_id, caseId);
    if (!row) throw new Error(`SAFEGUARDING_CASE_NOT_FOUND: ${caseId}`);
    return { ...row, subject_refs: JSON.parse(row.subject_refs_json) };
  }

  function isMember(context, caseId, actorRef) {
    return Boolean(db.prepare(`
      SELECT 1 FROM safeguarding_case_members WHERE tenant_id = ? AND institution_id = ? AND case_id = ? AND member_ref = ?
    `).get(context.tenant_id, context.institution_id, caseId, actorRef));
  }

  function assertNotSubject(row, ref, role) {
    if (row.subject_refs.includes(ref)) {
      throw new Error(`SAFEGUARDING_CONFLICT_OF_INTEREST: ${ref} is named in the concern and cannot be ${role}.`);
    }
  }

  function assertOwner(context, row) {
    if (row.owner_ref !== context.actor_ref) {
      throw new Error(`SAFEGUARDING_CASE_OWNER_REQUIRED: only the case owner can do this for ${row.case_id}.`);
    }
  }

  function assertStatus(row, allowed, action) {
    if (!allowed.includes(row.status)) {
      throw new Error(`SAFEGUARDING_CASE_TRANSITION_FORBIDDEN: cannot ${action} a case that is ${row.status}.`);
    }
  }

  function appendEvent(context, caseId, eventType, detail, evidenceRef) {
    const last = db.prepare(`
      SELECT sequence, event_hash FROM safeguarding_case_events
      WHERE tenant_id = ? AND institution_id = ? AND case_id = ? ORDER BY sequence DESC LIMIT 1
    `).get(context.tenant_id, context.institution_id, caseId);
    const sequence = last ? last.sequence + 1 : 1;
    const prevHash = last ? last.event_hash : GENESIS_HASH;
    const recordedAt = new Date().toISOString();
    const body = { case_id: caseId, sequence, event_type: eventType, actor_ref: context.actor_ref, recorded_at: recordedAt, detail, evidence_ref: evidenceRef ?? null };
    db.prepare(`
      INSERT INTO safeguarding_case_events (
        tenant_id, institution_id, case_id, sequence, event_type, actor_ref, recorded_at, detail_json, evidence_ref, prev_hash, event_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(context.tenant_id, context.institution_id, caseId, sequence, eventType, context.actor_ref, recordedAt,
      canonical(detail), evidenceRef ?? null, prevHash, eventHash(prevHash, body));
    return recordedAt;
  }

  function inTransaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    let open = true;
    try {
      const result = fn();
      db.exec("COMMIT");
      open = false;
      return result;
    } catch (err) {
      if (open) db.exec("ROLLBACK");
      throw err;
    }
  }

  async function authorizeCaseWrite({ context, action, caseId, payload, mode = "ONLINE", requireOnline = true }) {
    if (requireOnline && String(mode).toUpperCase() === "OFFLINE") {
      throw new Error(`OFFLINE_SAFEGUARDING_DECISION_FORBIDDEN: ${action} needs online verification.`);
    }
    return guardWrite({ domainId: DOMAIN, namespace: NAMESPACE, action, resourceRef: `safeguarding_case:${caseId}`, context, mode, payload });
  }

  function publicView(row, events, viewerRef) {
    const ownerView = row.owner_ref === viewerRef;
    return Object.freeze({
      case_id: row.case_id,
      learner_ref: row.learner_ref,
      category: row.category,
      status: row.status,
      owner_ref: row.owner_ref,
      reported_at: row.reported_at,
      reported_by: ownerView ? row.reported_by : "WITHHELD",
      subject_refs: Object.freeze([...row.subject_refs]),
      closure_outcome: row.closure_outcome,
      closed_by_reviewer: row.closed_by_reviewer,
      closed_at: row.closed_at,
      events: Object.freeze(events.map((e) => Object.freeze({
        sequence: e.sequence,
        event_type: e.event_type,
        actor_ref: !ownerView && e.event_type === "CONCERN_REPORTED" ? "WITHHELD" : e.actor_ref,
        recorded_at: e.recorded_at,
        detail: JSON.parse(e.detail_json),
        evidence_ref: e.evidence_ref,
      }))),
    });
  }

  return {
    // Anyone the institution authorizes may report a concern, including offline,
    // so that a concern is never lost. The reporter gets no further access.
    async reportConcern({ context, concern, mode = "ONLINE" }) {
      const caseId = requireText(concern?.case_id, "concern.case_id");
      const learnerRef = requireText(concern?.learner_ref, "concern.learner_ref");
      const category = requireText(concern?.category, "concern.category");
      const summary = requireText(concern?.summary, "concern.summary");
      const subjectRefs = concern.subject_refs ?? [];
      if (!Array.isArray(subjectRefs) || subjectRefs.some((r) => typeof r !== "string" || !r.trim())) {
        throw new Error("INVALID_FIELD: concern.subject_refs must be a list of non-empty references.");
      }
      const payload = { case_id: caseId, learner_ref: learnerRef, category, summary, subject_refs: subjectRefs };
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.report_concern", caseId, payload, mode, requireOnline: false });
      const reportedAt = inTransaction(() => {
        const exists = db.prepare(`SELECT 1 FROM safeguarding_cases WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
          .get(context.tenant_id, context.institution_id, caseId);
        if (exists) throw new Error(`SAFEGUARDING_CASE_ID_CONFLICT: ${caseId} already exists.`);
        const at = new Date().toISOString();
        db.prepare(`
          INSERT INTO safeguarding_cases (tenant_id, institution_id, case_id, learner_ref, category, status, reported_by, reported_at, subject_refs_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(context.tenant_id, context.institution_id, caseId, learnerRef, category, S.REPORTED, context.actor_ref, at, JSON.stringify([...new Set(subjectRefs)]));
        appendEvent(context, caseId, "CONCERN_REPORTED", { category, summary }, authz?.evidence_ref);
        return at;
      });
      if (String(mode).toUpperCase() === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({ domain_id: DOMAIN, action: "safeguarding.report_concern", context, payload });
      }
      return Object.freeze({ case_id: caseId, status: S.REPORTED, reported_at: reportedAt });
    },

    // Assigning or handing over case ownership.
    async assignCaseOwner({ context, caseId, ownerRef, reason = null, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.assign_case_owner");
      requireText(caseId, "caseId");
      const owner = requireText(ownerRef, "ownerRef");
      const row = loadCase(context, caseId);
      assertStatus(row, [S.REPORTED, S.ASSIGNED, S.INVESTIGATING, S.REFERRED], "assign an owner to");
      assertNotSubject(row, context.actor_ref, "the person assigning the case");
      assertNotSubject(row, owner, "the case owner");
      if (row.owner_ref) requireText(reason, "reason");
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.assign_case_owner", caseId, payload: { case_id: caseId, owner_ref: owner, reason }, mode });
      inTransaction(() => {
        const nextStatus = row.status === S.REPORTED ? S.ASSIGNED : row.status;
        db.prepare(`UPDATE safeguarding_cases SET owner_ref = ?, status = ? WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
          .run(owner, nextStatus, context.tenant_id, context.institution_id, caseId);
        appendEvent(context, caseId, row.owner_ref ? "OWNER_HANDED_OVER" : "OWNER_ASSIGNED", { from: row.owner_ref, to: owner, reason }, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, owner_ref: owner, status: row.status === S.REPORTED ? S.ASSIGNED : row.status });
    },

    // The owner gives someone access for a stated purpose.
    async addCaseMember({ context, caseId, memberRef, purpose, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.add_case_member");
      const member = requireText(memberRef, "memberRef");
      const why = requireText(purpose, "purpose");
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertOwner(context, row);
      assertStatus(row, [S.ASSIGNED, S.INVESTIGATING, S.REFERRED], "add a member to");
      assertNotSubject(row, member, "given access to the case");
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.add_case_member", caseId, payload: { case_id: caseId, member_ref: member, purpose: why }, mode });
      inTransaction(() => {
        db.prepare(`
          INSERT OR IGNORE INTO safeguarding_case_members (tenant_id, institution_id, case_id, member_ref, purpose, added_by, added_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(context.tenant_id, context.institution_id, caseId, member, why, context.actor_ref, new Date().toISOString());
        appendEvent(context, caseId, "MEMBER_ADDED", { member_ref: member, purpose: why }, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, member_ref: member, purpose: why });
    },

    async startInvestigation({ context, caseId, note, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.start_investigation");
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertOwner(context, row);
      assertStatus(row, [S.ASSIGNED, S.REFERRED], "start investigating");
      const text = requireText(note, "note");
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.start_investigation", caseId, payload: { case_id: caseId, note: text }, mode });
      inTransaction(() => {
        db.prepare(`UPDATE safeguarding_cases SET status = ? WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
          .run(S.INVESTIGATING, context.tenant_id, context.institution_id, caseId);
        appendEvent(context, caseId, "INVESTIGATION_STARTED", { note: text }, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, status: S.INVESTIGATING });
    },

    // The risk level is the institution's own label; no scale is assumed here.
    async recordRiskAssessment({ context, caseId, riskLabel, rationale, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.record_risk_assessment");
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertOwner(context, row);
      assertStatus(row, [S.ASSIGNED, S.INVESTIGATING, S.REFERRED], "assess risk on");
      const detail = { risk_label: requireText(riskLabel, "riskLabel"), rationale: requireText(rationale, "rationale") };
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.record_risk_assessment", caseId, payload: { case_id: caseId, ...detail }, mode });
      inTransaction(() => appendEvent(context, caseId, "RISK_ASSESSED", detail, authz?.evidence_ref));
      return Object.freeze({ case_id: caseId, ...detail });
    },

    async recordReferral({ context, caseId, agencyRef, reason, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.record_referral");
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertOwner(context, row);
      assertStatus(row, [S.ASSIGNED, S.INVESTIGATING, S.REFERRED], "refer");
      const detail = { agency_ref: requireText(agencyRef, "agencyRef"), reason: requireText(reason, "reason") };
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.record_referral", caseId, payload: { case_id: caseId, ...detail }, mode });
      inTransaction(() => {
        db.prepare(`UPDATE safeguarding_cases SET status = ? WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
          .run(S.REFERRED, context.tenant_id, context.institution_id, caseId);
        appendEvent(context, caseId, "REFERRED", detail, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, status: S.REFERRED, ...detail });
    },

    // The owner or a case member can escalate. The person it goes to gains access.
    // Online only, because an escalation has to reach a person now.
    async escalateCase({ context, caseId, escalatedToRef, reason, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.escalate_case");
      const row = loadCase(context, requireText(caseId, "caseId"));
      if (row.owner_ref !== context.actor_ref && !isMember(context, caseId, context.actor_ref)) {
        throw new Error(`SAFEGUARDING_CASE_ACCESS_RESTRICTED: ${context.actor_ref} is not on case ${caseId}.`);
      }
      assertStatus(row, [S.ASSIGNED, S.INVESTIGATING, S.REFERRED, S.CLOSURE_REQUESTED], "escalate");
      const target = requireText(escalatedToRef, "escalatedToRef");
      assertNotSubject(row, target, "the escalation recipient");
      const why = requireText(reason, "reason");
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.escalate_case", caseId, payload: { case_id: caseId, escalated_to: target, reason: why }, mode });
      inTransaction(() => {
        db.prepare(`
          INSERT OR IGNORE INTO safeguarding_case_members (tenant_id, institution_id, case_id, member_ref, purpose, added_by, added_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(context.tenant_id, context.institution_id, caseId, target, `escalation: ${why}`, context.actor_ref, new Date().toISOString());
        appendEvent(context, caseId, "ESCALATED", { escalated_to: target, reason: why }, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, escalated_to: target });
    },

    async requestCaseClosure({ context, caseId, outcome, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.request_case_closure");
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertOwner(context, row);
      assertStatus(row, [S.ASSIGNED, S.INVESTIGATING, S.REFERRED], "request closure of");
      const text = requireText(outcome, "outcome");
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.request_case_closure", caseId, payload: { case_id: caseId, outcome: text }, mode });
      inTransaction(() => {
        db.prepare(`UPDATE safeguarding_cases SET status = ?, closure_outcome = ?, closure_requested_by = ? WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
          .run(S.CLOSURE_REQUESTED, text, context.actor_ref, context.tenant_id, context.institution_id, caseId);
        appendEvent(context, caseId, "CLOSURE_REQUESTED", { outcome: text, previous_status: row.status }, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, status: S.CLOSURE_REQUESTED });
    },

    // Independent review: someone other than the owner, not named in the concern.
    async reviewCaseClosure({ context, caseId, approve, note, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.review_case_closure");
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertStatus(row, [S.CLOSURE_REQUESTED], "review closure of");
      if (context.actor_ref === row.owner_ref || context.actor_ref === row.closure_requested_by) {
        throw new Error("SAFEGUARDING_INDEPENDENT_REVIEW_REQUIRED: the case owner cannot review their own closure.");
      }
      assertNotSubject(row, context.actor_ref, "the closure reviewer");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.review_case_closure", caseId, payload: { case_id: caseId, approve, note: text }, mode });
      const now = new Date().toISOString();
      inTransaction(() => {
        if (approve) {
          db.prepare(`UPDATE safeguarding_cases SET status = ?, closed_by_reviewer = ?, closed_at = ? WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
            .run(S.CLOSED, context.actor_ref, now, context.tenant_id, context.institution_id, caseId);
        } else {
          db.prepare(`UPDATE safeguarding_cases SET status = ?, closure_outcome = NULL, closure_requested_by = NULL WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
            .run(S.INVESTIGATING, context.tenant_id, context.institution_id, caseId);
        }
        appendEvent(context, caseId, approve ? "CLOSURE_APPROVED" : "CLOSURE_RETURNED", { note: text }, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, status: approve ? S.CLOSED : S.INVESTIGATING });
    },

    // Follow-up after closure: a closed case reopens with a reason and keeps its owner.
    async reopenCase({ context, caseId, reason, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.reopen_case");
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertStatus(row, [S.CLOSED], "reopen");
      assertNotSubject(row, context.actor_ref, "the person reopening the case");
      const why = requireText(reason, "reason");
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.reopen_case", caseId, payload: { case_id: caseId, reason: why }, mode });
      inTransaction(() => {
        db.prepare(`UPDATE safeguarding_cases SET status = ?, closure_outcome = NULL, closure_requested_by = NULL, closed_by_reviewer = NULL, closed_at = NULL WHERE tenant_id = ? AND institution_id = ? AND case_id = ?`)
          .run(S.ASSIGNED, context.tenant_id, context.institution_id, caseId);
        appendEvent(context, caseId, "REOPENED", { reason: why }, authz?.evidence_ref);
      });
      return Object.freeze({ case_id: caseId, status: S.ASSIGNED });
    },

    // Restricted read: authorization plus being the owner, a member, or, while a
    // closure is pending, someone the institution authorizes to review closures
    // (not the reporter). People named in the concern never read it.
    async getSafeguardingCase({ context, caseId }) {
      requireText(caseId, "caseId");
      const { evidence_refs } = await authorizeSliceRead({
        sharedServices, dataBoundary, context,
        action: "safeguarding.read_case",
        resourceRef: `safeguarding_case:${caseId}`,
        targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
      });
      const row = loadCase(context, caseId);
      let allowed = !row.subject_refs.includes(context.actor_ref) && (
        row.owner_ref === context.actor_ref || isMember(context, caseId, context.actor_ref)
      );
      if (!allowed && row.status === S.CLOSURE_REQUESTED && !row.subject_refs.includes(context.actor_ref)
        && context.actor_ref !== row.reported_by && context.actor_ref !== row.owner_ref) {
        try {
          await authorizeSliceRead({
            sharedServices, dataBoundary, context,
            action: "safeguarding.review_case_closure",
            resourceRef: `safeguarding_case:${caseId}`,
            targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
          });
          allowed = true;
        } catch {
          allowed = false;
        }
      }
      let breakGlass = null;
      if (!allowed && !row.subject_refs.includes(context.actor_ref)) {
        breakGlass = activeBreakGlass(context, caseId, context.actor_ref) ?? null;
        allowed = Boolean(breakGlass);
      }
      if (!allowed) {
        throw new Error(`SAFEGUARDING_CASE_ACCESS_RESTRICTED: ${context.actor_ref} is not on case ${caseId}.`);
      }
      const events = db.prepare(`
        SELECT * FROM safeguarding_case_events WHERE tenant_id = ? AND institution_id = ? AND case_id = ? ORDER BY sequence
      `).all(context.tenant_id, context.institution_id, caseId);
      // The read itself is recorded, so the case shows who looked at it.
      inTransaction(() => appendEvent(context, caseId, "CASE_READ", breakGlass ? { via_break_glass: breakGlass.grant_id } : {}, evidence_refs[0] ?? null));
      return publicView(row, events, context.actor_ref);
    },

    // Emergency access for a person not on the case. Refused offline, for anyone
    // named in the concern or who reported it, for people already on the case,
    // without a policy, and beyond the policy's longest allowed time.
    async invokeBreakGlass({ context, grantId, caseId, reason, emergencyRef, durationMs, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.break_glass");
      const id = requireText(grantId, "grantId");
      const why = requireText(reason, "reason");
      const emergency = requireText(emergencyRef, "emergencyRef");
      const maxMs = breakGlassPolicy?.max_duration_ms;
      if (!Number.isInteger(maxMs) || maxMs <= 0 || typeof breakGlassPolicy?.policy_ref !== "string" || breakGlassPolicy.policy_ref.trim() === "") {
        throw new Error("BREAK_GLASS_POLICY_MISSING: the institution has not set a break-glass policy, so break-glass is refused.");
      }
      if (!Number.isInteger(durationMs) || durationMs <= 0) throw new Error("INVALID_FIELD: durationMs must be a positive whole number of milliseconds.");
      if (durationMs > maxMs) throw new Error(`BREAK_GLASS_DURATION_EXCEEDS_POLICY: ${breakGlassPolicy.policy_ref} allows at most ${maxMs} ms.`);
      const row = loadCase(context, requireText(caseId, "caseId"));
      assertNotSubject(row, context.actor_ref, "given emergency access");
      if (context.actor_ref === row.reported_by) throw new Error("BREAK_GLASS_REPORTER_FORBIDDEN: the reporter gets no further access to the case.");
      if (row.owner_ref === context.actor_ref || isMember(context, caseId, context.actor_ref)) throw new Error("BREAK_GLASS_NOT_NEEDED: you already have access to this case.");
      if (db.prepare(`SELECT 1 FROM safeguarding_break_glass_grants WHERE tenant_id = ? AND institution_id = ? AND grant_id = ?`).get(context.tenant_id, context.institution_id, id)) {
        throw new Error(`BREAK_GLASS_GRANT_EXISTS: ${id}; a grant id is used once.`);
      }
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.break_glass", caseId, payload: { reason: why, emergency_ref: emergency }, mode });
      const grantedAt = new Date(now());
      const expiresAt = new Date(grantedAt.getTime() + durationMs).toISOString();
      inTransaction(() => {
        if (db.prepare(`SELECT 1 FROM safeguarding_break_glass_grants WHERE tenant_id = ? AND institution_id = ? AND grant_id = ?`).get(context.tenant_id, context.institution_id, id)) {
          throw new Error(`BREAK_GLASS_GRANT_EXISTS: ${id}; a grant id is used once.`);
        }
        db.prepare(`
          INSERT INTO safeguarding_break_glass_grants (tenant_id, institution_id, grant_id, case_id, actor_ref, reason, emergency_ref, policy_ref, granted_at, expires_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(context.tenant_id, context.institution_id, id, caseId, context.actor_ref, why, emergency, breakGlassPolicy.policy_ref, grantedAt.toISOString(), expiresAt);
        appendEvent(context, caseId, "BREAK_GLASS_INVOKED", { grant_id: id, reason: why, emergency_ref: emergency, policy_ref: breakGlassPolicy.policy_ref, expires_at: expiresAt }, authz?.evidence_ref ?? null);
      });
      return Object.freeze({ grant_id: id, case_id: caseId, expires_at: expiresAt, review_required: true });
    },

    // Ends emergency access early. The holder or the case owner can end it.
    async endBreakGlass({ context, grantId, reason, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.end_break_glass");
      const g = loadGrant(context, requireText(grantId, "grantId"));
      const why = requireText(reason, "reason");
      const row = loadCase(context, g.case_id);
      if (context.actor_ref !== g.actor_ref && context.actor_ref !== row.owner_ref) {
        throw new Error("BREAK_GLASS_END_FORBIDDEN: only the holder or the case owner can end emergency access.");
      }
      if (g.ended_at) throw new Error(`BREAK_GLASS_ALREADY_ENDED: ${grantId}`);
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.end_break_glass", caseId: g.case_id, payload: { grant_id: grantId }, mode });
      inTransaction(() => {
        const changed = db.prepare(`UPDATE safeguarding_break_glass_grants SET ended_at = ?, ended_by = ? WHERE tenant_id = ? AND institution_id = ? AND grant_id = ? AND ended_at IS NULL`)
          .run(new Date(now()).toISOString(), context.actor_ref, context.tenant_id, context.institution_id, grantId).changes;
        if (changed !== 1) throw new Error(`BREAK_GLASS_ALREADY_ENDED: ${grantId}`);
        appendEvent(context, g.case_id, "BREAK_GLASS_ENDED", { grant_id: grantId, reason: why }, authz?.evidence_ref ?? null);
      });
      return Object.freeze({ grant_id: grantId, ended: true });
    },

    // Every break-glass use is reviewed once, by someone other than the person
    // who used it and not named in the concern. A use found not justified ends
    // at once if it is still running.
    async reviewBreakGlass({ context, grantId, outcome, note, mode = "ONLINE" }) {
      assertHuman(context, "safeguarding.review_break_glass");
      const g = loadGrant(context, requireText(grantId, "grantId"));
      if (!Object.values(BREAK_GLASS_REVIEW_OUTCOME).includes(outcome)) throw new Error("INVALID_FIELD: outcome must be JUSTIFIED or NOT_JUSTIFIED.");
      const text = requireText(note, "note");
      if (g.actor_ref === context.actor_ref) throw new Error("BREAK_GLASS_INDEPENDENT_REVIEW_REQUIRED: you cannot review your own emergency access.");
      const row = loadCase(context, g.case_id);
      assertNotSubject(row, context.actor_ref, "a break-glass reviewer");
      if (g.reviewed_by) throw new Error(`BREAK_GLASS_ALREADY_REVIEWED: ${grantId}`);
      const authz = await authorizeCaseWrite({ context, action: "safeguarding.review_break_glass", caseId: g.case_id, payload: { grant_id: grantId, outcome }, mode });
      const at = new Date(now()).toISOString();
      inTransaction(() => {
        // Re-read inside the transaction: someone may have reviewed or ended
        // the grant while this review was being authorized.
        const cur = loadGrant(context, grantId);
        if (cur.reviewed_by) throw new Error(`BREAK_GLASS_ALREADY_REVIEWED: ${grantId}`);
        const endNow = outcome === BREAK_GLASS_REVIEW_OUTCOME.NOT_JUSTIFIED && !cur.ended_at && cur.expires_at > at;
        db.prepare(`
          UPDATE safeguarding_break_glass_grants SET reviewed_by = ?, reviewed_at = ?, review_outcome = ?, review_note = ?,
            ended_at = CASE WHEN ? THEN ? ELSE ended_at END, ended_by = CASE WHEN ? THEN ? ELSE ended_by END
          WHERE tenant_id = ? AND institution_id = ? AND grant_id = ? AND reviewed_by IS NULL
        `).run(context.actor_ref, at, outcome, text, endNow ? 1 : 0, at, endNow ? 1 : 0, context.actor_ref, context.tenant_id, context.institution_id, grantId);
        appendEvent(context, g.case_id, "BREAK_GLASS_REVIEWED", { grant_id: grantId, outcome, note: text }, authz?.evidence_ref ?? null);
      });
      return Object.freeze({ grant_id: grantId, outcome, reviewed_by: context.actor_ref });
    },

    // Break-glass uses nobody has reviewed yet. No review deadline is assumed.
    async listBreakGlassAwaitingReview({ context }) {
      await authorizeSliceRead({
        sharedServices, dataBoundary, context,
        action: "safeguarding.review_break_glass",
        resourceRef: "safeguarding_break_glass:*",
        targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
      });
      return db.prepare(`
        SELECT grant_id, case_id, actor_ref, reason, emergency_ref, policy_ref, granted_at, expires_at, ended_at
        FROM safeguarding_break_glass_grants WHERE tenant_id = ? AND institution_id = ? AND reviewed_by IS NULL ORDER BY granted_at
      `).all(context.tenant_id, context.institution_id).map((r) => Object.freeze({ ...r }));
    },

    // Recomputes the hash chain. Any edited, removed or reordered event breaks it.
    async verifySafeguardingCaseEvidence({ context, caseId }) {
      requireText(caseId, "caseId");
      await authorizeSliceRead({
        sharedServices, dataBoundary, context,
        action: "safeguarding.verify_case_evidence",
        resourceRef: `safeguarding_case:${caseId}`,
        targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
      });
      loadCase(context, caseId);
      const events = db.prepare(`
        SELECT * FROM safeguarding_case_events WHERE tenant_id = ? AND institution_id = ? AND case_id = ? ORDER BY sequence
      `).all(context.tenant_id, context.institution_id, caseId);
      let prev = GENESIS_HASH;
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        const body = { case_id: e.case_id, sequence: e.sequence, event_type: e.event_type, actor_ref: e.actor_ref, recorded_at: e.recorded_at, detail: JSON.parse(e.detail_json), evidence_ref: e.evidence_ref };
        if (e.sequence !== i + 1 || e.prev_hash !== prev || e.event_hash !== eventHash(prev, body)) {
          return Object.freeze({ case_id: caseId, intact: false, broken_at_sequence: e.sequence, events_checked: i + 1 });
        }
        prev = e.event_hash;
      }
      return Object.freeze({ case_id: caseId, intact: true, events_checked: events.length, head_hash: prev });
    },

    // Chain heads for evidence checkpoints (threat model G-03). Returns only
    // hashes, lengths and integrity, never case content, reporters or names.
    async listEvidenceChainHeads({ context }) {
      await authorizeSliceRead({
        sharedServices, dataBoundary, context,
        action: "safeguarding.checkpoint_evidence",
        resourceRef: "safeguarding_case:*",
        targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
      });
      const ids = db.prepare(`
        SELECT DISTINCT case_id FROM safeguarding_case_events WHERE tenant_id = ? AND institution_id = ? ORDER BY case_id
      `).all(context.tenant_id, context.institution_id).map((r) => r.case_id);
      return Object.freeze(ids.map((caseId) => {
        const events = db.prepare(`
          SELECT * FROM safeguarding_case_events WHERE tenant_id = ? AND institution_id = ? AND case_id = ? ORDER BY sequence
        `).all(context.tenant_id, context.institution_id, caseId);
        let prev = GENESIS_HASH;
        let broken = null;
        for (let i = 0; i < events.length; i++) {
          const e = events[i];
          const body = { case_id: e.case_id, sequence: e.sequence, event_type: e.event_type, actor_ref: e.actor_ref, recorded_at: e.recorded_at, detail: JSON.parse(e.detail_json), evidence_ref: e.evidence_ref };
          if (broken === null && (e.sequence !== i + 1 || e.prev_hash !== prev || e.event_hash !== eventHash(prev, body))) broken = e.sequence;
          prev = e.event_hash;
        }
        return Object.freeze({ chain_id: caseId, length: events.length, head_hash: prev, intact: broken === null, broken_at_sequence: broken });
      }));
    },

    async evidenceHashAt({ context, chainId, sequence }) {
      requireText(chainId, "chainId");
      await authorizeSliceRead({
        sharedServices, dataBoundary, context,
        action: "safeguarding.checkpoint_evidence",
        resourceRef: "safeguarding_case:*",
        targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
      });
      const row = db.prepare(`
        SELECT event_hash FROM safeguarding_case_events WHERE tenant_id = ? AND institution_id = ? AND case_id = ? AND sequence = ?
      `).get(context.tenant_id, context.institution_id, chainId, sequence);
      return row ? row.event_hash : null;
    },
  };
}
