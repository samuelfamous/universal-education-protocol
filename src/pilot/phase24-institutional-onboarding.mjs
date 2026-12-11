import { randomUUID } from "node:crypto";
import {
  createProvisionalInstitutionRecord,
  transitionInstitutionOnboarding,
} from "./phase24-pilot-package.mjs";

export const PILOT_ADMIN_PERMISSIONS = Object.freeze([
  "institution.admin.configure",
  "record.issue",
  "record.verify",
]);

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

export function ensurePilotOnboardingSchema(db) {
  if (!db || typeof db.exec !== "function") {
    throw new Error("A valid SQLite database connection is required");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_institutions (
      institution_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      legal_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PROVISIONAL', 'VERIFIED', 'ACTIVE', 'SUSPENDED', 'CLOSED')),
      trusted INTEGER NOT NULL CHECK (trusted IN (0, 1)),
      requested_by TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      verified_by TEXT,
      verified_at TEXT,
      evidence_ref TEXT,
      lawfulness_confirmed INTEGER NOT NULL CHECK (lawfulness_confirmed IN (0, 1)),
      oidc_issuer TEXT
    );

    CREATE TABLE IF NOT EXISTS pilot_onboarding_audit (
      audit_id TEXT PRIMARY KEY,
      institution_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      action TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      evidence_ref TEXT
    );

    CREATE TRIGGER IF NOT EXISTS prevent_pilot_onboarding_audit_update
    BEFORE UPDATE ON pilot_onboarding_audit
    BEGIN
      SELECT RAISE(ABORT, 'pilot_onboarding_audit is append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_pilot_onboarding_audit_delete
    BEFORE DELETE ON pilot_onboarding_audit
    BEGIN
      SELECT RAISE(ABORT, 'pilot_onboarding_audit is append-only');
    END;

    CREATE TABLE IF NOT EXISTS pilot_institution_administrators (
      binding_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      oidc_issuer TEXT NOT NULL,
      oidc_subject TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'REVOKED')),
      bound_by TEXT NOT NULL,
      bound_at TEXT NOT NULL,
      evidence_ref TEXT NOT NULL,
      UNIQUE (oidc_issuer, oidc_subject)
    );
  `);
}

export function registerProvisionalInstitutionSqlite(db, input) {
  ensurePilotOnboardingSchema(db);
  const record = createProvisionalInstitutionRecord(input);
  const initialAudit = record.auditTrail[0];

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      INSERT INTO pilot_institutions (
        institution_id, tenant_id, legal_name, status, trusted,
        requested_by, requested_at, verified_by, verified_at,
        evidence_ref, lawfulness_confirmed, oidc_issuer
      ) VALUES (?, ?, ?, ?, 0, ?, ?, NULL, NULL, NULL, 0, NULL)
    `).run(
      record.institutionId,
      record.tenantId,
      record.legalName,
      record.status,
      record.requestedBy,
      record.requestedAt
    );

    db.prepare(`
      INSERT INTO pilot_onboarding_audit (
        audit_id, institution_id, tenant_id, action, from_status,
        to_status, actor_id, occurred_at, evidence_ref
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, NULL)
    `).run(
      randomUUID(),
      record.institutionId,
      record.tenantId,
      initialAudit.action,
      initialAudit.toStatus,
      initialAudit.actorId,
      initialAudit.at
    );

    db.exec("COMMIT");
    return record;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getPilotInstitutionRecord(db, institutionId) {
  ensurePilotOnboardingSchema(db);
  const id = assertNonEmptyString(institutionId, "institutionId");
  const row = db
    .prepare("SELECT * FROM pilot_institutions WHERE institution_id = ?")
    .get(id);
  if (!row) {
    return null;
  }
  const auditRows = db
    .prepare(
      "SELECT action, from_status AS fromStatus, to_status AS toStatus, actor_id AS actorId, occurred_at AS at, evidence_ref AS evidenceRef FROM pilot_onboarding_audit WHERE institution_id = ? ORDER BY rowid ASC"
    )
    .all(id);

  return Object.freeze({
    institutionId: row.institution_id,
    tenantId: row.tenant_id,
    legalName: row.legal_name,
    status: row.status,
    trusted: row.trusted === 1,
    requestedBy: row.requested_by,
    requestedAt: row.requested_at,
    verifiedBy: row.verified_by,
    verifiedAt: row.verified_at,
    evidenceRef: row.evidence_ref,
    lawfulnessConfirmed: row.lawfulness_confirmed === 1,
    oidcIssuer: row.oidc_issuer,
    auditTrail: Object.freeze(auditRows.map((entry) => Object.freeze({ ...entry }))),
  });
}

