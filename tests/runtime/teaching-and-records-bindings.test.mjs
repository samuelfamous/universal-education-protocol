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

// Item 92: teaching, learning progress, transcripts and credentials reach
// real slices through the domain routes. Authorship comes from the verified
// actor, and revisions are compared rather than overwritten.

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

test("curriculum units and lesson plans are recorded and read back through the routes", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const unit = await cmd(r, "teaching_and_curriculum", "publish_curriculum_unit", { unit_id: "u-1", subject_code: "MATH", grade_band: "JSS1", title: "Fractions" });
    assert.equal(unit.status, "accepted", JSON.stringify(unit));
    const plan = { educator_ref: "actor-1", lesson_id: "l-1", plan_revision: 1, title: "Adding fractions", course_code: "MATH-1" };
    const first = await cmd(r, "teaching_and_curriculum", "record_lesson_plan", plan);
    assert.equal(first.status, "accepted", JSON.stringify(first));
    const restarted = await routes({ repository, dataDir: dir });
    const got = await qry(restarted, "teaching_and_curriculum", "get_lesson_plan", { lesson_id: "l-1" });
    assert.equal(got.status, "accepted", JSON.stringify(got));
    assert.equal(got.data.result.title, "Adding fractions");
    assert.equal(got.data.result.revision, 1);
  });
});

test("a lesson plan edit must name the next revision, so two edits cannot overwrite each other", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const plan = { educator_ref: "actor-1", lesson_id: "l-2", plan_revision: 1, title: "v1", course_code: "MATH-1" };
    assert.equal((await cmd(r, "teaching_and_curriculum", "record_lesson_plan", plan)).status, "accepted");
    assert.equal((await cmd(r, "teaching_and_curriculum", "record_lesson_plan", { ...plan, plan_revision: 2, title: "v2" })).status, "accepted");
    const stale = await cmd(r, "teaching_and_curriculum", "record_lesson_plan", { ...plan, plan_revision: 2, title: "stale" });
    assert.notEqual(stale.status, "accepted");
    const got = await qry(r, "teaching_and_curriculum", "get_lesson_plan", { lesson_id: "l-2" });
    assert.equal(got.data.result.title, "v2");
    assert.equal(got.data.result.revision, 2);
  });
});

test("a lesson plan naming another educator is refused and nothing is stored", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const sent = await cmd(r, "teaching_and_curriculum", "record_lesson_plan", { educator_ref: "actor-2", lesson_id: "l-3", plan_revision: 1, title: "x", course_code: "MATH-1" });
    assert.notEqual(sent.status, "accepted");
    const got = await qry(r, "teaching_and_curriculum", "get_lesson_plan", { lesson_id: "l-3" });
    assert.notEqual(got.status, "accepted");
  });
});

test("transcript entries are recorded and appear in the learner profile", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const missing = await cmd(r, "learner_records", "record_transcript_entry", { learner_ref: "learner-1", term_id: "2026-T1", entry_ref: "te-0", course_code: "MATH-1", grade: "A" });
    assert.equal(missing.status, "rejected", JSON.stringify(missing));
    assert.equal(missing.code, "INVALID_FIELD");
    const entry = await cmd(r, "learner_records", "record_transcript_entry", { learner_ref: "learner-1", term_id: "2026-T1", entry_ref: "te-1", course_code: "MATH-1", grade: "A", credits: 3 });
    assert.equal(entry.status, "accepted", JSON.stringify(entry));
    const restarted = await routes({ repository, dataDir: dir });
    const profile = await qry(restarted, "learner_records", "get_learner_profile", { learner_ref: "learner-1" });
    assert.equal(profile.status, "accepted", JSON.stringify(profile));
    assert.match(JSON.stringify(profile.data.result), /te-1/);
  });
});

test("learner mastery and credential verification answer honestly when nothing is recorded", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const mastery = await qry(r, "learning_progress", "get_learner_mastery", { learner_ref: "learner-1" });
    assert.equal(mastery.status, "accepted", JSON.stringify(mastery));
    assert.deepEqual([...mastery.data.result], []);
    const cred = await qry(r, "credentials_and_certification", "verify_credential", { credential_id: "cred-unknown" });
    assert.equal(cred.status, "accepted", JSON.stringify(cred));
    assert.equal(cred.data.result.verified, false);
    assert.equal(cred.data.result.reason, "NOT_FOUND");
  });
});

test("contract gaps stay unbound: issuing credentials, recording scores and recording learning progress", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    for (const key of ["credentials_and_certification.issue_credential", "assessment.record_score", "learning_progress.record_learning_progress"]) {
      assert.ok(!r.platform.bound_capabilities.includes(key), `${key} stays unbound`);
    }
  });
});
