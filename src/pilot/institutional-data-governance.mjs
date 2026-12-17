import { createHash, randomUUID } from "node:crypto";
import canonicalize from "canonicalize";
import {
  advanceTenantRevision,
  ensureInstitutionalPilotSchema,
  runFencedPilotTransaction
} from "./institutional-pilot-store.mjs";

export function createInstitutionalDataGovernanceService(
  database,
  { now = () => new Date().toISOString() } = {}
) {
  ensureInstitutionalPilotSchema(database);

  function setInstitutionalGovernancePolicy({
    tenantId,
    institutionId,
    dataControllerName,
    retentionDays,
    consentRequired = true,
    actorRef,
    authorityRef,
    expectedAuthorityRevision
  }) {
    // The retention period is the institution's own governance decision. No
    // minimum or maximum is assumed here (UEP-ADR-009 5.5).
    if (!Number.isSafeInteger(retentionDays) || retentionDays <= 0) {
      throw new RangeError("retentionDays must be a positive whole number");
    }

    const timestamp = now();
    return runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision }, () => {
      const onboarding = database.prepare(`
        SELECT lifecycle_state FROM institutional_onboarding_records
        WHERE tenant_id = ? AND institution_id = ?
      `).get(tenantId, institutionId);
      if (!onboarding || (onboarding.lifecycle_state !== 'verified' && onboarding.lifecycle_state !== "active")) {
        throw new Error("Governance policy requires a verified or active institution");
      }

      database.prepare(`
        UPDATE institutional_governance_policies
        SET status = 'superseded'
        WHERE tenant_id = ? AND institution_id = ? AND status = 'active'
      `).run(tenantId, institutionId);

      const governancePolicyRef = `gov-pol-${randomUUID()}`;
      database.prepare(`
        INSERT INTO institutional_governance_policies (
          governance_policy_ref, tenant_id, institution_id, data_controller_name,
          retention_days, consent_required, portability_format_version,
          status, approved_by_actor_ref, authority_ref, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'uep-export-v1', 'active', ?, ?, ?)
      `).run(
        governancePolicyRef,
        tenantId,
        institutionId,
        dataControllerName.trim(),
        retentionDays,
        consentRequired ? 1 : 0,
        actorRef,
        authorityRef,
        timestamp
      );

      const authorityRevision = advanceTenantRevision(database, tenantId, timestamp);
      return {
        governancePolicyRef,
        tenantId,
        institutionId,
        dataControllerName: dataControllerName.trim(),
        retentionDays,
        consentRequired: Boolean(consentRequired),
        portabilityFormatVersion: 'uep-export-v1',
        authorityRevision
      };
    });
  }

  function exportInstitutionalPortabilityBundle({
    tenantId,
    institutionId,
    requestingActorRef,
    consentEvidenceRef = null
  }) {
    const onboarding = database.prepare(`
      SELECT * FROM institutional_onboarding_records
      WHERE tenant_id = ? AND institution_id = ?
    `).get(tenantId, institutionId);
    if (!onboarding) {
      throw new Error(`Institution ${institutionId} not found under tenant ${tenantId}`);
    }

    const policy = database.prepare(`
      SELECT * FROM institutional_governance_policies
      WHERE tenant_id = ? AND institution_id = ? AND status = 'active'
    `).get(tenantId, institutionId);
    if (!policy) {
      throw new Error("Active institutional data governance policy is required before export");
    }

    if (policy.consent_required === 1 && (!consentEvidenceRef || consentEvidenceRef.trim().length === 0)) {
      throw new Error("Consent evidence reference is required by institutional data governance policy");
    }

    const lifecycleEvents = database.prepare(`
      SELECT lifecycle_event_ref, from_state, to_state, actor_ref, authority_ref, evidence_ref, reason, occurred_at
      FROM institutional_lifecycle_events
      WHERE tenant_id = ? AND institution_id = ?
      ORDER BY rowid ASC
    `).all(tenantId, institutionId);

    const oidcBindings = database.prepare(`
      SELECT binding_ref, issuer, audience, jwks_uri, status, created_at
      FROM institutional_oidc_bindings
      WHERE tenant_id = ? AND institution_id = ?
      ORDER BY binding_ref ASC
    `).all(tenantId, institutionId);

    const members = database.prepare(`
      SELECT membership_ref, actor_ref, status, created_at
      FROM institution_memberships
      WHERE tenant_id = ? AND institution_id = ?
      ORDER BY membership_ref ASC
    `).all(tenantId, institutionId);

    const ownedResources = database.prepare(`
      SELECT resource_ref, record_scope, status, created_at
      FROM resource_ownership
      WHERE tenant_id = ? AND record_owner_institution_id = ?
      ORDER BY resource_ref ASC
    `).all(tenantId, institutionId);

    const payload = {
      format_version: policy.portability_format_version,
      exported_at: now(),
      exported_by_actor_ref: requestingActorRef,
      consent_evidence_ref: consentEvidenceRef,
      tenant_id: tenantId,
      institution_id: institutionId,
      governance_policy: {
        governance_policy_ref: policy.governance_policy_ref,
        data_controller_name: policy.data_controller_name,
        retention_days: policy.retention_days,
        consent_required: policy.consent_required === 1
      },
      onboarding_state: onboarding.lifecycle_state,
      lifecycle_events: lifecycleEvents,
      oidc_bindings: oidcBindings,
      members,
      owned_resources: ownedResources
    };

    const canonicalPayload = canonicalize(payload);
    const sha256Digest = createHash("sha256").update(canonicalPayload).digest('hex');

    return {
      bundle: payload,
      integrity: {
        algorithm: 'SHA-256',
        digest: sha256Digest
      }
    };
  }

  return Object.freeze({
    setInstitutionalGovernancePolicy,
    exportInstitutionalPortabilityBundle
  });
}
