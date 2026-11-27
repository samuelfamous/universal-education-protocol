import test from "node:test";
import assert from "node:assert/strict";

import {
  validateAuthorizationDecisionEvidence,
} from "../../src/authorization/authorization-evidence-validators.mjs";

const legacyEvidence = () => ({
  decision_id: "decision-001",
  decision_request_id: "request-001",
  actor_ref: "actor-001",
  action: "learner.record.read",
  resource_ref: "resource-001",
  tenant_scope: "tenant-001",
  institution_scope: "institution-001",
  outcome: "PERMIT",
  evaluated_at: "2026-11-25T14:00:00.000Z",
  policy_references: ["policy-001"],
  policy_version: "policy-v1",
  evidence_references: ["evidence-001"],
  enforcement_point_ref: "pep-001",
  obligations: [],
  validity: {
    valid_from: "2026-11-25T14:00:00.000Z",
    valid_until: "2026-11-25T15:00:00.000Z",
  },
  reason_code: "POLICY_PERMITTED",
  resource_owner_institution_scope: "institution-001",
});

const dependency = () => ({
  authority_ref: "membership-authority-001",
  dependency_type: "institutional_membership",
  dependency_scope: {
    tenant_id: "tenant-001",
    institution_id: "institution-001",
    actor_ref: "actor-001",
  },
  revision: "membership-revision-42",
  observed_at: "2026-11-25T14:00:00.000Z",
  valid_from: "2026-11-25T13:00:00.000Z",
  valid_until: "2026-11-25T15:00:00.000Z",
  evidence_ref: "membership-evidence-001",
});

const currentEvidence = () => ({
  ...legacyEvidence(),
  evidence_schema_version: "0.2.0",
  dependencies: [dependency()],
});

test("preserves v0.1.0 compatibility when the version marker is absent", () => {
  const result = validateAuthorizationDecisionEvidence(legacyEvidence());

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("validates explicit v0.2.0 evidence with authority-scoped dependencies", () => {
  const result = validateAuthorizationDecisionEvidence(currentEvidence());

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("rejects an unsupported explicit schema version without legacy fallback", () => {
  const result = validateAuthorizationDecisionEvidence({
    ...currentEvidence(),
    evidence_schema_version: "9.9.9",
  });

  assert.equal(result.valid, false);
  assert.equal(result.errors[0].keyword, "supportedVersion");
});

test("rejects v0.2.0 evidence when dependencies are absent", () => {
  const evidence = currentEvidence();
  delete evidence.dependencies;

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.equal(result.errors[0].keyword, "required");
  assert.equal(result.errors[0].params.missingProperty, "dependencies");
});

test("rejects a dependency missing its authority revision", () => {
  const evidence = currentEvidence();
  delete evidence.dependencies[0].revision;

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(
      (error) =>
        error.keyword === "required" &&
        error.params.missingProperty === "revision",
    ),
  );
});

test("rejects malformed dependency timestamps", () => {
  const evidence = currentEvidence();
  evidence.dependencies[0].observed_at = "not-a-date";

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "format"));
});

test("rejects additional dependency fields outside the contract", () => {
  const evidence = currentEvidence();
  evidence.dependencies[0].caller_supplied_authority = true;

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "additionalProperties"));
});

test("returns immutable structural validation results", () => {
  const result = validateAuthorizationDecisionEvidence(currentEvidence());

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.errors), true);
});
