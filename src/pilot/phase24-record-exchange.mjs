import { randomUUID } from "node:crypto";
import {
  ensurePilotOnboardingSchema,
  getPilotInstitutionRecord,
  verifyInstitutionAdministratorScope,
} from "./phase24-institutional-onboarding.mjs";
import { translateSisPayloadToOmniEdEnvelope } from "./phase24-sis-adapter.mjs";

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

export function ensurePilotExchangeSchema(db) {
  ensurePilotOnboardingSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_issued_records (
      record_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      contract_version TEXT NOT NULL,
      digest TEXT NOT NULL,
      canonical_json TEXT NOT NULL,
      provenance_json TEXT NOT NULL,
      issued_by_actor_id TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS prevent_pilot_issued_records_update
    BEFORE UPDATE ON pilot_issued_records
    BEGIN
      SELECT RAISE(ABORT, 'pilot_issued_records is append-only (no last-write-wins)');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_pilot_issued_records_delete
    BEFORE DELETE ON pilot_issued_records
    BEGIN
      SELECT RAISE(ABORT, 'pilot_issued_records is append-only');
    END;

    CREATE TABLE IF NOT EXISTS pilot_exchange_authorizations (
      grant_id TEXT PRIMARY KEY,
      issuer_tenant_id TEXT NOT NULL,
      issuer_institution_id TEXT NOT NULL,
      verifier_tenant_id TEXT NOT NULL,
      verifier_institution_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'REVOKED')),
      granted_by TEXT NOT NULL,
      granted_at TEXT NOT NULL,
      evidence_ref TEXT NOT NULL,
      UNIQUE (issuer_institution_id, verifier_institution_id)
    );

    CREATE TABLE IF NOT EXISTS pilot_exchange_audit (
      exchange_id TEXT PRIMARY KEY,
      operation TEXT NOT NULL,
      issuer_institution_id TEXT NOT NULL,
      verifier_institution_id TEXT,
      record_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      reason TEXT NOT NULL,
      evidence_ref TEXT NOT NULL,
      occurred_at TEXT NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS prevent_pilot_exchange_audit_update
    BEFORE UPDATE ON pilot_exchange_audit
    BEGIN
      SELECT RAISE(ABORT, 'pilot_exchange_audit is append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_pilot_exchange_audit_delete
    BEFORE DELETE ON pilot_exchange_audit
    BEGIN
      SELECT RAISE(ABORT, 'pilot_exchange_audit is append-only');
    END;
  `);
}

function recordExchangeAudit(db, entry) {
  db.prepare(`
    INSERT INTO pilot_exchange_audit (
      exchange_id, operation, issuer_institution_id, verifier_institution_id,
      record_id, actor_id, outcome, reason, evidence_ref, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.exchangeId,
    entry.operation,
    entry.issuerInstitutionId,
    entry.verifierInstitutionId ?? null,
    entry.recordId,
    entry.actorId,
    entry.outcome,
    entry.reason,
    entry.evidenceRef,
    entry.occurredAt
  );
}

export function authorizeInterInstitutionalVerificationSqlite(db, input) {
  ensurePilotExchangeSchema(db);
  const issuerTenantId = assertNonEmptyString(input?.issuerTenantId, "issuerTenantId");
  const issuerInstitutionId = assertNonEmptyString(
    input?.issuerInstitutionId,
    "issuerInstitutionId"
  );
  const verifierTenantId = assertNonEmptyString(
    input?.verifierTenantId,
    "verifierTenantId"
  );
  const verifierInstitutionId = assertNonEmptyString(
    input?.verifierInstitutionId,
    "verifierInstitutionId"
  );
  const grantedBy = assertNonEmptyString(input?.grantedBy, "grantedBy");
  const grantedAt = assertNonEmptyString(input?.grantedAt, "grantedAt");
  const evidenceRef = assertNonEmptyString(input?.evidenceRef, "evidenceRef");

  const issuer = getPilotInstitutionRecord(db, issuerInstitutionId);
  const verifier = getPilotInstitutionRecord(db, verifierInstitutionId);
  if (!issuer || issuer.tenantId !== issuerTenantId || issuer.status !== "ACTIVE") {
    throw new Error("Issuer institution must be ACTIVE and match issuerTenantId");
  }
  if (!verifier || verifier.tenantId !== verifierTenantId || verifier.status !== "ACTIVE") {
    throw new Error("Verifier institution must be ACTIVE and match verifierTenantId");
  }

  const grantId = randomUUID();
  db.prepare(`
    INSERT INTO pilot_exchange_authorizations (
      grant_id, issuer_tenant_id, issuer_institution_id,
      verifier_tenant_id, verifier_institution_id, status,
      granted_by, granted_at, evidence_ref
    ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)
  `).run(
    grantId,
    issuerTenantId,
    issuerInstitutionId,
    verifierTenantId,
    verifierInstitutionId,
    grantedBy,
    grantedAt,
    evidenceRef
  );

  return Object.freeze({
    grantId,
    issuerTenantId,
    issuerInstitutionId,
    verifierTenantId,
    verifierInstitutionId,
    status: "ACTIVE",
    grantedBy,
    grantedAt,
    evidenceRef,
  });
}

export function issueEducationalRecordSqlite(db, input) {
  ensurePilotExchangeSchema(db);
  const oidcIssuer = assertNonEmptyString(input?.oidcIssuer, "oidcIssuer");
  const oidcSubject = assertNonEmptyString(input?.oidcSubject, "oidcSubject");
  const recordedAt = assertNonEmptyString(input?.recordedAt, "recordedAt");
  const envelope = translateSisPayloadToOmniEdEnvelope(input?.sisPayload);

  const authz = verifyInstitutionAdministratorScope(db, {
    tenantId: envelope.tenantId,
    institutionId: envelope.institutionId,
    oidcIssuer,
    oidcSubject,
    requiredPermission: "record.issue",
  });

  const exchangeId = randomUUID();
  if (!authz.authorized) {
    recordExchangeAudit(db, {
      exchangeId,
      operation: "ISSUE_RECORD",
      issuerInstitutionId: envelope.institutionId,
      verifierInstitutionId: null,
      recordId: envelope.recordId,
      actorId: oidcSubject,
      outcome: "DENIED",
      reason: authz.reason,
      evidenceRef: `deny-issue-${exchangeId}`,
      occurredAt: recordedAt,
    });
    return Object.freeze({
      accepted: false,
      outcome: "DENIED",
      reason: authz.reason,
      exchangeId,
    });
  }

  const existing = db
    .prepare(
      "SELECT tenant_id, institution_id, digest FROM pilot_issued_records WHERE record_id = ?"
    )
    .get(envelope.recordId);

  if (existing) {
    if (
      existing.tenant_id === envelope.tenantId &&
      existing.institution_id === envelope.institutionId &&
      existing.digest === envelope.digest
    ) {
      recordExchangeAudit(db, {
        exchangeId,
        operation: "ISSUE_RECORD",
        issuerInstitutionId: envelope.institutionId,
        verifierInstitutionId: null,
        recordId: envelope.recordId,
        actorId: authz.actorId,
        outcome: "DUPLICATE",
        reason: "identical_record_already_issued",
        evidenceRef: `dup-issue-${exchangeId}`,
        occurredAt: recordedAt,
      });
      return Object.freeze({
        accepted: false,
        outcome: "DUPLICATE",
        recordId: envelope.recordId,
        digest: envelope.digest,
        exchangeId,
      });
    }

    recordExchangeAudit(db, {
      exchangeId,
      operation: "ISSUE_RECORD",
      issuerInstitutionId: envelope.institutionId,
      verifierInstitutionId: null,
      recordId: envelope.recordId,
      actorId: authz.actorId,
      outcome: "INTEGRITY_CONFLICT",
      reason: "conflicting_payload_or_ownership_for_existing_record_id",
      evidenceRef: `conflict-issue-${exchangeId}`,
      occurredAt: recordedAt,
    });
    return Object.freeze({
      accepted: false,
      outcome: "INTEGRITY_CONFLICT",
      recordId: envelope.recordId,
      exchangeId,
    });
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      INSERT INTO pilot_issued_records (
        record_id, tenant_id, institution_id, contract_version,
        digest, canonical_json, provenance_json, issued_by_actor_id, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      envelope.recordId,
      envelope.tenantId,
      envelope.institutionId,
      envelope.contractVersion,
      envelope.digest,
      JSON.stringify(envelope.canonicalRecord),
      JSON.stringify(envelope.provenance),
      authz.actorId,
      recordedAt
    );

    recordExchangeAudit(db, {
      exchangeId,
      operation: "ISSUE_RECORD",
      issuerInstitutionId: envelope.institutionId,
      verifierInstitutionId: null,
      recordId: envelope.recordId,
      actorId: authz.actorId,
      outcome: "ISSUED",
      reason: "authorized_and_provenance_verified",
      evidenceRef: `ev-issue-${exchangeId}`,
      occurredAt: recordedAt,
    });

    db.exec("COMMIT");
    return Object.freeze({
      accepted: true,
      outcome: "ISSUED",
      recordId: envelope.recordId,
      digest: envelope.digest,
      exchangeId,
    });
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function verifyEducationalRecordExchangeSqlite(db, request) {
  ensurePilotExchangeSchema(db);
  const verifierTenantId = assertNonEmptyString(
    request?.verifierTenantId,
    "verifierTenantId"
  );
  const verifierInstitutionId = assertNonEmptyString(
    request?.verifierInstitutionId,
    "verifierInstitutionId"
  );
  const oidcIssuer = assertNonEmptyString(request?.oidcIssuer, "oidcIssuer");
  const oidcSubject = assertNonEmptyString(request?.oidcSubject, "oidcSubject");
  const issuerInstitutionId = assertNonEmptyString(
    request?.issuerInstitutionId,
    "issuerInstitutionId"
  );
  const recordId = assertNonEmptyString(request?.recordId, "recordId");
  const verifiedAt = assertNonEmptyString(request?.verifiedAt, "verifiedAt");
  const expectedDigest =
    typeof request?.expectedDigest === "string" && request.expectedDigest.trim().length > 0
      ? request.expectedDigest.trim()
      : null;

  const exchangeId = randomUUID();

  // 1. Authenticate & authorize verifier administrator in Institution B
  const verifierAuthz = verifyInstitutionAdministratorScope(db, {
    tenantId: verifierTenantId,
    institutionId: verifierInstitutionId,
    oidcIssuer,
    oidcSubject,
    requiredPermission: "record.verify",
  });

  if (!verifierAuthz.authorized) {
    recordExchangeAudit(db, {
      exchangeId,
      operation: "VERIFY_RECORD",
      issuerInstitutionId,
      verifierInstitutionId,
      recordId,
      actorId: oidcSubject,
      outcome: "DENIED",
      reason: verifierAuthz.reason,
      evidenceRef: `deny-verify-${exchangeId}`,
      occurredAt: verifiedAt,
    });
    return Object.freeze({
      verified: false,
      outcome: "DENIED",
      reason: verifierAuthz.reason,
      exchangeId,
    });
  }

  // 2. Verify issuing Institution A is ACTIVE and trusted
  const issuerInst = getPilotInstitutionRecord(db, issuerInstitutionId);
  if (!issuerInst || issuerInst.status !== "ACTIVE" || !issuerInst.trusted) {
    recordExchangeAudit(db, {
      exchangeId,
      operation: "VERIFY_RECORD",
      issuerInstitutionId,
      verifierInstitutionId,
      recordId,
      actorId: verifierAuthz.actorId,
      outcome: "DENIED",
      reason: "issuer_institution_not_active_or_untrusted",
      evidenceRef: `deny-issuer-${exchangeId}`,
      occurredAt: verifiedAt,
    });
    return Object.freeze({
      verified: false,
      outcome: "DENIED",
      reason: "issuer_institution_not_active_or_untrusted",
      exchangeId,
    });
  }

  // 3. Enforce explicit inter-institutional verification grant (no unrestricted cross-institution read)
  if (issuerInstitutionId !== verifierInstitutionId) {
    const grant = db
      .prepare(`
        SELECT grant_id FROM pilot_exchange_authorizations
        WHERE issuer_institution_id = ?
          AND verifier_institution_id = ?
          AND verifier_tenant_id = ?
          AND status = 'ACTIVE'
      `)
      .get(issuerInstitutionId, verifierInstitutionId, verifierTenantId);

    if (!grant) {
      recordExchangeAudit(db, {
        exchangeId,
        operation: "VERIFY_RECORD",
        issuerInstitutionId,
        verifierInstitutionId,
        recordId,
        actorId: verifierAuthz.actorId,
        outcome: "DENIED",
        reason: "missing_inter_institutional_verification_grant",
        evidenceRef: `deny-grant-${exchangeId}`,
        occurredAt: verifiedAt,
      });
      return Object.freeze({
        verified: false,
        outcome: "DENIED",
        reason: "missing_inter_institutional_verification_grant",
        exchangeId,
      });
    }
  }

  // 4. Lookup canonical record scoped strictly to issuerInstitutionId
  const recordRow = db
    .prepare(`
      SELECT record_id, institution_id, contract_version, digest, canonical_json, recorded_at
      FROM pilot_issued_records
      WHERE institution_id = ? AND record_id = ?
    `)
    .get(issuerInstitutionId, recordId);

  if (!recordRow) {
    recordExchangeAudit(db, {
      exchangeId,
      operation: "VERIFY_RECORD",
      issuerInstitutionId,
      verifierInstitutionId,
      recordId,
      actorId: verifierAuthz.actorId,
      outcome: "RECORD_NOT_FOUND",
      reason: "no_record_for_issuer_institution",
      evidenceRef: `notfound-${exchangeId}`,
      occurredAt: verifiedAt,
    });
    return Object.freeze({
      verified: false,
      outcome: "RECORD_NOT_FOUND",
      exchangeId,
    });
  }

  if (expectedDigest && expectedDigest !== recordRow.digest) {
    recordExchangeAudit(db, {
      exchangeId,
      operation: "VERIFY_RECORD",
      issuerInstitutionId,
      verifierInstitutionId,
      recordId,
      actorId: verifierAuthz.actorId,
      outcome: "DIGEST_MISMATCH",
      reason: "supplied_digest_does_not_match_authoritative_record",
      evidenceRef: `mismatch-${exchangeId}`,
      occurredAt: verifiedAt,
    });
    return Object.freeze({
      verified: false,
      outcome: "DIGEST_MISMATCH",
      exchangeId,
    });
  }

  const parsed = JSON.parse(recordRow.canonical_json);
  const evidenceRef = `ev-verify-match-${exchangeId}`;

  recordExchangeAudit(db, {
    exchangeId,
    operation: "VERIFY_RECORD",
    issuerInstitutionId,
    verifierInstitutionId,
    recordId,
    actorId: verifierAuthz.actorId,
    outcome: "VERIFIED_MATCH",
    reason: "authoritative_record_verified",
    evidenceRef,
    occurredAt: verifiedAt,
  });

  // Return bounded verification attestation only — never unrestricted raw SIS data
  return Object.freeze({
    verified: true,
    outcome: "VERIFIED_MATCH",
    exchangeId,
    evidenceRef,
    attestation: Object.freeze({
      issuerInstitutionId: recordRow.institution_id,
      verifierInstitutionId,
      recordId: recordRow.record_id,
      credentialType: parsed.credentialType,
      issuedAt: parsed.issuedAt,
      digest: recordRow.digest,
      verifiedAt,
    }),
  });
}
