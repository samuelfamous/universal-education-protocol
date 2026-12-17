import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import { createSqliteMembershipAuthorityWriter } from "../../src/authorization/sqlite-membership-authority-writer.mjs";
import { createProductionDomainPlatform, createRequestScopedIdentity } from "../../src/domain/index.mjs";
import { createDomainCommandEndpoint, createDomainQueryEndpoint } from "../../src/runtime/domain-command-endpoint.mjs";

// Item 98: the catalogue declares record_policy_approval. Through the domain
// routes each approver records their own approval, signed in as themselves,
// and a policy is published only with those recorded approvals.

const T = "2026-12-03T00:00:00.000Z";
const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
const scope = { tenant_id: "tenant-1", institution_id: "institution-1" };
const approverRules = { approver_roles: ["PRINCIPAL", "GOVERNOR"], safeguarding_lead_roles: ["GOVERNOR"] };
const approvers = { policy_key: "governance.policy_approvers", revision: 1, rules: approverRules };

async function withWorld(run) {
  const dir = mkdtempSync(join(tmpdir(), "uep-policy-routes-"));
  const db = new DatabaseSync(join(dir, "authority.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    db.exec(`
      INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES ('tenant-1', 'Tenant One', 'active', '${T}', '${T}');
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES ('institution-1', 'Institution One', 'active', '${T}', '${T}');
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'institution-1', 'active', '${T}', '${T}');
      INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES ('tm-admin', 'tenant-1', 'admin-1', 'active', '${T}', NULL, '${T}', '${T}');
      INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES ('m-admin', 'tenant-1', 'institution-1', 'admin-1', 'active', '${T}', '${T}');
    `.replace("INSERT INTO tenant_memberships", `
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('admin-1', 'person', 'active', '${T}', '${T}'), ('p-1', 'person', 'active', '${T}', '${T}'), ('p-2', 'person', 'active', '${T}', '${T}');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('i-admin', 'admin-1', 'https://issuer.example', 'sub-admin', 'active', '${T}'), ('i-p1', 'p-1', 'https://issuer.example', 'sub-p1', 'active', '${T}'), ('i-p2', 'p-2', 'https://issuer.example', 'sub-p2', 'active', '${T}');
      INSERT INTO tenant_memberships`));
    const repository = createSqliteIdentityAuthorityRepository(db);
    const platform = await createProductionDomainPlatform({ env: {}, dataDir: dir, authorizeUepAction: permit, identityAuthorityRepository: repository, membershipAuthorityWriter: createSqliteMembershipAuthorityWriter(db) });
    const scoped = createRequestScopedIdentity({ repository });
    const command = createDomainCommandEndpoint({ requestScopedIdentity: scoped, dispatchCommand: platform.dispatchCommand });
    const query = createDomainQueryEndpoint({ requestScopedIdentity: scoped, dispatchQuery: platform.dispatchQuery });
    const as = (actor_ref, subject) => ({
      cmd: (command_name, payload) => command({ command: { actor_ref, ...scope, domain_id: command_name.includes("membership") ? "identity_and_access" : "institution_governance", command_name, payload: { ...scope, ...payload } }, authenticatedPrincipal: { verified: true, issuer: "https://issuer.example", subject } }),
      qry: (query_name, payload) => query({ query: { actor_ref, ...scope, domain_id: "institution_governance", query_name, payload: { tenant_id: "tenant-1", ...payload } }, authenticatedPrincipal: { verified: true, issuer: "https://issuer.example", subject } }),
    });
    const admin = as("admin-1", "sub-admin");
    assert.equal((await admin.cmd("register_membership", { actor_ref: "p-1", role: "PRINCIPAL" })).status, "accepted");
    assert.equal((await admin.cmd("register_membership", { actor_ref: "p-2", role: "GOVERNOR" })).status, "accepted");
    await run({ platform, admin, p1: as("p-1", "sub-p1"), p2: as("p-2", "sub-p2") });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("approvers record their own approvals through the routes and the policy is published", async () => {
  await withWorld(async ({ platform, admin, p1, p2 }) => {
    assert.ok(platform.bound_capabilities.includes("institution_governance.record_policy_approval"));
    const a1 = await p1.cmd("record_policy_approval", approvers);
    assert.equal(a1.status, "accepted", JSON.stringify(a1));
    assert.equal((await p2.cmd("record_policy_approval", approvers)).status, "accepted");
    const published = await admin.cmd("publish_policy_revision", approvers);
    assert.equal(published.status, "accepted", JSON.stringify(published));
    const active = await admin.qry("get_active_policy", { policy_key: "governance.policy_approvers" });
    assert.equal(active.data.result.found, true);
  });
});

test("a publisher cannot name approvers, and one recorded approval is not a quorum", async () => {
  await withWorld(async ({ admin, p1 }) => {
    const named = await admin.cmd("publish_policy_revision", { ...approvers, quorum_approvals: ["p-1", "p-2"] });
    assert.equal(named.status, "rejected", JSON.stringify(named));
    assert.equal(named.code, "POLICY_APPROVALS_MUST_BE_RECORDED");
    assert.equal((await p1.cmd("record_policy_approval", approvers)).status, "accepted");
    const short = await admin.cmd("publish_policy_revision", approvers);
    assert.equal(short.status, "rejected", JSON.stringify(short));
    assert.equal(short.code, "GOVERNANCE_QUORUM_REQUIRED");
    const active = await admin.qry("get_active_policy", { policy_key: "governance.policy_approvers" });
    assert.equal(active.data.result.found, false);
  });
});

test("an approver cannot backdate an approval or change what they approved", async () => {
  await withWorld(async ({ p1 }) => {
    const backdated = await p1.cmd("record_policy_approval", { ...approvers, approved_at: "2020-01-01T00:00:00Z" });
    assert.equal(backdated.status, "rejected");
    assert.equal(backdated.code, "CALLER_TIMESTAMP_REFUSED");
    assert.equal((await p1.cmd("record_policy_approval", approvers)).status, "accepted");
    const changed = await p1.cmd("record_policy_approval", { ...approvers, rules: { other: true } });
    assert.equal(changed.status, "conflict", JSON.stringify(changed));
  });
});