export function advancePilotInstitutionOnboardingSqlite(db, institutionId, transition) {
  ensurePilotOnboardingSchema(db);
  const current = getPilotInstitutionRecord(db, institutionId);
  if (!current) {
    throw new Error(`Unknown pilot institution: ${institutionId}`);
  }

  const next = transitionInstitutionOnboarding(current, transition);
  const latestAudit = next.auditTrail[next.auditTrail.length - 1];

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      UPDATE pilot_institutions
      SET status = ?,
          trusted = ?,
          verified_by = ?,
          verified_at = ?,
          evidence_ref = ?,
          lawfulness_confirmed = ?
      WHERE institution_id = ? AND status = ?
    `).run(
      next.status,
      next.trusted ? 1 : 0,
      next.verifiedBy,
      next.verifiedAt,
      next.evidenceRef,
      next.lawfulnessConfirmed ? 1 : 0,
      next.institutionId,
      current.status
    );

    db.prepare(`
      INSERT INTO pilot_onboarding_audit (
        audit_id, institution_id, tenant_id, action, from_status,
        to_status, actor_id, occurred_at, evidence_ref
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      randomUUID(),
      next.institutionId,
      next.tenantId,
      latestAudit.action,
      latestAudit.fromStatus,
      latestAudit.toStatus,
      latestAudit.actorId,
      latestAudit.at,
      latestAudit.evidenceRef
    );

    db.exec("COMMIT");
    return getPilotInstitutionRecord(db, next.institutionId);
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function bindInstitutionAdministratorSqlite(db, input) {
  ensurePilotOnboardingSchema(db);
  const institutionId = assertNonEmptyString(input?.institutionId, "institutionId");
  const tenantId = assertNonEmptyString(input?.tenantId, "tenantId");
  const actorId = assertNonEmptyString(input?.actorId, "actorId");
  const oidcIssuer = assertNonEmptyString(input?.oidcIssuer, "oidcIssuer");
  const oidcSubject = assertNonEmptyString(input?.oidcSubject, "oidcSubject");
  const boundBy = assertNonEmptyString(input?.boundBy, "boundBy");
  const boundAt = assertNonEmptyString(input?.boundAt, "boundAt");
  const evidenceRef = assertNonEmptyString(input?.evidenceRef, "evidenceRef");

  if (!oidcIssuer.startsWith("https://")) {
    throw new Error("oidcIssuer must use https://");
  }

  const permissions = Array.isArray(input?.permissions) ? input.permissions : [];
  if (permissions.length === 0) {
    throw new Error("At least one scoped permission is required");
  }
  for (const perm of permissions) {
    if (!PILOT_ADMIN_PERMISSIONS.includes(perm)) {
      throw new Error(`Unsupported pilot administrator permission: ${perm}`);
    }
  }

  const inst = getPilotInstitutionRecord(db, institutionId);
  if (!inst) {
    throw new Error(`Unknown pilot institution: ${institutionId}`);
  }
  if (inst.tenantId !== tenantId) {
    throw new Error("Tenant mismatch between institution and administrator binding");
  }
  if (inst.status !== "ACTIVE" || !inst.trusted) {
    throw new Error("Institution must be ACTIVE and trusted before binding administrators");
  }
  if (inst.oidcIssuer && inst.oidcIssuer !== oidcIssuer) {
    throw new Error("Institution is already bound to a different OIDC issuer");
  }

  const bindingId = randomUUID();
  const dedupedPermissions = Object.freeze([...new Set(permissions)]);

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      "UPDATE pilot_institutions SET oidc_issuer = ? WHERE institution_id = ?"
    ).run(oidcIssuer, institutionId);

    db.prepare(`
      INSERT INTO pilot_institution_administrators (
        binding_id, tenant_id, institution_id, actor_id,
        oidc_issuer, oidc_subject, permissions_json, status,
        bound_by, bound_at, evidence_ref
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)
    `).run(
      bindingId,
      tenantId,
      institutionId,
      actorId,
      oidcIssuer,
      oidcSubject,
      JSON.stringify(dedupedPermissions),
      boundBy,
      boundAt,
      evidenceRef
    );

    db.exec("COMMIT");
    return Object.freeze({
      bindingId,
      tenantId,
      institutionId,
      actorId,
      oidcIssuer,
      oidcSubject,
      permissions: dedupedPermissions,
      status: "ACTIVE",
      boundBy,
      boundAt,
      evidenceRef,
    });
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function verifyInstitutionAdministratorScope(db, query) {
  ensurePilotOnboardingSchema(db);
  const tenantId = assertNonEmptyString(query?.tenantId, "tenantId");
  const institutionId = assertNonEmptyString(query?.institutionId, "institutionId");
  const oidcIssuer = assertNonEmptyString(query?.oidcIssuer, "oidcIssuer");
  const oidcSubject = assertNonEmptyString(query?.oidcSubject, "oidcSubject");
  const requiredPermission = assertNonEmptyString(
    query?.requiredPermission,
    "requiredPermission"
  );

  const inst = getPilotInstitutionRecord(db, institutionId);
  if (!inst || inst.tenantId !== tenantId || inst.status !== "ACTIVE" || !inst.trusted) {
    return Object.freeze({
      authorized: false,
      reason: "institution_not_active_or_scope_mismatch",
    });
  }

  const row = db
    .prepare(`
      SELECT binding_id, actor_id, permissions_json, status
      FROM pilot_institution_administrators
      WHERE tenant_id = ?
        AND institution_id = ?
        AND oidc_issuer = ?
        AND oidc_subject = ?
        AND status = 'ACTIVE'
    `)
    .get(tenantId, institutionId, oidcIssuer, oidcSubject);

  if (!row) {
    return Object.freeze({
      authorized: false,
      reason: "unverified_or_unbound_administrator",
    });
  }

  const permissions = JSON.parse(row.permissions_json);
  if (!permissions.includes(requiredPermission)) {
    return Object.freeze({
      authorized: false,
      reason: "missing_required_permission",
    });
  }

  return Object.freeze({
    authorized: true,
    bindingId: row.binding_id,
    actorId: row.actor_id,
    tenantId,
    institutionId,
    permission: requiredPermission,
  });
}
