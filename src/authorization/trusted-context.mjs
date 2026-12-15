
export const TRUSTED_CONTEXT_STATUS = Object.freeze({
  RESOLVED: "resolved",
  INDETERMINATE: "indeterminate"
});

export const TRUSTED_CONTEXT_FAILURE = Object.freeze({
  AUTHENTICATION_UNAVAILABLE: "authentication_unavailable",
  ACTOR_UNVERIFIED: "actor_unverified",
  ACCOUNT_INACTIVE: "account_inactive",
  PRINCIPAL_TYPE_UNSUPPORTED: "principal_type_unsupported",
  SERVICE_PRINCIPAL_UNAVAILABLE: "service_principal_unavailable",
  SERVICE_PRINCIPAL_UNVERIFIED: "service_principal_unverified",
  SERVICE_PRINCIPAL_INACTIVE: "service_principal_inactive",
  SERVICE_AUTHORITY_MISMATCH: "service_authority_mismatch",
  TENANT_CONTEXT_UNAVAILABLE: "tenant_context_unavailable",
  TENANT_CONTEXT_UNVERIFIED: "tenant_context_unverified",
  INSTITUTION_CONTEXT_UNAVAILABLE: "institution_context_unavailable",
  MEMBERSHIP_UNVERIFIED: "membership_unverified",
  MEMBERSHIP_INACTIVE: "membership_inactive",
  RESOURCE_UNAVAILABLE: "resource_unavailable",
  RESOURCE_UNVERIFIED: "resource_unverified",
  RESOURCE_OWNER_UNRESOLVED: "resource_owner_unresolved",
  RESOURCE_SCOPE_UNRESOLVED: "resource_scope_unresolved",
  RESOURCE_SCOPE_CONFLICT: "resource_scope_conflict",
  PLATFORM_AUTHORITY_UNAVAILABLE: "platform_authority_unavailable",
  PLATFORM_AUTHORITY_UNVERIFIED: "platform_authority_unverified",
  PLATFORM_AUTHORITY_MISMATCH: "platform_authority_mismatch",
  TENANT_BOUNDARY_MISMATCH: "tenant_boundary_mismatch",
  INSTITUTION_BOUNDARY_UNRESOLVED: "institution_boundary_unresolved",
  AUTHORITY_REVISION_UNVERIFIED: "authority_revision_unverified",
  AUTHORITY_REVISION_CHANGED: "authority_revision_changed",
  PROVIDER_FAILURE: "trusted_provider_failure"
});

export const TRUSTED_RESOURCE_SCOPE = Object.freeze({
  INSTITUTION: "institution_scoped",
  PLATFORM_SYSTEM: "platform_system_scoped"
});

const AUTHORITY_REVISION_FENCED_ACTIONS = new Set([
  "event.disposition.transition",
  "event.submission.create",
  "key.trust_anchor.bootstrap",
  "key.lifecycle.enroll",
  "key.lifecycle.activate",
  "key.lifecycle.suspend",
  "key.lifecycle.reinstate",
  "key.lifecycle.retire",
  "key.lifecycle.revoke",
  "key.lifecycle.rotate",
  "records.exchange.create",
  "records.exchange.transition",
  "records.exchange.read",
  "records.reconciliation.evaluate",
  "records.reconciliation.resolve",
  "records.reconciliation.read"
]);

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

function actionAllowed(authority, action) {
  return Array.isArray(authority.permitted_actions) &&
    authority.permitted_actions.includes(action);
}

function validAuthorityRevision(value, tenantId) {
  return (
    isObject(value) &&
    value.verified === true &&
    value.tenant_id === tenantId &&
    Number.isSafeInteger(value.revision) &&
    value.revision > 0
  );
}

