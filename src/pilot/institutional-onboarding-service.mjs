import { randomUUID } from "node:crypto";
import {
  advanceTenantRevision,
  ensureInstitutionalPilotSchema,
  runFencedPilotTransaction
} from "./institutional-pilot-store.mjs";

export const ONBOARDING_STATES = Object.freeze({
  REGISTERED: "registered",
  VERIFIED: "verified",
  ACTIVE: "active",
  SUSPENDED: "suspended",
  CLOSED: "closed"
});

const ALLOWED_TRANSITIONS = Object.freeze({
  [ONBOARDING_STATES.REGISTERED]: new Set([ONBOARDING_STATES.VERIFIED, ONBOARDING_STATES.CLOSED]),
  [ONBOARDING_STATES.VERIFIED]: new Set([ONBOARDING_STATES.ACTIVE, ONBOARDING_STATES.SUSPENDED, ONBOARDING_STATES.CLOSED]),
  [ONBOARDING_STATES.ACTIVE]: new Set([ONBOARDING_STATES.SUSPENDED, ONBOARDING_STATES.CLOSED]),
  [ONBOARDING_STATES.SUSPENDED]: new Set([ONBOARDING_STATES.ACTIVE, ONBOARDING_STATES.CLOSED]),
  [ONBOARDING_STATES.CLOSED]: new Set([])
});

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function createInstitutionalOnboardingService(
  database,
  { now = () => new Date().toISOString() } = {}
) {
  ensureInstitutionalPilotSchema(database);

  function registerInstitution({
    tenantId,
    tenantDisplayName,
    institutionId,
    institutionDisplayName,
    institutionType,
    jurisdictionCode,
    actorRef,
    authorityRef,
    registrationEvidenceRef,
    expectedAuthorityRevision = null
  }) {
    if (!nonEmpty(tenantId) || !nonEmpty(institutionId) || !nonEmpty(actorRef) || !nonEmpty(authorityRef) || !nonEmpty(registrationEvidenceRef)) {
      throw new TypeError("tenantId, institutionId, actorRef, authorityRef, and registrationEvidenceRef are required");
    }

    const timestamp = now();
    return runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision }, () => {
      const existingTenant = database.prepare("SELECT tenant_id FROM tenants WHERE tenant_id = ?").get(tenantId);
      if (!existingTenant) {
        if (!nonEmpty(tenantDisplayName)) {
          throw new TypeError("tenantDisplayName is required when creating a new tenant");
        }
        database.prepare(`
          INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at)
          VALUES (?, ?, 'active', ?, ?)
        `).run(tenantId, tenantDisplayName.trim(), timestamp, timestamp);
      }

      const existingInst = database.prepare("SELECT institution_id FROM institutions WHERE institution_id = ?").get(institutionId);
      if (!existingInst) {
        if (!nonEmpty(institutionDisplayName)) {
          throw new TypeError("institutionDisplayName is required when creating a new institution");
        }
        // Institutions start suspended in core table until verified and activated
        database.prepare(`
          INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at)
          VALUES (?, ?, 'suspended', ?, ?)
        `).run(institutionId, institutionDisplayName.trim(), timestamp, timestamp);
      }

      const existingLink = database.prepare(
        "SELECT tenant_id FROM tenant_institutions WHERE tenant_id = ? AND institution_id = ?"
      ).get(tenantId, institutionId);
      if (!existingLink) {
        database.prepare(`
          INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at)
          VALUES (?, ?, 'suspended', ?, ?)
        `).run(tenantId, institutionId, timestamp, timestamp);
      }

      const existingRecord = database.prepare(
        "SELECT lifecycle_state FROM institutional_onboarding_records WHERE tenant_id = ? AND institution_id = ?"
      ).get(tenantId, institutionId);
      if (existingRecord) {
        throw new Error(`Institution ${institutionId} is already registered under tenant ${tenantId}`);
      }

      database.prepare(`
        INSERT INTO institutional_onboarding_records (
          tenant_id, institution_id, institution_type, jurisdiction_code,
          lifecycle_state, registered_by_actor_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'registered', ?, ?, ?)
      `).run(
        tenantId,
        institutionId,
        institutionType,
        jurisdictionCode.trim(),
        actorRef,
        timestamp,
        timestamp
      );

      database.prepare(`
        INSERT INTO institutional_lifecycle_events (
          lifecycle_event_ref, tenant_id, institution_id, from_state, to_state,
          actor_ref, authority_ref, evidence_ref, reason, occurred_at
        ) VALUES (?, ?, ?, NULL, 'registered', ?, ?, ?, ?, ?)
      `).run(
        `onb-evt-${randomUUID()}`,
        tenantId,
        institutionId,
        actorRef,
        authorityRef,
        registrationEvidenceRef,
        "Initial institutional registration recorded (untrusted until verified)",
        timestamp
      );

      const authorityRevision = advanceTenantRevision(database, tenantId, timestamp);
      return {
        tenantId,
        institutionId,
        lifecycleState: ONBOARDING_STATES.REGISTERED,
        trusted: false,
        authorityRevision
      };
    });
  }

  function transitionInstitutionLifecycle({
    tenantId,
    institutionId,
    targetState,
    actorRef,
    authorityRef,
    evidenceRef,
    reason,
    expectedAuthorityRevision
  }) {
    if (!nonEmpty(tenantId) || !nonEmpty(institutionId) || !nonEmpty(actorRef) || !nonEmpty(authorityRef) || !nonEmpty(evidenceRef) || !nonEmpty(reason)) {
      throw new TypeError("tenantId, institutionId, actorRef, authorityRef, evidenceRef, and reason are required");
    }

    const timestamp = now();
    return runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision }, () => {
      const record = database.prepare(`
        SELECT * FROM institutional_onboarding_records
        WHERE tenant_id = ? AND institution_id = ?
      `).get(tenantId, institutionId);

      if (!record) {
        throw new Error(`Institution ${institutionId} is not registered under tenant ${tenantId}`);
      }

      const allowed = ALLOWED_TRANSITIONS[record.lifecycle_state];
      if (!allowed || !allowed.has(targetState)) {
        throw new Error(
          `Invalid institutional lifecycle transition from ${record.lifecycle_state} to ${targetState}`
        );
      }

      // Independent verification invariant: verifier cannot be the self-registering actor
      if (targetState === ONBOARDING_STATES.VERIFIED && record.registered_by_actor_ref === actorRef) {
        throw new Error("Self-verification prohibited: independent verifier actor is required");
      }

      if (targetState === ONBOARDING_STATES.VERIFIED) {
        database.prepare(`
          UPDATE institutional_onboarding_records
          SET lifecycle_state = 'verified',
              verification_evidence_ref = ?,
              verified_by_actor_ref = ?,
              verified_at = ?,
              updated_at = ?
          WHERE tenant_id = ? AND institution_id = ?
        `).run(evidenceRef, actorRef, timestamp, timestamp, tenantId, institutionId);
      } else if (targetState === ONBOARDING_STATES.ACTIVE) {
        if (!nonEmpty(record.verification_evidence_ref)) {
          throw new Error("Cannot activate institution without recorded verification evidence");
        }
        database.prepare(`
          UPDATE institutional_onboarding_records
          SET lifecycle_state = 'active',
              activated_by_actor_ref = ?,
              activated_at = ?,
              suspended_reason = NULL,
              updated_at = ?
          WHERE tenant_id = ? AND institution_id = ?
        `).run(actorRef, timestamp, timestamp, tenantId, institutionId);

        database.prepare("UPDATE institutions SET status = 'active', updated_at = ? WHERE institution_id = ?")
          .run(timestamp, institutionId);
        database.prepare("UPDATE tenant_institutions SET status = 'active', updated_at = ? WHERE tenant_id = ? AND institution_id = ?")
          .run(timestamp, tenantId, institutionId);
      } else if (targetState === ONBOARDING_STATES.SUSPENDED) {
        database.prepare(`
          UPDATE institutional_onboarding_records
          SET lifecycle_state = 'suspended',
              suspended_reason = ?,
              updated_at = ?
          WHERE tenant_id = ? AND institution_id = ?
        `).run(reason.trim(), timestamp, tenantId, institutionId);

        database.prepare("UPDATE institutions SET status = 'suspended', updated_at = ? WHERE institution_id = ?")
          .run(timestamp, institutionId);
        database.prepare("UPDATE tenant_institutions SET status = 'suspended', updated_at = ? WHERE tenant_id = ? AND institution_id = ?")
          .run(timestamp, tenantId, institutionId);
      } else if (targetState === ONBOARDING_STATES.CLOSED) {
        database.prepare(`
          UPDATE institutional_onboarding_records
          SET lifecycle_state = 'closed',
              closed_reason = ?,
              updated_at = ?
          WHERE tenant_id = ? AND institution_id = ?
        `).run(reason.trim(), timestamp, tenantId, institutionId);

        database.prepare("UPDATE institutions SET status = 'closed', updated_at = ? WHERE institution_id = ?")
          .run(timestamp, institutionId);
        database.prepare("UPDATE tenant_institutions SET status = 'ended', updated_at = ? WHERE tenant_id = ? AND institution_id = ?")
          .run(timestamp, tenantId, institutionId);
      }

      database.prepare(`
        INSERT INTO institutional_lifecycle_events (
          lifecycle_event_ref, tenant_id, institution_id, from_state, to_state,
          actor_ref, authority_ref, evidence_ref, reason, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `onb-evt-${randomUUID()}`,
        tenantId,
        institutionId,
        record.lifecycle_state,
        targetState,
        actorRef,
        authorityRef,
        evidenceRef,
        reason.trim(),
        timestamp
      );

      const authorityRevision = advanceTenantRevision(database, tenantId, timestamp);
      return {
        tenantId,
        institutionId,
        fromState: record.lifecycle_state,
        lifecycleState: targetState,
        trusted: targetState === ONBOARDING_STATES.ACTIVE,
        authorityRevision
      };
    });
  }

  function getInstitutionOnboardingState({ tenantId, institutionId }) {
    const record = database.prepare(`
      SELECT * FROM institutional_onboarding_records
      WHERE tenant_id = ? AND institution_id = ?
    `).get(tenantId, institutionId);
    if (!record) return null;

    const history = database.prepare(`
      SELECT lifecycle_event_ref, from_state, to_state, actor_ref, authority_ref, evidence_ref, reason, occurred_at
      FROM institutional_lifecycle_events
      WHERE tenant_id = ? AND institution_id = ?
      ORDER BY rowid ASC
    `).all(tenantId, institutionId);

    return {
      ...record,
      trusted: record.lifecycle_state === ONBOARDING_STATES.ACTIVE,
      history
    };
  }

  return Object.freeze({
    registerInstitution,
    transitionInstitutionLifecycle,
    getInstitutionOnboardingState
  });
}
