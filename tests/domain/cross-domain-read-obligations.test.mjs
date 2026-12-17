import test from "node:test";
import assert from "node:assert/strict";
import { createOmniEdDomainCatalog, createOmniEdDomainPlatform } from "../../src/domain/index.mjs";

// Item 72: a cross-domain read PERMIT from the data-access policy could carry
// obligations (for example, fields to withhold). The data boundary dropped
// them and did not record the decision evidence.

async function build(decision, options = {}) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" }),
    authorizeDataAccess: async () => decision,
    ...options,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  return platform.dataBoundary;
}

const actor = { actor_ref: "staff:teacher", tenant_id: "t1", institution_id: "i1" };
// Teaching reading a safeguarding-owned namespace is a cross-domain read.
const read = (boundary) => boundary.guardRead({ requesting_domain_id: "teaching_and_curriculum", namespace: "safeguarding.incidents", scope: { tenant_id: "t1", institution_id: "i1" }, actor_context: actor });
const withObligations = { permitted: true, evidence_ref: "ev-read", obligations: [{ type: "WITHHOLD_FIELDS", fields: ["details"] }] };

test("a cross-domain read with obligations is refused without a verifier", async () => {
  const boundary = await build(withObligations, { requireDecisionEvidence: false });
  await assert.rejects(read(boundary), /CROSS_DOMAIN_READ_DENIED.*OBLIGATION_VERIFIER_UNAVAILABLE/);
});

test("a cross-domain read with obligations is refused when the verifier says no or fails", async () => {
  for (const verifyObligations of [async () => ({ satisfied: false, verified: true }), async () => { throw new Error("down"); }]) {
    const boundary = await build(withObligations, { verifyObligations, requireDecisionEvidence: false });
    await assert.rejects(read(boundary), /OBLIGATION_VERIFICATION_FAILED/);
  }
});

test("a verified read is granted and records its decision evidence", async () => {
  const boundary = await build(withObligations, { verifyObligations: async () => ({ satisfied: true, verified: true }) });
  const grant = await read(boundary);
  assert.equal(grant.permitted, true);
  assert.equal(grant.evidence_ref, "ev-read");
});

test("when decision evidence is required, a cross-domain read PERMIT without it is refused", async () => {
  const boundary = await build({ permitted: true }, { requireDecisionEvidence: true });
  await assert.rejects(read(boundary), /DECISION_EVIDENCE_MISSING/);
});
