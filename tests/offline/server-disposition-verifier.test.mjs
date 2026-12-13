import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  createCryptographicServerDispositionVerifier,
  signServerDispositionProof
} from "../../src/offline/server-disposition-verifier.mjs";
import { createSqliteLocalActionJournalRepository } from "../../src/offline/sqlite-local-action-journal-repository.mjs";
import { createLocalActionJournalService } from "../../src/offline/local-action-journal.mjs";
import { createOfflineSynchronizationService } from "../../src/offline/synchronization-service.mjs";
import { LOCAL_ACTION_STATE } from "../../src/offline/local-action-lifecycle.mjs";

const instAKeys = generateKeyPairSync("ed25519");
const instBKeys = generateKeyPairSync("ed25519");

const scopeA = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-01"
};

function createKeyResolver() {
  const registry = new Map([
    ["tenant-ng-01:inst-lagos-01:key-inst-a-v1", { publicKey: instAKeys.publicKey, revoked: false }],
    ["tenant-ng-01:inst-lagos-01:key-inst-a-revoked", { publicKey: instAKeys.publicKey, revoked: true }],
    ["tenant-ng-01:inst-kano-02:key-inst-b-v1", { publicKey: instBKeys.publicKey, revoked: false }]
  ]);

  return async ({ tenant_id, institution_id, key_id }) =>
    registry.get(`${tenant_id}:${institution_id}:${key_id}`) ?? null;
}

test("verifies authentic Ed25519 disposition proof and blocks cross-institution keys, tampering, revocation, and expiry", async () => {
  const verifier = createCryptographicServerDispositionVerifier({
    resolveVerificationKey: createKeyResolver(),
    nowFn: () => "2026-12-11T10:15:00.000Z"
  });

  const action = {
    action_id: "act-crypto-001",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    event_id: "evt-crypto-001",
    idempotency_key: "idem-crypto-001",
    payload_digest: "abc123digest",
    authority_revision: 5
  };

  const validProof = signServerDispositionProof({
    privateKey: instAKeys.privateKey,
    key_id: "key-inst-a-v1",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    action_id: "act-crypto-001",
    event_id: "evt-crypto-001",
    idempotency_key: "idem-crypto-001",
    payload_digest: "abc123digest",
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    authority_revision: 5,
    issued_at: "2026-12-11T10:10:00.000Z",
    expires_at: "2026-12-11T11:10:00.000Z"
  });

  const ok = await verifier({
    action,
    localScope: scopeA,
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    disposition_proof: validProof,
    observed_authority_revision: 5
  });
  assert.equal(ok.verified, true);
  assert.equal(ok.key_id, "key-inst-a-v1");

  // 1. Tampered signature fails
  const tampered = await verifier({
    action,
    localScope: scopeA,
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    disposition_proof: {
      ...validProof,
      signature: validProof.signature.slice(0, -4) + "AAAA"
    },
    observed_authority_revision: 5
  });
  assert.equal(tampered.verified, false);
  assert.match(tampered.reason, /signature verification failed/i);

  // 2. Cross-institution key cannot sign for inst-lagos-01
  const crossInstProof = signServerDispositionProof({
    privateKey: instBKeys.privateKey,
    key_id: "key-inst-b-v1",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    action_id: "act-crypto-001",
    event_id: "evt-crypto-001",
    idempotency_key: "idem-crypto-001",
    payload_digest: "abc123digest",
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    authority_revision: 5,
    issued_at: "2026-12-11T10:10:00.000Z",
    expires_at: "2026-12-11T11:10:00.000Z"
  });
  const wrongScope = await verifier({
    action,
    localScope: scopeA,
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    disposition_proof: crossInstProof,
    observed_authority_revision: 5
  });
  assert.equal(wrongScope.verified, false);
  assert.match(wrongScope.reason, /No trusted key found/i);

  // 3. Revoked key fails
  const revokedProof = signServerDispositionProof({
    privateKey: instAKeys.privateKey,
    key_id: "key-inst-a-revoked",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    action_id: "act-crypto-001",
    event_id: "evt-crypto-001",
    idempotency_key: "idem-crypto-001",
    payload_digest: "abc123digest",
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    authority_revision: 5,
    issued_at: "2026-12-11T10:10:00.000Z",
    expires_at: "2026-12-11T11:10:00.000Z"
  });
  const revokedRes = await verifier({
    action,
    localScope: scopeA,
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    disposition_proof: revokedProof,
    observed_authority_revision: 5
  });
  assert.equal(revokedRes.verified, false);
  assert.match(revokedRes.reason, /revoked/i);

  // 4. Expired proof fails
  const expiredProof = signServerDispositionProof({
    privateKey: instAKeys.privateKey,
    key_id: "key-inst-a-v1",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    action_id: "act-crypto-001",
    event_id: "evt-crypto-001",
    idempotency_key: "idem-crypto-001",
    payload_digest: "abc123digest",
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    authority_revision: 5,
    issued_at: "2026-12-11T08:00:00.000Z",
    expires_at: "2026-12-11T09:00:00.000Z"
  });
  const expiredRes = await verifier({
    action,
    localScope: scopeA,
    server_submission_id: "sub-uep-501",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-501",
    disposition_proof: expiredProof,
    observed_authority_revision: 5
  });
  assert.equal(expiredRes.verified, false);
  assert.match(expiredRes.reason, /expired/i);
});

