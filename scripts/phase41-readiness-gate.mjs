import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createPhase40VerifiedMaturityRegistry } from "../src/domain/index.mjs";

const commitSha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
const registry = createPhase40VerifiedMaturityRegistry();
const report = registry.generateHonestReadinessReport();

const rows = report.canonical_domains.map((d) => {
  const modules = d.runtime_modules.map((m) => `\`${m.runtime_domain_id}\``).join(", ");
  const missing = [...new Set(d.runtime_modules.flatMap((m) => m.missing_evidence_for_next))].join(", ") || "None";
  return `| ${d.canonical_domain_id} | ${d.title} | \`${d.achieved_maturity}\` | ${modules} | \`${missing}\` |`;
}).join("\n");

const md = [
  "# OmniEd Phase 41 — Institutional Readiness & Maturity Ledger",
  "",
  `- **Baseline Commit:** \`${commitSha}\``,
  `- **Canonical Domains:** ${report.summary.total_canonical_domains}`,
  `- **Runtime Modules:** ${report.summary.total_runtime_modules}`,
  `- **Workflow Verified:** ${report.summary.by_maturity.WORKFLOW_VERIFIED}/19`,
  `- **Institution Pilot Ready:** ${report.summary.by_maturity.INSTITUTION_PILOT_READY}/19 (requires \`external_institution_signoff\`)`,
  "",
  "| Canonical ID | Domain | Achieved Maturity | Runtime Modules | Remaining Gate for Institution Pilot |",
  "| :--- | :--- | :--- | :--- | :--- |",
  rows,
  ""
].join("\n");

writeFileSync("docs/acceptance/MATURITY_CLASSIFICATION_LEDGER.md", md, "utf8");
console.log(JSON.stringify({ status: "PASS", baseline_commit: commitSha, summary: report.summary }, null, 2));
