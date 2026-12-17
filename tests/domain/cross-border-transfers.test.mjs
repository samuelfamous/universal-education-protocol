import test from "node:test";
import assert from "node:assert/strict";
import { createCrossBorderTransferControls, createDataPortabilityService, TRANSFER_DECISION } from "../../src/domain/index.mjs";

// Item 52: cross-border transfer controls (UEP-PRIVACY-001 section 12 and
// UEP-ADR-009 5.14, both proposed). No conformance is claimed.

const permit = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const as = (actor_ref, institution_id = "i1") => ({ tenant_id: "t1", institution_id, actor_ref });
const counsel = as("staff:legal-counsel");
const dpo = as("staff:dpo");
const T0 = Date.parse("2027-02-01T00:00:00Z");
// Test jurisdictions and references only. Real ones come from each institution's records.
const jurisdictions = { i1: "jurisdiction:test-a", i2: "jurisdiction:test-b", i3: "jurisdiction:test-a" };
const authority = (extra = {}) => ({
  authority_id: "ta-1", source_jurisdiction: "jurisdiction:test-a", destination_jurisdiction: "jurisdiction:test-b",
  data_categories: ["LEARNER_RECORDS"], recipients: ["institution:i2"], purposes: ["purpose:learner-transfer"],
  mechanism_ref: "agreement:test-transfer-agreement", legal_basis_ref: "basis:test", valid_until: "2027-12-31T00:00:00Z", ...extra,
});
const transfer = (extra = {}) => ({ source_institution_id: "i1", destination_jurisdiction: "jurisdiction:test-b", recipient_ref: "institution:i2", purpose: "purpose:learner-transfer", data_categories: ["LEARNER_RECORDS"], ...extra });

function controls(clock = { t: T0 }) {
  return { xb: createCrossBorderTransferControls({ sharedServices: permit, institutionJurisdictions: jurisdictions, now: () => clock.t }), clock };
}

test("a cross-border transfer is refused when no transfer authority is approved", async () => {
  const { xb } = controls();
  const r = await xb.assessTransfer({ context: dpo, transfer: transfer() });
  assert.equal(r.decision, TRANSFER_DECISION.REFUSED);
  assert.deepEqual(r.reasons, ["NO_TRANSFER_AUTHORITY:LEARNER_RECORDS"]);
  await xb.proposeTransferAuthority({ context: counsel, authority: authority() });
  assert.equal((await xb.assessTransfer({ context: dpo, transfer: transfer() })).decision, TRANSFER_DECISION.REFUSED, "a proposed authority is not enough");
  await assert.rejects(xb.decideTransferRule({ context: counsel, ruleId: "ta-1", approve: true, note: "mine" }), /INDEPENDENT_APPROVAL_REQUIRED/);
  await assert.rejects(xb.decideTransferRule({ context: { ...dpo, actor_ref: "ai:legal", actor_type: "AI" }, ruleId: "ta-1", approve: true, note: "x" }), /HUMAN_AUTHORITY_REQUIRED/);
  await xb.decideTransferRule({ context: dpo, ruleId: "ta-1", approve: true, note: "Agreement signed." });
  const ok = await xb.assessTransfer({ context: dpo, transfer: transfer() });
  assert.deepEqual([ok.decision, ok.authority_ids], [TRANSFER_DECISION.PERMITTED, ["ta-1"]]);
});

test("the authority must cover every category, the recipient and the purpose, and must not be expired or revoked", async () => {
  const { xb, clock } = controls();
  await xb.proposeTransferAuthority({ context: counsel, authority: authority() });
  await xb.decideTransferRule({ context: dpo, ruleId: "ta-1", approve: true, note: "ok" });
  assert.deepEqual((await xb.assessTransfer({ context: dpo, transfer: transfer({ data_categories: ["LEARNER_RECORDS", "HEALTH"] }) })).reasons, ["NO_TRANSFER_AUTHORITY:HEALTH"]);
  assert.equal((await xb.assessTransfer({ context: dpo, transfer: transfer({ recipient_ref: "vendor:analytics" }) })).decision, TRANSFER_DECISION.REFUSED);
  assert.equal((await xb.assessTransfer({ context: dpo, transfer: transfer({ purpose: "purpose:marketing" }) })).decision, TRANSFER_DECISION.REFUSED);
  assert.equal((await xb.assessTransfer({ context: dpo, transfer: transfer({ destination_jurisdiction: "jurisdiction:test-c" }) })).decision, TRANSFER_DECISION.REFUSED);
  clock.t = Date.parse("2028-01-01T00:00:00Z");
  assert.equal((await xb.assessTransfer({ context: dpo, transfer: transfer() })).decision, TRANSFER_DECISION.REFUSED, "expired");
  clock.t = T0;
  await xb.revokeTransferRule({ context: dpo, ruleId: "ta-1", reason: "Agreement terminated." });
  assert.equal((await xb.assessTransfer({ context: dpo, transfer: transfer() })).decision, TRANSFER_DECISION.REFUSED, "revoked");
  await assert.rejects(xb.proposeTransferAuthority({ context: counsel, authority: authority({ authority_id: "ta-2", recipients: ["*"] }) }), /TOO_BROAD/);
  await assert.rejects(xb.proposeTransferAuthority({ context: counsel, authority: authority({ authority_id: "ta-3", valid_until: "" }) }), /valid_until/);
});

