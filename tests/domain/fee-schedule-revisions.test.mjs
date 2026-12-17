import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createWave2AcademicFinanceCollabSlice } from "../../src/domain/index.mjs";

// Item 77: a fee schedule change was written with INSERT OR REPLACE after an
// awaited authorization. Two bursars changing the same learner's schedule
// could both succeed; the later write silently replaced the earlier one and
// the history recorded the wrong "previous" figures. Changes now name the
// revision they were based on and are written by compare-and-set.

function buildSlice(opts = {}) {
  const sharedServices = {
    authorization: {
      // A short delay lets two concurrent calls both pass their first read
      // before either writes, as two bursars on a slow network would.
      authorizeOperation: async ({ action }) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
      },
    },
  };
  return createWave2AcademicFinanceCollabSlice({ sharedServices, ...opts });
}

const context = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:bursar-01" };
const schedule = { learner_ref: "l-1", assessed_minor: 100000, bursary_minor: 20000, currency: "NGN" };

test("a new schedule starts at revision 1 and a change must name it", async () => {
  const slice = buildSlice();
  const first = await slice.configureLearnerFeeSchedule({ context, schedule });
  assert.equal(first.revision, 1);
  await assert.rejects(
    slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 50000, reason: "Scholarship" } }),
    /FEE_SCHEDULE_REVISION_CONFLICT/
  );
  const second = await slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 50000, reason: "Scholarship", expected_revision: 1 } });
  assert.equal(second.revision, 2);
  const balance = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(balance.schedule_revision, 2);
  assert.equal(balance.bursary_minor, 50000);
});

test("a change based on a stale revision is refused and the newer schedule stands", async () => {
  const slice = buildSlice();
  await slice.configureLearnerFeeSchedule({ context, schedule });
  await slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 50000, reason: "Scholarship", expected_revision: 1 } });
  await assert.rejects(
    slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 0, reason: "Bursary withdrawn", expected_revision: 1 } }),
    /FEE_SCHEDULE_REVISION_CONFLICT/
  );
  const balance = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(balance.bursary_minor, 50000);
});

test("two concurrent changes from the same revision: one lands, one is refused", async () => {
  const slice = buildSlice();
  await slice.configureLearnerFeeSchedule({ context, schedule });
  const results = await Promise.allSettled([
    slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 50000, reason: "Scholarship", expected_revision: 1 } }),
    slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 0, reason: "Bursary withdrawn", expected_revision: 1 } }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(String(results.find((r) => r.status === "rejected").reason), /FEE_SCHEDULE_REVISION_CONFLICT/);
});

test("two concurrent first schedules for one learner: one lands, one is refused", async () => {
  const slice = buildSlice();
  const results = await Promise.allSettled([
    slice.configureLearnerFeeSchedule({ context, schedule }),
    slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, assessed_minor: 90000 } }),
  ]);
  const landed = results.filter((r) => r.status === "fulfilled");
  assert.equal(landed.length, 1);
  // The second call sees the first schedule and is refused, either because it
  // names no reason and no revision or because the revision moved under it.
  assert.match(String(results.find((r) => r.status === "rejected").reason), /FEE_SCHEDULE_REVISION_CONFLICT|schedule\.reason/);
  const balance = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(balance.assessed_minor, landed[0].value.assessed_minor);
  assert.equal(balance.schedule_revision, 1);
});

test("an expected_revision that is not a non-negative integer is refused", async () => {
  const slice = buildSlice();
  await assert.rejects(slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, expected_revision: "1" } }), /INVALID_FIELD/);
  await assert.rejects(slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, expected_revision: -1 } }), /INVALID_FIELD/);
});

test("a database from before schedule revisions is migrated; stored schedules count as revision 1", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-fee-rev-"));
  const dbPath = path.join(dir, "w2.sqlite");
  const old = new DatabaseSync(dbPath);
  old.exec(`CREATE TABLE learner_fee_schedules (
    tenant_id TEXT NOT NULL, institution_id TEXT NOT NULL, learner_ref TEXT NOT NULL,
    assessed_minor INTEGER NOT NULL, bursary_minor INTEGER NOT NULL, currency TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY (tenant_id, institution_id, learner_ref))`);
  old.prepare("INSERT INTO learner_fee_schedules VALUES (?, ?, ?, ?, ?, ?, ?)").run("t-1", "inst-1", "l-1", 100000, 20000, "NGN", "2026-01-01T00:00:00.000Z");
  old.close();
  const slice = buildSlice({ dbPath });
  const balance = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(balance.schedule_revision, 1);
  const changed = await slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 30000, reason: "Review", expected_revision: 1 } });
  assert.equal(changed.revision, 2);
  slice.close?.();
});
