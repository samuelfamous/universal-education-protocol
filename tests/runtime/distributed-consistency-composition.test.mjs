import { ENFORCEMENT_STATUS } from "../../src/authorization/policy-enforcement-point.mjs";
import { createSigningKeyLifecycleService, KEY_LIFECYCLE_ACTIONS } from "../../src/security/signing-key-lifecycle-service.mjs";
import { createGovernanceEnvelopeAuthoringService, GOVERNANCE_ENVELOPE_ACTIONS } from "../../src/security/governance-envelope-authoring-service.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPair, exportJWK, CompactSign } from "jose";
import canonicalize from "canonicalize";
import { createEventSubmissionService } from "../../src/application/event-submission-service.mjs";
import { createInMemoryEventLedgerRepository } from "../../src/events/in-memory-event-ledger-repository.mjs";
import {
  createDistributedLeaseManager,
  createDistributedRevisionTracker,
  evaluateInFlightCommitConsistency,
  RISK_CLASS
} from "../../src/authorization/distributed-consistency.mjs";

function evidence(value, sourceRef) {
  return {
    verified: true,
    source_ref: sourceRef,
    observed_at: "2026-12-09T10:00:01.000Z",
    valid_from: "2026-12-09T09:55:00.000Z",
    valid_until: "2026-12-09T10:15:00.000Z",
    value
  };
}

