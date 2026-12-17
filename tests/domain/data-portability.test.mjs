import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { createDataPortabilityService, verifyPortableExport } from "../../src/domain/index.mjs";

// Stage 9.4 (item 35): controlled, complete and verifiable exports, and
// validated imports that keep ownership and provenance.

const pdf = Buffer.from("%PDF transcript bytes");
const sha = (b) => `sha256:${createHash("sha256").update(b).digest("hex")}`;

function sources({ incomplete = false, foreignOwner = false, dangling = false, badAttachment = false } = {}) {
  return {
    learner_records: async ({ scope_kind, subject_ref }) => {
      const all = [
        { record_ref: "profile:ada", record_class: "learner_profile", data_category: "LEARNER_RECORDS", record_owner_institution_id: foreignOwner ? "i9" : "i1", subject_ref: "person:ada", version: 3,
          data: { display_name: "Ada" }, provenance: { created_by: "staff:registrar", source: "migration:sis-2027" },
          relationships: [{ type: "ENROLLED_IN", target_domain_id: "learning", target_ref: "class:7A", external: true }] },
        { record_ref: "transcript:ada", record_class: "transcript", data_category: "ACADEMIC_RECORDS", record_owner_institution_id: "i1", subject_ref: "person:ada", version: 1,
          data: { entries: 4 }, provenance: { approved_by: "staff:head" },
          relationships: [{ type: "DESCRIBES", target_ref: dangling ? "profile:nobody" : "profile:ada" }],
          attachments: [{ attachment_ref: "att:transcript-pdf", media_type: "application/pdf", sha256: badAttachment ? sha(Buffer.from("other")) : sha(pdf) }] },
        { record_ref: "profile:ben", record_class: "learner_profile", data_category: "LEARNER_RECORDS", record_owner_institution_id: "i1", subject_ref: "person:ben", version: 1, data: { display_name: "Ben" }, provenance: { created_by: "staff:registrar" } },
      ];
      return { complete: !incomplete, contract_version: "learner-records/1.2", records: scope_kind === "SUBJECT" ? all.filter((r) => r.subject_ref === subject_ref) : all };
    },
  };
}

function build({ permit = () => true, src = sources(), reader = async () => pdf, targets, dbPath = ":memory:" } = {}) {
  const imported = [];
  const importTargets = targets ?? {
    learner_records: async ({ record, receipt }) => {
      imported.push({ record, receipt });
      return { target_ref: `imp:${record.record_ref}` };
    },
  };
  const sharedServices = { authorization: { async authorizeOperation(req) { return permit(req) ? { permitted: true } : { permitted: false, reason: "denied" }; } } };
  return { svc: createDataPortabilityService({ dbPath, sharedServices, exportSources: src, attachmentReader: reader, importTargets, now: () => Date.parse("2027-04-01T10:00:00Z") }), imported };
}

const registrar = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:registrar" };
const dpo = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:data-protection-officer" };
const receiver = { tenant_id: "t1", institution_id: "i2", actor_ref: "staff:new-school-registrar" };
const bot = { ...registrar, actor_ref: "bot:exporter", actor_type: "BOT" };

async function approvedExport(svc, over = {}) {
  const req = { context: registrar, exportId: "x1", scopeKind: "SUBJECT", subjectRef: "person:ada", domains: ["learner_records"], dataCategories: ["LEARNER_RECORDS", "ACADEMIC_RECORDS"], purpose: "Learner transferring schools.", recipientRef: "institution:i2", ...over };
  await svc.requestExport(req);
  await svc.decideExport({ context: dpo, exportId: req.exportId, approve: true, note: "Transfer request verified with guardian." });
}

