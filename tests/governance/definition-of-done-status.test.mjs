import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Item 45: the Part VII status report may only use the allowed engineering
// states, must cite tests that exist, and must never claim acceptance,
// approval or production completion.

const root = path.resolve(import.meta.dirname, "../..");
const doc = fs.readFileSync(path.join(root, "docs/master-plan/DEFINITION-OF-DONE-STATUS.md"), "utf8");
const rows = doc.split("\n").filter((l) => /^\| [A-G]\d \|/.test(l));
const ALLOWED = ["ENGINEERING_VALIDATED", "PARTIAL", "PENDING_GOVERNANCE", "PENDING_REAL_WORLD", "NOT_STARTED"];

test("every Part VII requirement is listed once with an allowed state", () => {
  const expected = { A: 6, B: 6, C: 7, D: 6, E: 6, F: 6, G: 5 };
  const ids = rows.map((r) => r.split("|")[1].trim());
  assert.equal(new Set(ids).size, ids.length);
  for (const [section, n] of Object.entries(expected)) {
    assert.equal(ids.filter((id) => id.startsWith(section)).length, n, `section ${section}`);
  }
  for (const r of rows) assert.ok(ALLOWED.includes(r.split("|")[3].trim()), r.slice(0, 60));
});

test("every requirement cites at least one existing test", () => {
  for (const r of rows) {
    const id = r.split("|")[1].trim();
    const cited = [...r.matchAll(/`(tests\/[^`]+\.test\.mjs)`/g)].map((m) => m[1]);
    assert.ok(cited.length > 0, `${id} cites no test`);
    for (const f of cited) assert.ok(fs.existsSync(path.join(root, f)), `${id} cites missing ${f}`);
  }
});

test("the summary matches the rows, and nothing claims acceptance or production approval", () => {
  for (const state of ALLOWED) {
    const counted = rows.filter((r) => r.split("|")[3].trim() === state).length;
    const m = doc.match(new RegExp(`^\\| ${state} \\| (\\d+) \\|$`, "m"));
    assert.ok(m, `summary row for ${state}`);
    assert.equal(Number(m[1]), counted, state);
  }
  for (const r of rows) {
    assert.doesNotMatch(r.split("|")[3], /ACCEPTED|APPROVED|COMPLETE|DONE|PRODUCTION/i);
  }
  assert.match(doc, /Not an approval and not an acceptance/);
  assert.match(doc, /OmniEd is not done\./);
});
