import { randomUUID } from "node:crypto";
import {
  advanceTenantRevision,
  assertExpectedTenantRevision,
  ensureInstitutionalPilotSchema,
  runFencedPilotTransaction
} from "./institutional-pilot-store.mjs";

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function assertHttpsUrl(value, label) {
  if (!nonEmpty(value)) {
    throw new TypeError(`${label} must be a non-empty HTTPS URL`);
  }
  const parsed = new URL(value);
  if (parsed.protocol !== "https:") {
    throw new Error(`${label} must use https://`);
  }
}

export function createInstitutionalIdentityFederationService(
  database,
  { now = () => new Date().toISOString() } = {}
) {
  ensureInstitutionalPilotSchema(database);

  function bindInstitutionalOidcIssuer({
    tenantId,
    institutionId,
    issuer,
    audience,
    jwksUri,
    actorRef,
    authorityRef,
    expectedAuthorityRevision
  }) {
    assertHttpsUrl(issuer, "issuer");
    assertHttpsUrl(jwksUri, "jwksUri");
    if (!nonEmpty(audience) || !nonEmpty(actorRef) || !nonEmpty(authorityRef)) {
      throw new TypeError("audience, actorRef, and authorityRef are required");
    }

    const timestamp = now();
    return runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision }, () => {
      const onboarding = database.prepare(`
        SELECT lifecycle_state FROM institutional_onboarding_records
        WHERE tenant_id = ? AND institution_id = ?
      `).get(tenantId, institutionId);

      if (!onboarding) {
        throw new Error(`Institution ${institutionId} is not registered under tenant ${tenantId}`);
      }
      if (onboarding.lifecycle_state !== "verified" && onboarding.lifecycle_state !== "active") {
        throw new Error(
          `Cannot bind OIDC issuer while institution lifecycle_state is ${onboarding.lifecycle_state}`
        );
      }

      const existingIssuer = database.prepare(
        "SELECT tenant_id, institution_id FROM institutional_oidc_bindings WHERE issuer = ?"
      ).get(issuer.trim());
      if (existingIssuer) {
        throw new Error(`OIDC issuer ${issuer} is already bound to another tenant/institution`);
      }

      const bindingRef = `oidc-bind-${randomUUID()}`;
      database.prepare(`
        INSERT INTO institutional_oidc_bindings (
          binding_ref, tenant_id, institution_id, issuer, audience, jwks_uri,
          status, bound_by_actor_ref, authority_ref, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
      `).run(
        bindingRef,
        tenantId,
        institutionId,
        issuer.trim(),
        audience.trim(),
        jwksUri.trim(),
        actorRef,
        authorityRef,
        timestamp,
        timestamp
      );

      const authorityRevision = advanceTenantRevision(database, tenantId, timestamp);
      return {
        bindingRef,
        tenantId,
        institutionId,
        issuer: issuer.trim(),
        audience: audience.trim(),
        jwksUri: jwksUri.trim(),
        status: "active",
        authorityRevision
      };
    });
  }

  function provisionInstitutionalMember({
    tenantId,
    institutionId,
    actorRef,
    issuer,
    subject,
    roleKey,
    roleRef,
    grantedByActorRef,
    authorityRef,
    reason,
    expectedAuthorityRevision
  }) {
    if (!nonEmpty(tenantId) || !nonEmpty(institutionId) || !nonEmpty(actorRef) || !nonEmpty(issuer) || !nonEmpty(subject)) {
      throw new TypeError("tenantId, institutionId, actorRef, issuer, and subject are required");
    }

    const timestamp = now();
    return runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision }, () => {
      const onboarding = database.prepare(`
        SELECT lifecycle_state FROM institutional_onboarding_records
        WHERE tenant_id = ? AND institution_id = ?
      `).get(tenantId, institutionId);

      if (!onboarding || onboarding.lifecycle_state !== 'active') {
        throw new Error("Institutional membership requires an active verified institution");
      }

      const oidcBinding = database.prepare(`
        SELECT binding_ref FROM institutional_oidc_bindings
        WHERE tenant_id = ? AND institution_id = ? AND issuer = ? AND status = 'active'
      `).get(tenantId, institutionId, issuer.trim());
      if (!oidcBinding) {
        throw new Error(`Issuer ${issuer} is not actively bound to (${tenantId}, ${institutionId})`);
      }

      const existingActor = database.prepare("SELECT actor_ref FROM actors WHERE actor_ref = ?").get(actorRef);
      if (!existingActor) {
        database.prepare(`
          INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at)
          VALUES (?, 'person', 'active', ?, ?)
        `).run(actorRef, timestamp, timestamp);
      }

      const existingIdentity = database.prepare(
        "SELECT actor_ref FROM actor_identities WHERE issuer = ? AND subject = ?"
      ).get(issuer.trim(), subject.trim());
      if (existingIdentity && existingIdentity.actor_ref !== actorRef) {
        throw new Error(`External identity (${issuer}, ${subject}) is already bound to another actor`);
      }
      if (!existingIdentity) {
        database.prepare(`
          INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at)
          VALUES (?, ?, ?, ?, 'active', ?)
        `).run(`id-${randomUUID()}`, actorRef, issuer.trim(), subject.trim(), timestamp);
      }

      const existingTenantMember = database.prepare(`
        SELECT tenant_membership_ref FROM tenant_memberships
        WHERE tenant_id = ? AND actor_ref = ? AND status = 'active'
      `).get(tenantId, actorRef);
      if (!existingTenantMember) {
        database.prepare(`
          INSERT INTO tenant_memberships (
            tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at
          ) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)
        `).run(`tm-${randomUUID()}`, tenantId, actorRef, timestamp, timestamp, timestamp);
      }

      const existingInstMember = database.prepare(`
        SELECT membership_ref FROM institution_memberships
        WHERE tenant_id = ? AND institution_id = ? AND actor_ref = ?
      `).get(tenantId, institutionId, actorRef);
      if (!existingInstMember) {
        database.prepare(`
          INSERT INTO institution_memberships (
            membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'active', ?, ?)
        `).run(`im-${randomUUID()}`, tenantId, institutionId, actorRef, timestamp, timestamp);
      }

      let assignmentRef = null;
      if (nonEmpty(roleKey)) {
        const resolvedRoleRef = nonEmpty(roleRef) ? roleRef : `role-${tenantId}-${institutionId}-${roleKey}`;
        const existingRole = database.prepare(
          "SELECT role_ref FROM authorization_roles WHERE role_ref = ?"
        ).get(resolvedRoleRef);
        if (!existingRole) {
          database.prepare(`
            INSERT INTO authorization_roles (
              role_ref, tenant_id, scope_type, institution_id, platform_system_scope,
              role_key, display_name, status, created_at, updated_at
            ) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)
          `).run(resolvedRoleRef, tenantId, institutionId, roleKey, `Institutional ${roleKey}`, timestamp, timestamp);
        }

        assignmentRef = `assign-${randomUUID()}`;
        database.prepare(`
          INSERT INTO authorization_role_assignments (
            assignment_ref, role_ref, tenant_id, actor_ref,
            scope_type, institution_id, platform_system_scope,
            status, valid_from, valid_until, granted_by_actor_ref,
            authority_ref, reason, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'institution', ?, NULL, 'active', ?, NULL, ?, ?, ?, ?, ?)
        `).run(
          assignmentRef,
          resolvedRoleRef,
          tenantId,
          actorRef,
          institutionId,
          timestamp,
          grantedByActorRef,
          authorityRef,
          reason ?? "Institutional membership role assignment",
          timestamp,
          timestamp
        );
      }

      const authorityRevision = advanceTenantRevision(database, tenantId, timestamp);
      return {
        tenantId,
        institutionId,
        actorRef,
        issuer: issuer.trim(),
        subject: subject.trim(),
        roleKey: roleKey ?? null,
        assignmentRef,
        // Authentication + membership alone never grants platform_system authority
        platformAuthorityGranted: false,
        authorityRevision
      };
    });
  }

  function isWithinValidityWindow(validFrom, validUntil, nowIso) {
    const nowMs = Date.parse(nowIso);
    if (!Number.isFinite(nowMs)) return false;
    if (validFrom !== null && validFrom !== undefined) {
      const fromMs = Date.parse(validFrom);
      if (!Number.isFinite(fromMs) || nowMs < fromMs) return false;
    }
    if (validUntil !== null && validUntil !== undefined) {
      const untilMs = Date.parse(validUntil);
      if (!Number.isFinite(untilMs) || nowMs >= untilMs) return false;
      if (validFrom !== null && validFrom !== undefined && untilMs <= Date.parse(validFrom)) {
        return false;
      }
    }
    return true;
  }

  function resolveFederatedContext({ tenantId, institutionId, issuer, subject }) {
    const currentTimestamp = now();
    const binding = database.prepare(`
      SELECT b.binding_ref, b.audience, b.jwks_uri, o.lifecycle_state,
             t.status AS tenant_status, i.status AS institution_status, ti.status AS tenant_institution_status
      FROM institutional_oidc_bindings b
      JOIN institutional_onboarding_records o
        ON o.tenant_id = b.tenant_id AND o.institution_id = b.institution_id
      JOIN tenants t
        ON t.tenant_id = b.tenant_id
      JOIN institutions i
        ON i.institution_id = b.institution_id
      JOIN tenant_institutions ti
        ON ti.tenant_id = b.tenant_id AND ti.institution_id = b.institution_id
      WHERE b.tenant_id = ? AND b.institution_id = ? AND b.issuer = ? AND b.status = 'active'
    `).get(tenantId, institutionId, issuer);

    if (
      !binding ||
      binding.lifecycle_state !== 'active' ||
      binding.tenant_status !== 'active' ||
      binding.institution_status !== 'active' ||
      binding.tenant_institution_status !== 'active'
    ) {
      return { verified: false, reason: "inactive_or_unbound_institutional_issuer" };
    }

    const member = database.prepare(`
      SELECT a.actor_ref, im.membership_ref
      FROM actor_identities ai
      JOIN actors a ON a.actor_ref = ai.actor_ref
      JOIN institution_memberships im
        ON im.actor_ref = a.actor_ref
       AND im.tenant_id = ?
       AND im.institution_id = ?
       AND im.status = 'active'
      WHERE ai.issuer = ? AND ai.subject = ? AND ai.status = 'active' AND a.status = 'active'
    `).get(tenantId, institutionId, issuer, subject);

    if (!member) {
      return { verified: false, reason: "unmapped_or_inactive_institutional_member" };
    }

    const tenantMembership = database.prepare(`
      SELECT tenant_membership_ref, status, valid_from, valid_until
      FROM tenant_memberships
      WHERE tenant_id = ?
        AND actor_ref = ?
        AND status = 'active'
    `).get(tenantId, member.actor_ref);

    if (
      !tenantMembership ||
      !isWithinValidityWindow(tenantMembership.valid_from, tenantMembership.valid_until, currentTimestamp)
    ) {
      return { verified: false, reason: "inactive_or_expired_tenant_membership" };
    }

    const roleRows = database.prepare(`
      SELECT r.role_key, ra.valid_from, ra.valid_until
      FROM authorization_role_assignments ra
      JOIN authorization_roles r ON r.role_ref = ra.role_ref
      WHERE ra.tenant_id = ?
        AND ra.institution_id = ?
        AND ra.actor_ref = ?
        AND ra.scope_type = 'institution'
        AND ra.status = 'active'
        AND r.status = 'active'
      ORDER BY r.role_key ASC
    `).all(tenantId, institutionId, member.actor_ref);

    const roles = roleRows
      .filter((r) => isWithinValidityWindow(r.valid_from, r.valid_until, currentTimestamp))
      .map((r) => r.role_key);

    return {
      verified: true,
      tenantId,
      institutionId,
      actorRef: member.actor_ref,
      membershipRef: member.membership_ref,
      roles,
      platformSystemAuthority: false
    };
  }


  function revokeInstitutionalOidcBinding({ tenantId, institutionId, issuer, revokedByActorRef, authorityRef, reason, expectedAuthorityRevision }) {
    if (!nonEmpty(tenantId) || !nonEmpty(institutionId) || !nonEmpty(issuer)) {
      throw new TypeError("tenantId, institutionId, and issuer are required");
    }
    const timestamp = now();
    return runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision }, () => {
      const existing = database.prepare("SELECT binding_ref, status FROM institutional_oidc_bindings WHERE tenant_id = ? AND institution_id = ? AND issuer = ?").get(tenantId, institutionId, issuer.trim());
      if (!existing) {
        throw new Error("OIDC binding not found for tenant/institution/issuer");
      }
      database.prepare("UPDATE institutional_oidc_bindings SET status = ?, updated_at = ? WHERE binding_ref = ?").run("revoked", timestamp, existing.binding_ref);
      const authorityRevision = advanceTenantRevision(database, tenantId, timestamp);
      return { bindingRef: existing.binding_ref, tenantId, institutionId, issuer: issuer.trim(), status: "revoked", revokedByActorRef: revokedByActorRef ?? null, authorityRef: authorityRef ?? null, reason: reason ?? "Institutional OIDC binding revoked", authorityRevision };
    });
  }

  function revokeInstitutionalMember({ tenantId, institutionId, actorRef, issuer, subject, revokedByActorRef, authorityRef, reason, expectedAuthorityRevision }) {
    if (!nonEmpty(tenantId) || !nonEmpty(institutionId) || !nonEmpty(actorRef)) {
      throw new TypeError("tenantId, institutionId, and actorRef are required");
    }
    const timestamp = now();
    return runFencedPilotTransaction(database, { tenantId, expectedAuthorityRevision }, () => {
      const existingMembership = database.prepare("SELECT membership_ref FROM institution_memberships WHERE tenant_id = ? AND institution_id = ? AND actor_ref = ?").get(tenantId, institutionId, actorRef);
      if (!existingMembership) {
        throw new Error("Institutional membership not found for tenant/institution/actor");
      }
      database.prepare("UPDATE institution_memberships SET status = ?, updated_at = ? WHERE tenant_id = ? AND institution_id = ? AND actor_ref = ?").run("ended", timestamp, tenantId, institutionId, actorRef);
      if (nonEmpty(issuer) && nonEmpty(subject)) {
        database.prepare("UPDATE actor_identities SET status = ? WHERE actor_ref = ? AND issuer = ? AND subject = ?").run("disabled", actorRef, issuer.trim(), subject.trim());
      }
      database.prepare("UPDATE authorization_role_assignments SET status = ?, updated_at = ? WHERE tenant_id = ? AND institution_id = ? AND actor_ref = ? AND scope_type = ?").run("revoked", timestamp, tenantId, institutionId, actorRef, "institution");
      const authorityRevision = advanceTenantRevision(database, tenantId, timestamp);
      return { tenantId, institutionId, actorRef, status: "revoked", revokedByActorRef: revokedByActorRef ?? null, authorityRef: authorityRef ?? null, reason: reason ?? "Institutional membership revoked", authorityRevision };
    });
  }


  function verifyCommitTimeFederationActive({ tenantId, institutionId, issuer, subject, expectedAuthorityRevision }) {
    if (typeof expectedAuthorityRevision === "number") {
      try {
        assertExpectedTenantRevision(database, tenantId, expectedAuthorityRevision);
      } catch {
        return { verified: false, reason: "stale_tenant_authority_revision_at_commit" };
      }
    }
    return resolveFederatedContext({ tenantId, institutionId, issuer, subject });
  }

  return Object.freeze({
    bindInstitutionalOidcIssuer,
    provisionInstitutionalMember,
    resolveFederatedContext,
    verifyCommitTimeFederationActive,
    revokeInstitutionalOidcBinding,
    revokeInstitutionalMember,
  });
}
