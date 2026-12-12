import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  RECONCILIATION_DECISION_ACTIONS,
  RECONCILIATION_OUTCOMES,
  ReconciliationConflictError
} from "../../src/records/records-reconciliation.mjs";
import { createSqliteRecordsReconciliationRepository } from "../../src/records/sqlite-records-reconciliation-repository.mjs";

const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);

function tempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-recon-repo-"));
  return path.join(dir, "recon.sqlite");
}

function candidate(overrides = {}) {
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

test("32.5.5: persists canonical match, recognizes cross-channel duplicate without overwriting, and reconstructs full evidence history", () => {
  const dbPath = tempDbPath();
  let tick = 0;
  const repo = createSqliteRecordsReconciliationRepository({
    dbPath,
    clock: () => `2026-12-11T18:00:0${++tick}Z`
  });

  const first = repo.recordEvaluation(candidate());
  assert.equal(first.evidence.outcome, RECONCILIATION_OUTCOMES.MATCHED_CANONICAL);
  assert.equal(first.reconciliationCase.state, "RESOLVED");
  assert.equal(first.reconciliationCase.canonicalExchangeId, "exch-001");
  const originalCanonicalDigest = first.reconciliationCase.canonicalDigest;
  assert.ok(originalCanonicalDigest);

  // Idempotent replay
  const replay = repo.recordEvaluation(candidate());
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.evidence.evidenceId, first.evidence.evidenceId);

  // Same record arriving through second channel
  const secondChannel = repo.recordEvaluation(
    candidate({
      exchangeId: "exch-002",
      channel: "PESC_XML_GATEWAY",
      idempotencyKey: "recon-idem-002"
    })
  );
  assert.equal(secondChannel.idempotentReplay, false);
  assert.equal(secondChannel.evidence.outcome, RECONCILIATION_OUTCOMES.DUPLICATE_CROSS_CHANNEL);
  assert.equal(secondChannel.reconciliationCase.caseId, first.reconciliationCase.caseId);
  assert.equal(secondChannel.reconciliationCase.canonicalExchangeId, "exch-001");
  assert.equal(secondChannel.reconciliationCase.canonicalDigest, originalCanonicalDigest);

  const evidenceList = repo.listEvidence(first.reconciliationCase.caseId, "tenant-rec-001");
  assert.equal(evidenceList.length, 2);
  repo.close();
});

