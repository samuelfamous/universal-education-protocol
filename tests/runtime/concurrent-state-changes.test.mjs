import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createExternalOperationLedger, initExternalOperationSchema } from "../../src/runtime/external-operation-ledger.mjs";
import { createSecurityIncidentManagement } from "../../src/security/security-incident-management.mjs";
import { createDegradedModeRegistry } from "../../src/runtime/degraded-mode-registry.mjs";
import { createOfflineCapabilityClassification, OFFLINE_CLASSIFICATION } from "../../src/offline/offline-capability-classification.mjs";
import {
  createAiDataGovernance, createDataPortabilityService, createDataGovernanceService,
  createOmniEdDomainCatalog, createOmniEdDomainPlatform, createOmniEdSharedServices, createSafeguardingAndTransportationSlice,
  createWave3AiAndIntegrationsSlice,
} from "../../src/domain/index.mjs";

// Item 50: concurrency (Stage 11.3). Two people, or two requests, acting on
// the same thing at the same moment must not both win. Every service checks
// state, then awaits authorization, then writes; these tests make the calls
// overlap in exactly that gap.

const permit = { authorization: { async authorizeOperation() { return { permitted: true, evidence_ref: "ev" }; } } };

// Authorization that holds one action until released, so another change can
// land while the first call is waiting.
function gate(action) {
  const waiting = [];
  return {
    sharedServices: { authorization: { async authorizeOperation(req) { if (req.action === action) await new Promise((r) => waiting.push(r)); return { permitted: true, evidence_ref: "ev" }; } } },
    async whenWaiting() { while (waiting.length === 0) await new Promise((r) => setImmediate(r)); },
    release() { waiting.splice(0).forEach((r) => r()); },
  };
}

const outcomes = (settled) => settled.map((s) => (s.status === "fulfilled" ? "OK" : s.reason.message.split(":")[0])).sort();

test("concurrent retries of a failed external call reach the provider once and never exceed the attempt limit", async () => {
  const db = new DatabaseSync(":memory:");
  initExternalOperationSchema(db);
  const ledger = createExternalOperationLedger({ db });
  let calls = 0;
  const declined = async () => { calls += 1; return { status: "FAILED", reason: "declined" }; };
  await ledger.submit({ tenantId: "t", operationId: "pay-1", providerRef: "psp", request: {}, call: declined, timeoutMs: 1000, maxAttempts: 2 });
  calls = 0;
  const r = await Promise.allSettled([1, 2, 3].map(() => ledger.retry({ tenantId: "t", operationId: "pay-1", call: declined, timeoutMs: 1000 })));
  assert.equal(calls, 1);
  // The first retry claims the attempt before calling, so the others see an
  // outcome still unknown and are refused.
  assert.deepEqual(outcomes(r), ["EXTERNAL_OUTCOME_INDETERMINATE", "EXTERNAL_OUTCOME_INDETERMINATE", "OK"]);
  const op = ledger.get({ tenantId: "t", operationId: "pay-1" });
  assert.deepEqual([op.status, op.attempts, op.max_attempts], ["FAILED", 2, 2]);
});

test("nobody may ask whether a call arrived while it is still in flight", async () => {
  const db = new DatabaseSync(":memory:");
  initExternalOperationSchema(db);
  const ledger = createExternalOperationLedger({ db });
  let finish;
  const slow = () => new Promise((r) => { finish = r; });
  const pending = ledger.submit({ tenantId: "t", operationId: "pay-2", providerRef: "psp", request: {}, call: slow, timeoutMs: 60000, maxAttempts: 2 });
  while (!finish) await new Promise((r) => setImmediate(r));
  assert.equal(ledger.get({ tenantId: "t", operationId: "pay-2" }).status, "INDETERMINATE");
  await assert.rejects(ledger.reconcile({ tenantId: "t", operationId: "pay-2", statusQuery: async () => ({ status: "NOT_FOUND" }) }), /EXTERNAL_CALL_IN_FLIGHT/);
  await assert.rejects(ledger.retry({ tenantId: "t", operationId: "pay-2", call: slow, timeoutMs: 1000 }), /EXTERNAL_OUTCOME_INDETERMINATE/);
  finish({ status: "SUCCEEDED", provider_ref: "psp-123" });
  assert.equal((await pending).status, "SUCCEEDED");
});

