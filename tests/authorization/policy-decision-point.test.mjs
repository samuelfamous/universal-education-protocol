import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateAuthorizationDecision,
  AUTHORIZATION_OUTCOME,
  PDP_FAILURE
} from "../../src/authorization/policy-decision-point.mjs";
import { TRUSTED_CONTEXT_STATUS } from "../../src/authorization/trusted-context.mjs";

const request = {
  decision_request_id: "decision-request-001",
  actor_ref: "untrusted-actor-claim",
  action: "learner.record.read",
  resource_ref: "resource-001",
  request_time: "2026-11-19T15:00:00Z",
  correlation_id: "correlation-001"
};

const trustedContext = {
  status: TRUSTED_CONTEXT_STATUS.RESOLVED,
  trusted: true,
  actor: {
    actor_ref: "authenticated-actor",
    actor_type: "person"
  },
  tenant: {
    tenant_id: "tenant-001"
  },
  institutional_membership: {
    actor_ref: "authenticated-actor",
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

const policyMetadata = {
  policy_references: ["policy-001"],
  policy_version: "policy-set-v1",
  evidence_references: ["permission-evidence-001"],
  enforcement_point_ref: "pep-001",
  validity: {
    valid_from: "2020-01-01T00:00:00.000Z",
    valid_until: "2099-01-01T00:00:00.000Z"
  },
  obligations: []
};

function permitEvaluator(overrides = {}) {
  return async () => ({
    outcome: AUTHORIZATION_OUTCOME.PERMIT,
    reason_code: "explicit_policy_permit",
    ...structuredClone(policyMetadata),
    ...overrides
  });
}

function policyInformationProviders() {
  function evidence(value, sourceRef) {
    return {
      verified: true,
      source_ref: sourceRef,
      observed_at: "2026-11-19T15:00:00.000Z",
      valid_from: "2020-01-01T00:00:00.000Z",
      valid_until: "2099-01-01T00:00:00.000Z",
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
    }, "policy-source-001")
  };
}

test("returns permit only when the policy evaluator explicitly permits", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-001",
    now: () => new Date("2026-11-19T15:00:00.000Z")
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.equal(result.decision_evidence.decision_id, "decision-001");
  assert.equal(result.decision_evidence.actor_ref, "authenticated-actor");
  assert.equal(result.decision_evidence.tenant_scope, "tenant-001");
  assert.equal(result.decision_evidence.institution_scope, "institution-001");
  assert.equal(result.decision_evidence.resource_ref, "resource-001");
  assert.equal(result.decision_evidence.policy_version, "policy-set-v1");
  assert.equal(result.decision_evidence.enforcement_point_ref, "pep-001");
  assert.deepEqual(result.decision_evidence.validity, policyMetadata.validity);
  assert.equal(result.decision_evidence.evaluated_at, "2026-11-19T15:00:00.000Z");
});

test("rejects a decision timestamp earlier than the authorization request", async () => {
  let clockCalls = 0;

  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-clock-rollback",
    now: () => {
      clockCalls += 1;
      return new Date(
        clockCalls <= 2
          ? "2026-11-19T15:00:00.000Z"
          : "2026-11-19T14:59:00.000Z"
      );
    }
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(result.reason, PDP_FAILURE.INVALID_DECISION_METADATA);
});

test("rejects a decision timestamp earlier than PIP evidence evaluation", async () => {
  let clockCalls = 0;

  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-before-pip-completion",
    now: () => {
      clockCalls += 1;
      return new Date(
        clockCalls <= 2
          ? "2026-11-19T15:01:00.000Z"
          : "2026-11-19T15:00:00.000Z"
      );
    }
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(result.reason, PDP_FAILURE.INVALID_DECISION_METADATA);
});

test("does not trust the actor reference supplied in the request", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-002"
  });

  assert.equal(result.decision_evidence.actor_ref, "authenticated-actor");
  assert.notEqual(result.decision_evidence.actor_ref, request.actor_ref);
});

test("keeps requesting institution separate from resource owner institution", async () => {
  let receivedContext;

  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: async (context) => {
      receivedContext = context;
      return {
        outcome: AUTHORIZATION_OUTCOME.PERMIT,
        reason_code: "explicit_cross_institution_policy_permit",
        ...structuredClone(policyMetadata)
      };
    },
    idFactory: () => "decision-003"
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.equal(receivedContext.requesting_institution_id, "institution-001");
  assert.equal(receivedContext.resource_owner_institution_id, "institution-002");
  assert.equal(result.decision_evidence.institution_scope, "institution-001");
  assert.equal(result.decision_evidence.resource_owner_institution_scope, "institution-002");
});

