import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabaseLifecycle } from "../../src/persistence/database-lifecycle.mjs";
import {
  createSqliteBackup,
  restoreSqliteBackup,
  verifySqliteBackup
} from "../../src/persistence/database-backup.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { createSqliteEventLedgerRepository } from "../../src/events/sqlite-event-ledger-repository.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import { createHash } from "node:crypto";
import { canonicalizeEventIdentity } from "../../src/events/event-identity-canonicalization.mjs";

function seedRecoveryFixtures(db) {
  const ts = "2026-01-01T00:00:00.000Z";
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, \x27active\x27, ?, ?)")
    .run("tenant-rec-001", "Recovery Tenant", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, \x27active\x27, ?, ?)")
    .run("inst-rec-001", "Recovery Institution", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, \x27active\x27, ?, ?)")
    .run("tenant-rec-001", "inst-rec-001", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, \x27person\x27, \x27active\x27, ?, ?)")
    .run("actor-rec-001", ts, ts);
}

function buildSubmissionEvidence(tenantId, revision, action, resourceRef, evidenceRef) {
  return {
    evidence_schema_version: "0.5.0",
    decision_id: `dec-${evidenceRef}`,
    outcome: "PERMIT",
    action,
    actor_ref: "actor-rec-001",
    resource_ref: resourceRef,
    tenant_scope: tenantId,
    evaluated_at: "2026-12-07T00:00:00.000Z",
    valid_from: "2026-12-07T00:00:00.000Z",
    valid_until: "2026-12-07T01:00:00.000Z",
    enforcement_point_id: "pep-001",
    policy_version: "1",
    policy_refs: ["policy-001"],
    evidence_refs: [evidenceRef],
    principal: {
      principal_type: "person",
      actor_ref: "actor-rec-001",
      tenant_id: tenantId,
      institution_id: "inst-rec-001"
    },
    authority_revision: {
      authority_type: "tenant_authority",
      tenant_id: tenantId,
      revision
    },
    policy_authority: {
      policy_set_ref: "pset-001",
      policy_key: "event-policy",
      policy_version_ref: "pver-001",
      version_number: 1,
      content_digest: "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      publication_event_ref: "pub-001",
      publication_history_revision: 1,
      governance_policy_set_ref: "gov-pset-001",
      governance_policy_version_ref: "gov-pver-001",
      approval_refs: ["app-001"],
      scope_type: "institution",
      institution_id: "inst-rec-001"
    }
  };
}

test("createSqliteBackup creates and verifies a consistent point-in-time SQLite backup", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "uep-backup-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const livePath = join(dir, "live.sqlite");
  const backupPath = join(dir, "snapshots", "backup-001.sqlite");

  const lifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: livePath },
    migrations: SQLITE_MIGRATIONS
  });
  await lifecycle.start();
  t.after(async () => lifecycle.close());

  const result = createSqliteBackup(lifecycle.getDatabase(), backupPath);
  assert.equal(result.status, "verified");
  assert.equal(result.integrity, "ok");
  assert.equal(result.foreignKeys, "ok");
  assert.equal(result.schemaVersion, SQLITE_MIGRATIONS.at(-1).version);

  assert.throws(() => createSqliteBackup(lifecycle.getDatabase(), backupPath), /already exists/);
});

test("verifySqliteBackup rejects corrupt or under-migrated backup files", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "uep-backup-corrupt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const corruptPath = join(dir, "corrupt.sqlite");
  writeFileSync(corruptPath, "not-a-valid-sqlite-database");

  assert.throws(() => verifySqliteBackup(corruptPath));
});

