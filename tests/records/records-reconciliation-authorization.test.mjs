import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";
import {
  PEP_FAILURE,
  enforceAuthorizationDecision
} from "../../src/authorization/policy-enforcement-point.mjs";
import {
  RECONCILIATION_DECISION_ACTIONS,
  RECONCILIATION_OUTCOMES,
  ReconciliationBoundaryError
} from "../../src/records/records-reconciliation.mjs";
import { createSqliteRecordsReconciliationRepository } from "../../src/records/sqlite-records-reconciliation-repository.mjs";
import { createAuthorizedRecordsReconciliationService } from "../../src/records/records-reconciliation-service.mjs";

const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);

function tempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uep-recon-auth-"));
  return path.join(dir, "recon-auth.sqlite");
}

function buildHarness({
  allowPolicy = true,
  actorType = "person",
  issuerStatus = "active",
  allowPreCommit = true
} = {}) {
  let revision = 10;
  let tick = 0;
  const repo = createSqliteRecordsReconciliationRepository({
    dbPath: tempDbPath(),
    resolveTenantAuthorityRevision: () => revision,
    clock: () => `2026-12-11T18:30:${String(++tick).padStart(2, "0")}Z`
  });

  const service = createAuthorizedRecordsReconciliationService({
    repository: repo,
    resolveTenantAuthorityRevision: () => revision,
    resolveIssuerAuthority: ({ issuerInstitutionId }) => ({
      issuerInstitutionId,
      verified: issuerStatus === "active",
      status: issuerStatus
    }),
    resolveTrustedContext: ({ authenticatedIdentity, tenantId, institutionId, resourceRef }) => ({
      resolved: true,
      trusted: true,
      actor: {
        actor_ref: authenticatedIdentity.actor_ref,
        actor_type: actorType
      },
      ...(actorType === "service"
        ? {
            service_principal: {
              service_principal_ref: authenticatedIdentity.actor_ref,
              accountable_owner_ref: "actor-platform-owner"
            }
          }
        : {}),
      tenant: { tenant_id: tenantId },
      institutional_membership: { institution_id: institutionId },
      resource: {
        record_scope: "institution_scoped",
        record_owner_institution_id: institutionId,
        resource_ref: resourceRef
      },
      authority_revision: {
        tenant_id: tenantId,
        revision
      }
    }),
    evaluatePolicy: ({ trustedContext, operationContext, occurredAt }) => {
      const resourceScope = {
        type: "institution_scoped",
        requesting_institution_id: trustedContext.institutional_membership.institution_id,
        resource_owner_institution_id: trustedContext.resource.record_owner_institution_id
      };
      const principal =
        trustedContext.actor.actor_type === "person"
          ? { type: "person" }
          : {
              type: "service",
              service_principal_ref: trustedContext.service_principal.service_principal_ref,
              accountable_owner_ref: trustedContext.service_principal.accountable_owner_ref
            };
      const id = `dec-${++tick}`;
      return {
        decision_id: id,
        outcome: allowPolicy ? AUTHORIZATION_OUTCOME.PERMIT : AUTHORIZATION_OUTCOME.DENY,
        reason: allowPolicy ? "policy_allowed" : "policy_denied",
        decision_evidence: {
          evidence_schema_version: "0.4.0",
          decision_id: id,
          decision_request_id: operationContext.request_id,
          actor_ref: trustedContext.actor.actor_ref,
          action: operationContext.action,
          resource_ref: operationContext.resource_ref,
          tenant_scope: operationContext.tenant_id,
          outcome: allowPolicy ? AUTHORIZATION_OUTCOME.PERMIT : AUTHORIZATION_OUTCOME.DENY,
          evaluated_at: occurredAt,
          policy_references: ["policy://records-reconciliation/default"],
          policy_version: "1.0.0",
          evidence_references: ["evidence://trusted-context/default"],
          enforcement_point_ref: "pep://records-reconciliation-service",
          obligations: [],
          validity: {
            valid_from: "2026-12-11T00:00:00Z",
            valid_until: "2026-12-12T00:00:00Z"
          },
          reason_code: allowPolicy ? "POLICY_ALLOWED" : "POLICY_DENIED",
          dependencies: [],
          principal,
          resource_scope: resourceScope,
          authority_revision: trustedContext.authority_revision
        }
      };
    },
    enforceDecision: ({ decisionEvidence, trustedContext, operationContext, execute }) => {
      const resourceScope = {
        type: "institution_scoped",
        requesting_institution_id: trustedContext.institutional_membership.institution_id,
        resource_owner_institution_id: trustedContext.resource.record_owner_institution_id
      };
      const principal =
        trustedContext.actor.actor_type === "person"
          ? { type: "person" }
          : {
              type: "service",
              service_principal_ref: trustedContext.service_principal.service_principal_ref,
              accountable_owner_ref: trustedContext.service_principal.accountable_owner_ref
            };
      return enforceAuthorizationDecision({
        decision: decisionEvidence,
        operationContext: {
          actor_ref: trustedContext.actor.actor_ref,
          action: operationContext.action,
          resource_ref: trustedContext.resource.resource_ref,
          tenant_id: trustedContext.tenant.tenant_id,
          resource_scope: resourceScope,
          principal,
          authority_revision: trustedContext.authority_revision
        },
        verifyAuthenticity: () => true,
        checkRevocation: () => ({ verified: true, revoked: false }),
        verifyDependencySnapshot: () => ({ valid: true }),
        verifyPolicyAuthorityCurrent: () =>
          decisionEvidence.decision_evidence.authority_revision.revision === revision
            ? { current: true }
            : { current: false, reason: PEP_FAILURE.AUTHORITY_REVISION_MISMATCH },
        verifyObligations: () => ({ satisfied: true }),
        now: () => new Date("2026-12-11T19:00:00Z"),
        executeOperation: execute
      });
    },
    distributedConsistency: {
      evaluatePreCommit: () => ({
        allow_commit: allowPreCommit,
        reason: allowPreCommit ? "ok" : "distributed_fence_rejected"
      })
    },
    trustedClock: () => `2026-12-11T18:35:${String(++tick).padStart(2, "0")}Z`
  });

  return {
    repo,
    service,
    getRevision: () => revision,
    bumpRevision: () => {
      revision += 1;
      return revision;
    }
  };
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
    idempotencyKey: "recon-auth-001",
    contentDigest: DIGEST_A,
    issuerEvidence: {
      verified: true,
      authorityStatus: "active",
      attestationRef: "att-issuer-a-001"
    },
    ...overrides
  };
}

