import test from "node:test";
import assert from "node:assert/strict";
import {
  enforceAuthorizationDecision,
  ENFORCEMENT_STATUS,
  PEP_FAILURE
} from "../../src/authorization/policy-enforcement-point.mjs";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";

const operationContext = Object.freeze({
  actor_ref: "person-001",
  action: "student.record.read",
  resource_ref: "record-001",
  tenant_id: "tenant-001",
  institution_id: "institution-001",
  resource_owner_institution_id: "institution-002"
});

function evidence(overrides = {}) {
  return {
    decision_id: "decision-001",
    decision_request_id: "request-001",
    actor_ref: "person-001",
    action: "student.record.read",
    resource_ref: "record-001",
    tenant_scope: "tenant-001",
    institution_scope: "institution-001",
    resource_owner_institution_scope: "institution-002",
    outcome: "PERMIT",
    evaluated_at: "2026-11-19T16:00:00Z",
    policy_references: ["policy-001"],
    policy_version: "1.0.0",
    evidence_references: ["membership-001"],
    enforcement_point_ref: "pep-001",
    obligations: [],
    validity: {
      valid_from: "2026-11-19T16:00:00Z",
      valid_until: "2026-11-19T16:05:00Z"
    },
    reason_code: "POLICY_PERMITTED",
    ...overrides
  };
}

function permitDecision(overrides = {}) {
  return {
    outcome: AUTHORIZATION_OUTCOME.PERMIT,
    reason: "permitted",
    decision_evidence: evidence(overrides)
  };
}

const authentic = async () => true;
const notRevoked = async () => ({ verified: true, revoked: false });
const now = () => new Date("2026-11-19T16:02:00Z");
const successfulExecution = async () => ({ operation_id: "operation-001" });

test("executes only after complete evidence verification", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async (context) => {
      calls += 1;
      assert.equal(context.institution_id, "institution-001");
      assert.equal(context.resource_owner_institution_id, "institution-002");
    }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(result.executed, true);
  assert.equal(calls, 1);
});

test("denial never executes the operation", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: {
      outcome: AUTHORIZATION_OUTCOME.DENY,
      reason: "denied",
      decision_evidence: evidence({ outcome: "DENY" })
    },
    operationContext,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.DENIED);
  assert.equal(calls, 0);
});

test("step-up requirement never executes the operation", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: {
      outcome: AUTHORIZATION_OUTCOME.STEP_UP_REQUIRED,
      reason: "step-up",
      decision_evidence: evidence({ outcome: "STEP_UP_REQUIRED" })
    },
    operationContext,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.STEP_UP_REQUIRED);
  assert.equal(calls, 0);
});

test("decision outcome must match evidence outcome", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision({ outcome: "DENY" }),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.DECISION_CONTEXT_MISMATCH);
  assert.equal(calls, 0);
});

for (const field of ["actor_ref", "action", "resource_ref", "tenant_id", "institution_id", "resource_owner_institution_id"]) {
  test("operation context mismatch prevents execution: " + field, async () => {
    let calls = 0;
    const changedContext = {
      ...operationContext,
      [field]: "different-value"
    };
    const result = await enforceAuthorizationDecision({
      decision: permitDecision(),
      operationContext: changedContext,
      verifyAuthenticity: authentic,
      checkRevocation: notRevoked,
      now,
      executeOperation: async () => { calls += 1; }
    });
    assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
    assert.equal(result.reason, PEP_FAILURE.DECISION_CONTEXT_MISMATCH);
    assert.equal(calls, 0);
  });
}

test("expired evidence never executes", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now: () => new Date("2026-11-19T16:06:00Z"),
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.reason, PEP_FAILURE.EVIDENCE_EXPIRED);
  assert.equal(calls, 0);
});

test("not-yet-valid evidence never executes", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now: () => new Date("2026-11-19T15:59:00Z"),
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.reason, PEP_FAILURE.EVIDENCE_NOT_YET_VALID);
  assert.equal(calls, 0);
});

test("unauthenticated evidence never executes", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: async () => false,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.reason, PEP_FAILURE.EVIDENCE_INDETERMINATE);
  assert.equal(calls, 0);
});

test("revoked evidence never executes", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: async () => ({ verified: true, revoked: true }),
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.reason, PEP_FAILURE.EVIDENCE_REVOKED);
  assert.equal(calls, 0);
});

