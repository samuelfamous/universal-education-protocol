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
import {
  createRequestScopedIdentity,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
} from "../../src/domain/index.mjs";

// Item 95: a membership change recorded by the identity and institutions
// slice is applied to the identity authority that decides who is accepted at
// sign-in. Before this item a revocation changed only the slice's own table,
// and the revoked person's requests were still accepted.

const T = "2026-12-03T00:00:00.000Z";
const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
const admin = { actor_ref: "actor-1", tenant_id: "tenant-1", institution_id: "institution-1", roles: ["INSTITUTION_ADMIN"] };
const scope = { actor: admin, tenant_id: "tenant-1", institution_id: "institution-1" };
const principal2 = { verified: true, issuer: "https://issuer.example", subject: "subject-2" };
const claim2 = { actor_ref: "actor-2", tenant_id: "tenant-1", institution_id: "institution-1" };

async function withWorld({ authority: authorityOverride } = {}, run) {
  const dir = mkdtempSync(join(tmpdir(), "uep-membership-wt-"));
  const db = new DatabaseSync(join(dir, "authority.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    db.exec(`
      INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES ('tenant-1', 'Tenant One', 'active', '${T}', '${T}');
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES ('institution-1', 'Institution One', 'active', '${T}', '${T}');
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'institution-1', 'active', '${T}', '${T}');
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('actor-1', 'person', 'active', '${T}', '${T}');
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('actor-2', 'person', 'active', '${T}', '${T}');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('identity-1', 'actor-1', 'https://issuer.example', 'subject-1', 'active', '${T}');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('identity-2', 'actor-2', 'https://issuer.example', 'subject-2', 'active', '${T}');
      INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES ('tm-1', 'tenant-1', 'actor-1', 'active', '${T}', NULL, '${T}', '${T}');
      INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES ('m-1', 'tenant-1', 'institution-1', 'actor-1', 'active', '${T}', '${T}');
    `);
    const repository = createSqliteIdentityAuthorityRepository(db);
    const scoped = createRequestScopedIdentity({ repository });
    const catalog = createOmniEdDomainCatalog();
    const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: permit });
    catalog.registerAllOnPlatform(platform);
    await platform.start();
    const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: permit, requireVerifiedIdentity: false });
    const writer = createSqliteMembershipAuthorityWriter(db);
    const membershipAuthority = authorityOverride ? authorityOverride(writer) : writer;
    const slice = createIdentityAndInstitutionsSlice({ dbPath: join(dir, "institutions.sqlite"), sharedServices, dataBoundary: platform.dataBoundary, membershipAuthority });
    const accepted = async () => (await scoped.runWithAuthenticatedPrincipal(principal2, () => scoped.resolveVerifiedActor(claim2))).verified === true;
    const authorityStatus = () => db.prepare("SELECT status FROM institution_memberships WHERE actor_ref = 'actor-2'").get()?.status ?? "none";
    try {
      await run({ slice, accepted, authorityStatus, db });
    } finally {
      slice.close();
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a registered member is accepted at sign-in, and a revoked member no longer is", async () => {
  await withWorld({}, async ({ slice, accepted, authorityStatus }) => {
    assert.equal(await accepted(), false);
    await slice.registerMembership({ ...scope, target_actor_id: "actor-2", role: "TEACHER" });
    assert.equal(authorityStatus(), "active");
    assert.equal(await accepted(), true);
    await slice.revokeMembership({ ...scope, target_actor_id: "actor-2", reason: "Left the school." });
    assert.equal(authorityStatus(), "ended");
    assert.equal(await accepted(), false);
  });
});

test("suspension removes access and reinstatement restores it", async () => {
  await withWorld({}, async ({ slice, accepted, authorityStatus }) => {
    await slice.registerMembership({ ...scope, target_actor_id: "actor-2", role: "TEACHER" });
    await slice.suspendMembership({ ...scope, target_actor_id: "actor-2", reason: "Under review." });
    assert.equal(authorityStatus(), "suspended");
    assert.equal(await accepted(), false);
    await slice.reinstateMembership({ ...scope, target_actor_id: "actor-2", reason: "Review closed." });
    assert.equal(await accepted(), true);
  });
});

test("an invitation gives no access", async () => {
  await withWorld({}, async ({ slice, accepted, authorityStatus }) => {
    await slice.registerMembership({ ...scope, target_actor_id: "actor-2", role: "TEACHER", status: "INVITED" });
    assert.equal(authorityStatus(), "none");
    assert.equal(await accepted(), false);
  });
});

test("a person unknown to the identity authority cannot be made a member, and nothing is recorded", async () => {
  await withWorld({}, async ({ slice }) => {
    await assert.rejects(slice.registerMembership({ ...scope, target_actor_id: "actor-9", role: "TEACHER" }), /MEMBERSHIP_AUTHORITY_WRITE_FAILED: MEMBERSHIP_AUTHORITY_ACTOR_UNKNOWN/);
    assert.equal((await slice.listMemberships(scope)).length, 0);
  });
});

test("if the authority write fails, a revocation is refused and both records stay as they were", async () => {
  let failing = false;
  const flaky = (writer) => ({
    applyMembershipStatus(change) {
      if (failing) throw new Error("authority unavailable");
      return writer.applyMembershipStatus(change);
    },
  });
  await withWorld({ authority: flaky }, async ({ slice, accepted, authorityStatus }) => {
    await slice.registerMembership({ ...scope, target_actor_id: "actor-2", role: "TEACHER" });
    failing = true;
    await assert.rejects(slice.revokeMembership({ ...scope, target_actor_id: "actor-2", reason: "Left." }), /MEMBERSHIP_AUTHORITY_WRITE_FAILED/);
    const [member] = await slice.listMemberships(scope);
    assert.equal(member.status, "ACTIVE", "the slice does not claim a revocation that did not take effect");
    assert.equal(authorityStatus(), "active");
    assert.equal(await accepted(), true);
  });
});

test("revoking a member revokes their role assignments at that institution", async () => {
  await withWorld({}, async ({ slice, db }) => {
    await slice.registerMembership({ ...scope, target_actor_id: "actor-2", role: "TEACHER" });
    db.exec(`
      INSERT INTO authorization_roles (role_ref, tenant_id, scope_type, institution_id, platform_system_scope, role_key, display_name, status, created_at, updated_at)
        VALUES ('role-teacher', 'tenant-1', 'institution', 'institution-1', NULL, 'teacher', 'Teacher', 'active', '${T}', '${T}');
      INSERT INTO authorization_role_assignments (assignment_ref, role_ref, tenant_id, actor_ref, scope_type, institution_id, platform_system_scope, status, valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at)
        VALUES ('as-1', 'role-teacher', 'tenant-1', 'actor-2', 'institution', 'institution-1', NULL, 'active', '${T}', NULL, 'actor-1', 'auth-1', 'Teaching', '${T}', '${T}');
    `);
    await slice.revokeMembership({ ...scope, target_actor_id: "actor-2", reason: "Left." });
    assert.equal(db.prepare("SELECT status FROM authorization_role_assignments WHERE assignment_ref = 'as-1'").get().status, "revoked");
  });
});

test("a slice without an authority writer behaves as before, and a malformed writer is refused", async () => {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: permit });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: permit, requireVerifiedIdentity: false });
  assert.throws(() => createIdentityAndInstitutionsSlice({ sharedServices, dataBoundary: platform.dataBoundary, membershipAuthority: {} }), /MEMBERSHIP_AUTHORITY_INVALID/);
  const slice = createIdentityAndInstitutionsSlice({ sharedServices, dataBoundary: platform.dataBoundary });
  await slice.registerMembership({ ...scope, target_actor_id: "anyone", role: "TEACHER" });
  assert.equal((await slice.listMemberships(scope)).length, 1);
});
