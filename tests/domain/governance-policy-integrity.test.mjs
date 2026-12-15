import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
} from "../../src/domain/index.mjs";

const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });

// Each slice's clock, so a test can set when a policy is published.
const clocks = new WeakMap();

async function buildSlice(dbPath = ":memory:", clock = { t: Date.now() }) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: permit,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: permit });
  const slice = createIdentityAndInstitutionsSlice({ dbPath, sharedServices, dataBoundary: platform.dataBoundary, now: () => clock.t });
  clocks.set(slice, clock);
  return slice;
}

// Approvers must be active members and the approver policy must exist first.
async function withApprovers(slice, { bootstrap = true } = {}) {
  // Publication times come from the slice's clock.
  clocks.get(slice).t = Date.parse("2026-01-01T00:00:00Z");
  for (const [target_actor_id, role] of [["p-1", "PRINCIPAL"], ["p-2", "GOVERNOR"], ["principal-01", "PRINCIPAL"], ["dsl-1", "SAFEGUARDING_LEAD"], ["clerk-1", "CLERK"]]) {
    await slice.registerMembership({ actor, tenant_id: "t-1", institution_id: "inst-1", target_actor_id, role });
  }
  if (bootstrap) {
    await slice.publishPolicyRevision({
      actor, tenant_id: "t-1", institution_id: "inst-1",
      policy_key: "governance.policy_approvers", revision: 1, quorum_approvals: ["p-1", "p-2"],
      rules: { approver_roles: ["PRINCIPAL", "GOVERNOR", "SAFEGUARDING_LEAD"], safeguarding_lead_roles: ["SAFEGUARDING_LEAD"] },
    });
  }
  return slice;
}

const actor = { actor_ref: "admin-01", tenant_id: "t-1", institution_id: "inst-1", roles: ["INSTITUTION_ADMIN"] };
const base = { actor, tenant_id: "t-1", institution_id: "inst-1", policy_key: "attendance.rules", rules: { mode: "x" } };

test("the same approver cannot be counted twice toward quorum", async () => {
  const slice = await buildSlice();
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["principal-01", "principal-01"] }),
    /GOVERNANCE_QUORUM_DUPLICATE_APPROVER/
  );
});

test("the publisher cannot approve their own policy revision", async () => {
  const slice = await buildSlice();
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["admin-01", "principal-01"] }),
    /GOVERNANCE_SELF_APPROVAL_FORBIDDEN/
  );
});

test("empty approver entries are rejected", async () => {
  const slice = await buildSlice();
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["principal-01", ""] }),
    /INVALID_SLICE_INPUT/
  );
});

test("a revision with a future effective date does not replace the one in effect", async () => {
  const slice = await withApprovers(await buildSlice());
  clocks.get(slice).t = Date.parse("2026-09-01T00:00:00Z");
  await slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["p-1", "p-2"] });
  clocks.get(slice).t = Date.parse("2026-10-01T00:00:00Z");
  await slice.publishPolicyRevision({
    ...base,
    revision: 2,
    quorum_approvals: ["p-1", "p-2"],
    effective_from: "2027-01-05T00:00:00Z",
  });
  const before = await slice.getActivePolicyRevision({ ...base, as_of: "2026-12-01T00:00:00Z" });
  assert.equal(before.policy.revision, 1);
  const after = await slice.getActivePolicyRevision({ ...base, as_of: "2027-01-05T00:00:00Z" });
  assert.equal(after.policy.revision, 2);
  assert.equal(after.policy.effective_from, "2027-01-05T00:00:00Z");
  const none = await slice.getActivePolicyRevision({ ...base, as_of: "2026-08-01T00:00:00Z" });
  assert.equal(none.found, false);
});

test("a database created before effective dates is migrated and its revisions stay in effect", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-gov-"));
  const dbPath = path.join(dir, "legacy.sqlite");
  const legacy = new DatabaseSync(dbPath);
  legacy.exec(`CREATE TABLE governance_policy_revisions (
    tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, policy_key TEXT NOT NULL, revision INTEGER NOT NULL,
    quorum_approvals_json TEXT NOT NULL, rules_json TEXT NOT NULL, published_at TEXT NOT NULL, authority_evidence_ref TEXT NOT NULL,
    PRIMARY KEY (tenant_id, institution_id, policy_key, revision))`);
  legacy
    .prepare("INSERT INTO governance_policy_revisions VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run("t-1", "inst-1", "attendance.rules", 1, '["p-1","p-2"]', "{}", "2026-09-01T00:00:00Z", "ev-legacy");
  legacy.close();

  const slice = await buildSlice(dbPath);
  const active = await slice.getActivePolicyRevision({ ...base, as_of: "2026-12-01T00:00:00Z" });
  assert.equal(active.policy.revision, 1);
  assert.equal(active.policy.effective_from, "2026-09-01T00:00:00Z");
  slice.close();
});

test("approvers must be active members of the institution", async () => {
  const slice = await withApprovers(await buildSlice());
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["p-1", "stranger-9"] }),
    /GOVERNANCE_APPROVER_NOT_ACTIVE_MEMBER/
  );
  await slice.revokeMembership({ actor, tenant_id: "t-1", institution_id: "inst-1", target_actor_id: "p-2", reason: "Left the board" });
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["p-1", "p-2"] }),
    /GOVERNANCE_APPROVER_NOT_ACTIVE_MEMBER/
  );
});

test("no other policy can be published before the approver policy exists", async () => {
  const slice = await withApprovers(await buildSlice(), { bootstrap: false });
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["p-1", "p-2"] }),
    /GOVERNANCE_APPROVER_POLICY_REQUIRED/
  );
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, policy_key: "governance.policy_approvers", revision: 1, quorum_approvals: ["p-1", "p-2"], rules: {} }),
    /approver_roles/
  );
});

test("only roles named in the approver policy may approve", async () => {
  const slice = await withApprovers(await buildSlice());
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["p-1", "clerk-1"] }),
    /GOVERNANCE_APPROVER_ROLE_NOT_PERMITTED/
  );
  const ok = await slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["p-1", "principal-01"] });
  assert.equal(ok.policy.revision, 1);
});

test("safeguarding policies need the safeguarding lead among the approvers", async () => {
  const slice = await withApprovers(await buildSlice());
  const safeguarding = { ...base, policy_key: "safeguarding.pickup" };
  await assert.rejects(
    () => slice.publishPolicyRevision({ ...safeguarding, revision: 1, quorum_approvals: ["p-1", "p-2"] }),
    /GOVERNANCE_SAFEGUARDING_LEAD_APPROVAL_REQUIRED/
  );
  const ok = await slice.publishPolicyRevision({ ...safeguarding, revision: 1, quorum_approvals: ["p-1", "dsl-1"] });
  assert.equal(ok.policy.policy_key, "safeguarding.pickup");
});