test("exports are requested for a purpose and recipient, and approved by a second person before anything is read", async () => {
  const { svc } = build();
  const base = { context: registrar, exportId: "x1", scopeKind: "INSTITUTION", domains: ["learner_records"], dataCategories: ["LEARNER_RECORDS"], purpose: "Platform exit.", recipientRef: "vendor:next" };
  await assert.rejects(svc.requestExport({ ...base, domains: [] }), /no export-everything option/);
  await assert.rejects(svc.requestExport({ ...base, purpose: "" }), /INVALID_FIELD/);
  await assert.rejects(svc.requestExport({ ...base, scopeKind: "SUBJECT" }), /INVALID_FIELD/);
  await assert.rejects(svc.requestExport({ ...base, context: bot }), /HUMAN_AUTHORITY_REQUIRED/);
  await svc.requestExport(base);
  await assert.rejects(svc.produceExport({ context: registrar, exportId: "x1" }), /EXPORT_NOT_APPROVED/);
  await assert.rejects(svc.decideExport({ context: registrar, exportId: "x1", approve: true, note: "mine" }), /EXPORT_INDEPENDENT_APPROVAL_REQUIRED/);
  await svc.decideExport({ context: dpo, exportId: "x1", approve: false, note: "No contract yet." });
  await assert.rejects(svc.produceExport({ context: registrar, exportId: "x1" }), /EXPORT_NOT_APPROVED/);
});

test("a bundle keeps ownership, versions, provenance, relationships and attachments, and verifies on its own", async () => {
  const { svc } = build();
  await approvedExport(svc);
  const bundle = await svc.produceExport({ context: registrar, exportId: "x1" });
  assert.equal(bundle.format, "omnied.portable-export");
  assert.deepEqual(bundle.manifest.record_counts, { learner_records: 2 });
  assert.deepEqual(bundle.records.map((r) => r.record_ref), ["profile:ada", "transcript:ada"]);
  const t = bundle.records.find((r) => r.record_ref === "transcript:ada");
  assert.equal(t.record_owner_institution_id, "i1");
  assert.equal(t.version, 1);
  assert.deepEqual(t.provenance, { approved_by: "staff:head" });
  assert.equal(t.relationships[0].target_ref, "profile:ada");
  assert.equal(Buffer.from(t.attachments[0].content_base64, "base64").toString(), pdf.toString());
  assert.equal(verifyPortableExport(bundle).valid, true);
  await assert.rejects(svc.produceExport({ context: registrar, exportId: "x1" }), /EXPORT_NOT_APPROVED/);

  // Any change after export is detected.
  const tampered = structuredClone(bundle);
  tampered.records[0].data.display_name = "Eve";
  assert.ok(verifyPortableExport(tampered).problems.some((p) => p.startsWith("RECORD_DIGEST_MISMATCH")));
  const dropped = structuredClone(bundle);
  dropped.records.pop();
  const res = verifyPortableExport(dropped);
  assert.ok(res.problems.includes("MANIFEST_COUNT_MISMATCH") && res.problems.includes("BUNDLE_DIGEST_MISMATCH"));
  const swapped = structuredClone(bundle);
  swapped.records[1].attachments[0].content_base64 = Buffer.from("forged").toString("base64");
  assert.ok(verifyPortableExport(swapped).problems.some((p) => p.startsWith("ATTACHMENT_MISMATCH")));
});

test("an export is all or nothing", async () => {
  const cases = [
    [{ src: sources({ incomplete: true }) }, /EXPORT_INCOMPLETE/],
    [{ src: sources({ foreignOwner: true }) }, /EXPORT_RECORD_OUT_OF_SCOPE/],
    [{ src: sources({ dangling: true }) }, /RELATIONSHIP_DANGLING/],
    [{ src: sources({ badAttachment: true }) }, /EXPORT_ATTACHMENT_INTEGRITY_FAILED/],
    [{ reader: null }, /EXPORT_ATTACHMENT_READER_UNAVAILABLE/],
    [{ src: {} }, /EXPORT_SOURCE_UNAVAILABLE/],
  ];
  for (const [opts, re] of cases) {
    const { svc } = build(opts);
    await approvedExport(svc);
    await assert.rejects(svc.produceExport({ context: registrar, exportId: "x1" }), re);
    const log = (await svc.listDisclosures({ context: dpo, ref: "x1" })).map((d) => d.event_type);
    assert.deepEqual(log, ["EXPORT_REQUESTED", "EXPORT_APPROVED"], String(re));
  }
});

