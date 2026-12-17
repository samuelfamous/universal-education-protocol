import test from "node:test";
import assert from "node:assert/strict";
import { createOmniEdDomainCatalog } from "../../src/domain/index.mjs";
import { createOfflineCapabilityClassification, workflowsFromCatalog, OFFLINE_CLASSIFICATION } from "../../src/offline/offline-capability-classification.mjs";

// Item 49: offline capability classification (UEP-OFFLINE-001 section 3, proposed).

const allow = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", actor_ref, actor_type: "HUMAN", ...extra });
const proposer = as("staff:attendance-lead");
const approver = as("staff:registrar");
const T0 = Date.parse("2027-03-01T08:00:00Z");
const workflows = workflowsFromCatalog(createOmniEdDomainCatalog());

// Test evidence only. Real values come from the responsible domain.
const evidence = (over = {}) => ({
  responsible_domain: "classroom_attendance",
  record_owner_institution_id: "inst-test",
  permitted_local_actions: ["capture attendance mark"],
  prohibited_actions: ["finalize register"],
  cacheable_data: ["class roster"],
  failure_behavior: "Keep the capture pending and show it as not accepted.",
  expiry_and_revocation_behavior: "Refuse new captures when the grant ends.",
  recovery_behavior: "Resubmit from the local journal.",
  reconciliation_authority: "attendance domain",
  safeguarding_requirements: "Absence concerns escalate online.",
  retention_ref: "retention:not-declared",
  ...over,
});

function build(clock = { t: T0 }) {
  return { svc: createOfflineCapabilityClassification({ workflows, sharedServices: allow, now: () => clock.t }), clock };
}

async function approve(svc, id, domainId, workflow, classification, ev) {
  await svc.proposeClassification({ context: proposer, proposalId: id, domainId, workflow, classification, evidence: ev });
  return svc.decideClassification({ context: approver, proposalId: id, approve: true, note: "Reviewed for the domain." });
}

test("every catalogue workflow starts unclassified, is treated as online-required, and blocks production enablement", () => {
  const { svc } = build();
  const cov = svc.coverage({ tenantId: "t1" });
  assert.ok(cov.workflows.length >= 20);
  assert.ok(cov.workflows.every((w) => w.status === "UNCLASSIFIED" && w.classification === null));
  assert.equal(cov.production_enablement, "BLOCKED_UNCLASSIFIED_WORKFLOWS");
  for (const w of cov.workflows) {
    const d = svc.decideExecution({ tenantId: "t1", domainId: w.domain_id, workflow: w.workflow, mode: "OFFLINE" });
    assert.deepEqual([d.permitted, d.reason], [false, "UNCLASSIFIED_TREATED_AS_ONLINE_REQUIRED"]);
  }
  assert.equal(svc.decideExecution({ tenantId: "t1", domainId: "classroom_attendance", workflow: workflows.find((w) => w.domain_id === "classroom_attendance").workflow, mode: "ONLINE" }).basis, "ONLINE_AUTHORIZATION_STILL_REQUIRED");
  assert.throws(() => svc.decideExecution({ tenantId: "t1", domainId: "classroom_attendance", workflow: "made_up", mode: "OFFLINE" }), /UNKNOWN_WORKFLOW/);
});

