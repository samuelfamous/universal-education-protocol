import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

import { createEventSubmissionService } from "../../src/application/event-submission-service.mjs";
import { createInMemoryEventLedgerRepository } from "../../src/events/in-memory-event-ledger-repository.mjs";
import {
  enforceAuthorizationDecision,
  ENFORCEMENT_STATUS
} from "../../src/authorization/policy-enforcement-point.mjs";
import { createPolicyAuthorityVerifier } from "../../src/authorization/policy-authority-verifier.mjs";
import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";

const NOW = "2026-11-19T16:00:00.000Z";
const POLICY_DOCUMENT_JSON = JSON.stringify({
  rules: [{ effect: "permit", action: "event.submission.create" }]
});

function digest(value) {
  return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}

const POLICY_DIGEST = digest(POLICY_DOCUMENT_JSON);

function makePolicyAuthority(overrides = {}) {
  return {
    policy_set_ref: "policy-set-001",
    policy_key: "event-submission-policy",
    policy_version_ref: "policy-version-001",
    policy_content_digest: POLICY_DIGEST,
    publication_event_ref: "pub-event-001",
    publication_history_revision: "pub-rev-001",
    governance_policy_ref: "gov-policy-001",
    governance_policy_version: "1",
    approval_refs: ["approval-001"],
    scope: {
      type: "institution_scoped",
      tenant_id: "tenant-001",
      institution_id: "institution-002"
    },
    ...overrides
  };
}

function validV050Evidence(overrides = {}) {
  return {
    evidence_schema_version: "0.5.0",
    decision_id: "decision-001",
    decision_request_id: "req-001",
    outcome: "PERMIT",
    reason_code: "explicit_policy_permit",
    actor_ref: "authenticated-actor",
    action: "event.submission.create",
    resource_ref: "resource-001",
    tenant_scope: "tenant-001",
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id: "institution-001",
      resource_owner_institution_id: "institution-002"
    },
    principal: { type: "person" },
    authority_revision: { tenant_id: "tenant-001", revision: 1 },
    policy_version: "policy-set-v1",
    policy_references: ["policy-001"],
    evidence_references: ["permission-source-001"],
    enforcement_point_ref: "pep-001",
    evaluated_at: "2026-11-19T16:00:00.000Z",
    validity: {
      valid_from: "2026-11-19T15:00:00.000Z",
      valid_until: "2026-11-19T17:00:00.000Z"
    },
    policy_authority: makePolicyAuthority(),
    obligations: [],
    dependencies: [],
    ...overrides
  };
}

function makePolicyProviders() {
  function evidence(value, sourceRef) {
    return {
      verified: true,
      source_ref: sourceRef,
      observed_at: "2026-11-19T15:59:00.000Z",
      valid_from: "2026-11-19T15:00:00.000Z",
      valid_until: "2026-11-19T17:00:00.000Z",
      value
    };
  }

  return {
    permissions: async () => evidence([{ permission: "event.submission.create" }], "permission-source-001"),
    relationships: async () => evidence([], "rel-001"),
    restrictions: async () => evidence([], "rest-001"),
    delegations: async () => evidence([], "del-001")
  };
}

const testPolicyAuthorityResolver = {
  async resolve({ trustedContext: ctx }) {
    const res = ctx.resource;
    return {
      status: "RESOLVED",
      resolved: true,
      authorization_granted: false,
      policy_set_ref: "policy-set-001",
      policy_key: "event-submission-policy",
      policy_version_ref: "policy-version-001",
      policy_version: "policy-set-v1",
      policy_content_digest: POLICY_DIGEST,
      policy_references: ["policy-001"],
      approval_refs: ["approval-001"],
      publication_event_ref: "pub-event-001",
      publication_history_revision: "pub-rev-001",
      governance_policy_ref: "gov-policy-001",
      governance_policy_version: "1",
      policy_document: { rules: [] },
      scope: {
        tenantId: ctx.tenant.tenant_id,
        scopeType: "institution",
        institutionId: res.record_owner_institution_id,
        platformSystemScope: null
      }
    };
  }
};

