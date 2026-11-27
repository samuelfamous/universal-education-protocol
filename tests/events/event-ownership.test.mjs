import test from "node:test";
import assert from "node:assert/strict";

import {
  assessEventOwnership,
  OWNERSHIP_ASSESSMENT
} from "../../src/events/event-ownership.mjs";

function institutionEvent(overrides = {}) {
  return {
    tenant_id: "tenant-001",
    record_scope: "institution_scoped",
    origin_institution_id: "school-A",
    record_owner_institution_id: "school-A",
    ...overrides
  };
}

function platformEvent(overrides = {}) {
  return {
    tenant_id: "tenant-platform",
    record_scope: "platform_system_scoped",
    platform_system_scope: "platform-operations",
    ...overrides
  };
}

test("rejects non-object ownership input", () => {
  for (const event of [null, undefined, [], "event"]) {
    const result = assessEventOwnership(event);

    assert.equal(result.status, OWNERSHIP_ASSESSMENT.INVALID);
    assert.ok(result.errors.length > 0);
    assert.deepEqual(result.verification_requirements, []);
  }
});

test("requires a non-empty tenant identifier", () => {
  for (const tenant_id of [undefined, null, "", "   "]) {
    const result = assessEventOwnership(
      institutionEvent({ tenant_id })
    );

    assert.equal(result.status, OWNERSHIP_ASSESSMENT.INVALID);
    assert.ok(result.errors.some((error) => error.includes("tenant_id")));
  }
});

test("requires a supported record scope", () => {
  const result = assessEventOwnership(
    institutionEvent({ record_scope: "global" })
  );

  assert.equal(result.status, OWNERSHIP_ASSESSMENT.INVALID);
  assert.ok(result.errors.some((error) => error.includes("record_scope")));
});

test("requires record owner and origin for institution-scoped events", () => {
  const missingOwner = assessEventOwnership(
    institutionEvent({ record_owner_institution_id: "" })
  );
  const missingOrigin = assessEventOwnership(
    institutionEvent({ origin_institution_id: "" })
  );

  assert.equal(missingOwner.status, OWNERSHIP_ASSESSMENT.INVALID);
  assert.ok(missingOwner.errors.some((error) =>
    error.includes("record_owner_institution_id")
  ));

  assert.equal(missingOrigin.status, OWNERSHIP_ASSESSMENT.INVALID);
  assert.ok(missingOrigin.errors.some((error) =>
    error.includes("origin_institution_id")
  ));
});

test("requires platform system scope for platform-scoped events", () => {
  const result = assessEventOwnership(
    platformEvent({ platform_system_scope: " " })
  );

  assert.equal(result.status, OWNERSHIP_ASSESSMENT.INVALID);
  assert.ok(result.errors.some((error) =>
    error.includes("platform_system_scope")
  ));
});

test("complete institution ownership claims still require trusted verification", () => {
  const result = assessEventOwnership(institutionEvent());

  assert.equal(
    result.status,
    OWNERSHIP_ASSESSMENT.REQUIRES_TRUSTED_VERIFICATION
  );
  assert.deepEqual(result.errors, []);
  assert.ok(result.verification_requirements.some((requirement) =>
    requirement.includes("tenant_id")
  ));
  assert.ok(result.verification_requirements.some((requirement) =>
    requirement.includes("record owner")
  ));
  assert.ok(result.verification_requirements.some((requirement) =>
    requirement.includes("originating institution")
  ));
  assert.equal(
    Object.values(OWNERSHIP_ASSESSMENT).includes("STRUCTURALLY_VALID"),
    false
  );
});

test("complete platform ownership claims still require trusted tenant verification", () => {
  const result = assessEventOwnership(platformEvent());

  assert.equal(
    result.status,
    OWNERSHIP_ASSESSMENT.REQUIRES_TRUSTED_VERIFICATION
  );
  assert.deepEqual(result.errors, []);
  assert.ok(result.verification_requirements.some((requirement) =>
    requirement.includes("tenant_id")
  ));
});

test("requires verification of actor institutional context and target ownership", () => {
  const result = assessEventOwnership(institutionEvent({
    actor_institution_context: "school-B",
    target_record_owner_institution_id: "school-C"
  }));

  assert.equal(
    result.status,
    OWNERSHIP_ASSESSMENT.REQUIRES_TRUSTED_VERIFICATION
  );
  assert.ok(result.verification_requirements.some((requirement) =>
    requirement.includes("actor membership")
  ));
  assert.ok(result.verification_requirements.some((requirement) =>
    requirement.includes("target resource ownership")
  ));
});

test("does not derive cross-tenant or cross-institution authority from event flags", () => {
  const baseline = assessEventOwnership(institutionEvent());
  const withUntrustedFlags = assessEventOwnership(institutionEvent({
    cross_institution_access: true,
    cross_tenant_access: true
  }));

  assert.deepEqual(
    withUntrustedFlags.verification_requirements,
    baseline.verification_requirements
  );
  assert.equal(
    withUntrustedFlags.status,
    OWNERSHIP_ASSESSMENT.REQUIRES_TRUSTED_VERIFICATION
  );
});

test("returns immutable ownership assessments", () => {
  const result = assessEventOwnership(institutionEvent());

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.errors), true);
  assert.equal(Object.isFrozen(result.verification_requirements), true);
});
