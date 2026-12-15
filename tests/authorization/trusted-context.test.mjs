import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveTrustedAuthorizationContext,
  TRUSTED_CONTEXT_STATUS,
  TRUSTED_CONTEXT_FAILURE
} from "../../src/authorization/trusted-context.mjs";

const request = {
  decision_request_id: "decision-001",
  actor_ref: "forged-actor",
  actor_type: "person",
  action: "learner.record.read",
  resource_ref: "resource-001",
  tenant_context: "tenant-001",
  institution_context: "institution-001",
  request_time: "2026-11-19T15:00:00Z",
  enforcement_context: "pep-001",
  evidence_references: []
};

function providers(overrides = {}) {
  return {
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "authenticated-actor",
      actor_type: "person"
    }),
    resolveTenantContext: async () => ({
      verified: true,
      active: true,
      tenant_id: "tenant-001"
    }),
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: true,
      actor_ref: "authenticated-actor",
      tenant_id: "tenant-001",
      institution_id: "institution-001",
      membership_ref: "membership-001"
    }),
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_owner_institution_id: "institution-001"
    }),
    ...overrides
  };
}

test("resolves trusted context using independently supplied actor identity", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers());
  assert.equal(result.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(result.trusted, true);
  assert.equal(result.actor.actor_ref, "authenticated-actor");
  assert.notEqual(result.actor.actor_ref, request.actor_ref);
});

test("rejects an unverified authenticated actor", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: false,
      active: true,
      actor_ref: "forged-actor"
    })
  }));
  assert.equal(result.status, TRUSTED_CONTEXT_STATUS.INDETERMINATE);
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.ACTOR_UNVERIFIED);
});

test("rejects an inactive account", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: false,
      actor_ref: "authenticated-actor"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.ACCOUNT_INACTIVE);
});

test("rejects an unverified tenant context", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveTenantContext: async () => ({
      verified: false,
      active: true,
      tenant_id: "tenant-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.TENANT_CONTEXT_UNVERIFIED);
});

test("rejects an inactive tenant context", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveTenantContext: async () => ({
      verified: true,
      active: false,
      tenant_id: "tenant-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.TENANT_CONTEXT_UNVERIFIED);
});

test("rejects an unverified institutional membership", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveInstitutionMembership: async () => ({
      verified: false,
      active: true,
      actor_ref: "authenticated-actor",
      tenant_id: "tenant-001",
      institution_id: "institution-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.MEMBERSHIP_UNVERIFIED);
});

test("rejects an inactive institutional membership", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: false,
      actor_ref: "authenticated-actor",
      tenant_id: "tenant-001",
      institution_id: "institution-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.MEMBERSHIP_INACTIVE);
});

test("rejects membership belonging to a different actor", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: true,
      actor_ref: "another-actor",
      tenant_id: "tenant-001",
      institution_id: "institution-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.INSTITUTION_BOUNDARY_UNRESOLVED);
});

test("rejects membership belonging to a different tenant", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: true,
      actor_ref: "authenticated-actor",
      tenant_id: "tenant-002",
      institution_id: "institution-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.INSTITUTION_BOUNDARY_UNRESOLVED);
});

test("rejects a resource owned by a different tenant", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-002",
      record_owner_institution_id: "institution-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.TENANT_BOUNDARY_MISMATCH);
});

test("rejects an unverified resource", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveResource: async () => ({
      verified: false,
      resource_ref: "resource-001",
      tenant_id: "tenant-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.RESOURCE_UNVERIFIED);
});

test("rejects a resource reference different from the requested resource", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "different-resource",
      tenant_id: "tenant-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.RESOURCE_UNVERIFIED);
});

test("rejects a missing trusted provider", async () => {
  const incomplete = providers();
  delete incomplete.resolveResource;
  const result = await resolveTrustedAuthorizationContext(request, incomplete);
  assert.equal(result.status, TRUSTED_CONTEXT_STATUS.INDETERMINATE);
  assert.equal(result.trusted, false);
});