test("32.5.6: enforces PEP/PDP evaluation, blocks unauthenticated/stale/revoked/service-actor calls, and records human decision", async () => {
  const h = buildHarness();
  const humanIdentity = { verified: true, actor_ref: "actor-registrar-b" };

  // Unauthenticated rejected
  await assert.rejects(
    () =>
      h.service.evaluateCandidate({
        authenticatedIdentity: null,
        candidate: candidate(),
        expectedAuthorityRevision: h.getRevision()
      }),
    (err) => err.code === "POLICY_DENIED"
  );

  // Stale revision rejected
  await assert.rejects(
    () =>
      h.service.evaluateCandidate({
        authenticatedIdentity: humanIdentity,
        candidate: candidate(),
        expectedAuthorityRevision: h.getRevision() - 1
      }),
    (err) => err.code === "POLICY_DENIED"
  );

  // Baseline canonical match succeeds
  const first = await h.service.evaluateCandidate({
    authenticatedIdentity: humanIdentity,
    candidate: candidate(),
    expectedAuthorityRevision: h.getRevision()
  });
  assert.equal(first.evidence.outcome, RECONCILIATION_OUTCOMES.MATCHED_CANONICAL);

  // Conflicting version arrives -> OPEN
  const conflict = await h.service.evaluateCandidate({
    authenticatedIdentity: humanIdentity,
    candidate: candidate({
      exchangeId: "exch-002",
      channel: "SFTP_BRIDGE",
      contentDigest: DIGEST_B,
      idempotencyKey: "recon-auth-002"
    }),
    expectedAuthorityRevision: h.getRevision()
  });
  assert.equal(conflict.evidence.outcome, RECONCILIATION_OUTCOMES.VERSION_CONFLICT);
  assert.equal(conflict.reconciliationCase.state, "OPEN");

  // Authorized human resolves conflict
  const resolved = await h.service.resolveReconciliationCase({
    authenticatedIdentity: humanIdentity,
    expectedAuthorityRevision: h.getRevision(),
    resolution: {
      tenantId: "tenant-rec-001",
      reviewingInstitutionId: "inst-recipient-b",
      caseId: conflict.reconciliationCase.caseId,
      expectedVersion: conflict.reconciliationCase.version,
      decisionAction: RECONCILIATION_DECISION_ACTIONS.QUARANTINE_CONFLICT,
      rationale: "Quarantined pending registrar review with issuer.",
      actorType: "person",
      automated: false
    }
  });
  assert.equal(resolved.reconciliationCase.state, "RESOLVED");

  // Inspect case returns full evidence + decision history
  const inspected = await h.service.inspectReconciliationCase({
    authenticatedIdentity: humanIdentity,
    tenantId: "tenant-rec-001",
    institutionId: "inst-recipient-b",
    caseId: conflict.reconciliationCase.caseId
  });
  assert.equal(inspected.evidence.length, 2);
  assert.equal(inspected.decisions.length, 1);

  h.repo.close();
});

