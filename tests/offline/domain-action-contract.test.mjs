import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  defineDomainActionContract,
  createContractOfflineWorkflow
} from "../../src/offline/domain-action-contract.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import { createOfflineSynchronizationService } from "../../src/offline/synchronization-service.mjs";
import { LOCAL_ACTION_STATE } from "../../src/offline/local-action-lifecycle.mjs";

const assessmentContract = defineDomainActionContract({
  contract_name: "learner_assessment_submission_v1",
  domain: "assessment_and_credentials",
  operation_type: "assessment.attempt.submit",
  event_type: "education.assessment.attempt_submitted",
  action_id_prefix: "asm",
  event_id_prefix: "evt-asm",
  idempotency_key_prefix: "idem-asm",
  identity_seed_fields: ["learner_ref", "assessment_id"],
  validate_payload(input) {
    if (typeof input.learner_ref !== "string" || input.learner_ref.trim().length === 0) {
      throw new TypeError("learner_ref must be a non-empty string.");
    }
    if (typeof input.assessment_id !== "string" || input.assessment_id.trim().length === 0) {
      throw new TypeError("assessment_id must be a non-empty string.");
    }
    if (typeof input.score !== "number" || input.score < 0 || input.score > 100) {
      throw new TypeError("score must be between 0 and 100.");
    }
    return {
      learner_ref: input.learner_ref.trim(),
      assessment_id: input.assessment_id.trim(),
      score: input.score
    };
  }
});

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-lab-03"
};

test("derives deterministic identities, snapshots payload digest, and executes contract workflow through journal and sync service", async () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  const syncService = createOfflineSynchronizationService({
    journalService,
    getCurrentAuthorityRevision: async () => 6,
    resolveTrustedScope: async (action) => ({
      tenant_id: action.tenant_id,
      record_scope: "institution_scoped",
      record_owner_institution_id: action.record_owner_institution_id
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: async ({ disposition_proof }) => ({
      verified: disposition_proof === "valid-contract-proof"
    }),
    submitAuthorizedEvent: async () => ({
      status: "accepted",
      submission_id: "sub-asm-001",
      server_evidence_ref: "ev-asm-sub-001",
      disposition: "PENDING",
      identity_result: "FIRST_SEEN",
      authoritative_acceptance: false
    })
  });

  const workflow = createContractOfflineWorkflow({
    contract: assessmentContract,
    journalService,
    synchronizationService: syncService
  });

  const nowMs = Date.parse("2026-12-13T12:00:00Z");
  const sampleInput = {
    ...scope,
    device_sequence: 1,
    actor_ref: "actor:proctor-01",
    learner_ref: "learner:stu-900",
    assessment_id: "quiz-algebra-1",
    score: 88,
    captured_at: "2026-12-13T11:55:00Z",
    authority_revision: 6,
    authority_expires_at: "2026-12-14T11:55:00Z"
  };

  const id1 = assessmentContract.deriveIdentity(sampleInput);
  const id2 = assessmentContract.deriveIdentity(sampleInput);
  assert.deepEqual(id1, id2);
  assert.match(id1.action_id, /^asm-[a-f0-9]{24}$/);

  const recorded = workflow.recordOfflineAction(sampleInput, { nowMs });
  assert.equal(recorded.lifecycle_state, LOCAL_ACTION_STATE.QUEUED);
  assert.equal(recorded.authoritative_acceptance, false);
  assert.equal(recorded.action.domain, "assessment_and_credentials");
  assert.equal(recorded.action.operation_type, "assessment.attempt.submit");

  const listed = workflow.listActions(scope);
  assert.equal(listed.length, 1);

  const synced = await workflow.syncAction(recorded.action.action_id, {
    localScope: scope,
    nowIso: "2026-12-13T12:02:00Z"
  });
  assert.equal(synced.status, "awaiting_disposition");
  assert.equal(synced.authoritative_acceptance, false);

  const reconciled = await workflow.reconcileDisposition({
    action_id: recorded.action.action_id,
    localScope: scope,
    server_submission_id: "sub-asm-001",
    disposition: "ACCEPTED",
    server_evidence_ref: "ev-asm-disp-001",
    disposition_proof: "valid-contract-proof",
    observed_authority_revision: 6,
    occurred_at: "2026-12-13T12:05:00Z"
  });
  assert.equal(reconciled.authoritative_acceptance, true);
  assert.equal(reconciled.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);
  assert.equal(workflow.isTerminalState(reconciled.action.lifecycle_state), true);

  journalService.close();
  db.close();
});

test("rejects invalid domain payload and missing scope or seed fields fail-closed", () => {
  assert.throws(
    () =>
      assessmentContract.buildJournalActionInput({
        ...scope,
        device_sequence: 1,
        actor_ref: "actor:proctor-01",
        learner_ref: "learner:stu-900",
        assessment_id: "quiz-algebra-1",
        score: 140,
        captured_at: "2026-12-13T11:55:00Z"
      }),
    /score must be between 0 and 100/i
  );

  assert.throws(
    () =>
      assessmentContract.deriveIdentity({
        ...scope,
        device_sequence: 1,
        learner_ref: "learner:stu-900",
        assessment_id: ""
      }),
    /assessment_id must be a non-empty string/i
  );
});
