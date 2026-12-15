import test from "node:test";
import assert from "node:assert/strict";
import { createDataPortabilityService, verifyPortableExport } from "../../src/domain/index.mjs";

// Item 38: data portability checked against the verification scenarios of
// UEP-ADR-016, which is PROPOSED and not approved. No conformance is claimed.

const permit = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const ctx = (institution_id, actor_ref) => ({ tenant_id: "t1", institution_id, actor_ref });
const registrar = ctx("i1", "staff:registrar");
const dpo = ctx("i1", "staff:dpo");
const receiver = ctx("i2", "staff:receiver");

function learnerRecords({ version = 2, name = "Ada", exclusions = [], extra = [] } = {}) {
  return async ({ data_categories }) => ({
    complete: true,
    contract_version: "learner-records/1.2",
    exclusions,
    records: [
      { record_ref: "profile:ada", record_class: "learner_profile", data_category: "LEARNER_RECORDS", record_owner_institution_id: "i1", subject_ref: "person:ada", version, data: { name }, provenance: { created_by: "staff:registrar", event_id: "evt-1" } },
      ...extra,
    ].filter((r) => data_categories.includes(r.data_category) || r.data_category === "SAFEGUARDING"),
  });
}

async function exportWith(source, { exportId = "x1", categories = ["LEARNER_RECORDS"] } = {}) {
  const sender = createDataPortabilityService({ sharedServices: permit, exportSources: { learner_records: source } });
  await sender.requestExport({ context: registrar, exportId, scopeKind: "SUBJECT", subjectRef: "person:ada", domains: ["learner_records"], dataCategories: categories, purpose: "Transfer to school i2.", recipientRef: "institution:i2" });
  await sender.decideExport({ context: dpo, exportId, approve: true, note: "Guardian request verified." });
  return sender.produceExport({ context: registrar, exportId });
}

function receiverService() {
  const written = [];
  const svc = createDataPortabilityService({
    sharedServices: permit,
    importTargets: { learner_records: async ({ record, receipt }) => { written.push({ record, receipt }); return { target_ref: `local:${record.record_ref}:${record.version}` }; } },
  });
  return { svc, written };
}

test("scenario 1: the package names the owning institution, contract versions, issuer and scope", async () => {
  const bundle = await exportWith(learnerRecords());
  assert.equal(bundle.records[0].record_owner_institution_id, "i1");
  assert.deepEqual(bundle.manifest.contract_versions, { "learner_records": "learner-records/1.2" });
  assert.deepEqual(bundle.manifest.issuer, { institution_id: "i1", actor_ref: "staff:registrar", approved_by: "staff:dpo" });
  assert.deepEqual(bundle.scope, { kind: "SUBJECT", subject_ref: "person:ada" });
  assert.deepEqual(bundle.data_categories, ["LEARNER_RECORDS"]);
  assert.equal(bundle.manifest.completeness, "COMPLETE");
  assert.match(bundle.manifest.note, /not proof/);
  const stripped = structuredClone(bundle);
  delete stripped.manifest.contract_versions.learner_records;
  assert.ok(verifyPortableExport(stripped).problems.includes("CONTRACT_VERSION_MISSING:learner_records"));
  // A source that cannot name its contract version stops the export.
  await assert.rejects(exportWith(async () => ({ complete: true, records: [] })), /contract_version/);
});

test("5.1: records outside the export's data categories stop the export", async () => {
  const leak = { record_ref: "case:1", record_class: "safeguarding_case", data_category: "SAFEGUARDING", record_owner_institution_id: "i1", subject_ref: "person:ada", version: 1, data: { secret: true }, provenance: {} };
  await assert.rejects(exportWith(learnerRecords({ extra: [leak] })), /EXPORT_RECORD_OUT_OF_SCOPE.*SAFEGUARDING/);
  await assert.rejects(createDataPortabilityService({ sharedServices: permit }).requestExport({ context: registrar, exportId: "x", scopeKind: "SUBJECT", subjectRef: "p", domains: ["d"], purpose: "p", recipientRef: "r" }), /dataCategories/);
});