test("provider exceptions fail closed", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveResource: async () => {
      throw new Error("simulated provider outage");
    }
  }));
  assert.equal(result.status, TRUSTED_CONTEXT_STATUS.INDETERMINATE);
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.PROVIDER_FAILURE);
});

test("resolved context is immutable", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers());
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.actor), true);
  assert.equal(Object.isFrozen(result.tenant), true);
  assert.equal(Object.isFrozen(result.institutional_membership), true);
  assert.equal(Object.isFrozen(result.resource), true);
});

test("trusted context resolution does not grant authorization", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers());
  assert.equal(result.authorized, undefined);
  assert.equal(result.decision, undefined);
});

test("rejects an unsupported authenticated principal type", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "authenticated-actor",
      actor_type: "unknown"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.PRINCIPAL_TYPE_UNSUPPORTED);
});

test("resolves a platform/system resource using an exact tenant, scope and action grant", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_scope: "platform_system_scoped",
      platform_system_scope: "assessment-platform"
    }),
    resolvePlatformSystemAuthority: async () => ({
      verified: true,
      active: true,
      authority_ref: "platform-grant-001",
      actor_ref: "authenticated-actor",
      tenant_id: "tenant-001",
      platform_system_scope: "assessment-platform",
      action: request.action,
      permitted_actions: [request.action],
      accountable_owner_ref: "platform-owner-001"
    })
  }));
  assert.equal(result.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(result.resource.record_scope, "platform_system_scoped");
  assert.equal(result.resource.platform_system_scope, "assessment-platform");
  assert.equal(result.institutional_membership, undefined);
  assert.equal(result.platform_system_authority.authority_ref, "platform-grant-001");
  assert.deepEqual(
    result.platform_system_authority.permitted_actions,
    [request.action]
  );
  assert.equal(
    Object.isFrozen(result.platform_system_authority.permitted_actions),
    true
  );
});

test("rejects a platform/system grant for a different scope", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_scope: "platform_system_scoped",
      platform_system_scope: "assessment-platform"
    }),
    resolvePlatformSystemAuthority: async () => ({
      verified: true,
      active: true,
      authority_ref: "platform-grant-001",
      actor_ref: "authenticated-actor",
      tenant_id: "tenant-001",
      platform_system_scope: "other-system",
      action: request.action,
      permitted_actions: [request.action],
      accountable_owner_ref: "platform-owner-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.PLATFORM_AUTHORITY_MISMATCH);
});

test("rejects a platform/system resource with a conflicting institution owner", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_scope: "platform_system_scoped",
      platform_system_scope: "assessment-platform",
      record_owner_institution_id: "institution-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.RESOURCE_SCOPE_CONFLICT);
});

test("requires independently verified service-principal authority", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "service-actor",
      actor_type: "service"
    }),
                                                                          resolveInstitutionMembership: async () => ({
                                                                            verified: true,
                                                                            active: true,
                                                                            actor_ref: "service-actor",
                                                                            tenant_id: "tenant-001",
                                                                            institution_id: "institution-001",
                                                                            membership_ref: "service-membership-001"
                                                                          })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.SERVICE_PRINCIPAL_UNAVAILABLE);
});

test("resolves a service principal only with its own tenant-bound authority", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "service-actor",
      actor_type: "service"
    }),
                                                                          resolveInstitutionMembership: async () => ({
                                                                            verified: true,
                                                                            active: true,
                                                                            actor_ref: "service-actor",
                                                                            tenant_id: "tenant-001",
                                                                            institution_id: "institution-001",
                                                                            membership_ref: "service-membership-001"
                                                                          }),
    resolveServicePrincipal: async () => ({
      verified: true,
      active: true,
      service_principal_ref: "service-001",
      actor_ref: "service-actor",
      tenant_id: "tenant-001",
      accountable_owner_ref: "owner-001",
      permitted_actions: [request.action],
      institution_id: "institution-001"
    })
  }));
  assert.equal(result.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(result.service_principal.service_principal_ref, "service-001");
  assert.equal(result.service_principal.institution_id, "institution-001");
});

