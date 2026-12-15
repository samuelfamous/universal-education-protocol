import test from "node:test";
import assert from "node:assert/strict";
import { createProcessorRegister, createAiDataGovernance } from "../../src/domain/index.mjs";

// Item 54: processor accountability (Stage 10.3). The privacy documents it
// follows are proposed; no conformance is claimed.

const permit = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", institution_id: "i1", actor_ref, ...extra });
const lead = as("staff:ai-lead");
const dpo = as("staff:dpo");
const security = as("staff:security-lead");
const tutor = as("ai:tutor", { actor_type: "AI" });
const T0 = Date.parse("2027-03-01T00:00:00Z");
// Test values only, standing in for the institution's processor decisions.
const processor = (extra = {}) => ({
  processor_ref: "provider:example", legal_name: "Example AI Ltd (test)", services: ["model inference"],
  data_categories: ["RESULTS"], processing_locations: ["jurisdiction:test-a"], agreement_ref: "dpa:test-1",
  sub_processors: ["hosting:test"], security_assessment_ref: "assessment:test-1", review_by: "2027-09-01T00:00:00Z", ...extra,
});

async function approved(reg, extra = {}) {
  const p = await reg.proposeProcessor({ context: lead, processor: processor(extra) });
  await reg.decideProcessor({ context: dpo, processorRef: "provider:example", revision: p.revision, approve: true, note: "Agreement and assessment reviewed." });
  return p;
}

test("a processor needs every accountability field, a future review date and an independent approval", async () => {
  const reg = createProcessorRegister({ sharedServices: permit, now: () => T0 });
  for (const field of ["legal_name", "agreement_ref", "security_assessment_ref"]) {
    await assert.rejects(reg.proposeProcessor({ context: lead, processor: processor({ [field]: "" }) }), /INVALID_FIELD/, field);
  }
  await assert.rejects(reg.proposeProcessor({ context: lead, processor: processor({ data_categories: [] }) }), /INVALID_FIELD/);
  await assert.rejects(reg.proposeProcessor({ context: lead, processor: processor({ data_categories: ["*"] }) }), /TOO_BROAD/);
  await assert.rejects(reg.proposeProcessor({ context: lead, processor: processor({ review_by: "2026-01-01T00:00:00Z" }) }), /future/);
  await assert.rejects(reg.proposeProcessor({ context: tutor, processor: processor() }), /HUMAN_AUTHORITY_REQUIRED/);
  const p = await reg.proposeProcessor({ context: lead, processor: processor() });
  assert.equal(reg.checkProcessor({ tenantId: "t1", institutionId: "i1", processorRef: "provider:example", dataCategory: "RESULTS" }).reason, "PROCESSOR_NOT_APPROVED");
  await assert.rejects(reg.decideProcessor({ context: lead, processorRef: "provider:example", revision: p.revision, approve: true, note: "mine" }), /INDEPENDENT_APPROVAL_REQUIRED/);
  await reg.decideProcessor({ context: dpo, processorRef: "provider:example", revision: p.revision, approve: true, note: "ok" });
  const ok = reg.checkProcessor({ tenantId: "t1", institutionId: "i1", processorRef: "provider:example", dataCategory: "RESULTS" });
  assert.deepEqual([ok.permitted, ok.agreement_ref], [true, "dpa:test-1"]);
  assert.equal(reg.checkProcessor({ tenantId: "t1", institutionId: "i1", processorRef: "provider:example", dataCategory: "HEALTH" }).reason, "PROCESSOR_CATEGORY_NOT_APPROVED");
  assert.equal(reg.checkProcessor({ tenantId: "t1", institutionId: "i2", processorRef: "provider:example", dataCategory: "RESULTS" }).reason, "PROCESSOR_NOT_APPROVED");
});

