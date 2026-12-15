import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

async function build({ executeScopedSearch, readFileObject } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: authorize,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  return createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: authorize,
    executeScopedSearch,
    readFileObject,
    requireVerifiedIdentity: false,
  });
}

const actorA = Object.freeze({ actor_ref: "actor:a", tenant_id: "tenant-1", institution_id: "inst-a", roles: [] });
const actorB = Object.freeze({ actor_ref: "actor:b", tenant_id: "tenant-1", institution_id: "inst-b", roles: [] });
const tenantLevel = Object.freeze({ actor_ref: "actor:tenant-admin", tenant_id: "tenant-1", roles: ["TENANT_ADMIN"] });

test("search never returns hits outside the caller's tenant or institution", async () => {
  const shared = await build({
    executeScopedSearch: async () => [
      { id: "ok-tenant-wide", tenant_id: "tenant-1" },
      { id: "ok-own-institution", tenant_id: "tenant-1", institution_id: "inst-a" },
      { id: "other-institution", tenant_id: "tenant-1", institution_id: "inst-b" },
      { id: "other-tenant", tenant_id: "tenant-2" },
      { id: "no-scope" },
      null,
      "raw-string",
    ],
  });
  const result = await shared.search.querySearch({
    requesting_domain_id: "teaching_and_curriculum",
    namespace: "teaching.lesson_plans",
    actor_context: actorA,
    query_text: "fractions",
  });
  assert.deepEqual(result.hits.map((h) => h.id), ["ok-tenant-wide", "ok-own-institution"]);
  assert.equal(JSON.stringify(result).includes("suppressed"), false);

  const audit = shared.audit.listAuditEntries({ tenant_id: "tenant-1" }).filter((e) => e.service_name === "search");
  assert.equal(audit.at(-1).outcome, "EXECUTED_WITH_SUPPRESSION");
  assert.equal(audit.at(-1).metadata.suppressed_out_of_scope_hits, 5);
});

test("tenant-level actors do not implicitly read or write institution-scoped records", async () => {
  const shared = await build({
    executeScopedSearch: async () => [{ id: "x", tenant_id: "tenant-1", institution_id: "inst-a" }],
  });
  const file = await shared.files.registerFile({
    requesting_domain_id: "resources_and_content",
    namespace: "resources.bundles",
    actor_context: actorA,
    file_name: "worksheet.pdf",
    mime_type: "application/pdf",
    content_bytes: "CONTENT",
  });
  await assert.rejects(
    () => shared.files.readFile({ requesting_domain_id: "resources_and_content", file_id: file.file_id, actor_context: tenantLevel }),
    /INSTITUTION_SCOPE_VIOLATION/
  );
  await assert.rejects(
    () => shared.files.readFile({ requesting_domain_id: "resources_and_content", file_id: file.file_id, actor_context: actorB }),
    /INSTITUTION_SCOPE_VIOLATION/
  );
  const own = await shared.files.readFile({ requesting_domain_id: "resources_and_content", file_id: file.file_id, actor_context: actorA });
  assert.equal(own.content_bytes.toString("utf8"), "CONTENT");

  // A tenant-level search returns no institution-scoped hits.
  const tenantSearch = await shared.search.querySearch({
    requesting_domain_id: "teaching_and_curriculum",
    namespace: "teaching.lesson_plans",
    actor_context: tenantLevel,
    query_text: "x",
  });
  assert.equal(tenantSearch.hits.length, 0);
});

test("file reads verify content integrity against the recorded digest", async () => {
  let tamper = false;
  const shared = await build({
    readFileObject: async () => (tamper ? Buffer.from("TAMPERED") : Buffer.from("ORIGINAL")),
  });
  const file = await shared.files.registerFile({
    requesting_domain_id: "resources_and_content",
    namespace: "resources.bundles",
    actor_context: actorA,
    file_name: "a.txt",
    mime_type: "text/plain",
    content_bytes: "ORIGINAL",
  });
  const ok = await shared.files.readFile({ requesting_domain_id: "resources_and_content", file_id: file.file_id, actor_context: actorA });
  assert.equal(ok.content_bytes.toString("utf8"), "ORIGINAL");

  tamper = true;
  await assert.rejects(
    () => shared.files.readFile({ requesting_domain_id: "resources_and_content", file_id: file.file_id, actor_context: actorA }),
    /FILE_INTEGRITY_VIOLATION/
  );
  const audit = shared.audit.listAuditEntries({ tenant_id: "tenant-1" });
  assert.ok(audit.some((e) => e.outcome === "INTEGRITY_VIOLATION"));
});

test("audit review is tenant-scoped with no cross-tenant listing", async () => {
  const shared = await build();
  await shared.authorization.authorizeOperation({ requesting_domain_id: "institution_governance", action: "x", actor_context: actorA });
  await shared.authorization.authorizeOperation({
    requesting_domain_id: "institution_governance",
    action: "x",
    actor_context: { ...actorA, tenant_id: "tenant-2" },
  });
  assert.throws(() => shared.audit.listAuditEntries(), /tenant_id/);
  assert.throws(() => shared.audit.listAuditEntries({}), /tenant_id/);
  const t1 = shared.audit.listAuditEntries({ tenant_id: "tenant-1" });
  assert.ok(t1.length > 0);
  assert.ok(t1.every((e) => e.tenant_id === "tenant-1"));
});
