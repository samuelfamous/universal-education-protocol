import test from "node:test";
import assert from "node:assert/strict";
import { validateAuthorizationDecisionRequest } from "../../src/authorization/authorization-validators.mjs";

const validRequest = {
  decision_request_id: "decision-request-001",
  actor_ref: "actor-001",
  actor_type: "person",
  action: "learner.record.read",
  resource_ref: "learner-record-001",
  tenant_context: "tenant-context-001",
  institution_context: "institution-context-001",
  request_time: "2026-11-19T15:00:00Z",
  enforcement_context: "pep-service-001",
  evidence_references: ["membership-evidence-001"]
};

test("public validator accepts a structurally valid request", () => {
  const result = validateAuthorizationDecisionRequest(validRequest);
  assert.equal(result.valid, true);
  assert.equal(result.validation_scope, "structural_only");
  assert.deepEqual(result.errors, []);
});

test("public validator rejects a request missing required fields", () => {
  const request = { ...validRequest };
  delete request.tenant_context;
  const result = validateAuthorizationDecisionRequest(request);
  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);
});

test("validation result and error collections are immutable", () => {
  const result = validateAuthorizationDecisionRequest({ ...validRequest, action: "" });
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.errors), true);
  assert.ok(result.errors.every(Object.isFrozen));
  assert.ok(result.errors.every((error) => Object.isFrozen(error.params)));
});

test("later validation does not mutate earlier error evidence", () => {
  const first = validateAuthorizationDecisionRequest({ ...validRequest, action: "" });
  const firstErrors = JSON.stringify(first.errors);
  validateAuthorizationDecisionRequest({ ...validRequest, request_time: "invalid" });
  assert.equal(JSON.stringify(first.errors), firstErrors);
});

test("validator does not claim to establish authorization", () => {
  const result = validateAuthorizationDecisionRequest(validRequest);
  assert.equal(result.validation_scope, "structural_only");
  assert.equal(result.authorized, undefined);
  assert.equal(result.decision, undefined);
});

test("caller-asserted identity and tenant references remain structurally valid claims", () => {
  const result = validateAuthorizationDecisionRequest({
    ...validRequest,
    actor_ref: "unverified-caller-actor",
    tenant_context: "unverified-caller-tenant"
  });
  assert.equal(result.valid, true);
  assert.equal(result.validation_scope, "structural_only");
});
