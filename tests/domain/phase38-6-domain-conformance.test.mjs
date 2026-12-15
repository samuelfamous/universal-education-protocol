import test from "node:test";
import assert from "node:assert/strict";
import {
  EXECUTION_MODES,
  DOMAIN_IMPLEMENTATION_STATUS,
  OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS,
  OMNIED_RUNTIME_DOMAIN_IDS,
  OMNIED_CAPABILITY_IDS,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdCapabilityMap,
  createOmniEdSharedServices,
  createOmniEdInteroperabilityBus
} from "../../src/domain/index.mjs";

const RUNTIME_SAMPLE_COMMANDS = Object.freeze({
  security_and_trust: {
    command_name: "record_trust_attestation",
    namespace: "trust.attestations",
    payload: { tenant_id: "tenant-ng-01", device_id: "device-tablet-01", attestation_digest: "sha256:trust-01" }
  },
  identity_and_access: {
    command_name: "register_membership",
    namespace: "identity.memberships",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", actor_ref: "actor:staff-01", role: "educator" }
  },
  institution_governance: {
    command_name: "publish_policy_revision",
    namespace: "governance.policies",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", policy_key: "safeguarding.pickup", revision: "v2" }
  },
  learner_records: {
    command_name: "enroll_learner",
    namespace: "records.enrollments",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", learner_ref: "learner-001", cohort_id: "jss1-a" }
  },
  child_safeguarding: {
    command_name: "record_pickup_handoff",
    namespace: "safeguarding.custody",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", learner_ref: "learner-001", guardian_ref: "guardian-001", pickup_code: "SAFE-902" }
  },
  teaching_and_curriculum: {
    command_name: "record_lesson_plan",
    namespace: "teaching.lesson_plans",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", educator_ref: "actor:teacher-01", lesson_id: "les-01", plan_revision: "r1", title: "Algebra Basics" }
  },
  classroom_attendance: {
    command_name: "record_attendance_mark",
    namespace: "attendance.roll_calls",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", session_id: "sess-01", learner_ref: "learner-001", status: "PRESENT" }
  },
  learning_progress: {
    command_name: "record_learning_progress",
    namespace: "learning.mastery",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", learner_ref: "learner-001", module_id: "mod-01", completion_pct: 100 }
  },
  assessment: {
    command_name: "record_score",
    namespace: "assessment.scores",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", assessment_id: "exam-01", learner_ref: "learner-001", attempt_number: 1, score: 92 }
  },
  credentials_and_certification: {
    command_name: "issue_credential",
    namespace: "credentials.awards",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", learner_ref: "learner-001", credential_code: "CERT-JSS1", issued_at: "2026-12-13T12:00:00Z" }
  },
  laboratories_and_practical_learning: {
    command_name: "record_lab_observation",
    namespace: "labs.observations",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", lab_session_id: "lab-chem-01", learner_ref: "learner-001", safety_cleared: true }
  },
  resources_and_content: {
    command_name: "register_content_bundle",
    namespace: "resources.bundles",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", bundle_id: "oer-math-jss1", content_digest: "sha256:oer-01", subject_code: "MATH" }
  },
  collaboration: {
    command_name: "post_collaboration_note",
    namespace: "collaboration.notes",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", thread_id: "thr-01", contributor_ref: "actor:teacher-01", note_seq: 1, summary: "Lab prep notes" }
  },
  family_communication: {
    command_name: "record_family_notice",
    namespace: "family.notices",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", guardian_ref: "guardian-001", learner_ref: "learner-001", notice_ref: "ntc-01", topic: "Term Report" }
  },
  ai_learning_companion: {
    command_name: "record_ai_interaction",
    namespace: "ai.sessions",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", actor_ref: "learner-001", session_id: "ai-sess-01", prompt_digest: "sha256:abc123" }
  },
  institutional_operations: {
    command_name: "record_operations_task",
    namespace: "operations.tasks",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", facility_ref: "campus-main", task_code: "SOLAR-CHECK", cycle_ref: "2026-W50", status_label: "OK" }
  },
  finance_and_bursary: {
    command_name: "record_fee_receipt",
    namespace: "finance.receipts",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", learner_ref: "learner-001", receipt_ref: "rcpt-01", amount_minor: 5000000, currency: "NGN" }
  },
  analytics_and_reporting: {
    command_name: "generate_compliance_report",
    namespace: "analytics.compliance_reports",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", report_code: "MINISTRY-TERM1", period_ref: "2026-T1" }
  },
  integration_and_marketplace: {
    command_name: "register_external_connector",
    namespace: "integrations.connectors",
    payload: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", connector_id: "conn-emis-01", vendor_ref: "vendor:state-emis", scope_digest: "sha256:scope-01" }
  }
});

