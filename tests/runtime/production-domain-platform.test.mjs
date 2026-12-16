import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import { createProductionDomainPlatform, createRequestScopedIdentity } from "../../src/domain/index.mjs";
import { createDomainCommandEndpoint, createDomainQueryEndpoint } from "../../src/runtime/domain-command-endpoint.mjs";

// Item 89: the web routes reach real, file-backed domain slices. Commands
// and queries are bound to slice methods; slices verify identity in the same
// request scope the route opened; data survives a restart.

const T = "2026-12-03T00:00:00.000Z";
const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
const principal = { verified: true, issuer: "https://issuer.example", subject: "subject-1" };
const claim = { actor_ref: "actor-1", tenant_id: "tenant-1", institution_id: "institution-1" };

async function withAuthority(run) {
  const dir = mkdtempSync(join(tmpdir(), "uep-prod-domain-"));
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
    await run({ repository: createSqliteIdentityAuthorityRepository(db), dir });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

async function routes({ repository, dataDir }) {
  const platform = await createProductionDomainPlatform({ env: {}, dataDir, authorizeUepAction: permit, identityAuthorityRepository: repository });
  const scoped = createRequestScopedIdentity({ repository });
  return {
    platform,
    command: createDomainCommandEndpoint({ requestScopedIdentity: scoped, dispatchCommand: platform.dispatchCommand }),
    query: createDomainQueryEndpoint({ requestScopedIdentity: scoped, dispatchQuery: platform.dispatchQuery }),
  };
}

test("a fee receipt sent through the route is stored by the finance slice and survives a restart", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const first = await routes({ repository, dataDir: dir });
    const receipt = { receipt_ref: "r-1", learner_ref: "learner-1", amount_minor: 5000, currency: "NGN", tenant_id: "tenant-1", institution_id: "institution-1" };
    const sent = await first.command({ command: { ...claim, domain_id: "finance_and_bursary", command_name: "record_fee_receipt", payload: receipt }, authenticatedPrincipal: principal });
    assert.equal(sent.status, "accepted", JSON.stringify(sent));
    const restarted = await routes({ repository, dataDir: dir });
    const balance = await restarted.query({ query: { ...claim, domain_id: "finance_and_bursary", query_name: "get_learner_fee_balance", payload: { learner_ref: "learner-1", tenant_id: "tenant-1" } }, authenticatedPrincipal: principal });
    assert.equal(balance.status, "accepted", JSON.stringify(balance));
    assert.equal(balance.data.result.receipt_count, 1);
  });
});

test("collaboration notes and attendance marks reach their slices", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const note = { thread_id: "th-1", note_seq: 1, contributor_ref: "actor-1", summary: "Plan agreed.", tenant_id: "tenant-1", institution_id: "institution-1" };
    assert.equal((await r.command({ command: { ...claim, domain_id: "collaboration", command_name: "post_collaboration_note", payload: note }, authenticatedPrincipal: principal })).status, "accepted");
    const listed = await r.query({ query: { ...claim, domain_id: "collaboration", query_name: "list_thread_notes", payload: { thread_id: "th-1", tenant_id: "tenant-1" } }, authenticatedPrincipal: principal });
    assert.equal(listed.status, "accepted", JSON.stringify(listed));
    const mark = { mark_id: "m-1", session_id: "s-1", learner_ref: "learner-1", status: "PRESENT", tenant_id: "tenant-1", institution_id: "institution-1" };
    const marked = await r.command({ command: { ...claim, domain_id: "classroom_attendance", command_name: "record_attendance_mark", payload: mark }, authenticatedPrincipal: principal });
    assert.equal(marked.status, "accepted", JSON.stringify(marked));
  });
});

test("a payload for another institution is refused before any slice runs", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const receipt = { receipt_ref: "r-1", learner_ref: "learner-1", amount_minor: 5000, currency: "NGN", tenant_id: "tenant-1", institution_id: "institution-2" };
    const sent = await r.command({ command: { ...claim, domain_id: "finance_and_bursary", command_name: "record_fee_receipt", payload: receipt }, authenticatedPrincipal: principal });
    assert.notEqual(sent.status, "accepted");
  });
});

test("a slice called outside a request scope cannot verify identity", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const { platform } = await routes({ repository, dataDir: dir });
    const receipt = { receipt_ref: "r-9", learner_ref: "learner-1", amount_minor: 1, currency: "NGN", tenant_id: "tenant-1", institution_id: "institution-1" };
    await assert.rejects(platform.dispatchCommand({ domain_id: "finance_and_bursary", command_name: "record_fee_receipt", actor_context: { ...claim, authenticated: true }, payload: receipt }), /IDENTITY_VERIFICATION_FAILED|UEP_AUTHORIZATION_DENIED/);
  });
});

test("production needs a data directory, a policy decision and the identity repository", async () => {
  await withAuthority(async ({ repository }) => {
    await assert.rejects(createProductionDomainPlatform({ env: { NODE_ENV: "production" }, authorizeUepAction: permit, identityAuthorityRepository: repository }), /DOMAIN_DATA_DIR_REQUIRED/);
    await assert.rejects(createProductionDomainPlatform({ env: {}, dataDir: "/no/such/dir", authorizeUepAction: permit, identityAuthorityRepository: repository }), /DOMAIN_DATA_DIR_MISSING/);
    await assert.rejects(createProductionDomainPlatform({ env: {}, identityAuthorityRepository: repository }), /DOMAIN_POLICY_DECISION_REQUIRED/);
    await assert.rejects(createProductionDomainPlatform({ env: {}, authorizeUepAction: permit }), /REQUEST_IDENTITY_REPOSITORY_REQUIRED/);
  });
});
