// Stage 7.10 extension governance (OM-D13, integration_and_marketplace).
//
// Reference behaviour for UEP-ADR-014, which is PROPOSED and not approved; this
// module does not claim ADR-014 conformance. It governs what an extension may
// do: registration, declared permissions, independent review, installation
// grants, the authorization gate every extension action passes through,
// declared network destinations, revocation and an audit trail. It does not run
// extension code; sandbox isolation and resource limits (ADR-014 5.4 and 5.7)
// belong to the runtime that executes extensions, and no limit values are set
// here because none have been approved.
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../../authorization/human-authority.mjs";

export const EXTENSION_VERSION_STATUS = Object.freeze({
  SUBMITTED: "SUBMITTED",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  WITHDRAWN: "WITHDRAWN",
});

export const EXTENSION_INSTALLATION_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
  REVOKED: "REVOKED",
});

// ADR-014 5.9: an extension never becomes the accountable decision-maker for
// safeguarding, discipline, grading exceptions or other protected decisions.
// These are the protected decision actions that exist in the code today. Every
// safeguarding action is protected except raising an alert or reporting a
// concern, so that an integration can still surface a safety signal.
export const PROTECTED_HUMAN_DECISION_ACTIONS = Object.freeze([
  "assessment.approve_result",
  "records.correct_transcript",
  "attendance.correct_mark",
  "credentials.issue",
  "credentials.revoke",
  "publish_policy_revision",
  "record_policy_approval",
  "revoke_membership",
  "suspend_membership",
  "reinstate_membership",
  "end_membership",
  "finance.configure_fee_schedule",
]);
const SAFEGUARDING_SIGNAL_ACTIONS = new Set(["safeguarding.raise_alert", "safeguarding.report_concern"]);

const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const DOMAIN = "integration_and_marketplace";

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
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  }
  return value.trim();
}

function isProtectedDecision(action) {
  if (PROTECTED_HUMAN_DECISION_ACTIONS.includes(action)) return true;
  return action.startsWith("safeguarding.") && !SAFEGUARDING_SIGNAL_ACTIONS.has(action);
}

function permissionKey(p) {
  return `${p.action}|${p.resource_category}`;
}

function normalizePermissions(list, field) {
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`INVALID_FIELD: ${field} must list at least one permission.`);
  }
  const seen = new Map();
  for (const p of list) {
    const action = requireText(p?.action, `${field}.action`);
    const resourceCategory = requireText(p?.resource_category, `${field}.resource_category`);
    const purpose = requireText(p?.purpose, `${field}.purpose`);
    // ADR-014 5.2 and scenario 1: each permission names one action and one
    // resource category for a purpose. Wildcards are broad access.
    if (/[*%?]/.test(action) || /[*%?]/.test(resourceCategory) || /^(all|any)$/i.test(resourceCategory)) {
      throw new Error(`EXTENSION_PERMISSION_TOO_BROAD: ${action} on ${resourceCategory} is not a specific permission.`);
    }
    if (isProtectedDecision(action)) {
      throw new Error(`EXTENSION_PROTECTED_DECISION_FORBIDDEN: ${action} is a decision only an accountable person can make.`);
    }
    seen.set(permissionKey({ action, resource_category: resourceCategory }), { action, resource_category: resourceCategory, purpose });
  }
  return [...seen.values()].sort((a, b) => permissionKey(a).localeCompare(permissionKey(b)));
}

