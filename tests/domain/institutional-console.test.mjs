import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSOLE_SECTIONS,
  createInstitutionalConsole,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

const session = Object.freeze({
  authenticated: true,
  tenant_id: "tenant-a",
  institution_id: "institution-a",
  actor_ref: "actor:admin-01",
  actor_type: "HUMAN",
  roles: ["INSTITUTION_ADMIN"],
});

function bound(request, extra = {}) {
  return {
    permitted: true,
    decision: "PERMIT",
    evidence_ref: `ev:${request.action}`,
    actor: {
      actor_ref: request.actor_context.actor_ref,
      tenant_id: request.actor_context.tenant_id,
      institution_id: request.actor_context.institution_id,
    },
    ...extra,
  };
}

function services(fn) {
  const calls = [];
  return {
    calls,
    sharedServices: {
      authorization: {
        async authorizeOperation(request) {
          calls.push(request);
          return fn(request);
        },
      },
    },
  };
}

const permitAll = () => services((r) => bound(r));

test("console exposes the ten plan sections", () => {
  const ids = CONSOLE_SECTIONS.map((s) => s.section_id);
  assert.deepEqual(ids, [
    "overview",
    "organizational_structure",
    "people_and_membership",
    "governance_and_policy",
    "domain_configuration",
    "operational_status",
    "reporting",
    "integrations",
    "security_and_audit",
    "safeguarding",
  ]);
});

test("sections without a real data source report NOT_IMPLEMENTED with no data", async () => {
  const { sharedServices } = permitAll();
  const view = await createInstitutionalConsole({ sharedServices }).resolveConsole({ session });
  assert.equal(view.read_only, true);
  assert.equal(view.context_status, "RESOLVED");
  for (const s of view.sections) {
    assert.equal(s.status, "NOT_IMPLEMENTED", s.section_id);
    assert.equal(s.data, null);
  }
});

test("data providers receive only the session scope and their data is returned", async () => {
  const { sharedServices } = permitAll();
  let received;
  const console_ = createInstitutionalConsole({
    sharedServices,
    dataSources: {
      overview: async (scope) => {
        received = scope;
        return { tenant_id: scope.tenant_id, institution_id: scope.institution_id, active_terms: 2 };
      },
    },
  });
  const view = await console_.resolveConsole({ session });
  const overview = view.sections.find((s) => s.section_id === "overview");
  assert.equal(overview.status, "AVAILABLE");
  assert.equal(overview.data.active_terms, 2);
  assert.deepEqual({ ...received }, { tenant_id: "tenant-a", institution_id: "institution-a" });
});

test("provider data for another institution or tenant is withheld", async () => {
  const { sharedServices } = permitAll();
  const console_ = createInstitutionalConsole({
    sharedServices,
    dataSources: {
      overview: async () => ({ tenant_id: "tenant-a", institution_id: "institution-b", secret: 1 }),
      reporting: async () => ({ tenant_id: "tenant-b", institution_id: "institution-a", secret: 1 }),
    },
  });
  const view = await console_.resolveConsole({ session });
  for (const id of ["overview", "reporting"]) {
    const s = view.sections.find((x) => x.section_id === id);
    assert.equal(s.status, "UNAVAILABLE");
    assert.equal(s.reason, "DATA_SOURCE_SCOPE_MISMATCH");
    assert.equal(s.data, null);
  }
});

test("a failing data provider yields UNAVAILABLE, never partial or fabricated data", async () => {
  const { sharedServices } = permitAll();
  const console_ = createInstitutionalConsole({
    sharedServices,
    dataSources: { operational_status: async () => { throw new Error("db down"); } },
  });
  const s = await console_.openSection({ session, sectionId: "operational_status" });
  assert.equal(s.status, "UNAVAILABLE");
  assert.equal(s.data, null);
});

test("denied or unavailable authorization shows nothing and states why", async () => {
  const denied = services((r) => {
    if (r.action === "console.view_audit") throw new Error("UEP_AUTHORIZATION_DENIED: no");
    return bound(r);
  });
  const dataSources = { security_and_audit: async () => ({ entries: ["x"] }) };
  const view = await createInstitutionalConsole({ sharedServices: denied.sharedServices, dataSources }).resolveConsole({ session });
  const audit = view.sections.find((s) => s.section_id === "security_and_audit");
  assert.equal(audit.status, "DENIED");
  assert.equal(audit.reason, "UEP_DENIED");
  assert.equal(audit.data, null);

  const down = services(() => { throw new Error("ECONNREFUSED"); });
  const view2 = await createInstitutionalConsole({ sharedServices: down.sharedServices, dataSources }).resolveConsole({ session });
  assert.ok(view2.sections.every((s) => s.status === "DENIED" && s.reason === "AUTHORIZATION_SERVICE_UNAVAILABLE" && s.data === null));

  const none = await createInstitutionalConsole({ sharedServices: null, dataSources }).resolveConsole({ session });
  assert.ok(none.sections.every((s) => s.status === "DENIED" && s.data === null));
});

