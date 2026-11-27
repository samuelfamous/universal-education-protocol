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
