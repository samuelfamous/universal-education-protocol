import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
} from "../../src/domain/index.mjs";

// Item 59: Stage 2.7 says obligations must be satisfied before protected
// execution, and no evidence may be invented. Shared authorization used to drop
// obligations on a PERMIT and to make up an evidence reference when the
// decision carried none.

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
const lastAuthAudit = (shared) => shared.audit.listAuditEntries({ tenant_id: "t1" }).filter((e) => e.service_name === "authorization").at(-1);
const obligations = [{ type: "NOTIFY_DSL" }];

test("a PERMIT that carries obligations is refused when no verifier is configured", async () => {
  const shared = await build({ permitted: true, evidence_ref: "ev-1", obligations });
  await assert.rejects(authorize(shared), /UEP_AUTHORIZATION_DENIED.*OBLIGATION_VERIFIER_UNAVAILABLE/);
  assert.equal(lastAuthAudit(shared).outcome, "DENY");
  assert.equal(lastAuthAudit(shared).metadata.obligation_status, "UNVERIFIED");
});

test("a PERMIT with obligations is refused when the verifier fails, throws or answers ambiguously", async () => {
  for (const verifyObligations of [
    async () => ({ satisfied: false, verified: true }),
    async () => ({ satisfied: true }),
    async () => { throw new Error("verifier down"); },
    async () => true,
  ]) {
    const shared = await build({ permitted: true, evidence_ref: "ev-1", obligations }, { verifyObligations });
    await assert.rejects(authorize(shared), /OBLIGATION_VERIFICATION_FAILED/);
  }
});

test("malformed obligations are refused rather than ignored", async () => {
  const shared = await build({ permitted: true, evidence_ref: "ev-1", obligations: { type: "NOTIFY_DSL" } }, { verifyObligations: async () => ({ satisfied: true, verified: true }) });
  await assert.rejects(authorize(shared), /OBLIGATIONS_MALFORMED/);
});

test("satisfied obligations permit, and the verifier sees the obligations, action and actor", async () => {
  let seen;
  const shared = await build({ permitted: true, evidence_ref: "ev-1", obligations }, {
    verifyObligations: async (input) => { seen = input; return { satisfied: true, verified: true }; },
  });
  const r = await authorize(shared);
  assert.equal(r.permitted, true);
  assert.equal(r.obligation_status, "SATISFIED");
  assert.deepEqual(seen.obligations, obligations);
  assert.equal(seen.action, "publish_lesson");
  assert.equal(seen.resource_ref, "lesson-1");
  assert.equal(seen.actor.actor_ref, "staff:teacher");
  assert.ok(Object.isFrozen(seen.obligations));
});

test("no obligations: permitted without a verifier", async () => {
  for (const extra of [{}, { obligations: [] }, { obligations: null }]) {
    const shared = await build({ permitted: true, evidence_ref: "ev-1", ...extra });
    const r = await authorize(shared);
    assert.equal(r.obligation_status, "NONE");
    assert.equal(r.evidence_ref, "ev-1");
    assert.equal(r.decision_evidence, "PROVIDED");
  }
});

test("a decision without evidence is not given an invented evidence reference", async () => {
  const shared = await build({ permitted: true });
  const r = await authorize(shared);
  assert.equal(r.evidence_ref, null);
  assert.equal(r.decision_evidence, "NOT_PROVIDED");
  assert.equal(lastAuthAudit(shared).evidence_ref, null);
  assert.equal(lastAuthAudit(shared).metadata.decision_evidence, "NOT_PROVIDED");
});

test("a DENY with obligations stays a DENY and never calls the verifier", async () => {
  let called = false;
  const shared = await build({ permitted: false, reason: "NOT_ALLOWED", obligations }, { verifyObligations: async () => { called = true; return { satisfied: true, verified: true }; } });
  await assert.rejects(authorize(shared), /NOT_ALLOWED/);
  assert.equal(called, false);
});
