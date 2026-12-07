import test from "node:test";
import assert from "node:assert/strict";

import {
  createSqlitePolicyAuthorityRepository
} from "../../src/authorization/sqlite-policy-authority.mjs";

const policySetRow = {
  policy_set_ref: "policy-set-001",
  tenant_id: "tenant-001",
  scope_type: "institution",
  institution_id: "institution-001",
  platform_system_scope: null,
  policy_key: "learner-record-access",
  display_name: "Learner Record Access",
  status: "active",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z"
};

const policyVersionRow = {
  policy_version_ref: "policy-version-001",
  policy_set_ref: "policy-set-001",
  tenant_id: "tenant-001",
  scope_type: "institution",
  institution_id: "institution-001",
  platform_system_scope: null,
  policy_key: "learner-record-access",
  policy_set_status: "active",
  version_number: 1,
  policy_document_json: JSON.stringify({
    rules: [
      {
        effect: "permit",
        action: "learner.record.read"
      }
    ]
  }),
  content_digest: "sha256:policy-digest-001",
  created_by_actor_ref: "actor-001",
  created_at: "2026-01-02T00:00:00.000Z"
};

function createDatabase({
  getResult = null,
  allResults = []
} = {}) {
  const calls = [];

  const database = {
    prepare(sql) {
      return {
        get(...parameters) {
          calls.push({
            method: "get",
            sql,
            parameters
          });

          return getResult;
        },

        all(...parameters) {
          calls.push({
            method: "all",
            sql,
            parameters
          });

          return allResults;
        }
      };
    }
  };

  return { database, calls };
}

test("requires a caller-owned SQLite connection", () => {
  assert.throws(
    () => createSqlitePolicyAuthorityRepository(null),
    /ready SQLite database connection/
  );

  assert.throws(
    () => createSqlitePolicyAuthorityRepository({}),
    /ready SQLite database connection/
  );
});

