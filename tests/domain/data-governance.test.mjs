import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDataGovernanceService } from "../../src/domain/index.mjs";

// Stage 7.12 (item 30): retention rules from governance, legal holds and
// evidenced disposition, following UEP-ADR-009 scenarios 1 and 2 (proposed ADR).

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse("2027-01-01T00:00:00Z");

function build({ permit = () => true, handlers = null, dbPath = ":memory:", clock = { t: T0 } } = {}) {
  const disposed = [];
  const sharedServices = {
    authorization: {
      async authorizeOperation(req) {
        return permit(req) ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${req.action}` } : { permitted: false, decision: "DENY", reason: "denied" };
      },
    },
  };
  const dispositionHandlers = handlers ?? {
    "records.transcripts": async ({ record_ref, method }) => {
      disposed.push([record_ref, method]);
      return { disposed: true, evidence_ref: `erase-receipt:${record_ref}` };
    },
  };
  return { svc: createDataGovernanceService({ dbPath, sharedServices, dispositionHandlers, now: () => clock.t }), clock, disposed };
}

const registrar = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:registrar" };
const dpo = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:data-protection-officer" };
// Test values only, standing in for what an institution's governance would decide.
const rule = {
  record_class: "exam_scripts",
  owning_domain_id: "learner_records",
  namespace: "records.transcripts",
  classification: "INSTITUTION_CONFIDENTIAL",
  accountable_owner_ref: "staff:registrar",
  retention_trigger: "RESULT_PUBLISHED",
  retention_days: 30,
  disposition_method: "DELETE",
  legal_basis: "Examination regulations section 4 (test value)",
};

async function approved(svc) {
  const p = await svc.proposeRetentionRule({ context: registrar, rule });
  await svc.decideRetentionRule({ context: dpo, recordClass: "exam_scripts", revision: p.revision, approve: true, note: "Matches the regulation." });
}

test("rules come from governance, need every value, and take effect only after independent approval", async () => {
  const { svc } = build();
  for (const field of ["classification", "legal_basis", "accountable_owner_ref", "retention_trigger"]) {
    await assert.rejects(svc.proposeRetentionRule({ context: registrar, rule: { ...rule, [field]: "" } }), /INVALID_FIELD/, field);
  }
  const { retention_days, ...noDuration } = rule;
  await assert.rejects(svc.proposeRetentionRule({ context: registrar, rule: noDuration }), /retention_days or retention_criteria/);
  await assert.rejects(svc.proposeRetentionRule({ context: registrar, rule: { ...rule, retention_days: 0 } }), /INVALID_FIELD/);
  await assert.rejects(svc.proposeRetentionRule({ context: registrar, rule: { ...rule, disposition_method: "SHRED" } }), /INVALID_FIELD/);
  const p = await svc.proposeRetentionRule({ context: registrar, rule });
  await assert.rejects(svc.decideRetentionRule({ context: registrar, recordClass: "exam_scripts", revision: p.revision, approve: true, note: "mine" }), /RETENTION_RULE_INDEPENDENT_APPROVAL_REQUIRED/);
  await assert.rejects(svc.decideRetentionRule({ context: { ...dpo, actor_ref: "ai:privacy" }, recordClass: "exam_scripts", revision: p.revision, approve: true, note: "ok" }), /DATA_GOVERNANCE_HUMAN_DECISION_REQUIRED/);
  await svc.decideRetentionRule({ context: dpo, recordClass: "exam_scripts", revision: p.revision, approve: true, note: "ok" });
  await assert.rejects(svc.decideRetentionRule({ context: dpo, recordClass: "exam_scripts", revision: p.revision, approve: false, note: "again" }), /RETENTION_RULE_NOT_PENDING/);
});

test("a record with no approved rule is never disposed of", async () => {
  const { svc } = build();
  await svc.trackRecord({ context: registrar, recordRef: "script-1", recordClass: "exam_scripts", subjectRef: "learner-1" });
  await svc.recordRetentionTrigger({ context: registrar, recordRef: "script-1", triggeredAt: "2026-01-01T00:00:00Z" });
  const status = await svc.getRetentionStatus({ context: registrar });
  assert.equal(status.records[0].state, "NO_APPROVED_RULE");
  await svc.proposeRetentionRule({ context: registrar, rule });
  assert.equal((await svc.getRetentionStatus({ context: registrar })).records[0].state, "NO_APPROVED_RULE", "a proposed rule is not in effect");
  await assert.rejects(svc.disposeRecord({ context: dpo, recordRef: "script-1" }), /DISPOSITION_NOT_PERMITTED: script-1 is NO_APPROVED_RULE/);
});

test("scenario 1: a record past its retention trigger is disposed of with evidence", async () => {
  const { svc, clock, disposed } = build();
  await approved(svc);
  await svc.trackRecord({ context: registrar, recordRef: "script-1", recordClass: "exam_scripts", subjectRef: "learner-1" });
  assert.equal((await svc.getRetentionStatus({ context: registrar })).records[0].state, "TRIGGER_NOT_REACHED");
  await svc.recordRetentionTrigger({ context: registrar, recordRef: "script-1", triggeredAt: new Date(T0).toISOString() });
  const retained = await svc.getRetentionStatus({ context: registrar });
  assert.equal(retained.records[0].state, "RETAINED");
  assert.equal(retained.records[0].due_at, new Date(T0 + 30 * DAY).toISOString());
  await assert.rejects(svc.disposeRecord({ context: dpo, recordRef: "script-1" }), /RETAINED/);

  clock.t = T0 + 31 * DAY;
  assert.equal((await svc.getRetentionStatus({ context: registrar })).records[0].state, "DUE");
  const result = await svc.disposeRecord({ context: dpo, recordRef: "script-1" });
  assert.equal(result.evidence_ref, "erase-receipt:script-1");
  assert.deepEqual(disposed, [["script-1", "DELETE"]]);
  assert.equal((await svc.getRetentionStatus({ context: registrar })).records[0].state, "DISPOSED");
  const events = await svc.listDataGovernanceEvents({ context: dpo, subject: "script-1" });
  assert.deepEqual(events.map((e) => e.event_type), ["TRIGGER_RECORDED", "DISPOSED"]);
});

test("scenario 2: a legal hold stops only the records it names", async () => {
  const { svc, clock } = build();
  await approved(svc);
  for (const [ref, subject] of [["script-1", "learner-1"], ["script-2", "learner-2"], ["script-3", "learner-1"]]) {
    await svc.trackRecord({ context: registrar, recordRef: ref, recordClass: "exam_scripts", subjectRef: subject });
    await svc.recordRetentionTrigger({ context: registrar, recordRef: ref, triggeredAt: new Date(T0).toISOString() });
  }
  await assert.rejects(svc.issueLegalHold({ context: dpo, holdId: "h1", scopeType: "RECORDS", scope: ["*"], reason: "x", reviewBy: "2027-06-01T00:00:00Z" }), /LEGAL_HOLD_SCOPE_TOO_BROAD/);
  await assert.rejects(svc.issueLegalHold({ context: dpo, holdId: "h1", scopeType: "SUBJECT", scope: "learner-1", reason: "x", reviewBy: "2026-06-01T00:00:00Z" }), /reviewBy must be in the future/);
  await svc.issueLegalHold({ context: dpo, holdId: "h1", scopeType: "SUBJECT", scope: "learner-1", reason: "Appeal tribunal case 12.", reviewBy: "2027-02-15T00:00:00Z" });
  clock.t = T0 + 31 * DAY;
  const status = await svc.getRetentionStatus({ context: registrar });
  assert.deepEqual(status.records.map((r) => [r.record_ref, r.state]), [["script-1", "HELD"], ["script-2", "DUE"], ["script-3", "HELD"]]);
  await assert.rejects(svc.disposeRecord({ context: dpo, recordRef: "script-1" }), /HELD \(holds: h1\)/);
  await svc.disposeRecord({ context: dpo, recordRef: "script-2" });

  clock.t = Date.parse("2027-03-01T00:00:00Z");
  const overdue = await svc.getRetentionStatus({ context: registrar });
  assert.deepEqual([...overdue.holds_needing_review], ["h1"]);
  assert.equal(overdue.records[0].state, "HELD", "a hold past its review date still holds");
  await assert.rejects(svc.releaseLegalHold({ context: dpo, holdId: "h1", reason: "" }), /INVALID_FIELD/);
  await svc.releaseLegalHold({ context: dpo, holdId: "h1", reason: "Tribunal closed the case." });
  assert.equal((await svc.getRetentionStatus({ context: registrar })).records[0].state, "DUE");
});

test("a failed or unconfirmed disposition is recorded and not retried", async () => {
  const failing = build({ handlers: { "records.transcripts": async () => ({ disposed: false, error: "replica unreachable" }) } });
  await approved(failing.svc);
  await failing.svc.trackRecord({ context: registrar, recordRef: "script-1", recordClass: "exam_scripts" });
  await failing.svc.recordRetentionTrigger({ context: registrar, recordRef: "script-1", triggeredAt: new Date(T0).toISOString() });
  failing.clock.t = T0 + 31 * DAY;
  await assert.rejects(failing.svc.disposeRecord({ context: dpo, recordRef: "script-1" }), /DISPOSITION_FAILED/);
  const events = await failing.svc.listDataGovernanceEvents({ context: dpo, subject: "script-1" });
  assert.equal(events.at(-1).event_type, "DISPOSITION_FAILED");
  assert.equal(events.at(-1).detail.automatic_retry, false);
  assert.equal((await failing.svc.getRetentionStatus({ context: registrar })).records[0].state, "DUE", "still due, never marked disposed");

  const noHandler = build({ handlers: {} });
  await approved(noHandler.svc);
  await noHandler.svc.trackRecord({ context: registrar, recordRef: "script-1", recordClass: "exam_scripts" });
  await noHandler.svc.recordRetentionTrigger({ context: registrar, recordRef: "script-1", triggeredAt: new Date(T0).toISOString() });
  noHandler.clock.t = T0 + 31 * DAY;
  await assert.rejects(noHandler.svc.disposeRecord({ context: dpo, recordRef: "script-1" }), /DISPOSITION_HANDLER_UNAVAILABLE/);
});

test("criteria-based rules wait for a decision, and other institutions are isolated", async () => {
  const { svc, clock } = build();
  const p = await svc.proposeRetentionRule({ context: registrar, rule: { ...rule, retention_days: null, retention_criteria: "Until the learner's 25th birthday (test value)" } });
  await svc.decideRetentionRule({ context: dpo, recordClass: "exam_scripts", revision: p.revision, approve: true, note: "ok" });
  await svc.trackRecord({ context: registrar, recordRef: "script-1", recordClass: "exam_scripts" });
  await svc.recordRetentionTrigger({ context: registrar, recordRef: "script-1", triggeredAt: new Date(T0).toISOString() });
  clock.t = T0 + 9999 * DAY;
  assert.equal((await svc.getRetentionStatus({ context: registrar })).records[0].state, "NEEDS_CRITERIA_DECISION");
  const other = await svc.getRetentionStatus({ context: { ...registrar, institution_id: "i2" } });
  assert.equal(other.records.length, 0);
});

test("everything is authorized, and holds and events cannot be erased", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-dg-"));
  const dbPath = path.join(dir, "dg.sqlite");
  const { svc } = build({ dbPath, permit: (req) => req.action !== "data_governance.issue_legal_hold" });
  await approved(svc);
  await assert.rejects(svc.issueLegalHold({ context: dpo, holdId: "h1", scopeType: "SUBJECT", scope: "learner-1", reason: "x", reviewBy: "2027-06-01T00:00:00Z" }), /UEP_AUTHORIZATION_DENIED/);
  const db = new DatabaseSync(dbPath);
  assert.throws(() => db.exec("DELETE FROM dg_events"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("DELETE FROM dg_retention_rules"), /APPEND_ONLY_VIOLATION/);
  db.close();
  const none = createDataGovernanceService({});
  await assert.rejects(none.proposeRetentionRule({ context: registrar, rule }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
});
