// Stage 9.4 data portability: complete, structured, verifiable exports and
// validated imports.
//
// The plan's limits: no uncontrolled bulk export, and exports must keep
// ownership, relationships, evidence, attachments and versions. So:
// - Every export is requested by a person for a stated purpose and recipient,
//   and approved by a different person before anything is read.
// - An export is all or nothing. A missing domain source, a source that cannot
//   say its result is complete, a record outside the export's scope, a
//   relationship pointing nowhere or an attachment whose bytes don't match its
//   digest stops the export; nothing partial is produced.
// - Records keep their owning institution, version, provenance and
//   relationships. Imports keep them too; the importer is recorded as the
//   receiver, never as the new owner.
// - The bundle carries a digest of every record and attachment and of the
//   whole bundle, so anyone can check it without trusting the sender.
// - Every export and import is logged as a disclosure.
// The bundle format is OmniEd's own (format "omnied.portable-export",
// version 1). No regulatory export format is claimed.
//
// Reference behaviour for UEP-ADR-016, which is PROPOSED and not approved; no
// conformance is claimed. Following its verification scenarios:
// - records carry record_owner_institution_id and each domain's contract
//   version (scenario 1);
// - an import whose bundle fails verification is quarantined, not accepted
//   (scenario 2);
// - a source may leave records out under a rule, and the bundle then declares
//   the class, count, rule and basis without any of the content (scenario 3);
// - the same record and version imported twice with the same content is
//   accepted once; with different content it is an integrity conflict and is
//   not written (scenario 4);
// - imported records are marked as imported and not authoritative, so they do
//   not become institutional truth just because they were imported (5.10).
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { isAutomatedActor } from "../authorization/human-authority.mjs";

export const PORTABLE_EXPORT_FORMAT = "omnied.portable-export";
export const PORTABLE_EXPORT_FORMAT_VERSION = 1;
export const EXPORT_SCOPE_KIND = Object.freeze({ INSTITUTION: "INSTITUTION", SUBJECT: "SUBJECT" });
const SHA256_DIGEST = /^sha256:[0-9a-f]{64}$/;
// A declared exclusion says what was left out and why, never what it contained.
const EXCLUSION_KEYS = Object.freeze(["basis", "count", "domain_id", "record_class", "rule_ref"]);

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  return value.trim();
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}

const digestOf = (value) => `sha256:${createHash("sha256").update(canonical(value)).digest("hex")}`;
const bytesDigest = (buf) => `sha256:${createHash("sha256").update(buf).digest("hex")}`;

function recordDigest(r) {
  const { record_digest: _ignored, ...rest } = r;
  return digestOf(rest);
}