function normalizeDestinations(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Error("INVALID_FIELD: network_destinations must be a list.");
  return [...new Set(list.map((d) => {
    const host = requireText(d, "network_destinations[]").toLowerCase();
    if (!/^[a-z0-9.-]+$/.test(host) || host.startsWith(".") || host.includes("..")) {
      throw new Error(`EXTENSION_PERMISSION_TOO_BROAD: network destination ${host} must be one exact host name.`);
    }
    return host;
  }))].sort();
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS extension_versions (
      tenant_id TEXT NOT NULL,
      extension_id TEXT NOT NULL,
      version TEXT NOT NULL,
      publisher_ref TEXT NOT NULL,
      purpose TEXT NOT NULL,
      artifact_digest TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      network_destinations_json TEXT NOT NULL,
      status TEXT NOT NULL,
      submitted_by TEXT NOT NULL,
      submitted_at TEXT NOT NULL,
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_note TEXT,
      PRIMARY KEY (tenant_id, extension_id, version)
    );

    CREATE TABLE IF NOT EXISTS extension_installations (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      installation_id TEXT NOT NULL,
      extension_id TEXT NOT NULL,
      version TEXT NOT NULL,
      principal_ref TEXT NOT NULL,
      granted_permissions_json TEXT NOT NULL,
      granted_destinations_json TEXT NOT NULL,
      status TEXT NOT NULL,
      installed_by TEXT NOT NULL,
      installed_at TEXT NOT NULL,
      revoked_by TEXT,
      revoked_at TEXT,
      revocation_reason TEXT,
      PRIMARY KEY (tenant_id, institution_id, installation_id)
    );

    CREATE TABLE IF NOT EXISTS extension_audit_events (
      tenant_id TEXT NOT NULL,
      institution_id TEXT,
      event_id INTEGER PRIMARY KEY AUTOINCREMENT,
      extension_id TEXT NOT NULL,
      version TEXT,
      installation_id TEXT,
      event_type TEXT NOT NULL,
      outcome TEXT NOT NULL,
      actor_ref TEXT NOT NULL,
      delegated_actor_ref TEXT,
      detail_json TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS trg_extension_audit_no_update
    BEFORE UPDATE ON extension_audit_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: extension audit events are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_extension_audit_no_delete
    BEFORE DELETE ON extension_audit_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: extension audit events cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_extension_versions_no_delete
    BEFORE DELETE ON extension_versions
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: extension versions cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_extension_versions_content_fixed
    BEFORE UPDATE ON extension_versions
    WHEN NEW.permissions_json IS NOT OLD.permissions_json
      OR NEW.network_destinations_json IS NOT OLD.network_destinations_json
      OR NEW.artifact_digest IS NOT OLD.artifact_digest
      OR NEW.publisher_ref IS NOT OLD.publisher_ref
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: a submitted version cannot change; submit a new version.');
    END;
  `);
}

export function createExtensionGovernanceSlice({ dbPath = ":memory:", sharedServices = null } = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);

  function assertScope(context, needInstitution = true) {
    requireText(context?.tenant_id, "context.tenant_id");
    if (needInstitution) requireText(context?.institution_id, "context.institution_id");
    requireText(context?.actor_ref, "context.actor_ref");
  }

  function assertHuman(context, label) {
    if (isAutomatedActor(context)) {
      throw new Error(`EXTENSION_HUMAN_DECISION_REQUIRED: ${label} must be made by an accountable person.`);
    }
  }

  async function authorize({ action, resourceRef, context, actorContext = null }) {
    if (context?.authenticated === false) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${DOMAIN} ${action} denied (UNAUTHENTICATED).`);
    }
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${DOMAIN} ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: DOMAIN,
        action,
        resource_ref: resourceRef,
        actor_context: actorContext ?? {
          actor_ref: context.actor_ref,
          tenant_id: context.tenant_id,
          institution_id: context.institution_id ?? null,
          roles: Array.isArray(context.roles) ? context.roles : [],
          authenticated: true,
        },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${DOMAIN} ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${DOMAIN} ${action} denied (${decision?.reason ?? "DENY"}).`);
    }
    return decision;
  }

  function audit({ tenantId, institutionId = null, extensionId, version = null, installationId = null, eventType, outcome, actorRef, delegatedActorRef = null, detail = {} }) {
    db.prepare(`
      INSERT INTO extension_audit_events (
        tenant_id, institution_id, extension_id, version, installation_id, event_type, outcome, actor_ref, delegated_actor_ref, detail_json, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(tenantId, institutionId, extensionId, version, installationId, eventType, outcome, actorRef, delegatedActorRef, JSON.stringify(detail), new Date().toISOString());
  }

  function loadVersion(tenantId, extensionId, version) {
    const row = db.prepare("SELECT * FROM extension_versions WHERE tenant_id = ? AND extension_id = ? AND version = ?").get(tenantId, extensionId, version);
    if (!row) throw new Error(`EXTENSION_VERSION_NOT_FOUND: ${extensionId}@${version}`);
    return { ...row, permissions: JSON.parse(row.permissions_json), network_destinations: JSON.parse(row.network_destinations_json) };
  }

  function loadInstallation(context, installationId) {
    const row = db.prepare("SELECT * FROM extension_installations WHERE tenant_id = ? AND institution_id = ? AND installation_id = ?")
      .get(context.tenant_id, context.institution_id, installationId);
    if (!row) throw new Error(`EXTENSION_INSTALLATION_NOT_FOUND: ${installationId}`);
    return { ...row, granted_permissions: JSON.parse(row.granted_permissions_json), granted_destinations: JSON.parse(row.granted_destinations_json) };
  }

  function versionView(row) {
    return Object.freeze({
      extension_id: row.extension_id,
      version: row.version,
      publisher_ref: row.publisher_ref,
      purpose: row.purpose,
      artifact_digest: row.artifact_digest,
      permissions: Object.freeze(row.permissions.map((p) => Object.freeze({ ...p }))),
      network_destinations: Object.freeze([...row.network_destinations]),
      status: row.status,
      reviewed_by: row.reviewed_by ?? null,
    });
  }

  function installationView(row) {
    return Object.freeze({
      installation_id: row.installation_id,
      extension_id: row.extension_id,
      version: row.version,
      principal_ref: row.principal_ref,
      granted_permissions: Object.freeze(row.granted_permissions.map((p) => Object.freeze({ ...p }))),
      granted_destinations: Object.freeze([...row.granted_destinations]),
      status: row.status,
      installed_by: row.installed_by,
    });
  }

  function resolveGrant(versionRow, requested, field) {
    const declared = new Map(versionRow.permissions.map((p) => [permissionKey(p), p]));
    const granted = normalizePermissions(requested, field);
    for (const g of granted) {
      if (!declared.has(permissionKey(g))) {
        throw new Error(`EXTENSION_PERMISSION_NOT_DECLARED: ${g.action} on ${g.resource_category} is not declared by ${versionRow.extension_id}@${versionRow.version}.`);
      }
    }
    return granted.map((g) => ({ ...declared.get(permissionKey(g)) }));
  }

  return Object.freeze({
    // ADR-014 5.1 and 5.2: identity, accountable publisher, version, purpose,
    // artifact digest, specific permissions and declared network destinations.
    async submitExtensionVersion({ context, extension }) {
      assertScope(context, false);
      refuseCallerTimes(extension, ["submitted_at", "reviewed_at"], "extension");
      const extensionId = requireText(extension?.extension_id, "extension.extension_id");
      const version = requireText(extension?.version, "extension.version");
      if (!SEMVER.test(version)) throw new Error("INVALID_FIELD: extension.version must be MAJOR.MINOR.PATCH.");
      const publisherRef = requireText(extension?.publisher_ref, "extension.publisher_ref");
      const purpose = requireText(extension?.purpose, "extension.purpose");
      const artifactDigest = requireText(extension?.artifact_digest, "extension.artifact_digest");
      if (!SHA256_DIGEST.test(artifactDigest)) throw new Error("INVALID_FIELD: extension.artifact_digest must be sha256: followed by 64 lowercase hex characters.");
      const permissions = normalizePermissions(extension.permissions, "extension.permissions");
      const destinations = normalizeDestinations(extension.network_destinations);
      await authorize({ action: "integrations.submit_extension_version", resourceRef: `extension:${extensionId}@${version}`, context });
      const prior = db.prepare("SELECT publisher_ref FROM extension_versions WHERE tenant_id = ? AND extension_id = ? LIMIT 1").get(context.tenant_id, extensionId);
      if (prior && prior.publisher_ref !== publisherRef) {
        throw new Error(`EXTENSION_PUBLISHER_MISMATCH: ${extensionId} belongs to ${prior.publisher_ref}.`);
      }
      const exists = db.prepare("SELECT 1 FROM extension_versions WHERE tenant_id = ? AND extension_id = ? AND version = ?").get(context.tenant_id, extensionId, version);
      if (exists) throw new Error(`EXTENSION_VERSION_EXISTS: ${extensionId}@${version} was already submitted; versions are immutable.`);
      db.prepare(`
        INSERT INTO extension_versions (
          tenant_id, extension_id, version, publisher_ref, purpose, artifact_digest, permissions_json, network_destinations_json,
          status, submitted_by, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?)
      `).run(context.tenant_id, extensionId, version, publisherRef, purpose, artifactDigest, JSON.stringify(permissions),
        JSON.stringify(destinations), context.actor_ref, new Date().toISOString());
      audit({ tenantId: context.tenant_id, extensionId, version, eventType: "VERSION_SUBMITTED", outcome: "RECORDED", actorRef: context.actor_ref, detail: { artifact_digest: artifactDigest } });
      return versionView(loadVersion(context.tenant_id, extensionId, version));
    },

    // ADR-014 5.10 and 5.12: a person who did not submit the version reviews it.
    async reviewExtensionVersion({ context, extensionId, version, approve, note }) {
      assertScope(context, false);
      assertHuman(context, "integrations.review_extension_version");
      const row = loadVersion(context.tenant_id, requireText(extensionId, "extensionId"), requireText(version, "version"));
      if (row.status !== EXTENSION_VERSION_STATUS.SUBMITTED) {
        throw new Error(`EXTENSION_REVIEW_NOT_PENDING: ${extensionId}@${version} is ${row.status}.`);
      }
      if (context.actor_ref === row.submitted_by || context.actor_ref === row.publisher_ref) {
        throw new Error("EXTENSION_INDEPENDENT_REVIEW_REQUIRED: the submitter or publisher cannot review their own extension.");
      }
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize({ action: "integrations.review_extension_version", resourceRef: `extension:${extensionId}@${version}`, context });
      const status = approve ? EXTENSION_VERSION_STATUS.APPROVED : EXTENSION_VERSION_STATUS.REJECTED;
      db.prepare(`
        UPDATE extension_versions SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?
        WHERE tenant_id = ? AND extension_id = ? AND version = ? AND status = 'SUBMITTED'
      `).run(status, context.actor_ref, new Date().toISOString(), text, context.tenant_id, extensionId, version);
      audit({ tenantId: context.tenant_id, extensionId, version, eventType: "VERSION_REVIEWED", outcome: status, actorRef: context.actor_ref, detail: { note: text } });
      return versionView(loadVersion(context.tenant_id, extensionId, version));
    },

    // ADR-014 5.3 and scenario 2: the installation gets its own principal and only
    // the permissions granted here, never the installing person's authority.
    async installExtension({ context, installationId, extensionId, version, grantedPermissions, grantedDestinations = [] }) {
      assertScope(context);
      assertHuman(context, "integrations.install_extension");
      const id = requireText(installationId, "installationId");
      const row = loadVersion(context.tenant_id, requireText(extensionId, "extensionId"), requireText(version, "version"));
      if (row.status !== EXTENSION_VERSION_STATUS.APPROVED) {
        throw new Error(`EXTENSION_NOT_APPROVED: ${extensionId}@${version} is ${row.status}.`);
      }
      const granted = resolveGrant(row, grantedPermissions, "grantedPermissions");
      const destinations = normalizeDestinations(grantedDestinations);
      for (const d of destinations) {
        if (!row.network_destinations.includes(d)) {
          throw new Error(`EXTENSION_DESTINATION_NOT_DECLARED: ${d} is not declared by ${extensionId}@${version}.`);
        }
      }
      await authorize({ action: "integrations.install_extension", resourceRef: `extension:${extensionId}@${version}`, context });
      const exists = db.prepare("SELECT 1 FROM extension_installations WHERE tenant_id = ? AND institution_id = ? AND installation_id = ?")
        .get(context.tenant_id, context.institution_id, id);
      if (exists) throw new Error(`EXTENSION_INSTALLATION_EXISTS: ${id}`);
      const principal = `extension:${extensionId}#${id}`;
      db.prepare(`
        INSERT INTO extension_installations (
          tenant_id, institution_id, installation_id, extension_id, version, principal_ref, granted_permissions_json,
          granted_destinations_json, status, installed_by, installed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
      `).run(context.tenant_id, context.institution_id, id, extensionId, version, principal, JSON.stringify(granted),
        JSON.stringify(destinations), context.actor_ref, new Date().toISOString());
      audit({ tenantId: context.tenant_id, institutionId: context.institution_id, extensionId, version, installationId: id, eventType: "INSTALLED", outcome: "ACTIVE", actorRef: context.actor_ref, detail: { granted, destinations } });
      return installationView(loadInstallation(context, id));
    },

    // ADR-014 5.12: an update moves to another approved version. Grants carry over
    // only where the new version still declares them; nothing new is granted.
    async upgradeExtensionInstallation({ context, installationId, toVersion }) {
      assertScope(context);
      assertHuman(context, "integrations.upgrade_extension");
      const inst = loadInstallation(context, requireText(installationId, "installationId"));
      if (inst.status !== EXTENSION_INSTALLATION_STATUS.ACTIVE) throw new Error(`EXTENSION_INSTALLATION_REVOKED: ${installationId}`);
      const target = loadVersion(context.tenant_id, inst.extension_id, requireText(toVersion, "toVersion"));
      if (target.status !== EXTENSION_VERSION_STATUS.APPROVED) {
        throw new Error(`EXTENSION_NOT_APPROVED: ${inst.extension_id}@${toVersion} is ${target.status}.`);
      }
      await authorize({ action: "integrations.upgrade_extension", resourceRef: `extension:${inst.extension_id}@${toVersion}`, context });
      // Re-read after authorization: the installation may have been revoked,
      // changed, or the target version withdrawn, while this call waited.
      const instNow = loadInstallation(context, installationId);
      const targetNow = loadVersion(context.tenant_id, inst.extension_id, toVersion);
      if (instNow.status !== EXTENSION_INSTALLATION_STATUS.ACTIVE) throw new Error(`EXTENSION_INSTALLATION_REVOKED: ${installationId}`);
      if (targetNow.status !== EXTENSION_VERSION_STATUS.APPROVED) throw new Error(`EXTENSION_NOT_APPROVED: ${inst.extension_id}@${toVersion} is ${targetNow.status}.`);
      if (instNow.version !== inst.version) throw new Error(`EXTENSION_INSTALLATION_CONCURRENT_CHANGE: ${installationId} moved to ${instNow.version} meanwhile.`);
      const declared = new Set(target.permissions.map(permissionKey));
      const kept = inst.granted_permissions.filter((g) => declared.has(permissionKey(g)));
      const dropped = inst.granted_permissions.filter((g) => !declared.has(permissionKey(g)));
      const keptDest = inst.granted_destinations.filter((d) => target.network_destinations.includes(d));
      db.prepare(`
        UPDATE extension_installations SET version = ?, granted_permissions_json = ?, granted_destinations_json = ?
        WHERE tenant_id = ? AND institution_id = ? AND installation_id = ?
      `).run(toVersion, JSON.stringify(kept), JSON.stringify(keptDest), context.tenant_id, context.institution_id, installationId);
      const newlyDeclared = target.permissions.filter((p) => !inst.granted_permissions.some((g) => permissionKey(g) === permissionKey(p)));
      audit({ tenantId: context.tenant_id, institutionId: context.institution_id, extensionId: inst.extension_id, version: toVersion, installationId, eventType: "UPGRADED", outcome: "ACTIVE", actorRef: context.actor_ref, detail: { from_version: inst.version, dropped, not_granted: newlyDeclared } });
      return Object.freeze({ ...installationView(loadInstallation(context, installationId)), permissions_not_granted: Object.freeze(newlyDeclared.map((p) => Object.freeze({ ...p }))) });
    },

    // ADR-014 5.11 and scenario 4.
    async revokeExtensionInstallation({ context, installationId, reason }) {
      assertScope(context);
      assertHuman(context, "integrations.revoke_extension");
      const inst = loadInstallation(context, requireText(installationId, "installationId"));
      if (inst.status === EXTENSION_INSTALLATION_STATUS.REVOKED) throw new Error(`EXTENSION_INSTALLATION_REVOKED: ${installationId}`);
      const why = requireText(reason, "reason");
      await authorize({ action: "integrations.revoke_extension", resourceRef: `installation:${installationId}`, context });
      const changed = db.prepare(`
        UPDATE extension_installations SET status = 'REVOKED', revoked_by = ?, revoked_at = ?, revocation_reason = ?
        WHERE tenant_id = ? AND institution_id = ? AND installation_id = ? AND status = 'ACTIVE'
      `).run(context.actor_ref, new Date().toISOString(), why, context.tenant_id, context.institution_id, installationId).changes;
      if (changed !== 1) throw new Error(`EXTENSION_INSTALLATION_REVOKED: ${installationId} was revoked by someone else meanwhile.`);
      audit({ tenantId: context.tenant_id, institutionId: context.institution_id, extensionId: inst.extension_id, version: inst.version, installationId, eventType: "REVOKED", outcome: "REVOKED", actorRef: context.actor_ref, detail: { reason: why } });
      return installationView(loadInstallation(context, installationId));
    },

    // ADR-014 5.5, 5.6, 5.9, 5.10 and scenarios 1, 3, 4 and 5: every extension
    // action passes the installation's grants and then the same authorization as
    // a native call, made as the extension's own principal. Denials are audited.
    async authorizeExtensionAction({ context, installationId, action, resourceCategory, resourceRef, delegatedActorRef = null }) {
      assertScope(context);
      const id = requireText(installationId, "installationId");
      const act = requireText(action, "action");
      const category = requireText(resourceCategory, "resourceCategory");
      const ref = requireText(resourceRef, "resourceRef");
      const inst = loadInstallation(context, id);
      const deny = (reason) => {
        audit({ tenantId: context.tenant_id, institutionId: context.institution_id, extensionId: inst.extension_id, version: inst.version, installationId: id, eventType: "ACTION_DENIED", outcome: reason, actorRef: inst.principal_ref, delegatedActorRef, detail: { action: act, resource_category: category, resource_ref: ref } });
        throw new Error(`EXTENSION_ACTION_DENIED: ${inst.extension_id} ${act} on ${category} (${reason}).`);
      };
      if (inst.status !== EXTENSION_INSTALLATION_STATUS.ACTIVE) deny("INSTALLATION_REVOKED");
      if (isProtectedDecision(act)) deny("PROTECTED_HUMAN_DECISION");
      if (!inst.granted_permissions.some((g) => g.action === act && g.resource_category === category)) deny("NOT_GRANTED");
      let decision;
      try {
        decision = await authorize({
          action: act,
          resourceRef: ref,
          context,
          actorContext: {
            actor_ref: inst.principal_ref,
            actor_type: "EXTENSION",
            tenant_id: context.tenant_id,
            institution_id: context.institution_id,
            roles: [],
            authenticated: true,
            extension_id: inst.extension_id,
            extension_version: inst.version,
            delegated_actor_ref: delegatedActorRef,
          },
        });
      } catch {
        deny("PLATFORM_AUTHORIZATION_DENIED");
      }
      audit({ tenantId: context.tenant_id, institutionId: context.institution_id, extensionId: inst.extension_id, version: inst.version, installationId: id, eventType: "ACTION_PERMITTED", outcome: "PERMITTED", actorRef: inst.principal_ref, delegatedActorRef, detail: { action: act, resource_category: category, resource_ref: ref, evidence_ref: decision?.evidence_ref ?? null } });
      return Object.freeze({
        permitted: true,
        principal_ref: inst.principal_ref,
        extension_id: inst.extension_id,
        extension_version: inst.version,
        delegated_actor_ref: delegatedActorRef,
        evidence_ref: decision?.evidence_ref ?? null,
      });
    },

    // ADR-014 5.8: outbound calls only to exact hosts declared, approved and granted.
    async authorizeExtensionNetwork({ context, installationId, destination }) {
      assertScope(context);
      const inst = loadInstallation(context, requireText(installationId, "installationId"));
      const host = requireText(destination, "destination").toLowerCase();
      const ok = inst.status === EXTENSION_INSTALLATION_STATUS.ACTIVE && inst.granted_destinations.includes(host);
      audit({ tenantId: context.tenant_id, institutionId: context.institution_id, extensionId: inst.extension_id, version: inst.version, installationId: inst.installation_id, eventType: ok ? "NETWORK_PERMITTED" : "NETWORK_DENIED", outcome: ok ? "PERMITTED" : inst.status === "ACTIVE" ? "NOT_GRANTED" : "INSTALLATION_REVOKED", actorRef: inst.principal_ref, detail: { destination: host } });
      if (!ok) throw new Error(`EXTENSION_NETWORK_DENIED: ${inst.extension_id} may not reach ${host}.`);
      return Object.freeze({ permitted: true, destination: host });
    },

    async listExtensionAuditEvents({ context, extensionId }) {
      assertScope(context);
      requireText(extensionId, "extensionId");
      await authorize({ action: "integrations.read_extension_audit", resourceRef: `extension:${extensionId}`, context });
      return Object.freeze(db.prepare(`
        SELECT event_id, extension_id, version, installation_id, event_type, outcome, actor_ref, delegated_actor_ref, detail_json, recorded_at
        FROM extension_audit_events
        WHERE tenant_id = ? AND extension_id = ? AND (institution_id IS NULL OR institution_id = ?)
        ORDER BY event_id
      `).all(context.tenant_id, extensionId, context.institution_id).map(({ detail_json, ...r }) => Object.freeze({ ...r, detail: JSON.parse(detail_json) })));
    },

    close() {
      db.close();
    },
  });
}
