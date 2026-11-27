import test from "node:test";
import assert from "node:assert/strict";

import {
  resolvePolicyInformationDependencySnapshot
} from "../../src/authorization/policy-information-dependency-snapshot.mjs";

const now = new Date("2026-11-19T16:00:00.000Z");

function envelope(value, sourceRef, dependency) {
  return {
    verified: true,
    source_ref: sourceRef,
    observed_at: "2026-11-19T15:59:00.000Z",
    valid_from: "2026-11-19T15:00:00.000Z",
    valid_until: "2026-11-19T17:00:00.000Z",
    value,
    ...(dependency === undefined ? {} : { dependency })
  };
}

test("resolves and normalizes explicitly declared provider dependencies", () => {
  const result = resolvePolicyInformationDependencySnapshot({
    permissions: envelope(
      [{ permission: "learner.record.read" }],
      "permission-evidence-001",
      {
        authority_ref: "identity-authority",
        dependency_type: "institutional_membership",
        dependency_scope: {
          tenant_id: "tenant-001",
          institution_id: "institution-001",
          actor_ref: "actor-001"
        },
        revision: "membership-revision-7"
      }
    )
  }, { now });

  assert.equal(result.valid, true);
  assert.equal(result.status, "resolved");
  assert.equal(result.dependencies.length, 1);
  assert.equal(
    result.dependencies[0].authority_ref,
    "identity-authority"
  );
  assert.equal(
    result.dependencies[0].evidence_ref,
    "permission-evidence-001"
  );
  assert.equal(result.authorization_granted, false);
});

test("returns an explicit empty snapshot for providers without descriptors", () => {
  const result = resolvePolicyInformationDependencySnapshot({
    permissions: envelope(
      [{ permission: "learner.record.read" }],
      "permission-evidence-001"
    ),
    relationships: envelope([], "relationship-evidence-001")
  }, { now });

  assert.equal(result.valid, true);
  assert.equal(result.status, "resolved");
  assert.deepEqual(result.dependencies, []);
  assert.equal(result.authorization_granted, false);
});

test("fails closed when a provider explicitly supplies a malformed descriptor", () => {
  const result = resolvePolicyInformationDependencySnapshot({
    permissions: envelope(
      [{ permission: "learner.record.read" }],
      "permission-evidence-001",
      null
    )
  }, { now });

  assert.equal(result.valid, false);
  assert.equal(result.status, "indeterminate");
  assert.equal(result.reason, "dependency_descriptor_invalid");
  assert.deepEqual(result.dependencies, []);
});

test("fails closed when a dependency snapshot contains conflicting revisions", () => {
  const result = resolvePolicyInformationDependencySnapshot({
    permissions: envelope([], "permission-evidence-001", {
      authority_ref: "membership-authority",
      dependency_type: "institutional_membership",
      dependency_scope: {
        tenant_id: "tenant-001",
        institution_id: "institution-001"
      },
      revision: "revision-1"
    }),
    relationships: envelope([], "relationship-evidence-001", {
      authority_ref: "membership-authority",
      dependency_type: "institutional_membership",
      dependency_scope: {
        tenant_id: "tenant-001",
        institution_id: "institution-001"
      },
      revision: "revision-2"
    })
  }, { now });

  assert.equal(result.valid, false);
  assert.equal(result.status, "indeterminate");
  assert.equal(result.reason, "dependency_snapshot_invalid");
  assert.deepEqual(result.dependencies, []);
});

test("returns immutable dependency snapshots", () => {
  const result = resolvePolicyInformationDependencySnapshot({
    permissions: envelope([], "permission-evidence-001", {
      authority_ref: "membership-authority",
      dependency_type: "institutional_membership",
      dependency_scope: {
        tenant_id: "tenant-001",
        institution_id: "institution-001"
      },
      revision: "revision-1"
    })
  }, { now });

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.dependencies), true);
  assert.equal(Object.isFrozen(result.dependencies[0]), true);
  assert.equal(
    Object.isFrozen(result.dependencies[0].dependency_scope),
    true
  );
});