test("adversarial: mutating submission after entry cannot alter authorized event or persisted payload", async () => {
  const repository = createInMemoryEventLedgerRepository();
  const submission = {
    submission_id: "submission-001",
    event: {
      event_id: "event-001",
      event_type: "attendance.recorded",
      schema_version: "0.1.0",
      record_scope: "institution_scoped",
      tenant_id: "tenant-001",
      origin_institution_id: "institution-002",
      record_owner_institution_id: "institution-002",
      actor_institution_context: "institution-001",
      actor_ref: "authenticated-actor",
      source_device_ref: "device-001",
      occurred_at: "2026-11-19T10:00:00Z",
      recorded_at: "2026-11-19T10:00:01Z",
      payload: { learner_ref: "learner-001", status: "present" }
    }
  };

  const service = createEventSubmissionService({
    repository,
    trustedContextProviderFactory: () => ({
      resolveAuthenticatedActor: async () => ({
        verified: true,
        active: true,
        actor_ref: "authenticated-actor",
        actor_type: "person"
      }),
      resolveTenantContext: async () => ({
        verified: true,
        active: true,
        tenant_id: "tenant-001"
      }),
      resolveTenantAuthorityRevision: async ({ trustedTenant }) => ({
        verified: true,
        tenant_id: trustedTenant.tenant_id,
        revision: 1
      }),
      resolveInstitutionMembership: async () => ({
        verified: true,
        active: true,
        actor_ref: "authenticated-actor",
        tenant_id: "tenant-001",
        institution_id: "institution-001",
        membership_ref: "membership-001"
      }),
      resolveResource: async () => ({
        verified: true,
        resource_type: "event",
        resource_ref: "resource-001",
        tenant_id: "tenant-001",
        record_scope: "institution_scoped",
        record_owner_institution_id: "institution-002"
      })
    }),
    policyInformationProviders: makePolicyProviders(),
    policyAuthorityResolver: testPolicyAuthorityResolver,
    policyEvaluator: async () => {
      // Attempt post-validation mutation on original caller-owned submission
      submission.event.actor_ref = "attacker-actor";
      submission.event.payload.status = "tampered";
      submission.submission_id = "forged-submission";
      return {
        outcome: "PERMIT",
        reason_code: "explicit_policy_permit",
        policy_references: ["policy-001"],
        policy_version: "policy-set-v1",
        evidence_references: ["permission-source-001"],
        enforcement_point_ref: "pep-001",
        validity: {
          valid_from: "2026-11-19T15:00:00.000Z",
          valid_until: "2026-11-19T17:00:00.000Z"
        },
        obligations: []
      };
    },
    resolveSubmissionContext: async () => {
      submission.event.payload.learner_ref = "tampered-learner";
      return {
        resource_ref: "resource-001",
        tenant_context: "tenant-001",
        institution_context: "institution-001",
        purpose: "instruction",
        enforcement_context: "pep-001"
      };
    },
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyDependencySnapshot: async () => ({ verified: true, current: true }),
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) => ({
      verified: true,
      current: true,
      ...structuredClone(policyAuthority)
    }),
    idFactory: () => "decision-001",
    now: () => new Date(NOW)
  });

  const result = await service.submitEvent({
    submission,
    requestId: "req-001",
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://issuer.test",
      subject: "sub-actor-001"
    }
  });

  assert.equal(result.status, "accepted");
  assert.equal(result.data.submission_id, "submission-001");

  const stored = await repository.getSubmissionsByEventId("event-001", {
    tenant_id: "tenant-001",
    record_scope: "institution_scoped",
    record_owner_institution_id: "institution-002"
  });
  assert.equal(stored.length, 1);
  assert.equal(stored[0].submission_id, "submission-001");
  assert.equal(stored[0].event.actor_ref, "authenticated-actor");
  assert.equal(stored[0].event.payload.learner_ref, "learner-001");
  assert.equal(stored[0].event.payload.status, "present");
});

test("adversarial: getter trap on submission is rejected without invoking getter", async () => {
  let getterInvoked = false;
  const evilSubmission = {
    submission_id: "sub-evil",
    event: {}
  };
  Object.defineProperty(evilSubmission.event, "actor_ref", {
    enumerable: true,
    get() {
      getterInvoked = true;
      return "authenticated-actor";
    }
  });

  const service = createEventSubmissionService({
    repository: createInMemoryEventLedgerRepository(),
    trustedContextProviderFactory: () => ({}),
    policyInformationProviders: makePolicyProviders(),
    policyAuthorityResolver: testPolicyAuthorityResolver,
    policyEvaluator: async () => ({}),
    resolveSubmissionContext: async () => ({ resource_ref: "resource-001" }),
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false })
  });

  const result = await service.submitEvent({
    submission: evilSubmission,
    requestId: "req-evil",
    authenticatedPrincipal: {
      verified: true,
      issuer: "https://issuer.test",
      subject: "sub-actor-001"
    }
  });

  assert.equal(result.status, "unavailable");
  assert.equal(result.reason, "invalid_submission");
  assert.equal(getterInvoked, false);
});

