function requireDatabase(database) {
  if (
    database === null ||
    typeof database !== "object" ||
    typeof database.prepare !== "function" ||
    typeof database.exec !== "function"
  ) {
    throw new TypeError("A ready SQLite database connection is required");
  }
}

export function ensureInstitutionalPilotSchema(database) {
  requireDatabase(database);
  database.exec(`
    CREATE TABLE IF NOT EXISTS institutional_onboarding_records (
      tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id),
      institution_id TEXT NOT NULL REFERENCES institutions(institution_id),
      institution_type TEXT NOT NULL CHECK (institution_type IN (
        'school',
        'university',
        'education_authority',
        'edtech_provider'
      )),
      jurisdiction_code TEXT NOT NULL CHECK (length(trim(jurisdiction_code)) > 0),
      lifecycle_state TEXT NOT NULL CHECK (lifecycle_state IN (
        'registered',
        'verified',
        'active',
        'suspended',
        'closed'
      )),
      registered_by_actor_ref TEXT NOT NULL REFERENCES actors(actor_ref),
      verification_evidence_ref TEXT,
      verified_by_actor_ref TEXT REFERENCES actors(actor_ref),
      verified_at TEXT,
      activated_by_actor_ref TEXT REFERENCES actors(actor_ref),
      activated_at TEXT,
      suspended_reason TEXT,
      closed_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id),
      FOREIGN KEY (tenant_id, institution_id)
        REFERENCES tenant_institutions(tenant_id, institution_id)
    );

    CREATE TABLE IF NOT EXISTS institutional_lifecycle_events (
      lifecycle_event_ref TEXT PRIMARY KEY CHECK (length(trim(lifecycle_event_ref)) > 0),
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      from_state TEXT,
      to_state TEXT NOT NULL CHECK (to_state IN (
        'registered',
        'verified',
        'active',
        'suspended',
        'closed'
      )),
      actor_ref TEXT NOT NULL REFERENCES actors(actor_ref),
      authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
      evidence_ref TEXT NOT NULL CHECK (length(trim(evidence_ref)) > 0),
      reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
      occurred_at TEXT NOT NULL,
      FOREIGN KEY (tenant_id, institution_id)
        REFERENCES institutional_onboarding_records(tenant_id, institution_id)
    );

    CREATE INDEX IF NOT EXISTS institutional_lifecycle_events_idx
      ON institutional_lifecycle_events(tenant_id, institution_id, occurred_at);

    CREATE TRIGGER IF NOT EXISTS institutional_lifecycle_events_no_update
    BEFORE UPDATE ON institutional_lifecycle_events
    BEGIN
      SELECT RAISE(ABORT, 'institutional lifecycle audit events are append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS institutional_lifecycle_events_no_delete
    BEFORE DELETE ON institutional_lifecycle_events
    BEGIN
      SELECT RAISE(ABORT, 'institutional lifecycle audit events are append-only');
    END;

    CREATE TABLE IF NOT EXISTS institutional_oidc_bindings (
      binding_ref TEXT PRIMARY KEY CHECK (length(trim(binding_ref)) > 0),
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      issuer TEXT NOT NULL CHECK (length(trim(issuer)) > 0),
      audience TEXT NOT NULL CHECK (length(trim(audience)) > 0),
      jwks_uri TEXT NOT NULL CHECK (length(trim(jwks_uri)) > 0),
      status TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'revoked')),
      bound_by_actor_ref TEXT NOT NULL REFERENCES actors(actor_ref),
      authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (issuer),
      UNIQUE (tenant_id, institution_id, issuer),
      FOREIGN KEY (tenant_id, institution_id)
        REFERENCES institutional_onboarding_records(tenant_id, institution_id)
    );

    CREATE TABLE IF NOT EXISTS institutional_governance_policies (
      governance_policy_ref TEXT PRIMARY KEY CHECK (length(trim(governance_policy_ref)) > 0),
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      data_controller_name TEXT NOT NULL CHECK (length(trim(data_controller_name)) > 0),
      retention_days INTEGER NOT NULL CHECK (retention_days >= 30 AND retention_days <= 3650),
      consent_required INTEGER NOT NULL CHECK (consent_required IN (0, 1)),
      portability_format_version TEXT NOT NULL CHECK (portability_format_version = 'uep-export-v1'),
      status TEXT NOT NULL CHECK (status IN ('active', 'superseded')),
      approved_by_actor_ref TEXT NOT NULL REFERENCES actors(actor_ref),
      authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
      created_at TEXT NOT NULL,
      FOREIGN KEY (tenant_id, institution_id)
        REFERENCES institutional_onboarding_records(tenant_id, institution_id)
    );
  `);
}

export function assertExpectedTenantRevision(database, tenantId, expectedAuthorityRevision) {
  if (!Number.isSafeInteger(expectedAuthorityRevision) || expectedAuthorityRevision < 1) {
    throw new TypeError("expectedAuthorityRevision must be a positive safe integer");
  }
  const row = database.prepare(
    "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
  ).get(tenantId);
  if (!row) {
    throw new Error(`Unknown tenant authority revision for tenant ${tenantId}`);
  }
  if (row.revision !== expectedAuthorityRevision) {
    throw new Error(
      `Stale tenant authority revision for ${tenantId}: expected ${expectedAuthorityRevision}, actual ${row.revision}`
    );
  }
}

export function advanceTenantRevision(database, tenantId, nowIso) {
  database.prepare(`
    UPDATE tenant_authority_revisions
    SET revision = revision + 1,
        updated_at = ?
    WHERE tenant_id = ?
  `).run(nowIso, tenantId);
  return database.prepare(
    "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
  ).get(tenantId).revision;
}

export function runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision = null }, fn) {
  requireDatabase(database);
  database.exec("BEGIN IMMEDIATE");
  try {
    if (expectedAuthorityRevision !== null) {
      assertExpectedTenantRevision(database, tenantId, expectedAuthorityRevision);
    }
    const result = fn();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    try {
      database.exec("ROLLBACK");
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    throw error;
  }
}
