import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { createAssuredSqliteBackup } from "../../src/persistence/database-backup-assurance.mjs";
import { restoreAssuredSqliteBackup } from "../../src/persistence/database-restore-assurance.mjs";
import { createReliabilityObjectives } from "../../src/runtime/reliability-objectives.mjs";

// Stage 11.2 (item 41): reliability objectives that are never guessed, and
// evaluations that never report MET without an approved objective.

const permit = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
const as = (actor_ref, extra = {}) => ({ tenant_id: "t1", actor_ref, ...extra });
const sre = as("staff:service-owner");
const head = as("staff:reliability-lead");
// Test values only, standing in for what the reliability decision approves.
const profile = {
  service_id: "records-api",
  criticality: "TEST_CRITICALITY",
  service_boundary: "Academic records commands and queries",
  operating_window: "School days",
  dependencies: ["authorization", "sqlite"],
  data_classes: ["academic_records"],
  slis: [{ name: "command_success", good_event: "Command committed, authorized, fresh and integrity-checked", measurement_method: "Server-side outcome log" }],
  queues: ["records-sync"],
};

async function withProfile() {
  const rel = createReliabilityObjectives({ sharedServices: permit });
  await rel.proposeServiceProfile({ context: sre, profile });
  await rel.decideServiceProfile({ context: head, serviceId: "records-api", revision: 1, approve: true, note: "Profile reviewed." });
  return rel;
}

async function approve(rel, kind, subject, value) {
  const p = await rel.proposeObjective({ context: sre, serviceId: "records-api", kind, subject, value, measurementMethod: "Test method", evidenceRef: "doc:workload-evidence" });
  await rel.decideObjective({ context: head, serviceId: "records-api", kind, subject, revision: p.revision, approve: true, note: "Approved from evidence." });
}

test("profiles and objectives need a second person, evidence, and a declared subject", async () => {
  const rel = createReliabilityObjectives({ sharedServices: permit });
  await assert.rejects(rel.proposeServiceProfile({ context: sre, profile: { ...profile, slis: [] } }), /INVALID_FIELD/);
  await assert.rejects(rel.proposeServiceProfile({ context: sre, profile: { ...profile, criticality: "" } }), /INVALID_FIELD/);
  await assert.rejects(rel.proposeServiceProfile({ context: as("bot:ops", { actor_type: "BOT" }), profile }), /HUMAN_AUTHORITY_REQUIRED/);
  await rel.proposeServiceProfile({ context: sre, profile });
  await assert.rejects(rel.proposeObjective({ context: sre, serviceId: "records-api", kind: "RTO_MS", subject: "academic_records", value: 1000, measurementMethod: "m", evidenceRef: "e" }), /RELIABILITY_PROFILE_NOT_APPROVED/);
  await assert.rejects(rel.decideServiceProfile({ context: sre, serviceId: "records-api", revision: 1, approve: true, note: "mine" }), /INDEPENDENT_APPROVAL_REQUIRED/);
  await rel.decideServiceProfile({ context: head, serviceId: "records-api", revision: 1, approve: true, note: "ok" });
  const base = { context: sre, serviceId: "records-api", measurementMethod: "m", evidenceRef: "doc:e" };
  await assert.rejects(rel.proposeObjective({ ...base, kind: "RTO_MS", subject: "academic_records", value: 1000, evidenceRef: "" }), /INVALID_FIELD/);
  await assert.rejects(rel.proposeObjective({ ...base, kind: "SLO_TARGET", subject: "command_success", value: 1.5 }), /INVALID_FIELD/);
  await assert.rejects(rel.proposeObjective({ ...base, kind: "RTO_MS", subject: "academic_records", value: -1 }), /INVALID_FIELD/);
  await assert.rejects(rel.proposeObjective({ ...base, kind: "RTO_MS", subject: "payroll", value: 1 }), /RELIABILITY_SUBJECT_UNKNOWN/);
  await assert.rejects(rel.proposeObjective({ ...base, kind: "UPTIME", subject: "x", value: 1 }), /INVALID_FIELD/);
  await rel.proposeObjective({ ...base, kind: "RTO_MS", subject: "academic_records", value: 1000 });
  await assert.rejects(rel.decideObjective({ context: sre, serviceId: "records-api", kind: "RTO_MS", subject: "academic_records", revision: 1, approve: true, note: "mine" }), /INDEPENDENT_APPROVAL_REQUIRED/);
});

