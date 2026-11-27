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
