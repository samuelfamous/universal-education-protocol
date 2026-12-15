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

async function buildSlice(dbPath = ":memory:") {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: permit,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: permit });
  return createIdentityAndInstitutionsSlice({ dbPath, sharedServices, dataBoundary: platform.dataBoundary });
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
  const slice = await buildSlice();
  await slice.publishPolicyRevision({ ...base, revision: 1, quorum_approvals: ["p-1", "p-2"], published_at: "2026-09-01T00:00:00Z" });
  await slice.publishPolicyRevision({
    ...base,
    revision: 2,
    quorum_approvals: ["p-1", "p-2"],
    published_at: "2026-10-01T00:00:00Z",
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
