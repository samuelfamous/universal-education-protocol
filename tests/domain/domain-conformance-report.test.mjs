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

test("each domain with implementing modules is exercised by tests that exist, or the gap is reported", async () => {
  const { existsSync } = await import("node:fs");
  const report = buildDomainConformanceReport();
  for (const d of report.domains) {
    const v = d.verification;
    assert.ok(Array.isArray(v.implementing_modules));
    assert.equal(v.test_files_exercising_implementation, v.exercising_tests.length);
    for (const t of v.exercising_tests) assert.ok(existsSync(new URL(`../../${t}`, import.meta.url)), t);
    for (const m of v.implementing_modules) assert.ok(existsSync(new URL(`../../${m}`, import.meta.url)), m);
    if (v.implementing_modules.length > 0 && v.exercising_tests.length === 0) {
      assert.ok(d.gaps.some((g) => g.startsWith("No test exercises an implementing module")), d.logical_domain_id);
    }
  }
  // Catalogue files declare every domain id; they must never count as implementations.
  for (const d of report.domains) {
    for (const m of d.verification.implementing_modules) {
      assert.ok(!/omnied-(capability-map|domain-catalog|implementation-maturity)\.mjs$/.test(m), m);
    }
  }
});

// Item 75: Part IV signals read from the implementing modules. Each listed
// module must be one of the domain's implementing modules and must really
// contain the control, so the signal can never be asserted from a name alone.
test("Part IV signals list only implementing modules that contain the control", async () => {
  const { readFileSync } = await import("node:fs");
  const checks = {
    human_authority_enforced_in: /\b(isAutomatedActor|assertHumanAuthority|assertHumanAccountableActor|assertHuman)\s*\(/,
    compare_and_set_writes_in: /\.changes\s*(!==|===|<|>)\s*[01]\b/,
    caller_timestamps_refused_in: /CALLER_TIMESTAMP_REFUSED/,
  };
  const report = buildDomainConformanceReport();
  for (const d of report.domains) {
    for (const [key, pattern] of Object.entries(checks)) {
      for (const m of d.part_iv_signals[key]) {
        assert.ok(d.verification.implementing_modules.includes(m), `${d.logical_domain_id} ${key} ${m}`);
        assert.match(readFileSync(new URL(`../../${m}`, import.meta.url), "utf8"), pattern);
      }
    }
  }
  const safeguarding = report.domains.find((d) => d.part_iv_signals.caller_timestamps_refused_in.some((m) => m.includes("safeguarding-and-transportation-slice")));
  assert.ok(safeguarding, "the safeguarding slice's server-time refusal is detected");
  assert.match(renderMarkdown(report), /## Part IV signals/);
});
