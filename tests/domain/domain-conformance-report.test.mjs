import test from "node:test";
import assert from "node:assert/strict";
import { buildDomainConformanceReport, renderMarkdown } from "../../scripts/omd-domain-conformance-report.mjs";

test("conformance report covers OM-D01..OM-D13 exactly once each", () => {
  const report = buildDomainConformanceReport();
  const ids = report.domains.map((d) => d.logical_domain_id);
  assert.equal(ids.length, 13);
  assert.deepEqual(ids, Array.from({ length: 13 }, (_, i) => `OM-D${String(i + 1).padStart(2, "0")}`));
});

test("conformance report never classifies a domain as complete", () => {
  const report = buildDomainConformanceReport();
  for (const d of report.domains) assert.equal(d.conformance, "INCOMPLETE");
});

test("owner, classification and retention are governance inputs, never inferred", () => {
  const report = buildDomainConformanceReport();
  for (const d of report.domains) {
    assert.equal(d.definition.accountable_owner, "NOT_DECLARED");
    assert.equal(d.data.classification, "NOT_DECLARED");
    assert.equal(d.data.retention, "NOT_DECLARED");
    for (const required of ["accountable_owner", "data_classification", "retention"]) {
      assert.ok(d.governance_inputs_required.includes(required));
    }
    for (const q of d.open_ownership_questions) assert.ok(d.governance_inputs_required.includes(q));
  }
});

test("a domain without a runtime module is reported as a gap", () => {
  const report = buildDomainConformanceReport();
  for (const d of report.domains.filter((x) => x.runtime_modules.length === 0)) {
    assert.ok(d.gaps.some((g) => g.startsWith("No runtime module of its own")));
  }
});

test("markdown rendering lists every domain", () => {
  const md = renderMarkdown(buildDomainConformanceReport());
  for (let i = 1; i <= 13; i += 1) assert.match(md, new RegExp(`OM-D${String(i).padStart(2, "0")}`));
  assert.match(md, /No domain is classified as complete/);
});