test("unknown revocation status never executes", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: async () => ({ verified: false, revoked: false }),
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.reason, PEP_FAILURE.EVIDENCE_INDETERMINATE);
  assert.equal(calls, 0);
});

test("missing authenticity provider fails closed", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(calls, 0);
});

test("authenticity provider exceptions fail closed", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: async () => { throw new Error("unavailable"); },
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(calls, 0);
});

test("revocation provider exceptions fail closed", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: async () => { throw new Error("unavailable"); },
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(calls, 0);
});

test("malformed evidence never executes", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision({ policy_version: "" }),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.reason, PEP_FAILURE.EVIDENCE_INVALID);
  assert.equal(calls, 0);
});

test("obligations must be verified and satisfied", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision({ obligations: [{ type: "audit" }] }),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    verifyObligations: async () => ({ verified: false, satisfied: true }),
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.OBLIGATIONS_UNSATISFIED);
  assert.equal(calls, 0);
});

test("missing obligation verifier fails closed", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: permitDecision({ obligations: [{ type: "audit" }] }),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.OBLIGATIONS_UNSATISFIED);
  assert.equal(calls, 0);
});

test("missing operation callback does not claim execution", async () => {
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.OPERATION_UNAVAILABLE);
  assert.equal(result.executed, false);
});

test("operation exceptions do not claim success", async () => {
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { throw new Error("failed"); }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.EXECUTION_FAILED);
  assert.equal(result.executed, false);
});

function dependencyEvidence() {
  return permitDecision({ evidence_schema_version: "0.2.0", dependencies: [{
    authority_ref: "membership-authority-001",
    dependency_type: "institutional_membership",
    dependency_scope: { tenant_id: "tenant-001", institution_id: "institution-001", actor_ref: "person-001" },
    revision: "revision-001",
    observed_at: "2026-11-19T16:00:00Z",
    valid_from: "2026-11-19T15:00:00Z",
    valid_until: "2026-11-19T17:00:00Z",
    evidence_ref: "membership-evidence-001"
  }] });
}
test("dependency evidence requires a verifier", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({ decision: dependencyEvidence(), operationContext, verifyAuthenticity: authentic, checkRevocation: notRevoked, now, executeOperation: async () => { calls += 1; } });
  assert.equal(result.reason, PEP_FAILURE.DEPENDENCY_VERIFIER_UNAVAILABLE);
  assert.equal(calls, 0);
});
for (const verifierResult of [{ verified: false, current: true }, { verified: true, current: false }, { verified: true, current: undefined }, null]) {
  test("dependency verifier rejects incomplete or stale result: " + JSON.stringify(verifierResult), async () => {
    let calls = 0;
    const result = await enforceAuthorizationDecision({ decision: dependencyEvidence(), operationContext, verifyAuthenticity: authentic, checkRevocation: notRevoked, verifyDependencySnapshot: async () => verifierResult, now, executeOperation: async () => { calls += 1; } });
    assert.equal(result.reason, PEP_FAILURE.DEPENDENCY_VERIFICATION_FAILED);
    assert.equal(calls, 0);
  });
}
test("dependency verifier exceptions fail closed", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({ decision: dependencyEvidence(), operationContext, verifyAuthenticity: authentic, checkRevocation: notRevoked, verifyDependencySnapshot: async () => { throw new Error("dependency provider unavailable"); }, now, executeOperation: async () => { calls += 1; } });
  assert.equal(result.reason, PEP_FAILURE.DEPENDENCY_VERIFICATION_FAILED);
  assert.equal(calls, 0);
});
test("execution requires dependencies to be verified and current", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({ decision: dependencyEvidence(), operationContext, verifyAuthenticity: authentic, checkRevocation: notRevoked, verifyDependencySnapshot: async ({ dependencies }) => { assert.equal(dependencies.length, 1); return { verified: true, current: true }; }, now, executeOperation: async () => { calls += 1; } });
  assert.equal(result.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(calls, 1);
});
test("enforcement results are immutable", async () => {
  const result = await enforceAuthorizationDecision({
    decision: permitDecision(),
    operationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: successfulExecution
  });
  assert.equal(Object.isFrozen(result), true);
});