test("without an approved objective nothing is ever reported as met", async () => {
  const rel = await withProfile();
  const sli = await rel.evaluateSli({ context: sre, serviceId: "records-api", sli: "command_success", outcomes: ["SUCCESS", "SUCCESS"] });
  assert.equal(sli.status, "NO_APPROVED_OBJECTIVE");
  assert.equal((await rel.evaluateQueueBacklog({ context: sre, serviceId: "records-api", queue: "records-sync", backlog: 10 })).status, "NO_APPROVED_OBJECTIVE");
  // A proposed but unapproved objective still does not count.
  await rel.proposeObjective({ context: sre, serviceId: "records-api", kind: "SLO_TARGET", subject: "command_success", value: 0.5, measurementMethod: "m", evidenceRef: "e" });
  assert.equal((await rel.evaluateSli({ context: sre, serviceId: "records-api", sli: "command_success", outcomes: ["SUCCESS"] })).status, "NO_APPROVED_OBJECTIVE");
});

test("scenario 2 and 5.4: stale, unauthorized or integrity-failed results are not good events, and indeterminate ones are kept apart", async () => {
  const rel = await withProfile();
  await approve(rel, "SLO_TARGET", "command_success", 0.75);
  const outcomes = ["SUCCESS", "SUCCESS", "SUCCESS", "STALE", "INDETERMINATE", "INDETERMINATE"];
  const r = await rel.evaluateSli({ context: sre, serviceId: "records-api", sli: "command_success", outcomes });
  assert.equal(r.good_ratio, 0.75);
  assert.equal(r.status, "MET");
  assert.equal(r.indeterminate_unresolved, 2);
  const worse = await rel.evaluateSli({ context: sre, serviceId: "records-api", sli: "command_success", outcomes: ["SUCCESS", "UNAUTHORIZED", "INTEGRITY_FAILED", "SUCCESS"] });
  assert.equal(worse.status, "NOT_MET");
  assert.equal((await rel.evaluateSli({ context: sre, serviceId: "records-api", sli: "command_success", outcomes: ["INDETERMINATE"] })).status, "NO_DETERMINATE_EVENTS");
  await assert.rejects(rel.evaluateSli({ context: sre, serviceId: "records-api", sli: "command_success", outcomes: ["OK"] }), /INVALID_FIELD/);
});

test("scenario 4: queue backlog beyond its approved limit raises an alert", async () => {
  const rel = await withProfile();
  await approve(rel, "QUEUE_BACKLOG_MAX", "records-sync", 100);
  assert.equal((await rel.evaluateQueueBacklog({ context: sre, serviceId: "records-api", queue: "records-sync", backlog: 100 })).status, "WITHIN_LIMIT");
  assert.equal((await rel.evaluateQueueBacklog({ context: sre, serviceId: "records-api", queue: "records-sync", backlog: 101 })).status, "ALERT");
});

