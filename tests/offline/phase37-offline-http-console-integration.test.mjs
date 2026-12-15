import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createHttpApplication } from "../../src/runtime/http-application.mjs";
import { createInstitutionalConsoleServer } from "../../src/product/institutional-console-server.mjs";
import {
  initializeLocalDeviceJournalDatabase,
  createSqliteLocalActionJournalRepository,
  createLocalActionJournalService,
  createOfflineSynchronizationService,
  createUniversalOfflineRuntime,
  createOfflineHttpSyncAdapter,
  signServerDispositionProof,
  createCryptographicServerDispositionVerifier,
  projectOfflineUserExperienceState,
  OFFLINE_UX_STATUS,
  LOCAL_ACTION_STATE
} from "../../src/offline/index.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-p37-01"
};

function startHttpServer(handlerOrServer) {
  return new Promise((resolve) => {
    const server = typeof handlerOrServer?.listen === "function" ? handlerOrServer : http.createServer(handlerOrServer);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`
      });
    });
  });
}

test("Phase 37.1 & 37.2: end-to-end offline capture -> authenticated HTTP batch sync -> cryptographic disposition reconciliation", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const ledgerBySubmissionId = new Map();

  const app = createHttpApplication({
    config: { nodeEnv: "test" },
    readinessCheck: async () => true,
    authenticateRequest: async (req) => {
      const auth = req.headers.authorization ?? "";
      if (auth === "Bearer valid-educator-token") {
        return {
          status: "authenticated",
          principal: {
            verified: true,
            issuer: "https://idp.omnied.example",
            subject: "educator-01",
            actor_ref: "actor:educator-01",
            actor_type: "person",
            tenant_id: scope.tenant_id
          }
        };
      }
      if (auth === "Bearer revoked-device-token") {
        return {
          status: "authenticated",
          principal: {
            verified: true,
            issuer: "https://idp.omnied.example",
            subject: "revoked-01",
            actor_ref: "actor:revoked-01",
            actor_type: "person",
            tenant_id: scope.tenant_id,
            revoked: true
          }
        };
      }
      return { status: "unauthenticated" };
    },
    manageOfflinePlatform: async ({ route, method, query, payload, authenticatedPrincipal }) => {
      if (authenticatedPrincipal.revoked) {
        return { status: "denied", code: "device_revoked", message: "Device trust revoked" };
      }
      if (route === "sync/batch" && method === "POST") {
        const results = (payload.items ?? []).map((item, idx) => {
          const subId = `srv-sub-p37-${idx + 1}`;
          const proof = signServerDispositionProof({
            tenant_id: scope.tenant_id,
            institution_id: scope.institution_id,
            action_id: item.command_envelope.payload.action_id,
            event_id: item.event.event_id,
            idempotency_key: item.command_envelope.payload.idempotency_key,
            payload_digest: item.command_envelope.payload.payload_digest,
            server_submission_id: subId,
            disposition: "ACCEPTED",
            server_evidence_ref: `ev-${subId}`,
            authority_revision: 12,
            issued_at: "2026-12-13T14:05:00Z",
            expires_at: "2026-12-13T15:05:00Z",
            key_id: "key-inst-01",
            privateKey
          });
          ledgerBySubmissionId.set(subId, {
            submission_id: subId,
            disposition: "ACCEPTED",
            server_evidence_ref: `ev-${subId}`,
            disposition_proof: proof
          });
          return {
            submission_id: subId,
            disposition: "PENDING",
            identity_result: "FIRST_SEEN",
            server_evidence_ref: `ev-${subId}`
          };
        });
        return { status: "executed", statusCode: 202, data: { results } };
      }
      if (route === "dispositions" && method === "GET") {
        const ids = String(query.submissionIds ?? "").split(",").filter(Boolean);
        const dispositions = ids.map((id) => ledgerBySubmissionId.get(id)).filter(Boolean);
        return { status: "executed", data: { dispositions } };
      }
      return { status: "invalid", message: "Unsupported route" };
    }
  });

  const { server, baseUrl } = await startHttpServer(app);
  const db = new DatabaseSync(":memory:");
  initializeLocalDeviceJournalDatabase(db);
  const repo = createSqliteLocalActionJournalRepository(db);
  const journal = createLocalActionJournalService({ repository: repo });

  const dispositionVerifier = createCryptographicServerDispositionVerifier({
    resolveVerificationKey: async () => ({
      key_id: "key-inst-01",
      tenant_id: scope.tenant_id,
      institution_id: scope.institution_id,
      publicKey,
      revoked: false
    }),
    nowFn: () => "2026-12-13T14:06:00Z"
  });

  let currentToken = "valid-educator-token";
  const httpAdapter = createOfflineHttpSyncAdapter({
    baseUrl,
    getAccessToken: async () => currentToken,
    dispositionVerifier
  });

  const syncService = createOfflineSynchronizationService({
    journalService: journal,
    submitAuthorizedEvent: httpAdapter.submitAuthorizedEvent,
    resolveTrustedScope: async (action) => ({
      tenant_id: action.tenant_id,
      institution_id: action.record_owner_institution_id,
      actor_ref: action.actor_ref
    }),
    resolveAuthorizationEvidence: async () => ({ token: "local-auth-ev-01" }),
    verifyServerDisposition: httpAdapter.verifyServerDisposition
  });

  const runtime = createUniversalOfflineRuntime({
    journalService: journal,
    synchronizationService: syncService
  });

  const captured = runtime.recordDomainAction("assessment", {
    ...scope,
    device_sequence: 1,
    actor_ref: "actor:educator-01",
    assessment_id: "math-midterm",
    learner_ref: "learner-108",
    attempt_number: 1,
    score: 95,
    captured_at: "2026-12-13T14:00:00Z",
    authority_revision: 12,
    authority_expires_at: "2026-12-14T14:00:00Z"
  }, { nowMs: Date.parse("2026-12-13T12:00:00Z") });
  assert.equal(captured.authoritative_acceptance, false);

  const syncBatch = await runtime.orchestrateCrossDomainSync({
    localScope: scope,
    nowIso: "2026-12-13T14:02:00Z"
  });
  assert.equal(syncBatch.synchronized_count, 1);
  assert.equal(syncBatch.outcomes[0].result.status, "awaiting_disposition");

  const proofs = await httpAdapter.fetchDispositionProofs({
    tenantId: scope.tenant_id,
    institutionId: scope.institution_id,
    submissionIds: ["srv-sub-p37-1"]
  });
  assert.equal(proofs.length, 1);

  const reconciled = await syncService.reconcileDispositionUpdate({
    action_id: captured.action.action_id,
    localScope: scope,
    server_submission_id: proofs[0].submission_id,
    disposition: proofs[0].disposition,
    server_evidence_ref: proofs[0].server_evidence_ref,
    disposition_proof: proofs[0].disposition_proof,
    observed_authority_revision: 12,
    occurred_at: "2026-12-13T14:06:00Z"
  });
  assert.equal(reconciled.authoritative_acceptance, true);
  assert.equal(reconciled.action.lifecycle_state, LOCAL_ACTION_STATE.ACCEPTED);

  // Adversarial check: revoked device token causes permanent quarantine without retry loop
  const second = runtime.recordDomainAction("family_communication", {
    ...scope,
    device_sequence: 2,
    actor_ref: "actor:educator-01",
    guardian_ref: "guardian-22",
    learner_ref: "learner-108",
    notice_ref: "notice-01",
    topic: "Term progress",
    captured_at: "2026-12-13T14:07:00Z",
    authority_revision: 12,
    authority_expires_at: "2026-12-14T14:00:00Z"
  }, { nowMs: Date.parse("2026-12-13T12:00:00Z") });
  currentToken = "revoked-device-token";
  const deniedOutcome = await runtime.orchestrateCrossDomainSync({
    localScope: scope,
    nowIso: "2026-12-13T14:08:00Z"
  });
  assert.equal(deniedOutcome.outcomes[0].result.status, "quarantined_permanent_denial");
  assert.equal(deniedOutcome.outcomes[0].result.failure_code, "PERMANENT_DEVICE_REVOKED");
  assert.equal(second.authoritative_acceptance, false);

  db.close();
  server.closeAllConnections?.(); await new Promise((r) => server.close(r));
});

test("Phase 37.3 & 37.4: Institutional Console exposes offline UX status and enforces dual-reviewer safeguarding resolution", async () => {
  const { server, baseUrl } = await startHttpServer(
    createInstitutionalConsoleServer({
      resolveActorFromToken: async (token) =>
        token === "registrar-tok"
          ? { actorId: "actor:registrar-01", tenantId: scope.tenant_id, institutionId: scope.institution_id }
          : null,
      offlinePlatformService: {
        getOfflineStatus: async () =>
          projectOfflineUserExperienceState({
            actions: [{ lifecycle_state: LOCAL_ACTION_STATE.QUARANTINED, authoritative_acceptance: false }],
            connectionProfile: "METERED_CONSTRAINED",
            hasActiveDeviceTrust: true
          }),
        triggerOfflineSync: async () => ({ synchronized_count: 2 }),
        resolveOfflineConflict: async ({ conflictType, reviewerIds = [] }) => {
          if (conflictType === "SAFEGUARDING_HOLD" && new Set(reviewerIds).size < 2) {
            throw new Error("GOVERNANCE_BOUNDARY_VIOLATION: SAFEGUARDING_HOLD requires dual human reviewers.");
          }
          return { resolved: true, reviewerCount: new Set(reviewerIds).size };
        }
      }
    }).server
  );

  const statusRes = await fetch(`${baseUrl}/api/console/offline/status`, {
    headers: { Authorization: "Bearer registrar-tok" }
  });
  assert.equal(statusRes.status, 200);
  const statusJson = await statusRes.json();
  assert.equal(statusJson.primary_status, OFFLINE_UX_STATUS.ACTION_REQUIRED);

  const singleReviewerRes = await fetch(`${baseUrl}/api/console/offline/conflicts/resolve`, {
    method: "POST",
    headers: {
      Authorization: "Bearer registrar-tok",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      conflictType: "SAFEGUARDING_HOLD",
      reviewerIds: ["actor:registrar-01"]
    })
  });
  assert.equal(singleReviewerRes.status, 403);

  const dualReviewerRes = await fetch(`${baseUrl}/api/console/offline/conflicts/resolve`, {
    method: "POST",
    headers: {
      Authorization: "Bearer registrar-tok",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      conflictType: "SAFEGUARDING_HOLD",
      reviewerIds: ["actor:registrar-01", "actor:safeguarding-lead-02"]
    })
  });
  assert.equal(dualReviewerRes.status, 200);
  const dualJson = await dualReviewerRes.json();
  assert.equal(dualJson.resolved, true);
  assert.equal(dualJson.reviewerCount, 2);

  server.closeAllConnections?.(); await new Promise((r) => server.close(r));
});
