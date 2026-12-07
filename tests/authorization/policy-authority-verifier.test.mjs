import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  createPolicyAuthorityVerifier,
  POLICY_AUTHORITY_VERIFICATION_FAILURE
} from "../../src/authorization/policy-authority-verifier.mjs";
import { createPolicyAuthorityResolver } from "../../src/authorization/policy-authority-resolver.mjs";
import { createSqlitePolicyAuthorityRepository } from "../../src/authorization/sqlite-policy-authority.mjs";
import {
  evaluateAuthorizationDecision,
  AUTHORIZATION_OUTCOME
} from "../../src/authorization/policy-decision-point.mjs";
import {
  enforceAuthorizationDecision,
  ENFORCEMENT_STATUS,
  PEP_FAILURE
} from "../../src/authorization/policy-enforcement-point.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";

const POLICY_DOCUMENT_JSON = JSON.stringify({
  rules: [
    {
      effect: "permit",
      action: "learner.record.read"
    }
  ]
});

function digest(value) {
  return `sha256:${createHash("sha256")
    .update(value, "utf8")
    .digest("hex")}`;
}

const NOW = "2026-12-06T12:00:00.000Z";

function createPolicySet(overrides = {}) {
  return {
    policy_set_ref: "policy-set-001",
    tenant_id: "tenant-001",
    scope_type: "institution",
    institution_id: "institution-owner-001",
    platform_system_scope: null,
    policy_key: "learner-record-access",
    status: "active",
    ...overrides
  };
}

function createPolicyVersion(overrides = {}) {
  return {
    policy_version_ref: "policy-version-001",
    policy_set_ref: "policy-set-001",
    tenant_id: "tenant-001",
    scope_type: "institution",
    institution_id: "institution-owner-001",
    platform_system_scope: null,
    policy_set_status: "active",
    version_number: 1,
    policy_document_json: POLICY_DOCUMENT_JSON,
    content_digest: digest(POLICY_DOCUMENT_JSON),
    created_by_actor_ref: "actor-001",
    created_at: NOW,
    ...overrides
  };
}

function createPublicationEvent(overrides = {}) {
  return {
    publication_event_ref: "publication-event-001",
    policy_set_ref: "policy-set-001",
    policy_version_ref: "policy-version-001",
    event_type: "published",
    occurred_at: NOW,
    ...overrides
  };
}

function createApproval(overrides = {}) {
  return {
    approval_ref: "approval-001",
    policy_version_ref: "policy-version-001",
    reviewer_actor_ref: "reviewer-001",
    decision: "approved",
    authority_ref: "reviewer-authority-001",
    reason: "Approved under configured governance",
    decided_at: NOW,
    provenance_ref: "approval-provenance-001",
    ...overrides
  };
}

function createRecordedAuthority(overrides = {}) {
  return {
    policy_set_ref: "policy-set-001",
    policy_key: "learner-record-access",
    policy_version_ref: "policy-version-001",
    policy_content_digest: digest(POLICY_DOCUMENT_JSON),
    publication_event_ref: "publication-event-001",
    publication_history_revision: "publication-history-001",
    approval_refs: ["approval-001"],
    governance_policy_ref: "governance-policy-001",
    governance_policy_version: "1",
    scope: {
      type: "institution_scoped",
      tenant_id: "tenant-001",
      institution_id: "institution-owner-001"
    },
    ...overrides
  };
}

function createOperationContext(overrides = {}) {
  return {
    actor_ref: "actor-001",
    action: "learner.record.read",
    resource_ref: "resource-001",
    tenant_id: "tenant-001",
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id: "institution-owner-001",
      resource_owner_institution_id: "institution-owner-001"
    },
    principal: { type: "person" },
    ...overrides
  };
}

