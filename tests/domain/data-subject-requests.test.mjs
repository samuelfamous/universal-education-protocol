import test from "node:test";
import assert from "node:assert/strict";
import { createDataSubjectRequestService } from "../../src/domain/index.mjs";

// Item 51: data subject requests (UEP-PRIVACY-001 section 11 and UEP-ADR-009
// 5.11, both proposed). No conformance is claimed.

const permit = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", institution_id: "i1", actor_ref, ...extra });
const officer = as("staff:privacy-officer");
const verifier = as("staff:registrar");
const dsl = as("staff:dsl");
const T0 = Date.parse("2027-04-01T09:00:00Z");
// Test values only, standing in for the institution's jurisdiction settings.
const rights = { i1: { accepted_request_types: ["ACCESS", "DELETION", "CORRECTION"], rights_basis_ref: "jurisdiction:test-privacy-law", response_deadline_days: 20, deadline_policy_ref: "policy:test-deadline" } };

function build({ assessors, rightsConfiguration = rights, sharedServices = permit } = {}) {
  return createDataSubjectRequestService({
    sharedServices, rightsConfiguration, now: () => T0,
    assessors: assessors ?? {
      learner_records: async () => ({ complete: true, records_found: 3, held_record_refs: ["transcript:2026"], retention_bound_record_refs: ["exam:2026"] }),
      communication: async () => ({ complete: true, records_found: 5 }),
    },
  });
}

const request = (extra = {}) => ({ request_id: "r1", request_type: "DELETION", subject_ref: "person:ada", requester_ref: "person:ada", relationship: "SELF", domains: ["learner_records", "communication"], description: "Delete my data.", ...extra });

async function verified(svc, extra = {}) {
  await svc.receiveRequest({ context: officer, request: request(extra) });
  return svc.verifyRequester({ context: verifier, requestId: "r1", verified: true, methodRef: "method:in-person-id-check", evidenceRef: "evidence:id-1", authorityEvidenceRef: extra.relationship && extra.relationship !== "SELF" ? "evidence:guardianship-1" : null, note: "Checked." });
}

test("only rights the institution configured are accepted, and a deadline comes only from its policy", async () => {
  await assert.rejects(build({ rightsConfiguration: {} }).receiveRequest({ context: officer, request: request() }), /DATA_SUBJECT_RIGHTS_NOT_CONFIGURED/);
  const svc = build();
  await assert.rejects(svc.receiveRequest({ context: officer, request: request({ request_type: "OBJECTION" }) }), /DATA_SUBJECT_RIGHT_NOT_APPLICABLE/);
  await assert.rejects(svc.receiveRequest({ context: officer, request: request({ requester_ref: "person:other" }) }), /SELF request comes from the subject/);
  await assert.rejects(svc.receiveRequest({ context: as("ai:intake", { actor_type: "AI" }), request: request() }), /HUMAN_AUTHORITY_REQUIRED/);
  const r = await svc.receiveRequest({ context: officer, request: request() });
  assert.equal(r.respond_by, "2027-04-21T09:00:00.000Z");
  assert.equal(r.deadline_policy_ref, "policy:test-deadline");
  await assert.rejects(svc.receiveRequest({ context: officer, request: request() }), /DATA_SUBJECT_REQUEST_EXISTS/);
  const noDeadline = build({ rightsConfiguration: { i1: { accepted_request_types: ["ACCESS"], rights_basis_ref: "jurisdiction:test" } } });
  assert.equal((await noDeadline.receiveRequest({ context: officer, request: request({ request_type: "ACCESS" }) })).respond_by, null);
});

test("nothing is assessed until a person verifies the requester; a parent must show authority", async () => {
  const svc = build();
  await svc.receiveRequest({ context: officer, request: request({ relationship: "PARENT_OR_GUARDIAN", requester_ref: "person:parent" }) });
  await assert.rejects(svc.assessRequest({ context: officer, requestId: "r1" }), /STEP_OUT_OF_ORDER/);
  await assert.rejects(svc.verifyRequester({ context: verifier, requestId: "r1", verified: true, methodRef: "m", evidenceRef: "e", note: "n" }), /authorityEvidenceRef/);
  await svc.verifyRequester({ context: verifier, requestId: "r1", verified: false, methodRef: "m", evidenceRef: "e", note: "Could not confirm guardianship." });
  await assert.rejects(svc.assessRequest({ context: officer, requestId: "r1" }), /VERIFICATION_FAILED/);
});

test("a domain with no assessor leaves the request undecidable", async () => {
  const svc = build({ assessors: { learner_records: async () => ({ complete: true, records_found: 1 }) } });
  await verified(svc);
  const a = await svc.assessRequest({ context: officer, requestId: "r1" });
  assert.equal(a.status, "ASSESSMENT_INCOMPLETE");
  assert.equal(a.assessment.domains.communication.reason, "NO_ASSESSOR");
  await assert.rejects(svc.decideRequest({ context: officer, requestId: "r1", decision: "GRANTED", legalBasisRef: "l", responsibleAuthorityRef: "a" }), /STEP_OUT_OF_ORDER/);
});

