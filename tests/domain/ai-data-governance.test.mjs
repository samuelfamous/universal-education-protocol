import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createAiDataGovernance } from "../../src/domain/index.mjs";

// Stage 8.2 (item 33): AI access to educational data is purpose-bound,
// minimized and traceable, and AI output stays non-authoritative until a
// named person decides on it (Stage 8.4).

function build({ permit = () => true, dbPath = ":memory:" } = {}) {
  const calls = [];
  const sharedServices = {
    authorization: {
      async authorizeOperation(req) {
        calls.push(req);
        return permit(req) ? { permitted: true, evidence_ref: `ev-${req.action}` } : { permitted: false, reason: "denied" };
      },
    },
  };
  return { gov: createAiDataGovernance({ dbPath, sharedServices, now: () => Date.parse("2027-02-01T09:00:00Z") }), calls };
}

const lead = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:learning-lead" };
const dpo = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:data-protection-officer" };
const teacher = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:teacher-7" };
const tutorAi = { tenant_id: "t1", institution_id: "i1", actor_ref: "ai:reading-tutor", actor_type: "AI" };
const otherAi = { tenant_id: "t1", institution_id: "i1", actor_ref: "ai:other-model", actor_type: "AI" };
// Test values only, standing in for what an institution's governance would decide.
const purpose = {
  purpose_id: "reading-practice",
  description: "Suggest reading practice from recent reading assessments.",
  use_case: "LEARNER_PRACTICE_RECOMMENDATION",
  lawful_basis: "PUBLIC_TASK",
  risk_tier: "TEST_TIER",
  data_category: "ASSESSMENT_RESULTS",
  allowed_fields: ["reading_level", "recent_scores"],
  ai_systems: ["ai:reading-tutor"],
};
const digest = (s) => `sha256:${createHash("sha256").update(s).digest("hex")}`;

// Registers the tutor with one evaluated model version (item 39), once per service.
const registered = new WeakSet();
async function registerTutor(gov) {
  if (registered.has(gov)) return;
  registered.add(gov);
  await gov.registerAiSystem({ context: lead, system: { system_ref: "ai:reading-tutor", provider_ref: "provider:test", description: "Reading tutor" } });
  await gov.proposeAiSystemVersion({ context: lead, systemRef: "ai:reading-tutor", version: { model_id: "tutor-model", model_version: "1.0.0", configuration_profile_ref: "profile:default", risk_tier: "TEST_TIER", change_summary: "Initial version." } });
  await gov.recordAiSystemEvaluation({ context: dpo, systemRef: "ai:reading-tutor", versionNo: 1, evaluationRef: "eval:tutor-1", outcome: "PASSED", note: "Evaluation report reviewed." });
}

async function approved(gov, p = purpose) {
  await registerTutor(gov);
  await gov.proposeAiPurpose({ context: lead, purpose: p });
  await gov.decideAiPurpose({ context: dpo, purposeId: p.purpose_id, approve: true, note: "Reviewed against data protection impact assessment." });
}

const records = [
  { record_ref: "learner:1", fields: { reading_level: "B2", recent_scores: [61, 70], home_address: "1 Street", guardian_phone: "000" } },
  { record_ref: "learner:2", fields: { reading_level: "A1", recent_scores: [40] } },
];

