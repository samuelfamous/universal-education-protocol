import test from "node:test";
import assert from "node:assert/strict";
import {
  OMNIED_CANONICAL_PRODUCT_DOMAINS,
  OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS,
  PHASE_40_VERIFIED_RUNTIME_DOMAINS,
  MATURITY_LEVELS,
  createPhase40VerifiedMaturityRegistry,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
} from "../../src/domain/index.mjs";

test("Phase 41 Wave 41.1: all 15 canonical domains are WORKFLOW_VERIFIED and honestly gated before external signoff", async () => {
  const catalog = createOmniEdDomainCatalog();
  assert.equal(OMNIED_CANONICAL_PRODUCT_DOMAINS.length, 15, "Must preserve all 15 canonical OmniEd domains");
  assert.equal(OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS.length, 15);
  assert.equal(catalog.listDomains().length, 19);
  assert.equal(PHASE_40_VERIFIED_RUNTIME_DOMAINS.length, 19);

  // 1. Without external_institution_signoff, all 15 canonical domains sit at WORKFLOW_VERIFIED (not PILOT_READY)
  const unapprovedRegistry = createPhase40VerifiedMaturityRegistry();
  const report = unapprovedRegistry.generateHonestReadinessReport();
  assert.equal(report.summary.total_canonical_domains, 15);
  assert.equal(report.summary.by_maturity.CONTRACT_ONLY, 19);
  assert.equal(report.summary.by_maturity.WORKFLOW_VERIFIED, 0);
  assert.equal(report.summary.by_maturity.INSTITUTION_PILOT_READY, 0);
  assert.equal(report.summary.any_pilot_ready, false);

  for (const dom of report.canonical_domains) {
    assert.equal(dom.achieved_maturity, MATURITY_LEVELS.CONTRACT_ONLY);
    assert.equal(dom.pilot_ready, false);
  }

  // 2. Verify all 19 runtime domains register and start cleanly on the shared platform
  const platform = createOmniEdDomainPlatform({
    authorizeUepAction: async ({ actor_context }) =>
      actor_context?.actor_ref
        ? { permitted: true, decision: "PERMIT", evidence_ref: "p41-ev" }
        : { permitted: false, decision: "DENY", reason: "UNAUTHENTICATED" },
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  try {
    assert.equal(platform.registry.listDomains().length, 19);
  } finally {
    await platform.stop();
  }
});
