export const SQLITE_MIGRATIONS = Object.freeze([
  Object.freeze({
    version: 1,
    name: "create_event_ledger_schema",
    sql: `
      CREATE TABLE event_identities (
        tenant_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        record_scope TEXT NOT NULL,
        record_owner_institution_id TEXT,
        platform_system_scope TEXT,
        canonical_content TEXT NOT NULL,
        first_submission_id TEXT NOT NULL,
        integrity_conflict_detected INTEGER NOT NULL DEFAULT 0
          CHECK (integrity_conflict_detected IN (0, 1)),
        PRIMARY KEY (tenant_id, event_id),
        CHECK (
          (record_scope = 'institution_scoped'
            AND record_owner_institution_id IS NOT NULL
            AND length(trim(record_owner_institution_id)) > 0
            AND platform_system_scope IS NULL)
          OR
          (record_scope = 'platform_system_scoped'
            AND platform_system_scope IS NOT NULL
            AND length(trim(platform_system_scope)) > 0
            AND record_owner_institution_id IS NULL)
        )
      );

      CREATE TABLE event_submissions (
        submission_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        record_scope TEXT NOT NULL,
        record_owner_institution_id TEXT,
        platform_system_scope TEXT,
        event_json TEXT NOT NULL,
        canonical_content TEXT NOT NULL,
        disposition TEXT NOT NULL,
        identity_result TEXT NOT NULL,
        received_at TEXT,
        FOREIGN KEY (tenant_id, event_id)
          REFERENCES event_identities(tenant_id, event_id),
        CHECK (
          (record_scope = 'institution_scoped'
            AND record_owner_institution_id IS NOT NULL
            AND platform_system_scope IS NULL)
          OR
          (record_scope = 'platform_system_scoped'
            AND platform_system_scope IS NOT NULL
            AND record_owner_institution_id IS NULL)
        )
      );

      CREATE INDEX event_submissions_scope_event_idx
        ON event_submissions(
          tenant_id, record_scope, record_owner_institution_id,
          platform_system_scope, event_id
        );

      CREATE TABLE event_disposition_transitions (
        transition_id TEXT PRIMARY KEY,
        submission_id TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        record_scope TEXT NOT NULL,
        record_owner_institution_id TEXT,
        platform_system_scope TEXT,
        from_disposition TEXT NOT NULL,
        to_disposition TEXT NOT NULL,
        actor_ref TEXT NOT NULL,
        authorization_evidence_ref TEXT NOT NULL,
        reason TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        FOREIGN KEY (submission_id)
          REFERENCES event_submissions(submission_id),
        CHECK (
          (record_scope = 'institution_scoped'
            AND record_owner_institution_id IS NOT NULL
            AND platform_system_scope IS NULL)
          OR
          (record_scope = 'platform_system_scoped'
            AND platform_system_scope IS NOT NULL
            AND record_owner_institution_id IS NULL)
        )
      );

      CREATE INDEX event_transitions_submission_idx
        ON event_disposition_transitions(submission_id);

      CREATE TRIGGER event_submissions_no_update
      BEFORE UPDATE ON event_submissions
      BEGIN
        SELECT RAISE(ABORT, 'event submissions are append-only');
      END;

      CREATE TRIGGER event_submissions_no_delete
      BEFORE DELETE ON event_submissions
      BEGIN
        SELECT RAISE(ABORT, 'event submissions are append-only');
      END;

      CREATE TRIGGER event_transitions_no_update
      BEFORE UPDATE ON event_disposition_transitions
      BEGIN
        SELECT RAISE(ABORT, 'event disposition transitions are append-only');
      END;

      CREATE TRIGGER event_transitions_no_delete
      BEFORE DELETE ON event_disposition_transitions
      BEGIN
        SELECT RAISE(ABORT, 'event disposition transitions are append-only');
      END;

      CREATE TRIGGER event_identities_protect_baseline
      BEFORE UPDATE ON event_identities
      WHEN
        NEW.tenant_id IS NOT OLD.tenant_id OR
        NEW.event_id IS NOT OLD.event_id OR
        NEW.record_scope IS NOT OLD.record_scope OR
        NEW.record_owner_institution_id IS NOT OLD.record_owner_institution_id OR
        NEW.platform_system_scope IS NOT OLD.platform_system_scope OR
        NEW.canonical_content IS NOT OLD.canonical_content OR
        NEW.first_submission_id IS NOT OLD.first_submission_id OR
        (OLD.integrity_conflict_detected = 1 AND
         NEW.integrity_conflict_detected = 0)
      BEGIN
        SELECT RAISE(ABORT, 'event identity baseline is immutable');
      END;

      CREATE TRIGGER event_identities_no_delete
      BEFORE DELETE ON event_identities
      BEGIN
        SELECT RAISE(ABORT, 'event identities cannot be deleted');
      END;
    `
  }),
  Object.freeze({
    version: 2,
    name: "enforce_transition_submission_scope",
    sql: `
      CREATE TRIGGER event_transitions_scope_matches_submission
      BEFORE INSERT ON event_disposition_transitions
      WHEN NOT EXISTS (
        SELECT 1
        FROM event_submissions AS submission
        WHERE submission.submission_id = NEW.submission_id
          AND submission.tenant_id = NEW.tenant_id
          AND submission.event_id = NEW.event_id
          AND submission.record_scope = NEW.record_scope
          AND submission.record_owner_institution_id
            IS NEW.record_owner_institution_id
          AND submission.platform_system_scope
            IS NEW.platform_system_scope
      )
      BEGIN
        SELECT RAISE(
          ABORT,
          "transition scope does not match its submission"
        );
      END;
    `
  }),
  Object.freeze({
    version: 3,
    name: "correct_transition_submission_scope_trigger",
    sql: `
      DROP TRIGGER IF EXISTS event_transitions_scope_matches_submission;

      CREATE TRIGGER event_transitions_scope_matches_submission
      BEFORE INSERT ON event_disposition_transitions
      WHEN NOT EXISTS (
        SELECT 1
        FROM event_submissions AS submission
        WHERE submission.submission_id = NEW.submission_id
          AND submission.tenant_id = NEW.tenant_id
          AND submission.event_id = NEW.event_id
          AND submission.record_scope = NEW.record_scope
          AND submission.record_owner_institution_id
            IS NEW.record_owner_institution_id
          AND submission.platform_system_scope
            IS NEW.platform_system_scope
      )
      BEGIN
        SELECT RAISE(
          ABORT,
          'transition scope does not match its submission'
        );
      END;
    `
   }),
  Object.freeze({
    version: 4,
    name: "add_versioned_event_identity_profiles",
    sql: `
      ALTER TABLE event_identities
        ADD COLUMN identity_profile TEXT NOT NULL
          DEFAULT 'legacy-unversioned-v0'
CHECK (identity_profile IN (
'legacy-unversioned-v0',
'uep-event-identity-jcs-v1'
));

ALTER TABLE event_submissions
ADD COLUMN identity_profile TEXT NOT NULL
DEFAULT 'legacy-unversioned-v0'
CHECK (identity_profile IN (
'legacy-unversioned-v0',
'uep-event-identity-jcs-v1'
));

DROP TRIGGER event_identities_protect_baseline;

CREATE TRIGGER event_identities_protect_baseline
BEFORE UPDATE ON event_identities
WHEN
NEW.tenant_id IS NOT OLD.tenant_id OR
NEW.event_id IS NOT OLD.event_id OR
NEW.record_scope IS NOT OLD.record_scope OR
NEW.record_owner_institution_id IS NOT OLD.record_owner_institution_id OR
NEW.platform_system_scope IS NOT OLD.platform_system_scope OR
NEW.canonical_content IS NOT OLD.canonical_content OR
NEW.identity_profile IS NOT OLD.identity_profile OR
NEW.first_submission_id IS NOT OLD.first_submission_id OR
(OLD.integrity_conflict_detected = 1 AND
NEW.integrity_conflict_detected = 0)
BEGIN
SELECT RAISE(ABORT, 'event identity baseline is immutable');
END;
`
}),
  Object.freeze({
    version: 5,
    name: "create_identity_and_institutional_authority",
    sql: "\nCREATE TABLE tenants (\n  tenant_id TEXT PRIMARY KEY,\n  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'closed')),\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n);\n\nCREATE TABLE institutions (\n  institution_id TEXT PRIMARY KEY,\n  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'closed')),\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n);\n\nCREATE TABLE tenant_institutions (\n  tenant_id TEXT NOT NULL,\n  institution_id TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'ended')),\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  PRIMARY KEY (tenant_id, institution_id),\n  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),\n  FOREIGN KEY (institution_id) REFERENCES institutions(institution_id)\n);\n\nCREATE TABLE actors (\n  actor_ref TEXT PRIMARY KEY,\n  actor_type TEXT NOT NULL CHECK (actor_type IN ('person', 'service')),\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'disabled')),\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n);\n\nCREATE TABLE actor_identities (\n  identity_ref TEXT PRIMARY KEY,\n  actor_ref TEXT NOT NULL,\n  issuer TEXT NOT NULL CHECK (length(trim(issuer)) > 0),\n  subject TEXT NOT NULL CHECK (length(trim(subject)) > 0),\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'disabled')),\n  created_at TEXT NOT NULL,\n  FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref),\n  UNIQUE (issuer, subject)\n);\n\nCREATE INDEX actor_identities_actor_idx\n  ON actor_identities(actor_ref);\n\nCREATE TABLE institution_memberships (\n  membership_ref TEXT PRIMARY KEY,\n  tenant_id TEXT NOT NULL,\n  institution_id TEXT NOT NULL,\n  actor_ref TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'ended')),\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  UNIQUE (tenant_id, institution_id, actor_ref),\n  FOREIGN KEY (tenant_id, institution_id)\n    REFERENCES tenant_institutions(tenant_id, institution_id),\n  FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref)\n);\n\nCREATE INDEX institution_memberships_actor_idx\n  ON institution_memberships(tenant_id, actor_ref, status);\n\nCREATE TABLE resource_ownership (\n  tenant_id TEXT NOT NULL,\n  resource_ref TEXT NOT NULL,\n  record_scope TEXT NOT NULL\n    CHECK (record_scope IN ('institution_scoped', 'platform_system_scoped')),\n  record_owner_institution_id TEXT,\n  platform_system_scope TEXT,\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'retired')),\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  PRIMARY KEY (tenant_id, resource_ref),\n  CHECK (\n    (record_scope = 'institution_scoped'\n      AND record_owner_institution_id IS NOT NULL\n      AND platform_system_scope IS NULL)\n    OR\n    (record_scope = 'platform_system_scoped'\n      AND record_owner_institution_id IS NULL\n      AND platform_system_scope IS NOT NULL\n      AND length(trim(platform_system_scope)) > 0)\n  ),\n  FOREIGN KEY (tenant_id, record_owner_institution_id)\n    REFERENCES tenant_institutions(tenant_id, institution_id)\n);\n\nCREATE INDEX resource_ownership_institution_idx\n  ON resource_ownership(tenant_id, record_owner_institution_id, status);\n"
  }),
  Object.freeze({
    version: 6,
    name: "create_tenant_platform_and_service_authority",
    sql: "\nCREATE TABLE tenant_memberships (\n  tenant_membership_ref TEXT PRIMARY KEY,\n  tenant_id TEXT NOT NULL,\n  actor_ref TEXT NOT NULL,\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),\n  valid_from TEXT NOT NULL,\n  valid_until TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  CHECK (valid_until IS NULL OR valid_until > valid_from),\n  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),\n  FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref)\n);\n\nCREATE INDEX tenant_memberships_actor_idx\n  ON tenant_memberships(tenant_id, actor_ref, status);\n\nINSERT INTO tenant_memberships (\n  tenant_membership_ref, tenant_id, actor_ref, status,\n  valid_from, valid_until, created_at, updated_at\n)\nSELECT\n  'tenant-membership-v5:' || m.tenant_id || ':' || m.actor_ref,\n  m.tenant_id,\n  m.actor_ref,\n  'active',\n  MIN(m.created_at),\n  NULL,\n  MIN(m.created_at),\n  MAX(m.updated_at)\nFROM institution_memberships m\nJOIN tenant_institutions ti\n  ON ti.tenant_id = m.tenant_id\n AND ti.institution_id = m.institution_id\nWHERE m.status = 'active'\n  AND ti.status = 'active'\nGROUP BY m.tenant_id, m.actor_ref;\n\nCREATE TABLE platform_system_authority_grants (\n  grant_ref TEXT PRIMARY KEY,\n  tenant_id TEXT NOT NULL,\n  actor_ref TEXT NOT NULL,\n  platform_system_scope TEXT NOT NULL\n    CHECK (length(trim(platform_system_scope)) > 0),\n  authority_ref TEXT NOT NULL\n    CHECK (length(trim(authority_ref)) > 0),\n  accountable_owner_ref TEXT NOT NULL\n    CHECK (length(trim(accountable_owner_ref)) > 0),\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),\n  valid_from TEXT NOT NULL,\n  valid_until TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  CHECK (valid_until IS NULL OR valid_until > valid_from),\n  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),\n  FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref)\n);\n\nCREATE INDEX platform_authority_actor_scope_idx\n  ON platform_system_authority_grants(\n    tenant_id, actor_ref, platform_system_scope, status\n  );\n\nCREATE TABLE platform_system_authority_actions (\n  grant_ref TEXT NOT NULL,\n  permitted_action TEXT NOT NULL\n    CHECK (length(trim(permitted_action)) > 0),\n  created_at TEXT NOT NULL,\n  PRIMARY KEY (grant_ref, permitted_action),\n  FOREIGN KEY (grant_ref)\n    REFERENCES platform_system_authority_grants(grant_ref)\n);\n\nCREATE TABLE service_principals (\n  service_principal_ref TEXT PRIMARY KEY,\n  tenant_id TEXT NOT NULL,\n  actor_ref TEXT NOT NULL,\n  accountable_owner_ref TEXT NOT NULL\n    CHECK (length(trim(accountable_owner_ref)) > 0),\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),\n  valid_from TEXT NOT NULL,\n  valid_until TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  CHECK (valid_until IS NULL OR valid_until > valid_from),\n  UNIQUE (service_principal_ref, tenant_id),\n  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),\n  FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref)\n);\n\nCREATE INDEX service_principals_actor_idx\n  ON service_principals(tenant_id, actor_ref, status);\n\nCREATE TRIGGER service_principals_actor_type_insert\nBEFORE INSERT ON service_principals\nFOR EACH ROW\nWHEN NOT EXISTS (\n  SELECT 1 FROM actors\n  WHERE actor_ref = NEW.actor_ref AND actor_type = 'service'\n)\nBEGIN\n  SELECT RAISE(ABORT, 'service principal must reference a service actor');\nEND;\n\nCREATE TRIGGER service_principals_actor_type_update\nBEFORE UPDATE OF actor_ref ON service_principals\nFOR EACH ROW\nWHEN NOT EXISTS (\n  SELECT 1 FROM actors\n  WHERE actor_ref = NEW.actor_ref AND actor_type = 'service'\n)\nBEGIN\n  SELECT RAISE(ABORT, 'service principal must reference a service actor');\nEND;\n\nCREATE TABLE service_authority_grants (\n  grant_ref TEXT PRIMARY KEY,\n  service_principal_ref TEXT NOT NULL,\n  tenant_id TEXT NOT NULL,\n  authority_scope_type TEXT NOT NULL\n    CHECK (authority_scope_type IN ('institution', 'platform_system')),\n  institution_id TEXT,\n  platform_system_scope TEXT,\n  authority_ref TEXT NOT NULL\n    CHECK (length(trim(authority_ref)) > 0),\n  accountable_owner_ref TEXT NOT NULL\n    CHECK (length(trim(accountable_owner_ref)) > 0),\n  status TEXT NOT NULL DEFAULT 'active'\n    CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),\n  valid_from TEXT NOT NULL,\n  valid_until TEXT,\n  created_at TEXT NOT NULL,\n  updated_at TEXT NOT NULL,\n  CHECK (valid_until IS NULL OR valid_until > valid_from),\n  CHECK (\n    (authority_scope_type = 'institution'\n      AND institution_id IS NOT NULL\n      AND platform_system_scope IS NULL)\n    OR\n    (authority_scope_type = 'platform_system'\n      AND institution_id IS NULL\n      AND platform_system_scope IS NOT NULL\n      AND length(trim(platform_system_scope)) > 0)\n  ),\n  FOREIGN KEY (service_principal_ref, tenant_id)\n    REFERENCES service_principals(service_principal_ref, tenant_id),\n  FOREIGN KEY (tenant_id, institution_id)\n    REFERENCES tenant_institutions(tenant_id, institution_id)\n);\n\nCREATE INDEX service_authority_scope_idx\n  ON service_authority_grants(\n    tenant_id, service_principal_ref, authority_scope_type, status\n  );\n\nCREATE TABLE service_authority_actions (\n  grant_ref TEXT NOT NULL,\n  permitted_action TEXT NOT NULL\n    CHECK (length(trim(permitted_action)) > 0),\n  created_at TEXT NOT NULL,\n  PRIMARY KEY (grant_ref, permitted_action),\n  FOREIGN KEY (grant_ref)\n    REFERENCES service_authority_grants(grant_ref)\n);\n"
  }),

  Object.freeze({
    version: 7,
    name: "create_tenant_authority_revision_tracking",
    sql: `
      CREATE TABLE tenant_authority_revisions (
        tenant_id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL DEFAULT 1
          CHECK (revision >= 1),
        updated_at TEXT NOT NULL,
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
      );

      INSERT INTO tenant_authority_revisions (
        tenant_id, revision, updated_at
      )
      SELECT tenant_id, 1, updated_at
      FROM tenants;

      CREATE TRIGGER tenant_authority_revision_insert
      AFTER INSERT ON tenants
      BEGIN
        INSERT INTO tenant_authority_revisions (
          tenant_id, revision, updated_at
        ) VALUES (
          NEW.tenant_id, 1, NEW.updated_at
        );
      END;

      CREATE TRIGGER tenant_authority_revision_no_delete
      BEFORE DELETE ON tenant_authority_revisions
      BEGIN
        SELECT RAISE(ABORT, 'authority revision records cannot be deleted');
      END;

      CREATE TRIGGER tenant_authority_revision_monotonic
      BEFORE UPDATE ON tenant_authority_revisions
      WHEN
        NEW.tenant_id IS NOT OLD.tenant_id
        OR NEW.revision <= OLD.revision
      BEGIN
        SELECT RAISE(ABORT, 'authority revisions must increase monotonically');
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_update
      AFTER UPDATE ON tenants
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_delete
      AFTER DELETE ON tenants
      BEGIN
        DELETE FROM tenant_authority_revisions
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_institutions_insert
      AFTER INSERT ON tenant_institutions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_institutions_update
      AFTER UPDATE ON tenant_institutions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id <> NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_institutions_delete
      AFTER DELETE ON tenant_institutions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_memberships_insert
      AFTER INSERT ON tenant_memberships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_memberships_update
      AFTER UPDATE ON tenant_memberships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id <> NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_memberships_delete
      AFTER DELETE ON tenant_memberships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_institution_memberships_insert
      AFTER INSERT ON institution_memberships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_institution_memberships_update
      AFTER UPDATE ON institution_memberships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id <> NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_institution_memberships_delete
      AFTER DELETE ON institution_memberships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_resource_ownership_insert
      AFTER INSERT ON resource_ownership
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_resource_ownership_update
      AFTER UPDATE ON resource_ownership
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id <> NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_resource_ownership_delete
      AFTER DELETE ON resource_ownership
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_platform_grants_insert
      AFTER INSERT ON platform_system_authority_grants
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_platform_grants_update
      AFTER UPDATE ON platform_system_authority_grants
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id <> NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_platform_grants_delete
      AFTER DELETE ON platform_system_authority_grants
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_platform_actions_insert
      AFTER INSERT ON platform_system_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;

      CREATE TRIGGER tenant_authority_revision_platform_actions_update
      AFTER UPDATE ON platform_system_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;

      CREATE TRIGGER tenant_authority_revision_platform_actions_delete
      AFTER DELETE ON platform_system_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = OLD.grant_ref
        );
      END;

      CREATE TRIGGER tenant_authority_revision_service_principals_insert
      AFTER INSERT ON service_principals
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_service_principals_update
      AFTER UPDATE ON service_principals
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id <> NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_service_principals_delete
      AFTER DELETE ON service_principals
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_service_grants_insert
      AFTER INSERT ON service_authority_grants
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_service_grants_update
      AFTER UPDATE ON service_authority_grants
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id <> NEW.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_service_grants_delete
      AFTER DELETE ON service_authority_grants
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.updated_at
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER tenant_authority_revision_service_actions_insert
      AFTER INSERT ON service_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;

      CREATE TRIGGER tenant_authority_revision_service_actions_update
      AFTER UPDATE ON service_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;

      CREATE TRIGGER tenant_authority_revision_service_actions_delete
      AFTER DELETE ON service_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = OLD.grant_ref
        );
      END;
    `
  }),
    Object.freeze({
    version: 8,
    name: "harden_tenant_authority_revision_invalidation",
    sql: `
      -- Tenant and institution identifiers are stable authority boundaries.
      CREATE TRIGGER tenant_authority_revision_tenant_id_immutable
      BEFORE UPDATE OF tenant_id ON tenants
      WHEN NEW.tenant_id IS NOT OLD.tenant_id
      BEGIN
        SELECT RAISE(ABORT, 'tenant identifiers are immutable');
      END;

      CREATE TRIGGER tenant_authority_revision_tenant_no_delete
      BEFORE DELETE ON tenants
      BEGIN
        SELECT RAISE(ABORT, 'tenants must be closed, not physically deleted');
      END;

      DROP TRIGGER tenant_authority_revision_tenant_delete;
      DROP TRIGGER tenant_authority_revision_tenant_update;

      CREATE TRIGGER tenant_authority_revision_tenant_status_update
      AFTER UPDATE OF status ON tenants
      WHEN NEW.status IS NOT OLD.status
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id = NEW.tenant_id;
      END;

      -- Every revision mutation must be exactly one step forward.
      DROP TRIGGER tenant_authority_revision_monotonic;

      CREATE TRIGGER tenant_authority_revision_monotonic
      BEFORE UPDATE ON tenant_authority_revisions
      WHEN
        NEW.tenant_id IS NOT OLD.tenant_id
        OR NEW.revision <> OLD.revision + 1
      BEGIN
        SELECT RAISE(ABORT, 'authority revisions must increase by exactly one');
      END;

      -- Institution identifiers are stable; status changes affect every
      -- tenant linked to the institution.
      CREATE TRIGGER tenant_authority_revision_institution_id_immutable
      BEFORE UPDATE OF institution_id ON institutions
      WHEN NEW.institution_id IS NOT OLD.institution_id
      BEGIN
        SELECT RAISE(ABORT, 'institution identifiers are immutable');
      END;

      CREATE TRIGGER tenant_authority_revision_institution_status_update
      AFTER UPDATE OF status ON institutions
      WHEN NEW.status IS NOT OLD.status
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id IN (
          SELECT tenant_id
          FROM tenant_institutions
          WHERE institution_id = NEW.institution_id
        );
      END;

      -- Actor identifiers are stable authority references.
      CREATE TRIGGER tenant_authority_revision_actor_ref_immutable
      BEFORE UPDATE OF actor_ref ON actors
      WHEN NEW.actor_ref IS NOT OLD.actor_ref
      BEGIN
        SELECT RAISE(ABORT, 'actor references are immutable');
      END;

      -- A service actor cannot become a person while service-principal
      -- authority records still depend on it.
      CREATE TRIGGER tenant_authority_revision_actor_type_guard
      BEFORE UPDATE OF actor_type ON actors
      WHEN
        NEW.actor_type IS NOT OLD.actor_type
        AND EXISTS (
          SELECT 1
          FROM service_principals
          WHERE actor_ref = OLD.actor_ref
        )
      BEGIN
        SELECT RAISE(ABORT, 'actor type cannot change while service principals exist');
      END;

      -- Actor status/type changes invalidate all tenants that rely on
      -- the actor through any supported authority relationship.
      CREATE TRIGGER tenant_authority_revision_actor_update
      AFTER UPDATE OF status, actor_type ON actors
      WHEN
        NEW.status IS NOT OLD.status
        OR NEW.actor_type IS NOT OLD.actor_type
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.updated_at
        WHERE tenant_id IN (
          SELECT tenant_id
          FROM tenant_memberships
          WHERE actor_ref = NEW.actor_ref

          UNION

          SELECT tenant_id
          FROM institution_memberships
          WHERE actor_ref = NEW.actor_ref

          UNION

          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE actor_ref = NEW.actor_ref

          UNION

          SELECT tenant_id
          FROM service_principals
          WHERE actor_ref = NEW.actor_ref
        );
      END;

      -- External identity insert/delete/status/subject/issuer changes
      -- invalidate every tenant depending on either affected actor.
      CREATE TRIGGER tenant_authority_revision_actor_identity_insert
      AFTER INSERT ON actor_identities
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id IN (
          SELECT tenant_id FROM tenant_memberships
          WHERE actor_ref = NEW.actor_ref

          UNION

          SELECT tenant_id FROM institution_memberships
          WHERE actor_ref = NEW.actor_ref

          UNION

          SELECT tenant_id FROM platform_system_authority_grants
          WHERE actor_ref = NEW.actor_ref

          UNION

          SELECT tenant_id FROM service_principals
          WHERE actor_ref = NEW.actor_ref
        );
      END;

      CREATE TRIGGER tenant_authority_revision_actor_identity_update
      AFTER UPDATE ON actor_identities
      WHEN
        NEW.actor_ref IS NOT OLD.actor_ref
        OR NEW.issuer IS NOT OLD.issuer
        OR NEW.subject IS NOT OLD.subject
        OR NEW.status IS NOT OLD.status
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id IN (
          SELECT tenant_id FROM tenant_memberships
          WHERE actor_ref IN (OLD.actor_ref, NEW.actor_ref)

          UNION

          SELECT tenant_id FROM institution_memberships
          WHERE actor_ref IN (OLD.actor_ref, NEW.actor_ref)

          UNION

          SELECT tenant_id FROM platform_system_authority_grants
          WHERE actor_ref IN (OLD.actor_ref, NEW.actor_ref)

          UNION

          SELECT tenant_id FROM service_principals
          WHERE actor_ref IN (OLD.actor_ref, NEW.actor_ref)
        );
      END;

      CREATE TRIGGER tenant_authority_revision_actor_identity_delete
      AFTER DELETE ON actor_identities
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id IN (
          SELECT tenant_id FROM tenant_memberships
          WHERE actor_ref = OLD.actor_ref

          UNION

          SELECT tenant_id FROM institution_memberships
          WHERE actor_ref = OLD.actor_ref

          UNION

          SELECT tenant_id FROM platform_system_authority_grants
          WHERE actor_ref = OLD.actor_ref

          UNION

          SELECT tenant_id FROM service_principals
          WHERE actor_ref = OLD.actor_ref
        );
      END;

      -- An action update can move an action between grants. Invalidate
      -- both grant owners, but only once if both grants belong to one tenant.
      DROP TRIGGER tenant_authority_revision_platform_actions_update;

      CREATE TRIGGER tenant_authority_revision_platform_actions_update
      AFTER UPDATE ON platform_system_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = OLD.grant_ref
        )
        AND OLD.grant_ref <> NEW.grant_ref
        AND tenant_id <> (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;

      DROP TRIGGER tenant_authority_revision_service_actions_update;

      CREATE TRIGGER tenant_authority_revision_service_actions_update
      AFTER UPDATE ON service_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = NEW.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = OLD.created_at
        WHERE tenant_id = (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = OLD.grant_ref
        )
        AND OLD.grant_ref <> NEW.grant_ref
        AND tenant_id <> (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;
    `

  }),
  Object.freeze({
    version: 9,
    name: "use_mutation_time_for_authority_action_revisions",
    sql: `
      -- Authority revision timestamps represent mutation time, not action creation time.
      DROP TRIGGER tenant_authority_revision_platform_actions_update;

      CREATE TRIGGER tenant_authority_revision_platform_actions_update
      AFTER UPDATE ON platform_system_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = OLD.grant_ref
        )
        AND OLD.grant_ref <> NEW.grant_ref
        AND tenant_id <> (
          SELECT tenant_id
          FROM platform_system_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;

      DROP TRIGGER tenant_authority_revision_service_actions_update;

      CREATE TRIGGER tenant_authority_revision_service_actions_update
      AFTER UPDATE ON service_authority_actions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = OLD.grant_ref
        )
        AND OLD.grant_ref <> NEW.grant_ref
        AND tenant_id <> (
          SELECT tenant_id
          FROM service_authority_grants
          WHERE grant_ref = NEW.grant_ref
        );
      END;
    `
  })
  ,Object.freeze({
  version: 10,
  name: "avoid_duplicate_authority_revision_on_action_reassignment",
  sql: `
    DROP TRIGGER tenant_authority_revision_platform_actions_update;

    CREATE TRIGGER tenant_authority_revision_platform_actions_update
    AFTER UPDATE ON platform_system_authority_actions
    BEGIN
      UPDATE tenant_authority_revisions
      SET revision = revision + 1,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE tenant_id = (
        SELECT tenant_id
        FROM platform_system_authority_grants
        WHERE grant_ref = NEW.grant_ref
      );

      UPDATE tenant_authority_revisions
      SET revision = revision + 1,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE tenant_id = (
        SELECT tenant_id
        FROM platform_system_authority_grants
        WHERE grant_ref = OLD.grant_ref
      )
      AND (
        SELECT tenant_id
        FROM platform_system_authority_grants
        WHERE grant_ref = OLD.grant_ref
      ) IS NOT (
        SELECT tenant_id
        FROM platform_system_authority_grants
        WHERE grant_ref = NEW.grant_ref
      );
    END;

    DROP TRIGGER tenant_authority_revision_service_actions_update;

    CREATE TRIGGER tenant_authority_revision_service_actions_update
    AFTER UPDATE ON service_authority_actions
    BEGIN
      UPDATE tenant_authority_revisions
      SET revision = revision + 1,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE tenant_id = (
        SELECT tenant_id
        FROM service_authority_grants
        WHERE grant_ref = NEW.grant_ref
      );

      UPDATE tenant_authority_revisions
      SET revision = revision + 1,
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE tenant_id = (
        SELECT tenant_id
        FROM service_authority_grants
        WHERE grant_ref = OLD.grant_ref
      )
      AND (
        SELECT tenant_id
        FROM service_authority_grants
        WHERE grant_ref = OLD.grant_ref
      ) IS NOT (
        SELECT tenant_id
        FROM service_authority_grants
        WHERE grant_ref = NEW.grant_ref
      );
    END;
  `
})

  ,
  Object.freeze({
    version: 11,
    name: "create_scoped_authorization_persistence",
    sql: `
      CREATE TABLE authorization_permissions (
        permission_key TEXT PRIMARY KEY,
        resource_type TEXT NOT NULL CHECK (length(trim(resource_type)) > 0),
        action TEXT NOT NULL CHECK (length(trim(action)) > 0),
        description TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (resource_type, action)
      );

      CREATE TABLE authorization_roles (
        role_ref TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        role_key TEXT NOT NULL CHECK (length(trim(role_key)) > 0),
        display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
        description TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'retired')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        UNIQUE (role_ref, tenant_id, scope_type, institution_id, platform_system_scope),
        UNIQUE (tenant_id, scope_type, institution_id, platform_system_scope, role_key),
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id)
      );

      CREATE INDEX authorization_roles_scope_status_idx
        ON authorization_roles(tenant_id, scope_type, institution_id, platform_system_scope, status);

      CREATE TABLE authorization_role_permissions (
        role_ref TEXT NOT NULL,
        permission_key TEXT NOT NULL,
        created_at TEXT NOT NULL,
        created_by_actor_ref TEXT NOT NULL,
        PRIMARY KEY (role_ref, permission_key),
        FOREIGN KEY (role_ref) REFERENCES authorization_roles(role_ref),
        FOREIGN KEY (permission_key) REFERENCES authorization_permissions(permission_key),
        FOREIGN KEY (created_by_actor_ref) REFERENCES actors(actor_ref)
      );

      CREATE TABLE authorization_role_assignments (
        assignment_ref TEXT PRIMARY KEY,
        role_ref TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        actor_ref TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),
        valid_from TEXT NOT NULL,
        valid_until TEXT,
        granted_by_actor_ref TEXT NOT NULL,
        authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
        reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (valid_until IS NULL OR valid_until > valid_from),
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        FOREIGN KEY (role_ref) REFERENCES authorization_roles(role_ref),
        FOREIGN KEY (role_ref, tenant_id, scope_type, institution_id, platform_system_scope)
          REFERENCES authorization_roles(role_ref, tenant_id, scope_type, institution_id, platform_system_scope),
        FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (granted_by_actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id)
      );

      CREATE TRIGGER authorization_role_assignments_scope_insert
      BEFORE INSERT ON authorization_role_assignments
      WHEN NOT EXISTS (
        SELECT 1 FROM authorization_roles AS role
        WHERE role.role_ref = NEW.role_ref
          AND role.tenant_id = NEW.tenant_id
          AND role.scope_type = NEW.scope_type
          AND role.institution_id IS NEW.institution_id
          AND role.platform_system_scope IS NEW.platform_system_scope
      )
      BEGIN
        SELECT RAISE(ABORT, 'role assignment scope does not match role scope');
      END;

      CREATE TRIGGER authorization_role_assignments_scope_update
      BEFORE UPDATE OF role_ref, tenant_id, scope_type, institution_id, platform_system_scope ON authorization_role_assignments
      WHEN NOT EXISTS (
        SELECT 1 FROM authorization_roles AS role
        WHERE role.role_ref = NEW.role_ref
          AND role.tenant_id = NEW.tenant_id
          AND role.scope_type = NEW.scope_type
          AND role.institution_id IS NEW.institution_id
          AND role.platform_system_scope IS NEW.platform_system_scope
      )
      BEGIN
        SELECT RAISE(ABORT, 'role assignment scope does not match role scope');
      END;

      CREATE INDEX authorization_role_assignments_actor_idx
        ON authorization_role_assignments(tenant_id, actor_ref, status, valid_from, valid_until);

      CREATE TABLE authorization_permission_assignments (
        assignment_ref TEXT PRIMARY KEY,
        permission_key TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        actor_ref TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        resource_ref TEXT,
        purpose TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),
        valid_from TEXT NOT NULL,
        valid_until TEXT,
        granted_by_actor_ref TEXT NOT NULL,
        authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
        reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (valid_until IS NULL OR valid_until > valid_from),
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        FOREIGN KEY (permission_key) REFERENCES authorization_permissions(permission_key),
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
        FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (granted_by_actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id)
      );

      CREATE INDEX authorization_permission_assignments_actor_idx
        ON authorization_permission_assignments(tenant_id, actor_ref, status, valid_from, valid_until);

      CREATE TABLE authorization_relationships (
        relationship_ref TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        subject_actor_ref TEXT NOT NULL,
        object_type TEXT NOT NULL CHECK (length(trim(object_type)) > 0),
        object_ref TEXT NOT NULL CHECK (length(trim(object_ref)) > 0),
        relationship_type TEXT NOT NULL CHECK (length(trim(relationship_type)) > 0),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),
        valid_from TEXT NOT NULL,
        valid_until TEXT,
        authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
        provenance_ref TEXT NOT NULL CHECK (length(trim(provenance_ref)) > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (valid_until IS NULL OR valid_until > valid_from),
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
        FOREIGN KEY (subject_actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id)
      );

      CREATE INDEX authorization_relationships_subject_idx
        ON authorization_relationships(tenant_id, subject_actor_ref, relationship_type, status, valid_from, valid_until);

      CREATE INDEX authorization_relationships_object_idx
        ON authorization_relationships(tenant_id, object_type, object_ref, relationship_type, status);

      CREATE TABLE authorization_restrictions (
        restriction_ref TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        subject_actor_ref TEXT,
        resource_type TEXT,
        resource_ref TEXT,
        action TEXT,
        effect TEXT NOT NULL CHECK (effect IN ('deny', 'obligation')),
        restriction_key TEXT NOT NULL CHECK (length(trim(restriction_key)) > 0),
        obligation_json TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),
        valid_from TEXT NOT NULL,
        valid_until TEXT,
        authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
        provenance_ref TEXT NOT NULL CHECK (length(trim(provenance_ref)) > 0),
        reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (valid_until IS NULL OR valid_until > valid_from),
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        CHECK (
          (effect = 'deny' AND obligation_json IS NULL)
          OR
          (effect = 'obligation' AND obligation_json IS NOT NULL AND json_valid(obligation_json))
        ),
        CHECK (resource_ref IS NULL OR resource_type IS NOT NULL),
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
        FOREIGN KEY (subject_actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id)
      );

      CREATE INDEX authorization_restrictions_scope_idx
        ON authorization_restrictions(tenant_id, scope_type, institution_id, platform_system_scope, status, valid_from, valid_until);

      CREATE TABLE authorization_delegations (
        delegation_ref TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        delegator_actor_ref TEXT NOT NULL,
        delegate_actor_ref TEXT NOT NULL,
        action TEXT NOT NULL CHECK (length(trim(action)) > 0),
        resource_type TEXT NOT NULL CHECK (length(trim(resource_type)) > 0),
        resource_ref TEXT,
        purpose TEXT NOT NULL CHECK (length(trim(purpose)) > 0),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked', 'expired')),
        valid_from TEXT NOT NULL,
        valid_until TEXT NOT NULL,
        re_delegation_allowed INTEGER NOT NULL DEFAULT 0 CHECK (re_delegation_allowed IN (0, 1)),
        authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
        provenance_ref TEXT NOT NULL CHECK (length(trim(provenance_ref)) > 0),
        reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (delegator_actor_ref <> delegate_actor_ref),
        CHECK (valid_until > valid_from),
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
        FOREIGN KEY (delegator_actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (delegate_actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id)
      );

      CREATE INDEX authorization_delegations_delegate_idx
        ON authorization_delegations(tenant_id, delegate_actor_ref, status, valid_from, valid_until);

      CREATE TABLE authorization_policy_sets (
        policy_set_ref TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        policy_key TEXT NOT NULL CHECK (length(trim(policy_key)) > 0),
        display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'retired')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        UNIQUE (policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope),
        UNIQUE (tenant_id, scope_type, institution_id, platform_system_scope, policy_key),
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id)
      );

      CREATE TABLE authorization_policy_versions (
        policy_version_ref TEXT PRIMARY KEY,
        policy_set_ref TEXT NOT NULL,
        version_number INTEGER NOT NULL CHECK (version_number >= 1),
        policy_document_json TEXT NOT NULL CHECK (json_valid(policy_document_json)),
        content_digest TEXT NOT NULL CHECK (length(trim(content_digest)) > 0),
        created_by_actor_ref TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (policy_set_ref, version_number),
        UNIQUE (policy_version_ref, policy_set_ref),
        FOREIGN KEY (policy_set_ref) REFERENCES authorization_policy_sets(policy_set_ref),
        FOREIGN KEY (created_by_actor_ref) REFERENCES actors(actor_ref)
      );

      CREATE TRIGGER authorization_policy_versions_no_update
      BEFORE UPDATE ON authorization_policy_versions
      BEGIN
        SELECT RAISE(ABORT, 'authorization policy versions are immutable');
      END;

      CREATE TRIGGER authorization_policy_versions_no_delete
      BEFORE DELETE ON authorization_policy_versions
      BEGIN
        SELECT RAISE(ABORT, 'authorization policy versions cannot be deleted');
      END;

      CREATE TABLE authorization_policy_approvals (
        approval_ref TEXT PRIMARY KEY,
        policy_version_ref TEXT NOT NULL,
        reviewer_actor_ref TEXT NOT NULL,
        decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
        authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
        reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
        decided_at TEXT NOT NULL,
        provenance_ref TEXT NOT NULL CHECK (length(trim(provenance_ref)) > 0),
        FOREIGN KEY (policy_version_ref) REFERENCES authorization_policy_versions(policy_version_ref),
        FOREIGN KEY (reviewer_actor_ref) REFERENCES actors(actor_ref)
      );

      CREATE TRIGGER authorization_policy_approvals_no_update
      BEFORE UPDATE ON authorization_policy_approvals
      BEGIN
        SELECT RAISE(ABORT, 'policy approval records are append-only');
      END;

      CREATE TRIGGER authorization_policy_approvals_no_delete
      BEFORE DELETE ON authorization_policy_approvals
      BEGIN
        SELECT RAISE(ABORT, 'policy approval records cannot be deleted');
      END;

      CREATE TABLE authorization_policy_references (
        policy_version_ref TEXT NOT NULL,
        reference_type TEXT NOT NULL CHECK (length(trim(reference_type)) > 0),
        reference_ref TEXT NOT NULL CHECK (length(trim(reference_ref)) > 0),
        created_at TEXT NOT NULL,
        PRIMARY KEY (policy_version_ref, reference_type, reference_ref),
        FOREIGN KEY (policy_version_ref) REFERENCES authorization_policy_versions(policy_version_ref)
      );

      CREATE TRIGGER authorization_policy_references_no_update
      BEFORE UPDATE ON authorization_policy_references
      BEGIN
        SELECT RAISE(ABORT, 'policy references are immutable');
      END;

      CREATE TRIGGER authorization_policy_references_no_delete
      BEFORE DELETE ON authorization_policy_references
      BEGIN
        SELECT RAISE(ABORT, 'policy references cannot be deleted');
      END;

      CREATE TABLE authorization_decisions (
        decision_ref TEXT PRIMARY KEY,
        request_ref TEXT NOT NULL CHECK (length(trim(request_ref)) > 0),
        tenant_id TEXT NOT NULL,
        scope_type TEXT NOT NULL CHECK (scope_type IN ('institution', 'platform_system')),
        institution_id TEXT,
        platform_system_scope TEXT,
        actor_ref TEXT NOT NULL,
        action TEXT NOT NULL CHECK (length(trim(action)) > 0),
        resource_type TEXT NOT NULL CHECK (length(trim(resource_type)) > 0),
        resource_ref TEXT NOT NULL CHECK (length(trim(resource_ref)) > 0),
        outcome TEXT NOT NULL CHECK (outcome IN ('PERMIT', 'DENY', 'STEP_UP_REQUIRED', 'INDETERMINATE')),
        policy_version_ref TEXT,
        enforcement_point TEXT NOT NULL CHECK (length(trim(enforcement_point)) > 0),
        reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) > 0),
        evaluated_at TEXT NOT NULL,
        valid_until TEXT,
        correlation_ref TEXT,
        CHECK (valid_until IS NULL OR valid_until > evaluated_at),
        CHECK (
          (scope_type = 'institution' AND institution_id IS NOT NULL AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system' AND institution_id IS NULL AND platform_system_scope IS NOT NULL AND length(trim(platform_system_scope)) > 0)
        ),
        FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id),
        FOREIGN KEY (tenant_id, institution_id) REFERENCES tenant_institutions(tenant_id, institution_id),
        FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref),
        FOREIGN KEY (policy_version_ref) REFERENCES authorization_policy_versions(policy_version_ref)
      );

      CREATE INDEX authorization_decisions_actor_time_idx
        ON authorization_decisions(tenant_id, actor_ref, evaluated_at);

      CREATE INDEX authorization_decisions_resource_time_idx
        ON authorization_decisions(tenant_id, resource_type, resource_ref, evaluated_at);

      CREATE TRIGGER authorization_decisions_no_update
      BEFORE UPDATE ON authorization_decisions
      BEGIN
        SELECT RAISE(ABORT, 'authorization decision evidence is immutable');
      END;

      CREATE TRIGGER authorization_decisions_no_delete
      BEFORE DELETE ON authorization_decisions
      BEGIN
        SELECT RAISE(ABORT, 'authorization decision evidence cannot be deleted');
      END;

      CREATE TABLE authorization_decision_evidence_refs (
        decision_ref TEXT NOT NULL,
        evidence_kind TEXT NOT NULL CHECK (length(trim(evidence_kind)) > 0),
        evidence_ref TEXT NOT NULL CHECK (length(trim(evidence_ref)) > 0),
        source_ref TEXT NOT NULL CHECK (length(trim(source_ref)) > 0),
        observed_at TEXT NOT NULL,
        valid_until TEXT,
        PRIMARY KEY (decision_ref, evidence_kind, evidence_ref),
        CHECK (valid_until IS NULL OR valid_until > observed_at),
        FOREIGN KEY (decision_ref) REFERENCES authorization_decisions(decision_ref)
      );

      CREATE TRIGGER authorization_decision_evidence_no_update
      BEFORE UPDATE ON authorization_decision_evidence_refs
      BEGIN
        SELECT RAISE(ABORT, 'decision evidence references are immutable');
      END;

      CREATE TRIGGER authorization_decision_evidence_no_delete
      BEFORE DELETE ON authorization_decision_evidence_refs
      BEGIN
        SELECT RAISE(ABORT, 'decision evidence references cannot be deleted');
      END;
    `
  }),
  Object.freeze({
    version: 12,
    name: "harden_authorization_scope_and_revision_integrity",
    sql: `
      CREATE TRIGGER authorization_decisions_policy_scope_insert
      BEFORE INSERT ON authorization_decisions
      WHEN NEW.policy_version_ref IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM authorization_policy_versions AS version
          JOIN authorization_policy_sets AS policy_set
            ON policy_set.policy_set_ref = version.policy_set_ref
          WHERE version.policy_version_ref = NEW.policy_version_ref
            AND policy_set.tenant_id = NEW.tenant_id
            AND policy_set.scope_type = NEW.scope_type
            AND policy_set.institution_id IS NEW.institution_id
            AND policy_set.platform_system_scope IS NEW.platform_system_scope
        )
      BEGIN
        SELECT RAISE(
          ABORT,
          'decision policy version does not match tenant and scope'
        );
      END;

      CREATE TABLE authorization_policy_publication_events (
        publication_event_ref TEXT PRIMARY KEY,
        policy_set_ref TEXT NOT NULL,
        policy_version_ref TEXT NOT NULL,
        event_type TEXT NOT NULL
          CHECK (event_type IN ('published', 'suspended', 'retired')),
        actor_ref TEXT NOT NULL,
        authority_ref TEXT NOT NULL
          CHECK (length(trim(authority_ref)) > 0),
        provenance_ref TEXT NOT NULL
          CHECK (length(trim(provenance_ref)) > 0),
        reason TEXT NOT NULL
          CHECK (length(trim(reason)) > 0),
        occurred_at TEXT NOT NULL,
        FOREIGN KEY (policy_version_ref, policy_set_ref)
          REFERENCES authorization_policy_versions(
            policy_version_ref,
            policy_set_ref
          ),
        FOREIGN KEY (actor_ref) REFERENCES actors(actor_ref)
      );

      CREATE INDEX authorization_policy_publication_events_set_time_idx
        ON authorization_policy_publication_events(
          policy_set_ref,
          occurred_at
        );

      CREATE TRIGGER authorization_policy_publication_event_status_insert
      BEFORE INSERT ON authorization_policy_publication_events
      WHEN NOT EXISTS (
        SELECT 1
        FROM authorization_policy_sets AS policy_set
        WHERE policy_set.policy_set_ref = NEW.policy_set_ref
          AND (
            (NEW.event_type = 'published' AND policy_set.status = 'active')
            OR
            (NEW.event_type = 'suspended' AND policy_set.status = 'suspended')
            OR
            (NEW.event_type = 'retired' AND policy_set.status = 'retired')
          )
      )
      BEGIN
        SELECT RAISE(
          ABORT,
          'publication event does not match policy set status'
        );
      END;

      CREATE TRIGGER authorization_policy_publication_events_no_update
      BEFORE UPDATE ON authorization_policy_publication_events
      BEGIN
        SELECT RAISE(
          ABORT,
          'policy publication events are immutable'
        );
      END;

      CREATE TRIGGER authorization_policy_publication_events_no_delete
      BEFORE DELETE ON authorization_policy_publication_events
      BEGIN
        SELECT RAISE(
          ABORT,
          'policy publication events cannot be deleted'
        );
      END;

      CREATE TRIGGER authorization_revision_roles_insert
      AFTER INSERT ON authorization_roles
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_roles_update
      AFTER UPDATE ON authorization_roles
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id IS NOT NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_roles_delete
      AFTER DELETE ON authorization_roles
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_role_assignments_insert
      AFTER INSERT ON authorization_role_assignments
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_role_assignments_update
      AFTER UPDATE ON authorization_role_assignments
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id IS NOT NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_role_assignments_delete
      AFTER DELETE ON authorization_role_assignments
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_permission_assignments_insert
      AFTER INSERT ON authorization_permission_assignments
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_permission_assignments_update
      AFTER UPDATE ON authorization_permission_assignments
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id IS NOT NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_permission_assignments_delete
      AFTER DELETE ON authorization_permission_assignments
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_relationships_insert
      AFTER INSERT ON authorization_relationships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_relationships_update
      AFTER UPDATE ON authorization_relationships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id IS NOT NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_relationships_delete
      AFTER DELETE ON authorization_relationships
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_restrictions_insert
      AFTER INSERT ON authorization_restrictions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_restrictions_update
      AFTER UPDATE ON authorization_restrictions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id IS NOT NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_restrictions_delete
      AFTER DELETE ON authorization_restrictions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_delegations_insert
      AFTER INSERT ON authorization_delegations
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_delegations_update
      AFTER UPDATE ON authorization_delegations
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id IS NOT NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_delegations_delete
      AFTER DELETE ON authorization_delegations
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_policy_sets_insert
      AFTER INSERT ON authorization_policy_sets
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_policy_sets_update
      AFTER UPDATE ON authorization_policy_sets
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;

        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id
          AND OLD.tenant_id IS NOT NEW.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_policy_sets_delete
      AFTER DELETE ON authorization_policy_sets
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = OLD.tenant_id;
      END;

      CREATE TRIGGER authorization_revision_role_permissions_insert
      AFTER INSERT ON authorization_role_permissions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM authorization_roles
          WHERE role_ref = NEW.role_ref
        );
      END;

      CREATE TRIGGER authorization_revision_role_permissions_update
      AFTER UPDATE ON authorization_role_permissions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id IN (
          SELECT tenant_id
          FROM authorization_roles
          WHERE role_ref IN (OLD.role_ref, NEW.role_ref)
        );
      END;

      CREATE TRIGGER authorization_revision_role_permissions_delete
      AFTER DELETE ON authorization_role_permissions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM authorization_roles
          WHERE role_ref = OLD.role_ref
        );
      END;

      CREATE TRIGGER authorization_revision_policy_versions_insert
      AFTER INSERT ON authorization_policy_versions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM authorization_policy_sets
          WHERE policy_set_ref = NEW.policy_set_ref
        );
      END;

      CREATE TRIGGER authorization_revision_policy_approvals_insert
      AFTER INSERT ON authorization_policy_approvals
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT policy_set.tenant_id
          FROM authorization_policy_versions AS version
          JOIN authorization_policy_sets AS policy_set
            ON policy_set.policy_set_ref = version.policy_set_ref
          WHERE version.policy_version_ref = NEW.policy_version_ref
        );
      END;

      CREATE TRIGGER authorization_revision_policy_references_insert
      AFTER INSERT ON authorization_policy_references
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT policy_set.tenant_id
          FROM authorization_policy_versions AS version
          JOIN authorization_policy_sets AS policy_set
            ON policy_set.policy_set_ref = version.policy_set_ref
          WHERE version.policy_version_ref = NEW.policy_version_ref
        );
      END;

      CREATE TRIGGER authorization_revision_publication_events_insert
      AFTER INSERT ON authorization_policy_publication_events
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = (
          SELECT tenant_id
          FROM authorization_policy_sets
          WHERE policy_set_ref = NEW.policy_set_ref
        );
      END;

      CREATE TRIGGER authorization_revision_permissions_insert
      AFTER INSERT ON authorization_permissions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id IN (
          SELECT role.tenant_id
          FROM authorization_role_permissions AS role_permission
          JOIN authorization_roles AS role
            ON role.role_ref = role_permission.role_ref
          WHERE role_permission.permission_key = NEW.permission_key

          UNION

          SELECT tenant_id
          FROM authorization_permission_assignments
          WHERE permission_key = NEW.permission_key
        );
      END;

      CREATE TRIGGER authorization_revision_permissions_update
      AFTER UPDATE ON authorization_permissions
      WHEN
        NEW.permission_key IS NOT OLD.permission_key
        OR NEW.resource_type IS NOT OLD.resource_type
        OR NEW.action IS NOT OLD.action
        OR NEW.status IS NOT OLD.status
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id IN (
          SELECT role.tenant_id
          FROM authorization_role_permissions AS role_permission
          JOIN authorization_roles AS role
            ON role.role_ref = role_permission.role_ref
          WHERE role_permission.permission_key IN (
            OLD.permission_key,
            NEW.permission_key
          )

          UNION

          SELECT tenant_id
          FROM authorization_permission_assignments
          WHERE permission_key IN (
            OLD.permission_key,
            NEW.permission_key
          )
        );
      END;

      CREATE TRIGGER authorization_revision_permissions_delete
      AFTER DELETE ON authorization_permissions
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id IN (
          SELECT role.tenant_id
          FROM authorization_role_permissions AS role_permission
          JOIN authorization_roles AS role
            ON role.role_ref = role_permission.role_ref
          WHERE role_permission.permission_key = OLD.permission_key

          UNION

          SELECT tenant_id
          FROM authorization_permission_assignments
          WHERE permission_key = OLD.permission_key
        );
      END;
    `
  })
  ,
  Object.freeze({
    version: 13,
    name: "protect_authorization_policy_set_identity",
    sql: `
      CREATE TRIGGER authorization_policy_sets_identity_immutable
      BEFORE UPDATE ON authorization_policy_sets
      WHEN
        NEW.policy_set_ref IS NOT OLD.policy_set_ref
        OR NEW.tenant_id IS NOT OLD.tenant_id
        OR NEW.scope_type IS NOT OLD.scope_type
        OR NEW.institution_id IS NOT OLD.institution_id
        OR NEW.platform_system_scope IS NOT OLD.platform_system_scope
        OR NEW.policy_key IS NOT OLD.policy_key
      BEGIN
        SELECT RAISE(
          ABORT,
          'authorization policy set identity and scope are immutable'
        );
      END;
    `
  })
  ,
  Object.freeze({
    version: 14,
    name: "create_authority_signing_key_lifecycle",
    sql: `
      CREATE TABLE authority_signing_keys (
        key_id TEXT PRIMARY KEY
          CHECK (length(trim(key_id)) > 0),
        authority_ref TEXT NOT NULL
          CHECK (length(trim(authority_ref)) > 0),
        owner_actor_ref TEXT NOT NULL
          CHECK (length(trim(owner_actor_ref)) > 0),
        key_role TEXT NOT NULL
          CHECK (key_role IN (
            'policy_publication',
            'policy_approval',
            'revocation_attestation',
            'decision_authority',
            'service_identity'
          )),
        scope_type TEXT NOT NULL
          CHECK (scope_type IN ('tenant', 'institution', 'platform_system')),
        tenant_id TEXT NOT NULL
          CHECK (length(trim(tenant_id)) > 0),
        institution_id TEXT,
        platform_system_scope TEXT,
        algorithm TEXT NOT NULL
          CHECK (algorithm IN ('RS256', 'ES256', 'EdDSA')),
        public_jwk_json TEXT NOT NULL
          CHECK (
            length(trim(public_jwk_json)) > 0
            AND instr(public_jwk_json, 'PRIVATE KEY') = 0
            AND instr(public_jwk_json, '"d"') = 0
            AND instr(public_jwk_json, '"p"') = 0
            AND instr(public_jwk_json, '"q"') = 0
            AND instr(public_jwk_json, '"dp"') = 0
            AND instr(public_jwk_json, '"dq"') = 0
            AND instr(public_jwk_json, '"qi"') = 0
            AND instr(public_jwk_json, '"oth"') = 0
            AND instr(public_jwk_json, '"k"') = 0
          ),
        public_key_thumbprint TEXT NOT NULL
          CHECK (length(trim(public_key_thumbprint)) > 0),
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN (
            'pending',
            'active',
            'rotated',
            'suspended',
            'retired',
            'revoked'
          )),
        compromise_revoked INTEGER NOT NULL DEFAULT 0
          CHECK (compromise_revoked IN (0, 1)),
        valid_from TEXT NOT NULL,
        valid_until TEXT NOT NULL,
        registered_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK (valid_until > valid_from),
        CHECK (
          (scope_type = 'tenant'
            AND institution_id IS NULL
            AND platform_system_scope IS NULL)
          OR
          (scope_type = 'institution'
            AND institution_id IS NOT NULL
            AND length(trim(institution_id)) > 0
            AND platform_system_scope IS NULL)
          OR
          (scope_type = 'platform_system'
            AND institution_id IS NULL
            AND platform_system_scope IS NOT NULL
            AND length(trim(platform_system_scope)) > 0)
        )
      );

      CREATE INDEX authority_signing_keys_authority_idx
        ON authority_signing_keys(tenant_id, authority_ref, key_role, status);

      CREATE TABLE authority_signing_key_events (
        event_ref TEXT PRIMARY KEY
          CHECK (length(trim(event_ref)) > 0),
        key_id TEXT NOT NULL
          REFERENCES authority_signing_keys(key_id),
        event_type TEXT NOT NULL
          CHECK (event_type IN (
            'registered',
            'activated',
            'rotated',
            'suspended',
            'reinstated',
            'retired',
            'revoked',
            'compromise_revoked'
          )),
        from_status TEXT,
        to_status TEXT NOT NULL
          CHECK (to_status IN (
            'pending',
            'active',
            'rotated',
            'suspended',
            'retired',
            'revoked'
          )),
        actor_ref TEXT NOT NULL
          CHECK (length(trim(actor_ref)) > 0),
        authority_ref TEXT NOT NULL
          CHECK (length(trim(authority_ref)) > 0),
        reason TEXT NOT NULL
          CHECK (length(trim(reason)) > 0),
        occurred_at TEXT NOT NULL
      );

      CREATE INDEX authority_signing_key_events_key_idx
        ON authority_signing_key_events(key_id, occurred_at);

      CREATE TRIGGER authority_signing_key_events_no_update
      BEFORE UPDATE ON authority_signing_key_events
      BEGIN
        SELECT RAISE(ABORT, 'authority signing key audit events are append-only');
      END;

      CREATE TRIGGER authority_signing_key_events_no_delete
      BEFORE DELETE ON authority_signing_key_events
      BEGIN
        SELECT RAISE(ABORT, 'authority signing key audit events are append-only');
      END;
    `
  })
  ,
  Object.freeze({
    version: 15,
    name: "create_governance_signed_envelopes",
    sql: `
      CREATE TABLE governance_signed_envelopes (
        envelope_ref TEXT PRIMARY KEY CHECK (length(trim(envelope_ref)) > 0),
        artifact_type TEXT NOT NULL CHECK (artifact_type IN ('policy_publication', 'policy_approval', 'policy_revocation', 'decision_evidence', 'decision_revocation')),
        target_ref TEXT NOT NULL CHECK (length(trim(target_ref)) > 0),
        tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
        authority_ref TEXT NOT NULL CHECK (length(trim(authority_ref)) > 0),
        key_id TEXT NOT NULL REFERENCES authority_signing_keys(key_id),
        envelope_json TEXT NOT NULL CHECK (length(trim(envelope_json)) > 0),
        recorded_at TEXT NOT NULL,
        UNIQUE (tenant_id, artifact_type, target_ref)
      );
      CREATE INDEX governance_signed_envelopes_lookup_idx ON governance_signed_envelopes(tenant_id, artifact_type, target_ref);
      CREATE TRIGGER governance_signed_envelopes_no_update BEFORE UPDATE ON governance_signed_envelopes BEGIN SELECT RAISE(ABORT, 'governance signed envelopes are append-only'); END;
      CREATE TRIGGER governance_signed_envelopes_no_delete BEFORE DELETE ON governance_signed_envelopes BEGIN SELECT RAISE(ABORT, 'governance signed envelopes are append-only'); END;
    `
  }),
  Object.freeze({
    version: 16,
    name: "fence_signing_key_authority_mutations",
    sql: `
      CREATE TRIGGER authority_signing_keys_identity_immutable
      BEFORE UPDATE ON authority_signing_keys
      WHEN
        OLD.key_id IS NOT NEW.key_id
        OR OLD.authority_ref IS NOT NEW.authority_ref
        OR OLD.owner_actor_ref IS NOT NEW.owner_actor_ref
        OR OLD.key_role IS NOT NEW.key_role
        OR OLD.scope_type IS NOT NEW.scope_type
        OR OLD.tenant_id IS NOT NEW.tenant_id
        OR OLD.institution_id IS NOT NEW.institution_id
        OR OLD.platform_system_scope IS NOT NEW.platform_system_scope
        OR OLD.algorithm IS NOT NEW.algorithm
        OR OLD.public_jwk_json IS NOT NEW.public_jwk_json
        OR OLD.public_key_thumbprint IS NOT NEW.public_key_thumbprint
        OR OLD.valid_from IS NOT NEW.valid_from
        OR OLD.registered_at IS NOT NEW.registered_at
      BEGIN
        SELECT RAISE(ABORT, 'signing key identity and trust material are immutable');
      END;

      CREATE TRIGGER authority_signing_keys_no_delete
      BEFORE DELETE ON authority_signing_keys
      BEGIN
        SELECT RAISE(ABORT, 'signing key records cannot be deleted');
      END;

      CREATE TRIGGER authority_signing_keys_revision_insert
      AFTER INSERT ON authority_signing_keys
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER authority_signing_keys_revision_update
      AFTER UPDATE OF status, compromise_revoked, valid_until
      ON authority_signing_keys
      WHEN
        OLD.status IS NOT NEW.status
        OR OLD.compromise_revoked IS NOT NEW.compromise_revoked
        OR OLD.valid_until IS NOT NEW.valid_until
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;
    `
  })
,
  Object.freeze({
    version: 17,
    name: "fence_governance_signed_envelopes_revision",
    sql: `
      CREATE TRIGGER governance_signed_envelopes_revision_insert
      AFTER INSERT ON governance_signed_envelopes
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;
    `
  })
  ,
  Object.freeze({
    version: 18,
    name: "create_institutional_evidence_authorizations",
    sql: `
      CREATE TABLE institutional_evidence_authorizations (
        authorization_ref TEXT PRIMARY KEY
          CHECK (length(trim(authorization_ref)) > 0),
        tenant_id TEXT NOT NULL
          CHECK (length(trim(tenant_id)) > 0),
        institution_id TEXT NOT NULL
          CHECK (length(trim(institution_id)) > 0),
        evidence_key_id TEXT NOT NULL
          REFERENCES authority_signing_keys(key_id),
        evidence_key_thumbprint TEXT NOT NULL
          CHECK (length(trim(evidence_key_thumbprint)) > 0),
        verifier_id TEXT NOT NULL
          CHECK (length(trim(verifier_id)) > 0),
        allowed_stages_json TEXT NOT NULL
          CHECK (length(trim(allowed_stages_json)) > 0),
        not_before TEXT NOT NULL,
        not_after TEXT NOT NULL,
        governance_key_id TEXT NOT NULL
          REFERENCES authority_signing_keys(key_id),
        authority_ref TEXT NOT NULL
          CHECK (length(trim(authority_ref)) > 0),
        authorization_envelope_json TEXT NOT NULL
          CHECK (length(trim(authorization_envelope_json)) > 0),
        created_by_actor_ref TEXT NOT NULL
          CHECK (length(trim(created_by_actor_ref)) > 0),
        created_at TEXT NOT NULL,
        CHECK (not_after > not_before),
        CHECK (evidence_key_id <> governance_key_id)
      );

      CREATE INDEX institutional_evidence_authorizations_scope_idx
        ON institutional_evidence_authorizations(
          tenant_id, institution_id, evidence_key_id
        );

      CREATE TABLE institutional_evidence_authorization_events (
        event_ref TEXT PRIMARY KEY
          CHECK (length(trim(event_ref)) > 0),
        authorization_ref TEXT NOT NULL
          REFERENCES institutional_evidence_authorizations(authorization_ref),
        tenant_id TEXT NOT NULL
          CHECK (length(trim(tenant_id)) > 0),
        event_type TEXT NOT NULL
          CHECK (event_type IN ('authorized', 'revoked')),
        actor_ref TEXT NOT NULL
          CHECK (length(trim(actor_ref)) > 0),
        reason TEXT NOT NULL
          CHECK (length(trim(reason)) > 0),
        occurred_at TEXT NOT NULL
      );

      CREATE INDEX institutional_evidence_authorization_events_lookup_idx
        ON institutional_evidence_authorization_events(
          authorization_ref, occurred_at, event_ref
        );

      CREATE TRIGGER institutional_evidence_authorizations_no_update
      BEFORE UPDATE ON institutional_evidence_authorizations
      BEGIN
        SELECT RAISE(ABORT, 'institutional evidence authorizations are immutable');
      END;

      CREATE TRIGGER institutional_evidence_authorizations_no_delete
      BEFORE DELETE ON institutional_evidence_authorizations
      BEGIN
        SELECT RAISE(ABORT, 'institutional evidence authorizations cannot be deleted');
      END;

      CREATE TRIGGER institutional_evidence_authorization_events_no_update
      BEFORE UPDATE ON institutional_evidence_authorization_events
      BEGIN
        SELECT RAISE(ABORT, 'institutional evidence authorization events are append-only');
      END;

      CREATE TRIGGER institutional_evidence_authorization_events_no_delete
      BEFORE DELETE ON institutional_evidence_authorization_events
      BEGIN
        SELECT RAISE(ABORT, 'institutional evidence authorization events cannot be deleted');
      END;

      CREATE TRIGGER institutional_evidence_authorizations_revision_insert
      AFTER INSERT ON institutional_evidence_authorizations
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;

      CREATE TRIGGER institutional_evidence_authorization_events_revision_insert
      AFTER INSERT ON institutional_evidence_authorization_events
      BEGIN
        UPDATE tenant_authority_revisions
        SET revision = revision + 1,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE tenant_id = NEW.tenant_id;
      END;
    `
  })
  ,
  Object.freeze({
    version: 19,
    name: "enforce_institutional_evidence_authorization_event_order",
    sql: `
      CREATE UNIQUE INDEX institutional_evidence_authorization_one_grant_idx
        ON institutional_evidence_authorization_events(
          authorization_ref
        )
        WHERE event_type = 'authorized';

      CREATE UNIQUE INDEX institutional_evidence_authorization_one_revocation_idx
        ON institutional_evidence_authorization_events(
          authorization_ref
        )
        WHERE event_type = 'revoked';

      CREATE TRIGGER institutional_evidence_authorization_event_scope_guard
      BEFORE INSERT ON institutional_evidence_authorization_events
      BEGIN
        SELECT CASE
          WHEN NOT EXISTS (
            SELECT 1
            FROM institutional_evidence_authorizations authorization
            WHERE authorization.authorization_ref = NEW.authorization_ref
              AND authorization.tenant_id = NEW.tenant_id
          )
          THEN RAISE(ABORT, 'authorization event tenant scope mismatch')
        END;
      END;

      CREATE TRIGGER institutional_evidence_authorization_grant_order_guard
      BEFORE INSERT ON institutional_evidence_authorization_events
      WHEN NEW.event_type = 'authorized'
      BEGIN
        SELECT CASE
          WHEN EXISTS (
            SELECT 1
            FROM institutional_evidence_authorization_events existing
            WHERE existing.authorization_ref = NEW.authorization_ref
          )
          THEN RAISE(ABORT, 'authorization grant event must be first')
        END;

        SELECT CASE
          WHEN NEW.occurred_at < (
            SELECT created_at
            FROM institutional_evidence_authorizations
            WHERE authorization_ref = NEW.authorization_ref
          )
          THEN RAISE(ABORT, 'authorization grant event predates authorization')
        END;
      END;

      CREATE TRIGGER institutional_evidence_authorization_revocation_order_guard
      BEFORE INSERT ON institutional_evidence_authorization_events
      WHEN NEW.event_type = 'revoked'
      BEGIN
        SELECT CASE
          WHEN NOT EXISTS (
            SELECT 1
            FROM institutional_evidence_authorization_events existing
            WHERE existing.authorization_ref = NEW.authorization_ref
              AND existing.event_type = 'authorized'
          )
          THEN RAISE(ABORT, 'revocation requires an authorization grant')
        END;

        SELECT CASE
          WHEN EXISTS (
            SELECT 1
            FROM institutional_evidence_authorization_events existing
            WHERE existing.authorization_ref = NEW.authorization_ref
              AND existing.event_type = 'revoked'
          )
          THEN RAISE(ABORT, 'authorization is already revoked')
        END;

        SELECT CASE
          WHEN NEW.occurred_at < (
            SELECT MIN(occurred_at)
            FROM institutional_evidence_authorization_events
            WHERE authorization_ref = NEW.authorization_ref
              AND event_type = 'authorized'
          )
          THEN RAISE(ABORT, 'revocation event predates authorization')
        END;
      END;
    `
  })
  ,
  Object.freeze({
    version: 20,
    name: "bind_institutional_evidence_verifier_organization",
    sql: `
      ALTER TABLE institutional_evidence_authorizations
        ADD COLUMN verifier_organization TEXT;

      CREATE TRIGGER institutional_evidence_authorization_organization_insert_guard
      BEFORE INSERT ON institutional_evidence_authorizations
      BEGIN
        SELECT CASE
          WHEN NEW.verifier_organization IS NULL
            OR length(trim(NEW.verifier_organization)) = 0
          THEN RAISE(ABORT, 'verifier organization is required')
END;
END;
`
}),
  Object.freeze({
    version: 21,
    name: "bind_resource_ownership_resource_type",
    sql: `
      ALTER TABLE resource_ownership
        ADD COLUMN resource_type TEXT;

      CREATE TRIGGER resource_ownership_resource_type_insert_guard
      BEFORE INSERT ON resource_ownership
      BEGIN
        SELECT CASE
          WHEN NEW.resource_type IS NULL
            OR length(trim(NEW.resource_type)) = 0
          THEN RAISE(ABORT, 'resource_type is required on resource_ownership')
        END;
      END;

      CREATE TRIGGER resource_ownership_resource_type_update_guard
      BEFORE UPDATE OF resource_type ON resource_ownership
      BEGIN
        SELECT CASE
          WHEN NEW.resource_type IS NULL
            OR length(trim(NEW.resource_type)) = 0
          THEN RAISE(ABORT, 'resource_type is required on resource_ownership')
          WHEN OLD.resource_type IS NOT NULL AND NEW.resource_type <> OLD.resource_type
          THEN RAISE(ABORT, 'resource_type on resource_ownership is immutable')
        END;
      END;
    `
  })
]);
