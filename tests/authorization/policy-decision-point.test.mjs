import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateAuthorizationDecision,
  AUTHORIZATION_OUTCOME,
  PDP_FAILURE
} from "../../src/authorization/policy-decision-point.mjs";
import { TRUSTED_CONTEXT_STATUS } from "../../src/authorization/trusted-context.mjs";

const pdpPolicyAuthorityResolver = {
  async resolve({ trustedContext: ctx }) {
    const res = ctx.resource;
    const isPlatform = res.record_scope === "platform_system_scoped" || Boolean(res.platform_system_scope);
    return {
      status: "RESOLVED",
      resolved: true,
      authorization_granted: false,
      policy_set_ref: "policy-set-001",
      policy_key: "learner-record-access",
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

function withResolver(opts) {
  return {
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    ...opts
  };
}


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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
  assert.deepEqual(result.decision_evidence.resource_scope, {
    type: "institution_scoped",
    requesting_institution_id: "institution-001",
    resource_owner_institution_id: "institution-002"
  });
  assert.equal(result.decision_evidence.resource_ref, "resource-001");
  assert.equal(result.decision_evidence.policy_version, "policy-set-v1");
  assert.equal(result.decision_evidence.enforcement_point_ref, "pep-001");
  assert.deepEqual(result.decision_evidence.validity, policyMetadata.validity);
  assert.equal(result.decision_evidence.evaluated_at, "2026-11-19T15:00:00.000Z");
});

test("does not issue a permit when policy validity ends at the evaluation time", async () => {
  const result = await evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      validity: {
        valid_from: "2026-11-19T14:00:00.000Z",
        valid_until: "2026-11-19T15:00:00.000Z"
      }
    }),
    idFactory: () => "decision-expired-at-evaluation",
    now: () => new Date("2026-11-19T15:00:00.000Z")
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
  assert.equal(result.decision_evidence, undefined);
});

test("rejects a zero-length policy validity interval", async () => {
  const result = await evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator({
      validity: {
        valid_from: "2026-11-19T15:00:00.000Z",
        valid_until: "2026-11-19T15:00:00.000Z"
      }
    }),
    idFactory: () => "decision-zero-length",
    now: () => new Date("2026-11-19T15:00:00.000Z")
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(result.reason, PDP_FAILURE.INVALID_POLICY_RESULT);
});

test("rejects a decision timestamp earlier than the authorization request", async () => {
  let clockCalls = 0;

  const result = await evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
  assert.deepEqual(result.decision_evidence.resource_scope, {
    type: "institution_scoped",
    requesting_institution_id: "institution-001",
    resource_owner_institution_id: "institution-002"
  });
});

test("returns deny when policy explicitly denies", async () => {
  const result = await evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    request,
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
  assert.equal(result.reason, PDP_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE);
});

test("returns indeterminate when trusted context is not resolved", async () => {
  const result = await evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    request: { ...request, resource_ref: "resource-002" },
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator()
  });

  assert.equal(result.reason, PDP_FAILURE.CONTEXT_RESOURCE_MISMATCH);
});

test("returns indeterminate when resource tenant differs from trusted tenant", async () => {
  const result = await evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    request,
    trustedContext
  });

  assert.equal(result.reason, PDP_FAILURE.POLICY_EVALUATOR_UNAVAILABLE);
});

test("returns indeterminate when policy evaluation throws", async () => {
  const result = await evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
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
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    request,
    trustedContext,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-008"
  });

  assert.equal(result.executed, undefined);
  assert.equal(result.accepted, undefined);
});

function v03PlatformTrustedContext(actorType = "person") {
  const context = structuredClone(trustedContext);
  context.actor = { actor_ref: "platform-actor-001", actor_type: actorType };
  delete context.institutional_membership;
  context.resource = {
    resource_ref: "resource-001",
    tenant_id: "tenant-001",
    record_scope: "platform_system_scoped",
    platform_system_scope: "platform.audit"
  };
  context.platform_system_authority = {
    actor_ref: "platform-actor-001",
    tenant_id: "tenant-001",
    platform_system_scope: "platform.audit",
    authority_ref: "platform-authority-001",
    accountable_owner_ref: "platform-owner-001",
    permitted_actions: ["learner.record.read"]
  };
  if (actorType === "service") {
    context.service_principal = {
      actor_ref: "platform-actor-001",
      tenant_id: "tenant-001",
      platform_system_scope: "platform.audit",
      service_principal_ref: "service-principal-001",
      accountable_owner_ref: "service-owner-001",
      permitted_actions: ["learner.record.read"]
    };
  }
  return context;
}

async function evaluateV03PlatformContext(context) {
  return evaluateAuthorizationDecision({
    policyAuthorityResolver: pdpPolicyAuthorityResolver,
    request,
    trustedContext: context,
    policyInformationProviders: policyInformationProviders(),
    policyEvaluator: permitEvaluator(),
    idFactory: () => "decision-v03-platform-001",
    now: () => new Date("2026-11-19T15:00:00.000Z")
  });
}

test("v0.3.0 PDP permits a person with exact platform authority", async () => {
  const result = await evaluateV03PlatformContext(v03PlatformTrustedContext());
  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.deepEqual(result.decision_evidence.principal, { type: "person" });
  assert.deepEqual(result.decision_evidence.resource_scope, {
    type: "platform_system_scoped",
    platform_system_scope: "platform.audit",
    authority_ref: "platform-authority-001",
    accountable_owner_ref: "platform-owner-001"
  });
});

test("v0.3.0 PDP permits an independently authorized service principal", async () => {
  const result = await evaluateV03PlatformContext(v03PlatformTrustedContext("service"));
  assert.equal(result.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.deepEqual(result.decision_evidence.principal, {
    type: "service",
    service_principal_ref: "service-principal-001",
    accountable_owner_ref: "service-owner-001"
  });
});

const v03PdpInvalidCases = [
  ["platform authority actor", (c) => { c.platform_system_authority.actor_ref = "other-actor"; }, "person"],
  ["platform authority tenant", (c) => { c.platform_system_authority.tenant_id = "tenant-999"; }, "person"],
  ["platform authority scope", (c) => { c.platform_system_authority.platform_system_scope = "platform.other"; }, "person"],
  ["platform authority action", (c) => { c.platform_system_authority.permitted_actions = ["learner.record.write"]; }, "person"],
  ["missing platform accountable owner", (c) => { delete c.platform_system_authority.accountable_owner_ref; }, "person"],
  ["service principal tenant", (c) => { c.service_principal.tenant_id = "tenant-999"; }, "service"],
  ["service principal scope", (c) => { c.service_principal.platform_system_scope = "platform.other"; }, "service"],
  ["service principal action", (c) => { c.service_principal.permitted_actions = ["learner.record.write"]; }, "service"],
  ["missing service accountable owner", (c) => { delete c.service_principal.accountable_owner_ref; }, "service"]
];

for (const [label, mutate, actorType] of v03PdpInvalidCases) {
  test("v0.3.0 PDP fails closed for " + label + " mismatch", async () => {
    const context = v03PlatformTrustedContext(actorType);
    mutate(context);
    const result = await evaluateV03PlatformContext(context);
    assert.equal(result.outcome, AUTHORIZATION_OUTCOME.INDETERMINATE);
    assert.equal(result.decision_evidence, undefined);
  });
}
