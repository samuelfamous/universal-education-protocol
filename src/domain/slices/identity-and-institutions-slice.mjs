import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { assertHumanAuthority, isAutomatedActor } from "../../authorization/human-authority.mjs";

export const IDENTITY_INSTITUTIONS_SLICE_API_VERSION = "v1";
export const LOW_DATA_PAYLOAD_MAX_BYTES = 4096;

function assertLowDataBounds(payload) {
  const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (bytes > LOW_DATA_PAYLOAD_MAX_BYTES) {
    throw new Error(
      `LOW_DATA_BOUND_EXCEEDED: Payload size ${bytes}B exceeds ${LOW_DATA_PAYLOAD_MAX_BYTES}B limit.`
    );
  }
  return bytes;
}

function assertNonEmptyString(val, field) {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`INVALID_SLICE_INPUT: "${field}" must be a non-empty string.`);
  }
}

// The institution's own list of which membership roles may approve policy
// changes (decided by Samuel, 2026-12-15). Role names are the institution's,
// never hard-coded here.
// Membership lifecycle (decided by Samuel, 2026-12-15).
//   INVITED   - invited, not yet active
//   ACTIVE    - current member
//   SUSPENDED - temporarily inactive, reversible
//   ENDED     - normal departure; history kept; may be re-admitted
//   REVOKED   - removed for cause; terminal
export const MEMBERSHIP_STATUS = Object.freeze({
  INVITED: "INVITED",
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  ENDED: "ENDED",
  REVOKED: "REVOKED",
});

const MEMBERSHIP_TRANSITIONS = Object.freeze({
  INVITED: Object.freeze(["ACTIVE", "ENDED", "REVOKED"]),
  ACTIVE: Object.freeze(["SUSPENDED", "ENDED", "REVOKED"]),
  SUSPENDED: Object.freeze(["ACTIVE", "ENDED", "REVOKED"]),
  ENDED: Object.freeze(["INVITED", "ACTIVE", "REVOKED"]),
  REVOKED: Object.freeze([]),
});

function assertMembershipTransition(from, to) {
  if (!Object.hasOwn(MEMBERSHIP_STATUS, to)) {
    throw new Error(`INVALID_SLICE_INPUT: membership status must be one of ${Object.keys(MEMBERSHIP_STATUS).join(", ")}.`);
  }
  if (from === null || from === undefined || from === to) return;
  if (!MEMBERSHIP_TRANSITIONS[from]?.includes(to)) {
    throw new Error(`MEMBERSHIP_TRANSITION_FORBIDDEN: A ${from} membership cannot become ${to}.`);
  }
}

export const POLICY_APPROVERS_POLICY_KEY = "governance.policy_approvers";

function normalizeApproverRules(rules) {
  const roles = rules?.approver_roles;
  if (!Array.isArray(roles) || roles.length === 0 || roles.some((r) => typeof r !== "string" || r.trim() === "")) {
    throw new Error(`INVALID_SLICE_INPUT: ${POLICY_APPROVERS_POLICY_KEY} rules need a non-empty approver_roles list.`);
  }
  const leadRoles = rules?.safeguarding_lead_roles ?? [];
  if (!Array.isArray(leadRoles) || leadRoles.some((r) => typeof r !== "string" || r.trim() === "")) {
    throw new Error("INVALID_SLICE_INPUT: safeguarding_lead_roles must be a list of role names.");
  }
  return { approver_roles: roles, safeguarding_lead_roles: leadRoles };
}