function createHarness(overrides = {}) {
  const state = {
    policySet: createPolicySet(),
    policyVersion: createPolicyVersion(),
    publicationEvents: [createPublicationEvent()],
    approvals: [createApproval()],
    ...overrides
  };

  const repository = {
    async resolvePolicySetByRef() {
      return state.policySet;
    },
    async resolvePolicyVersion() {
      return state.policyVersion;
    },
    async listPublicationEvents() {
      return state.publicationEvents;
    },
    async listPolicyApprovals() {
      return state.approvals;
    }
  };

  const verifyPolicyAuthorityCurrent = createPolicyAuthorityVerifier({
    repository,
    verifyPublicationEvent:
      overrides.verifyPublicationEvent ??
      (async ({ publicationEvents }) => {
        const latest = publicationEvents.at(-1);
        return {
          verified: true,
          history_complete: true,
          authoritative_order: true,
          current_event_ref: latest.publication_event_ref,
          current_event_type: latest.event_type,
          current_policy_version_ref: latest.policy_version_ref,
          history_revision: "publication-history-001"
        };
      }),
    verifyApprovals:
      overrides.verifyApprovals ??
      (async ({ approvals }) => ({
        verified: true,
        approved: true,
        governance_policy_ref: "governance-policy-001",
        governance_policy_version: "1",
        reviewed_approval_refs: approvals.map(a => a.approval_ref),
        reviewer_authority_verified: true,
        quorum_satisfied: true,
        separation_of_duties_satisfied: true,
        rejections_evaluated: true,
        provenance_verified: true,
        revocation_status_current: true
      })),
    checkPolicyRevocation:
      overrides.checkPolicyRevocation ??
      (async () => ({ verified: true, revoked: false }))
  });

  return { verifyPolicyAuthorityCurrent, state };
}

test("verifies current authoritative institution-scoped policy from repository state", async () => {
  const { verifyPolicyAuthorityCurrent } = createHarness();
  const result = await verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority(),
    operationContext: createOperationContext()
  });

  assert.equal(result.verified, true);
  assert.equal(result.current, true);
  assert.equal(result.policy_set_ref, "policy-set-001");
  assert.equal(result.policy_version_ref, "policy-version-001");
  assert.equal(result.publication_event_ref, "publication-event-001");
  assert.deepEqual(result.approval_refs, ["approval-001"]);
  assert.deepEqual(result.scope, {
    type: "institution_scoped",
    tenant_id: "tenant-001",
    institution_id: "institution-owner-001"
  });
  assert.equal(Object.isFrozen(result), true);
});

test("verifies current authoritative platform-system-scoped policy", async () => {
  const { verifyPolicyAuthorityCurrent } = createHarness({
    policySet: createPolicySet({
      scope_type: "platform_system",
      institution_id: null,
      platform_system_scope: "platform.audit.read"
    }),
    policyVersion: createPolicyVersion({
      scope_type: "platform_system",
      institution_id: null,
      platform_system_scope: "platform.audit.read"
    })
  });

  const result = await verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority({
      scope: {
        type: "platform_system_scoped",
        tenant_id: "tenant-001",
        platform_system_scope: "platform.audit.read"
      }
    }),
    operationContext: createOperationContext({
      resource_scope: {
        type: "platform_system_scoped",
        platform_system_scope: "platform.audit.read",
        authority_ref: "platform-authority-001",
        accountable_owner_ref: "owner-001"
      },
      principal: {
        type: "service",
        service_principal_ref: "service-001",
        accountable_owner_ref: "owner-001"
      }
    })
  });

  assert.equal(result.verified, true);
  assert.equal(result.current, true);
  assert.deepEqual(result.scope, {
    type: "platform_system_scoped",
    tenant_id: "tenant-001",
    platform_system_scope: "platform.audit.read"
  });
});

test("fails closed when the policy set becomes inactive before enforcement", async () => {
  const { verifyPolicyAuthorityCurrent } = createHarness({
    policySet: createPolicySet({ status: "inactive" })
  });

  const result = await verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority(),
    operationContext: createOperationContext()
  });

  assert.equal(result.verified, false);
  assert.equal(result.current, false);
  assert.equal(result.reason, POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SET_INACTIVE);
});

