import test from "node:test";
import assert from "node:assert/strict";
import {
  SHARED_SERVICE_NAMES,
  INTEROP_OPERATION_KIND,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createOmniEdInteroperabilityBus
} from "../../src/domain/index.mjs";

function setupFullGovernanceStack({ allowCrossDomainRead = true, allowUep = true } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: async ({ domain_id, policy_scope }) => {
      if (!allowUep) {
        return { permitted: false, decision: "DENY", reason: "uep_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-proof-${domain_id}-${policy_scope}`
      };
    },
    authorizeDataAccess: async () => ({
      permitted: allowCrossDomainRead,
      reason: allowCrossDomainRead ? null : "cross_domain_read_policy_denied"
    })
  });

  catalog.registerAllOnPlatform(platform);

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: async ({ domain_id, policy_scope }) => {
      if (!allowUep) {
        return { permitted: false, decision: "DENY", reason: "uep_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-svc-${domain_id}-${policy_scope}`
      };
    },
    executeScopedSearch: async ({ scope, query_text }) => [
      { id: "doc-1", tenant_id: scope.tenant_id, title: `Matched: ${query_text}` }
    ]
  });

  const interopBus = createOmniEdInteroperabilityBus({
    registry: platform.registry,
    lifecycleManager: platform.lifecycleManager,
    dataBoundary: platform.dataBoundary,
    dispatcher: platform.dispatcher,
    sharedServices
  });

  return { catalog, platform, sharedServices, interopBus };
}