test("a residency rule keeps a category in place even with an authority; unknown jurisdictions are refused", async () => {
  const { xb } = controls();
  await xb.proposeTransferAuthority({ context: counsel, authority: authority({ data_categories: ["LEARNER_RECORDS", "HEALTH"] }) });
  await xb.decideTransferRule({ context: dpo, ruleId: "ta-1", approve: true, note: "ok" });
  await xb.proposeResidencyRule({ context: counsel, rule: { rule_id: "res-1", jurisdiction: "jurisdiction:test-a", data_categories: ["HEALTH"], basis_ref: "basis:test-residency" } });
  await xb.decideTransferRule({ context: dpo, ruleId: "res-1", approve: true, note: "ok" });
  const r = await xb.assessTransfer({ context: dpo, transfer: transfer({ data_categories: ["HEALTH"] }) });
  assert.deepEqual([r.decision, r.reasons], [TRANSFER_DECISION.REFUSED, ["RESIDENCY_REQUIRED:HEALTH:res-1"]]);
  assert.deepEqual((await xb.assessTransfer({ context: dpo, transfer: transfer({ source_institution_id: "i9" }) })).reasons, ["SOURCE_JURISDICTION_UNKNOWN"]);
  assert.deepEqual((await xb.assessTransfer({ context: dpo, transfer: transfer({ destination_jurisdiction: "" }) })).reasons, ["DESTINATION_JURISDICTION_UNKNOWN"]);
  assert.equal((await xb.assessTransfer({ context: dpo, transfer: transfer({ destination_jurisdiction: "jurisdiction:test-a", data_categories: ["HEALTH"] }) })).decision, TRANSFER_DECISION.NOT_CROSS_BORDER);
});

test("with transfer controls configured, an export to another jurisdiction is produced only under an approved authority", async () => {
  const { xb } = controls();
  const source = async () => ({ complete: true, contract_version: "v1", records: [] });
  const dp = createDataPortabilityService({ sharedServices: permit, exportSources: { learner_records: source }, transferControls: xb });
  const req = (id, extra = {}) => dp.requestExport({ context: as("staff:registrar"), exportId: id, scopeKind: "SUBJECT", subjectRef: "person:ada", domains: ["learner_records"], dataCategories: ["LEARNER_RECORDS"], purpose: "purpose:learner-transfer", recipientRef: "institution:i2", recipientJurisdiction: "jurisdiction:test-b", ...extra });
  await assert.rejects(req("x0", { recipientJurisdiction: null }), /recipientJurisdiction/);
  await req("x1");
  await dp.decideExport({ context: dpo, exportId: "x1", approve: true, note: "ok" });
  await assert.rejects(dp.produceExport({ context: as("staff:registrar"), exportId: "x1" }), /EXPORT_TRANSFER_NOT_AUTHORIZED: NO_TRANSFER_AUTHORITY:LEARNER_RECORDS/);
  await xb.proposeTransferAuthority({ context: counsel, authority: authority() });
  await xb.decideTransferRule({ context: dpo, ruleId: "ta-1", approve: true, note: "ok" });
  const bundle = await dp.produceExport({ context: as("staff:registrar"), exportId: "x1" });
  assert.ok(bundle.bundle_digest);
  const events = (await dp.listDisclosures({ context: dpo, exportId: "x1" })).map((d) => `${d.event_type}:${d.detail?.decision ?? ""}`);
  assert.ok(events.includes("EXPORT_TRANSFER_ASSESSED:REFUSED") && events.includes("EXPORT_TRANSFER_ASSESSED:PERMITTED"), events.join(" "));
});
