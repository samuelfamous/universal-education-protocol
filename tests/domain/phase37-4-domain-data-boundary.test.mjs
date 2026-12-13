import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  createUniversalDomainRegistry,
  createDomainLifecycleManager,
  createDomainDataBoundary
} from "../../src/domain/index.mjs";

function makeDomain(id, namespaces, deps = []) {
  return {
    domain_id: id,
    contract_version: "1.0.0",
    dependencies: {
      domains: deps,
      platform_services: ["uep_trust"]
    },
    capabilities: {
      commands: {
        noop: { version: "1.0.0", required_fields: ["tenant_id"] }
      }
    },
    data_ownership: {
      namespaces
    },
    authority: {
      decision_owner: "institution",
      policy_scope: `institution.${id}`,
      requires_uep_authorization: true,
      can_self_authorize: false
    },
    execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
    lifecycle: {
      initialize: async () => ({ initialized: true }),
      readiness: async () => ({ ready: true }),
      shutdown: async () => ({ stopped: true })
    },
    health: {
      check: async () => ({ healthy: true }),
      critical_for_platform_readiness: true
    }
  };
}

test("Phase 37.4: enforces strict namespace ownership, blocks cross-domain writes, and gates cross-domain reads", async () => {
  const registry = createUniversalDomainRegistry({ availablePlatformServices: ["uep_trust"] });
  registry.registerDomain(makeDomain("learning", ["learning.progress"]));
  registry.registerDomain(makeDomain("assessment", ["assessment.scores"], ["learning"]));

  const lifecycleManager = createDomainLifecycleManager({ registry });
  await lifecycleManager.startAll();

  let allowCrossRead = false;
  const boundary = createDomainDataBoundary({
    registry,
    lifecycleManager,
    authorizeDataAccess: async ({ requesting_domain_id, owner_domain_id }) =>
      allowCrossRead && requesting_domain_id === "assessment" && owner_domain_id === "learning"
        ? { permitted: true, evidence_ref: "policy-read-01" }
        : { permitted: false, reason: "cross_domain_read_not_approved" }
  });

  const actor = { actor_ref: "actor:educator-01", tenant_id: "tenant-ng-01", institution_id: "inst-01" };
  const scope = { tenant_id: "tenant-ng-01", institution_id: "inst-01" };

  // 1. Owning domain can write and read its own namespace
  const ownWrite = await boundary.guardWrite({
    requesting_domain_id: "learning",
    namespace: "learning.progress",
    scope,
    actor_context: actor
  });
  assert.equal(ownWrite.permitted, true);

  // 2. Non-owner domain cannot write to learning.progress
  await assert.rejects(
    () =>
      boundary.guardWrite({
        requesting_domain_id: "assessment",
        namespace: "learning.progress",
        scope,
        actor_context: actor
      }),
    /CROSS_DOMAIN_WRITE_FORBIDDEN/
  );

  // 3. Cross-domain read fails closed until approved by policy
  await assert.rejects(
    () =>
      boundary.guardRead({
        requesting_domain_id: "assessment",
        namespace: "learning.progress",
        scope,
        actor_context: actor
      }),
    /CROSS_DOMAIN_READ_DENIED/
  );

  allowCrossRead = true;
  const crossRead = await boundary.guardRead({
    requesting_domain_id: "assessment",
    namespace: "learning.progress",
    scope,
    actor_context: actor
  });
  assert.equal(crossRead.permitted, true);
  assert.equal(crossRead.owner_domain_id, "learning");
});

test("Phase 37.4: enforces tenant and institution isolation and rejects authority forgery", async () => {
  const registry = createUniversalDomainRegistry({ availablePlatformServices: ["uep_trust"] });
  registry.registerDomain(makeDomain("safeguarding", ["safeguarding.incidents"]));

  const boundary = createDomainDataBoundary({ registry });

  // Tenant mismatch
  await assert.rejects(
    () =>
      boundary.guardRead({
        requesting_domain_id: "safeguarding",
        namespace: "safeguarding.incidents",
        scope: { tenant_id: "tenant-other", institution_id: "inst-01" },
        actor_context: { actor_ref: "actor:01", tenant_id: "tenant-ng-01", institution_id: "inst-01" }
      }),
    /TENANT_ISOLATION_VIOLATION/
  );

  // Institution mismatch without cross-institution flag
  await assert.rejects(
    () =>
      boundary.guardWrite({
        requesting_domain_id: "safeguarding",
        namespace: "safeguarding.incidents",
        scope: { tenant_id: "tenant-ng-01", institution_id: "inst-02" },
        actor_context: { actor_ref: "actor:01", tenant_id: "tenant-ng-01", institution_id: "inst-01" }
      }),
    /INSTITUTION_SCOPE_VIOLATION/
  );

  // Authority forgery attempt inside data boundary
  await assert.rejects(
    () =>
      boundary.guardWrite({
        requesting_domain_id: "safeguarding",
        namespace: "safeguarding.incidents",
        scope: { tenant_id: "tenant-ng-01", institution_id: "inst-01" },
        actor_context: { actor_ref: "actor:01", tenant_id: "tenant-ng-01", institution_id: "inst-01" },
        claim_authoritative_acceptance: true
      }),
    /AUTHORITY_BOUNDARY_VIOLATION/
  );
});