test("Phase 38.6: full conformance suite verifies all 15 canonical product domains and 19 runtime modules across UEP authorization, namespace isolation, offline capture, and low-data bounds", async () => {
  const catalog = createOmniEdDomainCatalog();
  const capMap = createOmniEdCapabilityMap({ catalog });
  assert.equal(capMap.listCapabilities().length, OMNIED_CAPABILITY_IDS.length);
  assert.equal(catalog.listCanonicalProductDomains().length, 15);
  assert.equal(catalog.listDomains().length, 19);

  const capturedJournal = [];
  let allowUep = true;

  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    offlineRuntime: {
      recordDomainAction(offlineDomainType, input) {
        const entry = { offlineDomainType, input };
        capturedJournal.push(entry);
        return { journal_id: `jnl-${capturedJournal.length}`, offline_domain_type: offlineDomainType };
      }
    },
    authorizeUepAction: async ({ domain_id, policy_scope }) => {
      if (!allowUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-conform-${domain_id}-${policy_scope}`
      };
    }
  });

  catalog.registerAllOnPlatform(platform);

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: async ({ domain_id }) => ({
      permitted: true,
      decision: "PERMIT",
      evidence_ref: `uep-svc-${domain_id}`
    })
  });

  const interopBus = createOmniEdInteroperabilityBus({
    registry: platform.registry,
    lifecycleManager: platform.lifecycleManager,
    dataBoundary: platform.dataBoundary,
    dispatcher: platform.dispatcher,
    sharedServices
  });

  // Register command handlers for all 19 runtime domain modules
  for (const runtimeDomainId of OMNIED_RUNTIME_DOMAIN_IDS) {
    const sample = RUNTIME_SAMPLE_COMMANDS[runtimeDomainId];
    assert.ok(sample, `Missing conformance sample for runtime domain "${runtimeDomainId}"`);
    platform.registerCommandHandler({
      domain_id: runtimeDomainId,
      command_name: sample.command_name,
      handler: async ({ payload }) => ({ accepted: true, echo_tenant: payload.tenant_id })
    });
  }

  await platform.start();

  const actor = {
    actor_ref: "actor:admin-lagos-01",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    roles: ["institution_admin"]
  };
  const localScope = {
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    device_id: "device-tablet-01"
  };

  // 1. Verify every single one of the 15 canonical product domains has valid runtime coverage and honest status
  const coveredCanonicalIds = new Set();
  for (const canonicalDomainId of OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS) {
    const canonical = catalog.getCanonicalProductDomain(canonicalDomainId);
    assert.ok(canonical);
    assert.ok(Object.values(DOMAIN_IMPLEMENTATION_STATUS).includes(canonical.implementation_status));
    const runtimeModules = catalog.listRuntimeDomainsForCanonical(canonicalDomainId);
    assert.ok(runtimeModules.length >= 1);
    coveredCanonicalIds.add(canonicalDomainId);
  }
  assert.equal(coveredCanonicalIds.size, 15);

  // 2. Verify every single one of the 19 runtime domain modules across online dispatch, offline capture, low-data payload (< 4KB), and namespace isolation
  let seq = 1;
  let expectedOfflineCaptures = 0;

  for (const runtimeDomainId of OMNIED_RUNTIME_DOMAIN_IDS) {
    const runtimeEntry = catalog.getDomain(runtimeDomainId);
    const sample = RUNTIME_SAMPLE_COMMANDS[runtimeDomainId];

    // Low-data bandwidth discipline: command envelope serialized < 4096 bytes
    const serializedBytes = Buffer.byteLength(JSON.stringify(sample.payload), "utf8");
    assert.ok(serializedBytes < 4096, `Payload for "${runtimeDomainId}" exceeded 4KB low-data budget (${serializedBytes} bytes)`);

    // Online dispatch with UEP authorization
    const onlineResult = await platform.dispatchCommand({
      domain_id: runtimeDomainId,
      command_name: sample.command_name,
      execution_mode: EXECUTION_MODES.ONLINE,
      actor_context: actor,
      payload: sample.payload
    });
    assert.equal(onlineResult.domain_id, runtimeDomainId);
    assert.ok(onlineResult.authorization_evidence_ref.startsWith("uep-conform-"));

    // Offline capture for offline-enabled runtime domains
    if (runtimeEntry.contract.execution_modes.includes(EXECUTION_MODES.OFFLINE)) {
      expectedOfflineCaptures += 1;
      const offlineResult = await platform.executeOfflineDomainCommand({
        domain_id: runtimeDomainId,
        command_name: sample.command_name,
        namespace: sample.namespace,
        actor_context: actor,
        local_scope: localScope,
        device_sequence: seq++,
        authority_revision: 1,
        authority_expires_at: "2026-12-31T23:59:59Z",
        payload: sample.payload
      });
      assert.equal(offlineResult.status, "CAPTURED_OFFLINE");
      assert.equal(offlineResult.authoritative_acceptance, false);
    }

    // Cross-domain write boundary violation fails closed
    const otherDomainId = runtimeDomainId === "identity_and_access" ? "learner_records" : "identity_and_access";
    await assert.rejects(
      () =>
        platform.dataBoundary.guardWrite({
          requesting_domain_id: otherDomainId,
          namespace: sample.namespace,
          scope: { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01" },
          actor_context: actor
        }),
      /CROSS_DOMAIN_WRITE_FORBIDDEN/
    );
  }

  assert.equal(capturedJournal.length, expectedOfflineCaptures);
  assert.equal(interopBus.listContracts().length, 0);

  // 3. Fail-closed UEP denial check
  allowUep = false;
  await assert.rejects(
    () =>
      platform.dispatchCommand({
        domain_id: "child_safeguarding",
        command_name: "record_pickup_handoff",
        execution_mode: EXECUTION_MODES.ONLINE,
        actor_context: actor,
        payload: RUNTIME_SAMPLE_COMMANDS.child_safeguarding.payload
      }),
    /UEP_DISPATCH_DENIED|AUTHORIZATION/
  );

  await platform.stop();
});