test("a deletion request is evaluated against legal holds and retention duties", async () => {
  const svc = build();
  await verified(svc);
  const a = await svc.assessRequest({ context: officer, requestId: "r1" });
  assert.deepEqual(a.assessment.restricted_record_refs, ["exam:2026", "transcript:2026"]);
  await assert.rejects(svc.decideRequest({ context: officer, requestId: "r1", decision: "GRANTED", legalBasisRef: "l", responsibleAuthorityRef: "a" }), /DATA_SUBJECT_DELETION_RESTRICTED: exam:2026, transcript:2026/);
  await assert.rejects(svc.decideRequest({ context: officer, requestId: "r1", decision: "PARTIALLY_GRANTED", reasons: ["Held for appeal."], legalBasisRef: "l", responsibleAuthorityRef: "a" }), /must state its limitations/);
  await assert.rejects(svc.decideRequest({ context: as("person:ada"), requestId: "r1", decision: "REFUSED", reasons: ["x"], legalBasisRef: "l", responsibleAuthorityRef: "a" }), /CONFLICT_OF_INTEREST/);
  const d = await svc.decideRequest({ context: officer, requestId: "r1", decision: "PARTIALLY_GRANTED", reasons: ["Two records are held or must be retained."], limitations: ["exam:2026 and transcript:2026 are kept."], legalBasisRef: "jurisdiction:test-privacy-law", responsibleAuthorityRef: "role:data-protection-officer" });
  assert.equal(d.status, "DECIDED");
  await assert.rejects(svc.recordCompletion({ context: officer, requestId: "r1", evidence: { learner_records: "erase:1" } }), /COMPLETION_EVIDENCE_MISSING: communication/);
  const done = await svc.recordCompletion({ context: officer, requestId: "r1", evidence: { learner_records: "erase:1", communication: "erase:2" } });
  assert.equal(done.status, "COMPLETED");
  const trail = await svc.getRequestTrail({ context: officer, requestId: "r1" });
  assert.deepEqual(trail.events.map((e) => e.event_type), ["RECEIVED", "REQUESTER_VERIFIED", "ASSESSED", "DECIDED_PARTIALLY_GRANTED", "COMPLETED"]);
  assert.equal(trail.events[3].detail.responsible_authority_ref, "role:data-protection-officer");
});

test("safeguarding information needs a separate safeguarding review, which can withhold it", async () => {
  const svc = build({ assessors: { learner_records: async () => ({ complete: true, records_found: 2, safeguarding_involved: true }), communication: async () => ({ complete: true, records_found: 0 }) } });
  await verified(svc, { request_type: "ACCESS" });
  await svc.assessRequest({ context: officer, requestId: "r1" });
  await assert.rejects(svc.decideRequest({ context: officer, requestId: "r1", decision: "GRANTED", legalBasisRef: "l", responsibleAuthorityRef: "a" }), /SAFEGUARDING_REVIEW_REQUIRED/);
  await svc.recordSafeguardingReview({ context: dsl, requestId: "r1", outcome: "WITHHOLD_SAFEGUARDING_INFORMATION", note: "Disclosure would put the learner at risk." });
  await assert.rejects(svc.decideRequest({ context: officer, requestId: "r1", decision: "GRANTED", legalBasisRef: "l", responsibleAuthorityRef: "a" }), /SAFEGUARDING_WITHHOLDING/);
  const d = await svc.decideRequest({ context: officer, requestId: "r1", decision: "PARTIALLY_GRANTED", reasons: ["Safeguarding exemption."], limitations: ["Safeguarding records withheld."], legalBasisRef: "l", responsibleAuthorityRef: "a" });
  assert.equal(d.decision.decision, "PARTIALLY_GRANTED");
});

test("authorization fails closed, and two people deciding at once cannot both record a decision", async () => {
  const denied = build({ sharedServices: { authorization: { async authorizeOperation() { return { permitted: false }; } } } });
  await assert.rejects(denied.receiveRequest({ context: officer, request: request() }), /UEP_AUTHORIZATION_DENIED/);
  await assert.rejects(build({ sharedServices: null }).receiveRequest({ context: officer, request: request() }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
  const svc = build({ assessors: { learner_records: async () => ({ complete: true, records_found: 1 }), communication: async () => ({ complete: true, records_found: 1 }) } });
  await verified(svc, { request_type: "ACCESS" });
  await svc.assessRequest({ context: officer, requestId: "r1" });
  const r = await Promise.allSettled([
    svc.decideRequest({ context: officer, requestId: "r1", decision: "GRANTED", legalBasisRef: "l", responsibleAuthorityRef: "a" }),
    svc.decideRequest({ context: as("staff:head"), requestId: "r1", decision: "REFUSED", reasons: ["x"], legalBasisRef: "l", responsibleAuthorityRef: "a" }),
  ]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.match(r.find((x) => x.status === "rejected").reason.message, /CONCURRENT_CHANGE/);
});