test("32.5.5: quarantines version conflict in OPEN state without overwriting canonical digest and preserves correction history", () => {
  const dbPath = tempDbPath();
  let tick = 0;
  const repo = createSqliteRecordsReconciliationRepository({
    dbPath,
    clock: () => `2026-12-11T18:10:0${++tick}Z`
  });

  const first = repo.recordEvaluation(candidate());
  const originalDigest = first.reconciliationCase.canonicalDigest;

  const conflict = repo.recordEvaluation(
    candidate({
      exchangeId: "exch-002",
      channel: "SFTP_BRIDGE",
      contentDigest: DIGEST_B,
      idempotencyKey: "recon-idem-conflict"
    })
  );

  assert.equal(conflict.evidence.outcome, RECONCILIATION_OUTCOMES.VERSION_CONFLICT);
  assert.equal(conflict.reconciliationCase.state, "OPEN");
  assert.equal(conflict.reconciliationCase.canonicalDigest, originalDigest);
  assert.equal(conflict.reconciliationCase.version, 2);

  // Stale expectedVersion fails closed
  assert.throws(
    () =>
      repo.resolveCase(
        {
          tenantId: "tenant-rec-001",
          reviewingInstitutionId: "inst-recipient-b",
          caseId: conflict.reconciliationCase.caseId,
          expectedVersion: 1,
          decisionAction: RECONCILIATION_DECISION_ACTIONS.QUARANTINE_CONFLICT,
          rationale: "Stale version attempt",
          actorType: "person",
          automated: false
        },
        { actorRef: "actor-registrar-b" }
      ),
    ReconciliationConflictError
  );

  // Authorized human resolution
  const resolved = repo.resolveCase(
    {
      tenantId: "tenant-rec-001",
      reviewingInstitutionId: "inst-recipient-b",
      caseId: conflict.reconciliationCase.caseId,
      expectedVersion: 2,
      decisionAction: RECONCILIATION_DECISION_ACTIONS.QUARANTINE_CONFLICT,
      rationale: "Conflicting transcript version quarantined pending registrar audit.",
      actorType: "person",
      automated: false
    },
    { actorRef: "actor-registrar-b" }
  );
  assert.equal(resolved.reconciliationCase.state, "RESOLVED");
  assert.equal(resolved.reconciliationCase.version, 3);

  // Correction reopens while preserving prior decision
  const reopened = repo.resolveCase(
    {
      tenantId: "tenant-rec-001",
      reviewingInstitutionId: "inst-recipient-b",
      caseId: conflict.reconciliationCase.caseId,
      expectedVersion: 3,
      decisionAction: RECONCILIATION_DECISION_ACTIONS.REOPEN_FOR_CORRECTION,
      rationale: "Issuer provided supplemental registrar audit note.",
      supersedesDecisionId: resolved.decision.decisionId,
      actorType: "person",
      automated: false
    },
    { actorRef: "actor-supervisor-b" }
  );
  assert.equal(reopened.reconciliationCase.state, "REOPENED");
  assert.equal(reopened.reconciliationCase.version, 4);

  const decisions = repo.listDecisions(conflict.reconciliationCase.caseId, "tenant-rec-001");
  assert.equal(decisions.length, 2);
  assert.equal(decisions[0].decisionId, resolved.decision.decisionId);
  assert.equal(decisions[1].supersedesDecisionId, resolved.decision.decisionId);
  repo.close();
});

test("32.5.5–32.5.6: SQLite triggers enforce append-only evidence/decisions and block case deletion or canonical overwrite", () => {
  const dbPath = tempDbPath();
  const repo = createSqliteRecordsReconciliationRepository({
    dbPath,
    clock: () => "2026-12-11T18:20:00Z"
  });

  const created = repo.recordEvaluation(candidate());
  const caseId = created.reconciliationCase.caseId;
  repo.close();

  const rawDb = new DatabaseSync(dbPath);
  assert.throws(
    () => rawDb.exec("UPDATE records_reconciliation_evidence SET outcome = 'MATCHED_CANONICAL';"),
    /append-only/
  );
  assert.throws(
    () => rawDb.exec("DELETE FROM records_reconciliation_evidence;"),
    /append-only/
  );
  assert.throws(
    () => rawDb.exec("DELETE FROM records_reconciliation_cases;"),
    /cannot be deleted/
  );
  assert.throws(
    () =>
      rawDb.prepare("UPDATE records_reconciliation_cases SET canonical_digest = ?, version = version + 1 WHERE case_id = ?").run(
        "c".repeat(64),
        caseId
      ),
    /canonical_digest cannot be overwritten/
  );
  rawDb.close();
});

test("32.5.6: enforces tenant isolation and authority revision fencing on repository writes", () => {
  const dbPath = tempDbPath();
  let currentRev = 5;
  const repo = createSqliteRecordsReconciliationRepository({
    dbPath,
    resolveTenantAuthorityRevision: () => currentRev,
    clock: () => "2026-12-11T18:25:00Z"
  });

  // Stale revision fails closed
  assert.throws(
    () => repo.recordEvaluation(candidate(), { expectedAuthorityRevision: 4 }),
    ReconciliationConflictError
  );

  const tenant1 = repo.recordEvaluation(candidate(), { expectedAuthorityRevision: 5 });
  // Cross-tenant lookup returns 404
  assert.throws(
    () => repo.getCase(tenant1.reconciliationCase.caseId, "tenant-other-999"),
    /was not found/
  );
  repo.close();
});
