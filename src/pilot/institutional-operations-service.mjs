import { ensureInstitutionalPilotSchema } from "./institutional-pilot-store.mjs";

export const OPERATIONAL_ACTOR_TYPES = Object.freeze({
  PLATFORM_OPERATOR: "platform_operator",
  INSTITUTIONAL_ADMIN: "institutional_admin"
});

export function authorizeOperationalAction({
  actorType,
  actorTenantId,
  actorInstitutionId,
  targetTenantId,
  targetInstitutionId,
  action
}) {
  // Platform operators manage infrastructure & tenant verification, never institutional learner data
  if (actorType === OPERATIONAL_ACTOR_TYPES.PLATFORM_OPERATOR) {
    const allowedPlatformActions = new Set([
      'institution.verify',
      'institution.activate',
      'institution.suspend',
      'platform.health.inspect',
      "platform.backup.execute"
    ]);
    if (!allowedPlatformActions.has(action)) {
      return { permitted: false, reason: "platform_operator_action_out_of_scope" };
    }
    return { permitted: true, scope: "platform_operator" };
  }

  // Institutional administrators are strictly confined to their own (tenantId, institutionId)
  if (actorType === OPERATIONAL_ACTOR_TYPES.INSTITUTIONAL_ADMIN) {
    if (actorTenantId !== targetTenantId || actorInstitutionId !== targetInstitutionId) {
      return { permitted: false, reason: "cross_tenant_or_cross_institution_denied" };
    }
    const allowedInstitutionActions = new Set([
      'institution.oidc.bind',
      'institution.member.provision',
      'institution.governance.configure',
      "institution.portability.export",
      "institution.operations.report"
    ]);
    if (!allowedInstitutionActions.has(action)) {
      return { permitted: false, reason: "institutional_admin_cannot_perform_platform_action" };
    }
    return { permitted: true, scope: "institution" };
  }

  return { permitted: false, reason: "unknown_operational_actor_type" };
}

export function generateInstitutionalOperationalReport(database, { tenantId, institutionId, generatedAt = new Date().toISOString() }) {
  ensureInstitutionalPilotSchema(database);

  const onboarding = database.prepare(`
    SELECT tenant_id, institution_id, institution_type, jurisdiction_code,
           lifecycle_state, verified_at, activated_at, suspended_reason, closed_reason, updated_at
    FROM institutional_onboarding_records
    WHERE tenant_id = ? AND institution_id = ?
  `).get(tenantId, institutionId);

  if (!onboarding) {
    throw new Error(`Institution ${institutionId} not found under tenant ${tenantId}`);
  }

  const activeOidcCount = database.prepare(`
    SELECT COUNT(*) AS count FROM institutional_oidc_bindings
    WHERE tenant_id = ? AND institution_id = ? AND status = 'active'
  `).get(tenantId, institutionId).count;

  const activeMemberCount = database.prepare(`
    SELECT COUNT(*) AS count FROM institution_memberships
    WHERE tenant_id = ? AND institution_id = ? AND status = 'active'
  `).get(tenantId, institutionId).count;

  const activeGovernancePolicy = database.prepare(`
    SELECT governance_policy_ref, retention_days, consent_required, portability_format_version
    FROM institutional_governance_policies
    WHERE tenant_id = ? AND institution_id = ? AND status = 'active'
  `).get(tenantId, institutionId) ?? null;

  const auditEventCount = database.prepare(`
    SELECT COUNT(*) AS count FROM institutional_lifecycle_events
    WHERE tenant_id = ? AND institution_id = ?
  `).get(tenantId, institutionId).count;

  const pilotReady =
    onboarding.lifecycle_state === "active" &&
    activeOidcCount >= 1 &&
    activeMemberCount >= 1 &&
    activeGovernancePolicy !== null;

  return {
    generatedAt,
    tenantId,
    institutionId,
    institutionType: onboarding.institution_type,
    jurisdictionCode: onboarding.jurisdiction_code,
    lifecycleState: onboarding.lifecycle_state,
    pilotReady,
    metrics: {
      activeOidcBindings: activeOidcCount,
      activeInstitutionalMembers: activeMemberCount,
      lifecycleAuditEvents: auditEventCount
    },
    governancePolicy: activeGovernancePolicy
      ? {
          governancePolicyRef: activeGovernancePolicy.governance_policy_ref,
          retentionDays: activeGovernancePolicy.retention_days,
          consentRequired: activeGovernancePolicy.consent_required === 1,
          portabilityFormatVersion: activeGovernancePolicy.portability_format_version
        }
      : null
  };
}
