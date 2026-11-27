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
  })
]);