test("malformed decisions and permits bound to another institution are denied", async () => {
  const dataSources = { overview: async () => ({ ok: true }) };
  for (const fn of [
    () => undefined,
    () => ({ permitted: "true" }),
    (r) => ({ ...bound(r), decision: "DENY" }),
    (r) => ({ ...bound(r), actor: { ...bound(r).actor, institution_id: "institution-b" } }),
    (r) => ({ ...bound(r), actor: undefined }),
  ]) {
    const { sharedServices } = services(fn);
    const s = await createInstitutionalConsole({ sharedServices, dataSources }).openSection({ session, sectionId: "overview" });
    assert.equal(s.status, "DENIED");
    assert.equal(s.data, null);
  }
});

test("unresolved or unauthenticated sessions are denied without calling authorization", async () => {
  const { sharedServices, calls } = permitAll();
  const console_ = createInstitutionalConsole({ sharedServices, dataSources: { overview: async () => ({ ok: 1 }) } });
  const bad = [
    null,
    { ...session, authenticated: undefined },
    { ...session, authenticated: false },
    { ...session, institution_id: "" },
    { ...session, institution_id: null },
    { ...session, tenant_id: " " },
    { ...session, actor_ref: undefined },
  ];
  for (const s of bad) {
    const view = await console_.resolveConsole({ session: s });
    assert.notEqual(view.context_status, "RESOLVED");
    assert.equal(view.scope, null);
    assert.ok(view.sections.every((x) => x.status === "DENIED" && x.data === null));
    const direct = await console_.openSection({ session: s, sectionId: "overview" });
    assert.equal(direct.status, "DENIED");
  }
  assert.equal(calls.length, 0);
});

test("platform operators never see institutional console sections", async () => {
  const { sharedServices, calls } = permitAll();
  const console_ = createInstitutionalConsole({ sharedServices, dataSources: { overview: async () => ({ ok: 1 }) } });
  const view = await console_.resolveConsole({ session: { ...session, actor_type: "PLATFORM_OPERATOR" } });
  assert.equal(view.context_status, "PLATFORM_OPERATOR_EXCLUDED");
  assert.ok(view.sections.every((x) => x.status === "DENIED" && x.reason === "PLATFORM_OPERATOR_EXCLUDED"));
  assert.equal(calls.length, 0);
});

test("safeguarding shows counts only without the dedicated detail permission", async () => {
  const dataSources = {
    safeguarding: async () => ({ counts: { open_alerts: 2, welfare_holds: 1 }, records: [{ alert_id: "a1", learner_ref: "learner:1" }] }),
  };
  const noDetail = services((r) => {
    if (r.action === "safeguarding.view_case_details") throw new Error("UEP_AUTHORIZATION_DENIED: no");
    return bound(r);
  });
  const s1 = await createInstitutionalConsole({ sharedServices: noDetail.sharedServices, dataSources }).openSection({ session, sectionId: "safeguarding" });
  assert.equal(s1.status, "AVAILABLE");
  assert.equal(s1.redacted, true);
  assert.deepEqual(Object.keys(s1.data), ["counts"]);
  assert.equal(JSON.stringify(s1).includes("learner:1"), false);

  const withDetail = permitAll();
  const s2 = await createInstitutionalConsole({ sharedServices: withDetail.sharedServices, dataSources }).openSection({ session, sectionId: "safeguarding" });
  assert.equal(s2.redacted, false);
  assert.equal(s2.data.records.length, 1);

  const missingCounts = await createInstitutionalConsole({
    sharedServices: noDetail.sharedServices,
    dataSources: { safeguarding: async () => ({ records: [{ learner_ref: "learner:1" }] }) },
  }).openSection({ session, sectionId: "safeguarding" });
  assert.equal(missingCounts.status, "UNAVAILABLE");
  assert.equal(missingCounts.data, null);
});

test("direct section access is re-authorized and unknown sections are denied", async () => {
  const { sharedServices } = services((r) => {
    if (r.action === "console.view_reports") throw new Error("UEP_AUTHORIZATION_DENIED: no");
    return bound(r);
  });
  const console_ = createInstitutionalConsole({ sharedServices, dataSources: { reporting: async () => ({ ok: 1 }) } });
  const reporting = await console_.openSection({ session, sectionId: "reporting" });
  assert.equal(reporting.status, "DENIED");
  for (const id of ["../admin", "platform_operations", undefined]) {
    const s = await console_.openSection({ session, sectionId: id });
    assert.equal(s.status, "DENIED");
    assert.equal(s.reason, "SECTION_NOT_FOUND");
  }
});

test("every console section domain is registered with the shared platform services", async () => {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: authorize,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: authorize });
  const view = await createInstitutionalConsole({ sharedServices }).resolveConsole({ session });
  for (const s of view.sections) {
    assert.equal(s.status, "NOT_IMPLEMENTED", `${s.section_id}: ${s.reason}`);
  }
});