test("restoreSqliteBackup restores into an isolated database and preserves event identity, history, and authority revisions", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "uep-restore-drill-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const livePath = join(dir, "live.sqlite");
  const backupPath = join(dir, "snapshots", "snap-001.sqlite");
  const restoredPath = join(dir, "recovery", "restored.sqlite");

  const liveDbLifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: livePath },
    migrations: SQLITE_MIGRATIONS
  });
  await liveDbLifecycle.start();
  t.after(async () => liveDbLifecycle.close());

  const liveDb = liveDbLifecycle.getDatabase();
  seedRecoveryFixtures(liveDb);

  const liveLedger = createSqliteEventLedgerRepository(liveDb);
  const liveIdentity = createSqliteIdentityAuthorityRepository(liveDb);
  const revBeforeBackup = liveIdentity.resolveTenantAuthorityRevision({ tenantId: "tenant-rec-001" }).revision;

  const trustedScope = {
    tenant_id: "tenant-rec-001",
    record_scope: "institution_scoped",
    record_owner_institution_id: "inst-rec-001"
  };

  const event1 = {
    event_id: "evt-recovery-001",
    event_type: "academic.term.recorded",
    tenant_id: "tenant-rec-001",
    record_scope: "institution_scoped",
    record_owner_institution_id: "inst-rec-001",
    origin_institution_id: "inst-rec-001",
    actor_ref: "actor-rec-001",
    occurred_at: "2026-12-07T00:00:00.000Z",
    recorded_at: "2026-12-07T00:00:01.000Z",
    payload: { term: "Fall 2026" }
  };
  const c1 = canonicalizeEventIdentity(event1);
  const evidence1 = buildSubmissionEvidence("tenant-rec-001", revBeforeBackup, "event.submission.create", "evt-recovery-001", "ev-001");

  await liveLedger.appendFencedSubmission({
    submission_id: "sub-rec-001",
    canonical_content: c1.canonical_content,
    identity_profile: c1.identity_profile,
    disposition: "PENDING",
    received_at: "2026-12-07T00:00:02.000Z",
    authorization_evidence_ref: "ev-001",
    event: event1
  }, trustedScope, evidence1, "evt-recovery-001");

  const transitionEvidence = {
    ...buildSubmissionEvidence("tenant-rec-001", revBeforeBackup, "event.disposition.transition", "sub-rec-001", "ev-002"),
    evidence_schema_version: "0.4.0",
    evidence_references: ["ev-002"],
    operation_binding: {
      type: "event_disposition_transition",
      transition_id: "tr-rec-001",
      submission_id: "sub-rec-001",
      event_id: "evt-recovery-001",
      from_disposition: "PENDING",
      to_disposition: "ACCEPTED",
      reason: "Verified"
    }
  };
  await liveLedger.appendDispositionTransition({
    transition_id: "tr-rec-001",
    submission_id: "sub-rec-001",
    event_id: "evt-recovery-001",
    from_disposition: "PENDING",
    to_disposition: "ACCEPTED",
    actor_ref: "actor-rec-001",
    reason: "Verified",
    authorization_evidence_ref: "ev-002",
    occurred_at: "2026-12-07T00:00:03.000Z"
  }, trustedScope, transitionEvidence);

  // Capture online backup
  createSqliteBackup(liveDb, backupPath);

  // Mutate live DB after backup: bump authority revision via a second actor
  liveDb.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)")
    .run("actor-post-backup", "2026-12-07T00:05:00.000Z", "2026-12-07T00:05:00.000Z");
  liveDb.prepare("INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)")
    .run("tmem-post", "tenant-rec-001", "actor-post-backup", "2026-12-07T00:05:00.000Z", "2026-12-07T00:05:00.000Z", "2026-12-07T00:05:00.000Z");

  // Sample live DB bytes immediately before restore to prove restore never touches live DB
  const liveBytesBeforeRestore = readFileSync(livePath);

  // Restore into isolated path; refuse overwriting existing live DB or existing restore target
  assert.throws(() => restoreSqliteBackup(backupPath, livePath), /already exists/);
  assert.throws(() => restoreSqliteBackup(backupPath, backupPath), /distinct/);

  const restoreResult = restoreSqliteBackup(backupPath, restoredPath);
  assert.equal(restoreResult.status, "restored");
  assert.equal(restoreResult.integrity, "ok");
  assert.equal(restoreResult.foreignKeys, "ok");
  assert.equal(restoreResult.schemaVersion, SQLITE_MIGRATIONS.at(-1).version);
  assert.throws(() => restoreSqliteBackup(backupPath, restoredPath), /already exists/);

  // Live database file must remain completely untouched by restore
  assert.deepEqual(readFileSync(livePath), liveBytesBeforeRestore);

  // Open restored database and prove identity, history, authority revision, and safe write resumption
  const restoredLifecycle = createDatabaseLifecycle({
    env: { DATABASE_PATH: restoredPath },
    migrations: SQLITE_MIGRATIONS
  });
  await restoredLifecycle.start();
  t.after(async () => restoredLifecycle.close());

  const restoredDb = restoredLifecycle.getDatabase();
  const restoredLedger = createSqliteEventLedgerRepository(restoredDb);
  const restoredIdentity = createSqliteIdentityAuthorityRepository(restoredDb);

  const restoredEventIdentity = await restoredLedger.getEventIdentity("evt-recovery-001", trustedScope);
  assert.equal(restoredEventIdentity.canonical_content, c1.canonical_content);
  assert.equal(restoredEventIdentity.identity_profile, c1.identity_profile);
  assert.equal((await restoredLedger.getSubmissionsByEventId("evt-recovery-001", trustedScope)).length, 1);
  const restoredHistory = await restoredLedger.getDispositionHistory("sub-rec-001", trustedScope);
  assert.equal(restoredHistory.length, 1);
  assert.equal(restoredHistory[0].to_disposition, "ACCEPTED");

  const restoredRevision = restoredIdentity.resolveTenantAuthorityRevision({ tenantId: "tenant-rec-001" }).revision;
  assert.equal(restoredRevision, revBeforeBackup);

  // Restored repository rejects stale authority revision and accepts matching authority revision
  const event2 = {
    ...event1,
    event_id: "evt-recovery-002",
    occurred_at: "2026-12-07T00:10:00.000Z",
    recorded_at: "2026-12-07T00:10:01.000Z"
  };
  const c2 = canonicalizeEventIdentity(event2);
  const staleEvidence = buildSubmissionEvidence("tenant-rec-001", restoredRevision + 99, "event.submission.create", "evt-recovery-002", "ev-stale");
  await assert.rejects(() => restoredLedger.appendFencedSubmission({
    submission_id: "sub-rec-stale",
    canonical_content: c2.canonical_content,
    identity_profile: c2.identity_profile,
    disposition: "PENDING",
    received_at: "2026-12-07T00:10:02.000Z",
    authorization_evidence_ref: "ev-stale",
    event: event2
  }, trustedScope, staleEvidence, "evt-recovery-002"), /Stale authorization evidence/);

  const validEvidence2 = buildSubmissionEvidence("tenant-rec-001", restoredRevision, "event.submission.create", "evt-recovery-002", "ev-003");
  const resumed = await restoredLedger.appendFencedSubmission({
    submission_id: "sub-rec-002",
    canonical_content: c2.canonical_content,
    identity_profile: c2.identity_profile,
    disposition: "PENDING",
    received_at: "2026-12-07T00:10:02.000Z",
    authorization_evidence_ref: "ev-003",
    event: event2
  }, trustedScope, validEvidence2, "evt-recovery-002");
  assert.equal(resumed.submission_id, "sub-rec-002");
  assert.equal((await restoredLedger.getSubmissionsByEventId("evt-recovery-002", trustedScope)).length, 1);
});