test("a purpose needs exact fields and named systems, and approval by someone other than the proposer", async () => {
  const { gov } = build();
  await assert.rejects(gov.proposeAiPurpose({ context: lead, purpose: { ...purpose, allowed_fields: ["*"] } }), /AI_PURPOSE_TOO_BROAD/);
  await assert.rejects(gov.proposeAiPurpose({ context: lead, purpose: { ...purpose, ai_systems: ["ai:*"] } }), /AI_PURPOSE_TOO_BROAD/);
  await assert.rejects(gov.proposeAiPurpose({ context: lead, purpose: { ...purpose, lawful_basis: "" } }), /INVALID_FIELD/);
  await assert.rejects(gov.proposeAiPurpose({ context: tutorAi, purpose }), /HUMAN_AUTHORITY_REQUIRED/);
  await gov.proposeAiPurpose({ context: lead, purpose });
  await assert.rejects(gov.proposeAiPurpose({ context: lead, purpose }), /AI_PURPOSE_EXISTS/);
  await assert.rejects(gov.decideAiPurpose({ context: lead, purposeId: purpose.purpose_id, approve: true, note: "mine" }), /AI_PURPOSE_INDEPENDENT_APPROVAL_REQUIRED/);
  await assert.rejects(gov.decideAiPurpose({ context: tutorAi, purposeId: purpose.purpose_id, approve: true, note: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
  const d = await gov.decideAiPurpose({ context: dpo, purposeId: purpose.purpose_id, approve: true, note: "ok" });
  assert.equal(d.status, "APPROVED");
  await assert.rejects(gov.decideAiPurpose({ context: dpo, purposeId: purpose.purpose_id, approve: true, note: "again" }), /AI_PURPOSE_NOT_PENDING/);
});

test("AI data access is refused without an approved purpose, for unnamed systems and for other data categories", async () => {
  const { gov } = build();
  await gov.proposeAiPurpose({ context: lead, purpose });
  const req = { context: tutorAi, accessId: "a1", purposeId: purpose.purpose_id, dataCategory: "ASSESSMENT_RESULTS", records };
  await assert.rejects(gov.prepareAiInput(req), /AI_PURPOSE_NOT_APPROVED/);
  await assert.rejects(gov.prepareAiInput({ ...req, purposeId: "unknown" }), /AI_PURPOSE_NOT_FOUND/);
  await gov.decideAiPurpose({ context: dpo, purposeId: purpose.purpose_id, approve: true, note: "ok" });
  await assert.rejects(gov.prepareAiInput({ ...req, context: otherAi }), /AI_SYSTEM_NOT_PERMITTED/);
  await assert.rejects(gov.prepareAiInput({ ...req, dataCategory: "SAFEGUARDING_CASES" }), /AI_PURPOSE_CATEGORY_MISMATCH/);
  await gov.withdrawAiPurpose({ context: dpo, purposeId: purpose.purpose_id, reason: "Pilot ended." });
  await assert.rejects(gov.prepareAiInput(req), /AI_PURPOSE_NOT_APPROVED/);
});

test("fields outside the purpose are removed before the AI sees them, and provenance digests what it saw", async () => {
  const { gov } = build();
  await approved(gov);
  const res = await gov.prepareAiInput({ context: tutorAi, accessId: "a1", purposeId: purpose.purpose_id, dataCategory: "ASSESSMENT_RESULTS", records });
  assert.deepEqual(res.removed_fields, ["guardian_phone", "home_address"]);
  assert.deepEqual(Object.keys(res.records[0].fields).sort(), ["reading_level", "recent_scores"]);
  assert.equal(res.input_provenance.length, 2);
  assert.match(res.input_provenance[0].digest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(res.input_provenance[0].record_ref, "learner:1");
  // The digest covers what the AI received, not the original record.
  const again = await gov.prepareAiInput({ context: tutorAi, accessId: "a2", purposeId: purpose.purpose_id, dataCategory: "ASSESSMENT_RESULTS",
    records: [{ record_ref: "learner:1", fields: { reading_level: "B2", recent_scores: [61, 70] } }] });
  assert.equal(again.input_provenance[0].digest, res.input_provenance[0].digest);
  await assert.rejects(gov.prepareAiInput({ context: tutorAi, accessId: "a1", purposeId: purpose.purpose_id, dataCategory: "ASSESSMENT_RESULTS", records }), /AI_ACCESS_ID_EXISTS/);
});

test("an output needs an uncertainty statement and the AI's own accesses, cannot mix purposes, and is never authoritative", async () => {
  const { gov } = build();
  await approved(gov);
  await approved(gov, { ...purpose, purpose_id: "attendance-nudges", data_category: "ATTENDANCE", allowed_fields: ["absences"] });
  await gov.prepareAiInput({ context: tutorAi, accessId: "a1", purposeId: "reading-practice", dataCategory: "ASSESSMENT_RESULTS", records });
  await gov.prepareAiInput({ context: tutorAi, accessId: "a2", purposeId: "attendance-nudges", dataCategory: "ATTENDANCE", records: [{ record_ref: "learner:1", fields: { absences: 2 } }] });
  const base = { context: tutorAi, outputId: "o1", accessIds: ["a1"], outputKind: "RECOMMENDATION", outputDigest: digest("practice set 4"), uncertaintyStatement: "Based on two scores only." };
  await assert.rejects(gov.recordAiOutput({ ...base, uncertaintyStatement: " " }), /INVALID_FIELD/);
  await assert.rejects(gov.recordAiOutput({ ...base, outputDigest: "sha256:abc" }), /INVALID_FIELD/);
  await assert.rejects(gov.recordAiOutput({ ...base, outputKind: "DECISION" }), /INVALID_FIELD/);
  await assert.rejects(gov.recordAiOutput({ ...base, accessIds: ["a1", "a2"] }), /AI_PURPOSE_MIXING_FORBIDDEN/);
  await assert.rejects(gov.recordAiOutput({ ...base, accessIds: ["missing"] }), /AI_ACCESS_NOT_FOUND/);
  await assert.rejects(gov.recordAiOutput({ ...base, context: otherAi }), /AI_PROVENANCE_MISMATCH/);
  const out = await gov.recordAiOutput(base);
  assert.equal(out.ai_generated, true);
  assert.equal(out.authoritative, false);
  assert.equal(out.purpose_id, "reading-practice");
  await assert.rejects(gov.recordAiOutput(base), /AI_OUTPUT_ID_EXISTS/);
  const read = await gov.getAiOutput({ context: teacher, outputId: "o1" });
  assert.equal(read.authoritative, false);
  assert.equal(read.input_provenance.length, 2);
  assert.equal(read.human_disposition, null);
  // Withdrawing the purpose stops new outputs built on it.
  await gov.withdrawAiPurpose({ context: dpo, purposeId: "reading-practice", reason: "Paused." });
  await assert.rejects(gov.recordAiOutput({ ...base, outputId: "o2" }), /AI_PURPOSE_NOT_APPROVED/);
});

test("only a named person decides on an AI output, once, with a reason; adopting names the human decision", async () => {
  const { gov } = build();
  await approved(gov);
  await gov.prepareAiInput({ context: tutorAi, accessId: "a1", purposeId: purpose.purpose_id, dataCategory: "ASSESSMENT_RESULTS", records });
  await gov.recordAiOutput({ context: tutorAi, outputId: "o1", accessIds: ["a1"], outputKind: "RECOMMENDATION", outputDigest: digest("x"), uncertaintyStatement: "Low sample." });
  await assert.rejects(gov.decideOnAiOutput({ context: tutorAi, outputId: "o1", disposition: "ADOPTED", reason: "self", decisionRef: "plan:1" }), /HUMAN_AUTHORITY_REQUIRED/);
  await assert.rejects(gov.decideOnAiOutput({ context: { ...teacher, actor_type: "SERVICE" }, outputId: "o1", disposition: "ADOPTED", reason: "r", decisionRef: "plan:1" }), /HUMAN_AUTHORITY_REQUIRED/);
  await assert.rejects(gov.decideOnAiOutput({ context: teacher, outputId: "o1", disposition: "ADOPTED", reason: "Fits the class plan." }), /INVALID_FIELD/);
  await assert.rejects(gov.decideOnAiOutput({ context: teacher, outputId: "o1", disposition: "ADOPTED", reason: "", decisionRef: "plan:1" }), /INVALID_FIELD/);
  await assert.rejects(gov.decideOnAiOutput({ context: teacher, outputId: "o1", disposition: "AUTO", reason: "r" }), /INVALID_FIELD/);
  await assert.rejects(gov.decideOnAiOutput({ context: teacher, outputId: "nope", disposition: "REJECTED", reason: "r" }), /AI_OUTPUT_NOT_FOUND/);
  const d = await gov.decideOnAiOutput({ context: teacher, outputId: "o1", disposition: "MODIFIED", reason: "Swapped one text.", decisionRef: "lesson-plan:9" });
  assert.equal(d.decided_by, "staff:teacher-7");
  await assert.rejects(gov.decideOnAiOutput({ context: dpo, outputId: "o1", disposition: "REJECTED", reason: "late" }), /AI_OUTPUT_ALREADY_DECIDED/);
  const read = await gov.getAiOutput({ context: teacher, outputId: "o1" });
  assert.equal(read.human_disposition.disposition, "MODIFIED");
  assert.equal(read.human_disposition.decision_ref, "lesson-plan:9");
  assert.equal(read.authoritative, false);
});

test("accesses, outputs and human decisions are append-only in storage", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-gov-"));
  const dbPath = path.join(dir, "ai.db");
  const { gov } = build({ dbPath });
  await approved(gov);
  await gov.prepareAiInput({ context: tutorAi, accessId: "a1", purposeId: purpose.purpose_id, dataCategory: "ASSESSMENT_RESULTS", records });
  await gov.recordAiOutput({ context: tutorAi, outputId: "o1", accessIds: ["a1"], outputKind: "SUMMARY", outputDigest: digest("s"), uncertaintyStatement: "u" });
  await gov.decideOnAiOutput({ context: teacher, outputId: "o1", disposition: "REJECTED", reason: "Not useful." });
  gov.close();
  const db = new DatabaseSync(dbPath);
  for (const sql of [
    "UPDATE ai_data_accesses SET removed_fields_json = '[]'",
    "DELETE FROM ai_data_accesses",
    "UPDATE ai_outputs SET uncertainty_statement = 'none'",
    "DELETE FROM ai_outputs",
    "UPDATE ai_output_dispositions SET disposition = 'ADOPTED'",
    "DELETE FROM ai_output_dispositions",
  ]) assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("authorization fails closed and nothing is recorded when it denies", async () => {
  const noAuth = createAiDataGovernance({});
  await assert.rejects(noAuth.proposeAiPurpose({ context: lead, purpose }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
  const { gov, calls } = build({ permit: (r) => r.action !== "ai.access_data" });
  await approved(gov);
  await assert.rejects(gov.prepareAiInput({ context: tutorAi, accessId: "a1", purposeId: purpose.purpose_id, dataCategory: "ASSESSMENT_RESULTS", records }), /UEP_AUTHORIZATION_DENIED/);
  await assert.rejects(gov.recordAiOutput({ context: tutorAi, outputId: "o1", accessIds: ["a1"], outputKind: "SUMMARY", outputDigest: digest("s"), uncertaintyStatement: "u" }), /AI_ACCESS_NOT_FOUND/);
  const access = calls.find((c) => c.action === "ai.access_data");
  assert.equal(access.actor_context.purpose_id, purpose.purpose_id);
  assert.equal(access.actor_context.data_category, "ASSESSMENT_RESULTS");
  await assert.rejects(gov.proposeAiPurpose({ context: { ...lead, authenticated: false }, purpose: { ...purpose, purpose_id: "p2" } }), /UNAUTHENTICATED/);
});
