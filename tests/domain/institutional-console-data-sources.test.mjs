import test from "node:test";
import assert from "node:assert/strict";
import {
  createInstitutionalConsole,
  createInstitutionalConsoleDataSources,
  createIdentityAndInstitutionsSlice,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

async function setup({ deny = new Set() } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async ({ action }) =>
    deny.has(action) ? { permitted: false, decision: "DENY", reason: "denied" } : { permitted: true, decision: "PERMIT", evidence_ref: "ev" };
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: authorize,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: authorize,
    requireVerifiedIdentity: false,
  });
  const identity = createIdentityAndInstitutionsSlice({ sharedServices, dataBoundary: platform.dataBoundary });
  for (const [inst, who, role] of [["inst-a", "teacher-1", "TEACHER"], ["inst-a", "teacher-2", "TEACHER"], ["inst-a", "head-1", "HEAD"], ["inst-b", "teacher-9", "TEACHER"]]) {
    const actor = { actor_ref: "admin-" + inst, tenant_id: "tenant-1", institution_id: inst, roles: ["INSTITUTION_ADMIN"], authenticated: true };
    await identity.registerMembership({ actor, tenant_id: "tenant-1", institution_id: inst, target_actor_id: who, role });
  }
  await identity.configureAcademicTerm({
    actor: { actor_ref: "admin-inst-a", tenant_id: "tenant-1", institution_id: "inst-a", roles: [], authenticated: true },
    tenant_id: "tenant-1",
    institution_id: "inst-a",
    term_id: "2027-T1",
    label: "First Term",
    starts_on: "2027-01-10",
    ends_on: "2027-04-01",
  });
  const dataSources = createInstitutionalConsoleDataSources({ identityAndInstitutions: identity, sharedServices });
  const console_ = createInstitutionalConsole({ sharedServices, dataSources });
  const session = { authenticated: true, tenant_id: "tenant-1", institution_id: "inst-a", actor_ref: "admin-inst-a", actor_type: "HUMAN", roles: ["INSTITUTION_ADMIN"] };
  return { console_, session, identity };
}

test("people, structure and audit sections show real data for the session institution only", async () => {
  const { console_, session, identity } = await setup();
  const view = await console_.resolveConsole({ session });
  const people = view.sections.find((s) => s.section_id === "people_and_membership");
  assert.equal(people.status, "AVAILABLE");
  assert.equal(people.data.counts.total, 3);
  assert.deepEqual(people.data.counts.by_role, { HEAD: 1, TEACHER: 2 });
  assert.equal(JSON.stringify(people).includes("teacher-9"), false);

  const structure = view.sections.find((s) => s.section_id === "organizational_structure");
  assert.equal(structure.status, "AVAILABLE");
  assert.deepEqual(structure.data.academic_terms.map((t) => t.term_id), ["2027-T1"]);

  const audit = view.sections.find((s) => s.section_id === "security_and_audit");
  assert.equal(audit.status, "AVAILABLE");
  assert.ok(audit.data.counts.total > 0);
  assert.equal(JSON.stringify(audit).includes("admin-inst-b"), false);

  // Sections with no real source stay honest.
  for (const id of ["overview", "governance_and_policy", "domain_configuration", "operational_status", "reporting", "integrations", "safeguarding"]) {
    assert.equal(view.sections.find((s) => s.section_id === id).status, "NOT_IMPLEMENTED", id);
  }
  identity.close();
});

test("the owning domain's own authorization still applies to console reads", async () => {
  const { console_, session, identity } = await setup({ deny: new Set(["list_memberships"]) });
  const people = await console_.openSection({ session, sectionId: "people_and_membership" });
  assert.equal(people.status, "UNAVAILABLE");
  assert.equal(people.data, null);
  identity.close();
});
