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

const v03Evidence = (overrides = {}) => {
  const evidence = legacyEvidence();
  delete evidence.institution_scope;
  delete evidence.resource_owner_institution_scope;
  return {
    ...evidence,
    evidence_schema_version: "0.3.0",
    dependencies: [],
    principal: { type: "person" },
    resource_scope: {
      type: "institution_scoped",
      requesting_institution_id: "institution-001",
      resource_owner_institution_id: "institution-002",
    },
    ...overrides,
  };
};

test("validates v0.3.0 person evidence with institution-scoped resources", () => {
  const result = validateAuthorizationDecisionEvidence(v03Evidence());
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("validates v0.3.0 service evidence with platform/system scope", () => {
  const result = validateAuthorizationDecisionEvidence(v03Evidence({
    principal: {
      type: "service",
      service_principal_ref: "service-001",
      accountable_owner_ref: "owner-001",
    },
    resource_scope: {
      type: "platform_system_scoped",
      platform_system_scope: "platform.audit.read",
      authority_ref: "platform-authority-001",
      accountable_owner_ref: "owner-001",
    },
  }));
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("rejects v0.3.0 evidence without an explicit principal", () => {
  const evidence = v03Evidence();
  delete evidence.principal;
  const result = validateAuthorizationDecisionEvidence(evidence);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "required" && error.params.missingProperty === "principal"));
});

test("rejects v0.3.0 service principals without accountable ownership", () => {
  const evidence = v03Evidence({
    principal: {
      type: "service",
      service_principal_ref: "service-001",
    },
  });
  const result = validateAuthorizationDecisionEvidence(evidence);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "required" && error.params.missingProperty === "accountable_owner_ref"));
});

test("rejects v0.3.0 platform scope without an authority reference", () => {
  const evidence = v03Evidence({
    resource_scope: {
      type: "platform_system_scoped",
      platform_system_scope: "platform.audit.read",
      accountable_owner_ref: "owner-001",
    },
  });
  const result = validateAuthorizationDecisionEvidence(evidence);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "required" && error.params.missingProperty === "authority_ref"));
});

test("rejects v0.3.0 evidence containing legacy institution scope fields", () => {
  const evidence = v03Evidence();
  evidence.institution_scope = "institution-001";
  const result = validateAuthorizationDecisionEvidence(evidence);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "additionalProperties"));
});

const v04Evidence = (overrides = {}) => ({
  ...v03Evidence(),
  evidence_schema_version: "0.4.0",
  authority_revision: {
    tenant_id: "tenant-001",
    revision: 17,
  },
  ...overrides,
});

const v05PolicyAuthority = (overrides = {}) => ({
  policy_set_ref: "policy-set-001",
  policy_key: "learner-record-access",
  policy_version_ref: "policy-version-001",
  policy_content_digest: `sha256:${"b".repeat(64)}`,
  publication_event_ref: "publication-event-001",
  publication_history_revision: "publication-history-42",
  approval_refs: ["approval-001", "approval-002"],
  scope: {
    type: "institution_scoped",
    tenant_id: "tenant-001",
    institution_id: "institution-002",
  },
  governance_policy_ref: "governance-policy-001",
  governance_policy_version: "1.0.0",
  ...overrides,
});

const v05Evidence = (overrides = {}) => ({
  ...v03Evidence(),
  evidence_schema_version: "0.5.0",
  policy_authority: v05PolicyAuthority(),
  ...overrides,
});

test("validates v0.4.0 evidence with a trusted tenant authority revision", () => {
  const result = validateAuthorizationDecisionEvidence(v04Evidence());

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("rejects v0.4.0 evidence without an authority revision", () => {
  const evidence = v04Evidence();
  delete evidence.authority_revision;

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(
      (error) =>
        error.keyword === "required" &&
        error.params.missingProperty === "authority_revision",
    ),
  );
});

test("rejects v0.4.0 authority revisions with non-positive revisions", () => {
  const result = validateAuthorizationDecisionEvidence(
    v04Evidence({
      authority_revision: {
        tenant_id: "tenant-001",
        revision: 0,
      },
    }),
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "minimum"));
});

test("requires authority revision for v0.4.0 disposition transitions", () => {
  const evidence = v04Evidence({
    action: "event.disposition.transition",
  });
  delete evidence.authority_revision;

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(
      (error) =>
        error.keyword === "required" &&
        error.params.missingProperty === "authority_revision",
    ),
  );
});

test("validates v0.5.0 evidence with explicit policy authority identity", () => {
  const result = validateAuthorizationDecisionEvidence(v05Evidence());

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.validation_scope, "structural_only");
});

test("rejects v0.5.0 evidence without policy authority", () => {
  const evidence = v05Evidence();
  delete evidence.policy_authority;

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(
      (error) =>
        error.keyword === "required" &&
        error.params.missingProperty === "policy_authority",
    ),
  );
});

test("rejects v0.5.0 policy authority with a malformed content digest", () => {
  const result = validateAuthorizationDecisionEvidence(
    v05Evidence({
      policy_authority: v05PolicyAuthority({
        policy_content_digest: "sha256:not-a-valid-digest",
      }),
    }),
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "pattern"));
});

test("rejects duplicate v0.5.0 policy approval references", () => {
  const result = validateAuthorizationDecisionEvidence(
    v05Evidence({
      policy_authority: v05PolicyAuthority({
        approval_refs: ["approval-001", "approval-001"],
      }),
    }),
  );

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "uniqueItems"));
});

test("rejects v0.5.0 policy authority with an incomplete institution scope", () => {
  const result = validateAuthorizationDecisionEvidence(
    v05Evidence({
      policy_authority: v05PolicyAuthority({
        scope: {
          type: "institution_scoped",
          tenant_id: "tenant-001",
        },
      }),
    }),
  );

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(
      (error) =>
        error.keyword === "required" &&
        error.params.missingProperty === "institution_id",
    ),
  );
});

test("validates v0.5.0 policy authority with platform-system scope", () => {
  const result = validateAuthorizationDecisionEvidence(
    v05Evidence({
      principal: {
        type: "service",
        service_principal_ref: "service-001",
        accountable_owner_ref: "owner-001",
      },
      resource_scope: {
        type: "platform_system_scoped",
        platform_system_scope: "platform.audit.read",
        authority_ref: "platform-authority-001",
        accountable_owner_ref: "owner-001",
      },
      policy_authority: v05PolicyAuthority({
        scope: {
          type: "platform_system_scoped",
          tenant_id: "tenant-001",
          platform_system_scope: "platform.audit.read",
        },
      }),
    }),
  );

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("requires authority revision for v0.5.0 disposition transitions", () => {
  const evidence = v05Evidence({
    action: "event.disposition.transition",
  });

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some(
      (error) =>
        error.keyword === "required" &&
        error.params.missingProperty === "authority_revision",
    ),
  );
});

test("accepts v0.5.0 disposition evidence with a tenant authority revision", () => {
  const result = validateAuthorizationDecisionEvidence(
    v05Evidence({
      action: "event.disposition.transition",
      authority_revision: {
        tenant_id: "tenant-001",
        revision: 17,
      },
    }),
  );

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test("rejects v0.5.0 evidence containing legacy institution scope fields", () => {
  const evidence = v05Evidence();
  evidence.institution_scope = "institution-001";

  const result = validateAuthorizationDecisionEvidence(evidence);

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === "additionalProperties"));
});
