
import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeAuthorizationDependencySnapshot,
} from "../../src/authorization/authorization-dependency-snapshot.mjs";

const NOW = new Date("2026-11-25T14:00:00.000Z");

function dependency(overrides = {}) {
  return {
    authority_ref: "membership-authority-001",
    dependency_type: "institutional_membership",
    dependency_scope: {
      tenant_id: "tenant-001",
      institution_id: "institution-001",
      actor_ref: "actor-001",
    },
    revision: "membership-revision-42",
    observed_at: "2026-11-25T13:55:00.000Z",
    valid_from: "2026-11-25T13:00:00.000Z",
    valid_until: "2026-11-25T15:00:00.000Z",
    evidence_ref: "membership-evidence-001",
    ...overrides,
  };
}

test("normalizes a valid authority-issued dependency", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency()],
    { now: NOW },
  );

  assert.equal(result.valid, true);
  assert.equal(result.dependencies.length, 1);
  assert.equal(result.dependencies[0].revision, "membership-revision-42");
  assert.deepEqual(result.errors, []);
});

test("preserves independent revisions from different authorities", () => {
  const first = dependency();
  const second = dependency({
    authority_ref: "relationship-authority-001",
    dependency_type: "relationship",
    revision: "relationship-revision-8",
    evidence_ref: "relationship-evidence-001",
  });

  const result = normalizeAuthorizationDependencySnapshot(
    [first, second],
    { now: NOW },
  );

  assert.equal(result.valid, true);
  assert.deepEqual(
    result.dependencies.map((item) => item.revision),
    ["membership-revision-42", "relationship-revision-8"],
  );
});

test("rejects conflicting revisions for the same authority and scope", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [
      dependency(),
      dependency({
        revision: "membership-revision-43",
        evidence_ref: "membership-evidence-002",
      }),
    ],
    { now: NOW },
  );

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some((error) =>
      error.includes("conflicting revisions"),
    ),
  );
});

test("allows separate scopes under the same authority", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [
      dependency(),
      dependency({
        dependency_scope: {
          tenant_id: "tenant-001",
          institution_id: "institution-002",
          actor_ref: "actor-001",
        },
        revision: "membership-revision-9",
      }),
    ],
    { now: NOW },
  );

  assert.equal(result.valid, true);
});

test("rejects missing authority references", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({ authority_ref: "" })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("authority_ref")));
});

test("rejects missing revisions", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({ revision: "" })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("/revision")));
});

test("rejects unsupported dependency types", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({ dependency_type: "unrecognized_dependency" })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects evidence observed in the future", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({ observed_at: "2026-11-25T14:01:00.000Z" })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects evidence that has not become valid", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({ valid_from: "2026-11-25T14:01:00.000Z" })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects expired evidence", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({ valid_until: "2026-11-25T13:59:59.000Z" })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects dependency evidence at its exact expiry boundary", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({ valid_until: "2026-11-25T14:00:00.000Z" })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects a zero-length dependency validity interval", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency({
      valid_from: "2026-11-25T14:00:00.000Z",
      valid_until: "2026-11-25T14:00:00.000Z"
    })],
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects an inverted validity interval", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [
      dependency({
        valid_from: "2026-11-25T14:30:00.000Z",
        valid_until: "2026-11-25T14:15:00.000Z",
      }),
    ],
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects non-array input", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    dependency(),
    { now: NOW },
  );

  assert.equal(result.valid, false);
});

test("rejects invalid evaluation time", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency()],
    { now: new Date("invalid") },
  );

  assert.equal(result.valid, false);
});

test("returns deeply immutable normalized snapshots", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency()],
    { now: NOW },
  );

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.dependencies), true);
  assert.equal(Object.isFrozen(result.dependencies[0]), true);
  assert.equal(Object.isFrozen(result.dependencies[0].dependency_scope), true);
});

test("rejects null and primitive dependency entries", () => {
  for (const entry of [null, "dependency", 42, true]) {
    const result = normalizeAuthorizationDependencySnapshot([entry], { now: NOW });
    assert.equal(result.valid, false);
    assert.deepEqual(result.dependencies, []);
  }
});
test("rejects unsupported dependency fields", () => {
  const result = normalizeAuthorizationDependencySnapshot([dependency({ extra: true })], { now: NOW });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("unsupported dependency field")));
});
test("rejects invalid dependency scope shapes and values", () => {
  const scopes = [{}, { "Tenant": "tenant-001" }, { tenant_id: "" }, { tenant_id: 42 }];
  for (const dependency_scope of scopes) {
    const result = normalizeAuthorizationDependencySnapshot([dependency({ dependency_scope })], { now: NOW });
    assert.equal(result.valid, false);
    assert.deepEqual(result.dependencies, []);
  }
});
test("rejects dependency scopes exceeding 32 properties", () => {
  const dependency_scope = {};
  for (let index = 0; index < 33; index += 1) dependency_scope["scope_" + index] = "value";
  const result = normalizeAuthorizationDependencySnapshot([dependency({ dependency_scope })], { now: NOW });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("between 1 and 32")));
});
test("rejects missing required fields and malformed timestamps", () => {
  const missing = dependency();
  delete missing.evidence_ref;
  const missingResult = normalizeAuthorizationDependencySnapshot([missing], { now: NOW });
  assert.equal(missingResult.valid, false);
  assert.ok(missingResult.errors.some((error) => error.includes("evidence_ref")));
  const timestampResult = normalizeAuthorizationDependencySnapshot([dependency({ observed_at: "not-a-timestamp" })], { now: NOW });
  assert.equal(timestampResult.valid, false);
  assert.ok(timestampResult.errors.some((error) => error.includes("observed_at")));
});
test("rejects the entire snapshot when one dependency is invalid", () => {
  const result = normalizeAuthorizationDependencySnapshot([dependency(), dependency({ authority_ref: "" })], { now: NOW });
  assert.equal(result.valid, false);
  assert.deepEqual(result.dependencies, []);
  assert.ok(result.errors.length > 0);
});
test("does not grant authorization", () => {
  const result = normalizeAuthorizationDependencySnapshot(
    [dependency()],
    { now: NOW },
  );

  assert.equal("authorization_granted" in result, false);
  assert.equal(result.validation_scope, "structural_and_temporal_only");
});