test("end-to-end synchronization and reconciliation with cryptographic Ed25519 verifier", async () => {
  const db = new DatabaseSync(":memory:");
  const repo = createSqliteLocalActionJournalRepository(db);
  const journalService = createLocalActionJournalService({ repository: repo });

  const captured = journalService.captureOfflineAction(
    {
      action_id: "act-e2e-crypto-1",
      event_id: "evt-e2e-crypto-1",
      idempotency_key: "idem-e2e-crypto-1",
      tenant_id: "tenant-ng-01",
      institution_id: "inst-lagos-01",
      device_id: "device-tablet-01",
      device_sequence: 1,
      actor_ref: "actor:teacher-01",
      domain: "learning_and_curriculum",
      operation_type: "lesson.progress.record",
      event_type: "education.lesson.progress_recorded",
      captured_at: "2026-12-11T10:00:00.000Z",
      authority_revision: 4,
      authority_expires_at: "2026-12-12T10:00:00.000Z",
      queue_immediately: true,
      payload: { lesson_id: "les-101", status: "completed" }
    },
    { nowMs: Date.parse("2026-12-11T10:01:00.000Z") }
  );

  const verifier = createCryptographicServerDispositionVerifier({
    resolveVerificationKey: createKeyResolver(),
    nowFn: () => "2026-12-11T10:08:00.000Z"
  });

  const syncService = createOfflineSynchronizationService({
    journalService,
    getCurrentAuthorityRevision: async () => 4,
    resolveTrustedScope: async () => ({
      tenant_id: "tenant-ng-01",
      record_scope: "institution_scoped",
      record_owner_institution_id: "inst-lagos-01"
    }),
    resolveAuthorizationEvidence: async () => ({
      evidence_schema_version: "0.5.0",
      outcome: "PERMIT"
    }),
    verifyServerDisposition: verifier,
    submitAuthorizedEvent: async () => ({
      status: "accepted",
      submission_id: "sub-uep-e2e-1",
      server_evidence_ref: "uep-ev-sub-e2e-1",
      disposition: "PENDING",
      identity_result: "FIRST_SEEN",
      authoritative_acceptance: false
    })
  });

  await syncService.synchronizeAction("act-e2e-crypto-1", {
    localScope: scopeA,
    nowIso: "2026-12-11T10:05:00.000Z"
  });

  const signedProof = signServerDispositionProof({
    privateKey: instAKeys.privateKey,
    key_id: "key-inst-a-v1",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    action_id: captured.action_id,
    event_id: captured.event_id,
    idempotency_key: captured.idempotency_key,
    payload_digest: captured.payload_digest,
    server_submission_id: "sub-uep-e2e-1",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-disp-e2e-1",
    authority_revision: 4,
    issued_at: "2026-12-11T10:07:00.000Z",
    expires_at: "2026-12-11T11:07:00.000Z"
  });

  const reconciled = await syncService.reconcileDispositionUpdate({
    action_id: "act-e2e-crypto-1",
    localScope: scopeA,
    server_submission_id: "sub-uep-e2e-1",
    disposition: "ACCEPTED",
    server_evidence_ref: "uep-ev-disp-e2e-1",
    disposition_proof: signedProof,
    observed_authority_revision: 4,
    occurred_at: "2026-12-11T10:08:00.000Z"
  });

  assert.equal(reconciled.status, "accepted");
  assert.equal(reconciled.authoritative_acceptance, true);
  assert.equal(reconciled.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);

  journalService.close();
  db.close();
});