test("classifications need full evidence, a human proposer and an independent human approver", async () => {
  const { svc } = build();
  const wf = workflows.find((w) => w.domain_id === "classroom_attendance").workflow;
  const p = (over) => svc.proposeClassification({ context: proposer, proposalId: "p1", domainId: "classroom_attendance", workflow: wf, classification: OFFLINE_CLASSIFICATION.OFFLINE_SAFE, evidence: evidence(), ...over });
  await assert.rejects(p({ classification: "MOSTLY_OFFLINE" }), /INVALID_FIELD/);
  await assert.rejects(p({ evidence: evidence({ responsible_domain: "finance" }) }), /responsible_domain/);
  await assert.rejects(p({ evidence: evidence({ reconciliation_authority: " " }) }), /reconciliation_authority/);
  await assert.rejects(p({ evidence: evidence({ permitted_local_actions: [] }) }), /must name what may be done offline/);
  await assert.rejects(p({ classification: OFFLINE_CLASSIFICATION.ONLINE_REQUIRED }), /permits no local actions/);
  await assert.rejects(p({ classification: OFFLINE_CLASSIFICATION.OFFLINE_CONDITIONAL }), /grant_requirement_ref/);
  await assert.rejects(p({ classification: OFFLINE_CLASSIFICATION.EMERGENCY_GOVERNED }), /emergency_procedure_ref/);
  await assert.rejects(p({ context: as("ai:planner", { actor_type: "AI" }) }), /HUMAN_AUTHORITY_REQUIRED/);
  await assert.rejects(p({ workflow: "made_up" }), /UNKNOWN_WORKFLOW/);
  await p({});
  await assert.rejects(p({}), /CLASSIFICATION_PROPOSAL_EXISTS/);
  assert.equal(svc.coverage({ tenantId: "t1" }).workflows.find((w) => w.workflow === wf && w.domain_id === "classroom_attendance").status, "PROPOSED");
  await assert.rejects(svc.decideClassification({ context: proposer, proposalId: "p1", approve: true, note: "mine" }), /INDEPENDENT_APPROVAL_REQUIRED/);
  await assert.rejects(svc.decideClassification({ context: as("system:bot", { actor_type: "SYSTEM" }), proposalId: "p1", approve: true, note: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
  assert.equal(svc.decideExecution({ tenantId: "t1", domainId: "classroom_attendance", workflow: wf, mode: "OFFLINE" }).permitted, false);
  await svc.decideClassification({ context: approver, proposalId: "p1", approve: true, note: "ok" });
  await assert.rejects(svc.decideClassification({ context: approver, proposalId: "p1", approve: false, note: "again" }), /CLASSIFICATION_ALREADY_DECIDED/);
  const d = svc.decideExecution({ tenantId: "t1", domainId: "classroom_attendance", workflow: wf, mode: "OFFLINE" });
  assert.deepEqual([d.permitted, d.acceptance], [true, "PENDING_INSTITUTIONAL_ACCEPTANCE"]);
  assert.equal(svc.decideExecution({ tenantId: "t2", domainId: "classroom_attendance", workflow: wf, mode: "OFFLINE" }).permitted, false);
});

test("an offline-conditional workflow runs only under a verified, covering, unexpired, unrevoked grant", async () => {
  const { svc, clock } = build();
  const wf = workflows.find((w) => w.domain_id === "classroom_attendance").workflow;
  await approve(svc, "p1", "classroom_attendance", wf, OFFLINE_CLASSIFICATION.OFFLINE_CONDITIONAL, evidence({ grant_requirement_ref: "grant-req:attendance-test", freshness_policy_ref: "policy:freshness-test" }));
  const grant = { grant_id: "g1", verified: true, revoked: false, tenant_id: "t1", domain_id: "classroom_attendance", workflows: [wf], grant_requirement_ref: "grant-req:attendance-test", expires_at: new Date(T0 + 1000).toISOString() };
  const run = (g) => svc.decideExecution({ tenantId: "t1", domainId: "classroom_attendance", workflow: wf, mode: "OFFLINE", grant: g });
  assert.equal(run(null).reason, "OFFLINE_GRANT_REQUIRED");
  assert.equal(run({ ...grant, verified: false }).reason, "OFFLINE_GRANT_UNVERIFIED");
  assert.equal(run({ ...grant, revoked: undefined }).reason, "OFFLINE_GRANT_REVOKED_OR_UNKNOWN");
  assert.equal(run({ ...grant, workflows: [] }).reason, "OFFLINE_GRANT_DOES_NOT_COVER_WORKFLOW");
  assert.equal(run({ ...grant, tenant_id: "t2" }).reason, "OFFLINE_GRANT_DOES_NOT_COVER_WORKFLOW");
  assert.equal(run({ ...grant, grant_requirement_ref: "other" }).reason, "OFFLINE_GRANT_WRONG_REQUIREMENT");
  assert.equal(run({ ...grant, expires_at: "soon" }).reason, "OFFLINE_GRANT_EXPIRED");
  assert.equal(run(grant).permitted, true);
  clock.t = T0 + 1000;
  assert.equal(run(grant).reason, "OFFLINE_GRANT_EXPIRED");
});

test("online-required never runs offline; emergency-governed needs its procedure and is always reviewed; a new approval supersedes", async () => {
  const { svc } = build();
  const wf = workflows.find((w) => w.domain_id === "classroom_attendance").workflow;
  await approve(svc, "p1", "classroom_attendance", wf, OFFLINE_CLASSIFICATION.ONLINE_REQUIRED, evidence({ permitted_local_actions: [] }));
  assert.equal(svc.decideExecution({ tenantId: "t1", domainId: "classroom_attendance", workflow: wf, mode: "OFFLINE", grant: { verified: true } }).reason, "ONLINE_REQUIRED");
  await approve(svc, "p2", "classroom_attendance", wf, OFFLINE_CLASSIFICATION.EMERGENCY_GOVERNED, evidence({ emergency_procedure_ref: "procedure:evacuation-test" }));
  const run = (emergency) => svc.decideExecution({ tenantId: "t1", domainId: "classroom_attendance", workflow: wf, mode: "OFFLINE", emergency });
  assert.equal(run(null).reason, "EMERGENCY_PROCEDURE_REQUIRED");
  assert.equal(run({ procedure_ref: "procedure:other" }).reason, "EMERGENCY_PROCEDURE_REQUIRED");
  assert.equal(run({ procedure_ref: "procedure:evacuation-test", justification: "", authority_ref: "staff:head" }).reason, "EMERGENCY_JUSTIFICATION_AND_AUTHORITY_REQUIRED");
  const ok = run({ procedure_ref: "procedure:evacuation-test", justification: "Fire drill turned real; network down.", authority_ref: "staff:head" });
  assert.deepEqual([ok.permitted, ok.retrospective_review_required], [true, true]);
  const cov = svc.coverage({ tenantId: "t1" }).workflows.find((w) => w.domain_id === "classroom_attendance" && w.workflow === wf);
  assert.equal(cov.classification, OFFLINE_CLASSIFICATION.EMERGENCY_GOVERNED);
});

test("authorization is required and fails closed", async () => {
  const denied = createOfflineCapabilityClassification({ workflows, sharedServices: { authorization: { async authorizeOperation() { return { permitted: false, reason: "no" }; } } } });
  const none = createOfflineCapabilityClassification({ workflows });
  const wf = workflows.find((w) => w.domain_id === "classroom_attendance").workflow;
  const args = { context: proposer, proposalId: "p1", domainId: "classroom_attendance", workflow: wf, classification: OFFLINE_CLASSIFICATION.OFFLINE_SAFE, evidence: evidence() };
  await assert.rejects(denied.proposeClassification(args), /UEP_AUTHORIZATION_DENIED/);
  await assert.rejects(none.proposeClassification(args), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
  assert.throws(() => createOfflineCapabilityClassification({ workflows: [] }), /INVALID_INPUT/);
});
