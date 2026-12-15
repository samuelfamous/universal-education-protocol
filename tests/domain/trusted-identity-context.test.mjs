import test from "node:test";
import assert from "node:assert/strict";
import {
  IDENTITY_ASSURANCE,
  createTrustedIdentityResolver,
  createInstitutionalConsole,
  createUniversalExperienceOrchestrator,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

// Server-side truth: actor:alice is an active member of institution-a in tenant-a, role EDUCATOR.
function providers(overrides = {}) {
  return {
    resolveAuthenticatedActor: async () => ({ verified: true, active: true, actor_ref: "actor:alice", actor_type: "person" }),
    resolveTenantContext: async () => ({ verified: true, active: true, tenant_id: "tenant-a" }),
    resolveInstitutionMembership: async () => ({
      verified: true,
      active: true,
      actor_ref: "actor:alice",
      tenant_id: "tenant-a",
      institution_id: "institution-a",
      membership_ref: "mem-1",
      roles: ["EDUCATOR"],
    }),
    ...overrides,
  };
}

const claim = Object.freeze({ actor_ref: "actor:alice", tenant_id: "tenant-a", institution_id: "institution-a" });

test("resolver verifies matching claims and takes roles from the server membership", async () => {
  const resolved = await createTrustedIdentityResolver(providers())(claim);
  assert.equal(resolved.verified, true);
  assert.deepEqual([...resolved.roles], ["EDUCATOR"]);
  assert.equal(resolved.identity_assurance, IDENTITY_ASSURANCE.VERIFIED);
});

test("resolver rejects every mismatched, unverified, inactive or failing input", async () => {
  const cases = [
    [{}, { ...claim }, "identity_providers_unavailable", true],
    [{ resolveAuthenticatedActor: async () => ({ verified: false, active: true, actor_ref: "actor:alice" }) }, claim, "actor_unverified"],
    [{ resolveAuthenticatedActor: async () => ({ verified: true, active: false, actor_ref: "actor:alice" }) }, claim, "account_inactive"],
    [{}, { ...claim, actor_ref: "actor:mallory" }, "actor_claim_mismatch"],
    [{ resolveTenantContext: async () => ({ verified: true, active: false, tenant_id: "tenant-a" }) }, claim, "tenant_context_unverified"],
    [{}, { ...claim, tenant_id: "tenant-b" }, "tenant_claim_mismatch"],
    [{}, { ...claim, institution_id: "institution-b" }, "institution_claim_mismatch"],
    [{}, { ...claim, institution_id: null }, "institution_context_required"],
    [{ resolveInstitutionMembership: async () => ({ verified: false }) }, claim, "membership_unverified"],
    [{ resolveInstitutionMembership: async () => ({ ...(await providers().resolveInstitutionMembership()), active: false }) }, claim, "membership_inactive"],
    [{ resolveTenantContext: async () => { throw new Error("idp down"); } }, claim, "identity_provider_failure"],
  ];
  for (const [override, c, reason, noProviders] of cases) {
    const resolver = createTrustedIdentityResolver(noProviders ? {} : providers(override));
    const result = await resolver(c);
    assert.equal(result.verified, false, reason);
    assert.equal(result.reason, reason);
  }
});

async function platformServices({ resolveVerifiedActor, requireVerifiedIdentity, seen = [] } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async (req) => {
    seen.push(req);
    return { permitted: true, decision: "PERMIT", evidence_ref: "ev" };
  };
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
    resolveVerifiedActor,
    requireVerifiedIdentity,
  });
}

test("verified identity is mandatory when required (production default)", async () => {
  await assert.rejects(() => platformServices({ requireVerifiedIdentity: true }), /IDENTITY_VERIFIER_REQUIRED/);
  await platformServices({ requireVerifiedIdentity: true, resolveVerifiedActor: createTrustedIdentityResolver(providers()) });
});