test("two people moving a security incident at once: one wins, the other is refused, and the history stays valid", async () => {
  const svc = createSecurityIncidentManagement({ sharedServices: permit, severityTaxonomy: ["SEV_TEST"] });
  const as = (a) => ({ tenant_id: "t1", actor_ref: a });
  const owner = as("staff:owner");
  await svc.reportIncident({ context: as("staff:teacher"), incidentId: "i1", title: "t", description: "d" });
  await svc.transitionIncident({ context: as("staff:triage"), incidentId: "i1", toStatus: "TRIAGE", note: "n" });
  await svc.classifyIncident({ context: as("staff:triage"), incidentId: "i1", classification: { severity: "SEV_TEST", category: "c", scope: "s", confidence: "LOW", personal_data_involved: false, learner_safety_at_risk: false, compromise_ongoing: false } });
  const assign = await Promise.allSettled([
    svc.assignIncident({ context: as("staff:triage"), incidentId: "i1", ownerRef: owner.actor_ref }),
    svc.assignIncident({ context: as("staff:triage-2"), incidentId: "i1", ownerRef: "staff:someone-else" }),
  ]);
  assert.deepEqual(outcomes(assign), ["OK", "SECURITY_INCIDENT_CONCURRENT_CHANGE"]);
  assert.equal((await svc.getIncident({ context: owner, incidentId: "i1" })).owner_ref, owner.actor_ref);
  await svc.transitionIncident({ context: owner, incidentId: "i1", toStatus: "INVESTIGATING", note: "n" });
  const move = await Promise.allSettled([
    svc.transitionIncident({ context: owner, incidentId: "i1", toStatus: "CONTAINMENT_IN_PROGRESS", note: "contain" }),
    svc.transitionIncident({ context: owner, incidentId: "i1", toStatus: "RESOLVED", note: "nothing found" }),
  ]);
  assert.deepEqual(outcomes(move), ["OK", "SECURITY_INCIDENT_CONCURRENT_CHANGE"]);
  assert.equal((await svc.getIncident({ context: owner, incidentId: "i1" })).status, "CONTAINMENT_IN_PROGRESS");
  assert.equal((await svc.verifyIncidentEvidence({ context: owner, incidentId: "i1" })).intact, true);
});

test("approvals decided twice at once record exactly one decision", async () => {
  // Degraded modes.
  const reg = createDegradedModeRegistry({ sharedServices: permit });
  const as = (a) => ({ tenant_id: "t1", actor_ref: a });
  await reg.defineDegradedMode({ context: as("staff:owner"), mode: { mode_id: "m1", service_id: "reporting", workflows: ["w"], relaxes: ["DATA_FRESHNESS"], description: "d", risk_acceptance_ref: "risk:test" } });
  const d = await Promise.allSettled([
    reg.decideDegradedMode({ context: as("staff:risk-1"), modeId: "m1", approve: true, note: "yes" }),
    reg.decideDegradedMode({ context: as("staff:risk-2"), modeId: "m1", approve: false, note: "no" }),
  ]);
  assert.deepEqual(outcomes(d), ["DEGRADED_MODE_NOT_PENDING", "OK"]);
  const act = await Promise.allSettled([1, 2].map(() => reg.activateDegradedMode({ context: as("staff:owner"), modeId: "m1", reason: "down" })));
  assert.ok(outcomes(act).filter((o) => o === "OK").length <= 1);

  // Exports.
  const ctx = (a) => ({ tenant_id: "t1", institution_id: "i1", actor_ref: a });
  const dp = createDataPortabilityService({ sharedServices: permit, exportSources: { learner_records: async () => ({ complete: true, contract_version: "v1", records: [] }) } });
  await dp.requestExport({ context: ctx("staff:registrar"), exportId: "x1", scopeKind: "SUBJECT", subjectRef: "person:ada", domains: ["learner_records"], dataCategories: ["LEARNER_RECORDS"], purpose: "Transfer.", recipientRef: "institution:i2" });
  const e = await Promise.allSettled([
    dp.decideExport({ context: ctx("staff:dpo"), exportId: "x1", approve: false, note: "no" }),
    dp.decideExport({ context: ctx("staff:head"), exportId: "x1", approve: true, note: "yes" }),
  ]);
  assert.deepEqual(outcomes(e), ["EXPORT_NOT_PENDING", "OK"]);
  await assert.rejects(dp.produceExport({ context: ctx("staff:registrar"), exportId: "x1" }), /EXPORT_NOT_APPROVED/);

  // Offline classifications.
  const oc = createOfflineCapabilityClassification({ workflows: [{ domain_id: "d1", workflow: "w1" }], sharedServices: permit });
  await oc.proposeClassification({ context: ctx("staff:a"), proposalId: "p1", domainId: "d1", workflow: "w1", classification: OFFLINE_CLASSIFICATION.ONLINE_REQUIRED, evidence: { responsible_domain: "d1", record_owner_institution_id: "i1", permitted_local_actions: [], prohibited_actions: ["all"], cacheable_data: [], failure_behavior: "f", expiry_and_revocation_behavior: "e", recovery_behavior: "r", reconciliation_authority: "d1", safeguarding_requirements: "s", retention_ref: "r" } });
  const c = await Promise.allSettled([
    oc.decideClassification({ context: ctx("staff:b"), proposalId: "p1", approve: true, note: "yes" }),
    oc.decideClassification({ context: ctx("staff:c"), proposalId: "p1", approve: false, note: "no" }),
  ]);
  assert.deepEqual(outcomes(c), ["CLASSIFICATION_ALREADY_DECIDED", "OK"]);
  assert.equal(oc.coverage({ tenantId: "t1" }).workflows[0].status, "APPROVED");
});

