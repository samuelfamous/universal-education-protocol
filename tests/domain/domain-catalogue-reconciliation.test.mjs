import test from "node:test";
import assert from "node:assert/strict";
import {
  OMNIED_AUTHORITATIVE_DOMAIN_CATALOGUE,
  OMNIED_RECONCILED_LOGICAL_DOMAIN_IDS,
  OMNIED_CANONICAL_PRODUCT_DOMAINS,
  OMNIED_RUNTIME_DOMAIN_IDS,
  RUNTIME_TO_LOGICAL_DOMAIN_MAP,
  ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP,
  OPEN_DOMAIN_OWNERSHIP_QUESTIONS,
  DOMAIN_MAPPING_STATUS,
} from "../../src/domain/omnied-domain-catalog.mjs";

const OM_D = Array.from({ length: 13 }, (_, i) => `OM-D${String(i + 1).padStart(2, "0")}`);

test("OM-D01..OM-D13 is the authoritative catalogue and its identifiers are preserved", () => {
  assert.equal(OMNIED_AUTHORITATIVE_DOMAIN_CATALOGUE.catalogue, "OM-D01..OM-D13");
  assert.equal(OMNIED_AUTHORITATIVE_DOMAIN_CATALOGUE.canonical_product_domains_role, "ACCOUNTABILITY_UNITS");
  assert.deepEqual([...OMNIED_RECONCILED_LOGICAL_DOMAIN_IDS], OM_D);
});

test("every runtime module maps to exactly one OM-D domain or the declared cross-cutting capability", () => {
  for (const runtimeId of OMNIED_RUNTIME_DOMAIN_IDS) {
    const mapped = RUNTIME_TO_LOGICAL_DOMAIN_MAP[runtimeId];
    assert.ok(mapped, `${runtimeId} has no logical domain`);
    assert.ok(OM_D.includes(mapped) || mapped === "CROSS_CUTTING_SECURITY_AND_TRUST", `${runtimeId} -> ${mapped}`);
  }
});

test("every accountability unit maps onto existing OM-D domains, derived from its runtime modules", () => {
  assert.equal(ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP.length, OMNIED_CANONICAL_PRODUCT_DOMAINS.length);
  for (const unit of OMNIED_CANONICAL_PRODUCT_DOMAINS) {
    const entry = ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP.find((m) => m.accountability_unit_id === unit.canonical_domain_id);
    assert.ok(entry, unit.canonical_domain_id);
    const expected = [...new Set(unit.assigned_runtime_domain_ids.map((r) => RUNTIME_TO_LOGICAL_DOMAIN_MAP[r]).filter((d) => OM_D.includes(d)))].sort();
    assert.deepEqual([...entry.logical_domain_ids], expected, unit.canonical_domain_id);
    for (const id of entry.logical_domain_ids) assert.ok(OM_D.includes(id));
  }
});

test("units spanning several OM-D domains or cross-cutting are never marked as settled", () => {
  for (const entry of ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP) {
    if (entry.logical_domain_ids.length !== 1) {
      assert.notEqual(entry.mapping_status, DOMAIN_MAPPING_STATUS.MAPPED, entry.accountability_unit_id);
      assert.ok(entry.open_question_ids.length > 0, entry.accountability_unit_id);
    }
  }
});

test("open ownership questions stay open and cover the known conflicts", () => {
  assert.ok(OPEN_DOMAIN_OWNERSHIP_QUESTIONS.every((q) => q.status === "OPEN"));
  const units = new Set(OPEN_DOMAIN_OWNERSHIP_QUESTIONS.flatMap((q) => q.accountability_unit_ids));
  for (const id of ["child_safeguarding_and_transportation", "teaching_learning_and_curriculum", "family_engagement_and_communication", "security_and_trust"]) {
    assert.ok(units.has(id), id);
  }
  const unitIds = new Set(OMNIED_CANONICAL_PRODUCT_DOMAINS.map((u) => u.canonical_domain_id));
  for (const id of units) assert.ok(unitIds.has(id), `unknown unit ${id}`);
});

test("every OM-D domain is covered by a unit or by an open question", () => {
  const covered = new Set(ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP.flatMap((m) => m.logical_domain_ids));
  const questioned = new Set(OPEN_DOMAIN_OWNERSHIP_QUESTIONS.flatMap((q) => q.logical_domain_ids));
  for (const id of OM_D) {
    assert.ok(covered.has(id) || questioned.has(id), `${id} has no accountability unit and no open question`);
  }
});