test("fails closed when the policy publication is suspended or retired", async () => {
  const { verifyPolicyAuthorityCurrent } = createHarness({
    publicationEvents: [
      createPublicationEvent(),
      createPublicationEvent({
        publication_event_ref: "publication-event-002",
        event_type: "suspended",
        occurred_at: "2026-12-06T12:01:00.000Z"
      })
    ]
  });

  const result = await verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority(),
    operationContext: createOperationContext()
  });

  assert.equal(result.verified, false);
  assert.equal(result.current, false);
  assert.equal(result.reason, POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_NOT_PUBLISHED);
});

test("fails closed when a newer policy version supersedes the decided version", async () => {
  const { verifyPolicyAuthorityCurrent } = createHarness({
    publicationEvents: [
      createPublicationEvent(),
      createPublicationEvent({
        publication_event_ref: "publication-event-002",
        policy_version_ref: "policy-version-002",
        event_type: "published",
        occurred_at: "2026-12-06T12:01:00.000Z"
      })
    ]
  });

  const result = await verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority(),
    operationContext: createOperationContext()
  });

  assert.equal(result.verified, false);
  assert.equal(result.current, false);
  assert.equal(result.reason, POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SUPERSEDED);
});

test("fails closed when publication history revision drifts", async () => {
  const { verifyPolicyAuthorityCurrent } = createHarness();

  const result = await verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority({
      publication_history_revision: "publication-history-stale"
    }),
    operationContext: createOperationContext()
  });

  assert.equal(result.verified, false);
  assert.equal(result.reason, POLICY_AUTHORITY_VERIFICATION_FAILURE.PUBLICATION_REVISION_MISMATCH);
});

test("fails closed when persisted policy content digest does not match stored JSON", async () => {
  const { verifyPolicyAuthorityCurrent } = createHarness({
    policyVersion: createPolicyVersion({
      policy_document_json: JSON.stringify({ tampered: true })
    })
  });

  const result = await verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority(),
    operationContext: createOperationContext()
  });

  assert.equal(result.verified, false);
  assert.equal(result.reason, POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_DIGEST_INVALID);
});

test("fails closed when policy revocation reports revoked or unavailable", async () => {
  const revokedHarness = createHarness({
    checkPolicyRevocation: async () => ({ verified: true, revoked: true })
  });

  const revokedResult = await revokedHarness.verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority(),
    operationContext: createOperationContext()
  });

  assert.equal(revokedResult.verified, false);
  assert.equal(revokedResult.reason, POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_REVOKED);

  const unavailableHarness = createHarness({
    checkPolicyRevocation: async () => {
      throw new Error("revocation service unreachable");
    }
  });

  const unavailableResult = await unavailableHarness.verifyPolicyAuthorityCurrent({
    policyAuthority: createRecordedAuthority(),
    operationContext: createOperationContext()
  });

  assert.equal(unavailableResult.verified, false);
  assert.equal(unavailableResult.reason, POLICY_AUTHORITY_VERIFICATION_FAILURE.REVOCATION_UNVERIFIED);
});