test("returns deny when policy explicitly denies", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      outcome: AUTHORIZATION_OUTCOME.DENY,
      reason_code: "explicit_policy_deny"
    }),
    idFactory: () => "decision-004"
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.DENY);
});

test("returns step-up required when policy requires additional verification", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      outcome: AUTHORIZATION_OUTCOME.STEP_UP_REQUIRED,
      reason_code: "additional_assurance_required",
      obligations: [{
        type: "step_up",
        requirement: "complete_additional_verification"
      }]
    }),
    idFactory: () => "decision-005"
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.STEP_UP_REQUIRED);
});

test("returns indeterminate when trusted context is missing", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(result.reason, PDP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
});

test("returns indeterminate when trusted context is not resolved", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext: {
      status: TRUSTED_CONTEXT_STATUS.INDETERMINATE,
      trusted: false
    },
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
});

test("returns indeterminate when resource and request do not match", async () => {
  const result = await evaluateAuthorizationDecision({
    request: { ...request, resource_ref: "resource-002" },
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.reason, PDP_FAILURE.CONTEXT_RESOURCE_MISMATCH);
});

test("returns indeterminate when resource tenant differs from trusted tenant", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext: {
      ...trustedContext,
      resource: {
        ...trustedContext.resource,
        tenant_id: "tenant-002"
      }
    },
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.reason, PDP_FAILURE.CONTEXT_RESOURCE_MISMATCH);
});

test("returns indeterminate when resource owner institution is unresolved", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext: {
      ...trustedContext,
      resource: {
        ...trustedContext.resource,
        record_owner_institution_id: undefined
      }
    },
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.reason, PDP_FAILURE.RESOURCE_OWNER_UNRESOLVED);
});

test("returns indeterminate when membership actor does not match trusted actor", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext: {
      ...trustedContext,
      institutional_membership: {
        ...trustedContext.institutional_membership,
        actor_ref: "different-actor"
      }
    },
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.reason, PDP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
});

test("returns indeterminate when policy evaluator is missing", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext
  });

  assert.equal(result.reason, PDP_FAILURE.POLICY_EVALUATOR_UNAVAILABLE);
});

test("returns indeterminate when policy evaluation throws", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: async () => {
      throw new Error("policy provider unavailable");
    }
  });

  assert.equal(result.reason, PDP_FAILURE.POLICY_EVALUATION_FAILED);
});

test("returns indeterminate for an unknown policy outcome", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      outcome: "ALLOW"
    })
  });

  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("returns indeterminate for a permit without policy references", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      policy_references: []
    })
  });

  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("returns indeterminate for a permit without evidence references", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      evidence_references: []
    })
  });

  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("returns indeterminate when policy version is missing", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      policy_version: ""
    })
  });

  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("returns indeterminate when enforcement point identity is missing", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      enforcement_point_ref: ""
    })
  });

  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("returns indeterminate when policy validity is missing", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      validity: undefined
    })
  });

  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("returns indeterminate for malformed policy results", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      outcome: AUTHORIZATION_OUTCOME.DENY,
      reason_code: ""
    })
  });

  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("decision evidence and nested collections are immutable", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      obligations: [{ type: "audit" }]
    }),
    idFactory: () => "decision-006"
  });

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.decision_evidence), true);
  assert.equal(Object.isFrozen(result.decision_evidence.policy_references), true);
  assert.equal(Object.isFrozen(result.decision_evidence.obligations[0]), true);
  assert.equal(Object.isFrozen(result.decision_evidence.validity), true);
});

test("decision evidence preserves correlation identifier", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-007"
  });

  assert.equal(result.decision_evidence.correlation_id, "correlation-001");
});

test("does not produce decision evidence when decision metadata is invalid", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "",
    now: () => new Date("invalid")
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(result.reason, PDP_FAILURE.POLICY_INFORMATION_UNAVAILABLE);
  assert.equal(result.decision_evidence, undefined);
});

test("does not claim to execute or accept an institutional operation", async () => {
  const result = await evaluateAuthorizationDecision({
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-008"
  });

  assert.equal(result.executed, undefined);
  assert.equal(result.accepted, undefined);
});