test("eventSubmissionService enforces distributed consistency pre-commit fence before ledger write", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const tracker = createDistributedRevisionTracker();
  const leases = createDistributedLeaseManager({
    trustedIssuers: new Set(["coordinator-1"])
  });

  const fixedNow = new Date("2026-12-09T10:00:02.000Z");
  tracker.observeAuthoritativeRevision({
    tenantId: "tenant-1",
    authorityScope: "institution:inst-1",
    revision: 3,
    observedAt: "2026-12-09T10:00:01.500Z"
  });

  const activeLease = {
    lease_id: "lease-100",
    issuer_ref: "coordinator-1",
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    actor_ref: "actor-1",
    action: "event.submission.create",
    resource_ref: "res-1",
    fencing_revision: 3,
    valid_from: "2026-12-09T10:00:00.000Z",
    valid_until: "2026-12-09T10:00:10.000Z"
  };

  let nextSubId = 0;
  const service = createEventSubmissionService({
    repository,
    now: () => fixedNow,
    idFactory: () => `dec-${++nextSubId}`,
    trustedContextProviderFactory: () => ({
      resolveAuthenticatedActor: async () => ({
        verified: true,
        active: true,
        actor_ref: "actor-1",
        actor_type: "person"
      }),
      resolveTenantContext: async () => ({
        verified: true,
        active: true,
        tenant_id: "tenant-1"
      }),
      resolveTenantAuthorityRevision: async () => ({
        verified: true,
        tenant_id: "tenant-1",
        revision: 3
      }),
      resolveResource: async () => ({
        verified: true,
        resource_type: "event",
        resource_ref: "res-1",
        tenant_id: "tenant-1",
        record_scope: "institution_scoped",
        record_owner_institution_id: "inst-1"
      }),
      resolveInstitutionMembership: async () => ({
        verified: true,
        active: true,
        actor_ref: "actor-1",
        tenant_id: "tenant-1",
        institution_id: "inst-1",
        membership_ref: "mem-1"
      })
    }),
    policyInformationProviders: {
      permissions: async () => evidence([{ permission: "event.submission.create" }], "perm-1"),
      relationships: async () => evidence([], "rel-1"),
      restrictions: async () => evidence([], "rest-1"),
      delegations: async () => evidence([], "del-1"),
      policyMetadata: async () => evidence({
        policy_version: "policy-set-v1",
        policy_references: ["policy-001"]
      }, "pol-1")
    },
    policyAuthorityResolver: {
      async resolve({ trustedContext: ctx }) {
        return {
          status: "RESOLVED",
          resolved: true,
          authorization_granted: false,
          policy_set_ref: "policy-set-001",
          policy_key: "default-policy-key",
          policy_version_ref: "policy-version-001",
          policy_version: "policy-set-v1",
          policy_content_digest: "sha256:" + "b".repeat(64),
          policy_references: ["policy-001"],
          approval_refs: ["approval-001"],
          publication_event_ref: "pub-event-001",
          publication_history_revision: "pub-rev-001",
          governance_policy_ref: "gov-policy-001",
          governance_policy_version: "gov-v1",
          policy_document: { rules: [] },
          scope: {
            tenantId: ctx.tenant.tenant_id,
            scopeType: "institution",
            institutionId: ctx.resource.record_owner_institution_id,
            platformSystemScope: null
          }
        };
      }
    },
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) => ({
      verified: true,
      current: true,
      ...structuredClone(policyAuthority)
    }),
    policyEvaluator: async () => ({
      outcome: "PERMIT",
      reason_code: "explicit_policy_permit",
      policy_references: ["policy-001"],
      policy_version: "policy-set-v1",
      evidence_references: ["perm-1"],
      enforcement_point_ref: "pep-1",
      validity: {
        valid_from: "2026-12-09T09:59:00.000Z",
        valid_until: "2026-12-09T10:05:00.000Z"
      },
      obligations: []
    }),
    resolveSubmissionContext: async () => ({
      action: "event.submission.create",
      resource_ref: "res-1",
      tenant_context: "tenant-1",
      institution_context: "inst-1",
      purpose: "event_ingestion"
    }),
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyDependencySnapshot: async () => ({ verified: true, current: true }),
    verifyObligations: async () => ({ verified: true, satisfied: true }),
    distributedConsistency: {
      evaluatePreCommit: ({ trustedContext, operationContext, commitAt }) => {
        const freshness = tracker.evaluateFreshness({
          tenantId: trustedContext.tenant.tenant_id,
          authorityScope: `institution:${trustedContext.resource.record_owner_institution_id}`,
          candidateRevision: trustedContext.authority_revision.revision,
          observedAt: "2026-12-09T10:00:01.500Z",
          now: commitAt,
          riskClass: RISK_CLASS.HIGH
        });
        if (!freshness.valid) {
          return { allow_commit: false, reason: freshness.reason };
        }
        const leaseCheck = leases.verifyAndConsumeLease({
          lease: activeLease,
          operationContext: {
            tenant_id: operationContext.tenant_id,
            institution_id: trustedContext.resource.record_owner_institution_id,
            actor_ref: operationContext.actor_ref,
            action: operationContext.action,
            resource_ref: operationContext.resource_ref
          },
          now: commitAt
        });
        if (!leaseCheck.valid) {
          return { allow_commit: false, reason: `lease_${leaseCheck.status}` };
        }
        return evaluateInFlightCommitConsistency({
          evaluatedRevision: trustedContext.authority_revision.revision,
          currentAuthoritativeRevision: 3,
          revokedAt: null,
          commitAt
        });
      }
    }
  });

  const makeValidSubmission = (subId, eventId) => ({
    submission_id: subId,
    event: {
      event_id: eventId,
      event_type: "attendance.recorded",
      schema_version: "0.1.0",
      record_scope: "institution_scoped",
      tenant_id: "tenant-1",
      origin_institution_id: "inst-1",
      record_owner_institution_id: "inst-1",
      actor_institution_context: "inst-1",
      actor_ref: "actor-1",
      source_device_ref: "device-001",
      occurred_at: "2026-12-09T10:00:00Z",
      recorded_at: "2026-12-09T10:00:01Z",
      payload: { learner_ref: "learner-001", status: "present" }
    }
  });

  // First submission succeeds and consumes lease-100
  const first = await service.submitEvent({
    submission: makeValidSubmission("sub-1", "evt-1"),
    requestId: "req-1",
    authenticatedPrincipal: { verified: true, issuer: "https://idp.example", subject: "sub-actor-1" }
  });
  assert.equal(first.status, "accepted");
  assert.equal((await repository.getSubmissionsByEventId("evt-1", { tenant_id: "tenant-1", record_scope: "institution_scoped", record_owner_institution_id: "inst-1" })).length, 1);

  // Second submission replaying lease-100 fails closed without writing to ledger
  const replay = await service.submitEvent({
    submission: makeValidSubmission("sub-2", "evt-2"),
    requestId: "req-2",
    authenticatedPrincipal: { verified: true, issuer: "https://idp.example", subject: "sub-actor-1" }
  });
  assert.equal(replay.status, "unavailable");
  assert.equal((await repository.getSubmissionsByEventId("evt-2", { tenant_id: "tenant-1", record_scope: "institution_scoped", record_owner_institution_id: "inst-1" })).length, 0);
});