export function createIdentityAndInstitutionsSlice({
  dbPath = ":memory:",
  sharedServices,
  dataBoundary,
  offlineBridge = null,
  now = () => Date.now(),
  membershipAuthority = null,
  requireRecordedPolicyApprovals = false,
}) {
  if (!sharedServices || !dataBoundary) {
    throw new Error("SLICE_DEPENDENCY_MISSING: sharedServices and dataBoundary are required.");
  }
  if (membershipAuthority !== null && typeof membershipAuthority?.applyMembershipStatus !== "function") {
    throw new TypeError("MEMBERSHIP_AUTHORITY_INVALID: membershipAuthority must provide applyMembershipStatus.");
  }

  const db = new DatabaseSync(dbPath);
  // An authoritative membership change is timed by the server. A caller-supplied
  // time could backdate a grant or a revocation. Offline captures keep the
  // device's time in their payload; they are not authoritative.
  function authoritativeTime(occurred_at, action) {
    if (occurred_at !== null && occurred_at !== undefined) {
      throw new Error(`CALLER_TIMESTAMP_REFUSED: ${action} is timed by the server; occurred_at cannot be supplied for an online change.`);
    }
    return new Date(now()).toISOString();
  }
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS identity_memberships (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      authority_evidence_ref TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, actor_id)
    );

    CREATE TABLE IF NOT EXISTS identity_membership_history (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      change_seq INTEGER NOT NULL,
      change_type TEXT NOT NULL,
      previous_role TEXT,
      previous_status TEXT,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      reason TEXT,
      changed_by TEXT NOT NULL,
      changed_at TEXT NOT NULL,
      evidence_ref TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, actor_id, change_seq)
    );

    CREATE TABLE IF NOT EXISTS governance_policy_revisions (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      policy_key TEXT NOT NULL,
      revision INTEGER NOT NULL,
      quorum_approvals_json TEXT NOT NULL,
      rules_json TEXT NOT NULL,
      published_at TEXT NOT NULL,
      authority_evidence_ref TEXT NOT NULL,
      effective_from TEXT,
      PRIMARY KEY (tenant_id, institution_id, policy_key, revision)
    );

    CREATE TABLE IF NOT EXISTS governance_policy_approvals (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      policy_key TEXT NOT NULL,
      revision INTEGER NOT NULL,
      approver_ref TEXT NOT NULL,
      rules_digest TEXT NOT NULL,
      approved_at TEXT NOT NULL,
      authority_evidence_ref TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, policy_key, revision, approver_ref)
    );

    CREATE TABLE IF NOT EXISTS governance_academic_terms (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      term_id TEXT NOT NULL,
      label TEXT NOT NULL,
      starts_on TEXT NOT NULL,
      ends_on TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      authority_evidence_ref TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (tenant_id, institution_id, term_id)
    );
  `);

  // Databases created before effective dates existed lack the column. Revisions
  // stored then have no effective_from and are treated as effective from publication.
  const policyColumns = db.prepare("PRAGMA table_info(governance_policy_revisions)").all().map((c) => c.name);
  if (!policyColumns.includes("effective_from")) {
    db.exec("ALTER TABLE governance_policy_revisions ADD COLUMN effective_from TEXT");
  }
  // Terms stored before revisions existed are treated as revision 1.
  const termColumns = db.prepare("PRAGMA table_info(governance_academic_terms)").all().map((c) => c.name);
  if (!termColumns.includes("revision")) {
    db.exec("ALTER TABLE governance_academic_terms ADD COLUMN revision INTEGER NOT NULL DEFAULT 1");
  }

  const upsertMembershipStmt = db.prepare(`
    INSERT INTO identity_memberships (
      tenant_id, institution_id, actor_id, role, status, updated_at, authority_evidence_ref
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tenant_id, institution_id, actor_id) DO UPDATE SET
      role = excluded.role,
      status = excluded.status,
      updated_at = excluded.updated_at,
      authority_evidence_ref = excluded.authority_evidence_ref
  `);

  const getMembershipStmt = db.prepare(`
    SELECT tenant_id, institution_id, actor_id, role, status, updated_at, authority_evidence_ref
    FROM identity_memberships
    WHERE tenant_id = ? AND institution_id = ? AND actor_id = ?
  `);

  const nextMembershipSeqStmt = db.prepare(`
    SELECT COALESCE(MAX(change_seq), 0) + 1 AS seq FROM identity_membership_history
    WHERE tenant_id = ? AND institution_id = ? AND actor_id = ?
  `);

  const insertMembershipHistoryStmt = db.prepare(`
    INSERT INTO identity_membership_history (
      tenant_id, institution_id, actor_id, change_seq, change_type, previous_role, previous_status,
      role, status, reason, changed_by, changed_at, evidence_ref
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const listMembershipHistoryStmt = db.prepare(`
    SELECT change_seq, change_type, previous_role, previous_status, role, status, reason, changed_by, changed_at, evidence_ref
    FROM identity_membership_history
    WHERE tenant_id = ? AND institution_id = ? AND actor_id = ?
    ORDER BY change_seq
  `);

  // Writes the membership row and its history entry together, so every change
  // to a membership has provenance (who, when, what it was before, evidence).
  function writeMembershipChange({ tenant_id, institution_id, target_actor_id, role, status, reason, changedBy, changedAt, evidenceRef, changeType }) {
    const previous = getMembershipStmt.get(tenant_id, institution_id, target_actor_id);
    db.exec("BEGIN IMMEDIATE");
    try {
      upsertMembershipStmt.run(tenant_id, institution_id, target_actor_id, role, status, changedAt, evidenceRef);
      // Item 95: with an identity authority configured, the same change is
      // applied there before this record commits. If the authority refuses or
      // fails, this record rolls back too, so a revocation is never recorded
      // while access continues, and access is never granted without a record.
      if (membershipAuthority) {
        try {
          membershipAuthority.applyMembershipStatus({ tenant_id, institution_id, actor_ref: target_actor_id, status });
        } catch (err) {
          throw new Error(`MEMBERSHIP_AUTHORITY_WRITE_FAILED: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      const { seq } = nextMembershipSeqStmt.get(tenant_id, institution_id, target_actor_id);
      insertMembershipHistoryStmt.run(
        tenant_id,
        institution_id,
        target_actor_id,
        seq,
        changeType ?? (previous ? "UPDATED" : "REGISTERED"),
        previous?.role ?? null,
        previous?.status ?? null,
        role,
        status,
        reason ?? null,
        changedBy,
        changedAt,
        evidenceRef
      );
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  const insertPolicyRevStmt = db.prepare(`
    INSERT INTO governance_policy_revisions (
      tenant_id, institution_id, policy_key, revision, quorum_approvals_json, rules_json, published_at, authority_evidence_ref, effective_from
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const getEffectivePolicyRevStmt = db.prepare(`
    SELECT tenant_id, institution_id, policy_key, revision, quorum_approvals_json, rules_json, published_at, authority_evidence_ref,
           COALESCE(effective_from, published_at) AS effective_from
    FROM governance_policy_revisions
    WHERE tenant_id = ? AND institution_id = ? AND policy_key = ?
      AND julianday(COALESCE(effective_from, published_at)) <= julianday(?)
    ORDER BY revision DESC
    LIMIT 1
  `);

  const getLatestPolicyRevStmt = db.prepare(`
    SELECT tenant_id, institution_id, policy_key, revision, quorum_approvals_json, rules_json, published_at, authority_evidence_ref
    FROM governance_policy_revisions
    WHERE tenant_id = ? AND institution_id = ? AND policy_key = ?
    ORDER BY revision DESC
    LIMIT 1
  `);

  // A term is created once and then changed only by naming the revision being
  // changed (compare-and-set); two administrators cannot overwrite each other.
  const insertTermStmt = db.prepare(`
    INSERT INTO governance_academic_terms (
      tenant_id, institution_id, term_id, label, starts_on, ends_on, status, updated_at, authority_evidence_ref, revision
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(tenant_id, institution_id, term_id) DO NOTHING
  `);
  const updateTermStmt = db.prepare(`
    UPDATE governance_academic_terms
    SET label = ?, starts_on = ?, ends_on = ?, status = ?, updated_at = ?, authority_evidence_ref = ?, revision = revision + 1
    WHERE tenant_id = ? AND institution_id = ? AND term_id = ? AND revision = ?
  `);

  const listMembershipsStmt = db.prepare(`
    SELECT actor_id, role, status, updated_at
    FROM identity_memberships
    WHERE tenant_id = ? AND institution_id = ?
    ORDER BY actor_id
  `);

  const listTermsStmt = db.prepare(`
    SELECT term_id, label, starts_on, ends_on, status, updated_at
    FROM governance_academic_terms
    WHERE tenant_id = ? AND institution_id = ?
    ORDER BY starts_on, term_id
  `);

  const getTermStmt = db.prepare(`
    SELECT tenant_id, institution_id, term_id, label, starts_on, ends_on, status, updated_at, authority_evidence_ref, revision
    FROM governance_academic_terms
    WHERE tenant_id = ? AND institution_id = ? AND term_id = ?
  `);

  function buildActorContext(actor, tenantId, institutionId) {
    return {
      actor_ref: actor?.actor_ref || actor?.actor_id || "",
      tenant_id: actor?.tenant_id || tenantId,
      institution_id: actor?.institution_id || institutionId,
      roles: Array.isArray(actor?.roles) ? actor.roles : [],
      authenticated: actor?.authenticated === true,
    };
  }

  async function authorizeAndGuardAccess({
    accessMode,
    domainId,
    namespace,
    action,
    actor,
    tenantId,
    institutionId,
    resourceRef,
    executionMode = "ONLINE",
    payload = null,
  }) {
    assertNonEmptyString(tenantId, "tenantId");
    assertNonEmptyString(institutionId, "institutionId");
    assertNonEmptyString(resourceRef, "resourceRef");
    const payloadBytes = payload !== null ? assertLowDataBounds(payload) : 0;

    const actorContext = buildActorContext(actor, tenantId, institutionId);

    const authz = await sharedServices.authorization.authorizeOperation({
      requesting_domain_id: domainId,
      action,
      resource_ref: resourceRef,
      actor_context: actorContext,
      execution_mode: executionMode,
    });

    const scope = { tenant_id: tenantId, institution_id: institutionId };
    if (accessMode === "WRITE") {
      await dataBoundary.guardWrite({
        requesting_domain_id: domainId,
        namespace,
        scope,
        actor_context: authz.actor,
      });
    } else {
      await dataBoundary.guardRead({
        requesting_domain_id: domainId,
        namespace,
        scope,
        actor_context: authz.actor,
      });
    }

    return { authz, payloadBytes };
  }

  async function registerMembership({
    actor,
    tenant_id,
    institution_id,
    target_actor_id,
    role,
    status = "ACTIVE",
    mode = "ONLINE",
    occurred_at = null,
  }) {
    // Granting access is a human decision (Stage 8.4).
    assertHumanAuthority(actor, "identity.register_membership");
    assertNonEmptyString(target_actor_id, "target_actor_id");
    assertNonEmptyString(role, "role");
    if (status !== MEMBERSHIP_STATUS.INVITED && status !== MEMBERSHIP_STATUS.ACTIVE) {
      throw new Error(
        "INVALID_SLICE_INPUT: registerMembership sets INVITED or ACTIVE; use suspendMembership, endMembership or revokeMembership for other changes."
      );
    }

    if (mode !== "OFFLINE") authoritativeTime(occurred_at, "register_membership");
    const commandPayload = { target_actor_id, role, status, occurred_at: mode === "OFFLINE" ? (occurred_at ?? new Date(now()).toISOString()) : null };
    const { authz, payloadBytes } = await authorizeAndGuardAccess({
      accessMode: "WRITE",
      domainId: "identity_and_access",
      namespace: "identity.memberships",
      action: "register_membership",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `membership:${target_actor_id}`,
      executionMode: mode,
      payload: commandPayload,
    });

    const current = getMembershipStmt.get(tenant_id, institution_id, target_actor_id);
    assertMembershipTransition(current?.status, status);

    if (mode === "OFFLINE") {
      if (!offlineBridge) {
        throw new Error("OFFLINE_BRIDGE_UNAVAILABLE: Offline execution requested without offlineBridge.");
      }
      const capture = await offlineBridge.captureOfflineCommand({
        domain_id: "identity_and_access",
        command_name: "register_membership",
        tenant_id,
        institution_id,
        actor_ref: authz.actor.actor_ref,
        payload: commandPayload,
      });

      sharedServices.audit.recordAuditEntry({
        domain_id: "identity_and_access",
        service_name: "identity_slice",
        action: "identity:register_membership:offline_captured",
        tenant_id,
        institution_id,
        actor_ref: authz.actor.actor_ref,
        resource_ref: `membership:${target_actor_id}`,
        outcome: "CAPTURED_OFFLINE",
        evidence_ref: authz.evidence_ref,
        metadata: { local_action_id: capture.local_action_id, payload_bytes: payloadBytes },
      });

      return Object.freeze({
        api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
        domain_id: "identity_and_access",
        namespace: "identity.memberships",
        mode: "OFFLINE",
        authoritative_acceptance: false,
        payload_bytes: payloadBytes,
        offline_capture: capture,
      });
    }

    writeMembershipChange({
      tenant_id,
      institution_id,
      target_actor_id,
      role,
      status,
      reason: null,
      changedBy: authz.actor.actor_ref,
      changedAt: new Date(now()).toISOString(),
      evidenceRef: authz.evidence_ref,
    });

    sharedServices.audit.recordAuditEntry({
      domain_id: "identity_and_access",
      service_name: "identity_slice",
      action: "identity:register_membership",
      tenant_id,
      institution_id,
      actor_ref: authz.actor.actor_ref,
      resource_ref: `membership:${target_actor_id}`,
      outcome: "COMMITTED",
      evidence_ref: authz.evidence_ref,
      metadata: { role, status, payload_bytes: payloadBytes },
    });

    const record = getMembershipStmt.get(tenant_id, institution_id, target_actor_id);
    return Object.freeze({
      api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
      domain_id: "identity_and_access",
      namespace: "identity.memberships",
      mode: "ONLINE",
      authoritative_acceptance: true,
      payload_bytes: payloadBytes,
      membership: Object.freeze({ ...record }),
    });
  }

  // Implements the catalogue's declared revoke_membership command. Online only:
  // revoking access is authoritative and is not captured offline.
  async function revokeMembership({
    actor,
    tenant_id,
    institution_id,
    target_actor_id,
    reason,
    mode = "ONLINE",
    occurred_at = null,
  }) {
    assertHumanAuthority(actor, "identity.revoke_membership");
    assertNonEmptyString(target_actor_id, "target_actor_id");
    assertNonEmptyString(reason, "reason");
    if (mode !== "ONLINE") {
      throw new Error("OFFLINE_REVOCATION_FORBIDDEN: Membership revocation requires an online, authoritative decision.");
    }
    authoritativeTime(occurred_at, "revoke_membership");
    const commandPayload = { target_actor_id, reason };
    const { authz, payloadBytes } = await authorizeAndGuardAccess({
      accessMode: "WRITE",
      domainId: "identity_and_access",
      namespace: "identity.memberships",
      action: "revoke_membership",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `membership:${target_actor_id}`,
      payload: commandPayload,
    });

    const existing = getMembershipStmt.get(tenant_id, institution_id, target_actor_id);
    if (!existing) {
      throw new Error(`MEMBERSHIP_NOT_FOUND: ${target_actor_id} has no membership in this institution.`);
    }
    if (existing.status === "REVOKED") {
      throw new Error(`MEMBERSHIP_ALREADY_REVOKED: ${target_actor_id} is already revoked.`);
    }
    assertMembershipTransition(existing.status, MEMBERSHIP_STATUS.REVOKED);

    writeMembershipChange({
      tenant_id,
      institution_id,
      target_actor_id,
      role: existing.role,
      status: "REVOKED",
      reason,
      changedBy: authz.actor.actor_ref,
      changedAt: new Date(now()).toISOString(),
      evidenceRef: authz.evidence_ref,
      changeType: "REVOKED",
    });

    sharedServices.audit.recordAuditEntry({
      domain_id: "identity_and_access",
      service_name: "identity_slice",
      action: "identity:revoke_membership",
      tenant_id,
      institution_id,
      actor_ref: authz.actor.actor_ref,
      resource_ref: `membership:${target_actor_id}`,
      outcome: "COMMITTED",
      evidence_ref: authz.evidence_ref,
      metadata: { previous_status: existing.status, payload_bytes: payloadBytes },
    });

    return Object.freeze({
      api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
      domain_id: "identity_and_access",
      namespace: "identity.memberships",
      mode: "ONLINE",
      authoritative_acceptance: true,
      membership: Object.freeze({ ...getMembershipStmt.get(tenant_id, institution_id, target_actor_id) }),
    });
  }

  // Suspend, reinstate or end a membership. Online only, authorized, reason
  // required, and limited to the lifecycle transitions above.
  async function changeMembershipStatus({ actor, tenant_id, institution_id, target_actor_id, reason, toStatus, action, mode, occurred_at }) {
    assertHumanAuthority(actor, `identity.${action}`);
    assertNonEmptyString(target_actor_id, "target_actor_id");
    assertNonEmptyString(reason, "reason");
    if (mode !== "ONLINE") {
      throw new Error(`OFFLINE_MEMBERSHIP_CHANGE_FORBIDDEN: ${action} requires an online, authoritative decision.`);
    }
    authoritativeTime(occurred_at, action);
    const { authz, payloadBytes } = await authorizeAndGuardAccess({
      accessMode: "WRITE",
      domainId: "identity_and_access",
      namespace: "identity.memberships",
      action,
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `membership:${target_actor_id}`,
      payload: { target_actor_id, reason },
    });
    const existing = getMembershipStmt.get(tenant_id, institution_id, target_actor_id);
    if (!existing) {
      throw new Error(`MEMBERSHIP_NOT_FOUND: ${target_actor_id} has no membership in this institution.`);
    }
    if (existing.status === toStatus) {
      throw new Error(`MEMBERSHIP_TRANSITION_FORBIDDEN: ${target_actor_id} is already ${toStatus}.`);
    }
    assertMembershipTransition(existing.status, toStatus);
    writeMembershipChange({
      tenant_id,
      institution_id,
      target_actor_id,
      role: existing.role,
      status: toStatus,
      reason,
      changedBy: authz.actor.actor_ref,
      changedAt: new Date(now()).toISOString(),
      evidenceRef: authz.evidence_ref,
      changeType: toStatus,
    });
    sharedServices.audit.recordAuditEntry({
      domain_id: "identity_and_access",
      service_name: "identity_slice",
      action: `identity:${action}`,
      tenant_id,
      institution_id,
      actor_ref: authz.actor.actor_ref,
      resource_ref: `membership:${target_actor_id}`,
      outcome: "COMMITTED",
      evidence_ref: authz.evidence_ref,
      metadata: { previous_status: existing.status, status: toStatus, payload_bytes: payloadBytes },
    });
    return Object.freeze({
      api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
      domain_id: "identity_and_access",
      namespace: "identity.memberships",
      mode: "ONLINE",
      authoritative_acceptance: true,
      membership: Object.freeze({ ...getMembershipStmt.get(tenant_id, institution_id, target_actor_id) }),
    });
  }

  const suspendMembership = ({ mode = "ONLINE", occurred_at = null, ...rest }) =>
    changeMembershipStatus({ ...rest, mode, occurred_at, toStatus: MEMBERSHIP_STATUS.SUSPENDED, action: "suspend_membership" });
  const reinstateMembership = ({ mode = "ONLINE", occurred_at = null, ...rest }) =>
    changeMembershipStatus({ ...rest, mode, occurred_at, toStatus: MEMBERSHIP_STATUS.ACTIVE, action: "reinstate_membership" });
  const endMembership = ({ mode = "ONLINE", occurred_at = null, ...rest }) =>
    changeMembershipStatus({ ...rest, mode, occurred_at, toStatus: MEMBERSHIP_STATUS.ENDED, action: "end_membership" });

  async function listMembershipHistory({ actor, tenant_id, institution_id, target_actor_id }) {
    assertNonEmptyString(target_actor_id, "target_actor_id");
    await authorizeAndGuardAccess({
      accessMode: "READ",
      domainId: "identity_and_access",
      namespace: "identity.memberships",
      action: "list_membership_history",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `membership:${target_actor_id}`,
    });
    return Object.freeze(
      listMembershipHistoryStmt.all(tenant_id, institution_id, target_actor_id).map((row) => Object.freeze({ ...row }))
    );
  }

  async function getActorMembership({
    actor,
    tenant_id,
    institution_id,
    target_actor_id,
  }) {
    assertNonEmptyString(target_actor_id, "target_actor_id");
    await authorizeAndGuardAccess({
      accessMode: "READ",
      domainId: "identity_and_access",
      namespace: "identity.memberships",
      action: "get_actor_membership",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `membership:${target_actor_id}`,
    });

    const row = getMembershipStmt.get(tenant_id, institution_id, target_actor_id);
    return Object.freeze({
      api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
      domain_id: "identity_and_access",
      namespace: "identity.memberships",
      found: Boolean(row),
      membership: row ? Object.freeze({ ...row }) : null,
    });
  }

  // Approver rules (decided 2026-12-15):
  // - every approver is an ACTIVE member of this institution;
  // - once the institution's approver policy exists, every approver holds one of
  //   its approver_roles. Until then, only the approver policy itself can be
  //   published (bootstrap). Who signs the bootstrap (the institution head and a
  //   governor) is an operating rule, since role names are the institution's;
  // - a safeguarding policy (key starting "safeguarding.") needs at least one
  //   approver holding a safeguarding_lead_roles role.
  function assertPolicyApprovers({ tenant_id, institution_id, policy_key, rules, quorum_approvals }) {
    const memberships = quorum_approvals.map((approver) => {
      const m = getMembershipStmt.get(tenant_id, institution_id, approver);
      if (!m || m.status !== "ACTIVE") {
        throw new Error(`GOVERNANCE_APPROVER_NOT_ACTIVE_MEMBER: ${approver} is not an active member of this institution.`);
      }
      return m;
    });

    if (policy_key === POLICY_APPROVERS_POLICY_KEY) normalizeApproverRules(rules);

    const approverPolicy = getEffectivePolicyRevStmt.get(tenant_id, institution_id, POLICY_APPROVERS_POLICY_KEY, new Date(now()).toISOString());
    if (!approverPolicy) {
      if (policy_key !== POLICY_APPROVERS_POLICY_KEY) {
        throw new Error(
          `GOVERNANCE_APPROVER_POLICY_REQUIRED: Publish ${POLICY_APPROVERS_POLICY_KEY} before any other institutional policy.`
        );
      }
      return;
    }
    const approverRules = normalizeApproverRules(JSON.parse(approverPolicy.rules_json));
    for (const m of memberships) {
      if (!approverRules.approver_roles.includes(m.role)) {
        throw new Error(`GOVERNANCE_APPROVER_ROLE_NOT_PERMITTED: ${m.actor_id} (${m.role}) may not approve institutional policy.`);
      }
    }
    if (policy_key.startsWith("safeguarding.") && !memberships.some((m) => approverRules.safeguarding_lead_roles.includes(m.role))) {
      throw new Error("GOVERNANCE_SAFEGUARDING_LEAD_APPROVAL_REQUIRED: A safeguarding policy needs approval from the safeguarding lead.");
    }
  }

  // Item 97: an approval is recorded by the approver, signed in as themselves,
  // for one policy key, revision and set of rules (by digest). Publication in
  // recorded mode counts only these, so a publisher cannot name approvers who
  // never approved, and an approval of different rules does not count.
  function canonicalJson(value) {
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
    if (value !== null && typeof value === "object") {
      return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
    }
    return JSON.stringify(value ?? null);
  }
  function policyRulesDigest(rules) {
    return `sha256:${createHash("sha256").update(canonicalJson(rules ?? {})).digest("hex")}`;
  }

  async function recordPolicyApproval({ actor, tenant_id, institution_id, policy_key, revision, rules, approved_at = null }) {
    assertHumanAuthority(actor, "governance.record_policy_approval");
    if (approved_at !== null && approved_at !== undefined) {
      throw new Error("CALLER_TIMESTAMP_REFUSED: approved_at is set by the server.");
    }
    assertNonEmptyString(policy_key, "policy_key");
    if (!Number.isInteger(revision) || revision < 1) {
      throw new Error("INVALID_SLICE_INPUT: revision must be a positive integer.");
    }
    const rulesDigest = policyRulesDigest(rules);
    const { authz } = await authorizeAndGuardAccess({
      accessMode: "WRITE",
      domainId: "institution_governance",
      namespace: "governance.approvals",
      action: "record_policy_approval",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `policy:${policy_key}:v${revision}`,
      payload: { policy_key, revision, rules_digest: rulesDigest },
    });
    const approverRef = authz.actor.actor_ref;
    const existing = db.prepare(`
      SELECT rules_digest, approved_at FROM governance_policy_approvals
      WHERE tenant_id = ? AND institution_id = ? AND policy_key = ? AND revision = ? AND approver_ref = ?
    `).get(tenant_id, institution_id, policy_key, revision, approverRef);
    if (existing) {
      if (existing.rules_digest !== rulesDigest) {
        throw new Error(`POLICY_APPROVAL_CONFLICT: ${approverRef} already approved different rules for ${policy_key} revision ${revision}.`);
      }
      return Object.freeze({ policy_key, revision, approver_ref: approverRef, rules_digest: rulesDigest, approved_at: existing.approved_at, replayed: true });
    }
    const approvedAt = new Date(now()).toISOString();
    db.prepare(`
      INSERT INTO governance_policy_approvals (tenant_id, institution_id, policy_key, revision, approver_ref, rules_digest, approved_at, authority_evidence_ref)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(tenant_id, institution_id, policy_key, revision, approverRef, rulesDigest, approvedAt, authz.evidence_ref);
    sharedServices.audit.recordAuditEntry({
      domain_id: "institution_governance",
      service_name: "governance_slice",
      action: "governance:record_policy_approval",
      tenant_id,
      institution_id,
      actor_ref: approverRef,
      resource_ref: `policy:${policy_key}:v${revision}`,
      outcome: "COMMITTED",
      evidence_ref: authz.evidence_ref,
      metadata: { rules_digest: rulesDigest },
    });
    return Object.freeze({ policy_key, revision, approver_ref: approverRef, rules_digest: rulesDigest, approved_at: approvedAt, replayed: false });
  }

  function assertQuorumShape(quorum_approvals, actor) {
    if (!Array.isArray(quorum_approvals) || quorum_approvals.length < 2) {
      throw new Error("GOVERNANCE_QUORUM_REQUIRED: At least 2 quorum approvals are required.");
    }
    for (const approver of quorum_approvals) {
      assertNonEmptyString(approver, "quorum_approvals[]");
      if (isAutomatedActor(approver)) {
        throw new Error(`GOVERNANCE_APPROVER_NOT_HUMAN: ${approver} is an automated actor and cannot approve institutional policy.`);
      }
    }
    if (new Set(quorum_approvals).size !== quorum_approvals.length) {
      throw new Error("GOVERNANCE_QUORUM_DUPLICATE_APPROVER: Each quorum approval must come from a different approver.");
    }
    if (quorum_approvals.includes(actor?.actor_ref)) {
      throw new Error("GOVERNANCE_SELF_APPROVAL_FORBIDDEN: The publisher of a policy revision cannot approve it.");
    }
  }

  async function publishPolicyRevision({
    actor,
    tenant_id,
    institution_id,
    policy_key,
    revision,
    quorum_approvals,
    rules,
    published_at = null,
    effective_from = null,
  }) {
    assertHumanAuthority(actor, "governance.publish_policy_revision");
    // The publication time is the server's. A policy may take effect later than
    // it is published, never earlier: a retroactive effective date would
    // rewrite which policy was in force when past decisions were made.
    if (published_at !== null && published_at !== undefined) {
      throw new Error("CALLER_TIMESTAMP_REFUSED: published_at is set by the server.");
    }
    published_at = new Date(now()).toISOString();
    effective_from = effective_from ?? published_at;
    assertNonEmptyString(policy_key, "policy_key");
    if (!Number.isInteger(revision) || revision < 1) {
      throw new Error("INVALID_SLICE_INPUT: revision must be a positive integer.");
    }
    if (requireRecordedPolicyApprovals) {
      if (quorum_approvals !== undefined && quorum_approvals !== null) {
        throw new Error("POLICY_APPROVALS_MUST_BE_RECORDED: approvers record their own approvals; quorum_approvals cannot be supplied.");
      }
    } else {
      assertQuorumShape(quorum_approvals, actor);
    }
    for (const [field, value] of [["published_at", published_at], ["effective_from", effective_from]]) {
      if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
        throw new Error(`INVALID_SLICE_INPUT: ${field} must be an ISO-8601 timestamp.`);
      }
    }
    if (Date.parse(effective_from) < Date.parse(published_at)) {
      throw new Error(`POLICY_RETROACTIVE_EFFECT_FORBIDDEN: effective_from ${effective_from} is before publication at ${published_at}.`);
    }

    const commandPayload = { policy_key, revision, quorum_approvals, rules, published_at, effective_from };
    const { authz, payloadBytes } = await authorizeAndGuardAccess({
      accessMode: "WRITE",
      domainId: "institution_governance",
      namespace: "governance.policies",
      action: "publish_policy_revision",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `policy:${policy_key}:v${revision}`,
      payload: commandPayload,
    });

    if (requireRecordedPolicyApprovals) {
      const digest = policyRulesDigest(rules);
      quorum_approvals = db.prepare(`
        SELECT approver_ref FROM governance_policy_approvals
        WHERE tenant_id = ? AND institution_id = ? AND policy_key = ? AND revision = ? AND rules_digest = ?
        ORDER BY approver_ref
      `).all(tenant_id, institution_id, policy_key, revision, digest).map((r) => r.approver_ref);
      assertQuorumShape(quorum_approvals, authz.actor);
    }
    assertPolicyApprovers({ tenant_id, institution_id, policy_key, rules, quorum_approvals });

    const existing = getLatestPolicyRevStmt.get(tenant_id, institution_id, policy_key);
    if (existing && revision <= existing.revision) {
      throw new Error(
        `STALE_POLICY_REVISION: Revision ${revision} must exceed current revision ${existing.revision}.`
      );
    }

    insertPolicyRevStmt.run(
      tenant_id,
      institution_id,
      policy_key,
      revision,
      JSON.stringify(quorum_approvals),
      JSON.stringify(rules ?? {}),
      published_at,
      authz.evidence_ref,
      effective_from
    );

    sharedServices.audit.recordAuditEntry({
      domain_id: "institution_governance",
      service_name: "governance_slice",
      action: "governance:publish_policy_revision",
      tenant_id,
      institution_id,
      actor_ref: authz.actor.actor_ref,
      resource_ref: `policy:${policy_key}:v${revision}`,
      outcome: "COMMITTED",
      evidence_ref: authz.evidence_ref,
      metadata: { revision, quorum_count: quorum_approvals.length, effective_from, payload_bytes: payloadBytes },
    });

    return Object.freeze({
      api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
      domain_id: "institution_governance",
      namespace: "governance.policies",
      authoritative_acceptance: true,
      payload_bytes: payloadBytes,
      policy: Object.freeze({
        tenant_id,
        institution_id,
        policy_key,
        revision,
        quorum_approvals: Object.freeze([...quorum_approvals]),
        rules: Object.freeze({ ...(rules ?? {}) }),
        published_at,
        effective_from,
        authority_evidence_ref: authz.evidence_ref,
      }),
    });
  }

  // Returns the newest revision already in effect at as_of. A revision published
  // with a future effective_from does not replace the current one until then.
  async function getActivePolicyRevision({
    actor,
    tenant_id,
    institution_id,
    policy_key,
    as_of = new Date().toISOString(),
  }) {
    assertNonEmptyString(policy_key, "policy_key");
    if (typeof as_of !== "string" || Number.isNaN(Date.parse(as_of))) {
      throw new Error("INVALID_SLICE_INPUT: as_of must be an ISO-8601 timestamp.");
    }
    await authorizeAndGuardAccess({
      accessMode: "READ",
      domainId: "institution_governance",
      namespace: "governance.policies",
      action: "get_active_policy",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `policy:${policy_key}`,
    });

    const row = getEffectivePolicyRevStmt.get(tenant_id, institution_id, policy_key, as_of);
    return Object.freeze({
      api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
      domain_id: "institution_governance",
      namespace: "governance.policies",
      found: Boolean(row),
      policy: row
        ? Object.freeze({
            tenant_id: row.tenant_id,
            institution_id: row.institution_id,
            policy_key: row.policy_key,
            revision: row.revision,
            quorum_approvals: Object.freeze(JSON.parse(row.quorum_approvals_json)),
            rules: Object.freeze(JSON.parse(row.rules_json)),
            published_at: row.published_at,
            effective_from: row.effective_from,
            authority_evidence_ref: row.authority_evidence_ref,
          })
        : null,
    });
  }

  async function configureAcademicTerm({
    actor,
    tenant_id,
    institution_id,
    term_id,
    label,
    starts_on,
    ends_on,
    status = "ACTIVE",
    updated_at = null,
    expected_revision = 0,
  }) {
    if (updated_at !== null && updated_at !== undefined) {
      throw new Error("CALLER_TIMESTAMP_REFUSED: updated_at is set by the server.");
    }
    if (!Number.isInteger(expected_revision) || expected_revision < 0) {
      throw new Error("INVALID_SLICE_INPUT: expected_revision must be a whole number from 0 (0 creates the term).");
    }
    updated_at = new Date(now()).toISOString();
    assertNonEmptyString(term_id, "term_id");
    assertNonEmptyString(label, "label");
    assertNonEmptyString(starts_on, "starts_on");
    assertNonEmptyString(ends_on, "ends_on");

    const commandPayload = { term_id, label, starts_on, ends_on, status, updated_at };
    const { authz, payloadBytes } = await authorizeAndGuardAccess({
      accessMode: "WRITE",
      domainId: "institution_governance",
      namespace: "governance.policies",
      action: "configure_academic_term",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `term:${term_id}`,
      payload: commandPayload,
    });

    const write = expected_revision === 0
      ? insertTermStmt.run(tenant_id, institution_id, term_id, label, starts_on, ends_on, status, updated_at, authz.evidence_ref)
      : updateTermStmt.run(label, starts_on, ends_on, status, updated_at, authz.evidence_ref, tenant_id, institution_id, term_id, expected_revision);
    if (write.changes !== 1) {
      const current = getTermStmt.get(tenant_id, institution_id, term_id);
      throw new Error(
        `ACADEMIC_TERM_REVISION_CONFLICT: Term ${term_id} is at revision ${current ? current.revision : 0}, not ${expected_revision}; read it again before changing it.`
      );
    }

    sharedServices.audit.recordAuditEntry({
      domain_id: "institution_governance",
      service_name: "governance_slice",
      action: "governance:configure_academic_term",
      tenant_id,
      institution_id,
      actor_ref: authz.actor.actor_ref,
      resource_ref: `term:${term_id}`,
      outcome: "COMMITTED",
      evidence_ref: authz.evidence_ref,
      metadata: { status, payload_bytes: payloadBytes },
    });

    const row = getTermStmt.get(tenant_id, institution_id, term_id);
    return Object.freeze({
      api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
      domain_id: "institution_governance",
      namespace: "governance.policies",
      authoritative_acceptance: true,
      payload_bytes: payloadBytes,
      term: Object.freeze({ ...row }),
    });
  }

  function close() {
    db.close();
  }

  // Read-only listings for the Institutional Console. Authorized and scoped like
  // every other read; they never cross tenant or institution boundaries.
  async function listMemberships({ actor, tenant_id, institution_id }) {
    await authorizeAndGuardAccess({
      accessMode: "READ",
      domainId: "identity_and_access",
      namespace: "identity.memberships",
      action: "list_memberships",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `memberships:${institution_id}`,
    });
    return Object.freeze(listMembershipsStmt.all(tenant_id, institution_id).map((row) => Object.freeze({ ...row })));
  }

  async function listAcademicTerms({ actor, tenant_id, institution_id }) {
    await authorizeAndGuardAccess({
      accessMode: "READ",
      domainId: "institution_governance",
      namespace: "governance.policies",
      action: "list_academic_terms",
      actor,
      tenantId: tenant_id,
      institutionId: institution_id,
      resourceRef: `terms:${institution_id}`,
    });
    return Object.freeze(listTermsStmt.all(tenant_id, institution_id).map((row) => Object.freeze({ ...row })));
  }

  return Object.freeze({
    api_version: IDENTITY_INSTITUTIONS_SLICE_API_VERSION,
    listMemberships,
    listAcademicTerms,
    registerMembership,
    revokeMembership,
    suspendMembership,
    reinstateMembership,
    endMembership,
    listMembershipHistory,
    getActorMembership,
    publishPolicyRevision,
    recordPolicyApproval,
    getActivePolicyRevision,
    configureAcademicTerm,
    close,
  });
}
