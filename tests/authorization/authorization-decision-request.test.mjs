import test from "node:test";
import assert from "node:assert/strict";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import schema from "../../schemas/authorization/v0.1.0/authorization-decision-request.schema.json" with { type: "json" };

const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
const validate = ajv.compile(schema);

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
  evidence_references: ["membership-evidence-001", "policy-evidence-001"]
};

test("valid authorization decision request passes structural validation", () => {
  assert.equal(validate(validRequest), true);
});

test("missing required request fields are rejected", () => {
  const request = { ...validRequest };
  delete request.actor_ref;
  assert.equal(validate(request), false);
  assert.ok(validate.errors.some((error) => error.keyword === "required"));
});

test("invalid request timestamps are rejected", () => {
  assert.equal(validate({ ...validRequest, request_time: "not-a-timestamp" }), false);
  assert.ok(validate.errors.some((error) => error.instancePath === "/request_time"));
});

test("unknown top-level fields are rejected", () => {
  assert.equal(validate({ ...validRequest, trusted: true }), false);
  assert.ok(validate.errors.some((error) => error.keyword === "additionalProperties"));
});

test("empty actor and resource references are rejected", () => {
  assert.equal(validate({ ...validRequest, actor_ref: "" }), false);
  assert.equal(validate({ ...validRequest, resource_ref: "" }), false);
});

test("empty evidence references are rejected", () => {
  assert.equal(validate({ ...validRequest, evidence_references: [""] }), false);
});

test("duplicate evidence references are rejected", () => {
  assert.equal(validate({
    ...validRequest,
    evidence_references: ["membership-evidence-001", "membership-evidence-001"]
  }), false);
});

test("optional purpose and correlation references are accepted", () => {
  assert.equal(validate({
    ...validRequest,
    purpose: "safeguarding review",
    correlation_id: "workflow-001"
  }), true);
});

test("structural validity does not establish trusted actor or tenant authority", () => {
  assert.equal(validate({
    ...validRequest,
    actor_ref: "caller-asserted-actor",
    tenant_context: "caller-asserted-tenant"
  }), true);
});
