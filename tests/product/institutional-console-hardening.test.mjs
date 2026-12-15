import test from "node:test";
import assert from "node:assert/strict";
import { RecordsExchangeService } from "../../src/product/records-exchange-service.mjs";
import { createInstitutionalConsoleServer } from "../../src/product/institutional-console-server.mjs";
import { createInstitutionalConsole } from "../../src/domain/institutional-console.mjs";

const actors = {
  onboarder: { actorId: "onboarder@omnied.local", tenantId: "tenant-a", roles: ["INSTITUTION_ONBOARDER"] },
  verifier: { actorId: "verifier@omnied.local", tenantId: "tenant-a", roles: ["GOVERNANCE_VERIFIER"] },
  issuer: { actorId: "outbound@inst-a.edu", tenantId: "tenant-a", institutionId: "INST-A", roles: ["ISSUER_OPERATOR"] },
  registrarB: { actorId: "registrar@inst-b.edu", tenantId: "tenant-a", institutionId: "INST-B", roles: ["REGISTRAR_REVIEWER"] },
  registrarC: { actorId: "registrar@inst-c.edu", tenantId: "tenant-a", institutionId: "INST-C", roles: ["REGISTRAR_REVIEWER"] },
  platformAdmin: { actorId: "ops@omnied.local", tenantId: "tenant-a", roles: ["PLATFORM_ADMIN"] },
  unscopedRegistrar: { actorId: "floating@tenant-a", tenantId: "tenant-a", roles: ["REGISTRAR_REVIEWER"] },
};

function exchange(id, recipient) {
  return {
    tenantId: "tenant-a",
    exchangeId: id,
    issuerInstitutionId: "INST-A",
    recipientInstitutionId: recipient,
    syntheticLearnerToken: "SYNTH-" + id,
    recordType: "TRANSFER_TRANSCRIPT_METADATA",
    intakeChannel: "PARCHMENT",
    provenanceRef: "PROV-" + id,
    provenanceVerified: true,
    occurredAt: "2026-12-11T20:00:00Z",
    recordMetadata: { courseCount: 4 },
  };
}

function setupThreeInstitutions() {
  const service = new RecordsExchangeService();
  for (const [id, name] of [["INST-A", "Sending <script>alert(1)</script> College"], ["INST-B", "Receiving B"], ["INST-C", "Receiving C"]]) {
    service.registerInstitution({
      actor: actors.onboarder,
      tenantId: "tenant-a",
      institutionId: id,
      legalName: name,
      domain: id.toLowerCase() + ".edu",
      sisType: "Banner",
      supportedChannels: ["PARCHMENT"],
    });
    service.verifyInstitution({ actor: actors.verifier, tenantId: "tenant-a", institutionId: id, verificationEvidenceRef: "EV-" + id });
  }
  for (const recipient of ["INST-B", "INST-C"]) {
    service.establishTrustRelationship({
      actor: actors.verifier,
      tenantId: "tenant-a",
      issuerInstitutionId: "INST-A",
      recipientInstitutionId: recipient,
      allowedRecordTypes: ["TRANSFER_TRANSCRIPT_METADATA"],
      governanceApprovalRef: "TRUST-" + recipient,
    });
  }
  service.submitRecordExchange({ actor: actors.issuer, payload: exchange("EX-B-1", "INST-B") });
  service.submitRecordExchange({ actor: actors.issuer, payload: exchange("EX-C-1", "INST-C") });
  return service;
}

test("institution-scoped snapshot excludes other institutions' records and audit", () => {
  const service = setupThreeInstitutions();
  const snap = service.getConsoleSnapshot({ actor: actors.registrarB, tenantId: "tenant-a" });
  const text = JSON.stringify(snap);
  assert.deepEqual(snap.institutions.map((i) => i.institutionId).sort(), ["INST-A", "INST-B"]);
  assert.deepEqual(snap.exchanges.map((e) => e.exchangeId), ["EX-B-1"]);
  assert.equal(text.includes("INST-C"), false);
  assert.equal(text.includes("EX-C-1"), false);
  assert.ok(snap.recentAudit.length > 0);
});

test("tenant-wide governance role still sees the whole tenant", () => {
  const service = setupThreeInstitutions();
  const snap = service.getConsoleSnapshot({ actor: actors.verifier, tenantId: "tenant-a" });
  assert.equal(snap.institutions.length, 3);
  assert.equal(snap.exchanges.length, 2);
});

