import test from "node:test";
import assert from "node:assert/strict";
import { createWave2AcademicFinanceCollabSlice } from "../../src/domain/index.mjs";

function buildSlice({ permit = () => true } = {}) {
  const sharedServices = {
    authorization: {
      authorizeOperation: async ({ action }) =>
        permit(action) ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` } : { permitted: false, reason: "denied" },
    },
  };
  return createWave2AcademicFinanceCollabSlice({ sharedServices });
}

const context = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:bursar-01" };
const schedule = { learner_ref: "l-1", assessed_minor: 100000, bursary_minor: 20000, currency: "NGN" };

test("fee schedules require authorization", async () => {
  const slice = buildSlice({ permit: (a) => a !== "finance.configure_fee_schedule" });
  await assert.rejects(() => slice.configureLearnerFeeSchedule({ context, schedule }), /UEP_AUTHORIZATION_DENIED/);
});

test("changing a schedule needs a reason and keeps every version", async () => {
  const slice = buildSlice();
  await slice.configureLearnerFeeSchedule({ context, schedule });
  await assert.rejects(() => slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 50000 } }), /reason/);
  await slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 50000, reason: "Scholarship award", expected_revision: 1 } });
  const balance = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(balance.bursary_minor, 50000);
});

test("money must be exact integer minor units and bursary cannot exceed the fee", async () => {
  const slice = buildSlice();
  await assert.rejects(() => slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, assessed_minor: 100.5 } }), /INVALID_FIELD/);
  await assert.rejects(() => slice.configureLearnerFeeSchedule({ context, schedule: { ...schedule, bursary_minor: 200000 } }), /FINANCE_BURSARY_EXCEEDS_ASSESSED/);
  await slice.configureLearnerFeeSchedule({ context, schedule });
  await assert.rejects(
    () => slice.recordFeeReceipt({ context, receipt: { receipt_ref: "r-1", learner_ref: "l-1", amount_minor: "5000", currency: "NGN" } }),
    /INVALID_FIELD/
  );
  await assert.rejects(
    () => slice.recordFeeReceipt({ context, receipt: { receipt_ref: "r-1", learner_ref: "l-1", amount_minor: 5000, currency: "ngn" } }),
    /INVALID_FIELD/
  );
});

test("a receipt in a different currency from the schedule is refused", async () => {
  const slice = buildSlice();
  await slice.configureLearnerFeeSchedule({ context, schedule });
  await assert.rejects(
    () => slice.recordFeeReceipt({ context, receipt: { receipt_ref: "r-1", learner_ref: "l-1", amount_minor: 5000, currency: "USD" } }),
    /FINANCE_CURRENCY_MISMATCH/
  );
});

test("offline receipts do not reduce the balance until accepted, and overpayment shows as credit", async () => {
  const slice = buildSlice();
  await slice.configureLearnerFeeSchedule({ context, schedule });
  await slice.recordFeeReceipt({ context, mode: "OFFLINE", receipt: { receipt_ref: "r-off", learner_ref: "l-1", amount_minor: 30000, currency: "NGN" } });
  let b = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(b.paid_minor, 0);
  assert.equal(b.provisional_unaccepted_minor, 30000);
  assert.equal(b.balance_minor, 80000);
  await slice.recordFeeReceipt({ context, receipt: { receipt_ref: "r-on", learner_ref: "l-1", amount_minor: 90000, currency: "NGN" } });
  b = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(b.balance_minor, 0);
  assert.equal(b.credit_minor, 10000);
});

test("no currency is invented when a learner has no fee records", async () => {
  const slice = buildSlice();
  const b = await slice.getLearnerFeeBalance({ context, learnerRef: "nobody" });
  assert.equal(b.currency, null);
});
