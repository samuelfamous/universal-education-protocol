import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  MATURITY_LEVELS,
  createImplementationMaturityRegistry,
  createIdentityAndInstitutionsSlice,
} from "../../src/domain/index.mjs";

async function buildTestEnvironment(dbPath = ":memory:", { permitUep = true } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: async ({ domain_id, action }) => {
      if (!permitUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-ev-${domain_id}-${action}`,
      };
    },
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: async ({ domain_id, action }) => {
      if (!permitUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-ev-${domain_id}-${action}`,
      };
    },
  });

  const capturedOffline = [];
  const offlineBridge = {
    async captureOfflineCommand(entry) {
      const record = {
        local_action_id: `local-act-${capturedOffline.length + 1}`,
        authoritative_acceptance: false,
        sync_state: "QUEUED_FOR_SYNC",
        ...entry,
      };
      capturedOffline.push(record);
      return record;
    },
  };

  const slice = createIdentityAndInstitutionsSlice({
    dbPath,
    sharedServices,
    dataBoundary: platform.dataBoundary,
    offlineBridge,
  });

  return { platform, sharedServices, offlineBridge, capturedOffline, slice };
}

test("Phase 39.1 & 39.6: implementation maturity registry distinguishes contract-only domains from verified slices and never claims pilot readiness without institutional signoff", () => {
  const registry = createImplementationMaturityRegistry();

  const verifiedWorkflowEvidence = [
    "domain_owned_sqlite_persistence",
    "versioned_api_contract",
    "shared_services_wired",
    "offline_sync_and_low_data_verified",
    "domain_acceptance_tests_passing",
  ];

  registry.recordEvidence("identity_and_access", verifiedWorkflowEvidence);
  registry.recordEvidence("institution_governance", verifiedWorkflowEvidence);

  const initialReport = registry.generateHonestReadinessReport();
  assert.equal(initialReport.summary.total_canonical_domains, 15);
  assert.equal(initialReport.summary.total_runtime_modules, 19);
  assert.equal(initialReport.summary.by_maturity.WORKFLOW_VERIFIED, 2);
  assert.equal(initialReport.summary.by_maturity.CONTRACT_ONLY, 17);
  assert.equal(initialReport.summary.any_pilot_ready, false);

  // Institution Governance canonical domain combines institution_governance (WORKFLOW_VERIFIED)
  // and analytics_and_reporting (CONTRACT_ONLY), so its canonical maturity stays bounded at CONTRACT_ONLY.
  const instGovCanonical = registry.evaluateCanonicalDomain("institution_governance");
  assert.equal(instGovCanonical.achieved_maturity, MATURITY_LEVELS.CONTRACT_ONLY);
  assert.equal(instGovCanonical.pilot_ready, false);

  // Identity and Access has a single runtime module and reaches WORKFLOW_VERIFIED, missing only external_institution_signoff
  const identityCanonical = registry.evaluateCanonicalDomain("identity_and_access");
  assert.equal(identityCanonical.achieved_maturity, MATURITY_LEVELS.WORKFLOW_VERIFIED);
  assert.deepEqual(identityCanonical.runtime_modules[0].missing_evidence_for_next, [
    "external_institution_signoff",
  ]);
});

