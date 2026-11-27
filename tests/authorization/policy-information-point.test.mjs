import test from "node:test";
import assert from "node:assert/strict";
import {
  resolvePolicyInformation,
  PIP_STATUS,
  PIP_FAILURE
} from "../../src/authorization/policy-information-point.mjs";
import { TRUSTED_CONTEXT_STATUS } from "../../src/authorization/trusted-context.mjs";

const now = new Date("2026-11-19T16:00:00.000Z");

const trustedContext = {
  status: TRUSTED_CONTEXT_STATUS.RESOLVED,
  trusted: true,
  actor: { actor_ref: "actor-001", actor_type: "person" },
  tenant: { tenant_id: "tenant-001" },
  institutional_membership: {
    actor_ref: "actor-001",
    tenant_id: "tenant-001",
    institution_id: "institution-001",
    membership_ref: "membership-001"
  },
  resource: {
    resource_ref: "resource-001",
    tenant_id: "tenant-001",
    record_owner_institution_id: "institution-002"
  }
};

function evidence(value, sourceRef) {
  return {
    verified: true,
    source_ref: sourceRef,
    observed_at: "2026-11-19T15:59:00.000Z",
    valid_from: "2026-11-19T15:00:00.000Z",
    valid_until: "2026-11-19T17:00:00.000Z",
    value
  };
}

function providers(overrides = {}) {
  return {
    permissions: async () => evidence([{ permission: "learner.record.read" }], "permission-source-001"),
    relationships: async () => evidence([{ relationship: "teacher_of", subject_ref: "learner-001" }], "relationship-source-001"),
    restrictions: async () => evidence([{ restriction: "safeguarding_review_required" }], "restriction-source-001"),
    delegations: async () => evidence([], "delegation-source-001"),
    policyMetadata: async () => evidence({
      policy_version: "policy-set-v1",
      policy_references: ["policy-001"]
    }, "policy-source-001"),
    ...overrides
  };
}

function input(overrides = {}) {
  return {
    trustedContext,
    action: "learner.record.read",
    purpose: "instruction",
    requestTime: "2026-11-19T16:00:00.000Z",
    providers: providers(),
    now: () => now,
    ...overrides
  };
}

test("aggregates independently verified policy information", async () => {
  const result = await resolvePolicyInformation(input());
  assert.equal(result.status, PIP_STATUS.RESOLVED);
  assert.equal(result.resolved, true);
  assert.equal(result.authorization_granted, false);
  assert.equal(result.facts.permissions[0].permission, "learner.record.read");
  assert.equal(result.facts.policy_metadata.policy_version, "policy-set-v1");
  assert.equal(result.context.actor_ref, "actor-001");
  assert.equal(result.context.resource_owner_institution_id, "institution-002");
});

test("does not grant authorization when evidence is resolved", async () => {
  const result = await resolvePolicyInformation(input());
  assert.equal(result.authorization_granted, false);
  assert.equal(result.executed, undefined);
});

test("fails closed when a required provider is missing", async () => {
  const sourceProviders = providers();
  delete sourceProviders.relationships;
  const result = await resolvePolicyInformation(input({ providers: sourceProviders }));
  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.PROVIDER_UNAVAILABLE);
  assert.equal(result.source, "relationships");
});

test("rejects unverified provider evidence", async () => {
  const result = await resolvePolicyInformation(input({
    providers: providers({
      permissions: async () => ({ ...evidence([], "permission-source-001"), verified: false })
    })
  }));
  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.EVIDENCE_UNVERIFIED);
});

test("rejects evidence observed after the authorization request began", async () => {
  const result = await resolvePolicyInformation(input({
    requestTime: "2026-11-19T16:00:00.000Z",
    now: () => new Date("2026-11-19T16:01:00.000Z"),
    providers: providers({
      permissions: async () => ({
        ...evidence([], "permission-source-001"),
        observed_at: "2026-11-19T16:00:30.000Z"
      })
    })
  }));

  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.EVIDENCE_FROM_FUTURE);
});

test("rejects evidence that became valid after the authorization request began", async () => {
  const result = await resolvePolicyInformation(input({
    requestTime: "2026-11-19T16:00:00.000Z",
    now: () => new Date("2026-11-19T16:01:00.000Z"),
    providers: providers({
      permissions: async () => ({
        ...evidence([], "permission-source-001"),
        valid_from: "2026-11-19T16:00:30.000Z"
      })
    })
  }));

  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.EVIDENCE_NOT_YET_VALID);
});

test("rejects expired provider evidence", async () => {
  const result = await resolvePolicyInformation(input({
    providers: providers({
      permissions: async () => ({
        ...evidence([], "permission-source-001"),
        valid_until: "2026-11-19T15:00:00.000Z"
      })
    })
  }));
  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.EVIDENCE_EXPIRED);
});

test("rejects evidence observed in the future", async () => {
  const result = await resolvePolicyInformation(input({
    providers: providers({
      permissions: async () => ({
        ...evidence([], "permission-source-001"),
        observed_at: "2026-11-19T16:01:00.000Z"
      })
    })
  }));
  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.EVIDENCE_FROM_FUTURE);
});

test("provider exceptions fail closed", async () => {
  const result = await resolvePolicyInformation(input({
    providers: providers({
      relationships: async () => { throw new Error("provider unavailable"); }
    })
  }));
  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.PROVIDER_FAILURE);
  assert.equal(result.source, "relationships");
});

test("rejects trusted context with a mismatched membership tenant", async () => {
  const invalidContext = structuredClone(trustedContext);
  invalidContext.institutional_membership.tenant_id = "tenant-999";
  const result = await resolvePolicyInformation(input({ trustedContext: invalidContext }));
  assert.equal(result.status, PIP_STATUS.INDETERMINATE);
  assert.equal(result.reason, PIP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
});

test("uses authenticated identity from trusted context", async () => {
  let receivedContext;
  const context = {
    ...trustedContext,
    actor: { actor_ref: "authenticated-actor", actor_type: "person" },
    institutional_membership: {
      ...trustedContext.institutional_membership,
      actor_ref: "authenticated-actor"
    }
  };
  const result = await resolvePolicyInformation(input({
    trustedContext: context,
    providers: providers({
      permissions: async (providerContext) => {
        receivedContext = providerContext;
        return evidence([], "permission-source-001");
      }
    })
  }));
  assert.equal(result.status, PIP_STATUS.RESOLVED);
  assert.equal(receivedContext.actor_ref, "authenticated-actor");
});

test("resolved evidence and nested values are immutable", async () => {
  const result = await resolvePolicyInformation(input());
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.facts), true);
  assert.equal(Object.isFrozen(result.facts.permissions), true);
  assert.equal(Object.isFrozen(result.evidence), true);
});
