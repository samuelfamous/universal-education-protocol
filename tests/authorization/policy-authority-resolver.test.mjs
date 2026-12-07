
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import {
  createPolicyAuthorityResolver,
  POLICY_AUTHORITY_FAILURE,
  POLICY_AUTHORITY_STATUS
} from "../../src/authorization/policy-authority-resolver.mjs";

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

function createTrustedContext(overrides = {}) {
  return {
    status: "resolved",
    trusted: true,
    actor: {
      actor_ref: "actor-001"
    },
    tenant: {
      tenant_id: "tenant-001"
    },
    resource: {
      tenant_id: "tenant-001",
      record_scope: "institution_scoped",
      record_owner_institution_id: "institution-owner-001"
    },
    institutional_membership: {
      actor_ref: "actor-001",
      tenant_id: "tenant-001",
      institution_id: "institution-member-001"
    },
    ...overrides
  };
}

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

function createReference(overrides = {}) {
  return {
    policy_version_ref: "policy-version-001",
    reference_type: "permission",
    reference_ref: "learner.record.read",
    ...overrides
  };
}

function createPublicationAttestation(overrides = {}) {
  return {
    verified: true,
    history_complete: true,
    authoritative_order: true,
    current_event_ref: "publication-event-001",
    current_event_type: "published",
    current_policy_version_ref: "policy-version-001",
    history_revision: "publication-history-revision-001",
    ...overrides
  };
}

function createApprovalAttestation(overrides = {}) {
  return {
    verified: true,
    approved: true,
    governance_policy_ref: "governance-policy-001",
    governance_policy_version: "1",
    reviewed_approval_refs: ["approval-001"],
    reviewer_authority_verified: true,
    quorum_satisfied: true,
    separation_of_duties_satisfied: true,
    rejections_evaluated: true,
    provenance_verified: true,
    revocation_status_current: true,
    ...overrides
  };
}

function createRepository(overrides = {}) {
  const policySet = createPolicySet();
  const policyVersion = createPolicyVersion();
  const publicationEvent = createPublicationEvent();
  const approval = createApproval();
  const reference = createReference();

  return {
    async resolvePolicySet() {
      return policySet;
    },

    async listPolicyVersions() {
      return [policyVersion];
    },

    async listPublicationEvents() {
      return [publicationEvent];
    },

    async listPolicyApprovals() {
      return [approval];
    },

    async listPolicyReferences() {
      return [reference];
    },

    ...overrides
  };
}

function createResolverOptions(overrides = {}) {
  const repository = createRepository();

  return {
    repository,
    resolvePolicyKey: async () => "learner-record-access",

    verifyPublicationEvent: async ({ publicationEvents }) => {
      const event = publicationEvents[0];

      return createPublicationAttestation({
        current_event_ref: event.publication_event_ref,
        current_event_type: event.event_type,
        current_policy_version_ref: event.policy_version_ref
      });
    },

    verifyApprovals: async ({ approvals }) => {
      return createApprovalAttestation({
        reviewed_approval_refs: approvals.map(
          approval => approval.approval_ref
        )
      });
    },

    ...overrides
  };
}

async function resolve(options = {}, context = createTrustedContext()) {
  const resolver = createPolicyAuthorityResolver(
    createResolverOptions(options)
  );

  return resolver.resolve({
    trustedContext: context,
    action: "learner.record.read"
  });
}

test("resolves a published policy with verified content and governance", async () => {
  const result = await resolve();

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.RESOLVED);
  assert.equal(result.resolved, true);
  assert.equal(result.authorization_granted, false);

  assert.equal(result.policy_set_ref, "policy-set-001");
  assert.equal(result.policy_version_ref, "policy-version-001");
  assert.equal(result.policy_version, "learner-record-access@1");
  assert.equal(result.policy_content_digest, digest(POLICY_DOCUMENT_JSON));

  assert.deepEqual(result.policy_references, [
    "permission:learner.record.read"
  ]);

  assert.equal(
    result.publication_event_ref,
    "publication-event-001"
  );

  assert.deepEqual(result.approval_refs, ["approval-001"]);
  assert.equal(
    result.governance_policy_ref,
    "governance-policy-001"
  );
});

test("uses resource-owner institution rather than membership institution", async () => {
  let receivedScope;

  const repository = createRepository({
    async resolvePolicySet(input) {
      receivedScope = input;
      return createPolicySet();
    }
  });

  const result = await resolve({ repository });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.RESOLVED);
  assert.equal(receivedScope.institutionId, "institution-owner-001");
  assert.notEqual(
    receivedScope.institutionId,
    "institution-member-001"
  );
});

test("returns indeterminate when trusted institutional membership is invalid", async () => {
  const context = createTrustedContext({
    institutional_membership: {
      actor_ref: "different-actor",
      tenant_id: "tenant-001",
      institution_id: "institution-member-001"
    }
  });

  const result = await resolve({}, context);

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE
  );
});

test("returns indeterminate when policy content digest does not match stored JSON", async () => {
  const repository = createRepository({
    async listPolicyVersions() {
      return [
        createPolicyVersion({
          content_digest: digest('{"rules":[]}')
        })
      ];
    }
  });

  const result = await resolve({ repository });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.POLICY_DIGEST_INVALID
  );
});