test("signingKeyLifecycleService enforces distributedConsistency pre-commit fence before mutation", async () => {
  let calledMutation = false;
  let allowPreCommit = false;

  const svc = createSigningKeyLifecycleService({
    keyRepository: {
      registerSigningKey: async () => {
        calledMutation = true;
        return { key_id: "key-1" };
      }
    },
    resolveTenantAuthorityRevision: async () => 3,
    trustedClock: () => "2026-12-09T10:00:00.000Z",
    resolveTrustedContext: async ({ authenticatedIdentity, tenantId, institutionId, action, resourceRef }) => ({
      resolved: true,
      trusted: true,
      actor: { actor_ref: authenticatedIdentity.actor_ref, actor_type: "person" },
      tenant: { tenant_id: tenantId },
      institutional_membership: { institution_id: institutionId },
      resource: {
        resource_ref: resourceRef,
        record_scope: "institution_scoped",
        record_owner_institution_id: institutionId
      },
      authority_revision: { tenant_id: tenantId, revision: 3 }
    }),
    evaluatePolicy: async () => ({ outcome: "PERMIT", decision_id: "dec-key-1" }),
    enforceDecision: async ({ decisionEvidence, execute }) => ({ status: ENFORCEMENT_STATUS.EXECUTED, executed: true, evidence: decisionEvidence, result: await execute() }),
    distributedConsistency: {
      evaluatePreCommit: async ({ operationContext }) => {
        assert.equal(operationContext.action, KEY_LIFECYCLE_ACTIONS.ENROLL);
        return allowPreCommit ? { allow_commit: true } : { allow_commit: false, reason: "lease_denied" };
      }
    }
  });

  await assert.rejects(
    () =>
      svc.enrollKey({
        authenticatedIdentity: { verified: true, actor_ref: "actor-1" },
        tenantId: "tenant-1",
        institutionId: "inst-1",
        authorityRef: "auth-1",
        resourceRef: "key-res-1",
        expectedAuthorityRevision: 3,
        key: {
          keyId: "key-1",
          keyRole: "GOVERNANCE_SIGNER",
          scopeType: "institution",
          institutionId: "inst-1",
          authorityRef: "auth-1",
          algorithm: "EdDSA",
          publicJwk: { kty: "OKP", crv: "Ed25519", x: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" },
          validFrom: "2026-01-01T00:00:00.000Z",
          validUntil: "2027-01-01T00:00:00.000Z"
        }
      }),
    /lease_denied/
  );
  assert.equal(calledMutation, false);

  allowPreCommit = true;
  const ok = await svc.enrollKey({
    authenticatedIdentity: { verified: true, actor_ref: "actor-1" },
    tenantId: "tenant-1",
    institutionId: "inst-1",
    authorityRef: "auth-1",
    resourceRef: "key-res-1",
    expectedAuthorityRevision: 3,
    key: {
      keyId: "key-1",
      keyRole: "GOVERNANCE_SIGNER",
      scopeType: "institution",
      institutionId: "inst-1",
      authorityRef: "auth-1",
      algorithm: "EdDSA",
      publicJwk: { kty: "OKP", crv: "Ed25519", x: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" },
      validFrom: "2026-01-01T00:00:00.000Z",
      validUntil: "2027-01-01T00:00:00.000Z"
    }
  });
  assert.equal(calledMutation, true);
  assert.equal(ok.result.key_id, "key-1");
});

test("governanceEnvelopeAuthoringService verifies a real signature and enforces distributed pre-commit denial and approval", async () => {
  const keyId = "key-gov-1";
  const authorityRef = "auth-1";
  const signedAt = "2026-12-09T09:59:00.000Z";
  const recordedAt = "2026-12-09T10:00:00.000Z";

  const { publicKey, privateKey } = await generateKeyPair("EdDSA", {
    crv: "Ed25519",
    extractable: true
  });

  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = keyId;

  const payload = {
    approval_ref: "appr-1",
    tenant_id: "tenant-1"
  };

  const compactJws = await new CompactSign(
    new TextEncoder().encode(canonicalize(payload))
  )
    .setProtectedHeader({ alg: "EdDSA", kid: keyId })
    .sign(privateKey);

  const [protectedHeader, , signature] = compactJws.split(".");

  const envelope = {
    key_id: keyId,
    algorithm: "EdDSA",
    authority_ref: authorityRef,
    signed_at: signedAt,
    payload,
    detached_jws: `${protectedHeader}..${signature}`
  };

  let allowPreCommit = false;
  let preCommitCalls = 0;
  const persistedRecords = [];

  const svc = createGovernanceEnvelopeAuthoringService({
    keyRepository: {
      getSigningKey: async (requestedKeyId) => {
        assert.equal(requestedKeyId, keyId);

        return {
          key_id: keyId,
          status: "active",
          compromise_revoked: false,
          key_role: "policy_approval",
          scope_type: "institution",
          tenant_id: "tenant-1",
          institution_id: "inst-1",
          platform_system_scope: null,
          authority_ref: authorityRef,
          algorithm: "EdDSA",
          public_jwk: publicJwk,
          valid_from: "2026-01-01T00:00:00.000Z",
          valid_until: "2027-01-01T00:00:00.000Z"
        };
      },

      recordSignedGovernanceEnvelope: (record) => {
        persistedRecords.push(record);
        return {
          envelope_ref: record.envelopeRef,
          artifact_type: record.artifactType,
          target_ref: record.targetRef
        };
      }
    },

    resolveTenantAuthorityRevision: async () => 4,

    trustedClock: () => recordedAt,

    resolveTrustedContext: async ({
      authenticatedIdentity,
      tenantId,
      institutionId
    }) => ({
      resolved: true,
      actor: {
        actor_ref: authenticatedIdentity.actor_ref,
        actor_type: "person"
      },
      tenant: { tenant_id: tenantId },
      institution: { institution_id: institutionId }
    }),

    evaluatePolicy: async () => ({
      outcome: "PERMIT",
      decision_id: "dec-gov-1"
    }),

    enforceDecision: async ({ decisionEvidence, execute }) => {
      if (decisionEvidence.outcome !== "PERMIT") {
        return {
          status: ENFORCEMENT_STATUS.DENIED,
          executed: false,
          reason: "policy_denied"
        };
      }

      const result = await execute();

      return {
        status: ENFORCEMENT_STATUS.EXECUTED,
        executed: true,
        result
      };
    },

    distributedConsistency: {
      evaluatePreCommit: async ({ operationContext }) => {
        preCommitCalls += 1;

        assert.equal(
          operationContext.action,
          GOVERNANCE_ENVELOPE_ACTIONS.RECORD
        );
        assert.equal(operationContext.tenant_id, "tenant-1");
        assert.equal(operationContext.tenant_authority_revision, 4);

        return allowPreCommit
          ? { allow_commit: true }
          : { allow_commit: false, reason: "fencing_rejected" };
      }
    }
  });

  const request = {
    authenticatedIdentity: {
      verified: true,
      actor_ref: "actor-1"
    },
    envelopeRef: "env-1",
    artifactType: "policy_approval",
    targetRef: "appr-1",
    tenantId: "tenant-1",
    scopeType: "institution",
    institutionId: "inst-1",
    expectedAuthorityRef: authorityRef,
    expectedAuthorityRevision: 4,
    envelope
  };

  // The signature is valid, but the distributed pre-commit check denies.
  await assert.rejects(
    () => svc.recordGovernanceEnvelope(request),
    /fencing_rejected/
  );

  assert.equal(preCommitCalls, 1);
  assert.equal(persistedRecords.length, 0);

  // The same valid signed envelope is accepted when the pre-commit check allows it.
  allowPreCommit = true;

  const persisted = await svc.recordGovernanceEnvelope(request);

  assert.equal(preCommitCalls, 2);
  assert.equal(persistedRecords.length, 1);
  assert.equal(persisted.envelope_ref, "env-1");
  assert.equal(persisted.artifact_type, "policy_approval");
  assert.equal(persisted.target_ref, "appr-1");
  assert.equal(persistedRecords[0].expectedAuthorityRevision, 4);
  assert.equal(persistedRecords[0].requireActiveKey, true);
  assert.deepEqual(persistedRecords[0].envelope.payload, payload);
});
