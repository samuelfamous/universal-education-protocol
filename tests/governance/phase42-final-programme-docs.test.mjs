import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const REQUIRED_DOCS = [
  "docs/acceptance/PHASE-42.5-INSTITUTIONAL-CONNECTIVITY.md",
  "docs/acceptance/PHASE-42.6-OPERATIONAL-RESILIENCE.md",
  "docs/acceptance/PHASE-42.7-INDEPENDENT-ACCEPTANCE.md",
  "docs/acceptance/PHASE-42-FINAL-VALIDATION-REPORT.md",
  "docs/acceptance/INSTITUTIONAL-DEPLOYMENT-RUNBOOK.md",
  "docs/acceptance/INSTITUTIONAL-ACCEPTANCE-PLAYBOOK.md",
  "docs/acceptance/RESIDUAL-RISK-REGISTER.md",
];

test("Phase 42.5–42.7 required documentation exists, preserves 15 domains / 12 capabilities, and maintains honest acceptance boundaries", () => {
  for (const docPath of REQUIRED_DOCS) {
    assert.equal(fs.existsSync(docPath), true, `Missing required document: ${docPath}`);
    const content = fs.readFileSync(docPath, "utf8");
    assert.ok(content.length > 300, `Document too short: ${docPath}`);
  }

  const finalReport = fs.readFileSync("docs/acceptance/PHASE-42-FINAL-VALIDATION-REPORT.md", "utf8");
  assert.match(finalReport, /ENGINEERING_FOUNDATION_VERIFIED/);
  assert.match(finalReport, /PENDING_INDEPENDENT_EVIDENCE/);
  assert.match(finalReport, /15 canonical domains/);
  assert.match(finalReport, /12 capability areas/);
});
