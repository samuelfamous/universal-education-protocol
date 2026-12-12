import test from "node:test";
import assert from "node:assert/strict";
import {
  RECONCILIATION_OUTCOMES,
  RECONCILIATION_DECISION_ACTIONS,
  ReconciliationBoundaryError,
  ReconciliationValidationError,
  computeCanonicalRecordDigest,
  evaluateRecordReconciliation,
  validateReconciliationResolution
} from "../../src/records/records-reconciliation.mjs";

const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);

function baseCandidate(overrides = {}) {
  return {
    tenantId: "tenant-rec-001",
    reviewingInstitutionId: "inst-recipient-b",
    issuerInstitutionId: "inst-issuer-a",
    exchangeId: "exch-001",
    channel: "SIS_API_V1",
    recordReference: "opaque-transcript-001",
    recordType: "OFFICIAL_TRANSCRIPT",
    idempotencyKey: "recon-idem-001",
    contentDigest: DIGEST_A,
    issuerEvidence: {
      verified: true,
      authorityStatus: "active",
      attestationRef: "att-issuer-a-001"
    },
    ...overrides
  };
}

test("32.5.1–32.5.3: establishes new verified canonical record when no prior match exists", () => {
  const result = evaluateRecordReconciliation({
    candidate: baseCandidate(),
    existingRecords: []
  });

  assert.equal(result.outcome, RECONCILIATION_OUTCOMES.MATCHED_CANONICAL);
  assert.equal(result.requiresHumanReview, false);
  assert.equal(result.createsCanonicalRecord, true);
  assert.equal(result.matchedExchangeId, "exch-001");
  assert.equal(
    result.canonicalDigest,
    computeCanonicalRecordDigest({
      tenantId: "tenant-rec-001",
      issuerInstitutionId: "inst-issuer-a",
      recordReference: "opaque-transcript-001",
      recordType: "OFFICIAL_TRANSCRIPT",
      contentDigest: DIGEST_A
    })
  );
  assert.equal(Object.isFrozen(result), true);
});

test("32.5.2–32.5.3: recognizes identical record arriving across different channels without creating duplicate canonical record", () => {
  const first = evaluateRecordReconciliation({
    candidate: baseCandidate({ exchangeId: "exch-001", channel: "SIS_API_V1" }),
    existingRecords: []
  });

  const second = evaluateRecordReconciliation({
    candidate: baseCandidate({
      exchangeId: "exch-002",
      channel: "SFTP_BATCH_BRIDGE",
      idempotencyKey: "recon-idem-002"
    }),
    existingRecords: [
      {
        tenantId: "tenant-rec-001",
        issuerInstitutionId: "inst-issuer-a",
        exchangeId: "exch-001",
        recordReference: "opaque-transcript-001",
        recordType: "OFFICIAL_TRANSCRIPT",
        canonicalDigest: first.canonicalDigest
      }
    ]
  });

  assert.equal(second.outcome, RECONCILIATION_OUTCOMES.DUPLICATE_CROSS_CHANNEL);
  assert.equal(second.createsCanonicalRecord, false);
  assert.equal(second.matchedExchangeId, "exch-001");
  assert.equal(second.canonicalDigest, first.canonicalDigest);
});

test("32.5.3 Rule 4: classifies different version digest of same record as VERSION_CONFLICT for human review without overwriting", () => {
  const first = evaluateRecordReconciliation({
    candidate: baseCandidate({ exchangeId: "exch-001", contentDigest: DIGEST_A }),
    existingRecords: []
  });

  const conflict = evaluateRecordReconciliation({
    candidate: baseCandidate({
      exchangeId: "exch-002",
      channel: "PESC_XML_GATEWAY",
      contentDigest: DIGEST_B,
      idempotencyKey: "recon-idem-002"
    }),
    existingRecords: [
      {
        tenantId: "tenant-rec-001",
        issuerInstitutionId: "inst-issuer-a",
        exchangeId: "exch-001",
        recordReference: "opaque-transcript-001",
        recordType: "OFFICIAL_TRANSCRIPT",
        canonicalDigest: first.canonicalDigest
      }
    ]
  });

  assert.equal(conflict.outcome, RECONCILIATION_OUTCOMES.VERSION_CONFLICT);
  assert.equal(conflict.requiresHumanReview, true);
  assert.equal(conflict.createsCanonicalRecord, false);
  assert.equal(conflict.matchedExchangeId, "exch-001");
  assert.notEqual(conflict.canonicalDigest, first.canonicalDigest);
});

test("32.5.3 Rule 1: rejects student PII fields and fails closed on non-institutional matchBasis (name-only matching)", () => {
  assert.throws(
    () =>
      evaluateRecordReconciliation({
        candidate: baseCandidate({ studentName: "Jane Doe" }),
        existingRecords: []
      }),
    ReconciliationBoundaryError
  );

  const nameMatchAttempt = evaluateRecordReconciliation({
    candidate: baseCandidate({ matchBasis: "student_name" }),
    existingRecords: []
  });

  assert.equal(nameMatchAttempt.outcome, RECONCILIATION_OUTCOMES.AMBIGUOUS_UNRESOLVED);
  assert.equal(nameMatchAttempt.requiresHumanReview, true);
  assert.equal(nameMatchAttempt.createsCanonicalRecord, false);
  assert.equal(nameMatchAttempt.reasonCode, "unsupported_match_basis");
});

