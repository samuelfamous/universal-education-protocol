import test from "node:test";
import assert from "node:assert/strict";
import {
DOMAIN_LIFECYCLE_STATE,
DOMAIN_IMPLEMENTATION_STATUS,
OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS,
OMNIED_RUNTIME_DOMAIN_IDS,
OMNIED_DOMAIN_TO_OFFLINE_TYPE_MAP,
createOmniEdDomainCatalog,
createOmniEdDomainPlatform
} from "../../src/domain/index.mjs";

test("Phase 38.1 & 38.2: separates 15 canonical product domains from runtime domain registrations and assigned capabilities", () => {
const catalog = createOmniEdDomainCatalog();
const canonicalDomains = catalog.listCanonicalProductDomains();
const runtimeDomains = catalog.listDomains();

// 1. Exactly 15 canonical product domains covering OmniEd's complete product scope
assert.equal(canonicalDomains.length, 15);
assert.deepEqual(
canonicalDomains.map((d) => d.canonical_domain_id),
OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS
);

// Verify previously omitted architectural domains are first-class canonical domains
for (const requiredCanonicalId of [
"laboratories_and_practical_learning",
"resources_and_content",
"integration_and_marketplace",
"security_and_trust",
"child_safeguarding_and_transportation"
]) {
const canonical = catalog.getCanonicalProductDomain(requiredCanonicalId);
assert.ok(canonical, `Missing canonical product domain "${requiredCanonicalId}"`);
assert.ok(canonical.assigned_capabilities.length >= 1);
}

// Verify every canonical product domain declares honest implementation_status and maps to >= 1 runtime domain
const validStatuses = new Set(Object.values(DOMAIN_IMPLEMENTATION_STATUS));
const coveredRuntimeIds = new Set();

for (const canonical of canonicalDomains) {
assert.ok(validStatuses.has(canonical.implementation_status));
const mappedRuntime = catalog.listRuntimeDomainsForCanonical(canonical.canonical_domain_id);
assert.ok(mappedRuntime.length >= 1, `Canonical domain "${canonical.canonical_domain_id}" has no runtime registration`);
for (const rt of mappedRuntime) {
coveredRuntimeIds.add(rt.domain_id);
}
}

// 2. Every runtime registration maps back to a canonical product domain, has disjoint namespaces, and requires UEP authorization
assert.equal(runtimeDomains.length, OMNIED_RUNTIME_DOMAIN_IDS.length);
assert.equal(coveredRuntimeIds.size, runtimeDomains.length);

const seenNamespaces = new Set();
for (const entry of runtimeDomains) {
assert.ok(catalog.getCanonicalProductDomain(entry.canonical_domain_id));
assert.equal(entry.contract.authority.requires_uep_authorization, true);
assert.equal(entry.contract.authority.can_self_authorize, false);
assert.ok(OMNIED_DOMAIN_TO_OFFLINE_TYPE_MAP[entry.domain_id]);

for (const ns of entry.contract.data_ownership.namespaces) {
assert.equal(seenNamespaces.has(ns), false, `Duplicate namespace detected: ${ns}`);
seenNamespaces.add(ns);
}
}
});

test("Phase 38.1 & 38.2: all runtime domain registrations start in topological order, evaluate readiness, and shut down cleanly", async () => {
const catalog = createOmniEdDomainCatalog();
const expectedRuntimeCount = catalog.listDomains().length;

const platform = createOmniEdDomainPlatform({
availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
domainToOfflineTypeMap: catalog.offline_type_map,
authorizeUepAction: async () => ({
permitted: true,
decision: "PERMIT",
evidence_ref: "uep-proof-catalog-test"
})
});

const registered = catalog.registerAllOnPlatform(platform);
assert.equal(registered.length, expectedRuntimeCount);

const graph = platform.registry.validateDependencyGraph();
assert.equal(graph.startup_order.length, expectedRuntimeCount);
assert.equal(graph.startup_order[0], "security_and_trust");
assert.ok(graph.startup_order.indexOf("security_and_trust") < graph.startup_order.indexOf("identity_and_access"));
assert.ok(graph.startup_order.indexOf("identity_and_access") < graph.startup_order.indexOf("institution_governance"));
assert.ok(graph.startup_order.indexOf("institution_governance") < graph.startup_order.indexOf("learner_records"));
assert.ok(graph.startup_order.indexOf("learner_records") < graph.startup_order.indexOf("child_safeguarding"));
assert.ok(graph.startup_order.indexOf("assessment") < graph.startup_order.indexOf("credentials_and_certification"));

const startResult = await platform.start();
assert.equal(startResult.started, true);
assert.equal(startResult.startup_order.length, expectedRuntimeCount);
assert.deepEqual(startResult.startup_order, graph.startup_order);
assert.equal(
platform.lifecycleManager.getDomainState("integration_and_marketplace").state,
DOMAIN_LIFECYCLE_STATE.RUNNING
);

const readiness = await platform.evaluateReadiness();
assert.equal(readiness.ready, true);
assert.equal(Object.keys(readiness.domains).length, expectedRuntimeCount);

const stopResult = await platform.stop();
assert.equal(stopResult.stopped, true);
assert.equal(stopResult.shutdown_order.length, expectedRuntimeCount);
assert.equal(stopResult.results.length, expectedRuntimeCount);
assert.ok(stopResult.results.every((result) => result.stopped === true));
assert.equal(
platform.lifecycleManager.getDomainState("security_and_trust").state,
DOMAIN_LIFECYCLE_STATE.STOPPED
);
});

