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
} from "../../src/domain/index.mjs";

// Stage 10.4 (item 36): break-glass access to safeguarding cases.

const MIN = 60 * 1000;
// Test values only, standing in for an institution's break-glass policy.
const policy = { max_duration_ms: 30 * MIN, policy_ref: "policy:break-glass-test" };

async function buildSlice({ permit = () => true, dbPath = ":memory:", breakGlassPolicy = policy, clock = { t: Date.parse("2027-05-01T10:00:00Z") } } = {}) {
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
  const slice = createSafeguardingAndTransportationSlice({ dbPath, sharedServices, dataBoundary: platform.dataBoundary, breakGlassPolicy, now: () => clock.t });
  return { slice, clock };
}

const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", institution_id: "i1", actor_ref, actor_type: "HUMAN", ...extra });
const teacher = as("staff:teacher-1");
const lead = as("staff:dsl-1");
const deputy = as("staff:deputy-dsl");
const head = as("staff:head-1");
const nurse = as("staff:nurse-on-call");
const subject = as("staff:named-1");
const concern = { case_id: "case-1", learner_ref: "learner-1", category: "CONCERN_ABOUT_ADULT", summary: "Disclosure at break.", subject_refs: ["staff:named-1"] };
const invoke = (over = {}) => ({ context: nurse, grantId: "bg-1", caseId: "case-1", reason: "Learner collapsed; need known medical and contact risks.", emergencyRef: "incident:999", durationMs: 15 * MIN, ...over });

async function openCase(slice) {
  await slice.reportConcern({ context: teacher, concern });
  await slice.assignCaseOwner({ context: deputy, caseId: "case-1", ownerRef: lead.actor_ref });
}

test("break-glass needs an institution policy and stays within its longest allowed time", async () => {
  const none = await buildSlice({ breakGlassPolicy: null });
  await openCase(none.slice);
  await assert.rejects(none.slice.invokeBreakGlass(invoke()), /BREAK_GLASS_POLICY_MISSING/);
  const { slice } = await buildSlice();
  await openCase(slice);
  await assert.rejects(slice.invokeBreakGlass(invoke({ durationMs: 31 * MIN })), /BREAK_GLASS_DURATION_EXCEEDS_POLICY/);
  await assert.rejects(slice.invokeBreakGlass(invoke({ durationMs: 0 })), /INVALID_FIELD/);
  await assert.rejects(slice.invokeBreakGlass(invoke({ reason: " " })), /INVALID_FIELD/);
  await assert.rejects(slice.invokeBreakGlass(invoke({ emergencyRef: "" })), /INVALID_FIELD/);
});

