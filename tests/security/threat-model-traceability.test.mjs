import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Item 40: the threat model's evidence column must point at tests that exist,
// and the document must not claim ratings or owners nobody has given it.

const root = path.resolve(import.meta.dirname, "../..");
const doc = fs.readFileSync(path.join(root, "docs/security/OMNIED-THREAT-MODEL-001.md"), "utf8");
const threatRows = doc.split("\n").filter((l) => /^\| TH-\d+ \|/.test(l));

test("every threat cites at least one test, and every cited test exists", () => {
  assert.ok(threatRows.length >= 20, "threat table missing");
  for (const row of threatRows) {
    const id = row.split("|")[1].trim();
    const cited = [...row.matchAll(/`(tests\/[^`]+\.test\.mjs)`/g)].map((m) => m[1]);
    assert.ok(cited.length > 0, `${id} cites no test`);
    for (const file of cited) assert.ok(fs.existsSync(path.join(root, file)), `${id} cites missing ${file}`);
  }
});

test("threat ids are unique and every row has a residual, a rating and an owner column", () => {
  const ids = threatRows.map((r) => r.split("|")[1].trim());
  assert.equal(new Set(ids).size, ids.length);
  for (const row of threatRows) assert.equal(row.split("|").length - 2, 9, row.slice(0, 40));
});

test("no rating or owner is filled in without governance", () => {
  for (const row of threatRows) {
    const cells = row.split("|").map((c) => c.trim());
    assert.equal(cells[8], "Not rated", `${cells[1]} has an invented rating`);
    assert.equal(cells[9], "Unassigned", `${cells[1]} has an owner nobody assigned`);
  }
  assert.match(doc, /Status \| Draft for review\. Not approved\./);
});