test("end-to-end SQLite PIP -> PDP v0.5.0 -> PEP executes when policy is current and fails closed after suspension", async () => {
  const db = new DatabaseSync(":memory:");
  runSqliteMigrations(db, SQLITE_MIGRATIONS);

  const policyJson = JSON.stringify({ rules: [{ effect: "permit" }] });
  const policyDigest = digest(policyJson);

  db.exec(`
    INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at)
    VALUES ('tenant-001', 'Tenant 1', 'active', '${NOW}', '${NOW}');

    INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at)
    VALUES
      ('institution-member-001', 'Member Inst', 'active', '${NOW}', '${NOW}'),
      ('institution-owner-001', 'Owner Inst', 'active', '${NOW}', '${NOW}');

    INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at)
    VALUES
      ('tenant-001', 'institution-member-001', 'active', '${NOW}', '${NOW}'),
      ('tenant-001', 'institution-owner-001', 'active', '${NOW}', '${NOW}');

    INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at)
    VALUES
      ('actor-001', 'person', 'active', '${NOW}', '${NOW}'),
      ('reviewer-001', 'person', 'active', '${NOW}', '${NOW}');

    INSERT INTO authorization_policy_sets (
      policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope,
      policy_key, display_name, status, created_at, updated_at
    ) VALUES (
      'policy-set-001', 'tenant-001', 'institution', 'institution-owner-001', NULL,
      'learner-record-access', 'Learner Record Access', 'active', '${NOW}', '${NOW}'
    );

    INSERT INTO authorization_policy_versions (
      policy_version_ref, policy_set_ref, version_number, policy_document_json,
      content_digest, created_by_actor_ref, created_at
    ) VALUES (
      'policy-version-001', 'policy-set-001', 1, '${policyJson}',
      '${policyDigest}', 'actor-001', '${NOW}'
    );

    INSERT INTO authorization_policy_references (
      policy_version_ref, reference_type, reference_ref, created_at
    ) VALUES (
      'policy-version-001', 'rule', 'allow-read', '${NOW}'
    );

    INSERT INTO authorization_policy_approvals (
      approval_ref, policy_version_ref, reviewer_actor_ref, decision,
      authority_ref, reason, decided_at, provenance_ref
    ) VALUES (
      'approval-001', 'policy-version-001', 'reviewer-001', 'approved',
      'reviewer-authority-001', 'Approved', '${NOW}', 'approval-provenance-001'
    );

    INSERT INTO authorization_policy_publication_events (
      publication_event_ref, policy_set_ref, policy_version_ref, event_type,
      actor_ref, authority_ref, provenance_ref, reason, occurred_at
    ) VALUES (
      'publication-event-001', 'policy-set-001', 'policy-version-001', 'published',
      'actor-001', 'pub-authority-001', 'pub-provenance-001', 'Initial publication', '${NOW}'
    );
  `);

  const policyRepository = createSqlitePolicyAuthorityRepository(db);

  const verifyPublicationEvent = async ({ publicationEvents }) => {
    const latest = publicationEvents.at(-1);
    return {
      verified: true,
      history_complete: true,
      authoritative_order: true,
      current_event_ref: latest.publication_event_ref,
      current_event_type: latest.event_type,
      current_policy_version_ref: latest.policy_version_ref,
      history_revision: "publication-history-revision-001"
    };
  };

  const verifyApprovals = async ({ approvals }) => ({
    verified: true,
    approved: true,
    governance_policy_ref: "governance-policy-001",
    governance_policy_version: "1",
    reviewed_approval_refs: approvals.map(a => a.approval_ref),
    reviewer_authority_verified: true,
    quorum_satisfied: true,
    separation_of_duties_satisfied: true,
    rejections_evaluated: true,
    provenance_verified: true,
    revocation_status_current: true
  });

  const policyAuthorityResolver = createPolicyAuthorityResolver({
    repository: policyRepository,
    resolvePolicyKey: async () => "learner-record-access",
    verifyPublicationEvent,
    verifyApprovals
  });

  const verifyPolicyAuthorityCurrent = createPolicyAuthorityVerifier({
    repository: policyRepository,
    verifyPublicationEvent,
    verifyApprovals,
    checkPolicyRevocation: async () => ({ verified: true, revoked: false })
  });

  const trustedContext = {
    status: "resolved",
    trusted: true,
    actor: { actor_ref: "actor-001", actor_type: "person" },
    tenant: { tenant_id: "tenant-001" },
    resource: {
      resource_ref: "resource-001",
      tenant_id: "tenant-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "institution-owner-001"
    },
    institutional_membership: {
      actor_ref: "actor-001",
      tenant_id: "tenant-001",
      institution_id: "institution-owner-001",
      membership_ref: "membership-001"
    }
  };

  const fact = value => async () => ({
    verified: true,
    source_ref: "pip-source-001",
    observed_at: "2026-12-06T11:59:00.000Z",
    valid_from: "2026-12-06T11:00:00.000Z",
    valid_until: "2026-12-06T13:00:00.000Z",
    value
  });

  const decision = await evaluateAuthorizationDecision({
    request: {
      decision_request_id: "req-sqlite-001",
      actor_ref: "actor-001",
      actor_type: "person",
      action: "learner.record.read",
      resource_ref: "resource-001",
      tenant_context: "tenant-001",
      institution_context: "institution-owner-001",
      purpose: "instruction",
      request_time: NOW,
      enforcement_context: "pep-001",
      evidence_references: []
    },
    trustedContext,
    policyInformationProviders: {
      permissions: fact([{ permission: "learner.record.read" }]),
      relationships: fact([]),
      restrictions: fact([]),
      delegations: fact([]),
      policyMetadata: fact({
        policy_version: "learner-record-access@1",
        policy_references: ["rule:allow-read"]
      })
    },
    policyAuthorityResolver,
    policyEvaluator: async ({ policy_information }) => ({
      outcome: AUTHORIZATION_OUTCOME.PERMIT,
      reason_code: "explicit_policy_permit",
      policy_references: policy_information.policy_authority.policy_references,
      policy_version: policy_information.policy_authority.policy_version,
      evidence_references: ["pip-source-001"],
      enforcement_point_ref: "pep-001",
      validity: {
        valid_from: "2026-12-06T11:00:00.000Z",
        valid_until: "2026-12-06T13:00:00.000Z"
      },
      obligations: []
    }),
    idFactory: () => "decision-sqlite-001",
    now: () => new Date(NOW)
  });

  assert.equal(decision.outcome, AUTHORIZATION_OUTCOME.PERMIT);
  assert.equal(decision.decision_evidence.evidence_schema_version, "0.5.0");

  const operationContext = createOperationContext();
  let executedCount = 0;

  const firstEnforcement = await enforceAuthorizationDecision({
    decision,
    operationContext,
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyPolicyAuthorityCurrent,
    now: () => new Date(NOW),
    executeOperation: async ctx => {
      executedCount += 1;
      assert.equal(ctx.policy_authority.policy_version_ref, "policy-version-001");
    }
  });

  assert.equal(firstEnforcement.status, ENFORCEMENT_STATUS.EXECUTED);
  assert.equal(executedCount, 1);

  // Suspend the policy in SQLite after PDP evaluation and verify PEP fails closed.
  db.exec(`
    UPDATE authorization_policy_sets
    SET status = 'suspended', updated_at = '2026-12-06T12:00:30.000Z'
WHERE policy_set_ref = 'policy-set-001';

INSERT INTO authorization_policy_publication_events (
      publication_event_ref, policy_set_ref, policy_version_ref, event_type,
      actor_ref, authority_ref, provenance_ref, reason, occurred_at
    ) VALUES (
      'publication-event-002', 'policy-set-001', 'policy-version-001', 'suspended',
      'actor-001', 'pub-authority-001', 'pub-provenance-001', 'Emergency suspension', '2026-12-06T12:00:30.000Z'
    );
  `);

  const secondEnforcement = await enforceAuthorizationDecision({
    decision,
    operationContext,
    verifyAuthenticity: async () => true,
    checkRevocation: async () => ({ verified: true, revoked: false }),
    verifyPolicyAuthorityCurrent,
    now: () => new Date("2026-12-06T12:00:45.000Z"),
    executeOperation: async () => {
      executedCount += 1;
    }
  });

  assert.equal(secondEnforcement.status, ENFORCEMENT_STATUS.INDETERMINATE);
  assert.equal(secondEnforcement.reason, PEP_FAILURE.POLICY_AUTHORITY_VERIFICATION_FAILED);
  assert.equal(executedCount, 1);

  db.close();
});