test("two evaluators deciding one AI version at once cannot leave the system with no approved version", async () => {
  const as = (a) => ({ tenant_id: "t1", institution_id: "i1", actor_ref: a });
  const gov = createAiDataGovernance({ sharedServices: permit });
  const version = (n) => ({ model_id: "m", model_version: `${n}.0.0`, configuration_profile_ref: "profile:test", risk_tier: "TEST_TIER", change_summary: `v${n}` });
  await gov.registerAiSystem({ context: as("staff:lead"), system: { system_ref: "ai:tutor", provider_ref: "provider:test", description: "Tutor" } });
  await gov.proposeAiSystemVersion({ context: as("staff:lead"), systemRef: "ai:tutor", version: version(1) });
  await gov.recordAiSystemEvaluation({ context: as("staff:rev-1"), systemRef: "ai:tutor", versionNo: 1, evaluationRef: "eval:1", outcome: "PASSED", note: "ok" });
  await gov.proposeAiSystemVersion({ context: as("staff:lead"), systemRef: "ai:tutor", version: version(2) });
  const r = await Promise.allSettled([
    gov.recordAiSystemEvaluation({ context: as("staff:rev-1"), systemRef: "ai:tutor", versionNo: 2, evaluationRef: "eval:2a", outcome: "FAILED", note: "regression" }),
    gov.recordAiSystemEvaluation({ context: as("staff:rev-2"), systemRef: "ai:tutor", versionNo: 2, evaluationRef: "eval:2b", outcome: "PASSED", note: "fine" }),
  ]);
  assert.deepEqual(outcomes(r), ["AI_SYSTEM_VERSION_NOT_PENDING", "OK"]);
});

test("a legal hold placed while a disposal waits for authorization stops the disposal, and a record is destroyed once", async () => {
  const DAY = 24 * 60 * 60 * 1000;
  const T0 = Date.parse("2027-01-01T00:00:00Z");
  const g = gate("data_governance.dispose_record");
  const destroyed = [];
  const clock = { t: T0 };
  const handlers = { "records.transcripts": async ({ record_ref }) => { destroyed.push(record_ref); await new Promise((r) => setImmediate(r)); return { disposed: true, evidence_ref: `erase:${record_ref}` }; } };
  const svc = createDataGovernanceService({ sharedServices: g.sharedServices, dispositionHandlers: handlers, now: () => clock.t });
  const registrar = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:registrar" };
  const dpo = { ...registrar, actor_ref: "staff:dpo" };
  const rule = { record_class: "exam_scripts", owning_domain_id: "learner_records", namespace: "records.transcripts", classification: "TEST_CLASS", accountable_owner_ref: "staff:registrar", retention_trigger: "RESULT_PUBLISHED", retention_days: 30, disposition_method: "DELETE", legal_basis: "test value" };
  const p = await svc.proposeRetentionRule({ context: registrar, rule });
  await svc.decideRetentionRule({ context: dpo, recordClass: "exam_scripts", revision: p.revision, approve: true, note: "ok" });
  for (const ref of ["s1", "s2"]) {
    await svc.trackRecord({ context: registrar, recordRef: ref, recordClass: "exam_scripts", subjectRef: `learner-${ref}` });
    await svc.recordRetentionTrigger({ context: registrar, recordRef: ref, triggeredAt: new Date(T0).toISOString() });
  }
  clock.t = T0 + 31 * DAY;

  const waiting = svc.disposeRecord({ context: dpo, recordRef: "s1" });
  await g.whenWaiting();
  await svc.issueLegalHold({ context: dpo, holdId: "h1", scopeType: "SUBJECT", scope: "learner-s1", reason: "Appeal lodged.", reviewBy: new Date(T0 + 60 * DAY).toISOString() });
  g.release();
  await assert.rejects(waiting, /DISPOSITION_NOT_PERMITTED: s1 is HELD/);
  assert.deepEqual(destroyed, []);

  const twice = Promise.allSettled([svc.disposeRecord({ context: dpo, recordRef: "s2" }), svc.disposeRecord({ context: dpo, recordRef: "s2" })]);
  await g.whenWaiting();
  await new Promise((r) => setImmediate(r));
  g.release();
  const r = await twice;
  assert.deepEqual(outcomes(r), ["DISPOSITION_IN_PROGRESS", "OK"]);
  assert.deepEqual(destroyed, ["s2"]);
});