function v03ServicePermitDecision() {
  const { institution_scope, resource_owner_institution_scope, ...base } = evidence({
    actor_ref: "service-actor-001"
  });
  return {
    outcome: AUTHORIZATION_OUTCOME.PERMIT,
    reason: "permitted",
    decision_evidence: {
      ...base,
      evidence_schema_version: "0.3.0",
      dependencies: [],
      principal: {
        type: "service",
        service_principal_ref: "service-principal-001",
        accountable_owner_ref: "service-owner-001"
      },
      resource_scope: {
        type: "platform_system_scoped",
        platform_system_scope: "platform.audit",
        authority_ref: "platform-authority-001",
        accountable_owner_ref: "platform-owner-001"
      }
    }
  };
}

const v03ServiceOperationContext = Object.freeze({
  actor_ref: "service-actor-001",
  action: "student.record.read",
  resource_ref: "record-001",
  tenant_id: "tenant-001",
  principal: {
    type: "service",
    service_principal_ref: "service-principal-001",
    accountable_owner_ref: "service-owner-001"
  },
  resource_scope: {
    type: "platform_system_scoped",
    platform_system_scope: "platform.audit",
    authority_ref: "platform-authority-001",
    accountable_owner_ref: "platform-owner-001"
  }
});

test("v0.3.0 platform-scoped service authority is bound to the exact operation context", async () => {
  let calls = 0;
  const result = await enforceAuthorizationDecision({
    decision: v03ServicePermitDecision(),
    operationContext: v03ServiceOperationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });
  assert.equal(result.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(result.executed, true);
  assert.equal(calls, 1);
});

const v03MismatchCases = [
  ["platform system scope", "resource_scope", "platform_system_scope"],
  ["platform authority reference", "resource_scope", "authority_ref"],
  ["platform accountable owner", "resource_scope", "accountable_owner_ref"],
  ["service principal reference", "principal", "service_principal_ref"],
  ["service accountable owner", "principal", "accountable_owner_ref"]
];

for (const [label, section, field] of v03MismatchCases) {
  test("v0.3.0 " + label + " mismatch prevents execution", async () => {
    let calls = 0;
    const changedContext = {
      ...v03ServiceOperationContext,
      [section]: {
        ...v03ServiceOperationContext[section],
        [field]: "different-authority-value"
      }
    };
    const result = await enforceAuthorizationDecision({
      decision: v03ServicePermitDecision(),
      operationContext: changedContext,
      verifyAuthenticity: authentic,
      checkRevocation: notRevoked,
      now,
      executeOperation: async () => { calls += 1; }
    });
    assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
    assert.equal(result.reason, PEP_FAILURE.DECISION_CONTEXT_MISMATCH);
    assert.equal(calls, 0);
  });
}


function v05PermitDecision() {
  const {
    institution_scope,
    resource_owner_institution_scope,
    ...base
  } = evidence();

  return {
    outcome: AUTHORIZATION_OUTCOME.PERMIT,
    reason: "permitted",
    decision_evidence: {
      ...base,
      evidence_schema_version: "0.5.0",
      dependencies: [],
      principal: {
        type: "person"
      },
      resource_scope: {
        type: "institution_scoped",
        requesting_institution_id: "institution-001",
        resource_owner_institution_id: "institution-002"
      },
      policy_authority: {
        policy_set_ref: "policy-set-001",
        policy_key: "learner-record-access",
        policy_version_ref: "policy-version-001",
        policy_content_digest: "sha256:" + "b".repeat(64),
        publication_event_ref: "publication-event-001",
        publication_history_revision: "publication-revision-001",
        approval_refs: ["approval-001", "approval-002"],
        governance_policy_ref: "governance-policy-001",
        governance_policy_version: "governance-v1",
        scope: {
          type: "institution_scoped",
          tenant_id: "tenant-001",
          institution_id: "institution-002"
        }
      }
    }
  };
}

const v05OperationContext = Object.freeze({
  actor_ref: "person-001",
  action: "student.record.read",
  resource_ref: "record-001",
  tenant_id: "tenant-001",
  principal: {
    type: "person"
  },
  resource_scope: {
    type: "institution_scoped",
    requesting_institution_id: "institution-001",
    resource_owner_institution_id: "institution-002"
  }
});

function validPolicyAuthorityAttestation(authority) {
  return {
    verified: true,
    current: true,
    policy_set_ref: authority.policy_set_ref,
    policy_key: authority.policy_key,
    policy_version_ref: authority.policy_version_ref,
    policy_content_digest: authority.policy_content_digest,
    publication_event_ref: authority.publication_event_ref,
    publication_history_revision: authority.publication_history_revision,
    approval_refs: [...authority.approval_refs],
    governance_policy_ref: authority.governance_policy_ref,
    governance_policy_version: authority.governance_policy_version,
    scope: structuredClone(authority.scope)
  };
}

test("v0.5.0 policy authority is verified before execution", async () => {
  let calls = 0;
  let verifierCalls = 0;

  const result = await enforceAuthorizationDecision({
    decision: v05PermitDecision(),
    operationContext: v05OperationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async ({
      policyAuthority,
      decisionEvidence,
      operationContext: receivedContext
    }) => {
      verifierCalls += 1;

      assert.equal(policyAuthority.policy_set_ref, "policy-set-001");
      assert.equal(policyAuthority.policy_key, "learner-record-access");
      assert.equal(
        decisionEvidence.policy_authority.policy_version_ref,
        policyAuthority.policy_version_ref
      );
      assert.equal(receivedContext.tenant_id, "tenant-001");
      assert.equal(Object.isFrozen(policyAuthority), true);
      assert.equal(Object.isFrozen(policyAuthority.scope), true);

      return validPolicyAuthorityAttestation(policyAuthority);
    },
    now,
    executeOperation: async (context) => {
      calls += 1;
      assert.equal(context.policy_authority.policy_set_ref, "policy-set-001");
      assert.equal(context.policy_authority.policy_version_ref, "policy-version-001");
      assert.equal(Object.isFrozen(context), true);
      assert.equal(Object.isFrozen(context.policy_authority), true);
    }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(result.executed, true);
  assert.equal(verifierCalls, 1);
  assert.equal(calls, 1);
});

test("v0.5.0 missing policy authority verifier fails closed", async () => {
  let calls = 0;

  const result = await enforceAuthorizationDecision({
    decision: v05PermitDecision(),
    operationContext: v05OperationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFIER_UNAVAILABLE);
  assert.equal(calls, 0);
});

test("v0.5.0 policy authority verifier exceptions fail closed", async () => {
  let calls = 0;

  const result = await enforceAuthorizationDecision({
    decision: v05PermitDecision(),
    operationContext: v05OperationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async () => {
      throw new Error("policy authority repository unavailable");
    },
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED);
  assert.equal(calls, 0);
});

for (const invalidResult of [
  { verified: false, current: true },
  { verified: true, current: false },
  { verified: true },
  null
]) {
  test(
    "v0.5.0 rejects incomplete policy authority attestation: " +
      JSON.stringify(invalidResult),
    async () => {
      let calls = 0;

      const result = await enforceAuthorizationDecision({
        decision: v05PermitDecision(),
        operationContext: v05OperationContext,
        verifyAuthenticity: authentic,
        checkRevocation: notRevoked,
        verifyPolicyAuthorityCurrent: async () => invalidResult,
        now,
        executeOperation: async () => { calls += 1; }
      });

      assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
      assert.equal(result.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED);
      assert.equal(calls, 0);
    }
  );
}

const policyAttestationMismatchCases = [
  ["policy set", "policy_set_ref"],
  ["policy key", "policy_key"],
  ["policy version", "policy_version_ref"],
  ["content digest", "policy_content_digest"],
  ["publication event", "publication_event_ref"],
  ["publication history revision", "publication_history_revision"],
  ["governance policy", "governance_policy_ref"],
  ["governance policy version", "governance_policy_version"]
];

for (const [label, field] of policyAttestationMismatchCases) {
  test("v0.5.0 " + label + " attestation mismatch prevents execution", async () => {
    let calls = 0;

    const result = await enforceAuthorizationDecision({
      decision: v05PermitDecision(),
      operationContext: v05OperationContext,
      verifyAuthenticity: authentic,
      checkRevocation: notRevoked,
      verifyPolicyAuthorityCurrent: async ({ policyAuthority }) => ({
        ...validPolicyAuthorityAttestation(policyAuthority),
        [field]: "different-authority-value"
      }),
      now,
      executeOperation: async () => { calls += 1; }
    });

    assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
    assert.equal(result.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED);
    assert.equal(calls, 0);
  });
}

test("v0.5.0 changed approval references prevent execution", async () => {
  let calls = 0;

  const result = await enforceAuthorizationDecision({
    decision: v05PermitDecision(),
    operationContext: v05OperationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) => ({
      ...validPolicyAuthorityAttestation(policyAuthority),
      approval_refs: ["approval-001", "approval-003"]
    }),
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED);
  assert.equal(calls, 0);
});

test("v0.5.0 policy authority scope mismatch prevents execution", async () => {
  let calls = 0;

  const result = await enforceAuthorizationDecision({
    decision: v05PermitDecision(),
    operationContext: v05OperationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) => ({
      ...validPolicyAuthorityAttestation(policyAuthority),
      scope: {
        ...policyAuthority.scope,
        institution_id: "institution-999"
      }
    }),
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED);
  assert.equal(calls, 0);
});

test("v0.5.0 policy authority bound to the wrong resource owner fails closed", async () => {
  let calls = 0;
  const decision = v05PermitDecision();
  decision.decision_evidence.policy_authority.scope.institution_id =
    "institution-999";

  const result = await enforceAuthorizationDecision({
    decision,
    operationContext: v05OperationContext,
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) =>
      validPolicyAuthorityAttestation(policyAuthority),
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED);
  assert.equal(calls, 0);
});

test("v0.5.0 submission with missing authority revision prevents execution", async () => {
  let calls = 0;
  const decision = v05PermitDecision();
  decision.decision_evidence.action = "event.submission.create";
  delete decision.decision_evidence.authority_revision;

  const result = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      ...v05OperationContext,
      action: "event.submission.create",
      authority_revision: {
        tenant_id: v05OperationContext.tenant_id,
        revision: 1
      }
    },
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) =>
      validPolicyAuthorityAttestation(policyAuthority),
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.AUTHORITY_REVISION_MISMATCH);
  assert.equal(calls, 0);
});

test("v0.5.0 submission with mismatched authority revision prevents execution", async () => {
  let calls = 0;
  const decision = v05PermitDecision();
  decision.decision_evidence.action = "event.submission.create";
  decision.decision_evidence.authority_revision = {
    tenant_id: v05OperationContext.tenant_id,
    revision: 1
  };

  const result = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      ...v05OperationContext,
      action: "event.submission.create",
      authority_revision: {
        tenant_id: v05OperationContext.tenant_id,
        revision: 2
      }
    },
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) =>
      validPolicyAuthorityAttestation(policyAuthority),
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.AUTHORITY_REVISION_MISMATCH);
  assert.equal(calls, 0);
});

