import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createSecurityIncidentManagement } from "../../src/security/security-incident-management.mjs";

// Item 43: security incident lifecycle (OMNIED-ARCH-SECOPS-001, proposed).

const permit = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", actor_ref, ...extra });
const detector = as("system:anomaly-detector", { actor_type: "SYSTEM" });
const teacher = as("staff:teacher");
const triager = as("staff:security-triage");
const owner = as("staff:security-lead");
const investigator = as("staff:investigator");
const reviewer = as("staff:dpo");
const outsider = as("staff:other");
// Test values only, standing in for the institution's severity classes.
const taxonomy = ["SEV_TEST_LOW", "SEV_TEST_HIGH"];
const sha = (s) => `sha256:${createHash("sha256").update(s).digest("hex")}`;
const classification = { severity: "SEV_TEST_HIGH", category: "UNAUTHORIZED_ACCESS", scope: "One institution", confidence: "MEDIUM", affected_assets: ["learner_records"], affected_institutions: ["i1"], personal_data_involved: true, learner_safety_at_risk: false, compromise_ongoing: true };

async function assigned(svc, id = "inc-1") {
  await svc.reportIncident({ context: teacher, incidentId: id, title: "Unusual record access", description: "Many transcripts opened at night." });
  await svc.transitionIncident({ context: triager, incidentId: id, toStatus: "TRIAGE", note: "Credible; checking logs." });
  await svc.classifyIncident({ context: triager, incidentId: id, classification });
  await svc.assignIncident({ context: triager, incidentId: id, ownerRef: owner.actor_ref });
}

async function toResolved(svc, id = "inc-1") {
  await svc.transitionIncident({ context: owner, incidentId: id, toStatus: "INVESTIGATING", note: "Collecting evidence." });
  await svc.transitionIncident({ context: owner, incidentId: id, toStatus: "CONTAINMENT_IN_PROGRESS", note: "Containing." });
  await svc.recordContainmentAction({ context: owner, incidentId: id, action: { action_id: "c1", control: "SUSPEND_ACCOUNTS", scope: ["account:x"], justification: "Account used at night.", affects_safeguarding: false, authority_ref: "policy:secops" } });
  for (const s of ["CONTAINED", "RECOVERY_IN_PROGRESS", "MONITORING", "RESOLVED"]) await svc.transitionIncident({ context: owner, incidentId: id, toStatus: s, note: s });
}