test("Phase 38.4: shared services standardize identity, authorization, notifications, namespace-gated search, files, and immutable audit", async () => {
  const { platform, sharedServices } = setupFullGovernanceStack({ allowCrossDomainRead: false });
  await platform.start();

  assert.deepEqual(sharedServices.service_names, SHARED_SERVICE_NAMES);

  const actor = {
    actor_ref: "actor:teacher-lagos-01",
    tenant_id: "tenant-ng-01",
    institution_id: "inst-lagos-01",
    roles: ["educator"]
  };

  // 1. Identity & Authorization
  const verified = await sharedServices.identity.resolveIdentity({
    requesting_domain_id: "resources_and_content",
    actor_context: actor
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.actor_ref, actor.actor_ref);

  const authPermit = await sharedServices.authorization.authorizeOperation({
    requesting_domain_id: "resources_and_content",
    action: "publish_lesson",
    actor_context: actor
  });
  assert.equal(authPermit.permitted, true);

  // 2. Notifications
  const notice = await sharedServices.notifications.sendNotification({
    requesting_domain_id: "family_communication",
    actor_context: actor,
    recipient_ref: "guardian:parent-01",
    channel: "SMS_LOW_DATA",
    template_code: "ATTENDANCE_ALERT",
    payload: { learner_ref: "learner-101" }
  });
  assert.equal(notice.channel, "SMS_LOW_DATA");
  assert.equal(sharedServices.notifications.listOutbox().length, 1);

  // 3. Search: same-domain owned namespace succeeds; unapproved cross-domain namespace fails closed
  const searchResult = await sharedServices.search.querySearch({
    requesting_domain_id: "teaching_and_curriculum",
    namespace: "teaching.lesson_plans",
    actor_context: actor,
    query_text: "Fractions"
  });
  assert.equal(searchResult.hits.length, 1);

  await assert.rejects(
    () =>
      sharedServices.search.querySearch({
        requesting_domain_id: "resources_and_content",
        namespace: "safeguarding.incidents",
        actor_context: actor,
        query_text: "incident"
      }),
    /CROSS_DOMAIN_READ_DENIED/
  );

  // 4. Files: owner domain writes & reads; cross-tenant read fails closed
  const fileDesc = await sharedServices.files.registerFile({
    requesting_domain_id: "resources_and_content",
    namespace: "resources.bundles",
    actor_context: actor,
    file_name: "fractions-worksheet.pdf",
    mime_type: "application/pdf",
    content_bytes: "PDF-BINARY-CONTENT"
  });
  assert.equal(fileDesc.sha256.length, 64);

  const readBack = await sharedServices.files.readFile({
    requesting_domain_id: "resources_and_content",
    file_id: fileDesc.file_id,
    actor_context: actor
  });
  assert.equal(readBack.content_bytes.toString("utf8"), "PDF-BINARY-CONTENT");

  await assert.rejects(
    () =>
      sharedServices.files.readFile({
        requesting_domain_id: "resources_and_content",
        file_id: fileDesc.file_id,
        actor_context: { ...actor, tenant_id: "tenant-other-99" }
      }),
    /TENANT_BOUNDARY_VIOLATION/
  );

  // 5. Audit trail captures every shared service call
  const audits = sharedServices.audit.listAuditEntries({ tenant_id: "tenant-ng-01" });
  assert.ok(audits.length >= 6);
});

test("Phase 38.5: interoperability bus enforces declared dependencies, namespace ownership, field projection, and consumer identity", async () => {
  const { platform, sharedServices, interopBus } = setupFullGovernanceStack({ allowCrossDomainRead: true });
  await platform.start();

  platform.registerQueryHandler({
    domain_id: "learner_records",
    query_name: "get_learner_profile",
    handler: async ({ payload }) => ({
      learner_ref: payload.learner_ref,
      cohort_id: "cohort-jss2-a",
      enrollment_status: "ACTIVE",
      internal_medical_note: "RESTRICTED_CLINICAL_NOTE"
    })
  });

  // Register explicit contract: assessment -> learner_records (declared dependency)
  const contract = interopBus.registerInteroperabilityContract({
    contract_id: "assessment-reads-learner-cohort-v1",
    consumer_domain_id: "assessment",
    provider_domain_id: "learner_records",
    operation_kind: INTEROP_OPERATION_KIND.QUERY,
    capability_name: "get_learner_profile",
    provider_namespace: "records.profiles",
    allowed_fields: ["learner_ref", "cohort_id", "enrollment_status"],
    purpose: "Verify active cohort eligibility before recording assessment score"
  });
  assert.equal(contract.contract_id, "assessment-reads-learner-cohort-v1");

  // Reject undeclared dependency contract
  assert.throws(
    () =>
      interopBus.registerInteroperabilityContract({
        contract_id: "collaboration-reads-finance-invalid",
        consumer_domain_id: "collaboration",
        provider_domain_id: "finance_and_bursary",
        operation_kind: INTEROP_OPERATION_KIND.QUERY,
        capability_name: "get_learner_fee_balance",
        provider_namespace: "finance.tuition_ledgers",
        purpose: "Unauthorized financial peek"
      }),
    /UNDECLARED_DOMAIN_DEPENDENCY/
  );

  // Invoke contract as assessment -> returns only projected allowed_fields (strips internal_medical_note)
  const actor = { actor_ref: "actor:teacher-lagos-01", tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01" };
  const scope = { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01" };

  const invocation = await interopBus.invokeInteroperabilityContract({
    contract_id: "assessment-reads-learner-cohort-v1",
    consumer_domain_id: "assessment",
    actor_context: actor,
    scope,
    payload: { tenant_id: "tenant-ng-01", learner_ref: "learner-501" }
  });

  assert.equal(invocation.data.learner_ref, "learner-501");
  assert.equal(invocation.data.cohort_id, "cohort-jss2-a");
  assert.equal(invocation.data.internal_medical_note, undefined);

  // Reject consumer spoofing
  await assert.rejects(
    () =>
      interopBus.invokeInteroperabilityContract({
        contract_id: "assessment-reads-learner-cohort-v1",
        consumer_domain_id: "collaboration",
        actor_context: actor,
        scope,
        payload: { tenant_id: "tenant-ng-01", learner_ref: "learner-501" }
      }),
    /INTEROP_CONSUMER_MISMATCH/
  );

  // Audit trail logged the interoperability invocation
  const interopAudits = sharedServices.audit
    .listAuditEntries({ tenant_id: "tenant-ng-01" })
    .filter((a) => a.service_name === "interoperability");
  assert.equal(interopAudits.length, 1);
});

