import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createSafeguardingAndTransportationSlice,
  SAFEGUARDING_CASE_STATUS,
} from "../../src/domain/index.mjs";

// Stage 7.7 (item 24): safeguarding concerns and case lifecycle.

async function buildSlice({ permit = () => true, dbPath = ":memory:" } = {}) {
  const decide = async ({ action, actor_context }) =>
    permit(action, actor_context?.actor_ref)
      ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` }
      : { permitted: false, decision: "DENY", reason: "denied" };
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: decide,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide });
  const offlineQueue = [];
  const slice = createSafeguardingAndTransportationSlice({
    dbPath,
    sharedServices,
    dataBoundary: platform.dataBoundary,
    offlineBridge: { async captureOfflineCommand(e) { offlineQueue.push(e); return { authoritative_acceptance: false }; } },
  });
  return { slice, offlineQueue };
}

const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", institution_id: "i1", actor_ref, actor_type: "HUMAN", ...extra });
const teacher = as("staff:teacher-1");
const lead = as("staff:dsl-1");
const deputy = as("staff:deputy-dsl");
const reviewer = as("staff:head-1");
const subject = as("staff:named-1");
const concern = {
  case_id: "case-1",
  learner_ref: "learner-1",
  category: "CONCERN_ABOUT_ADULT",
  summary: "Learner disclosed an incident during break.",
  subject_refs: ["staff:named-1"],
};

async function openCase(slice) {
  await slice.reportConcern({ context: teacher, concern });
  await slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: lead.actor_ref });
}

test("a concern opens a case the reporter cannot read afterwards", async () => {
  const { slice } = await buildSlice();
  const reported = await slice.reportConcern({ context: teacher, concern });
  assert.equal(reported.status, SAFEGUARDING_CASE_STATUS.REPORTED);
  await assert.rejects(slice.reportConcern({ context: teacher, concern }), /SAFEGUARDING_CASE_ID_CONFLICT/);
  await assert.rejects(slice.getSafeguardingCase({ context: teacher, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
});

test("a concern can be reported offline so it is never lost", async () => {
  const { slice, offlineQueue } = await buildSlice();
  await slice.reportConcern({ context: teacher, concern, mode: "OFFLINE" });
  assert.equal(offlineQueue.length, 1);
  assert.equal(offlineQueue[0].action, "safeguarding.report_concern");
  await assert.rejects(
    slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: lead.actor_ref, mode: "OFFLINE" }),
    /OFFLINE_SAFEGUARDING_DECISION_FORBIDDEN/
  );
});

test("people named in the concern can never own, join, receive or read the case", async () => {
  const { slice } = await buildSlice();
  await slice.reportConcern({ context: teacher, concern });
  await assert.rejects(slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: subject.actor_ref }), /SAFEGUARDING_CONFLICT_OF_INTEREST/);
  await assert.rejects(slice.assignCaseOwner({ context: subject, caseId: "case-1", ownerRef: lead.actor_ref }), /SAFEGUARDING_CONFLICT_OF_INTEREST/);
  await slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: lead.actor_ref });
  await assert.rejects(slice.addCaseMember({ context: lead, caseId: "case-1", memberRef: subject.actor_ref, purpose: "x" }), /SAFEGUARDING_CONFLICT_OF_INTEREST/);
  await assert.rejects(slice.escalateCase({ context: lead, caseId: "case-1", escalatedToRef: subject.actor_ref, reason: "x" }), /SAFEGUARDING_CONFLICT_OF_INTEREST/);
  await assert.rejects(slice.getSafeguardingCase({ context: subject, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
});

test("only the owner and people given access for a purpose can read; only the owner sees the reporter", async () => {
  const { slice } = await buildSlice();
  await openCase(slice);
  const ownerView = await slice.getSafeguardingCase({ context: lead, caseId: "case-1" });
  assert.equal(ownerView.reported_by, teacher.actor_ref);
  assert.equal(ownerView.status, SAFEGUARDING_CASE_STATUS.ASSIGNED);

  await assert.rejects(slice.getSafeguardingCase({ context: as("staff:other"), caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  await assert.rejects(slice.addCaseMember({ context: deputy, caseId: "case-1", memberRef: "staff:counsellor", purpose: "support" }), /SAFEGUARDING_CASE_OWNER_REQUIRED/);
  await assert.rejects(slice.addCaseMember({ context: lead, caseId: "case-1", memberRef: "staff:counsellor", purpose: " " }), /INVALID_FIELD/);
  await slice.addCaseMember({ context: lead, caseId: "case-1", memberRef: "staff:counsellor", purpose: "Learner support plan" });
  const memberView = await slice.getSafeguardingCase({ context: as("staff:counsellor"), caseId: "case-1" });
  assert.equal(memberView.reported_by, "WITHHELD");
  assert.equal(memberView.events.find((e) => e.event_type === "CONCERN_REPORTED").actor_ref, "WITHHELD");
  assert.ok(memberView.events.some((e) => e.event_type === "CASE_READ"), "reads are recorded on the case");

  const denied = await buildSlice({ permit: (action) => action !== "safeguarding.read_case" });
  await openCase(denied.slice);
  await assert.rejects(denied.slice.getSafeguardingCase({ context: lead, caseId: "case-1" }), /UEP_AUTHORIZATION_DENIED/);
});

test("handing over ownership needs a reason and is recorded", async () => {
  const { slice } = await buildSlice();
  await openCase(slice);
  await assert.rejects(slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: deputy.actor_ref }), /INVALID_FIELD: reason/);
  await slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: deputy.actor_ref, reason: "Lead on leave" });
  const view = await slice.getSafeguardingCase({ context: deputy, caseId: "case-1" });
  assert.equal(view.owner_ref, deputy.actor_ref);
  const handover = view.events.find((e) => e.event_type === "OWNER_HANDED_OVER");
  assert.deepEqual(handover.detail, { from: lead.actor_ref, reason: "Lead on leave", to: deputy.actor_ref });
  await assert.rejects(slice.startInvestigation({ context: lead, caseId: "case-1", note: "n" }), /SAFEGUARDING_CASE_OWNER_REQUIRED/);
});

test("investigation, risk assessment, referral and escalation follow the lifecycle", async () => {
  const { slice } = await buildSlice();
  await slice.reportConcern({ context: teacher, concern });
  await assert.rejects(slice.startInvestigation({ context: lead, caseId: "case-1", note: "n" }), /SAFEGUARDING_CASE_OWNER_REQUIRED/);
  await slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: lead.actor_ref });
  await slice.startInvestigation({ context: lead, caseId: "case-1", note: "Spoke with learner and form tutor." });
  const risk = await slice.recordRiskAssessment({ context: lead, caseId: "case-1", riskLabel: "INSTITUTION_SCALE:HIGH", rationale: "Ongoing contact with the adult." });
  assert.equal(risk.risk_label, "INSTITUTION_SCALE:HIGH");
  await assert.rejects(slice.recordRiskAssessment({ context: lead, caseId: "case-1", riskLabel: "HIGH", rationale: "" }), /INVALID_FIELD/);
  const ref = await slice.recordReferral({ context: lead, caseId: "case-1", agencyRef: "agency:local-authority", reason: "Allegation against an adult." });
  assert.equal(ref.status, SAFEGUARDING_CASE_STATUS.REFERRED);
  await assert.rejects(slice.escalateCase({ context: as("staff:other"), caseId: "case-1", escalatedToRef: "staff:head-1", reason: "x" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  await slice.escalateCase({ context: lead, caseId: "case-1", escalatedToRef: "staff:head-1", reason: "Needs governing body awareness." });
  const headView = await slice.getSafeguardingCase({ context: reviewer, caseId: "case-1" });
  assert.deepEqual(headView.events.filter((e) => e.event_type !== "CASE_READ").map((e) => e.event_type), [
    "CONCERN_REPORTED", "OWNER_ASSIGNED", "INVESTIGATION_STARTED", "RISK_ASSESSED", "REFERRED", "ESCALATED",
  ]);
});

test("closure needs an independent reviewer; a closed case can be reopened with a reason", async () => {
  const { slice } = await buildSlice();
  await openCase(slice);
  await slice.startInvestigation({ context: lead, caseId: "case-1", note: "Started." });
  await assert.rejects(slice.reviewCaseClosure({ context: reviewer, caseId: "case-1", approve: true, note: "ok" }), /SAFEGUARDING_CASE_TRANSITION_FORBIDDEN/);
  await slice.requestCaseClosure({ context: lead, caseId: "case-1", outcome: "Support plan in place; agency closed its enquiry." });
  await assert.rejects(slice.reviewCaseClosure({ context: lead, caseId: "case-1", approve: true, note: "ok" }), /SAFEGUARDING_INDEPENDENT_REVIEW_REQUIRED/);
  await assert.rejects(slice.reviewCaseClosure({ context: subject, caseId: "case-1", approve: true, note: "ok" }), /SAFEGUARDING_CONFLICT_OF_INTEREST/);

  // The reviewer can read the case while closure is pending only if authorized to review closures.
  const view = await slice.getSafeguardingCase({ context: reviewer, caseId: "case-1" });
  assert.equal(view.status, SAFEGUARDING_CASE_STATUS.CLOSURE_REQUESTED);
  await assert.rejects(slice.getSafeguardingCase({ context: teacher, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/, "the reporter is not a reviewer");

  const returned = await slice.reviewCaseClosure({ context: reviewer, caseId: "case-1", approve: false, note: "Confirm the agency outcome in writing." });
  assert.equal(returned.status, SAFEGUARDING_CASE_STATUS.INVESTIGATING);
  await slice.requestCaseClosure({ context: lead, caseId: "case-1", outcome: "Agency outcome confirmed in writing." });
  const closed = await slice.reviewCaseClosure({ context: reviewer, caseId: "case-1", approve: true, note: "Satisfied." });
  assert.equal(closed.status, SAFEGUARDING_CASE_STATUS.CLOSED);
  await assert.rejects(slice.recordReferral({ context: lead, caseId: "case-1", agencyRef: "a", reason: "r" }), /SAFEGUARDING_CASE_TRANSITION_FORBIDDEN/);
  await assert.rejects(slice.reopenCase({ context: lead, caseId: "case-1", reason: "" }), /INVALID_FIELD/);
  const reopened = await slice.reopenCase({ context: lead, caseId: "case-1", reason: "New disclosure." });
  assert.equal(reopened.status, SAFEGUARDING_CASE_STATUS.ASSIGNED);
});

test("an unauthorized reviewer cannot read or close a case", async () => {
  const { slice } = await buildSlice({ permit: (action, actor) => !(actor === "staff:head-1" && action === "safeguarding.review_case_closure") });
  await openCase(slice);
  await slice.requestCaseClosure({ context: lead, caseId: "case-1", outcome: "Done." });
  await assert.rejects(slice.getSafeguardingCase({ context: reviewer, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  await assert.rejects(slice.reviewCaseClosure({ context: reviewer, caseId: "case-1", approve: true, note: "ok" }), /UEP_AUTHORIZATION_DENIED/);
});

test("AI and automated actors cannot make case decisions", async () => {
  const { slice } = await buildSlice();
  await slice.reportConcern({ context: teacher, concern });
  await assert.rejects(slice.assignCaseOwner({ context: as("ai:triage", { actor_type: "AI" }), caseId: "case-1", ownerRef: lead.actor_ref }), /AI_SAFEGUARDING_DECISION_FORBIDDEN/);
  await slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: lead.actor_ref });
  await slice.requestCaseClosure({ context: lead, caseId: "case-1", outcome: "Done." });
  await assert.rejects(slice.reviewCaseClosure({ context: as("bot:reviewer"), caseId: "case-1", approve: true, note: "ok" }), /AI_SAFEGUARDING_DECISION_FORBIDDEN/);
});

test("case evidence is append-only and its hash chain detects tampering", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-sg-"));
  const dbPath = path.join(dir, "sg.sqlite");
  const { slice } = await buildSlice({ dbPath });
  await openCase(slice);
  await slice.startInvestigation({ context: lead, caseId: "case-1", note: "Started." });
  const ok = await slice.verifySafeguardingCaseEvidence({ context: lead, caseId: "case-1" });
  assert.equal(ok.intact, true);
  assert.equal(ok.events_checked, 3);

  const db = new DatabaseSync(dbPath);
  assert.throws(() => db.exec("UPDATE safeguarding_case_events SET detail_json = '{}'"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("DELETE FROM safeguarding_case_events"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("DELETE FROM safeguarding_cases"), /APPEND_ONLY_VIOLATION/);
  // Someone bypassing the triggers (for example by editing the file) is still caught.
  db.exec("DROP TRIGGER trg_safeguarding_case_events_no_update");
  db.exec(`UPDATE safeguarding_case_events SET detail_json = '{"note":"Altered."}' WHERE sequence = 3`);
  db.close();
  const broken = await slice.verifySafeguardingCaseEvidence({ context: lead, caseId: "case-1" });
  assert.equal(broken.intact, false);
  assert.equal(broken.broken_at_sequence, 3);
});
