import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveTrustedAuthorizationContext,
  TRUSTED_CONTEXT_STATUS,
  TRUSTED_CONTEXT_FAILURE
} from "../../src/authorization/trusted-context.mjs";
import {
  evaluateAuthorizationDecision,
  AUTHORIZATION_OUTCOME
} from "../../src/authorization/policy-decision-point.mjs";
import {
  enforceAuthorizationDecision,
  ENFORCEMENT_STATUS
} from "../../src/authorization/policy-enforcement-point.mjs";

const request = {
  decision_request_id: "integration-request-001",
  actor_ref: "forged-client-actor",
  actor_type: "person",
  action: "learner.record.read",
  resource_ref: "resource-001",
  tenant_context: "tenant-001",
  institution_context: "institution-001",
  purpose: "instruction",
  request_time: "2026-11-19T16:00:00.000Z",
  enforcement_context: "pep-001",
  evidence_references: []
};

const now = () => new Date("2026-11-19T16:00:00.000Z");

const testPolicyAuthorityResolver = {
  async resolve({ trustedContext: ctx }) {
    const res = ctx.resource;
    const isPlatform = res.record_scope === "platform_system_scoped" || Boolean(res.platform_system_scope);
    return {
      status: "RESOLVED",
      resolved: true,
      authorization_granted: false,
      policy_set_ref: "policy-set-001",
      policy_key: "default-policy-key",
      policy_version_ref: "policy-version-001",
      policy_version: "policy-set-v1",
      policy_content_digest: "sha256:" + "b".repeat(64),
      policy_references: ["policy-001"],
      approval_refs: ["approval-001"],
      publication_event_ref: "pub-event-001",
      publication_history_revision: "pub-rev-001",
      governance_policy_ref: "gov-policy-001",
      governance_policy_version: "gov-v1",
      policy_document: { rules: [] },
      scope: {
        tenantId: ctx.tenant.tenant_id,
        scopeType: isPlatform ? "platform_system" : "institution",
        institutionId: isPlatform ? null : res.record_owner_institution_id,
        platformSystemScope: isPlatform ? res.platform_system_scope : null
      }
    };
  }
};

async function verifyTestPolicyAuthorityCurrent({ policyAuthority }) {
  return {
    verified: true,
    current: true,
    ...structuredClone(policyAuthority)
  };
}


function trustedProviders(overrides = {}) {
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
      record_owner_institution_id: "institution-002"
    }),
    ...overrides
  };
}

function policyProviders(overrides = {}) {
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

  return {
    permissions: async () => evidence(
      [{ permission: "learner.record.read" }],
      "permission-source-001"
    ),
    relationships: async () => evidence(
      [{ relationship: "teacher_of", subject_ref: "learner-001" }],
      "relationship-source-001"
    ),
    restrictions: async () => evidence([], "restriction-source-001"),
    delegations: async () => evidence([], "delegation-source-001"),
    policyMetadata: async () => evidence({
      policy_version: "policy-set-v1",
      policy_references: ["policy-001"]
    }, "policy-source-001"),
    ...overrides
  };
}

const policyResult = {
  reason_code: "explicit_policy_permit",
  policy_references: ["policy-001"],
  policy_version: "policy-set-v1",
  evidence_references: ["permission-source-001"],
  enforcement_point_ref: "pep-001",
  validity: {
    valid_from: "2026-11-19T15:00:00.000Z",
    valid_until: "2026-11-19T17:00:00.000Z"
  },
  obligations: []
};

async function resolveContext(input = request, overrides = {}) {
  return resolveTrustedAuthorizationContext(
    input,
    trustedProviders(overrides)
  );
}

