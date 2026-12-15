import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";
function requireDatabase(database) {
  if (
    database === null ||
    typeof database !== "object" ||
    typeof database.prepare !== "function"
  ) {
    throw new TypeError("A ready SQLite database connection is required");
  }
}

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function parseTime(value) {
  if (!nonEmpty(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function deepFreeze(value) {
  if (
    value === null ||
    typeof value !== "object" ||
    Object.isFrozen(value)
  ) {
    return value;
  }

  for (const child of Object.values(value)) {
    deepFreeze(child);
  }

  return Object.freeze(value);
}

function isValidWindow(validFrom, validUntil, referenceMs) {
  const fromMs = parseTime(validFrom);
  if (fromMs === null || fromMs > referenceMs) {
    return false;
  }

  if (validUntil === null || validUntil === undefined) {
    return true;
  }

  const untilMs = parseTime(validUntil);
  if (untilMs === null || untilMs <= fromMs || referenceMs >= untilMs) {
    return false;
  }

  return true;
}

function resolveQueryScope(context) {
  if (
    !isObject(context) ||
    !nonEmpty(context.actor_ref) ||
    !["person", "service"].includes(context.actor_type) ||
    !nonEmpty(context.tenant_id) ||
    !nonEmpty(context.resource_type) ||
    !nonEmpty(context.resource_ref) ||
    !nonEmpty(context.action)
  ) {
    return null;
  }

  const requestMs = parseTime(context.request_time);
  if (requestMs === null) {
    return null;
  }

  if (context.record_scope === "institution_scoped") {
    if (
      !nonEmpty(context.institution_id) ||
      !nonEmpty(context.resource_owner_institution_id)
    ) {
      return null;
    }

    return {
      tenantId: context.tenant_id,
      actorRef: context.actor_ref,
      resourceType: context.resource_type.trim(),
      resourceRef: context.resource_ref,
      action: context.action,
      purpose: nonEmpty(context.purpose) ? context.purpose : null,
      requestTime: context.request_time,
      requestMs,
      scopeType: "institution",
      institutionId: context.resource_owner_institution_id,
      platformSystemScope: null
    };
  }

  if (context.record_scope === "platform_system_scoped") {
    if (!nonEmpty(context.platform_system_scope)) {
      return null;
    }

    return {
      tenantId: context.tenant_id,
      actorRef: context.actor_ref,
      resourceRef: context.resource_ref,
      action: context.action,
      purpose: nonEmpty(context.purpose) ? context.purpose : null,
      requestTime: context.request_time,
      requestMs,
      scopeType: "platform_system",
      institutionId: null,
      platformSystemScope: context.platform_system_scope
    };
  }

  return null;
}

function unverifiedEvidence(sourceRef, reason) {
  return deepFreeze({
    verified: false,
    source_ref: sourceRef,
    reason
  });
}

function verifiedEvidence({
  sourceRef,
  observedAt,
  validFrom,
  validUntil,
  value
}) {
  return deepFreeze({
    verified: true,
    source_ref: sourceRef,
    observed_at: observedAt,
    valid_from: validFrom,
    valid_until: validUntil,
    value
  });
}

function computeEvidenceWindow(records, fallbackStart, fallbackEnd) {
  let latestStartMs = parseTime(fallbackStart);
  let earliestEndMs = parseTime(fallbackEnd);

  if (latestStartMs === null || earliestEndMs === null || earliestEndMs <= latestStartMs) {
    return null;
  }

  for (const record of records) {
    const fromMs = parseTime(record.valid_from);
    if (fromMs !== null && fromMs > latestStartMs) {
      latestStartMs = fromMs;
    }

    if (nonEmpty(record.valid_until)) {
      const untilMs = parseTime(record.valid_until);
      if (untilMs !== null && untilMs < earliestEndMs) {
        earliestEndMs = untilMs;
      }
    }
  }

  if (earliestEndMs <= latestStartMs) {
    return null;
  }

  return {
    validFrom: new Date(latestStartMs).toISOString(),
    validUntil: new Date(earliestEndMs).toISOString()
  };
}

/**
 * Creates SQLite-backed Policy Information Point (PIP) evidence providers
 * for permissions, relationships, restrictions, and delegations.
 *
 * Security invariants:
 * - Uses caller-owned SQLite connection (never opens, migrates, or closes it).
 * - Enforces tenant and resource-owner / platform-system scope isolation.
 * - Filters out inactive, suspended, revoked, or expired records.
 * - Returns immutable, provenance-bound evidence snapshots.
 * - Fails closed on invalid input, invalid timestamps, or database failure.
 */
export function createSqlitePolicyInformationProviders(
  database,
  {
    now = () => new Date(),
    defaultValidityHorizonMs = 60_000
  } = {}
) {
  requireDatabase(database);

  if (typeof now !== "function") {
    throw new TypeError("now must be a function");
  }

  if (!Number.isSafeInteger(defaultValidityHorizonMs) || defaultValidityHorizonMs < 1) {
    throw new TypeError("defaultValidityHorizonMs must be a positive safe integer");
  }

  function resolveClock() {
    const current = now();
    if (!(current instanceof Date) || Number.isNaN(current.getTime())) {
      return null;
    }
    return current;
  }

  async function permissions(context) {
    const sourceRef = "sqlite:authorization_permissions";
    const scope = resolveQueryScope(context);
    const clock = resolveClock();

    if (!scope || !clock) {
      return unverifiedEvidence(sourceRef, "invalid_query_context");
    }

    try {
      const directRows = database.prepare(`
        SELECT
          pa.assignment_ref,
          pa.permission_key,
          p.resource_type,
          p.action,
          pa.resource_ref,
          pa.purpose,
          pa.valid_from,
          pa.valid_until,
          pa.authority_ref
        FROM authorization_permission_assignments AS pa
        JOIN authorization_permissions AS p
          ON p.permission_key = pa.permission_key
        WHERE pa.tenant_id = ?
          AND pa.actor_ref = ?
          AND pa.scope_type = ?
          AND pa.institution_id IS ?
          AND pa.platform_system_scope IS ?
          AND pa.status = 'active'
          AND p.status = 'active'
          AND p.resource_type = ?
          AND p.action = ?
          AND (pa.resource_ref IS NULL OR pa.resource_ref = ?)
          AND (pa.purpose IS NULL OR pa.purpose = ?)
      `).all(
        scope.tenantId,
        scope.actorRef,
        scope.scopeType,
        scope.institutionId,
        scope.platformSystemScope,
        scope.resourceType,
        scope.action,
        scope.resourceRef,
        scope.purpose
      );

      const roleRows = database.prepare(`
        SELECT
          ra.assignment_ref,
          r.role_ref,
          r.role_key,
          rp.permission_key,
          p.resource_type,
          p.action,
          ra.valid_from,
          ra.valid_until,
          ra.authority_ref
        FROM authorization_role_assignments AS ra
        JOIN authorization_roles AS r
          ON r.role_ref = ra.role_ref
         AND r.tenant_id = ra.tenant_id
         AND r.scope_type = ra.scope_type
         AND r.institution_id IS ra.institution_id
         AND r.platform_system_scope IS ra.platform_system_scope
        JOIN authorization_role_permissions AS rp
          ON rp.role_ref = r.role_ref
        JOIN authorization_permissions AS p
          ON p.permission_key = rp.permission_key
        WHERE ra.tenant_id = ?
          AND ra.actor_ref = ?
          AND ra.scope_type = ?
          AND ra.institution_id IS ?
          AND ra.platform_system_scope IS ?
          AND ra.status = 'active'
          AND r.status = 'active'
          AND p.status = 'active'
          AND p.resource_type = ?
          AND p.action = ?
      `).all(
        scope.tenantId,
        scope.actorRef,
        scope.scopeType,
        scope.institutionId,
        scope.platformSystemScope,
        scope.resourceType,
        scope.action
      );

      const validDirect = directRows.filter((row) =>
        isValidWindow(row.valid_from, row.valid_until, scope.requestMs)
      );

      const validRole = roleRows.filter((row) =>
        isValidWindow(row.valid_from, row.valid_until, scope.requestMs)
      );

      const records = [
        ...validDirect.map((row) => ({
          source: "direct_permission",
          assignment_ref: row.assignment_ref,
          permission_key: row.permission_key,
          resource_type: row.resource_type,
          action: row.action,
          resource_ref: row.resource_ref ?? null,
          purpose: row.purpose ?? null,
          authority_ref: row.authority_ref,
          valid_from: row.valid_from,
          valid_until: row.valid_until ?? null
        })),
        ...validRole.map((row) => ({
          source: "role_permission",
          assignment_ref: row.assignment_ref,
          role_ref: row.role_ref,
          role_key: row.role_key,
          permission_key: row.permission_key,
          resource_type: row.resource_type,
          action: row.action,
          authority_ref: row.authority_ref,
          valid_from: row.valid_from,
          valid_until: row.valid_until ?? null
        }))
      ];

      const observedAt = new Date(
        Math.min(scope.requestMs, clock.getTime())
      ).toISOString();
      const defaultUntil = new Date(
        clock.getTime() + defaultValidityHorizonMs
      ).toISOString();

      const window = computeEvidenceWindow(
        records,
        scope.requestTime,
        defaultUntil
      );

      if (!window) {
        return unverifiedEvidence(sourceRef, "invalid_validity_window");
      }

      return verifiedEvidence({
        sourceRef,
        observedAt,
        validFrom: window.validFrom,
        validUntil: window.validUntil,
        value: records
      });
    } catch {
      return unverifiedEvidence(sourceRef, "query_failed");
    }
  }

  async function relationships(context) {
    const sourceRef = "sqlite:authorization_relationships";
    const scope = resolveQueryScope(context);
    const clock = resolveClock();

    if (!scope || !clock) {
      return unverifiedEvidence(sourceRef, "invalid_query_context");
    }

    try {
      const rows = database.prepare(`
        SELECT
          relationship_ref,
          subject_actor_ref,
          object_type,
          object_ref,
          relationship_type,
          valid_from,
          valid_until,
          authority_ref,
          provenance_ref
        FROM authorization_relationships
        WHERE tenant_id = ?
          AND scope_type = ?
          AND institution_id IS ?
          AND platform_system_scope IS ?
          AND subject_actor_ref = ?
          AND status = 'active'
      `).all(
        scope.tenantId,
        scope.scopeType,
        scope.institutionId,
        scope.platformSystemScope,
        scope.actorRef
      );

      const records = rows
        .filter((row) =>
          isValidWindow(row.valid_from, row.valid_until, scope.requestMs)
        )
        .map((row) => ({
          relationship_ref: row.relationship_ref,
          subject_actor_ref: row.subject_actor_ref,
          object_type: row.object_type,
          object_ref: row.object_ref,
          relationship_type: row.relationship_type,
          authority_ref: row.authority_ref,
          provenance_ref: row.provenance_ref,
          valid_from: row.valid_from,
          valid_until: row.valid_until ?? null
        }));

      const observedAt = new Date(
        Math.min(scope.requestMs, clock.getTime())
      ).toISOString();
      const defaultUntil = new Date(
        clock.getTime() + defaultValidityHorizonMs
      ).toISOString();

      const window = computeEvidenceWindow(
        records,
        scope.requestTime,
        defaultUntil
      );

      if (!window) {
        return unverifiedEvidence(sourceRef, "invalid_validity_window");
      }

      return verifiedEvidence({
        sourceRef,
        observedAt,
        validFrom: window.validFrom,
        validUntil: window.validUntil,
        value: records
      });
    } catch {
      return unverifiedEvidence(sourceRef, "query_failed");
    }
  }

  async function restrictions(context) {
    const sourceRef = "sqlite:authorization_restrictions";
    const scope = resolveQueryScope(context);
    const clock = resolveClock();

    if (!scope || !clock) {
      return unverifiedEvidence(sourceRef, "invalid_query_context");
    }

    try {
      const rows = database.prepare(`
        SELECT
          restriction_ref,
          subject_actor_ref,
          resource_type,
          resource_ref,
          action,
          effect,
          restriction_key,
          obligation_json,
          valid_from,
          valid_until,
          authority_ref,
          provenance_ref,
          reason
        FROM authorization_restrictions
        WHERE tenant_id = ?
          AND scope_type = ?
          AND institution_id IS ?
          AND platform_system_scope IS ?
          AND status = 'active'
          AND (subject_actor_ref IS NULL OR subject_actor_ref = ?)
          AND (resource_type IS NULL OR resource_type = ?)
          AND (resource_ref IS NULL OR resource_ref = ?)
          AND (action IS NULL OR action = ?)
      `).all(
        scope.tenantId,
        scope.scopeType,
        scope.institutionId,
        scope.platformSystemScope,
        scope.actorRef,
        scope.resourceType,
        scope.resourceRef,
        scope.action
      );

      const records = [];
      for (const row of rows) {
        if (!isValidWindow(row.valid_from, row.valid_until, scope.requestMs)) {
          continue;
        }

        let obligation = null;
        if (row.effect === "obligation") {
          if (!nonEmpty(row.obligation_json)) {
            return unverifiedEvidence(sourceRef, "malformed_obligation");
          }
          try {
            obligation = JSON.parse(row.obligation_json);
          } catch {
            return unverifiedEvidence(sourceRef, "malformed_obligation");
          }
          if (!isObject(obligation)) {
            return unverifiedEvidence(sourceRef, "malformed_obligation");
          }
        }

        records.push({
          restriction_ref: row.restriction_ref,
          subject_actor_ref: row.subject_actor_ref ?? null,
          resource_type: row.resource_type ?? null,
          resource_ref: row.resource_ref ?? null,
          action: row.action ?? null,
          effect: row.effect,
          restriction_key: row.restriction_key,
          obligation,
          authority_ref: row.authority_ref,
          provenance_ref: row.provenance_ref,
          reason: row.reason,
          valid_from: row.valid_from,
          valid_until: row.valid_until ?? null
        });
      }

      const observedAt = new Date(
        Math.min(scope.requestMs, clock.getTime())
      ).toISOString();
      const defaultUntil = new Date(
        clock.getTime() + defaultValidityHorizonMs
      ).toISOString();

      const window = computeEvidenceWindow(
        records,
        scope.requestTime,
        defaultUntil
      );

      if (!window) {
        return unverifiedEvidence(sourceRef, "invalid_validity_window");
      }

      return verifiedEvidence({
        sourceRef,
        observedAt,
        validFrom: window.validFrom,
        validUntil: window.validUntil,
        value: records
      });
    } catch {
      return unverifiedEvidence(sourceRef, "query_failed");
    }
  }

  async function delegations(context) {
    const sourceRef = "sqlite:authorization_delegations";
    const scope = resolveQueryScope(context);
    const clock = resolveClock();

    if (!scope || !clock) {
      return unverifiedEvidence(sourceRef, "invalid_query_context");
    }

    try {
      const rows = database.prepare(`
        SELECT
          delegation_ref,
          delegator_actor_ref,
          delegate_actor_ref,
          action,
          resource_type,
          resource_ref,
          purpose,
          valid_from,
          valid_until,
          re_delegation_allowed,
          authority_ref,
          provenance_ref,
          reason
        FROM authorization_delegations
        WHERE tenant_id = ?
          AND scope_type = ?
          AND institution_id IS ?
          AND platform_system_scope IS ?
          AND delegate_actor_ref = ?
          AND action = ?
          AND status = 'active'
          AND (resource_ref IS NULL OR resource_ref = ?)
          AND (? IS NULL OR purpose = ?)
      `).all(
        scope.tenantId,
        scope.scopeType,
        scope.institutionId,
        scope.platformSystemScope,
        scope.actorRef,
        scope.action,
        scope.resourceRef,
        scope.purpose,
        scope.purpose
      );

      const records = rows
        .filter((row) =>
          isValidWindow(row.valid_from, row.valid_until, scope.requestMs)
        )
        .map((row) => ({
          delegation_ref: row.delegation_ref,
          delegator_actor_ref: row.delegator_actor_ref,
          delegate_actor_ref: row.delegate_actor_ref,
          action: row.action,
          resource_type: row.resource_type,
          resource_ref: row.resource_ref ?? null,
          purpose: row.purpose,
          re_delegation_allowed: row.re_delegation_allowed === 1,
          authority_ref: row.authority_ref,
          provenance_ref: row.provenance_ref,
          reason: row.reason,
          valid_from: row.valid_from,
          valid_until: row.valid_until
        }));

      const observedAt = new Date(
        Math.min(scope.requestMs, clock.getTime())
      ).toISOString();
      const defaultUntil = new Date(
        clock.getTime() + defaultValidityHorizonMs
      ).toISOString();

      const window = computeEvidenceWindow(
        records,
        scope.requestTime,
        defaultUntil
      );

      if (!window) {
        return unverifiedEvidence(sourceRef, "invalid_validity_window");
      }

      return verifiedEvidence({
        sourceRef,
        observedAt,
        validFrom: window.validFrom,
        validUntil: window.validUntil,
        value: records
      });
    } catch {
      return unverifiedEvidence(sourceRef, "query_failed");
    }
  }

  return registerProductionProvenance(Object.freeze({
    permissions,
    relationships,
    restrictions,
    delegations
  }), {
    kind: PROVENANCE_KIND.POLICY_INFORMATION_PROVIDERS,
    sourceModule: "src/authorization/sqlite-policy-information-point.mjs",
    ownerToken: database
  });
}