test("a report confirms nothing; triage, classification with the institution's severity classes, and assignment come first", async () => {
  const svc = createSecurityIncidentManagement({ sharedServices: permit, severityTaxonomy: taxonomy });
  const r = await svc.reportIncident({ context: detector, incidentId: "inc-1", title: "Anomaly", description: "Spike in failed logins." });
  assert.equal(r.confirmed, false);
  await assert.rejects(svc.classifyIncident({ context: triager, incidentId: "inc-1", classification }), /classify after triage/);
  await assert.rejects(svc.transitionIncident({ context: triager, incidentId: "inc-1", toStatus: "RESOLVED", note: "x" }), /TRANSITION_FORBIDDEN/);
  await assert.rejects(svc.transitionIncident({ context: detector, incidentId: "inc-1", toStatus: "TRIAGE", note: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
  await svc.transitionIncident({ context: triager, incidentId: "inc-1", toStatus: "TRIAGE", note: "Looking." });
  await assert.rejects(svc.classifyIncident({ context: triager, incidentId: "inc-1", classification: { ...classification, severity: "CRITICAL" } }), /institution's classes/);
  await assert.rejects(svc.classifyIncident({ context: triager, incidentId: "inc-1", classification: { ...classification, learner_safety_at_risk: undefined } }), /INVALID_FIELD/);
  const none = createSecurityIncidentManagement({ sharedServices: permit });
  await none.reportIncident({ context: teacher, incidentId: "x", title: "t", description: "d" });
  await none.transitionIncident({ context: triager, incidentId: "x", toStatus: "TRIAGE", note: "n" });
  await assert.rejects(none.classifyIncident({ context: triager, incidentId: "x", classification }), /INCIDENT_SEVERITY_TAXONOMY_MISSING/);
  await svc.classifyIncident({ context: triager, incidentId: "inc-1", classification });
  await assert.rejects(svc.assignIncident({ context: triager, incidentId: "inc-1", ownerRef: "ai:helper" }), /HUMAN_AUTHORITY_REQUIRED/);
  assert.equal((await svc.assignIncident({ context: triager, incidentId: "inc-1", ownerRef: owner.actor_ref })).status, "ASSIGNED");
});

test("once assigned, only the owner and the investigators they add can read or act; the reporter is withheld", async () => {
  const svc = createSecurityIncidentManagement({ sharedServices: permit, severityTaxonomy: taxonomy });
  await assigned(svc);
  await assert.rejects(svc.getIncident({ context: outsider, incidentId: "inc-1" }), /SECURITY_INCIDENT_ACCESS_RESTRICTED/);
  await assert.rejects(svc.getIncident({ context: triager, incidentId: "inc-1" }), /SECURITY_INCIDENT_ACCESS_RESTRICTED/);
  await assert.rejects(svc.addInvestigator({ context: triager, incidentId: "inc-1", investigatorRef: investigator.actor_ref, scope: "logs" }), /OWNER_REQUIRED/);
  await svc.addInvestigator({ context: owner, incidentId: "inc-1", investigatorRef: investigator.actor_ref, scope: "Access logs for 1-3 Feb only." });
  const seen = await svc.getIncident({ context: investigator, incidentId: "inc-1" });
  assert.equal(seen.reported_by, "WITHHELD");
  assert.equal(seen.entries[0].actor_ref, "WITHHELD");
  assert.equal((await svc.getIncident({ context: owner, incidentId: "inc-1" })).reported_by, "staff:teacher");
  await svc.reportIncident({ context: teacher, incidentId: "inc-anon", title: "t", description: "d", anonymous: true });
  assert.equal((await svc.getIncident({ context: triager, incidentId: "inc-anon" })).reported_by, "ANONYMOUS");
});

test("evidence keeps its source, digest and limits in a tamper-evident chain", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sec-"));
  const dbPath = path.join(dir, "sec.db");
  const svc = createSecurityIncidentManagement({ dbPath, sharedServices: permit, severityTaxonomy: taxonomy });
  await assigned(svc);
  const ev = { evidence_ref: "ev-1", source: "access-log", collected_at: "2027-02-03T09:00:00Z", event_time: "2027-02-02T23:10:00Z", digest: sha("log"), known_limitations: "Shared staff room device; attribution unconfirmed." };
  await assert.rejects(svc.addEvidence({ context: owner, incidentId: "inc-1", evidence: { ...ev, digest: "abc" } }), /INVALID_FIELD/);
  await assert.rejects(svc.addEvidence({ context: owner, incidentId: "inc-1", evidence: { ...ev, known_limitations: "" } }), /INVALID_FIELD/);
  await svc.addEvidence({ context: owner, incidentId: "inc-1", evidence: ev });
  assert.equal((await svc.verifyIncidentEvidence({ context: owner, incidentId: "inc-1" })).intact, true);
  svc.close();
  const db = new DatabaseSync(dbPath);
  for (const sql of ["UPDATE sec_incident_entries SET detail_json = '{}'", "DELETE FROM sec_incident_entries", "DELETE FROM sec_incidents"]) assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  db.exec("DROP TRIGGER trg_sec_entries_immutable");
  db.exec("UPDATE sec_incident_entries SET detail_json = '{\"description\":\"nothing\"}' WHERE sequence = 1");
  db.close();
  const again = createSecurityIncidentManagement({ dbPath, sharedServices: permit, severityTaxonomy: taxonomy });
  const v = await again.verifyIncidentEvidence({ context: owner, incidentId: "inc-1" });
  assert.equal(v.intact, false);
  assert.equal(v.broken_at_sequence, 1);
  again.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("containment names its control and scope, cannot drop safeguarding without a fallback, and emergency actions get an independent review", async () => {
  const svc = createSecurityIncidentManagement({ sharedServices: permit, severityTaxonomy: taxonomy });
  await assigned(svc);
  const act = { action_id: "c1", control: "ISOLATE_SERVICES", scope: ["service:terminal-gateway"], justification: "Gateway compromised.", affects_safeguarding: true, authority_ref: "policy:secops", emergency: true };
  await assert.rejects(svc.recordContainmentAction({ context: owner, incidentId: "inc-1", action: { ...act, emergency: false } }), /TRANSITION_FORBIDDEN/);
  await assert.rejects(svc.recordContainmentAction({ context: owner, incidentId: "inc-1", action: act }), /safeguarding_fallback_ref/);
  await assert.rejects(svc.recordContainmentAction({ context: owner, incidentId: "inc-1", action: { ...act, control: "SHUT_EVERYTHING" } }), /INVALID_FIELD/);
  await assert.rejects(svc.recordContainmentAction({ context: owner, incidentId: "inc-1", action: { ...act, scope: [] } }), /scope/);
  const done = await svc.recordContainmentAction({ context: owner, incidentId: "inc-1", action: { ...act, safeguarding_fallback_ref: "fallback:paper-alert-cards-and-radio" } });
  assert.equal(done.review_required, true);
  await assert.rejects(svc.reviewEmergencyContainment({ context: owner, incidentId: "inc-1", actionId: "c1", upheld: true, note: "mine" }), /INDEPENDENCE_REQUIRED/);
  await svc.addInvestigator({ context: owner, incidentId: "inc-1", investigatorRef: reviewer.actor_ref, scope: "Review emergency action" });
  await svc.reviewEmergencyContainment({ context: reviewer, incidentId: "inc-1", actionId: "c1", upheld: true, note: "Proportionate; fallback confirmed in place." });
  await assert.rejects(svc.reviewEmergencyContainment({ context: reviewer, incidentId: "inc-1", actionId: "c1", upheld: true, note: "again" }), /ALREADY_REVIEWED/);
});

test("nothing closes itself: closure needs resolution, criteria, corrective actions and a review by someone other than the owner", async () => {
  const svc = createSecurityIncidentManagement({ sharedServices: permit, severityTaxonomy: taxonomy });
  await assigned(svc);
  const review = { reviewer_ref: reviewer.actor_ref, corrective_actions: ["Enforce step-up for bulk transcript reads"], risk_and_recovery_plan_updates: "Threat TH-02 residual updated." };
  await assert.rejects(svc.closeIncident({ context: reviewer, incidentId: "inc-1", closureCriteria: "c", postIncidentReview: review }), /SECURITY_INCIDENT_NOT_RESOLVED/);
  assert.equal((await svc.getPublicAssurance({ context: outsider, incidentId: "inc-1" })).assurance, "ASSESSMENT_INCOMPLETE");
  await toResolved(svc);
  await assert.rejects(svc.closeIncident({ context: detector, incidentId: "inc-1", closureCriteria: "monitor quiet", postIncidentReview: { ...review, reviewer_ref: detector.actor_ref } }), /HUMAN_AUTHORITY_REQUIRED/);
  await assert.rejects(svc.closeIncident({ context: owner, incidentId: "inc-1", closureCriteria: "c", postIncidentReview: { ...review, reviewer_ref: owner.actor_ref } }), /INDEPENDENCE_REQUIRED/);
  await assert.rejects(svc.closeIncident({ context: reviewer, incidentId: "inc-1", closureCriteria: "c", postIncidentReview: { ...review, corrective_actions: [] } }), /no_action_reason/);
  await assert.rejects(svc.closeIncident({ context: reviewer, incidentId: "inc-1", closureCriteria: "", postIncidentReview: review }), /INVALID_FIELD/);
  const closed = await svc.closeIncident({ context: reviewer, incidentId: "inc-1", closureCriteria: "Account rotated, no further access in monitoring.", postIncidentReview: review });
  assert.equal(closed.status, "CLOSED");
  assert.equal((await svc.getPublicAssurance({ context: outsider, incidentId: "inc-1" })).may_describe_as_resolved, true);
  await assert.rejects(svc.addEvidence({ context: owner, incidentId: "inc-1", evidence: { evidence_ref: "late", source: "s", collected_at: "t", digest: sha("x"), known_limitations: "n" } }), /SECURITY_INCIDENT_CLOSED/);
  assert.equal((await svc.reopenIncident({ context: owner, incidentId: "inc-1", reason: "Same account seen again." })).status, "REOPENED");
});

test("closure waits for every emergency review, and notifications need their authority and content digest", async () => {
  const svc = createSecurityIncidentManagement({ sharedServices: permit, severityTaxonomy: taxonomy });
  await svc.reportIncident({ context: teacher, incidentId: "inc-2", title: "t", description: "d" });
  await assert.rejects(svc.recordNotification({ context: owner, incidentId: "inc-2", notification: {} }), /SECURITY_INCIDENT_NOT_ASSESSED/);
  await svc.transitionIncident({ context: triager, incidentId: "inc-2", toStatus: "TRIAGE", note: "n" });
  await svc.recordContainmentAction({ context: triager, incidentId: "inc-2", action: { action_id: "e1", control: "SUSPEND_EXPORTS", scope: ["institution:i1"], justification: "Possible exfiltration.", affects_safeguarding: false, authority_ref: "policy:pre-approved-emergency", emergency: true } });
  await svc.classifyIncident({ context: triager, incidentId: "inc-2", classification });
  await svc.assignIncident({ context: triager, incidentId: "inc-2", ownerRef: owner.actor_ref });
  const n = { authority_ref: "decision:dpo-2027-02", recipient: "regulator:example", channel: "secure-portal", sent_at: "2027-02-05T10:00:00Z", content_digest: sha("notice v1") };
  await assert.rejects(svc.recordNotification({ context: owner, incidentId: "inc-2", notification: { ...n, authority_ref: "" } }), /INVALID_FIELD/);
  await assert.rejects(svc.recordNotification({ context: owner, incidentId: "inc-2", notification: { ...n, content_digest: "v1" } }), /INVALID_FIELD/);
  await svc.recordNotification({ context: owner, incidentId: "inc-2", notification: n });
  await toResolved(svc, "inc-2");
  const review = { reviewer_ref: reviewer.actor_ref, corrective_actions: [], no_action_reason: "False positive confirmed." };
  await assert.rejects(svc.closeIncident({ context: reviewer, incidentId: "inc-2", closureCriteria: "c", postIncidentReview: review }), /SECURITY_EMERGENCY_REVIEW_PENDING: e1/);
});