test("32.5.6 adversarial: live revoked issuer authority prevents trusted reconciliation and service actor cannot resolve cases", async () => {
  const revokedHarness = buildHarness({ issuerStatus: "revoked" });
  const humanIdentity = { verified: true, actor_ref: "actor-registrar-b" };

  const evalRes = await revokedHarness.service.evaluateCandidate({
    authenticatedIdentity: humanIdentity,
    candidate: candidate(),
    expectedAuthorityRevision: revokedHarness.getRevision()
  });

  // Even though caller claimed active issuerEvidence, live resolver forced REVOKED_AUTHORITY
  assert.equal(evalRes.evidence.outcome, RECONCILIATION_OUTCOMES.REVOKED_AUTHORITY);
  assert.equal(evalRes.reconciliationCase.canonicalDigest, null);
  assert.equal(evalRes.reconciliationCase.state, "OPEN");
  revokedHarness.repo.close();

  // Service actor cannot resolve even if payload claims actorType: person
  const serviceHarness = buildHarness({ actorType: "service" });
  const serviceIdentity = { verified: true, actor_ref: "svc-sync-worker" };

  const openCase = await serviceHarness.service.evaluateCandidate({
    authenticatedIdentity: serviceIdentity,
    candidate: candidate({
      issuerEvidence: { verified: false, authorityStatus: "active", attestationRef: null }
    }),
    expectedAuthorityRevision: serviceHarness.getRevision()
  });

  await assert.rejects(
    () =>
      serviceHarness.service.resolveReconciliationCase({
        authenticatedIdentity: serviceIdentity,
        expectedAuthorityRevision: serviceHarness.getRevision(),
        resolution: {
          tenantId: "tenant-rec-001",
          reviewingInstitutionId: "inst-recipient-b",
          caseId: openCase.reconciliationCase.caseId,
          expectedVersion: 1,
          decisionAction: RECONCILIATION_DECISION_ACTIONS.REJECT_CANDIDATE,
          rationale: "Attempting service resolution",
          actorType: "person",
          automated: false
        }
      }),
    ReconciliationBoundaryError
  );
  serviceHarness.repo.close();
});
