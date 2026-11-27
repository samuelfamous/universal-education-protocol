import test from "node:test";
import assert from "node:assert/strict";
import {
  verifyAuthorizationDecisionEvidence,
  DECISION_EVIDENCE_STATUS,
  DECISION_EVIDENCE_FAILURE
} from "../../src/authorization/decision-evidence-verifier.mjs";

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

const now = () => new Date("2026-11-19T16:02:00Z");
const authentic = async () => true;
const notRevoked = async () => ({ verified: true, revoked: false });

test("verifies structurally valid, authentic, current, unrevoked evidence", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.VERIFIED);
  assert.equal(result.verified, true);
});

test("rejects structurally invalid evidence", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: {},
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INVALID);
  assert.equal(result.reason, DECISION_EVIDENCE_FAILURE.INVALID_SCHEMA);
});

test("rejects evidence before its validity interval", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now: () => new Date("2026-11-19T15:59:00Z")
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.NOT_YET_VALID);
});

test("rejects decision evidence evaluated after the enforcement clock time", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence({
      evaluated_at: "2026-11-19T16:00:00Z",
      validity: {
        valid_from: "2026-11-19T15:00:00Z",
        valid_until: "2026-11-19T16:05:00Z"
      }
    }),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now: () => new Date("2026-11-19T15:59:00Z")
  });

  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
});

test("rejects expired evidence", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now: () => new Date("2026-11-19T16:06:00Z")
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.EXPIRED);
});

test("rejects a reversed validity interval", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence({
      validity: {
        valid_from: "2026-11-19T16:05:00Z",
        valid_until: "2026-11-19T16:00:00Z"
      }
    }),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INVALID);
});

test("fails closed when authenticity verification is unavailable", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
  assert.equal(result.reason, DECISION_EVIDENCE_FAILURE.AUTHENTICITY_VERIFIER_UNAVAILABLE);
});

test("fails closed when authenticity is not confirmed", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: async () => false,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
});

test("fails closed when authenticity verification throws", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: async () => { throw new Error("unavailable"); },
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
});

test("fails closed when revocation checking is unavailable", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
});

test("fails closed when revocation status is unknown", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: async () => ({ verified: false, revoked: false }),
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
});

test("rejects revoked decision evidence", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: async () => ({ verified: true, revoked: true }),
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.REVOKED);
});

test("provider exceptions fail closed", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: async () => { throw new Error("offline"); },
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
});

test("verification result is immutable", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(Object.isFrozen(result), true);
});

test("verification does not itself grant permission or execute an operation", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence({ outcome: "DENY" }),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.verified, true);
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.VERIFIED);
});