test("roles without console authority are denied the snapshot", () => {
  const service = setupThreeInstitutions();
  assert.throws(() => service.getConsoleSnapshot({ actor: actors.platformAdmin, tenantId: "tenant-a" }), /AUTHORIZATION_DENIED/);
  assert.throws(() => service.getConsoleSnapshot({ actor: actors.unscopedRegistrar, tenantId: "tenant-a" }), /AUTHORIZATION_DENIED/);
  assert.throws(
    () => service.getConsoleSnapshot({ actor: { actorId: "x", tenantId: "tenant-a", roles: [] }, tenantId: "tenant-a" }),
    /AUTHORIZATION_DENIED/
  );
});

async function withServer(options, fn) {
  const { server } = createInstitutionalConsoleServer(options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("console page has no demo token, never reads tokens from the URL, and escapes rendered values", async () => {
  const service = setupThreeInstitutions();
  await withServer({ service, resolveActorFromToken: () => null }, async (base) => {
    const html = await (await fetch(base + "/?token=demo-registrar-token")).text();
    assert.match(html, /OmniEd Institutional Console/);
    assert.equal(html.includes("demo-registrar-token"), false);
    assert.equal(html.includes("location.search"), false);
    assert.equal(html.includes("URLSearchParams"), false);
    assert.match(html, /function esc\(/);
    assert.match(html, /type="password"/);
    // Every interpolated cell goes through esc(); raw concatenation of record fields is gone.
    assert.equal(/"<td>" \+ [a-z]\./.test(html), false);
  });
});

test("query-string tenant cannot widen or switch snapshot scope", async () => {
  const service = setupThreeInstitutions();
  const tokens = new Map([["b", actors.registrarB]]);
  await withServer({ service, resolveActorFromToken: (t) => tokens.get(t) || null }, async (base) => {
    const auth = { headers: { Authorization: "Bearer b" } };
    const other = await fetch(base + "/api/console/snapshot?tenantId=tenant-b", auth);
    assert.equal(other.status, 403);
    const own = await fetch(base + "/api/console/snapshot", auth);
    assert.equal(own.status, 200);
    const snap = await own.json();
    assert.equal(JSON.stringify(snap).includes("INST-C"), false);
  });
});

test("institutional console routes derive scope from the session and fail closed", async () => {
  const bound = (r) => ({
    permitted: true,
    decision: "PERMIT",
    actor: { actor_ref: r.actor_context.actor_ref, tenant_id: r.actor_context.tenant_id, institution_id: r.actor_context.institution_id },
  });
  const seen = [];
  const institutionalConsole = createInstitutionalConsole({
    sharedServices: {
      authorization: {
        async authorizeOperation(r) {
          if (r.action === "console.view_reports") throw new Error("UEP_AUTHORIZATION_DENIED: no");
          return bound(r);
        },
      },
    },
    dataSources: {
      overview: async (scope) => {
        seen.push(scope);
        return { tenant_id: scope.tenant_id, institution_id: scope.institution_id, name: "B" };
      },
    },
  });
  const tokens = new Map([["b", actors.registrarB], ["ops", actors.platformAdmin], ["gov", actors.verifier]]);
  await withServer({ service: setupThreeInstitutions(), institutionalConsole, resolveActorFromToken: (t) => tokens.get(t) || null }, async (base) => {
    assert.equal((await fetch(base + "/api/console/institution")).status, 401);

    const res = await fetch(base + "/api/console/institution?institutionId=INST-C&tenantId=tenant-b", { headers: { Authorization: "Bearer b" } });
    assert.equal(res.status, 200);
    const view = await res.json();
    assert.deepEqual(view.scope, { tenant_id: "tenant-a", institution_id: "INST-B", actor_ref: "registrar@inst-b.edu" });
    assert.deepEqual(seen.at(-1), { tenant_id: "tenant-a", institution_id: "INST-B" });
    assert.equal(view.sections.find((s) => s.section_id === "overview").status, "AVAILABLE");
    assert.equal(view.sections.find((s) => s.section_id === "reporting").status, "DENIED");

    const direct = await fetch(base + "/api/console/institution/sections/reporting", { headers: { Authorization: "Bearer b" } });
    assert.equal(direct.status, 403);
    const missing = await fetch(base + "/api/console/institution/sections/nope", { headers: { Authorization: "Bearer b" } });
    assert.equal(missing.status, 404);

    const ops = await fetch(base + "/api/console/institution", { headers: { Authorization: "Bearer ops" } });
    assert.equal(ops.status, 403);
    assert.equal((await ops.json()).context_status, "PLATFORM_OPERATOR_EXCLUDED");

    // Tenant-level actors with no institution cannot open an institutional console.
    const gov = await fetch(base + "/api/console/institution", { headers: { Authorization: "Bearer gov" } });
    assert.equal(gov.status, 403);
  });
});
