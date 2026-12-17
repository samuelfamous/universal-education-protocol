import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import { createHttpApplication } from "../../src/runtime/http-application.mjs";
import { createDomainCommandEndpoint } from "../../src/runtime/domain-command-endpoint.mjs";
import {
  createProductionDomainPlatform,
  createRequestScopedIdentity,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
} from "../../src/domain/index.mjs";

// Item 94: an academic term is created once and then changed only by naming
// the revision being changed. Before this item a second write silently
// replaced the first. Over the web, a stale change answers 409 so the caller
// reads the term again instead of retrying blindly.

const T = "2026-12-03T00:00:00.000Z";
const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
const actor = { actor_ref: "admin-01", tenant_id: "t-1", institution_id: "inst-1", roles: ["INSTITUTION_ADMIN"] };
const scope = { actor, tenant_id: "t-1", institution_id: "inst-1" };
const term = { term_id: "T1", label: "Term 1", starts_on: "2031-01-10", ends_on: "2031-04-01" };

async function slice(dbPath = ":memory:") {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: permit });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: permit, requireVerifiedIdentity: false });
  return createIdentityAndInstitutionsSlice({ dbPath, sharedServices, dataBoundary: platform.dataBoundary });
}

test("a term is created at revision 1 and changed only by naming its current revision", async () => {
  const s = await slice();
  const created = await s.configureAcademicTerm({ ...scope, ...term });
  assert.equal(created.term.revision, 1);
  const changed = await s.configureAcademicTerm({ ...scope, ...term, label: "Term 1 (revised)", expected_revision: 1 });
  assert.equal(changed.term.revision, 2);
  assert.equal(changed.term.label, "Term 1 (revised)");
});

test("a second create or a stale change is refused and the stored term is unchanged", async () => {
  const s = await slice();
  await s.configureAcademicTerm({ ...scope, ...term });
  await assert.rejects(s.configureAcademicTerm({ ...scope, ...term, label: "Overwrite" }), /ACADEMIC_TERM_REVISION_CONFLICT/);
  await s.configureAcademicTerm({ ...scope, ...term, label: "Second", expected_revision: 1 });
  await assert.rejects(s.configureAcademicTerm({ ...scope, ...term, label: "Stale", expected_revision: 1 }), /ACADEMIC_TERM_REVISION_CONFLICT/);
  await assert.rejects(s.configureAcademicTerm({ ...scope, term_id: "T9", label: "x", starts_on: "a", ends_on: "b", expected_revision: 3 }), /ACADEMIC_TERM_REVISION_CONFLICT/);
  await assert.rejects(s.configureAcademicTerm({ ...scope, ...term, expected_revision: -1 }), /INVALID_SLICE_INPUT/);
  const [stored] = (await s.listAcademicTerms({ ...scope })).terms ?? (await s.listAcademicTerms({ ...scope }));
  assert.equal(stored.label, "Second");
});

test("terms stored before revisions existed are read as revision 1", async () => {
  const dir = mkdtempSync(join(tmpdir(), "uep-term-legacy-"));
  try {
    const path = join(dir, "legacy.sqlite");
    const legacy = new DatabaseSync(path);
    legacy.exec(`CREATE TABLE governance_academic_terms (tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, term_id TEXT NOT NULL, label TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, status TEXT NOT NULL, updated_at TEXT NOT NULL, authority_evidence_ref TEXT NOT NULL, PRIMARY KEY (tenant_id, institution_id, term_id));
      INSERT INTO governance_academic_terms VALUES ('t-1', 'inst-1', 'T1', 'Old', '2030-01-01', '2030-04-01', 'ACTIVE', '${T}', 'ev-old');`);
    legacy.close();
    const s = await slice(path);
    await assert.rejects(s.configureAcademicTerm({ ...scope, ...term }), /ACADEMIC_TERM_REVISION_CONFLICT: Term T1 is at revision 1/);
    const changed = await s.configureAcademicTerm({ ...scope, ...term, expected_revision: 1 });
    assert.equal(changed.term.revision, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("over the web, a stale term change answers 409 and a current one is accepted", async () => {
  const dir = mkdtempSync(join(tmpdir(), "uep-term-http-"));
  const db = new DatabaseSync(join(dir, "authority.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    db.exec(`
      INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES ('tenant-1', 'Tenant One', 'active', '${T}', '${T}');
      INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES ('institution-1', 'Institution One', 'active', '${T}', '${T}');
      INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES ('tenant-1', 'institution-1', 'active', '${T}', '${T}');
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES ('actor-1', 'person', 'active', '${T}', '${T}');
      INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES ('identity-1', 'actor-1', 'https://issuer.example', 'subject-1', 'active', '${T}');
      INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES ('tm-1', 'tenant-1', 'actor-1', 'active', '${T}', NULL, '${T}', '${T}');
      INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES ('m-1', 'tenant-1', 'institution-1', 'actor-1', 'active', '${T}', '${T}');
    `);
    const repository = createSqliteIdentityAuthorityRepository(db);
    const platform = await createProductionDomainPlatform({ env: {}, dataDir: dir, authorizeUepAction: permit, identityAuthorityRepository: repository });
    const app = createHttpApplication({
      config: { nodeEnv: "test" },
      readinessCheck: async () => ({ ready: true }),
      authenticateRequest: async () => ({ status: "authenticated", principal: { verified: true, issuer: "https://issuer.example", subject: "subject-1" } }),
      executeDomainCommand: createDomainCommandEndpoint({ requestScopedIdentity: createRequestScopedIdentity({ repository }), dispatchCommand: platform.dispatchCommand }),
    });
    const server = createServer(app);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    try {
      const url = `http://127.0.0.1:${server.address().port}/api/v1/domain/commands`;
      const post = async (payload) => {
        const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer test" }, body: JSON.stringify({ domain_id: "institution_governance", command_name: "configure_academic_term", actor_ref: "actor-1", tenant_id: "tenant-1", institution_id: "institution-1", payload: { tenant_id: "tenant-1", institution_id: "institution-1", term_id: "T1", label: "Term 1", starts_at: "2031-01-10", ends_at: "2031-04-01", ...payload } }) });
        return { status: res.status, body: await res.json() };
      };
      assert.equal((await post({})).status, 200);
      const again = await post({ label: "Overwrite" });
      assert.equal(again.status, 409, JSON.stringify(again.body));
      assert.equal(again.body.error.code, "ACADEMIC_TERM_REVISION_CONFLICT");
      const current = await post({ label: "Revised", expected_revision: 1 });
      assert.equal(current.status, 200, JSON.stringify(current.body));
      assert.equal(current.body.data.result.term.revision, 2);
    } finally {
      await new Promise((r) => server.close(r));
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
