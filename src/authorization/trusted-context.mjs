export const TRUSTED_CONTEXT_STATUS = Object.freeze({
  RESOLVED: "resolved",
  INDETERMINATE: "indeterminate"
});

export const TRUSTED_CONTEXT_FAILURE = Object.freeze({
  AUTHENTICATION_UNAVAILABLE: "authentication_unavailable",
  ACTOR_UNVERIFIED: "actor_unverified",
  ACCOUNT_INACTIVE: "account_inactive",
  TENANT_CONTEXT_UNAVAILABLE: "tenant_context_unavailable",
  TENANT_CONTEXT_UNVERIFIED: "tenant_context_unverified",
  INSTITUTION_CONTEXT_UNAVAILABLE: "institution_context_unavailable",
  MEMBERSHIP_UNVERIFIED: "membership_unverified",
  MEMBERSHIP_INACTIVE: "membership_inactive",
  RESOURCE_UNAVAILABLE: "resource_unavailable",
  RESOURCE_UNVERIFIED: "resource_unverified",
  RESOURCE_OWNER_UNRESOLVED: "resource_owner_unresolved",
  TENANT_BOUNDARY_MISMATCH: "tenant_boundary_mismatch",
  INSTITUTION_BOUNDARY_UNRESOLVED: "institution_boundary_unresolved",
  PROVIDER_FAILURE: "trusted_provider_failure"
});

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function indeterminate(reason) {
  return Object.freeze({
    status: TRUSTED_CONTEXT_STATUS.INDETERMINATE,
    trusted: false,
    reason
  });
}

function validReference(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export async function resolveTrustedAuthorizationContext(request, providers) {
  if (!isObject(request) || !isObject(providers)) {
    return indeterminate(TRUSTED_CONTEXT_FAILURE.AUTHENTICATION_UNAVAILABLE);
  }

  const requiredProviders = [
    "resolveAuthenticatedActor",
    "resolveTenantContext",
    "resolveInstitutionMembership",
    "resolveResource"
  ];

  if (requiredProviders.some((name) => typeof providers[name] !== "function")) {
    return indeterminate(TRUSTED_CONTEXT_FAILURE.AUTHENTICATION_UNAVAILABLE);
  }

  try {
    const actor = await providers.resolveAuthenticatedActor();

    if (
      !isObject(actor) ||
      actor.verified !== true ||
      !validReference(actor.actor_ref)
    ) {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.ACTOR_UNVERIFIED);
    }

    if (actor.active !== true) {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.ACCOUNT_INACTIVE);
    }

    const tenant = await providers.resolveTenantContext({
      authenticatedActor: actor,
      requestedTenantContext: request.tenant_context
    });

    if (
      !isObject(tenant) ||
      tenant.verified !== true ||
      !validReference(tenant.tenant_id) ||
      tenant.active !== true
    ) {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.TENANT_CONTEXT_UNVERIFIED);
    }

    const membership = await providers.resolveInstitutionMembership({
      authenticatedActor: actor,
      trustedTenant: tenant,
      requestedInstitutionContext: request.institution_context
    });

    if (!isObject(membership) || membership.verified !== true) {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.MEMBERSHIP_UNVERIFIED);
    }

    if (membership.active !== true) {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.MEMBERSHIP_INACTIVE);
    }

    if (
      membership.actor_ref !== actor.actor_ref ||
      membership.tenant_id !== tenant.tenant_id ||
      !validReference(membership.institution_id)
    ) {
      return indeterminate(
        TRUSTED_CONTEXT_FAILURE.INSTITUTION_BOUNDARY_UNRESOLVED
      );
    }

    const resource = await providers.resolveResource({
      resourceRef: request.resource_ref,
      trustedTenant: tenant
    });

    if (
      !isObject(resource) ||
      resource.verified !== true ||
      !validReference(resource.resource_ref) ||
      resource.resource_ref !== request.resource_ref
    ) {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.RESOURCE_UNVERIFIED);
    }

    if (resource.tenant_id !== tenant.tenant_id) {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.TENANT_BOUNDARY_MISMATCH);
    }

    if (!validReference(resource.record_owner_institution_id)) {
      return indeterminate(
        TRUSTED_CONTEXT_FAILURE.RESOURCE_OWNER_UNRESOLVED
      );
    }

    return Object.freeze({
      status: TRUSTED_CONTEXT_STATUS.RESOLVED,
      trusted: true,
      actor: Object.freeze({
        actor_ref: actor.actor_ref,
        actor_type: actor.actor_type
      }),
      tenant: Object.freeze({
        tenant_id: tenant.tenant_id
      }),
      institutional_membership: Object.freeze({
        actor_ref: membership.actor_ref,
        tenant_id: membership.tenant_id,
        institution_id: membership.institution_id,
        membership_ref: membership.membership_ref
      }),
      resource: Object.freeze({
        resource_ref: resource.resource_ref,
        tenant_id: resource.tenant_id,
        record_owner_institution_id: resource.record_owner_institution_id
      })
    });
  } catch {
    return indeterminate(TRUSTED_CONTEXT_FAILURE.PROVIDER_FAILURE);
  }
}
