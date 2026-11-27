import test from "node:test";
import assert from "node:assert/strict";

import {
  collectAuthorizationDependencyDescriptors,
} from "../../src/authorization/authorization-dependency-snapshot.mjs";

const VALID_ENVELOPE = Object.freeze({
  verified: true,
  source_ref: "membership-provider-evidence-001",
  observed_at: "2026-11-25T14:00:00.000Z",
  valid_from: "2026-11-25T13:00:00.000Z",
  valid_until: "2026-11-25T15:00:00.000Z",
  value: {
    active: true,
  },
  dependency: {
    authority_ref: "institution-authority-001",
    dependency_type: "institutional_membership",
    dependency_scope: {
      tenant_id: "tenant-001",
      institution_id: "institution-001",
      actor_id: "actor-001",
    },
    revision: "membership-revision-42",
  },
});

test("extracts an explicitly declared provider dependency descriptor", () => {
  const result = collectAuthorizationDependencyDescriptors({
    membership: VALID_ENVELOPE,
  });

  assert.equal(result.valid, true);
  assert.equal(result.dependencies.length, 1);
  assert.equal(
    result.dependencies[0].authority_ref,
    "institution-authority-001",
  );
  assert.equal(
    result.dependencies[0].dependency_type,
    "institutional_membership",
  );
  assert.equal(
    result.dependencies[0].revision,
    "membership-revision-42",
  );
});

test("takes evidence reference and validity timestamps from the provider envelope", () => {
  const result = collectAuthorizationDependencyDescriptors({
    membership: VALID_ENVELOPE,
  });

  assert.equal(result.valid, true);

  const [dependency] = result.dependencies;

  assert.equal(
    dependency.evidence_ref,
    VALID_ENVELOPE.source_ref,
  );
  assert.equal(
    dependency.observed_at,
    VALID_ENVELOPE.observed_at,
  );
  assert.equal(
    dependency.valid_from,
    VALID_ENVELOPE.valid_from,
  );
  assert.equal(
    dependency.valid_until,
    VALID_ENVELOPE.valid_until,
  );
});

test("preserves compatibility with providers that do not declare dependencies", () => {
  const result = collectAuthorizationDependencyDescriptors({
    permissions: {
      verified: true,
      source_ref: "permissions-evidence-001",
      observed_at: "2026-11-25T14:00:00.000Z",
      valid_from: "2026-11-25T13:00:00.000Z",
      valid_until: "2026-11-25T15:00:00.000Z",
      value: [{ permission: "learner.record.read" }],
    },
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.dependencies, []);
  assert.deepEqual(result.errors, []);
});

test("rejects a malformed explicitly supplied dependency descriptor", () => {
  const result = collectAuthorizationDependencyDescriptors({
    membership: {
      ...VALID_ENVELOPE,
      dependency: null,
    },
  });

  assert.equal(result.valid, false);
  assert.deepEqual(result.dependencies, []);
  assert.ok(
    result.errors.some((error) =>
      error.includes("explicitly supplied descriptor must be an object"),
    ),
  );
});

test("rejects unsupported descriptor fields instead of silently accepting them", () => {
  const result = collectAuthorizationDependencyDescriptors({
    membership: {
      ...VALID_ENVELOPE,
      dependency: {
        ...VALID_ENVELOPE.dependency,
        observed_at: "2026-11-25T14:00:00.000Z",
      },
    },
  });

  assert.equal(result.valid, false);
  assert.deepEqual(result.dependencies, []);
  assert.ok(
    result.errors.some((error) =>
      error.includes("unsupported descriptor field"),
    ),
  );
});

test("returns immutable extracted dependencies and nested scope", () => {
  const result = collectAuthorizationDependencyDescriptors({
    membership: VALID_ENVELOPE,
  });

  assert.equal(result.valid, true);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.dependencies), true);
  assert.equal(Object.isFrozen(result.dependencies[0]), true);
  assert.equal(
    Object.isFrozen(result.dependencies[0].dependency_scope),
    true,
  );

  assert.throws(() => {
    result.dependencies[0].revision = "tampered";
  }, TypeError);

  assert.throws(() => {
    result.dependencies[0].dependency_scope.tenant_id = "tenant-999";
  }, TypeError);
});

test("does not infer dependencies from ordinary provider facts", () => {
  const result = collectAuthorizationDependencyDescriptors({
    permissions: {
      verified: true,
      source_ref: "permissions-evidence-002",
      observed_at: "2026-11-25T14:00:00.000Z",
      valid_from: "2026-11-25T13:00:00.000Z",
      valid_until: "2026-11-25T15:00:00.000Z",
      value: [
        {
          permission: "learner.record.read",
          revision: "permission-revision-99",
          authority_ref: "untrusted-value-field",
        },
      ],
    },
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.dependencies, []);
});