test("trusted context through PIP, PDP and PEP executes only the explicitly permitted operation", async () => {
  const trusted = await resolveContext();

  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(trusted.actor.actor_ref, "authenticated-actor");
  assert.notEqual(trusted.actor.actor_ref, request.actor_ref);

  let evaluatorContext;
  const decision = await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
    request,
    trustedContext: trusted,
    policyInformationProviders: policyProviders(),
    policyEvaluator: async (context) => {
      evaluatorContext = context;
      return {
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      };
    },
    idFactory: () => "integration-decision-001",
    now
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.equal(evaluatorContext.requesting_institution_id, "institution-001");
  assert.equal(evaluatorContext.resource_owner_institution_id, "institution-002");
  assert.equal(decision.decision_evidence.actor_ref, "authenticated-actor");
  assert.deepEqual(decision.decision_evidence.resource_scope, {
    type: "institution_scoped",
    requesting_institution_id: "institution-001",
    resource_owner_institution_id: "institution-002"
  });
  assert.deepEqual(decision.decision_evidence.principal, { type: "person" });

  const operationContext = {
    actor_ref: trusted.actor.actor_ref,
    action: request.action,
    resource_ref: trusted.resource.resource_ref,
    tenant_id: trusted.tenant.tenant_id,
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id: trusted.institutional_membership.institution_id,
      resource_owner_institution_id: trusted.resource.record_owner_institution_id
    },
    principal: { type: "person" }
  };

  let executions = 0;
  const enforcement = await enforceAuthorizationDecision({
    decision,
    operationContext,
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyPolicyAuthorityCurrent: verifyTestPolicyAuthorityCurrent,
    now,
    executeOperation: async (context) => {
      executions += 1;
      assert.equal(context.actor_ref, "authenticated-actor");
      assert.deepEqual(context.resource_scope, {
        type: "institution_scoped",
        requesting_institution_id: "institution-001",
        resource_owner_institution_id: "institution-002"
      });
      assert.deepEqual(context.principal, { type: "person" });
      return { operation_id: "integration-operation-001" };
    }
  });

  assert.equal(enforcement.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(enforcement.executed, true);
  assert.equal(executions, 1);
});

test("cross-tenant resource ownership prevents policy evaluation", async () => {
  const trusted = await resolveContext(request, {
    resolveResource: async () => ({
      verified: true,
      resource_ref: "resource-001",
      tenant_id: "tenant-999",
      record_owner_institution_id: "institution-002"
    })
  });

  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.INDETERMINATE);
  assert.equal(trusted.reason, TRUSTED_CONTEXT_FAILURE.TENANT_BOUNDARY_MISMATCH);

  let evaluatorCalls = 0;
  if (trusted.status === TRUSTED_CONTEXT_STATUS.RESOLVED) {
    await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
      request,
      trustedContext: trusted,
      policyInformationProviders: policyProviders(),
      policyEvaluator: async () => {
        evaluatorCalls += 1;
        return { outcome: AUTHORIZATION_OUTCOME.PERMIT, ...policyResult };
      },
      now
    });
  }

  assert.equal(evaluatorCalls, 0);
});

test("an inactive membership at one institution does not invalidate an independent active membership", async () => {
  const institutionARequest = {
    ...request,
    institution_context: "institution-A"
  };
  const institutionBRequest = {
    ...request,
    institution_context: "institution-B"
  };

  const membershipProvider = async (input) => ({
    verified: true,
    active: input.institution_context !== "institution-A",
    actor_ref: "authenticated-actor",
    tenant_id: "tenant-001",
    institution_id: input.institution_context,
    membership_ref: "membership-" + input.institution_context
  });

  const institutionA = await resolveContext(institutionARequest, {
    resolveInstitutionMembership: async () => membershipProvider(institutionARequest)
  });

  const institutionB = await resolveContext(institutionBRequest, {
    resolveInstitutionMembership: async () => membershipProvider(institutionBRequest)
  });

  assert.equal(institutionA.status, TRUSTED_CONTEXT_STATUS.INDETERMINATE);
  assert.equal(institutionA.reason, TRUSTED_CONTEXT_FAILURE.MEMBERSHIP_INACTIVE);
  assert.equal(institutionB.status, TRUSTED_CONTEXT_STATUS.RESOLVED);
  assert.equal(institutionB.institutional_membership.institution_id, "institution-B");
});

test("expired policy information prevents PDP permission", async () => {
  const trusted = await resolveContext();
  assert.equal(trusted.status, TRUSTED_CONTEXT_STATUS.RESOLVED);

  const expiredProviders = policyProviders({
    permissions: async () => ({
      verified: true,
      source_ref: "permission-source-expired",
      observed_at: "2026-11-19T14:00:00.000Z",
      valid_from: "2026-11-19T13:00:00.000Z",
      valid_until: "2026-11-19T15:00:00.000Z",
      value: [{ permission: "learner.record.read" }]
    })
  });

  let evaluatorCalls = 0;
  const decision = await evaluateAuthorizationDecision({
    policyAuthorityResolver: testPolicyAuthorityResolver,
    request,
    trustedContext: trusted,
    policyInformationProviders: expiredProviders,
    policyEvaluator: async () => {
      evaluatorCalls += 1;
      return {
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        ...structuredClone(policyResult)
      };
    },
    now
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(evaluatorCalls, 0);
});