test("rejects service authority that attempts to borrow another tenant", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "service-actor",
      actor_type: "service"
    }),
                                                                          resolveInstitutionMembership: async () => ({
                                                                            verified: true,
                                                                            active: true,
                                                                            actor_ref: "service-actor",
                                                                            tenant_id: "tenant-001",
                                                                            institution_id: "institution-001",
                                                                            membership_ref: "service-membership-001"
                                                                          }),
    resolveServicePrincipal: async () => ({
      verified: true,
      active: true,
      service_principal_ref: "service-001",
      actor_ref: "service-actor",
      tenant_id: "tenant-002",
      accountable_owner_ref: "owner-001",
      permitted_actions: [request.action],
      institution_id: "institution-001"
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.SERVICE_AUTHORITY_MISMATCH);
});


test("rejects an institution-scoped service without explicit institution authority", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "service-actor",
      actor_type: "service"
    }),
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: true,
      actor_ref: "service-actor",
      tenant_id: "tenant-001",
      institution_id: "institution-001",
      membership_ref: "service-membership-001"
    }),
    resolveServicePrincipal: async () => ({
      verified: true,
      active: true,
      service_principal_ref: "service-001",
      actor_ref: "service-actor",
      tenant_id: "tenant-001",
      accountable_owner_ref: "owner-001",
      permitted_actions: [request.action]
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.SERVICE_AUTHORITY_MISMATCH);
});

test("resolves a platform-scoped service only with exact platform authority", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "service-actor",
      actor_type: "service"
    }),
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_scope: "platform_system_scoped",
      platform_system_scope: "assessment-platform"
    }),
    resolvePlatformSystemAuthority: async () => ({
      verified: true,
      active: true,
      authority_ref: "platform-grant-001",
      actor_ref: "service-actor",
      tenant_id: "tenant-001",
      platform_system_scope: "assessment-platform",
      action: request.action,
      permitted_actions: [request.action],
      accountable_owner_ref: "platform-owner-001"
    }),
    resolveServicePrincipal: async () => ({
      verified: true,
      active: true,
      service_principal_ref: "service-001",
      actor_ref: "service-actor",
      tenant_id: "tenant-001",
      platform_system_scope: "assessment-platform",
      accountable_owner_ref: "owner-001",
      permitted_actions: [request.action]
    })
  }));
  assert.equal(result.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(result.service_principal.platform_system_scope, "assessment-platform");
});

test("rejects a platform-scoped service with a different platform scope", async () => {
  const result = await resolveTrustedAuthorizationContext(request, providers({
    resolveAuthenticatedActor: async () => ({
      verified: true,
      active: true,
      actor_ref: "service-actor",
      actor_type: "service"
    }),
    resolveResource: async () => ({
      verified: true,
      resource_type: "institutional_record",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_scope: "platform_system_scoped",
      platform_system_scope: "assessment-platform"
    }),
    resolvePlatformSystemAuthority: async () => ({
      verified: true,
      active: true,
      authority_ref: "platform-grant-001",
      actor_ref: "service-actor",
      tenant_id: "tenant-001",
      platform_system_scope: "assessment-platform",
      action: request.action,
      permitted_actions: [request.action],
      accountable_owner_ref: "platform-owner-001"
    }),
    resolveServicePrincipal: async () => ({
      verified: true,
      active: true,
      service_principal_ref: "service-001",
      actor_ref: "service-actor",
      tenant_id: "tenant-001",
      platform_system_scope: "other-platform",
      accountable_owner_ref: "owner-001",
      permitted_actions: [request.action]
    })
  }));
  assert.equal(result.reason, TRUSTED_CONTEXT_FAILURE.SERVICE_AUTHORITY_MISMATCH);
});
