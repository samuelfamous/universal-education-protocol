#!/usr/bin/env node
// OM-D01..OM-D13 domain conformance report against the master plan's universal
// domain requirements (OMNIED-MASTER-EXECUTION-001, Part IV).
//
// The report states only what can be read from the code: declared contracts,
// slice implementations and test references. Anything the code does not declare
// is reported as NOT_DECLARED, and items that need a governance decision (owner,
// classification, retention) are never inferred. It never classifies a domain
// as complete.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createOmniEdDomainCatalog,
  OMNIED_RECONCILED_LOGICAL_DOMAINS,
  RUNTIME_TO_LOGICAL_DOMAIN_MAP,
  ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP,
  OPEN_DOMAIN_OWNERSHIP_QUESTIONS,
  DOMAIN_OWNERSHIP_DECISIONS,
} from "../src/domain/omnied-domain-catalog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

export function buildDomainConformanceReport({ root = ROOT } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const runtime = catalog.listDomains();
  const sliceFiles = walk(path.join(root, "src", "domain", "slices")).map((f) => ({ f, text: fs.readFileSync(f, "utf8") }));
  const testFiles = walk(path.join(root, "tests")).map((f) => ({ f, text: fs.readFileSync(f, "utf8") }));
  const quoted = (id) => new RegExp(`["'\`]${id}["'\`]`);
  // Source modules that implement behaviour for a domain: they name the
  // domain id. Catalogue files that list every domain are not implementations.
  const CATALOGUE_FILES = new Set(["omnied-capability-map.mjs", "omnied-domain-catalog.mjs", "omnied-implementation-maturity.mjs"]);
  const sourceFiles = walk(path.join(root, "src"))
    .filter((f) => !CATALOGUE_FILES.has(path.basename(f)))
    .map((f) => {
      const text = fs.readFileSync(f, "utf8");
      const exported = [...text.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]).filter((n) => /^create/.test(n));
      return { f, text, exported };
    });
  // A test exercises a module if it calls one of the module's create*
  // factories; naming a domain id in a string is not enough.
  const exercises = (testText, mod) => mod.exported.some((name) => new RegExp(`\\b${name}\\s*\\(`).test(testText));

  const domains = OMNIED_RECONCILED_LOGICAL_DOMAINS.map((logical) => {
    const modules = runtime.filter((r) => RUNTIME_TO_LOGICAL_DOMAIN_MAP[r.domain_id] === logical.logical_domain_id);
    const caps = { commands: 0, queries: 0, events: 0 };
    const gaps = [];
    let institutionScopedCommands = true;
    let tenantScopedCapabilities = true;
    let allRequireAuthorization = true;
    let selfAuthorizing = false;
    let offlineModules = 0;
    const namespaces = [];

    for (const m of modules) {
      const c = m.contract;
      for (const kind of ["commands", "queries", "events"]) {
        for (const cap of Object.values(c.capabilities?.[kind] ?? {})) {
          caps[kind] += 1;
          if (!cap.required_fields.includes("tenant_id")) tenantScopedCapabilities = false;
          if (kind === "commands" && c.authority?.decision_owner === "institution" && !cap.required_fields.includes("institution_id")) {
            institutionScopedCommands = false;
            gaps.push(`${m.domain_id}.${cap.name}: command of an institution-owned domain does not require institution_id`);
          }
          if (cap.requires_authorization !== true) allRequireAuthorization = false;
        }
      }
      if (c.authority?.can_self_authorize === true || c.authority?.requires_uep_authorization !== true) selfAuthorizing = true;
      if ((c.execution_modes ?? []).includes("OFFLINE")) offlineModules += 1;
      namespaces.push(...(c.data_ownership?.namespaces ?? []));
    }

    const implementingSlices = sliceFiles
      .filter(({ text }) => modules.some((m) => quoted(m.domain_id).test(text)))
      .map(({ f }) => path.relative(root, f));
    const referencingTests = testFiles.filter(({ text }) => modules.some((m) => quoted(m.domain_id).test(text))).length;
    const implementingModules = sourceFiles.filter(({ text }) => modules.some((m) => quoted(m.domain_id).test(text)));
    const exercisingTests = testFiles
      .filter(({ text }) => implementingModules.some((mod) => exercises(text, mod)))
      .map(({ f }) => path.relative(root, f))
      .sort();
    // Part IV signals that can be read from the code. They show where a control
    // is implemented, not that a domain's workflows are complete.
    const relativeModules = (pattern) =>
      implementingModules.filter(({ text }) => pattern.test(text)).map(({ f }) => path.relative(root, f)).sort();
    const humanAuthorityModules = relativeModules(/\b(isAutomatedActor|assertHumanAuthority|assertHumanAccountableActor|assertHuman)\s*\(/);
    const compareAndSetModules = relativeModules(/\.changes\s*(!==|===|<|>)\s*[01]\b/);
    const serverTimedModules = relativeModules(/CALLER_TIMESTAMP_REFUSED/);
    const units = ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP.filter((u) => u.logical_domain_ids.includes(logical.logical_domain_id));
    const openQuestions = OPEN_DOMAIN_OWNERSHIP_QUESTIONS.filter((q) => q.logical_domain_ids.includes(logical.logical_domain_id)).map((q) => q.question_id);

    const decisions = DOMAIN_OWNERSHIP_DECISIONS.filter((q) => q.status === "DECIDED" && q.logical_domain_ids.includes(logical.logical_domain_id));
    const deferredBy = decisions.find((q) => (q.deferred_logical_domain_ids ?? []).includes(logical.logical_domain_id));
    if (modules.length === 0) gaps.push(deferredBy ? `No runtime module of its own (deferred by ${deferredBy.question_id})` : "No runtime module of its own");
    if (implementingSlices.length === 0) gaps.push("No domain slice implementation found");
    if (modules.length > 0 && exercisingTests.length === 0) gaps.push("No test exercises an implementing module");
    if (caps.events === 0 && modules.length > 0) gaps.push("No domain events declared");
    if (caps.queries === 0 && modules.length > 0) gaps.push("No query interface declared");
    if (!tenantScopedCapabilities) gaps.push("Some capabilities do not require tenant_id");
    if (!allRequireAuthorization) gaps.push("Some capabilities do not require authorization");
    if (selfAuthorizing) gaps.push("A module can self-authorize or skips UEP authorization");
    if (modules.length > 0 && offlineModules < modules.length) gaps.push("Not every module declares an OFFLINE execution mode");

    return {
      logical_domain_id: logical.logical_domain_id,
      title: logical.title,
      runtime_modules: modules.map((m) => m.domain_id),
      accountability_units: units.map((u) => u.accountability_unit_id),
      open_ownership_questions: openQuestions,
      ownership_decisions: decisions.map((q) => q.question_id),
      definition: { purpose_declared: modules.every((m) => Boolean(m.responsibility)), accountable_owner: "NOT_DECLARED" },
      data: { owned_namespaces: [...new Set(namespaces)].sort(), classification: "NOT_DECLARED", retention: "NOT_DECLARED" },
      authority: { all_capabilities_require_authorization: allRequireAuthorization, self_authorizing_module: selfAuthorizing, institution_scoped_commands: institutionScopedCommands },
      capabilities: caps,
      part_iv_signals: {
        human_authority_enforced_in: humanAuthorityModules,
        compare_and_set_writes_in: compareAndSetModules,
        caller_timestamps_refused_in: serverTimedModules,
      },
      offline: { modules_declaring_offline: offlineModules, modules_total: modules.length },
      implementation: { slices: implementingSlices },
      verification: {
        test_files_referencing_domain: referencingTests,
        implementing_modules: implementingModules.map(({ f }) => path.relative(root, f)).sort(),
        test_files_exercising_implementation: exercisingTests.length,
        exercising_tests: exercisingTests,
      },
      gaps,
      governance_inputs_required: ["accountable_owner", "data_classification", "retention", ...openQuestions],
      conformance: "INCOMPLETE",
    };
  });

  return { schema: "omnied.domain-conformance-report.v1", catalogue: "OM-D01..OM-D13", domains };
}