test("emergency access reviewed or ended twice at once records one review and one ending", async () => {
  const decide = async ({ action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` });
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide });
  const slice = createSafeguardingAndTransportationSlice({ sharedServices, dataBoundary: platform.dataBoundary, breakGlassPolicy: { max_duration_ms: 3600000, policy_ref: "policy:test" }, now: () => Date.parse("2027-05-01T10:00:00Z") });
  const as = (a) => ({ tenant_id: "t1", institution_id: "i1", actor_ref: a, actor_type: "HUMAN" });
  await slice.reportConcern({ context: as("staff:teacher"), concern: { case_id: "c1", learner_ref: "l1", category: "CONCERN_ABOUT_ADULT", summary: "s", subject_refs: ["staff:named"] } });
  await slice.assignCaseOwner({ context: as("staff:deputy"), caseId: "c1", ownerRef: "staff:dsl" });
  await slice.invokeBreakGlass({ context: as("staff:nurse"), grantId: "bg-1", caseId: "c1", reason: "Collapse.", emergencyRef: "incident:1", durationMs: 600000 });
  const reviews = await Promise.allSettled([
    slice.reviewBreakGlass({ context: as("staff:head"), grantId: "bg-1", outcome: "JUSTIFIED", note: "ok" }),
    slice.reviewBreakGlass({ context: as("staff:deputy"), grantId: "bg-1", outcome: "NOT_JUSTIFIED", note: "no" }),
  ]);
  assert.deepEqual(outcomes(reviews), ["BREAK_GLASS_ALREADY_REVIEWED", "OK"]);
  await slice.invokeBreakGlass({ context: as("staff:nurse-2"), grantId: "bg-2", caseId: "c1", reason: "Collapse.", emergencyRef: "incident:2", durationMs: 600000 });
  const ends = await Promise.allSettled([
    slice.endBreakGlass({ context: as("staff:nurse-2"), grantId: "bg-2", reason: "done" }),
    slice.endBreakGlass({ context: as("staff:dsl"), grantId: "bg-2", reason: "done" }),
  ]);
  assert.deepEqual(outcomes(ends), ["BREAK_GLASS_ALREADY_ENDED", "OK"]);
  const dup = await Promise.allSettled([1, 2].map(() => slice.invokeBreakGlass({ context: as("staff:nurse-3"), grantId: "bg-3", caseId: "c1", reason: "Collapse.", emergencyRef: "incident:3", durationMs: 600000 })));
  assert.deepEqual(outcomes(dup), ["BREAK_GLASS_GRANT_EXISTS", "OK"]);
});

test("a connector suspended while an exchange waits for authorization takes no further exchanges", async () => {
  const { createHash } = await import("node:crypto");
  const digest = (t) => `sha256:${createHash("sha256").update(t).digest("hex")}`;
  const g = gate("integrations.record_connector_exchange");
  const slice = createWave3AiAndIntegrationsSlice({ sharedServices: g.sharedServices });
  const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:integration-admin" };
  await slice.registerExternalConnector({ context: ctx, connector: { connector_id: "sis-1", vendor_ref: "vendor:test", connector_type: "SIS_ADAPTER", scope_digest: digest("scope"), contract_id: "c", contract_versions: ["1.0.0"], credential_ref: "secret-store:sis-1" } });
  const waiting = slice.recordConnectorExchange({ context: ctx, exchange: { connector_id: "sis-1", exchange_id: "x1", direction: "OUTBOUND", payload_digest: digest("b"), contract_version: "1.0.0", source_system_ref: "omnied:records" } });
  await g.whenWaiting();
  await slice.suspendExternalConnector({ context: ctx, connectorId: "sis-1", reason: "Vendor breach reported." });
  g.release();
  await assert.rejects(waiting, /CONNECTOR_NOT_ACTIVE/);
});