// Checks a bundle on its own: format, every record and attachment digest, the
// manifest and the bundle digest, and that relationships resolve. Usable by a
// receiving institution that has no access to the sender.
export function verifyPortableExport(bundle) {
  const problems = [];
  if (!bundle || typeof bundle !== "object") return Object.freeze({ valid: false, problems: Object.freeze(["NOT_A_BUNDLE"]) });
  if (bundle.format !== PORTABLE_EXPORT_FORMAT) problems.push("UNKNOWN_FORMAT");
  if (bundle.format_version !== PORTABLE_EXPORT_FORMAT_VERSION) problems.push("UNSUPPORTED_FORMAT_VERSION");
  if (!Array.isArray(bundle.records)) problems.push("RECORDS_MISSING");
  // Malformed structure is a finding, never a crash.
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const records = [];
  (Array.isArray(bundle.records) ? bundle.records : []).forEach((r, i) => {
    if (!isObj(r)) return problems.push(`MALFORMED_RECORD:${i}`);
    if ((r.relationships !== undefined && !(Array.isArray(r.relationships) && r.relationships.every(isObj)))
      || (r.attachments !== undefined && !(Array.isArray(r.attachments) && r.attachments.every(isObj)))) {
      return problems.push(`MALFORMED_RECORD:${i}`);
    }
    records.push(r);
  });
  const refs = new Set(records.map((r) => `${r.domain_id}/${r.record_ref}`));
  if (refs.size !== records.length) problems.push("DUPLICATE_RECORD");
  for (const r of records) {
    const key = `${r.domain_id}/${r.record_ref}`;
    if (r.record_digest !== recordDigest(r)) problems.push(`RECORD_DIGEST_MISMATCH:${key}`);
    if (typeof r.record_owner_institution_id !== "string" || r.record_owner_institution_id.length === 0) problems.push(`OWNER_MISSING:${key}`);
    if (typeof r.data_category !== "string" || r.data_category.length === 0) problems.push(`DATA_CATEGORY_MISSING:${key}`);
    else if (Array.isArray(bundle.data_categories) && !bundle.data_categories.includes(r.data_category)) problems.push(`DATA_CATEGORY_OUT_OF_SCOPE:${key}`);
    for (const rel of r.relationships ?? []) {
      if (!rel.external && !refs.has(`${rel.target_domain_id ?? r.domain_id}/${rel.target_ref}`)) problems.push(`RELATIONSHIP_DANGLING:${key}->${rel.target_ref}`);
    }
    for (const a of r.attachments ?? []) {
      let buf = null;
      try {
        buf = Buffer.from(a.content_base64 ?? "", "base64");
      } catch {
        buf = null;
      }
      if (!buf || bytesDigest(buf) !== a.sha256 || buf.length !== a.size_bytes) problems.push(`ATTACHMENT_MISMATCH:${key}/${a.attachment_ref}`);
    }
  }
  const manifest = bundle.manifest ?? {};
  const expectedCounts = {};
  for (const r of records) expectedCounts[r.domain_id] = (expectedCounts[r.domain_id] ?? 0) + 1;
  if (canonical(manifest.record_counts ?? null) !== canonical(expectedCounts)) problems.push("MANIFEST_COUNT_MISMATCH");
  const versions = manifest.contract_versions && typeof manifest.contract_versions === "object" ? manifest.contract_versions : {};
  for (const d of Array.isArray(bundle.domains) ? bundle.domains : []) {
    if (typeof versions[d] !== "string" || versions[d].length === 0) problems.push(`CONTRACT_VERSION_MISSING:${d}`);
  }
  if (!manifest.issuer || typeof manifest.issuer.institution_id !== "string" || typeof manifest.issuer.actor_ref !== "string") problems.push("MANIFEST_ISSUER_MISSING");
  const exclusions = manifest.declared_exclusions;
  if (!Array.isArray(exclusions) || !exclusions.every((x) => x && typeof x === "object" && canonical(Object.keys(x).sort()) === canonical(EXCLUSION_KEYS))) problems.push("EXCLUSIONS_MALFORMED");
  const { bundle_digest: claimed, ...body } = bundle;
  if (claimed !== digestOf(body)) problems.push("BUNDLE_DIGEST_MISMATCH");
  return Object.freeze({ valid: problems.length === 0, problems: Object.freeze(problems) });
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS dp_exports (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, export_id TEXT NOT NULL,
      scope_kind TEXT NOT NULL, subject_ref TEXT, domains_json TEXT NOT NULL, data_categories_json TEXT NOT NULL, purpose TEXT NOT NULL, recipient_ref TEXT NOT NULL,
      status TEXT NOT NULL, requested_by TEXT NOT NULL, requested_at TEXT NOT NULL,
      decided_by TEXT, decided_at TEXT, decision_note TEXT, bundle_digest TEXT, produced_at TEXT,
      PRIMARY KEY (tenant_id, institution_id, export_id)
    );
    CREATE TABLE IF NOT EXISTS dp_export_transfers (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, export_id TEXT NOT NULL, recipient_jurisdiction TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, export_id)
    );
    CREATE TABLE IF NOT EXISTS dp_imports (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, import_id TEXT NOT NULL,
      bundle_digest TEXT NOT NULL, source_institution_id TEXT NOT NULL, source_export_id TEXT NOT NULL,
      status TEXT NOT NULL, imported_by TEXT NOT NULL, imported_at TEXT NOT NULL, results_json TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, import_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_dp_imports_bundle ON dp_imports (tenant_id, institution_id, bundle_digest);
    CREATE TABLE IF NOT EXISTS dp_quarantine (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, import_id TEXT NOT NULL,
      bundle_digest TEXT NOT NULL, problems_json TEXT NOT NULL, quarantined_by TEXT NOT NULL, quarantined_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, import_id)
    );
    CREATE TABLE IF NOT EXISTS dp_imported_records (
      tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, source_institution_id TEXT NOT NULL,
      domain_id TEXT NOT NULL, record_ref TEXT NOT NULL, version TEXT NOT NULL, record_digest TEXT NOT NULL,
      import_id TEXT NOT NULL, target_ref TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, source_institution_id, domain_id, record_ref, version)
    );
    CREATE TRIGGER IF NOT EXISTS trg_dp_quarantine_immutable BEFORE UPDATE ON dp_quarantine
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: quarantine records are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dp_quarantine_no_delete BEFORE DELETE ON dp_quarantine
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: quarantine records cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dp_imported_records_immutable BEFORE UPDATE ON dp_imported_records
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: imported record entries are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dp_imported_records_no_delete BEFORE DELETE ON dp_imported_records
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: imported record entries cannot be deleted.'); END;
    CREATE TABLE IF NOT EXISTS dp_disclosures (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL,
      ref TEXT NOT NULL, event_type TEXT NOT NULL, actor_ref TEXT NOT NULL, detail_json TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS trg_dp_imports_immutable BEFORE UPDATE ON dp_imports
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: imports are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dp_imports_no_delete BEFORE DELETE ON dp_imports
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: imports cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dp_disclosures_immutable BEFORE UPDATE ON dp_disclosures
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: disclosure records are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_dp_disclosures_no_delete BEFORE DELETE ON dp_disclosures
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: disclosure records cannot be deleted.'); END;
  `);
}

export function createDataPortabilityService({
  dbPath = ":memory:", sharedServices = null, exportSources = {}, attachmentReader = null, importTargets = {}, now = () => Date.now(),
  // Optional cross-border transfer controls (UEP-PRIVACY-001 section 12).
  // When configured, every export names the recipient's jurisdiction and is
  // produced only if the transfer is assessed as permitted.
  transferControls = null,
} = {}) {
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const iso = () => new Date(now()).toISOString();

  function scope(context) {
    return [requireText(context?.tenant_id, "context.tenant_id"), requireText(context?.institution_id, "context.institution_id")];
  }

  function requireHuman(context, label) {
    if (isAutomatedActor(context)) throw new Error(`HUMAN_AUTHORITY_REQUIRED: ${label} must be done by an accountable person.`);
  }

  async function authorize(context, action, resourceRef) {
    requireText(context?.actor_ref, "context.actor_ref");
    if (context?.authenticated === false) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (UNAUTHENTICATED).`);
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    let decision;
    try {
      decision = await sharedServices.authorization.authorizeOperation({
        requesting_domain_id: "data_portability",
        action,
        resource_ref: resourceRef,
        actor_context: { actor_ref: context.actor_ref, tenant_id: context.tenant_id, institution_id: context.institution_id, roles: Array.isArray(context.roles) ? context.roles : [], authenticated: true },
        execution_mode: "ONLINE",
      });
    } catch (err) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${err instanceof Error ? err.message : "provider_error"}).`);
    }
    if (!decision || decision.permitted !== true) throw new Error(`UEP_AUTHORIZATION_DENIED: ${action} denied (${decision?.reason ?? "DENY"}).`);
    return decision;
  }

  function disclose(context, ref, type, detail) {
    db.prepare("INSERT INTO dp_disclosures (tenant_id, institution_id, ref, event_type, actor_ref, detail_json, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(context.tenant_id, context.institution_id, ref, type, context.actor_ref, JSON.stringify(detail ?? {}), iso());
  }

  function loadExport(context, exportId) {
    const row = db.prepare("SELECT * FROM dp_exports WHERE tenant_id = ? AND institution_id = ? AND export_id = ?").get(...scope(context), requireText(exportId, "exportId"));
    if (!row) throw new Error(`EXPORT_NOT_FOUND: ${exportId}`);
    return { ...row, domains: JSON.parse(row.domains_json), data_categories: JSON.parse(row.data_categories_json) };
  }

  return Object.freeze({
    async requestExport({ context, exportId, scopeKind, subjectRef = null, domains, dataCategories, purpose, recipientRef, recipientJurisdiction = null }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "export.request");
      const id = requireText(exportId, "exportId");
      if (!Object.values(EXPORT_SCOPE_KIND).includes(scopeKind)) throw new Error("INVALID_FIELD: scopeKind must be INSTITUTION or SUBJECT.");
      if (scopeKind === "SUBJECT") requireText(subjectRef, "subjectRef");
      else if (subjectRef !== null) throw new Error("INVALID_FIELD: an institution export has no subjectRef.");
      if (!Array.isArray(domains) || domains.length === 0) throw new Error("INVALID_FIELD: domains must name at least one domain; there is no export-everything option.");
      const list = [...new Set(domains.map((d) => requireText(d, "domains[]")))].sort();
      if (!Array.isArray(dataCategories) || dataCategories.length === 0) throw new Error("INVALID_FIELD: dataCategories must name the data categories the export covers.");
      const categories = [...new Set(dataCategories.map((c) => requireText(c, "dataCategories[]")))].sort();
      const why = requireText(purpose, "purpose");
      const to = requireText(recipientRef, "recipientRef");
      const jurisdiction = transferControls ? requireText(recipientJurisdiction, "recipientJurisdiction (transfer controls are configured)") : null;
      await authorize(context, "export.request", `export:${id}`);
      if (db.prepare("SELECT 1 FROM dp_exports WHERE tenant_id = ? AND institution_id = ? AND export_id = ?").get(tenantId, institutionId, id)) throw new Error(`EXPORT_EXISTS: ${id}`);
      db.prepare("INSERT INTO dp_exports (tenant_id, institution_id, export_id, scope_kind, subject_ref, domains_json, data_categories_json, purpose, recipient_ref, status, requested_by, requested_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?, ?)")
        .run(tenantId, institutionId, id, scopeKind, subjectRef, JSON.stringify(list), JSON.stringify(categories), why, to, context.actor_ref, iso());
      if (jurisdiction) db.prepare("INSERT INTO dp_export_transfers (tenant_id, institution_id, export_id, recipient_jurisdiction) VALUES (?, ?, ?, ?)").run(tenantId, institutionId, id, jurisdiction);
      disclose(context, id, "EXPORT_REQUESTED", { scope_kind: scopeKind, subject_ref: subjectRef, domains: list, data_categories: categories, purpose: why, recipient_ref: to });
      return Object.freeze({ export_id: id, status: "REQUESTED" });
    },

    async decideExport({ context, exportId, approve, note }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "export.decide");
      const e = loadExport(context, exportId);
      if (e.status !== "REQUESTED") throw new Error(`EXPORT_NOT_PENDING: ${exportId} is ${e.status}.`);
      if (e.requested_by === context.actor_ref) throw new Error("EXPORT_INDEPENDENT_APPROVAL_REQUIRED: the requester cannot approve their own export.");
      if (typeof approve !== "boolean") throw new Error("INVALID_FIELD: approve must be true or false.");
      const text = requireText(note, "note");
      await authorize(context, "export.decide", `export:${exportId}`);
      const status = approve ? "APPROVED" : "REJECTED";
      const changed = db.prepare("UPDATE dp_exports SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE tenant_id = ? AND institution_id = ? AND export_id = ? AND status = 'REQUESTED'")
        .run(status, context.actor_ref, iso(), text, tenantId, institutionId, exportId).changes;
      if (changed !== 1) throw new Error(`EXPORT_NOT_PENDING: ${exportId} was decided by someone else meanwhile.`);
      disclose(context, exportId, `EXPORT_${status}`, { note: text });
      return Object.freeze({ export_id: exportId, status });
    },

    // Builds the bundle once, all or nothing.
    async produceExport({ context, exportId }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "export.produce");
      const e = loadExport(context, exportId);
      if (e.status !== "APPROVED") throw new Error(`EXPORT_NOT_APPROVED: ${exportId} is ${e.status}.`);
      for (const d of e.domains) if (typeof exportSources[d] !== "function") throw new Error(`EXPORT_SOURCE_UNAVAILABLE: ${d}`);
      await authorize(context, "export.produce", `export:${exportId}`);
      if (transferControls) {
        const tr = db.prepare("SELECT recipient_jurisdiction FROM dp_export_transfers WHERE tenant_id = ? AND institution_id = ? AND export_id = ?").get(tenantId, institutionId, exportId);
        if (!tr) throw new Error(`EXPORT_TRANSFER_NOT_AUTHORIZED: ${exportId} has no recipient jurisdiction to assess.`);
        const assessment = await transferControls.assessTransfer({ context, transfer: { source_institution_id: institutionId, destination_jurisdiction: tr.recipient_jurisdiction, recipient_ref: e.recipient_ref, purpose: e.purpose, data_categories: e.data_categories } });
        disclose(context, exportId, "EXPORT_TRANSFER_ASSESSED", { decision: assessment.decision, reasons: assessment.reasons, authority_ids: assessment.authority_ids, destination_jurisdiction: tr.recipient_jurisdiction });
        if (assessment.decision === "REFUSED") throw new Error(`EXPORT_TRANSFER_NOT_AUTHORIZED: ${assessment.reasons.join(", ")}`);
      }
      const records = [];
      const contractVersions = {};
      const declaredExclusions = [];
      for (const d of e.domains) {
        const res = await exportSources[d]({ context, scope_kind: e.scope_kind, subject_ref: e.subject_ref, data_categories: e.data_categories });
        if (res?.complete !== true) throw new Error(`EXPORT_INCOMPLETE: ${d} could not confirm its result is complete.`);
        if (!Array.isArray(res.records)) throw new Error(`EXPORT_INCOMPLETE: ${d} returned no record list.`);
        contractVersions[d] = requireText(res.contract_version, `${d} contract_version`);
        for (const x of res.exclusions ?? []) {
          if (!Number.isInteger(x?.count) || x.count <= 0) throw new Error(`EXPORT_EXCLUSION_INVALID: ${d} exclusions need a positive count.`);
          declaredExclusions.push({
            domain_id: d, record_class: requireText(x.record_class, "exclusion record_class"), count: x.count,
            rule_ref: requireText(x.rule_ref, "exclusion rule_ref"), basis: requireText(x.basis, "exclusion basis"),
          });
        }
        for (const r of res.records) {
          const recordRef = requireText(r?.record_ref, `${d} record_ref`);
          const owner = requireText(r.record_owner_institution_id, `${d}/${recordRef} record_owner_institution_id`);
          if (owner !== institutionId) throw new Error(`EXPORT_RECORD_OUT_OF_SCOPE: ${d}/${recordRef} is owned by ${owner}.`);
          if (e.scope_kind === "SUBJECT" && r.subject_ref !== e.subject_ref) throw new Error(`EXPORT_RECORD_OUT_OF_SCOPE: ${d}/${recordRef} is not about ${e.subject_ref}.`);
          const category = requireText(r.data_category, `${d}/${recordRef} data_category`);
          if (!e.data_categories.includes(category)) throw new Error(`EXPORT_RECORD_OUT_OF_SCOPE: ${d}/${recordRef} is ${category}, which this export does not cover.`);
          if (r.version === undefined || r.version === null || r.version === "") throw new Error(`EXPORT_VERSION_MISSING: ${d}/${recordRef}`);
          if (!r.provenance || typeof r.provenance !== "object") throw new Error(`EXPORT_PROVENANCE_MISSING: ${d}/${recordRef}`);
          const attachments = [];
          for (const a of r.attachments ?? []) {
            const ref = requireText(a?.attachment_ref, "attachment_ref");
            if (typeof a.sha256 !== "string" || !SHA256_DIGEST.test(a.sha256)) throw new Error(`EXPORT_ATTACHMENT_DIGEST_MISSING: ${ref}`);
            if (typeof attachmentReader !== "function") throw new Error("EXPORT_ATTACHMENT_READER_UNAVAILABLE: attachments cannot be left out.");
            const buf = Buffer.from(await attachmentReader({ context, attachment_ref: ref }));
            if (bytesDigest(buf) !== a.sha256) throw new Error(`EXPORT_ATTACHMENT_INTEGRITY_FAILED: ${ref}`);
            attachments.push({ attachment_ref: ref, media_type: requireText(a.media_type, "media_type"), sha256: a.sha256, size_bytes: buf.length, content_base64: buf.toString("base64") });
          }
          const rec = {
            domain_id: d, record_ref: recordRef, record_class: requireText(r.record_class, "record_class"), data_category: category, record_owner_institution_id: owner,
            subject_ref: r.subject_ref ?? null, version: r.version, data: r.data ?? {}, provenance: r.provenance,
            relationships: (r.relationships ?? []).map((rel) => ({ type: requireText(rel?.type, "relationship type"), target_domain_id: rel.target_domain_id ?? d, target_ref: requireText(rel.target_ref, "relationship target_ref"), external: rel.external === true })),
            attachments,
          };
          rec.record_digest = recordDigest(rec);
          records.push(rec);
        }
      }
      records.sort((a, b) => (`${a.domain_id}/${a.record_ref}` < `${b.domain_id}/${b.record_ref}` ? -1 : 1));
      const counts = {};
      for (const r of records) counts[r.domain_id] = (counts[r.domain_id] ?? 0) + 1;
      const body = {
        format: PORTABLE_EXPORT_FORMAT, format_version: PORTABLE_EXPORT_FORMAT_VERSION,
        export_id: exportId, tenant_id: tenantId, source_institution_id: institutionId,
        scope: { kind: e.scope_kind, subject_ref: e.subject_ref }, domains: e.domains, data_categories: e.data_categories, produced_at: iso(),
        records,
        manifest: {
          issuer: { institution_id: institutionId, actor_ref: context.actor_ref, approved_by: e.decided_by },
          purpose: e.purpose, recipient_ref: e.recipient_ref,
          contract_versions: contractVersions,
          record_counts: counts,
          record_digests: records.map((r) => ({ key: `${r.domain_id}/${r.record_ref}`, digest: r.record_digest })),
          completeness: declaredExclusions.length > 0 ? "COMPLETE_EXCEPT_DECLARED_EXCLUSIONS" : "COMPLETE",
          declared_exclusions: declaredExclusions,
          note: "This manifest describes the bundle. It is not proof that any recipient is authorized to hold it.",
        },
      };
      const bundle = { ...body, bundle_digest: digestOf(body) };
      const check = verifyPortableExport(bundle);
      if (!check.valid) throw new Error(`EXPORT_VALIDATION_FAILED: ${check.problems.join(", ")}`);
      const res = db.prepare("UPDATE dp_exports SET status = 'PRODUCED', bundle_digest = ?, produced_at = ? WHERE tenant_id = ? AND institution_id = ? AND export_id = ? AND status = 'APPROVED'")
        .run(bundle.bundle_digest, body.produced_at, tenantId, institutionId, exportId);
      if (res.changes !== 1) throw new Error(`EXPORT_NOT_APPROVED: ${exportId}`);
      disclose(context, exportId, "EXPORT_PRODUCED", { bundle_digest: bundle.bundle_digest, record_counts: counts, declared_exclusions: declaredExclusions.length, recipient_ref: e.recipient_ref });
      return bundle;
    },

    // Checks a received bundle without writing anything.
    async validateImport({ context, bundle }) {
      scope(context);
      await authorize(context, "import.validate", `bundle:${bundle?.bundle_digest ?? "unknown"}`);
      const check = verifyPortableExport(bundle);
      const problems = [...check.problems];
      for (const d of new Set((Array.isArray(bundle?.records) ? bundle.records : []).map((r) => r?.domain_id).filter((d) => typeof d === "string"))) if (typeof importTargets[d] !== "function") problems.push(`IMPORT_TARGET_UNAVAILABLE:${d}`);
      return Object.freeze({ valid: problems.length === 0, problems: Object.freeze(problems) });
    },

    // Imports a bundle once. A bundle that fails validation is quarantined:
    // recorded with its problems, and nothing from it is written. Records keep
    // their owner, version and provenance; each one is imported once per
    // source, version and content, and arrives marked as imported, not
    // authoritative.
    async importBundle({ context, importId, bundle }) {
      const [tenantId, institutionId] = scope(context);
      requireHuman(context, "import.run");
      const id = requireText(importId, "importId");
      await authorize(context, "import.run", `import:${id}`);
      if (db.prepare("SELECT 1 FROM dp_imports WHERE tenant_id = ? AND institution_id = ? AND import_id = ?").get(tenantId, institutionId, id)
        || db.prepare("SELECT 1 FROM dp_quarantine WHERE tenant_id = ? AND institution_id = ? AND import_id = ?").get(tenantId, institutionId, id)) {
        throw new Error(`IMPORT_ID_EXISTS: ${id}`);
      }
      const check = await this.validateImport({ context, bundle });
      if (!check.valid) {
        const receivedDigest = digestOf(bundle ?? null);
        db.prepare("INSERT INTO dp_quarantine (tenant_id, institution_id, import_id, bundle_digest, problems_json, quarantined_by, quarantined_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .run(tenantId, institutionId, id, receivedDigest, JSON.stringify(check.problems), context.actor_ref, iso());
        disclose(context, id, "IMPORT_QUARANTINED", { received_digest: receivedDigest, problems: check.problems });
        return Object.freeze({ import_id: id, status: "QUARANTINED", problems: check.problems, results: Object.freeze([]) });
      }
      const done = db.prepare("SELECT import_id FROM dp_imports WHERE tenant_id = ? AND institution_id = ? AND bundle_digest = ?").get(tenantId, institutionId, bundle.bundle_digest);
      if (done) throw new Error(`IMPORT_ALREADY_DONE: import ${done.import_id} already took this bundle.`);
      const results = [];
      for (const r of bundle.records) {
        const key = `${r.domain_id}/${r.record_ref}`;
        const version = String(r.version);
        const prior = db.prepare(`
          SELECT record_digest, import_id FROM dp_imported_records
          WHERE tenant_id = ? AND institution_id = ? AND source_institution_id = ? AND domain_id = ? AND record_ref = ? AND version = ?
        `).get(tenantId, institutionId, bundle.source_institution_id, r.domain_id, r.record_ref, version);
        if (prior && prior.record_digest === r.record_digest) {
          results.push({ key, outcome: "ALREADY_PRESENT", detail: `Imported unchanged by ${prior.import_id}.` });
          continue;
        }
        if (prior) {
          results.push({ key, outcome: "INTEGRITY_CONFLICT", detail: `Version ${version} was imported by ${prior.import_id} with different content; not written.` });
          continue;
        }
        const receipt = {
          import_id: id, received_by_institution_id: institutionId, source_institution_id: bundle.source_institution_id,
          source_export_id: bundle.export_id, bundle_digest: bundle.bundle_digest, record_digest: r.record_digest,
          contract_version: bundle.manifest.contract_versions[r.domain_id],
          validation_status: "VERIFIED_ON_IMPORT", authoritative: false,
        };
        try {
          const res = await importTargets[r.domain_id]({ context, record: r, receipt });
          const targetRef = requireText(res?.target_ref, "import target_ref");
          db.prepare(`
            INSERT INTO dp_imported_records (tenant_id, institution_id, source_institution_id, domain_id, record_ref, version, record_digest, import_id, target_ref)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(tenantId, institutionId, bundle.source_institution_id, r.domain_id, r.record_ref, version, r.record_digest, id, targetRef);
          results.push({ key, outcome: "IMPORTED", target_ref: targetRef });
        } catch (err) {
          results.push({ key, outcome: "FAILED", detail: err instanceof Error ? err.message : "error" });
        }
      }
      const failed = results.filter((r) => r.outcome === "FAILED").length;
      const conflicts = results.filter((r) => r.outcome === "INTEGRITY_CONFLICT").length;
      const status = conflicts > 0 ? "IMPORTED_WITH_CONFLICTS" : failed > 0 ? "IMPORTED_WITH_FAILURES" : "IMPORTED";
      db.prepare("INSERT INTO dp_imports (tenant_id, institution_id, import_id, bundle_digest, source_institution_id, source_export_id, status, imported_by, imported_at, results_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(tenantId, institutionId, id, bundle.bundle_digest, bundle.source_institution_id, bundle.export_id, status, context.actor_ref, iso(), JSON.stringify(results));
      disclose(context, id, "IMPORT_RECEIVED", { bundle_digest: bundle.bundle_digest, source_institution_id: bundle.source_institution_id, status, failed, conflicts });
      return Object.freeze({ import_id: id, status, results: Object.freeze(results.map((r) => Object.freeze(r))) });
    },

    async listDisclosures({ context, ref = null }) {
      const [tenantId, institutionId] = scope(context);
      await authorize(context, "export.read_disclosures", `disclosures:${ref ?? "*"}`);
      return db.prepare("SELECT ref, event_type, actor_ref, detail_json, at FROM dp_disclosures WHERE tenant_id = ? AND institution_id = ? AND (? IS NULL OR ref = ?) ORDER BY seq")
        .all(tenantId, institutionId, ref, ref)
        .map((r) => Object.freeze({ ref: r.ref, event_type: r.event_type, actor_ref: r.actor_ref, detail: JSON.parse(r.detail_json), at: r.at }));
    },

    close() {
      db.close();
    },
  });
}
