import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDataInventory, renderInventory, INVENTORY_PATH } from "../../scripts/data-inventory.mjs";

// Item 55: data inventory (Stage 10.3). The committed inventory must match the
// code, so a new table cannot be added without appearing in it.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

test("every CREATE TABLE in the source is in the inventory", () => {
  const inv = buildDataInventory();
  let statements = 0;
  for (const f of walk(path.join(ROOT, "src"))) statements += (fs.readFileSync(f, "utf8").match(/CREATE TABLE/g) ?? []).length;
  assert.equal(inv.tables.length, statements);
  assert.ok(inv.tables.every((t) => /^[a-z_][a-z_0-9]*$/.test(t.table)), "every table name resolves");
  assert.ok(inv.tables.every((t) => t.columns.length > 0), "every table has columns");
});

test("classification and retention are never inferred", () => {
  for (const t of buildDataInventory().tables) {
    assert.equal(t.classification, "NOT_DECLARED");
    assert.equal(t.retention, "NOT_DECLARED");
  }
});

test("columns that name people are flagged for review, and deadlines are not", () => {
  const inv = buildDataInventory();
  const dsr = inv.tables.find((t) => t.table === "dsr_requests");
  assert.ok(dsr.may_identify_person.includes("subject_ref") && dsr.may_identify_person.includes("requester_ref"));
  assert.ok(!dsr.may_identify_person.includes("respond_by"));
  const cases = inv.tables.find((t) => t.table === "safeguarding_cases");
  assert.ok(cases.may_identify_person.includes("learner_ref"));
});

test("the committed inventory matches the code", () => {
  const committed = fs.readFileSync(path.join(ROOT, INVENTORY_PATH), "utf8");
  assert.equal(committed, renderInventory(buildDataInventory()), "run: node scripts/data-inventory.mjs --write");
});