export async function resolveTrustedAuthorizationContext(request, providers) {
  if (!isObject(request) || !isObject(providers)) {
    return indeterminate(TRUSTED_CONTEXT_FAILURE.AUTHENTICATION_UNAVAILABLE);
  }

  const requiredProviders = [
    "resolveAuthenticatedActor",
    "resolveTenantContext",
    "resolveResource"
  ];

  if (requiredProviders.some((name) => typeof providers[name] !== "function")) {
    return indeterminate(TRUSTED_CONTEXT_FAILURE.AUTHENTICATION_UNAVAILABLE);
  }

  const requiresAuthorityRevision =
    AUTHORITY_REVISION_FENCED_ACTIONS.has(request.action);

  if (
    requiresAuthorityRevision &&
    typeof providers.resolveTenantAuthorityRevision !== "function"
  ) {
    return indeterminate(
      TRUSTED_CONTEXT_FAILURE.AUTHORITY_REVISION_UNVERIFIED
    );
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

    if (actor.actor_type !== "person" && actor.actor_type !== "service") {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.PRINCIPAL_TYPE_UNSUPPORTED);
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

    // ADR-019: capture the trusted tenant authority revision before
    // resolving mutable resource, membership, and authority context.
    let initialAuthorityRevision;

    if (requiresAuthorityRevision) {
      initialAuthorityRevision =
        await providers.resolveTenantAuthorityRevision({
          trustedTenant: tenant
        });

      if (
        !validAuthorityRevision(
          initialAuthorityRevision,
          tenant.tenant_id
        )
      ) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.AUTHORITY_REVISION_UNVERIFIED
        );
      }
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

    // Compatibility: verified legacy resources with an institution owner
    // retain their established institution-scoped interpretation.
    const resourceScope = resource.record_scope ??
      (validReference(resource.record_owner_institution_id)
        ? TRUSTED_RESOURCE_SCOPE.INSTITUTION
        : undefined);

    let scopeOwner;
    let institutionalMembership;
    let platformSystemAuthority;

    if (resourceScope === TRUSTED_RESOURCE_SCOPE.INSTITUTION) {
      if (
        !validReference(resource.record_owner_institution_id) ||
        validReference(resource.platform_system_scope)
      ) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.RESOURCE_SCOPE_CONFLICT
        );
      }

      if (typeof providers.resolveInstitutionMembership !== "function") {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.INSTITUTION_CONTEXT_UNAVAILABLE
        );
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

      institutionalMembership = Object.freeze({
        actor_ref: membership.actor_ref,
        tenant_id: membership.tenant_id,
        institution_id: membership.institution_id,
        membership_ref: membership.membership_ref
      });

      scopeOwner = {
        record_owner_institution_id: resource.record_owner_institution_id
      };
    } else if (resourceScope === TRUSTED_RESOURCE_SCOPE.PLATFORM_SYSTEM) {
      if (
        !validReference(resource.platform_system_scope) ||
        validReference(resource.record_owner_institution_id)
      ) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.RESOURCE_SCOPE_CONFLICT
        );
      }

      if (typeof providers.resolvePlatformSystemAuthority !== "function") {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.PLATFORM_AUTHORITY_UNAVAILABLE
        );
      }

      const grant = await providers.resolvePlatformSystemAuthority({
        authenticatedActor: actor,
        trustedTenant: tenant,
        resource,
        action: request.action
      });

      if (!isObject(grant) || grant.verified !== true) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.PLATFORM_AUTHORITY_UNVERIFIED
        );
      }

      if (
        grant.active !== true ||
        grant.actor_ref !== actor.actor_ref ||
        grant.tenant_id !== tenant.tenant_id ||
        grant.platform_system_scope !== resource.platform_system_scope ||
        grant.action !== request.action ||
        !validReference(grant.authority_ref) ||
        !validReference(grant.accountable_owner_ref) ||
        !actionAllowed(grant, request.action)
      ) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.PLATFORM_AUTHORITY_MISMATCH
        );
      }

      platformSystemAuthority = Object.freeze({
        authority_ref: grant.authority_ref,
        actor_ref: grant.actor_ref,
        tenant_id: grant.tenant_id,
        platform_system_scope: grant.platform_system_scope,
        action: grant.action,
        permitted_actions: Object.freeze([...grant.permitted_actions]),
        accountable_owner_ref: grant.accountable_owner_ref
      });

      scopeOwner = {
        platform_system_scope: resource.platform_system_scope
      };
    } else {
      return indeterminate(TRUSTED_CONTEXT_FAILURE.RESOURCE_SCOPE_UNRESOLVED);
    }

    let servicePrincipal;

    if (actor.actor_type === "service") {
      if (typeof providers.resolveServicePrincipal !== "function") {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.SERVICE_PRINCIPAL_UNAVAILABLE
        );
      }

      const service = await providers.resolveServicePrincipal({
        authenticatedActor: actor,
        trustedTenant: tenant,
        resource,
        action: request.action
      });

      if (!isObject(service) || service.verified !== true) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.SERVICE_PRINCIPAL_UNVERIFIED
        );
      }

      if (service.active !== true) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.SERVICE_PRINCIPAL_INACTIVE
        );
      }

      if (
        service.actor_ref !== actor.actor_ref ||
        service.tenant_id !== tenant.tenant_id ||
        !validReference(service.service_principal_ref) ||
        !validReference(service.accountable_owner_ref) ||
        !actionAllowed(service, request.action) ||
        (resourceScope === TRUSTED_RESOURCE_SCOPE.INSTITUTION
          ? (
              service.institution_id !== institutionalMembership?.institution_id ||
              validReference(service.platform_system_scope)
            )
          : (
              resourceScope !== TRUSTED_RESOURCE_SCOPE.PLATFORM_SYSTEM ||
              service.platform_system_scope !== resource.platform_system_scope ||
              validReference(service.institution_id)
            ))
      ) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.SERVICE_AUTHORITY_MISMATCH
        );
      }

      servicePrincipal = Object.freeze({
        service_principal_ref: service.service_principal_ref,
        actor_ref: service.actor_ref,
        tenant_id: service.tenant_id,
        accountable_owner_ref: service.accountable_owner_ref,
        permitted_actions: Object.freeze([...service.permitted_actions]),
        ...(resourceScope === TRUSTED_RESOURCE_SCOPE.INSTITUTION
          ? { institution_id: service.institution_id }
          : { platform_system_scope: service.platform_system_scope })
      });
    }

    // ADR-019: re-read after all mutable trusted authority context has
    // been resolved. Any intervening authority mutation invalidates this
    // context before it can reach the policy decision point.
    let authorityRevision;

    if (requiresAuthorityRevision) {
      const finalAuthorityRevision =
        await providers.resolveTenantAuthorityRevision({
          trustedTenant: tenant
        });

      if (
        !validAuthorityRevision(
          finalAuthorityRevision,
          tenant.tenant_id
        )
      ) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.AUTHORITY_REVISION_UNVERIFIED
        );
      }

      if (
        finalAuthorityRevision.revision !==
        initialAuthorityRevision.revision
      ) {
        return indeterminate(
          TRUSTED_CONTEXT_FAILURE.AUTHORITY_REVISION_CHANGED
        );
      }

      authorityRevision = Object.freeze({
        tenant_id: tenant.tenant_id,
        revision: initialAuthorityRevision.revision
      });
    }

    const resourceContext = Object.freeze({
      resource_ref: resource.resource_ref,
      resource_type: resource.resource_type.trim(),
      tenant_id: resource.tenant_id,
      record_scope: resourceScope,
      ...scopeOwner
    });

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
      ...(institutionalMembership
        ? { institutional_membership: institutionalMembership }
        : {}),
      ...(platformSystemAuthority
        ? { platform_system_authority: platformSystemAuthority }
        : {}),
      ...(servicePrincipal ? { service_principal: servicePrincipal } : {}),
      ...(authorityRevision
        ? { authority_revision: authorityRevision }
        : {}),
      resource: resourceContext
    });
  } catch {
    return indeterminate(TRUSTED_CONTEXT_FAILURE.PROVIDER_FAILURE);
  }
}