test("adversarial: PEP isolates decision evidence and operationContext from mid-flight mutation", async () => {
  const decision = {
    outcome: "PERMIT",
    reason: "permitted",
    decision_evidence: validV050Evidence()
  };
  const operationContext = {
    actor_ref: "authenticated-actor",
    action: "event.submission.create",
    resource_ref: "resource-001",
    tenant_id: "tenant-001",
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id: "institution-001",
      resource_owner_institution_id: "institution-002"
    },
    principal: { type: "person" },
    authority_revision: { tenant_id: "tenant-001", revision: 1 }
  };

  let executedActor = null;
  let executedResource = null;

  const result = await enforceAuthorizationDecision({
    decision,
    operationContext,
    verifyAuthenticity: async () => {
      // Attempt TOCTOU mutation during async authenticity verification
      decision.decision_evidence.actor_ref = "evil-actor";
      decision.decision_evidence.resource_ref = "evil-resource";
      operationContext.actor_ref = "evil-actor";
      return true;
    },
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyDependencySnapshot: async () => ({ verified: true, current: true }),
    verifyPolicyAuthorityCurrent: async ({ policyAuthority }) => ({
      verified: true,
      current: true,
      ...structuredClone(policyAuthority)
    }),
    now: () => new Date(NOW),
    executeOperation: async (ctx) => {
      executedActor = ctx.actor_ref;
      executedResource = ctx.resource_ref;
    }
  });

  assert.equal(result.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(executedActor, "authenticated-actor");
  assert.equal(executedResource, "resource-001");
});

test("adversarial: policy authority verifier isolates repository records from post-read mutation", async () => {
  const policySetRecord = {
    policy_set_ref: "policy-set-001",
    policy_key: "event-submission-policy",
    tenant_id: "tenant-001",
    scope_type: "institution",
    institution_id: "institution-002",
    platform_system_scope: null,
    status: "active"
  };

  const verifier = createPolicyAuthorityVerifier({
    repository: {
      resolvePolicySetByRef: async () => policySetRecord,
      resolvePolicyVersion: async () => ({
        policy_version_ref: "policy-version-001",
        policy_set_ref: "policy-set-001",
        policy_key: "event-submission-policy",
        tenant_id: "tenant-001",
        scope_type: "institution",
        institution_id: "institution-002",
        platform_system_scope: null,
        policy_set_status: "active",
        version_number: 1,
        policy_document_json: POLICY_DOCUMENT_JSON,
        content_digest: POLICY_DIGEST,
        created_by_actor_ref: "actor-001",
        created_at: NOW
      }),
      listPublicationEvents: async () => ([{
        publication_event_ref: "pub-event-001",
        policy_set_ref: "policy-set-001",
        policy_version_ref: "policy-version-001",
        event_type: "published",
        occurred_at: NOW
      }]),
      listPolicyApprovals: async () => ([{
        approval_ref: "approval-001",
        policy_version_ref: "policy-version-001",
        reviewer_actor_ref: "reviewer-actor",
        authority_ref: "authority-001",
        reason: "Approved under configured governance",
        provenance_ref: "provenance-001",
        decision: "approved",
        decided_at: NOW
      }])
    },
    verifyPublicationEvent: async ({ policySet }) => {
      // Mutate external repository object mid-flight
      policySetRecord.status = "retired";
      assert.equal(policySet.status, "active");
      return {
        verified: true,
        history_complete: true,
        authoritative_order: true,
        current_event_ref: "pub-event-001",
        current_event_type: "published",
        current_policy_version_ref: "policy-version-001",
        history_revision: "pub-rev-001"
      };
    },
    verifyApprovals: async () => ({
      verified: true,
      approved: true,
      governance_policy_ref: "gov-policy-001",
      governance_policy_version: "1",
      reviewed_approval_refs: ["approval-001"],
      reviewer_authority_verified: true,
      quorum_satisfied: true,
      separation_of_duties_satisfied: true,
      rejections_evaluated: true,
      provenance_verified: true,
      revocation_status_current: true
    }),
    checkPolicyRevocation: async () => ({ verified: true, revoked: false })
  });

  const evidence = validV050Evidence();

  const result = await verifier({
    policyAuthority: evidence.policy_authority,
    decisionEvidence: evidence,
    operationContext: {
      actor_ref: "authenticated-actor",
      action: "event.submission.create",
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      resource_scope: {
        type: "institution_scoped",
        requesting_institution_id: "institution-001",
        resource_owner_institution_id: "institution-002"
      },
      principal: { type: "person" }
    }
  });

  assert.equal(result.verified, true, result.reason);
  assert.equal(result.current, true);
});

test("adversarial: production runtime refuses to construct without complete composition options", () => {
  assert.throws(
    () => createServerRuntime({
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "3000",
        DATABASE_PATH: "/var/lib/uep/uep.sqlite",
        OIDC_ISSUER: "https://idp.uep-prod.org",
        OIDC_AUDIENCE: "uep-api",
        OIDC_JWKS_URI: "https://idp.uep-prod.org/.well-known/jwks.json"
      }
    }),
    /Production runtime requires explicit applicationCompositionOptions/
  );
});