test("resolves an institution policy set within its exact tenant and scope", () => {
  const { database, calls } = createDatabase({
    getResult: policySetRow
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.resolvePolicySet({
    tenantId: "tenant-001",
    scopeType: "institution",
    institutionId: "institution-001",
    policyKey: "learner-record-access"
  });

  assert.equal(result.policy_set_ref, "policy-set-001");
  assert.equal(result.tenant_id, "tenant-001");
  assert.equal(result.institution_id, "institution-001");
  assert.equal(result.platform_system_scope, null);

  assert.deepEqual(calls[0].parameters, [
    "tenant-001",
    "institution",
    "institution-001",
    null,
    "learner-record-access"
  ]);

  assert.match(calls[0].sql, /tenant_id = \?/);
  assert.match(calls[0].sql, /institution_id IS \?/);
  assert.match(calls[0].sql, /platform_system_scope IS \?/);
});

test("rejects ambiguous or incomplete policy-set scope", () => {
  const { database, calls } = createDatabase();
  const repository = createSqlitePolicyAuthorityRepository(database);

  assert.equal(repository.resolvePolicySet({
    tenantId: "tenant-001",
    scopeType: "institution",
    institutionId: "institution-001",
    platformSystemScope: "platform.audit",
    policyKey: "policy"
  }), null);

  assert.equal(repository.resolvePolicySet({
    tenantId: "tenant-001",
    scopeType: "institution",
    policyKey: "policy"
  }), null);

  assert.equal(repository.resolvePolicySet({
    tenantId: "tenant-001",
    scopeType: "unknown",
    policyKey: "policy"
  }), null);

  assert.equal(repository.resolvePolicySet({
    tenantId: "tenant-001",
    scopeType: "institution",
    institutionId: "institution-001"
  }), null);

  assert.equal(calls.length, 0);
});

test("rejects simultaneous policy set reference and policy key selectors", () => {
  const { database, calls } = createDatabase();
  const repository = createSqlitePolicyAuthorityRepository(database);

  assert.equal(repository.resolvePolicySet({
    tenantId: "tenant-001",
    scopeType: "institution",
    institutionId: "institution-001",
    policySetRef: "policy-set-001",
    policyKey: "learner-record-access"
  }), null);

  assert.equal(calls.length, 0);
});

test("resolves policy sets by tenant and policy-set reference", () => {
  const { database, calls } = createDatabase({
    getResult: policySetRow
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.resolvePolicySetByRef({
    tenantId: "tenant-001",
    policySetRef: "policy-set-001"
  });

  assert.equal(result.policy_set_ref, "policy-set-001");
  assert.deepEqual(calls[0].parameters, [
    "tenant-001",
    "policy-set-001"
  ]);
});

test("lists versions through the tenant-owned policy set", () => {
  const { database, calls } = createDatabase({
    allResults: [policyVersionRow]
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.listPolicyVersions({
    tenantId: "tenant-001",
    policySetRef: "policy-set-001"
  });

  assert.equal(result.length, 1);
  assert.equal(
    result[0].policy_version_ref,
    "policy-version-001"
  );
  assert.equal(result[0].tenant_id, "tenant-001");
  assert.deepEqual(result[0].policy_document, {
    rules: [
      {
        effect: "permit",
        action: "learner.record.read"
      }
    ]
  });

  assert.deepEqual(calls[0].parameters, [
    "tenant-001",
    "policy-set-001"
  ]);

  assert.match(calls[0].sql, /JOIN authorization_policy_sets/);
  assert.match(calls[0].sql, /policy_set\.tenant_id = \?/);
  assert.match(calls[0].sql, /ORDER BY version\.version_number ASC/);
});

test("resolves a policy version only through its tenant-owned policy set", () => {
  const { database, calls } = createDatabase({
    getResult: policyVersionRow
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.resolvePolicyVersion({
    tenantId: "tenant-001",
    policyVersionRef: "policy-version-001"
  });

  assert.equal(
    result.policy_version_ref,
    "policy-version-001"
  );

  assert.deepEqual(calls[0].parameters, [
    "tenant-001",
    "policy-version-001"
  ]);

  assert.match(calls[0].sql, /JOIN authorization_policy_sets/);
  assert.match(calls[0].sql, /policy_set\.tenant_id = \?/);
});

test("lists approvals using tenant-scoped version joins", () => {
  const approval = {
    approval_ref: "approval-001",
    policy_version_ref: "policy-version-001",
    reviewer_actor_ref: "reviewer-001",
    decision: "approved",
    authority_ref: "authority-001",
    reason: "Recorded approval",
    decided_at: "2026-01-03T00:00:00.000Z",
    provenance_ref: "provenance-001"
  };

  const { database, calls } = createDatabase({
    allResults: [approval]
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.listPolicyApprovals({
    tenantId: "tenant-001",
    policyVersionRef: "policy-version-001"
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].decision, "approved");
  assert.equal(result[0].authority_ref, "authority-001");

  assert.deepEqual(calls[0].parameters, [
    "tenant-001",
    "policy-version-001"
  ]);

  assert.match(calls[0].sql, /JOIN authorization_policy_versions/);
  assert.match(calls[0].sql, /JOIN authorization_policy_sets/);
});

test("lists policy references using tenant-scoped version joins", () => {
  const reference = {
    policy_version_ref: "policy-version-001",
    reference_type: "permission",
    reference_ref: "learner.record.read",
    created_at: "2026-01-02T00:00:00.000Z"
  };

  const { database, calls } = createDatabase({
    allResults: [reference]
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.listPolicyReferences({
    tenantId: "tenant-001",
    policyVersionRef: "policy-version-001"
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].reference_type, "permission");

  assert.deepEqual(calls[0].parameters, [
    "tenant-001",
    "policy-version-001"
  ]);

  assert.match(calls[0].sql, /JOIN authorization_policy_sets/);
});

test("lists publication events through a tenant-owned policy set", () => {
  const publication = {
    publication_event_ref: "publication-001",
    policy_set_ref: "policy-set-001",
    policy_version_ref: "policy-version-001",
    event_type: "published",
    actor_ref: "publisher-001",
    authority_ref: "authority-001",
    provenance_ref: "provenance-001",
    reason: "Publication record",
    occurred_at: "2026-01-04T00:00:00.000Z"
  };

  const { database, calls } = createDatabase({
    allResults: [publication]
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.listPublicationEvents({
    tenantId: "tenant-001",
    policySetRef: "policy-set-001"
  });

  assert.equal(result.length, 1);
  assert.equal(result[0].event_type, "published");

  assert.deepEqual(calls[0].parameters, [
    "tenant-001",
    "policy-set-001"
  ]);

  assert.match(calls[0].sql, /JOIN authorization_policy_sets/);
});

test("returns immutable policy records and nested policy documents", () => {
  const { database } = createDatabase({
    getResult: policyVersionRow
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.resolvePolicyVersion({
    tenantId: "tenant-001",
    policyVersionRef: "policy-version-001"
  });

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.policy_document), true);
  assert.equal(Object.isFrozen(result.policy_document.rules), true);
  assert.equal(Object.isFrozen(result.policy_document.rules[0]), true);
});

test("does not expose malformed policy documents as parsed objects", () => {
  const { database } = createDatabase({
    getResult: {
      ...policyVersionRow,
      policy_document_json: "{invalid-json"
    }
  });

  const repository = createSqlitePolicyAuthorityRepository(database);

  const result = repository.resolvePolicyVersion({
    tenantId: "tenant-001",
    policyVersionRef: "policy-version-001"
  });

  assert.equal(result.policy_document, null);
  assert.equal(result.policy_document_json, "{invalid-json");
});

test("invalid tenant or reference inputs do not query the database", () => {
  const { database, calls } = createDatabase();
  const repository = createSqlitePolicyAuthorityRepository(database);

  assert.equal(repository.resolvePolicySetByRef({
    tenantId: "",
    policySetRef: "policy-set-001"
  }), null);

  assert.equal(repository.resolvePolicyVersion({
    tenantId: "tenant-001",
    policyVersionRef: ""
  }), null);

  assert.deepEqual(repository.listPolicyVersions({
    tenantId: "",
    policySetRef: "policy-set-001"
  }), []);

  assert.deepEqual(repository.listPolicyApprovals({
    tenantId: "tenant-001",
    policyVersionRef: ""
  }), []);

  assert.deepEqual(repository.listPolicyReferences({
    tenantId: "",
    policyVersionRef: "policy-version-001"
  }), []);

  assert.deepEqual(repository.listPublicationEvents({
    tenantId: "tenant-001",
    policySetRef: ""
  }), []);

  assert.equal(calls.length, 0);
});