test("an overdue review or a suspension stops processing until a new revision is approved", async () => {
  const clock = { t: T0 };
  const reg = createProcessorRegister({ sharedServices: permit, now: () => clock.t });
  await approved(reg);
  clock.t = Date.parse("2027-09-02T00:00:00Z");
  assert.equal(reg.checkProcessor({ tenantId: "t1", institutionId: "i1", processorRef: "provider:example", dataCategory: "RESULTS" }).reason, "PROCESSOR_REVIEW_OVERDUE");
  assert.equal((await reg.listProcessors({ context: dpo }))[0].review_overdue, true);
  clock.t = T0;
  await reg.suspendProcessor({ context: security, processorRef: "provider:example", reason: "Breach reported by the provider." });
  assert.equal(reg.checkProcessor({ tenantId: "t1", institutionId: "i1", processorRef: "provider:example", dataCategory: "RESULTS" }).reason, "PROCESSOR_SUSPENDED");
  const p2 = await reg.proposeProcessor({ context: lead, processor: processor({ security_assessment_ref: "assessment:test-2" }) });
  assert.equal(reg.checkProcessor({ tenantId: "t1", institutionId: "i1", processorRef: "provider:example", dataCategory: "RESULTS" }).reason, "PROCESSOR_NOT_APPROVED");
  await reg.decideProcessor({ context: dpo, processorRef: "provider:example", revision: p2.revision, approve: true, note: "Remediation verified." });
  assert.equal(reg.checkProcessor({ tenantId: "t1", institutionId: "i1", processorRef: "provider:example", dataCategory: "RESULTS" }).revision, 2);
});

test("with a processor register, an AI provider receives a category only while it is an approved processor for it", async () => {
  const reg = createProcessorRegister({ sharedServices: permit, now: () => T0 });
  const gov = createAiDataGovernance({ sharedServices: permit, processorRegister: reg, now: () => T0 });
  await gov.proposeAiPurpose({ context: lead, purpose: { purpose_id: "practice", description: "Practice", use_case: "PRACTICE", lawful_basis: "PUBLIC_TASK", risk_tier: "TEST_TIER", data_category: "RESULTS", allowed_fields: ["score"], ai_systems: ["ai:tutor"] } });
  await gov.decideAiPurpose({ context: dpo, purposeId: "practice", approve: true, note: "ok" });
  await gov.registerAiSystem({ context: lead, system: { system_ref: "ai:tutor", provider_ref: "provider:example", description: "Tutor" } });
  await gov.proposeAiSystemVersion({ context: lead, systemRef: "ai:tutor", version: { model_id: "m", model_version: "1.0.0", configuration_profile_ref: "p", risk_tier: "TEST_TIER", change_summary: "v1" } });
  await gov.recordAiSystemEvaluation({ context: as("staff:reviewer"), systemRef: "ai:tutor", versionNo: 1, evaluationRef: "eval:1", outcome: "PASSED", note: "ok" });
  const read = (id) => gov.prepareAiInput({ context: tutor, accessId: id, purposeId: "practice", dataCategory: "RESULTS", records: [{ record_ref: "l1", fields: { score: 5 } }] });
  await assert.rejects(read("a1"), /PROCESSOR_NOT_APPROVED: provider:example may not receive RESULTS/);
  await approved(reg);
  assert.ok((await read("a2")).access_id);
  await reg.suspendProcessor({ context: security, processorRef: "provider:example", reason: "Breach." });
  await assert.rejects(read("a3"), /PROCESSOR_SUSPENDED/);
});

test("two approvers deciding one revision at once cannot both record a decision", async () => {
  const reg = createProcessorRegister({ sharedServices: permit, now: () => T0 });
  const p = await reg.proposeProcessor({ context: lead, processor: processor() });
  const r = await Promise.allSettled([
    reg.decideProcessor({ context: dpo, processorRef: "provider:example", revision: p.revision, approve: true, note: "yes" }),
    reg.decideProcessor({ context: security, processorRef: "provider:example", revision: p.revision, approve: false, note: "no" }),
  ]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.match(r.find((x) => x.status === "rejected").reason.message, /PROCESSOR_NOT_PENDING/);
});
