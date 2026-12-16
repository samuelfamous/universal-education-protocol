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

// Item 93: academic terms, the policy in effect, safeguarding incidents and
// transport checkpoints reach real slices through the domain routes. Changes
// whose authority cannot yet be proven over the web stay unbound.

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

test("an academic term is configured and the policy query answers honestly before any policy exists", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const term = await cmd(r, "institution_governance", "configure_academic_term", { term_id: "2026-T1", label: "Term 1", starts_at: "2026-09-07", ends_at: "2026-12-11" });
    assert.equal(term.status, "accepted", JSON.stringify(term));
    assert.match(JSON.stringify(term.data), /2026-09-07/);
    const timed = await cmd(r, "institution_governance", "configure_academic_term", { term_id: "2026-T2", label: "Term 2", starts_at: "2027-01-04", ends_at: "2027-04-01", updated_at: "2020-01-01T00:00:00Z" });
    assert.equal(timed.status, "rejected", JSON.stringify(timed));
    assert.equal(timed.code, "CALLER_TIMESTAMP_REFUSED");
    const policy = await qry(r, "institution_governance", "get_active_policy", { policy_key: "attendance.rules" });
    assert.equal(policy.status, "accepted", JSON.stringify(policy));
    assert.equal(policy.data.result.found, false);
    assert.equal(policy.data.result.policy, null);
  });
});

test("a safeguarding incident is logged through the route and stored by the safeguarding slice", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const incident = await cmd(r, "child_safeguarding", "log_safeguarding_incident", { incident_id: "inc-1", learner_ref: "learner-1", severity: "HIGH", alert_type: "WELFARE_CONCERN", details: "Learner reported feeling unsafe on the bus." });
    assert.equal(incident.status, "accepted", JSON.stringify(incident));
    const again = await cmd(r, "child_safeguarding", "log_safeguarding_incident", { incident_id: "inc-1", learner_ref: "learner-1", severity: "LOW", alert_type: "OTHER", details: "Different text." });
    assert.notEqual(again.status, "accepted", "an incident id cannot be reused for a different record");
    const backdated = await cmd(r, "child_safeguarding", "log_safeguarding_incident", { incident_id: "inc-2", learner_ref: "learner-1", severity: "HIGH", alert_type: "WELFARE_CONCERN", details: "x", raised_at: "2020-01-01T00:00:00Z" });
    assert.equal(backdated.status, "rejected", JSON.stringify(backdated));
    assert.equal(backdated.code, "CALLER_TIMESTAMP_REFUSED");
  });
});

test("a transport checkpoint is recorded through the route", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    const cp = await cmd(r, "child_safeguarding", "record_transit_checkpoint", { event_id: "ev-1", learner_ref: "learner-1", route_id: "route-1", checkpoint_type: "BOARDED" });
    assert.equal(cp.status, "accepted", JSON.stringify(cp));
  });
});

test("changes whose authority cannot yet be proven over the web stay unbound", async () => {
  await withAuthority(async ({ repository, dir }) => {
    const r = await routes({ repository, dataDir: dir });
    for (const key of [
      "identity_and_access.register_membership",
      "identity_and_access.revoke_membership",
      "institution_governance.publish_policy_revision",
      "child_safeguarding.record_pickup_handoff",
      "child_safeguarding.verify_custody_clearance",
      "security_and_trust.record_trust_attestation",
    ]) {
      assert.ok(!r.platform.bound_capabilities.includes(key), `${key} stays unbound`);
      const [domain_id, name] = key.split(".");
      const res = await r.command({ command: { ...claim, domain_id, command_name: name, payload: { ...scope } }, authenticatedPrincipal: principal });
      assert.notEqual(res.status, "accepted");
    }
  });
});
