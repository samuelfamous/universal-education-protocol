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

test("fails closed when the enforcement clock returns an invalid time", async () => {
  let providerCalls = 0;
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: async () => { providerCalls += 1; return true; },
    checkRevocation: async () => { providerCalls += 1; return { verified: true, revoked: false }; },
    now: () => new Date("invalid")
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
  assert.equal(result.reason, DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL);
  assert.equal(providerCalls, 0);
});

test("fails closed when the enforcement clock throws", async () => {
  let providerCalls = 0;
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: async () => { providerCalls += 1; return true; },
    checkRevocation: async () => { providerCalls += 1; return { verified: true, revoked: false }; },
    now: () => { throw new Error("clock unavailable"); }
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INDETERMINATE);
  assert.equal(result.reason, DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL);
  assert.equal(providerCalls, 0);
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

test("rejects decision evidence at its exact expiry boundary", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence(),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now: () => new Date("2026-11-19T16:05:00Z")
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.EXPIRED);
});

test("rejects a zero-length decision validity interval", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: evidence({
      validity: {
        valid_from: "2026-11-19T16:00:00Z",
        valid_until: "2026-11-19T16:00:00Z"
      }
    }),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now
  });
  assert.equal(result.status, DECISION_EVIDENCE_STATUS.INVALID);
  assert.equal(result.reason, DECISION_EVIDENCE_FAILURE.INVALID_VALIDITY_INTERVAL);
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

function v05Evidence(overrides = {}) {
  const base = evidence();
  delete base.institution_scope;
  delete base.resource_owner_institution_scope;

  return {
    ...base,
    evidence_schema_version: "0.5.0",
    dependencies: [],
    principal: {
      type: "person",
    },
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id: "institution-001",
      resource_owner_institution_id: "institution-002",
    },
    policy_authority: {
      policy_set_ref: "policy-set-001",
      policy_key: "learner-record-access",
      policy_version_ref: "policy-version-001",
      policy_content_digest: `sha256:${"b".repeat(64)}`,
      publication_event_ref: "publication-event-001",
      publication_history_revision: "publication-history-42",
      approval_refs: ["approval-001", "approval-002"],
      scope: {
        type: "institution_scoped",
        tenant_id: "tenant-001",
        institution_id: "institution-002",
      },
      governance_policy_ref: "governance-policy-001",
      governance_policy_version: "1.0.0",
    },
    ...overrides,
  };
}

test("verifies structurally valid v0.5.0 policy-authority evidence", async () => {
  const suppliedEvidence = v05Evidence();
  let authenticityCalls = 0;
  let revocationCalls = 0;

  const result = await verifyAuthorizationDecisionEvidence({
    evidence: suppliedEvidence,
    verifyAuthenticity: async (received) => {
      authenticityCalls += 1;
      assert.equal(received, suppliedEvidence);
      return true;
    },
    checkRevocation: async (received) => {
      revocationCalls += 1;
      assert.equal(received, suppliedEvidence);
      return {
        verified: true,
        revoked: false,
      };
    },
    now,
  });

  assert.equal(result.status, DECISION_EVIDENCE_STATUS.VERIFIED);
  assert.equal(result.verified, true);
  assert.equal(authenticityCalls, 1);
  assert.equal(revocationCalls, 1);
});

test("does not treat verified v0.5.0 DENY evidence as permission", async () => {
  const result = await verifyAuthorizationDecisionEvidence({
    evidence: v05Evidence({
      outcome: "DENY",
    }),
    verifyAuthenticity: authentic,
    checkRevocation: notRevoked,
    now,
  });

  assert.equal(result.status, DECISION_EVIDENCE_STATUS.VERIFIED);
  assert.equal(result.verified, true);
});