export function renderMarkdown(report) {
  const lines = [
    "# OM-D domain conformance report",
    "",
    "Generated by `node scripts/omd-domain-conformance-report.mjs --write`. It measures OM-D01..OM-D13 against the master plan's universal domain requirements (Part IV), using only what the code declares. Accountable owner, data classification and retention are governance inputs, so the report never infers them. No domain is classified as complete.",
    "",
    "Test files counts two things. \"Naming\" is tests that mention a domain id. \"Exercising\" is tests that call a factory of a module implementing the domain, which is the stronger evidence.",
    "",
    "| OM-D | Title | Runtime modules | Slices | Cmd/Qry/Evt | Offline | Tests naming / exercising | Gaps |",
    "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const d of report.domains) {
    lines.push(
      `| ${d.logical_domain_id} | ${d.title} | ${d.runtime_modules.join(", ") || "none"} | ${d.implementation.slices.length} | ${d.capabilities.commands}/${d.capabilities.queries}/${d.capabilities.events} | ${d.offline.modules_declaring_offline}/${d.offline.modules_total} | ${d.verification.test_files_referencing_domain} / ${d.verification.test_files_exercising_implementation} | ${d.gaps.length} |`
    );
  }
  lines.push(
    "",
    "## Part IV signals",
    "",
    "Where some Part IV controls are implemented, read from the implementing modules: human authority checks (Authority and security), compare-and-set writes that refuse a stale change (Workflows: state transitions), and refusal of caller-supplied times (Data: provenance). A count is the number of implementing modules with the control. These are signals of where a control exists, not evidence that a domain's workflows, offline behaviour or user experience are complete.",
    "",
    "| OM-D | Human authority | Compare-and-set writes | Caller times refused |",
    "| :--- | :--- | :--- | :--- |",
  );
  for (const d of report.domains) {
    const s = d.part_iv_signals;
    lines.push(`| ${d.logical_domain_id} | ${s.human_authority_enforced_in.length} | ${s.compare_and_set_writes_in.length} | ${s.caller_timestamps_refused_in.length} |`);
  }
  lines.push("", "## Gaps by domain", "");
  for (const d of report.domains) {
    lines.push(`### ${d.logical_domain_id} ${d.title}`, "");
    if (d.open_ownership_questions.length) lines.push(`Open ownership questions: ${d.open_ownership_questions.join(", ")}`, "");
    if (d.ownership_decisions.length) lines.push(`Ownership decided: ${d.ownership_decisions.join(", ")} (see EXECUTION-PROGRESS.md)`, "");
    for (const g of d.gaps) lines.push(`- ${g}`);
    if (!d.gaps.length) lines.push("- No contract-level gaps detected. Governance inputs and Part IV workflow, offline and UX requirements still need evidence.");
    lines.push("");
  }
  return lines.join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const report = buildDomainConformanceReport();
  if (process.argv.includes("--write")) {
    fs.writeFileSync(path.join(ROOT, "docs", "master-plan", "DOMAIN-CONFORMANCE-REPORT.md"), renderMarkdown(report) + "\n");
  }
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
}