test("break-glass is refused offline, to automated actors, to people named in the concern, to the reporter and to people already on the case", async () => {
  const { slice } = await buildSlice();
  await openCase(slice);
  await assert.rejects(slice.invokeBreakGlass(invoke({ mode: "OFFLINE" })), /OFFLINE_SAFEGUARDING_DECISION_FORBIDDEN/);
  await assert.rejects(slice.invokeBreakGlass(invoke({ context: as("ai:triage", { actor_type: "AI" }) })), /AI_SAFEGUARDING_DECISION_FORBIDDEN|HUMAN_AUTHORITY_REQUIRED/);
  await assert.rejects(slice.invokeBreakGlass(invoke({ context: subject })), /SAFEGUARDING_CONFLICT_OF_INTEREST/);
  await assert.rejects(slice.invokeBreakGlass(invoke({ context: teacher })), /BREAK_GLASS_REPORTER_FORBIDDEN/);
  await assert.rejects(slice.invokeBreakGlass(invoke({ context: lead })), /BREAK_GLASS_NOT_NEEDED/);
  const denied = await buildSlice({ permit: (action) => action !== "safeguarding.break_glass" });
  await openCase(denied.slice);
  await assert.rejects(denied.slice.invokeBreakGlass(invoke()), /UEP_AUTHORIZATION_DENIED/);
  await assert.rejects(denied.slice.getSafeguardingCase({ context: nurse, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
});

test("break-glass gives time-limited read access, and every use is on the case record", async () => {
  const { slice, clock } = await buildSlice();
  await openCase(slice);
  await assert.rejects(slice.getSafeguardingCase({ context: nurse, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  const g = await slice.invokeBreakGlass(invoke());
  assert.equal(g.review_required, true);
  assert.equal(g.expires_at, "2027-05-01T10:15:00.000Z");
  const view = await slice.getSafeguardingCase({ context: nurse, caseId: "case-1" });
  assert.equal(view.reported_by, "WITHHELD");
  clock.t += 15 * MIN;
  await assert.rejects(slice.getSafeguardingCase({ context: nurse, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  const owner = await slice.getSafeguardingCase({ context: lead, caseId: "case-1" });
  const types = owner.events.map((e) => e.event_type);
  assert.ok(types.includes("BREAK_GLASS_INVOKED"));
  const read = owner.events.find((e) => e.event_type === "CASE_READ" && e.actor_ref === nurse.actor_ref);
  assert.deepEqual(read.detail, { via_break_glass: "bg-1" });
  assert.equal((await slice.verifySafeguardingCaseEvidence({ context: lead, caseId: "case-1" })).intact, true);
});

test("the holder or the case owner can end break-glass early; nobody else can", async () => {
  const { slice } = await buildSlice();
  await openCase(slice);
  await slice.invokeBreakGlass(invoke());
  await assert.rejects(slice.endBreakGlass({ context: head, grantId: "bg-1", reason: "x" }), /BREAK_GLASS_END_FORBIDDEN/);
  await slice.endBreakGlass({ context: lead, grantId: "bg-1", reason: "Emergency handled by the lead." });
  await assert.rejects(slice.getSafeguardingCase({ context: nurse, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  await assert.rejects(slice.endBreakGlass({ context: nurse, grantId: "bg-1", reason: "again" }), /BREAK_GLASS_ALREADY_ENDED/);
});

test("every use is reviewed once by someone independent; not justified ends it at once", async () => {
  const { slice } = await buildSlice();
  await openCase(slice);
  await slice.invokeBreakGlass(invoke());
  assert.deepEqual((await slice.listBreakGlassAwaitingReview({ context: head })).map((g) => g.grant_id), ["bg-1"]);
  await assert.rejects(slice.reviewBreakGlass({ context: nurse, grantId: "bg-1", outcome: "JUSTIFIED", note: "mine" }), /BREAK_GLASS_INDEPENDENT_REVIEW_REQUIRED/);
  await assert.rejects(slice.reviewBreakGlass({ context: subject, grantId: "bg-1", outcome: "JUSTIFIED", note: "x" }), /SAFEGUARDING_CONFLICT_OF_INTEREST/);
  await assert.rejects(slice.reviewBreakGlass({ context: head, grantId: "bg-1", outcome: "MAYBE", note: "x" }), /INVALID_FIELD/);
  await slice.reviewBreakGlass({ context: head, grantId: "bg-1", outcome: "NOT_JUSTIFIED", note: "Medical record was enough; no case access needed." });
  await assert.rejects(slice.getSafeguardingCase({ context: nurse, caseId: "case-1" }), /SAFEGUARDING_CASE_ACCESS_RESTRICTED/);
  await assert.rejects(slice.reviewBreakGlass({ context: lead, grantId: "bg-1", outcome: "JUSTIFIED", note: "override" }), /BREAK_GLASS_ALREADY_REVIEWED/);
  assert.deepEqual(await slice.listBreakGlassAwaitingReview({ context: head }), []);
});

test("break-glass terms and reviews cannot be altered in storage", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bg-"));
  const dbPath = path.join(dir, "sg.db");
  const { slice } = await buildSlice({ dbPath });
  await openCase(slice);
  await slice.invokeBreakGlass(invoke());
  await slice.reviewBreakGlass({ context: head, grantId: "bg-1", outcome: "JUSTIFIED", note: "Emergency confirmed." });
  const db = new DatabaseSync(dbPath);
  for (const sql of [
    "DELETE FROM safeguarding_break_glass_grants",
    "UPDATE safeguarding_break_glass_grants SET expires_at = '2099-01-01T00:00:00.000Z'",
    "UPDATE safeguarding_break_glass_grants SET reason = 'edited'",
    "UPDATE safeguarding_break_glass_grants SET review_outcome = 'NOT_JUSTIFIED'",
  ]) assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