test("scenario 3: a real backup and restore drill is checked against approved RTO and RPO, event identity and audit continuity", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rel-drill-"));
  try {
    const livePath = path.join(dir, "live.db");
    const db = new DatabaseSync(livePath);
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    const writtenAt = Date.now();
    const stamp = new Date(writtenAt).toISOString();
    for (const id of ["tenant-a", "tenant-b"]) {
      db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)").run(id, id, stamp, stamp);
    }
    const backupPath = path.join(dir, "backups", "drill.db");
    fs.mkdirSync(path.dirname(backupPath), { recursive: true });
    createAssuredSqliteBackup(db, backupPath, { liveDatabasePath: livePath });
    const rpoMeasured = Date.now() - writtenAt;
    db.close();
    const restored = restoreAssuredSqliteBackup(backupPath, path.join(dir, "restored.db"), { liveDatabasePath: livePath });
    assert.equal(typeof restored.rtoMeasuredMs, "number");
    const rdb = new DatabaseSync(path.join(dir, "restored.db"));
    const restoredIds = rdb.prepare("SELECT tenant_id FROM tenants ORDER BY tenant_id").all().map((r) => r.tenant_id);
    rdb.close();

    const rel = await withProfile();
    const drill = { rto_measured_ms: restored.rtoMeasuredMs, rpo_measured_ms: rpoMeasured, evidence_ref: "drill-log:1", expected_event_ids: ["tenant-a", "tenant-b"], restored_event_ids: restoredIds, audit_chain_intact: true };
    const before = await rel.recordRecoveryDrill({ context: sre, drillId: "d0", serviceId: "records-api", dataClass: "academic_records", drill });
    assert.equal(before.status, "NO_APPROVED_OBJECTIVE");
    assert.deepEqual(before.findings, ["NO_APPROVED_RTO", "NO_APPROVED_RPO"]);

    // Generous test objectives, so the real drill should meet them.
    await approve(rel, "RTO_MS", "academic_records", 60000);
    await approve(rel, "RPO_MS", "academic_records", 60000);
    const met = await rel.recordRecoveryDrill({ context: sre, drillId: "d1", serviceId: "records-api", dataClass: "academic_records", drill });
    assert.equal(met.status, "MET", JSON.stringify(met.findings));

    const lost = await rel.recordRecoveryDrill({ context: sre, drillId: "d2", serviceId: "records-api", dataClass: "academic_records", drill: { ...drill, restored_event_ids: ["tenant-a"], audit_chain_intact: false } });
    assert.equal(lost.status, "NOT_MET");
    assert.deepEqual(lost.findings, ["EVENTS_MISSING_AFTER_RESTORE", "AUDIT_CONTINUITY_BROKEN"]);
    assert.deepEqual(lost.missing_event_ids, ["tenant-b"]);
    const slow = await rel.recordRecoveryDrill({ context: sre, drillId: "d3", serviceId: "records-api", dataClass: "academic_records", drill: { ...drill, rto_measured_ms: 60001 } });
    assert.deepEqual(slow.findings, ["RTO_EXCEEDED"]);
    await assert.rejects(rel.recordRecoveryDrill({ context: sre, drillId: "d1", serviceId: "records-api", dataClass: "academic_records", drill }), /RELIABILITY_DRILL_EXISTS/);
    await assert.rejects(rel.recordRecoveryDrill({ context: sre, drillId: "d4", serviceId: "records-api", dataClass: "academic_records", drill: { ...drill, rto_measured_ms: undefined } }), /INVALID_FIELD/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("objectives and drill results cannot be altered in storage, and authorization fails closed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rel-"));
  const dbPath = path.join(dir, "rel.db");
  const rel = createReliabilityObjectives({ dbPath, sharedServices: permit });
  await rel.proposeServiceProfile({ context: sre, profile });
  await rel.decideServiceProfile({ context: head, serviceId: "records-api", revision: 1, approve: true, note: "ok" });
  await approve(rel, "RTO_MS", "academic_records", 1000);
  await rel.recordRecoveryDrill({ context: sre, drillId: "d1", serviceId: "records-api", dataClass: "academic_records", drill: { rto_measured_ms: 1, rpo_measured_ms: 1, evidence_ref: "e", expected_event_ids: [], restored_event_ids: [], audit_chain_intact: true } });
  rel.close();
  const db = new DatabaseSync(dbPath);
  for (const sql of ["UPDATE rel_objectives SET value = 999999", "DELETE FROM rel_objectives", "UPDATE rel_drills SET result_json = '{}'", "DELETE FROM rel_drills"]) {
    assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  }
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
  const none = createReliabilityObjectives({});
  await assert.rejects(none.proposeServiceProfile({ context: sre, profile }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
});
