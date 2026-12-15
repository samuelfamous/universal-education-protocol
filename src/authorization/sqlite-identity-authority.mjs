import { PROVENANCE_KIND, getProductionProvenance, registerProductionProvenance } from "../security/production-provenance.mjs";

function requireDatabase(database) {
  if (
    database === null ||
    typeof database !== "object" ||
    typeof database.prepare !== "function"
  ) {
    throw new TypeError("A ready SQLite database connection is required");
  }
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function contextId(value, key) {
  if (nonEmpty(value)) return value.trim();
  if (value && typeof value === "object" && nonEmpty(value[key])) {
    return value[key].trim();
  }
  return null;
}

function parseTime(value) {
  if (!nonEmpty(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isCurrentlyValid(record, now) {
  const currentTime = parseTime(now);
  const validFrom = parseTime(record.valid_from);
  const validUntil = record.valid_until === null
    ? null
    : parseTime(record.valid_until);

  if (
    currentTime === null ||
    validFrom === null ||
    (record.valid_until !== null && validUntil === null) ||
    (validUntil !== null && validUntil <= validFrom)
  ) {
    return false;
  }

  return currentTime >= validFrom &&
    (validUntil === null || currentTime < validUntil);
}

function readActions(database, table, grantRef) {
  return database.prepare(
    `SELECT permitted_action FROM ${table}
     WHERE grant_ref = ?
     ORDER BY permitted_action`
  ).all(grantRef).map((row) => row.permitted_action);
}

/**
 * Read-only authority lookups over the migrated identity and authority
 * schema, including tenant authority revisions.
 *
 * The caller supplies the database connection owned by the database
 * lifecycle. This repository never opens or closes its own connection.
 */
export function createSqliteIdentityAuthorityRepository(
  database,
  { now = () => new Date().toISOString() } = {}
) {
  requireDatabase(database);

  if (typeof now !== "function") {
    throw new TypeError("now must be a function");
  }

  function currentTime() {
    try {
      return now();
    } catch {
      return null;
    }
  }

  function resolveActorByExternalIdentity({ issuer, subject } = {}) {
    if (!nonEmpty(issuer) || !nonEmpty(subject)) return null;

    return database.prepare(`
      SELECT
        a.actor_ref,
        a.actor_type,
        a.status AS actor_status,
        i.identity_ref,
        i.status AS identity_status
      FROM actor_identities i
      JOIN actors a ON a.actor_ref = i.actor_ref
      WHERE i.issuer = ? AND i.subject = ?
    `).get(issuer, subject) ?? null;
  }

  function resolveTenantForActor({ tenantId, actorRef } = {}) {
    if (!nonEmpty(tenantId) || !nonEmpty(actorRef)) return null;

    const rows = database.prepare(`
      SELECT
        t.tenant_id,
        t.display_name,
        t.status AS tenant_status,
        m.tenant_membership_ref,
        m.status AS membership_status,
        m.valid_from,
        m.valid_until
      FROM tenant_memberships m
      JOIN tenants t ON t.tenant_id = m.tenant_id
      WHERE m.tenant_id = ?
        AND m.actor_ref = ?
        AND m.status = ?
        AND t.status = ?
    `).all(tenantId, actorRef, "active", "active");

    const valid = rows.filter((row) =>
      isCurrentlyValid(row, currentTime())
    );

    if (valid.length !== 1) return null;

    const membership = valid[0];

    return Object.freeze({
      tenant_id: membership.tenant_id,
      display_name: membership.display_name,
      tenant_membership_ref: membership.tenant_membership_ref
    });
  }

  /**
   * Resolve the current authority revision for a tenant.
   *
   * This is a database-backed value. It must never be sourced from
   * request input, caller-provided context, or policy evaluation output.
   */
  function resolveTenantAuthorityRevision({ tenantId } = {}) {
    if (!nonEmpty(tenantId)) return null;

    const row = database.prepare(`
      SELECT
        tenant_id,
        revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get(tenantId);

    if (!row) return null;

    return Object.freeze({
      tenant_id: row.tenant_id,
      revision: row.revision
    });
  }

  function resolveResource({ resourceRef, tenantId } = {}) {
    if (!nonEmpty(resourceRef) || !nonEmpty(tenantId)) return null;

    return database.prepare(`
      SELECT
        tenant_id,
        resource_ref,
        resource_type,
        record_scope,
        record_owner_institution_id,
        platform_system_scope,
        status
      FROM resource_ownership
      WHERE tenant_id = ?
        AND resource_ref = ?
        AND status = ?
    `).get(tenantId, resourceRef, "active") ?? null;
  }

  function resolveInstitutionMembership({
    tenantId,
    institutionId,
    actorRef
  } = {}) {
    if (
      !nonEmpty(tenantId) ||
      !nonEmpty(institutionId) ||
      !nonEmpty(actorRef)
    ) return null;

    const rows = database.prepare(`
      SELECT
        m.membership_ref,
        m.tenant_id,
        m.institution_id,
        m.actor_ref,
        m.status,
        ti.status AS tenant_institution_status
      FROM institution_memberships m
      JOIN tenant_institutions ti
        ON ti.tenant_id = m.tenant_id
       AND ti.institution_id = m.institution_id
      JOIN institutions i
        ON i.institution_id = m.institution_id
      WHERE m.tenant_id = ?
        AND m.institution_id = ?
        AND m.actor_ref = ?
        AND m.status = ?
        AND ti.status = ?
        AND i.status = ?
    `).all(
      tenantId,
      institutionId,
      actorRef,
      "active",
      "active",
      "active"
    );

    return rows.length === 1 ? rows[0] : null;
  }

  function resolvePlatformSystemAuthority({
    tenantId,
    actorRef,
    platformSystemScope,
    action
  } = {}) {
    if (
      !nonEmpty(tenantId) ||
      !nonEmpty(actorRef) ||
      !nonEmpty(platformSystemScope) ||
      !nonEmpty(action)
    ) return null;

    const grants = database.prepare(`
      SELECT *
      FROM platform_system_authority_grants
      WHERE tenant_id = ?
        AND actor_ref = ?
        AND platform_system_scope = ?
        AND status = ?
    `).all(
      tenantId,
      actorRef,
      platformSystemScope,
      "active"
    );

    const eligible = grants.filter((grant) => {
      if (!isCurrentlyValid(grant, currentTime())) return false;

      const actions = readActions(
        database,
        "platform_system_authority_actions",
        grant.grant_ref
      );

      return actions.includes(action);
    });

    if (eligible.length !== 1) return null;

    const grant = eligible[0];

    const permittedActions = readActions(
      database,
      "platform_system_authority_actions",
      grant.grant_ref
    );

    return Object.freeze({
      verified: true,
      active: true,
      actor_ref: grant.actor_ref,
      tenant_id: grant.tenant_id,
      platform_system_scope: grant.platform_system_scope,
      action,
      authority_ref: grant.authority_ref,
      accountable_owner_ref: grant.accountable_owner_ref,
      permitted_actions: Object.freeze(permittedActions)
    });
  }

  function resolveServicePrincipal({
    tenantId,
    actorRef,
    institutionId,
    platformSystemScope,
    action
  } = {}) {
    if (
      !nonEmpty(tenantId) ||
      !nonEmpty(actorRef) ||
      !nonEmpty(action) ||
      (!nonEmpty(institutionId) && !nonEmpty(platformSystemScope)) ||
      (nonEmpty(institutionId) && nonEmpty(platformSystemScope))
    ) return null;

    const scopeType = nonEmpty(institutionId)
      ? "institution"
      : "platform_system";

    const grants = database.prepare(`
      SELECT
        sp.service_principal_ref,
        sp.tenant_id,
        sp.actor_ref,
        sp.accountable_owner_ref AS principal_owner_ref,
        sp.status AS principal_status,
        sp.valid_from AS principal_valid_from,
        sp.valid_until AS principal_valid_until,
        g.grant_ref,
        g.authority_ref,
        g.accountable_owner_ref AS grant_owner_ref,
        g.status AS grant_status,
        g.valid_from AS grant_valid_from,
        g.valid_until AS grant_valid_until,
        g.institution_id,
        g.platform_system_scope
      FROM service_principals sp
      JOIN tenants t
        ON t.tenant_id = sp.tenant_id
      JOIN actors a
        ON a.actor_ref = sp.actor_ref
       AND a.actor_type = ?
       AND a.status = ?
      JOIN service_authority_grants g
        ON g.service_principal_ref = sp.service_principal_ref
       AND g.tenant_id = sp.tenant_id
      LEFT JOIN tenant_institutions ti
        ON g.authority_scope_type = ?
       AND ti.tenant_id = g.tenant_id
       AND ti.institution_id = g.institution_id
      LEFT JOIN institutions i
        ON i.institution_id = g.institution_id
      WHERE sp.tenant_id = ?
        AND sp.actor_ref = ?
        AND sp.status = ?
        AND g.status = ?
        AND t.status = ?
        AND g.authority_scope_type = ?
        AND (
          (? = ? AND g.institution_id = ?
            AND ti.status = ? AND i.status = ?)
          OR
          (? = ? AND g.platform_system_scope = ?)
        )
    `).all(
      "service",
      "active",
      "institution",
      tenantId,
      actorRef,
      "active",
      "active",
      "active",
      scopeType,
      scopeType,
      "institution",
      institutionId ?? null,
      "active",
      "active",
      scopeType,
      "platform_system",
      platformSystemScope ?? null
    );

    const resolutionTime = currentTime();

    const eligible = grants.filter((grant) => {
      if (
        grant.principal_owner_ref !== grant.grant_owner_ref ||
        !isCurrentlyValid({
          valid_from: grant.principal_valid_from,
          valid_until: grant.principal_valid_until
        }, resolutionTime) ||
        !isCurrentlyValid({
          valid_from: grant.grant_valid_from,
          valid_until: grant.grant_valid_until
        }, resolutionTime)
      ) return false;

      return readActions(
        database,
        "service_authority_actions",
        grant.grant_ref
      ).includes(action);
    });

    if (eligible.length !== 1) return null;

    const grant = eligible[0];

    const permittedActions = readActions(
      database,
      "service_authority_actions",
      grant.grant_ref
    );

    return Object.freeze({
      verified: true,
      active: true,
      service_principal_ref: grant.service_principal_ref,
      actor_ref: grant.actor_ref,
      tenant_id: grant.tenant_id,
      accountable_owner_ref: grant.principal_owner_ref,
      permitted_actions: Object.freeze(permittedActions),
      ...(scopeType === "institution"
        ? { institution_id: grant.institution_id }
        : { platform_system_scope: grant.platform_system_scope })
    });
  }

  return registerProductionProvenance(Object.freeze({
    resolveActorByExternalIdentity,
    resolveTenantForActor,
    resolveTenantAuthorityRevision,
    resolveResource,
    resolveInstitutionMembership,
    resolvePlatformSystemAuthority,
    resolveServicePrincipal
  }), {
    kind: PROVENANCE_KIND.IDENTITY_AUTHORITY_REPOSITORY,
    sourceModule: "src/authorization/sqlite-identity-authority.mjs",
    ownerToken: database
  });
}

/**
 * Creates immutable request-scoped providers for
 * resolveTrustedAuthorizationContext.
 *
 * authenticatedPrincipal must come from an upstream authentication
 * boundary that has already verified the identity-provider assertion.
 */

export function createSqliteTrustedContextProviders({
  repository,
  authenticatedPrincipal
} = {}) {
  if (
    authenticatedPrincipal === null ||
    typeof authenticatedPrincipal !== "object" ||
    authenticatedPrincipal.verified !== true ||
    !nonEmpty(authenticatedPrincipal.issuer) ||
    !nonEmpty(authenticatedPrincipal.subject)
  ) {
    throw new TypeError(
      "An externally verified identity principal is required"
    );
  }

  const requiredMethods = [
    "resolveActorByExternalIdentity",
    "resolveTenantForActor",
    "resolveTenantAuthorityRevision",
    "resolveResource",
    "resolveInstitutionMembership",
    "resolvePlatformSystemAuthority",
    "resolveServicePrincipal"
  ];

  if (
    repository === null ||
    typeof repository !== "object" ||
    requiredMethods.some((method) =>
      typeof repository[method] !== "function"
    )
  ) {
    throw new TypeError(
      "A complete identity authority repository is required"
    );
  }

  async function resolveAuthenticatedActor() {
    const identity = repository.resolveActorByExternalIdentity({
      issuer: authenticatedPrincipal.issuer,
      subject: authenticatedPrincipal.subject
    });

    if (
      !identity ||
      identity.identity_status !== "active" ||
      identity.actor_status !== "active"
    ) return null;

    return Object.freeze({
      verified: true,
      active: true,
      actor_ref: identity.actor_ref,
      actor_type: identity.actor_type
    });
  }

  async function resolveTenantContext({
    authenticatedActor,
    requestedTenantContext
  } = {}) {
    const tenantId = contextId(requestedTenantContext, "tenant_id");

    if (!tenantId || !authenticatedActor?.actor_ref) return null;

    const tenant = repository.resolveTenantForActor({
      tenantId,
      actorRef: authenticatedActor.actor_ref
    });

    if (!tenant) return null;

    return Object.freeze({
      verified: true,
      active: true,
      tenant_id: tenant.tenant_id
    });
  }

  async function resolveTenantAuthorityRevision({
    trustedTenant
  } = {}) {
    if (!nonEmpty(trustedTenant?.tenant_id)) return null;

    const row = repository.resolveTenantAuthorityRevision({
      tenantId: trustedTenant.tenant_id
    });

    if (
      !row ||
      row.tenant_id !== trustedTenant.tenant_id
    ) return null;

    return Object.freeze({
      verified: true,
      tenant_id: row.tenant_id,
      revision: row.revision
    });
  }

  async function resolveResource({
    resourceRef,
    trustedTenant
  } = {}) {
    if (!trustedTenant?.tenant_id) return null;

    const resource = repository.resolveResource({
      resourceRef,
      tenantId: trustedTenant.tenant_id
    });

    if (!resource) return null;

    return Object.freeze({
      verified: true,
      active: true,
      resource_ref: resource.resource_ref,
      resource_type: resource.resource_type,
      tenant_id: resource.tenant_id,
      record_scope: resource.record_scope,
      ...(resource.record_owner_institution_id
        ? {
            record_owner_institution_id:
              resource.record_owner_institution_id
          }
        : {}),
      ...(resource.platform_system_scope
        ? {
            platform_system_scope:
              resource.platform_system_scope
          }
        : {})
    });
  }

  async function resolveInstitutionMembership({
    authenticatedActor,
    trustedTenant,
    requestedInstitutionContext
  } = {}) {
    const institutionId = contextId(
      requestedInstitutionContext,
      "institution_id"
    );

    if (
      !institutionId ||
      !trustedTenant?.tenant_id ||
      !authenticatedActor?.actor_ref
    ) return null;

    const membership = repository.resolveInstitutionMembership({
      tenantId: trustedTenant.tenant_id,
      institutionId,
      actorRef: authenticatedActor.actor_ref
    });

    if (!membership) return null;

    return Object.freeze({
      verified: true,
      active: true,
      actor_ref: membership.actor_ref,
      tenant_id: membership.tenant_id,
      institution_id: membership.institution_id,
      membership_ref: membership.membership_ref
    });
  }

  async function resolvePlatformSystemAuthority({
    authenticatedActor,
    trustedTenant,
    resource,
    action
  } = {}) {
    if (
      !authenticatedActor?.actor_ref ||
      !trustedTenant?.tenant_id ||
      resource?.record_scope !== "platform_system_scoped" ||
      !nonEmpty(resource.platform_system_scope) ||
      !nonEmpty(action)
    ) return null;

    return repository.resolvePlatformSystemAuthority({
      tenantId: trustedTenant.tenant_id,
      actorRef: authenticatedActor.actor_ref,
      platformSystemScope: resource.platform_system_scope,
      action
    });
  }

  async function resolveServicePrincipal({
    authenticatedActor,
    trustedTenant,
    resource,
    action
  } = {}) {
    if (
      !authenticatedActor?.actor_ref ||
      !trustedTenant?.tenant_id ||
      !nonEmpty(action)
    ) return null;

    if (resource?.record_scope === "institution_scoped") {
      if (!nonEmpty(resource.record_owner_institution_id)) {
        return null;
      }

      return repository.resolveServicePrincipal({
        tenantId: trustedTenant.tenant_id,
        actorRef: authenticatedActor.actor_ref,
        institutionId: resource.record_owner_institution_id,
        action
      });
    }

    if (
      resource?.record_scope === "platform_system_scoped" &&
      nonEmpty(resource.platform_system_scope)
    ) {
      return repository.resolveServicePrincipal({
        tenantId: trustedTenant.tenant_id,
        actorRef: authenticatedActor.actor_ref,
        platformSystemScope: resource.platform_system_scope,
        action
      });
    }

    return null;
  }

  return registerProductionProvenance(Object.freeze({
    resolveAuthenticatedActor,
    resolveTenantContext,
    resolveTenantAuthorityRevision,
    resolveResource,
    resolveInstitutionMembership,
    resolvePlatformSystemAuthority,
    resolveServicePrincipal
  }), {
    kind: PROVENANCE_KIND.TRUSTED_CONTEXT_PROVIDERS,
    sourceModule: "src/authorization/sqlite-identity-authority.mjs",
    ownerToken: getProductionProvenance(repository)?.ownerToken ?? null
  });
}