test("Phase 39.2–39.4: Identity & Institutions slice persists memberships, policy revisions, and academic terms in SQLite across restarts with UEP authorization and audit", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-phase39-"));
  const dbPath = path.join(tmpDir, "identity-institutions.sqlite");

  const actor = {
    actor_ref: "admin-lagos-01",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-high-01",
    roles: ["INSTITUTION_ADMIN"],
  };

  // Session 1: write membership, policy revision, and academic term
  {
    const { slice, sharedServices } = await buildTestEnvironment(dbPath, { permitUep: true });

    const regRes = await slice.registerMembership({
      actor,
      tenant_id: "tenant-ng-01",
      institution_id: "inst-lagos-high-01",
      target_actor_id: "teacher-adebayo-07",
      role: "SENIOR_TEACHER",
      occurred_at: "2026-12-13T16:00:00.000Z",
    });

    assert.equal(regRes.authoritative_acceptance, true);
    assert.equal(regRes.membership.role, "SENIOR_TEACHER");
    assert.ok(regRes.payload_bytes < 4096);

    // Policy approvers must be active members; the institution's approver
    // policy is bootstrapped first (decision 2026-12-15).
    for (const [target_actor_id, role] of [
      ["principal-01", "PRINCIPAL"],
      ["safeguarding-lead-02", "DESIGNATED_SAFEGUARDING_LEAD"],
      ["governor-03", "GOVERNOR"],
    ]) {
      await slice.registerMembership({ actor, tenant_id: "tenant-ng-01", institution_id: "inst-lagos-high-01", target_actor_id, role });
    }
    await slice.publishPolicyRevision({
      actor,
      tenant_id: "tenant-ng-01",
      institution_id: "inst-lagos-high-01",
      policy_key: "governance.policy_approvers",
      revision: 1,
      quorum_approvals: ["principal-01", "governor-03"],
      rules: { approver_roles: ["PRINCIPAL", "DESIGNATED_SAFEGUARDING_LEAD", "GOVERNOR"], safeguarding_lead_roles: ["DESIGNATED_SAFEGUARDING_LEAD"] },
      published_at: "2026-12-13T16:00:30.000Z",
    });

    const polRes = await slice.publishPolicyRevision({
      actor,
      tenant_id: "tenant-ng-01",
      institution_id: "inst-lagos-high-01",
      policy_key: "safeguarding.custody.release",
      revision: 1,
      quorum_approvals: ["principal-01", "safeguarding-lead-02"],
      rules: { require_guardian_pin: true, max_offline_hours: 12 },
      published_at: "2026-12-13T16:01:00.000Z",
    });
    assert.equal(polRes.policy.revision, 1);

    // Reject stale or duplicate policy revision
    await assert.rejects(
      () =>
        slice.publishPolicyRevision({
          actor,
          tenant_id: "tenant-ng-01",
          institution_id: "inst-lagos-high-01",
          policy_key: "safeguarding.custody.release",
          revision: 1,
          quorum_approvals: ["principal-01", "safeguarding-lead-02"],
          rules: {},
        }),
      /STALE_POLICY_REVISION/
    );

    const termRes = await slice.configureAcademicTerm({
      actor,
      tenant_id: "tenant-ng-01",
      institution_id: "inst-lagos-high-01",
      term_id: "2026-T2",
      label: "Second Term 2026/2027",
      starts_on: "2027-01-11",
      ends_on: "2027-04-02",
    });
    assert.equal(termRes.term.term_id, "2026-T2");

    const auditEntries = sharedServices.audit.listAuditEntries({ tenant_id: "tenant-ng-01" });
    assert.ok(auditEntries.length >= 3);

    slice.close();
  }

  // Session 2: reopen SQLite database and verify durable state + tenant isolation + fail-closed authz
  {
    const { slice } = await buildTestEnvironment(dbPath, { permitUep: true });

    const readMembership = await slice.getActorMembership({
      actor,
      tenant_id: "tenant-ng-01",
      institution_id: "inst-lagos-high-01",
      target_actor_id: "teacher-adebayo-07",
    });
    assert.equal(readMembership.found, true);
    assert.equal(readMembership.membership.role, "SENIOR_TEACHER");

    const readPolicy = await slice.getActivePolicyRevision({
      actor,
      tenant_id: "tenant-ng-01",
      institution_id: "inst-lagos-high-01",
      policy_key: "safeguarding.custody.release",
    });
    assert.equal(readPolicy.found, true);
    assert.equal(readPolicy.policy.rules.require_guardian_pin, true);

    // Cross-tenant isolation: actor from tenant-ng-02 cannot read tenant-ng-01
    const otherTenantActor = {
      actor_ref: "admin-other-01",
      tenant_id: "tenant-ng-02",
      institution_id: "inst-other-01",
    };
    const crossTenantRead = await slice.getActorMembership({
      actor: otherTenantActor,
      tenant_id: "tenant-ng-02",
      institution_id: "inst-other-01",
      target_actor_id: "teacher-adebayo-07",
    });
    assert.equal(crossTenantRead.found, false);

    // Cross-tenant spoofing attempt fails closed at data boundary
    await assert.rejects(
      () =>
        slice.getActorMembership({
          actor: otherTenantActor,
          tenant_id: "tenant-ng-01",
          institution_id: "inst-lagos-high-01",
          target_actor_id: "teacher-adebayo-07",
        }),
      /TENANT_ISOLATION_VIOLATION/
    );

    slice.close();
  }

  // Session 3: fail closed when UEP denies authorization
  {
    const { slice } = await buildTestEnvironment(dbPath, { permitUep: false });
    await assert.rejects(
      () =>
        slice.getActorMembership({
          actor,
          tenant_id: "tenant-ng-01",
          institution_id: "inst-lagos-high-01",
          target_actor_id: "teacher-adebayo-07",
        }),
      /UEP_AUTHORIZATION_DENIED/
    );
    slice.close();
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 39.5: offline mode captures membership updates provisionally without claiming authoritative acceptance and enforces <4KB low-data bounds", async () => {
  const { slice, capturedOffline, sharedServices } = await buildTestEnvironment(":memory:", { permitUep: true });

  const actor = {
    actor_ref: "admin-lagos-01",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-high-01",
  };

  const offlineRes = await slice.registerMembership({
    actor,
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-high-01",
    target_actor_id: "student-chidi-42",
    role: "LEARNER",
    mode: "OFFLINE",
  });

  assert.equal(offlineRes.mode, "OFFLINE");
  assert.equal(offlineRes.authoritative_acceptance, false);
  assert.equal(offlineRes.offline_capture.sync_state, "QUEUED_FOR_SYNC");
  assert.equal(capturedOffline.length, 1);

  // Oversized payload (>4KB) is rejected to protect constrained mobile/low-data links
  await assert.rejects(
    () =>
      slice.publishPolicyRevision({
        actor,
        tenant_id: "tenant-ng-01",
        institution_id: "inst-lagos-high-01",
        policy_key: "oversized.policy",
        revision: 1,
        quorum_approvals: ["principal-01", "safeguarding-lead-02"],
        rules: { blob: "x".repeat(5000) },
      }),
    /LOW_DATA_BOUND_EXCEEDED/
  );

  const auditEntries = sharedServices.audit.listAuditEntries({ tenant_id: "tenant-ng-01" });
  assert.ok(auditEntries.some((e) => e.action === "identity:register_membership:offline_captured"));

  slice.close();
});