test("scenario 2: an import with an invalid manifest is quarantined, not accepted", async () => {
  const bundle = await exportWith(learnerRecords());
  const forged = structuredClone(bundle);
  forged.manifest.record_counts.learner_records = 5;
  const { svc, written } = receiverService();
  const res = await svc.importBundle({ context: receiver, importId: "in-1", bundle: forged });
  assert.equal(res.status, "QUARANTINED");
  assert.ok(res.problems.includes("MANIFEST_COUNT_MISMATCH"));
  assert.equal(written.length, 0);
  const log = await svc.listDisclosures({ context: receiver, ref: "in-1" });
  assert.equal(log[0].event_type, "IMPORT_QUARANTINED");
  // The genuine bundle is still accepted afterwards.
  assert.equal((await svc.importBundle({ context: receiver, importId: "in-2", bundle })).status, "IMPORTED");
});

test("scenario 3: restricted data left out under a rule is declared without its content", async () => {
  const exclusion = { record_class: "safeguarding_case", count: 2, rule_ref: "rule:safeguarding-not-portable", basis: "Institution policy: safeguarding cases transfer only by direct DSL-to-DSL referral." };
  const bundle = await exportWith(learnerRecords({ exclusions: [exclusion] }));
  assert.equal(bundle.manifest.completeness, "COMPLETE_EXCEPT_DECLARED_EXCLUSIONS");
  assert.deepEqual(bundle.manifest.declared_exclusions, [{ domain_id: "learner_records", ...exclusion }]);
  assert.doesNotMatch(JSON.stringify(bundle), /secret|case:1/);
  assert.equal(verifyPortableExport(bundle).valid, true);
  await assert.rejects(exportWith(learnerRecords({ exclusions: [{ ...exclusion, basis: "" }] })), /INVALID_FIELD/);
  await assert.rejects(exportWith(learnerRecords({ exclusions: [{ ...exclusion, count: 0 }] })), /EXPORT_EXCLUSION_INVALID/);
  // An exclusion that smuggles content is malformed.
  const smuggled = structuredClone(bundle);
  smuggled.manifest.declared_exclusions[0].content = { learner: "Ada" };
  assert.ok(verifyPortableExport(smuggled).problems.includes("EXCLUSIONS_MALFORMED"));
});

test("scenario 4: the same record twice imports once; same id and version with different content is a conflict", async () => {
  const first = await exportWith(learnerRecords(), { exportId: "x1" });
  const sameAgain = await exportWith(learnerRecords(), { exportId: "x2" });
  const altered = await exportWith(learnerRecords({ name: "Eve" }), { exportId: "x3" });
  const newer = await exportWith(learnerRecords({ version: 3, name: "Ada L." }), { exportId: "x4" });
  const { svc, written } = receiverService();
  assert.equal((await svc.importBundle({ context: receiver, importId: "in-1", bundle: first })).status, "IMPORTED");
  const again = await svc.importBundle({ context: receiver, importId: "in-2", bundle: sameAgain });
  assert.equal(again.status, "IMPORTED");
  assert.equal(again.results[0].outcome, "ALREADY_PRESENT");
  const conflict = await svc.importBundle({ context: receiver, importId: "in-3", bundle: altered });
  assert.equal(conflict.status, "IMPORTED_WITH_CONFLICTS");
  assert.equal(conflict.results[0].outcome, "INTEGRITY_CONFLICT");
  assert.equal((await svc.importBundle({ context: receiver, importId: "in-4", bundle: newer })).results[0].outcome, "IMPORTED");
  assert.deepEqual(written.map((w) => [w.record.version, w.record.data.name]), [[2, "Ada"], [3, "Ada L."]]);
});

test("5.10: imported records keep their source and are not authoritative", async () => {
  const bundle = await exportWith(learnerRecords());
  const { svc, written } = receiverService();
  await svc.importBundle({ context: receiver, importId: "in-1", bundle });
  const { record, receipt } = written[0];
  assert.equal(record.record_owner_institution_id, "i1");
  assert.deepEqual(record.provenance, { created_by: "staff:registrar", event_id: "evt-1" });
  assert.equal(receipt.authoritative, false);
  assert.equal(receipt.validation_status, "VERIFIED_ON_IMPORT");
  assert.equal(receipt.source_institution_id, "i1");
  assert.equal(receipt.received_by_institution_id, "i2");
  assert.equal(receipt.contract_version, "learner-records/1.2");
});
