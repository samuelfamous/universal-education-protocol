import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import { markTestSecurityProvider } from "../../src/security/provider-assurance.mjs";
import { createApplicationComposition } from "../../src/runtime/application-composition.mjs";

// Item 88: the domain command and query routes are composed from production
// configuration. Identity comes from the same identity authority repository
// the bearer authenticator uses.

function createDependencies() {
  const identityAuthorityRepository = {
    resolveActorByExternalIdentity() {},
    resolveTenantForActor() {},
    resolveTenantAuthorityRevision() {},
    resolveResource() {},
    resolveInstitutionMembership() {},
    resolvePlatformSystemAuthority() {},
    resolveServicePrincipal() {}
  };

  const eventLedgerRepository = {
    appendFencedSubmission() {},
    getEventIdentity() {},
    getSubmissionsByEventId() {},
    appendDispositionTransition() {},
    getDispositionHistory() {}
  };

  const policyAuthorityRepository = {
    resolvePolicySet() {},
    resolvePolicySetByRef() {},
    resolvePolicyVersion() {},
    listPolicyVersions() {},
    listPolicyApprovals() {},
    listPolicyReferences() {},
    listPublicationEvents() {}
  };

  const policyAuthorityOptions = {
    resolvePolicyKey() {},
    verifyPublicationEvent() {},
    verifyApprovals() {},
    checkPolicyRevocation() {}
  };

  const policyInformationProviders = {
    permissions() {},
    relationships() {},
    restrictions() {},
    delegations() {}
  };

  return {
    oidcOptions: {
      issuer: "https://identity.example.test",
      audience: "uep-api",
      jwksUri: "https://identity.example.test/.well-known/jwks.json"
    },
    identityAuthorityRepository,
    eventLedgerRepository,
    policyAuthorityRepository,
    policyAuthorityOptions,
    policyInformationProviders,
    policyEvaluator() {},
    resolveSubmissionContext() {},
    verifyAuthenticity() {},
    checkRevocation() {},
    verifyDependencySnapshot() {},
    verifyObligations() {}
  };
}


function platform(seen = []) {
  return {
    async dispatchCommand(req) { seen.push(req); return { dispatch_id: "d-1", authoritative_acceptance: true, data: { ok: true } }; },
    async dispatchQuery(req) { seen.push(req); return { dispatch_id: "d-2", data: { rows: [] } }; },
  };
}

test("without a domain platform, no domain routes are composed", () => {
  const app = createApplicationComposition(createDependencies());
  assert.equal(app.executeDomainCommand, undefined);
  assert.equal(app.executeDomainQuery, undefined);
});

test("a domain platform must offer both dispatchers and must not be a test fixture", () => {
  assert.throws(() => createApplicationComposition({ ...createDependencies(), domainPlatform: { async dispatchCommand() {} } }), /domainPlatform\.dispatchQuery must be a function/);
  assert.throws(() => createApplicationComposition({ ...createDependencies(), domainPlatform: markTestSecurityProvider(platform()) }), /test fixture/);
});

test("composed domain routes resolve identity from the identity authority repository", async () => {
  const T = "2026-12-03T00:00:00.000Z";
  const dir = mkdtempSync(join(tmpdir(), "uep-domain-compose-"));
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
    const seen = [];
    const app = createApplicationComposition({ ...createDependencies(), identityAuthorityRepository: createSqliteIdentityAuthorityRepository(db), domainPlatform: platform(seen) });
    const principal = { verified: true, issuer: "https://issuer.example", subject: "subject-1" };
    const claim = { actor_ref: "actor-1", tenant_id: "tenant-1", institution_id: "institution-1" };
    const ok = await app.executeDomainCommand({ command: { ...claim, domain_id: "classroom_attendance", command_name: "record_attendance_mark", payload: {} }, requestId: "r-1", authenticatedPrincipal: principal });
    assert.equal(ok.status, "accepted");
    assert.equal(seen[0].actor_context.identity_assurance, "VERIFIED");
    const q = await app.executeDomainQuery({ query: { ...claim, domain_id: "classroom_attendance", query_name: "get_session_attendance", payload: {} }, requestId: "r-2", authenticatedPrincipal: principal });
    assert.equal(q.status, "accepted");
    const wrong = await app.executeDomainCommand({ command: { ...claim, institution_id: "institution-2", domain_id: "classroom_attendance", command_name: "record_attendance_mark", payload: {} }, requestId: "r-3", authenticatedPrincipal: principal });
    assert.equal(wrong.status, "denied");
    assert.equal(seen.length, 2);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
