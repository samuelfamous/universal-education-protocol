import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  RESTRICTED_SEARCH_NAMESPACES,
} from "../../src/domain/index.mjs";

// Item 53: search leakage (Stage 10.5, threat model G-06). Restricted records
// are not visible to everyone in the institution, so search must not show them
// to everyone either.

async function build(options = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: authorize });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  return createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: authorize, requireVerifiedIdentity: false, ...options });
}

const teacher = Object.freeze({ actor_ref: "staff:teacher", tenant_id: "t1", institution_id: "i1", roles: [] });
const dsl = Object.freeze({ actor_ref: "staff:dsl", tenant_id: "t1", institution_id: "i1", roles: [] });
const caseHits = [
  { id: "case-1", tenant_id: "t1", institution_id: "i1", namespace: "safeguarding.incidents", members: ["staff:dsl"] },
  { id: "case-2", tenant_id: "t1", institution_id: "i1", namespace: "safeguarding.incidents", members: ["staff:dsl", "staff:teacher"] },
  { id: "case-3", tenant_id: "t1", namespace: "safeguarding.incidents", members: ["staff:teacher"] },
];
const search = (shared, actor, namespace = "safeguarding.incidents", requesting_domain_id = "child_safeguarding", purpose = "Reviewing case load.") =>
  shared.search.querySearch({ requesting_domain_id, namespace, actor_context: actor, query_text: "bruise", purpose });

test("every safeguarding namespace is restricted, and is not searchable without a per-record check", async () => {
  const catalog = createOmniEdDomainCatalog();
  const owned = catalog.listDomains().find((d) => d.domain_id === "child_safeguarding").contract.data_ownership.namespaces;
  assert.deepEqual([...RESTRICTED_SEARCH_NAMESPACES].sort(), [...owned].sort());
  const shared = await build({ executeScopedSearch: async () => caseHits });
  for (const ns of owned) await assert.rejects(search(shared, dsl, ns), /SEARCH_RESTRICTED_NAMESPACE/);
});

test("in a restricted namespace each hit is checked for the caller; doubt suppresses it", async () => {
  const shared = await build({
    executeScopedSearch: async () => caseHits,
    authorizeSearchHit: async ({ actor_context, hit }) => {
      if (hit.id === "case-2" && actor_context.actor_ref === "staff:dsl") throw new Error("membership store unavailable");
      return hit.members.includes(actor_context.actor_ref);
    },
  });
  assert.deepEqual((await search(shared, teacher)).hits.map((h) => h.id), ["case-2"]);
  // case-3 names no institution, so it is never shown; case-2's check failed for the DSL.
  assert.deepEqual((await search(shared, dsl)).hits.map((h) => h.id), ["case-1"]);
  const audit = shared.audit.listAuditEntries({ tenant_id: "t1" }).filter((e) => e.service_name === "search");
  assert.equal(audit.at(-1).outcome, "EXECUTED_WITH_SUPPRESSION");
  assert.equal(audit.at(-1).metadata.suppressed_out_of_scope_hits, 2);
});

test("a hit labelled with another namespace is dropped, so a mixed index cannot leak restricted records", async () => {
  const shared = await build({
    executeScopedSearch: async () => [
      { id: "plan-1", tenant_id: "t1", institution_id: "i1", namespace: "teaching.lesson_plans" },
      { id: "case-1", tenant_id: "t1", institution_id: "i1", namespace: "safeguarding.incidents" },
      { id: "plan-2", tenant_id: "t1", institution_id: "i1" },
    ],
  });
  const r = await search(shared, teacher, "teaching.lesson_plans", "teaching_and_curriculum");
  assert.deepEqual(r.hits.map((h) => h.id), ["plan-1", "plan-2"]);
});

test("an institution can add restricted namespaces but cannot remove the safeguarding ones", async () => {
  const shared = await build({ executeScopedSearch: async () => [], restrictedSearchNamespaces: ["family.consents"] });
  await assert.rejects(search(shared, teacher, "family.consents", "family_communication"), /SEARCH_RESTRICTED_NAMESPACE/);
  await assert.rejects(search(shared, dsl), /SEARCH_RESTRICTED_NAMESPACE/);
  await assert.rejects(build({ restrictedSearchNamespaces: [""] }), /restrictedSearchNamespaces/);
});

test("a sensitive search needs a stated purpose, and the audit records the purpose and which records were shown, never their content", async () => {
  const shared = await build({ executeScopedSearch: async () => caseHits, authorizeSearchHit: async ({ actor_context, hit }) => hit.members.includes(actor_context.actor_ref) });
  await assert.rejects(search(shared, dsl, "safeguarding.incidents", "child_safeguarding", ""), /SEARCH_PURPOSE_REQUIRED/);
  await assert.rejects(search(shared, dsl, "safeguarding.incidents", "child_safeguarding", null), /SEARCH_PURPOSE_REQUIRED/);
  await search(shared, dsl, "safeguarding.incidents", "child_safeguarding", "Preparing the weekly case review.");
  const entry = shared.audit.listAuditEntries({ tenant_id: "t1" }).filter((e) => e.service_name === "search").at(-1);
  assert.equal(entry.metadata.sensitive, true);
  assert.equal(entry.metadata.purpose, "Preparing the weekly case review.");
  assert.deepEqual(entry.metadata.revealed_record_ids, ["case-1", "case-2"]);
  assert.equal(JSON.stringify(entry).includes("members"), false);
  // Ordinary namespaces need no purpose and record no revealed ids.
  const plain = await build({ executeScopedSearch: async () => [{ id: "p1", tenant_id: "t1", institution_id: "i1" }] });
  await search(plain, teacher, "teaching.lesson_plans", "teaching_and_curriculum", null);
  const p = plain.audit.listAuditEntries({ tenant_id: "t1" }).filter((e) => e.service_name === "search").at(-1);
  assert.equal(p.metadata.sensitive, undefined);
});
