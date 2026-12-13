import test from "node:test";
import assert from "node:assert/strict";
import {
  OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS,
  OMNIED_RUNTIME_DOMAIN_IDS,
  OMNIED_CAPABILITY_IDS,
  createOmniEdDomainCatalog,
  createOmniEdCapabilityMap
} from "../../src/domain/index.mjs";

test("Phase 38.3: maps all 12 product-facing capability areas across all 15 canonical product domains and all 19 runtime modules", () => {
  const catalog = createOmniEdDomainCatalog();
  const capMap = createOmniEdCapabilityMap({ catalog });
  const capabilities = capMap.listCapabilities();

  assert.equal(capabilities.length, 12);
  assert.deepEqual(
    capabilities.map((c) => c.capability_id),
    OMNIED_CAPABILITY_IDS
  );

  // 1. Every single one of the 15 canonical product domains is covered by >= 1 capability
  for (const canonicalDomainId of OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS) {
    const servingCanonical = capMap.listCapabilitiesForCanonicalDomain(canonicalDomainId);
    assert.ok(servingCanonical.length >= 1, `Canonical product domain "${canonicalDomainId}" is unmapped in the 12 product capabilities`);
  }

  // 2. Every single one of the 19 runtime domain modules participates in >= 1 capability
  for (const runtimeDomainId of OMNIED_RUNTIME_DOMAIN_IDS) {
    const servingRuntime = capMap.listCapabilitiesForDomain(runtimeDomainId);
    assert.ok(servingRuntime.length >= 1, `Runtime domain module "${runtimeDomainId}" is unmapped in the 12 product capabilities`);
  }

  // Spot-check multi-domain cooperation without ownership collapse
  const safeguardingCap = capMap.getCapability("child_safeguarding_and_custody");
  assert.equal(safeguardingCap.primary_canonical_domain_id, "child_safeguarding_and_transportation");
  assert.ok(safeguardingCap.entry_commands.includes("record_transit_checkpoint"));

  const labCap = capMap.getCapability("laboratories_and_practical_sessions");
  assert.equal(labCap.primary_canonical_domain_id, "laboratories_and_practical_learning");
});

