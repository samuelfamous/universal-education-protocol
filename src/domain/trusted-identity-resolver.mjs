// Bridges the trusted-context providers (src/authorization/trusted-context.mjs)
// into the domain layer's shared identity service.
//
// The domain layer receives claims (actor_ref, tenant_id, institution_id) from
// callers. This resolver never trusts them: it resolves the authenticated actor,
// tenant and institution membership from server-side providers and only reports
// `verified: true` when every claim matches what the server resolved. Roles come
// from the server-resolved membership, never from the caller.

export const IDENTITY_ASSURANCE = Object.freeze({
  VERIFIED: "VERIFIED",
  CALLER_ASSERTED: "CALLER_ASSERTED",
});

export const IDENTITY_RESOLUTION_FAILURE = Object.freeze({
  PROVIDERS_UNAVAILABLE: "identity_providers_unavailable",
  ACTOR_UNVERIFIED: "actor_unverified",
  ACCOUNT_INACTIVE: "account_inactive",
  ACTOR_MISMATCH: "actor_claim_mismatch",
  TENANT_UNVERIFIED: "tenant_context_unverified",
  TENANT_MISMATCH: "tenant_claim_mismatch",
  INSTITUTION_REQUIRED: "institution_context_required",
  MEMBERSHIP_UNVERIFIED: "membership_unverified",
  MEMBERSHIP_INACTIVE: "membership_inactive",
  INSTITUTION_MISMATCH: "institution_claim_mismatch",
  PROVIDER_FAILURE: "identity_provider_failure",
});

function ref(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function unverified(reason) {
  return Object.freeze({ verified: false, reason });
}

export function createTrustedIdentityResolver({
  resolveAuthenticatedActor,
  resolveTenantContext,
  resolveInstitutionMembership,
  requireInstitution = true,
} = {}) {
  const available =
    typeof resolveAuthenticatedActor === "function" &&
    typeof resolveTenantContext === "function" &&
    typeof resolveInstitutionMembership === "function";

  return async function resolveVerifiedActor({ actor_ref, tenant_id, institution_id } = {}) {
    if (!available) return unverified(IDENTITY_RESOLUTION_FAILURE.PROVIDERS_UNAVAILABLE);
    try {
      const actor = await resolveAuthenticatedActor();
      if (!actor || actor.verified !== true || !ref(actor.actor_ref)) {
        return unverified(IDENTITY_RESOLUTION_FAILURE.ACTOR_UNVERIFIED);
      }
      if (actor.active !== true) return unverified(IDENTITY_RESOLUTION_FAILURE.ACCOUNT_INACTIVE);
      if (actor.actor_ref !== actor_ref) return unverified(IDENTITY_RESOLUTION_FAILURE.ACTOR_MISMATCH);

      const tenant = await resolveTenantContext({
        authenticatedActor: actor,
        requestedTenantContext: { tenant_id },
      });
      if (!tenant || tenant.verified !== true || tenant.active !== true || !ref(tenant.tenant_id)) {
        return unverified(IDENTITY_RESOLUTION_FAILURE.TENANT_UNVERIFIED);
      }
      if (tenant.tenant_id !== tenant_id) return unverified(IDENTITY_RESOLUTION_FAILURE.TENANT_MISMATCH);

      if (!ref(institution_id)) {
        if (requireInstitution) return unverified(IDENTITY_RESOLUTION_FAILURE.INSTITUTION_REQUIRED);
        return Object.freeze({
          verified: true,
          actor_ref: actor.actor_ref,
          tenant_id: tenant.tenant_id,
          institution_id: null,
          roles: Object.freeze([]),
          identity_assurance: IDENTITY_ASSURANCE.VERIFIED,
        });
      }

      const membership = await resolveInstitutionMembership({
        authenticatedActor: actor,
        trustedTenant: tenant,
        requestedInstitutionContext: { institution_id },
      });
      if (!membership || membership.verified !== true) {
        return unverified(IDENTITY_RESOLUTION_FAILURE.MEMBERSHIP_UNVERIFIED);
      }
      if (membership.active !== true) return unverified(IDENTITY_RESOLUTION_FAILURE.MEMBERSHIP_INACTIVE);
      if (
        membership.actor_ref !== actor.actor_ref ||
        membership.tenant_id !== tenant.tenant_id ||
        membership.institution_id !== institution_id
      ) {
        return unverified(IDENTITY_RESOLUTION_FAILURE.INSTITUTION_MISMATCH);
      }

      const roles = Array.isArray(membership.roles) ? membership.roles.filter(ref) : [];
      return Object.freeze({
        verified: true,
        actor_ref: actor.actor_ref,
        tenant_id: tenant.tenant_id,
        institution_id: membership.institution_id,
        membership_ref: membership.membership_ref ?? null,
        roles: Object.freeze(roles.slice()),
        identity_assurance: IDENTITY_ASSURANCE.VERIFIED,
      });
    } catch {
      return unverified(IDENTITY_RESOLUTION_FAILURE.PROVIDER_FAILURE);
    }
  };
}
