import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

// Item 70: Stage 2 requires every protected operation to have a verifiable
// authority path. A PERMIT with no decision evidence cannot be verified, so
// production refuses it. Item 59 stopped inventing evidence; this item stops
// production accepting its absence.

async function build(decision, options = {}) {
  const catalog = createOmniEdDomainCatalog();
  const platformAuthorize = async () => ({ permitted: true, decision: "PERMIT", evidence_ref: "ev" });
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: platformAuthorize });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  return createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: async () => decision, requireVerifiedIdentity: false, ...options });
}

const actor = Object.freeze({ actor_ref: "staff:teacher", tenant_id: "t1", institution_id: "i1", roles: [] });
const authorize = (shared) => shared.authorization.authorizeOperation({ requesting_domain_id: "teaching_and_curriculum", action: "publish_lesson", resource_ref: "lesson-1", actor_context: actor });

test("when decision evidence is required, a PERMIT without it is refused and audited as a denial", async () => {
  for (const evidence_ref of [undefined, null, "", "   "]) {
    const shared = await build({ permitted: true, evidence_ref }, { requireDecisionEvidence: true });
    await assert.rejects(authorize(shared), /UEP_AUTHORIZATION_DENIED.*DECISION_EVIDENCE_MISSING/);
    const audit = shared.audit.listAuditEntries({ tenant_id: "t1" }).filter((e) => e.service_name === "authorization").at(-1);
    assert.equal(audit.outcome, "DENY");
  }
});

test("when decision evidence is required, a PERMIT with evidence proceeds", async () => {
  const shared = await build({ permitted: true, evidence_ref: "ev-1" }, { requireDecisionEvidence: true });
  assert.equal((await authorize(shared)).evidence_ref, "ev-1");
});

test("outside production a PERMIT without evidence is allowed but labelled NOT_PROVIDED", async () => {
  const shared = await build({ permitted: true }, { requireDecisionEvidence: false });
  assert.equal((await authorize(shared)).decision_evidence, "NOT_PROVIDED");
});

test("production requires decision evidence by default", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const shared = await build({ permitted: true });
    await assert.rejects(authorize(shared), /DECISION_EVIDENCE_MISSING/);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous;
  }
});
