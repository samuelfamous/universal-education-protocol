export const DATA_ACCESS_MODE = Object.freeze({
  READ: "READ",
  WRITE: "WRITE"
});

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

export function createDomainDataBoundary({
  registry,
  lifecycleManager = null,
  authorizeDataAccess = null,
  nowFn = () => new Date().toISOString(),
  // A cross-domain read PERMIT may carry obligations (for example, fields to
  // withhold). They are only honoured if a verifier confirms them, so without
  // one such a read is refused. Production also refuses a PERMIT with no
  // decision evidence (items 59, 70 and 71 apply the same rules elsewhere).
  verifyObligations = null,
  requireDecisionEvidence = process.env.NODE_ENV === "production"
}) {
  if (!registry || typeof registry.getDomain !== "function" || typeof registry.assertNamespaceOwnership !== "function") {
    throw new TypeError("A valid universal domain registry is required.");
  }
  if (lifecycleManager !== null && typeof lifecycleManager.assertDomainAvailable !== "function") {
    throw new TypeError("lifecycleManager must be null or an object with assertDomainAvailable().");
  }
  if (authorizeDataAccess !== null && typeof authorizeDataAccess !== "function") {
    throw new TypeError("authorizeDataAccess must be null or a function.");
  }
  if (typeof nowFn !== "function") {
    throw new TypeError("nowFn must be a function.");
  }

  const auditTrail = [];

  function resolveNamespaceOwner(namespace) {
    const cleanNs = requireNonEmptyString(namespace, "namespace");
    for (const domain of registry.listDomains()) {
      if (domain.data_ownership.namespaces.includes(cleanNs)) {
        return { namespace: cleanNs, owner_domain: domain };
      }
    }
    throw new Error(`UNOWNED_DATA_NAMESPACE: Namespace "${cleanNs}" is not owned by any registered domain.`);
  }

  function validateScope({
    actor_context,
    scope,
    owner_domain,
    allow_cross_institution = false
  }) {
    if (!scope || typeof scope !== "object" || Array.isArray(scope)) {
      throw new TypeError("INVALID_DATA_SCOPE: scope must be a plain object.");
    }
    const scopeTenantId = requireNonEmptyString(scope.tenant_id, "scope.tenant_id");
    if (!actor_context || typeof actor_context !== "object" || Array.isArray(actor_context)) {
      throw new Error("UEP_AUTHORIZATION_DENIED: actor_context is required for domain data access.");
    }
    const actorTenantId = requireNonEmptyString(actor_context.tenant_id, "actor_context.tenant_id");
    if (actorTenantId !== scopeTenantId) {
      throw new Error(
        `TENANT_ISOLATION_VIOLATION: Actor tenant "${actorTenantId}" cannot access scope tenant "${scopeTenantId}".`
      );
    }

    const scopeInstitutionId = typeof scope.institution_id === "string" && scope.institution_id.trim().length > 0
      ? scope.institution_id.trim()
      : null;
    const actorInstitutionId = typeof actor_context.institution_id === "string" && actor_context.institution_id.trim().length > 0
      ? actor_context.institution_id.trim()
      : null;

    // An actor without a resolved institution (for example a tenant-level
    // administrator) does not implicitly gain access to institution-scoped records.
    if (
      owner_domain.authority.decision_owner === "institution" &&
      scopeInstitutionId &&
      actorInstitutionId !== scopeInstitutionId &&
      allow_cross_institution !== true
    ) {
      throw new Error(
        `INSTITUTION_SCOPE_VIOLATION: Actor institution "${actorInstitutionId}" cannot access institution "${scopeInstitutionId}" without explicit cross-institution allowance.`
      );
    }

    return Object.freeze({
      tenant_id: scopeTenantId,
      institution_id: scopeInstitutionId
    });
  }

  async function authorizeAccess({
    access_mode,
    requesting_domain_id,
    namespace,
    scope,
    actor_context,
    claim_authoritative_acceptance = false,
    allow_cross_institution = false
  }) {
    const mode = requireNonEmptyString(access_mode, "access_mode");
    if (mode !== DATA_ACCESS_MODE.READ && mode !== DATA_ACCESS_MODE.WRITE) {
      throw new Error(`INVALID_ACCESS_MODE: Unsupported access_mode "${mode}".`);
    }

    const reqDomainId = requireNonEmptyString(requesting_domain_id, "requesting_domain_id");
    const requestingDomain = registry.getDomain(reqDomainId);
    if (!requestingDomain) {
      throw new Error(`UNKNOWN_DOMAIN: Requesting domain "${reqDomainId}" is not registered.`);
    }

    if (claim_authoritative_acceptance === true) {
      throw new Error(
        `AUTHORITY_BOUNDARY_VIOLATION: Domain "${reqDomainId}" cannot manufacture authoritative_acceptance inside data boundary.`
      );
    }

    const { namespace: cleanNs, owner_domain: ownerDomain } = resolveNamespaceOwner(namespace);
    const normalizedScope = validateScope({
      actor_context,
      scope,
      owner_domain: ownerDomain,
      allow_cross_institution
    });

    if (lifecycleManager) {
      lifecycleManager.assertDomainAvailable(ownerDomain.domain_id);
    }

    const isSameDomain = reqDomainId === ownerDomain.domain_id;

    if (!isSameDomain && mode === DATA_ACCESS_MODE.WRITE) {
      throw new Error(
        `CROSS_DOMAIN_WRITE_FORBIDDEN: Domain "${reqDomainId}" cannot write to namespace "${cleanNs}" owned by "${ownerDomain.domain_id}".`
      );
    }

    let crossDomainEvidenceRef = null;
    if (!isSameDomain && mode === DATA_ACCESS_MODE.READ) {
      if (typeof authorizeDataAccess !== "function") {
        throw new Error(
          `CROSS_DOMAIN_READ_DENIED: Domain "${reqDomainId}" cannot read namespace "${cleanNs}" owned by "${ownerDomain.domain_id}" without an approved data-access policy.`
        );
      }
      const decision = await authorizeDataAccess({
        access_mode: DATA_ACCESS_MODE.READ,
        requesting_domain_id: reqDomainId,
        owner_domain_id: ownerDomain.domain_id,
        namespace: cleanNs,
        policy_scope: ownerDomain.authority.policy_scope,
        scope: normalizedScope,
        actor_context
      });
      if (!decision || decision.permitted !== true) {
        throw new Error(
          `CROSS_DOMAIN_READ_DENIED: Policy denied domain "${reqDomainId}" reading "${cleanNs}" (${decision?.reason ?? "DENY"}).`
        );
      }
      const denied = (reason) =>
        new Error(`CROSS_DOMAIN_READ_DENIED: Domain "${reqDomainId}" reading "${cleanNs}" (${reason}).`);
      const obligations = decision.obligations;
      const hasObligations =
        obligations !== undefined && obligations !== null && !(Array.isArray(obligations) && obligations.length === 0);
      if (hasObligations) {
        if (!Array.isArray(obligations)) throw denied("OBLIGATIONS_MALFORMED");
        if (typeof verifyObligations !== "function") throw denied("OBLIGATIONS_UNSATISFIED: OBLIGATION_VERIFIER_UNAVAILABLE");
        let verdict = null;
        try {
          verdict = await verifyObligations({
            obligations: structuredClone(obligations),
            requesting_domain_id: reqDomainId,
            owner_domain_id: ownerDomain.domain_id,
            namespace: cleanNs,
            scope: normalizedScope,
            actor_context
          });
        } catch {
          verdict = null;
        }
        if (!verdict || verdict.satisfied !== true || verdict.verified !== true) {
          throw denied("OBLIGATIONS_UNSATISFIED: OBLIGATION_VERIFICATION_FAILED");
        }
      }
      crossDomainEvidenceRef =
        typeof decision.evidence_ref === "string" && decision.evidence_ref.trim() !== "" ? decision.evidence_ref : null;
      if (crossDomainEvidenceRef === null && requireDecisionEvidence) {
        throw denied("DECISION_EVIDENCE_MISSING");
      }
    }

    const grant = Object.freeze({
      permitted: true,
      access_mode: mode,
      requesting_domain_id: reqDomainId,
      owner_domain_id: ownerDomain.domain_id,
      namespace: cleanNs,
      scope: normalizedScope,
      authority: ownerDomain.authority,
      evidence_ref: crossDomainEvidenceRef,
      granted_at: nowFn()
    });
    auditTrail.push(grant);
    return grant;
  }

  async function guardRead(params) {
    return authorizeAccess({ ...params, access_mode: DATA_ACCESS_MODE.READ });
  }

  async function guardWrite(params) {
    return authorizeAccess({ ...params, access_mode: DATA_ACCESS_MODE.WRITE });
  }

  function getBoundaryAuditTrail() {
    return Object.freeze(auditTrail.slice());
  }

  return Object.freeze({
    resolveNamespaceOwner,
    authorizeAccess,
    guardRead,
    guardWrite,
    getBoundaryAuditTrail
  });
}