test("rejects placeholder and malformed digest values", async () => {
  const repository = createRepository({
    async listPolicyVersions() {
      return [
        createPolicyVersion({
          content_digest: "sha256:policy-digest-001"
        })
      ];
    }
  });

  const result = await resolve({ repository });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.POLICY_DIGEST_INVALID
  );
});

test("hashes the exact stored JSON representation", async () => {
  const changedJson = JSON.stringify(
    JSON.parse(POLICY_DOCUMENT_JSON),
    null,
    2
  );

  assert.notEqual(changedJson, POLICY_DOCUMENT_JSON);

  const repository = createRepository({
    async listPolicyVersions() {
      return [
        createPolicyVersion({
          policy_document_json: changedJson,
          content_digest: digest(POLICY_DOCUMENT_JSON)
        })
      ];
    }
  });

  const result = await resolve({ repository });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.POLICY_DIGEST_INVALID
  );
});

test("does not infer authoritative publication order from timestamps", async () => {
  const repository = createRepository({
    async listPublicationEvents() {
      return [
        createPublicationEvent({
          publication_event_ref: "publication-old",
          policy_version_ref: "policy-version-001",
          occurred_at: "2026-12-05T12:00:00.000Z"
        }),
        createPublicationEvent({
          publication_event_ref: "publication-new",
          policy_version_ref: "policy-version-002",
          occurred_at: "2026-12-06T12:00:00.000Z"
        })
      ];
    }
  });

  const result = await resolve({
    repository,
    verifyPublicationEvent: async () => ({
      verified: true,
      history_complete: true,
      authoritative_order: false,
      current_event_ref: "publication-new",
      current_event_type: "published",
      current_policy_version_ref: "policy-version-002",
      history_revision: "history-001"
    })
  });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.PUBLICATION_UNVERIFIED
  );
});

test("returns indeterminate when the authoritative current publication is suspended", async () => {
  const repository = createRepository({
    async listPublicationEvents() {
      return [
        createPublicationEvent({
          event_type: "suspended"
        })
      ];
    }
  });

  const result = await resolve({
    repository,
    verifyPublicationEvent: async ({ publicationEvents }) => {
      const event = publicationEvents[0];

      return createPublicationAttestation({
        current_event_type: event.event_type
      });
    }
  });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.POLICY_NOT_PUBLISHED
  );
});

test("returns indeterminate when approval quorum is not satisfied", async () => {
  const result = await resolve({
    verifyApprovals: async () =>
      createApprovalAttestation({
        quorum_satisfied: false
      })
  });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.APPROVALS_INVALID
  );
});

test("returns indeterminate when approval reviewer authority is unverified", async () => {
  const result = await resolve({
    verifyApprovals: async () =>
      createApprovalAttestation({
        reviewer_authority_verified: false
      })
  });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.APPROVALS_INVALID
  );
});

test("returns indeterminate when approval coverage omits a persisted approval", async () => {
  const repository = createRepository({
    async listPolicyApprovals() {
      return [
        createApproval(),
        createApproval({
          approval_ref: "approval-002",
          reviewer_actor_ref: "reviewer-002",
          authority_ref: "reviewer-authority-002",
          provenance_ref: "approval-provenance-002"
        })
      ];
    }
  });

  const result = await resolve({
    repository,
    verifyApprovals: async () =>
      createApprovalAttestation({
        reviewed_approval_refs: ["approval-001"]
      })
  });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.APPROVALS_INVALID
  );
});

test("rejects policy references that do not belong to the resolved version", async () => {
  const repository = createRepository({
    async listPolicyReferences() {
      return [
        createReference({
          policy_version_ref: "different-policy-version"
        })
      ];
    }
  });

  const result = await resolve({ repository });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.POLICY_REFERENCES_UNAVAILABLE
  );
});

test("returns indeterminate when the policy set is inactive", async () => {
  const repository = createRepository({
    async resolvePolicySet() {
      return createPolicySet({
        status: "suspended"
      });
    }
  });

  const result = await resolve({ repository });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.POLICY_SET_INACTIVE
  );
});

test("returns indeterminate when a repository operation fails", async () => {
  const repository = createRepository({
    async listPublicationEvents() {
      throw new Error("publication store unavailable");
    }
  });

  const result = await resolve({ repository });

  assert.equal(result.status, POLICY_AUTHORITY_STATUS.INDETERMINATE);
  assert.equal(
    result.reason,
    POLICY_AUTHORITY_FAILURE.PUBLICATION_HISTORY_UNAVAILABLE
  );
});

test("requires trusted resolver and governance dependencies at construction", () => {
  assert.throws(
    () => createPolicyAuthorityResolver({}),
    /repository/i
  );

  assert.throws(
    () => createPolicyAuthorityResolver({
      repository: createRepository(),
      resolvePolicyKey: async () => "learner-record-access"
    }),
    /verifiers/i
  );
});

test("returns deeply immutable resolved policy metadata", async () => {
  const result = await resolve();

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.scope), true);
  assert.equal(Object.isFrozen(result.policy_document), true);
  assert.equal(Object.isFrozen(result.policy_document.rules), true);
  assert.equal(Object.isFrozen(result.policy_references), true);

  assert.throws(() => {
    result.policy_document.rules.push({
      effect: "permit",
      action: "untrusted.action"
    });
  }, TypeError);
});
