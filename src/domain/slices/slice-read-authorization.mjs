// Shared fail-closed authorization for domain slice reads.
//
// Every read of learner, family, safeguarding or institutional data goes through
// the UEP authorization service and the domain data boundary, the same way slice
// writes do. Tenant and institution come from the caller's context, never from
// separate arguments, so a caller cannot read another institution's data by
// naming it. A read touching several domains' namespaces is checked per domain.

function requireContextString(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_CONTEXT: ${field} is required for an authorized read.`);
  }
}

export async function authorizeSliceRead({ sharedServices, dataBoundary, context, action, resourceRef, targets }) {
  if (!context || typeof context !== "object") {
    throw new Error("INVALID_CONTEXT: Execution context is required for an authorized read.");
  }
  requireContextString(context.tenant_id, "context.tenant_id");
  requireContextString(context.institution_id, "context.institution_id");
  requireContextString(context.actor_ref, "context.actor_ref");
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new Error("INVALID_READ_TARGETS: At least one domain namespace must be named.");
  }

  const label = `${targets.map((t) => t.domainId).join("+")} ${action}`;
  if (context.authenticated === false) {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${label} denied (UNAUTHENTICATED).`);
  }
  if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${label} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
  }
  if (typeof dataBoundary?.guardRead !== "function") {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${label} denied (DATA_BOUNDARY_UNAVAILABLE).`);
  }

  const actorContext = {
    actor_ref: context.actor_ref,
    tenant_id: context.tenant_id,
    institution_id: context.institution_id,
    roles: Array.isArray(context.roles) ? context.roles : [],
    authenticated: true,
  };
  const scope = { tenant_id: context.tenant_id, institution_id: context.institution_id };

  const evidenceRefs = [];
  for (const { domainId, namespace } of targets) {
    let authz;
    try {
      authz = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: domainId,
        action,
        resource_ref: resourceRef,
        actor_context: actorContext,
        execution_mode: "ONLINE",
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "authorization_provider_error";
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${label} denied (${reason}).`);
    }
    if (!authz || authz.permitted !== true) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${label} denied.`);
    }
    await dataBoundary.guardRead({ requesting_domain_id: domainId, namespace, scope, actor_context: actorContext });
    evidenceRefs.push(authz.evidence_ref ?? authz.decision_id ?? null);
  }

  return Object.freeze({ tenant_id: context.tenant_id, institution_id: context.institution_id, evidence_refs: Object.freeze(evidenceRefs) });
}
