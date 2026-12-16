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
import { createOmniEdDomainCatalog } from "../../src/domain/omnied-domain-catalog.mjs";
import { createDomainCommandEndpoint, createDomainQueryEndpoint } from "../../src/runtime/domain-command-endpoint.mjs";

// Item 91: more catalogue capabilities are bound to slice methods. Each new
// binding is exercised end to end through the command and query routes, and
// the capabilities still unbound are listed and refused.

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

const scope = { tenant_id: "tenant-1", institution_id: "institution-1" };
const cmd = (r, domain_id, command_name, payload) => r.command({ command: { ...claim, domain_id, command_name, payload: { ...scope, ...payload } }, authenticatedPrincipal: principal });
const qry = (r, domain_id, query_name, payload) => r.query({ query: { ...claim, domain_id, query_name, payload: { tenant_id: "tenant-1", ...payload } }, authenticatedPrincipal: principal });

test("lab observations and compliance reporting run through the routes", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const obs = await cmd(r, "laboratories_and_practical_learning", "record_lab_observation", { lab_session_id: "lab-1", learner_ref: "learner-1", safety_cleared: true, notes: "Goggles checked." });
    assert.equal(obs.status, "accepted", JSON.stringify(obs));
    const session = await qry(r, "laboratories_and_practical_learning", "get_lab_session", { lab_session_id: "lab-1" });
    assert.equal(session.status, "accepted", JSON.stringify(session));
    assert.match(JSON.stringify(session.data.result), /learner-1/);
    const report = await cmd(r, "analytics_and_reporting", "generate_compliance_report", { report_code: "TERM_SUMMARY", period_ref: "2026-T1" });
    assert.equal(report.status, "accepted", JSON.stringify(report));
    const indicators = await qry(r, "analytics_and_reporting", "get_cohort_indicators", { cohort_id: "cohort-1" });
    assert.equal(indicators.status, "accepted", JSON.stringify(indicators));
  });
});

test("operations tasks and content bundles run through the routes and survive a restart", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const task = await cmd(r, "institutional_operations", "record_operations_task", { facility_ref: "block-a", task_code: "POWER_BACKUP_CHECK", cycle_ref: "2026-W50", status_label: "VERIFIED_OK" });
    assert.equal(task.status, "accepted", JSON.stringify(task));
    const bundle = await cmd(r, "resources_and_content", "register_content_bundle", { bundle_id: "bnd-1", subject_code: "SCI-101", content_digest: "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", size_bytes: 4 });
    assert.equal(bundle.status, "accepted", JSON.stringify(bundle));
    const restarted = await routes({ repository, dataDir: dir });
    const tasks = await qry(restarted, "institutional_operations", "list_operations_tasks", { facility_ref: "block-a" });
    assert.equal(tasks.status, "accepted", JSON.stringify(tasks));
    assert.match(JSON.stringify(tasks.data.result), /POWER_BACKUP_CHECK/);
    const got = await qry(restarted, "resources_and_content", "get_content_bundle", { bundle_id: "bnd-1" });
    assert.equal(got.status, "accepted", JSON.stringify(got));
    assert.match(JSON.stringify(got.data.result), /bnd-1/);
  });
});

test("a family notice is stored as UNVERIFIED when no guardian authority is configured", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const notice = await cmd(r, "family_communication", "record_family_notice", { notice_ref: "n-1", learner_ref: "learner-1", guardian_ref: "guardian-1", topic: "TERM_EXAM_SCHEDULE" });
    assert.equal(notice.status, "accepted", JSON.stringify(notice));
    const listed = await qry(r, "family_communication", "list_family_notices", { learner_ref: "learner-1" });
    assert.equal(listed.status, "accepted", JSON.stringify(listed));
    assert.match(JSON.stringify(listed.data.result), /UNVERIFIED/);
    assert.doesNotMatch(JSON.stringify(listed.data.result), /"VERIFIED"/);
  });
});

test("AI interactions are recorded only for the verified actor", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const hint = { session_id: "ai-1", actor_role: "LEARNER", interaction_type: "TUTORING_HINT", prompt_digest: "sha256:prompt-1", guidance_summary: "Factor first." };
    const other = await cmd(r, "ai_learning_companion", "record_ai_interaction", { ...hint, actor_ref: "actor-2" });
    assert.notEqual(other.status, "accepted", JSON.stringify(other));
    const own = await cmd(r, "ai_learning_companion", "record_ai_interaction", { ...hint, actor_ref: "actor-1" });
    assert.equal(own.status, "accepted", JSON.stringify(own));
    const summary = await qry(r, "ai_learning_companion", "get_ai_session_summary", { session_id: "ai-1" });
    assert.equal(summary.status, "accepted", JSON.stringify(summary));
  });
});

test("external connectors are registered and read through the routes", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const conn = await cmd(r, "integration_and_marketplace", "register_external_connector", { connector_id: "conn-1", vendor_ref: "vendor:open-sis", connector_type: "SIS_ADAPTER", scope_digest: "sha256:d2a47c515d3dfdb29e5929c459c317d28dcae6c3c07fa7f78112441b6bacae1b", contract_id: "uep-sis-sync", contract_versions: ["1.0.0"], credential_ref: "secret-store:conn-1" });
    assert.equal(conn.status, "accepted", JSON.stringify(conn));
    const got = await qry(r, "integration_and_marketplace", "get_external_connector", { connector_id: "conn-1" });
    assert.equal(got.status, "accepted", JSON.stringify(got));
    assert.match(JSON.stringify(got.data.result), /conn-1/);
  });
});

test("a payload for another institution is refused by the new bindings too", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const sent = await cmd(r, "institutional_operations", "record_operations_task", { facility_ref: "block-a", task_code: "X", cycle_ref: "c", status_label: "OK", institution_id: "institution-2" });
    assert.notEqual(sent.status, "accepted");
    const tasks = await qry(r, "institutional_operations", "list_operations_tasks", { facility_ref: "block-a" });
    assert.equal(tasks.status, "accepted", JSON.stringify(tasks));
    assert.doesNotMatch(JSON.stringify(tasks.data.result), /block-a/);
  });
});

test("the capabilities still unbound are listed and refused", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const catalog = createOmniEdDomainCatalog();
    const all = [];
    for (const d of catalog.listDomains()) {
      const caps = d.contract.capabilities;
      for (const c of Object.keys(caps.commands ?? {})) all.push({ kind: "command", key: `${d.domain_id}.${c}` });
      for (const q of Object.keys(caps.queries ?? {})) all.push({ kind: "query", key: `${d.domain_id}.${q}` });
    }
    assert.ok(all.length > r.platform.bound_capabilities.length);
    for (const b of r.platform.bound_capabilities) assert.ok(all.some((x) => x.key === b), `bound capability ${b} is in the catalogue`);
    const unbound = all.filter((x) => !r.platform.bound_capabilities.includes(x.key));
    assert.ok(unbound.length > 0);
    for (const u of unbound) {
      const [domain_id, name] = u.key.split(".");
      const res = u.kind === "command"
        ? await r.command({ command: { ...claim, domain_id, command_name: name, payload: { ...scope } }, authenticatedPrincipal: principal })
        : await r.query({ query: { ...claim, domain_id, query_name: name, payload: { tenant_id: "tenant-1" } }, authenticatedPrincipal: principal });
      assert.notEqual(res.status, "accepted", `${u.key} must not be accepted while unbound`);
    }
  });
});