test("v0.4.0 submission decision prevents execution even with authority revision", async () => {
  let calls = 0;
  const decision = v05PermitDecision();
  decision.decision_evidence.evidence_schema_version = "0.4.0";
  decision.decision_evidence.action = "event.submission.create";
  decision.decision_evidence.authority_revision = {
    tenant_id: v05OperationContext.tenant_id,
    revision: 1
  };

  const result = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      ...v05OperationContext,
      action: "event.submission.create",
      authority_revision: {
        tenant_id: v05OperationContext.tenant_id,
        revision: 1
      }
    },
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
    executeOperation: async () => { calls += 1; }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(result.reason, PEP_FAILURE.AUTHORITY_REVISION_MISMATCH);
  assert.equal(calls, 0);
});

test("v0.5.0 valid submission forwards frozen authorization evidence and revision", async () => {
  let capturedContext = null;
  const decision = v05PermitDecision();
  decision.decision_evidence.action = "event.submission.create";
  decision.decision_evidence.authority_revision = {
    tenant_id: v05OperationContext.tenant_id,
    revision: 3
  };

  const result = await enforceAuthorizationDecision({
    decision,
    operationContext: {
      ...v05OperationContext,
      action: "event.submission.create",
      authority_revision: {
        tenant_id: v05OperationContext.tenant_id,
        revision: 3
      }
    },
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) =>
      validPolicyAuthorityAttestation(policyAuthority),
    now,
    executeOperation: async (executionContext) => {
      capturedContext = executionContext;
    }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(result.executed, true);
  assert.ok(capturedContext);
  assert.equal(Object.isFrozen(capturedContext), true);
  assert.equal(Object.isFrozen(capturedContext.authorization_evidence), true);
  assert.equal(Object.isFrozen(capturedContext.authority_revision), true);
  assert.deepEqual(capturedContext.authority_revision, {
    tenant_id: v05OperationContext.tenant_id,
    revision: 3
  });
  assert.equal(
    capturedContext.authorization_evidence.decision_id,
    decision.decision_evidence.decision_id
  );
});