test("32.5.3 Rule 2 & 5: fails closed on cross-tenant and cross-issuer record identifier collisions", () => {
  const crossTenant = evaluateRecordReconciliation({
    candidate: baseCandidate({ tenantId: "tenant-rec-001" }),
    existingRecords: [
      {
        tenantId: "tenant-other-999",
        issuerInstitutionId: "inst-issuer-a",
        exchangeId: "exch-foreign-1",
        recordReference: "opaque-transcript-001",
        recordType: "OFFICIAL_TRANSCRIPT",
        canonicalDigest: DIGEST_A
      }
    ]
  });

  assert.equal(crossTenant.outcome, RECONCILIATION_OUTCOMES.AMBIGUOUS_UNRESOLVED);
  assert.equal(crossTenant.requiresHumanReview, true);
  assert.equal(crossTenant.createsCanonicalRecord, false);
  assert.equal(crossTenant.reasonCode, "cross_tenant_identifier_collision");

  const crossIssuer = evaluateRecordReconciliation({
    candidate: baseCandidate({ issuerInstitutionId: "inst-issuer-a" }),
    existingRecords: [
      {
        tenantId: "tenant-rec-001",
        issuerInstitutionId: "inst-rogue-c",
        exchangeId: "exch-rogue-1",
        recordReference: "opaque-transcript-001",
        recordType: "OFFICIAL_TRANSCRIPT",
        canonicalDigest: DIGEST_A
      }
    ]
  });

  assert.equal(crossIssuer.outcome, RECONCILIATION_OUTCOMES.AMBIGUOUS_UNRESOLVED);
  assert.equal(crossIssuer.requiresHumanReview, true);
  assert.equal(crossIssuer.createsCanonicalRecord, false);
  assert.equal(crossIssuer.reasonCode, "cross_issuer_identifier_collision");
});

test("32.5.3 Rule 3: prevents trusted reconciliation when issuer authority is revoked, suspended, or missing attestation", () => {
  const revoked = evaluateRecordReconciliation({
    candidate: baseCandidate({
      issuerEvidence: {
        verified: true,
        authorityStatus: "revoked",
        attestationRef: "att-issuer-a-001"
      }
    }),
    existingRecords: []
  });

  assert.equal(revoked.outcome, RECONCILIATION_OUTCOMES.REVOKED_AUTHORITY);
  assert.equal(revoked.requiresHumanReview, true);
  assert.equal(revoked.createsCanonicalRecord, false);

  const missingAttestation = evaluateRecordReconciliation({
    candidate: baseCandidate({
      issuerEvidence: {
        verified: false,
        authorityStatus: "active",
        attestationRef: null
      }
    }),
    existingRecords: []
  });

  assert.equal(missingAttestation.outcome, RECONCILIATION_OUTCOMES.MISSING_EVIDENCE);
  assert.equal(missingAttestation.requiresHumanReview, true);
  assert.equal(missingAttestation.createsCanonicalRecord, false);
});

test("32.5.4 Rule 6 & 7: enforces human-only resolution, blocks academic decisions, and requires supersedesDecisionId on correction", () => {
  assert.throws(
    () =>
      validateReconciliationResolution({
        tenantId: "tenant-rec-001",
        reviewingInstitutionId: "inst-recipient-b",
        caseId: "case-001",
        expectedVersion: 1,
        decisionAction: RECONCILIATION_DECISION_ACTIONS.ACCEPT_CANONICAL,
        rationale: "Verified registrar attestation.",
        actorType: "service",
        automated: false
      }),
    ReconciliationBoundaryError
  );

  assert.throws(
    () =>
      validateReconciliationResolution({
        tenantId: "tenant-rec-001",
        reviewingInstitutionId: "inst-recipient-b",
        caseId: "case-001",
        expectedVersion: 1,
        decisionAction: RECONCILIATION_DECISION_ACTIONS.ACCEPT_CANONICAL,
        rationale: "Award transfer credit automatically.",
        actorType: "person",
        automated: false,
        transferCreditAwarded: 12
      }),
    ReconciliationBoundaryError
  );

  assert.throws(
    () =>
      validateReconciliationResolution({
        tenantId: "tenant-rec-001",
        reviewingInstitutionId: "inst-recipient-b",
        caseId: "case-001",
        expectedVersion: 2,
        decisionAction: RECONCILIATION_DECISION_ACTIONS.REOPEN_FOR_CORRECTION,
        rationale: "Correcting prior classification.",
        actorType: "person",
        automated: false
      }),
    ReconciliationValidationError
  );

  const validCorrection = validateReconciliationResolution({
    tenantId: "tenant-rec-001",
    reviewingInstitutionId: "inst-recipient-b",
    caseId: "case-001",
    expectedVersion: 2,
    decisionAction: RECONCILIATION_DECISION_ACTIONS.REOPEN_FOR_CORRECTION,
    rationale: "Reopening for registrar supervisory correction.",
    supersedesDecisionId: "dec-001",
    actorType: "person",
    automated: false
  });

  assert.equal(validCorrection.actorType, "person");
  assert.equal(validCorrection.automated, false);
  assert.equal(validCorrection.supersedesDecisionId, "dec-001");
});