test("caller-claimed roles never reach the policy decision when a verifier is configured", async () => {
  const seen = [];
  const shared = await platformServices({ resolveVerifiedActor: createTrustedIdentityResolver(providers()), seen });
  const result = await shared.authorization.authorizeOperation({
    requesting_domain_id: "institution_governance",
    action: "identity.register_membership",
    actor_context: { ...claim, roles: ["INSTITUTION_ADMIN", "PLATFORM_ADMIN"] },
  });
  assert.equal(result.actor.identity_assurance, "VERIFIED");
  assert.deepEqual([...seen.at(-1).actor_context.roles], ["EDUCATOR"]);
});

test("claims for another institution or tenant fail identity verification and authorization", async () => {
  const shared = await platformServices({ resolveVerifiedActor: createTrustedIdentityResolver(providers()) });
  for (const actor_context of [
    { ...claim, institution_id: "institution-b" },
    { ...claim, tenant_id: "tenant-b" },
    { ...claim, actor_ref: "actor:mallory" },
  ]) {
    await assert.rejects(
      () => shared.authorization.authorizeOperation({ requesting_domain_id: "institution_governance", action: "x", actor_context }),
      /IDENTITY_VERIFICATION_FAILED/
    );
  }
});

test("a resolver that substitutes a different institution is treated as unverified", async () => {
  const substituting = async (c) => ({ verified: true, actor_ref: c.actor_ref, tenant_id: c.tenant_id, institution_id: "institution-z", roles: [] });
  const shared = await platformServices({ resolveVerifiedActor: substituting });
  await assert.rejects(
    () => shared.authorization.authorizeOperation({ requesting_domain_id: "institution_governance", action: "x", actor_context: claim }),
    /IDENTITY_VERIFICATION_FAILED/
  );
  const throwing = await platformServices({ resolveVerifiedActor: async () => { throw new Error("boom"); } });
  await assert.rejects(
    () => throwing.authorization.authorizeOperation({ requesting_domain_id: "institution_governance", action: "x", actor_context: claim }),
    /IDENTITY_VERIFICATION_FAILED/
  );
});

test("without a verifier, identity is labelled CALLER_ASSERTED for the policy and audit", async () => {
  const seen = [];
  const shared = await platformServices({ requireVerifiedIdentity: false, seen });
  const result = await shared.authorization.authorizeOperation({ requesting_domain_id: "institution_governance", action: "x", actor_context: claim });
  assert.equal(result.actor.identity_assurance, "CALLER_ASSERTED");
  assert.equal(seen.at(-1).actor_context.identity_assurance, "CALLER_ASSERTED");
  const audit = shared.audit?.listAuditEntries ? shared.audit.listAuditEntries({ tenant_id: "tenant-a" }) : [];
  if (audit.length) {
    assert.ok(audit.some((e) => e.metadata?.identity_assurance === "CALLER_ASSERTED"));
  }
});

test("workspace and console fail closed end to end when the claimed institution is not the verified one", async () => {
  const shared = await platformServices({ resolveVerifiedActor: createTrustedIdentityResolver(providers()) });
  const orchestrator = createUniversalExperienceOrchestrator({
    identityAndInstitutions: {},
    learningAndTeaching: {},
    assessmentAndRecords: {},
    safeguardingAndTransportation: {},
    sharedServices: shared,
  });
  const forged = { ...claim, institution_id: "institution-b" };
  const ws = await orchestrator.resolveUniversalExperienceWorkspace({ context: forged, persona: "EDUCATOR" });
  assert.equal(ws.navigation.length, 0);
  assert.equal(ws.authorization_status, "INSTITUTIONAL_CONTEXT_UNRESOLVED");

  const okWs = await orchestrator.resolveUniversalExperienceWorkspace({ context: claim, persona: "EDUCATOR" });
  assert.equal(okWs.navigation.length, 4);

  const console_ = createInstitutionalConsole({ sharedServices: shared });
  const view = await console_.resolveConsole({ session: { ...forged, authenticated: true, actor_type: "HUMAN" } });
  assert.ok(view.sections.every((s) => s.status === "DENIED" && s.reason === "INSTITUTIONAL_CONTEXT_UNRESOLVED"));
});