test("imports are validated first, keep the original owner and provenance, and run once", async () => {
  const sender = build();
  await approvedExport(sender.svc);
  const bundle = await sender.svc.produceExport({ context: registrar, exportId: "x1" });

  const { svc, imported } = build();
  const tampered = structuredClone(bundle);
  tampered.records[0].record_owner_institution_id = "i2";
  assert.equal((await svc.validateImport({ context: receiver, bundle: tampered })).valid, false);
  const quarantined = await svc.importBundle({ context: receiver, importId: "in-0", bundle: tampered });
  assert.equal(quarantined.status, "QUARANTINED");
  assert.equal(imported.length, 0);
  const noTarget = build({ targets: {} });
  assert.ok((await noTarget.svc.validateImport({ context: receiver, bundle })).problems.includes("IMPORT_TARGET_UNAVAILABLE:learner_records"));
  await assert.rejects(svc.importBundle({ context: { ...receiver, actor_type: "SERVICE" }, importId: "in-1", bundle }), /HUMAN_AUTHORITY_REQUIRED/);

  const res = await svc.importBundle({ context: receiver, importId: "in-1", bundle });
  assert.equal(res.status, "IMPORTED");
  assert.equal(imported.length, 2);
  for (const { record, receipt } of imported) {
    assert.equal(record.record_owner_institution_id, "i1");
    assert.equal(receipt.received_by_institution_id, "i2");
    assert.equal(receipt.source_institution_id, "i1");
    assert.equal(receipt.bundle_digest, bundle.bundle_digest);
  }
  await assert.rejects(svc.importBundle({ context: receiver, importId: "in-2", bundle }), /IMPORT_ALREADY_DONE/);
  const log = await svc.listDisclosures({ context: receiver });
  assert.equal(log.at(-1).event_type, "IMPORT_RECEIVED");
});

test("a failed record import is reported and not retried", async () => {
  const sender = build();
  await approvedExport(sender.svc);
  const bundle = await sender.svc.produceExport({ context: registrar, exportId: "x1" });
  let calls = 0;
  const { svc } = build({ targets: { learner_records: async ({ record }) => { calls += 1; if (record.record_ref === "transcript:ada") throw new Error("records store offline"); return { target_ref: "ok" }; } } });
  const res = await svc.importBundle({ context: receiver, importId: "in-1", bundle });
  assert.equal(res.status, "IMPORTED_WITH_FAILURES");
  assert.equal(calls, 2);
  assert.deepEqual(res.results.map((r) => r.outcome), ["IMPORTED", "FAILED"]);
});

test("disclosures and imports are append-only, and authorization fails closed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dp-"));
  const dbPath = path.join(dir, "dp.db");
  const sender = build({ dbPath });
  await approvedExport(sender.svc);
  const bundle = await sender.svc.produceExport({ context: registrar, exportId: "x1" });
  await sender.svc.importBundle({ context: receiver, importId: "in-1", bundle });
  sender.svc.close();
  const db = new DatabaseSync(dbPath);
  for (const sql of ["UPDATE dp_disclosures SET actor_ref = 'x'", "DELETE FROM dp_disclosures", "UPDATE dp_imports SET status = 'x'", "DELETE FROM dp_imports"]) {
    assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  }
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });

  const none = createDataPortabilityService({});
  await assert.rejects(none.requestExport({ context: registrar, exportId: "x", scopeKind: "INSTITUTION", domains: ["d"], dataCategories: ["C"], purpose: "p", recipientRef: "r" }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
  const denied = build({ permit: (r) => r.action !== "export.produce" });
  await approvedExport(denied.svc);
  await assert.rejects(denied.svc.produceExport({ context: registrar, exportId: "x1" }), /UEP_AUTHORIZATION_DENIED/);
});
