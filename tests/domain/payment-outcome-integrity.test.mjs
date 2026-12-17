import test from "node:test";
import assert from "node:assert/strict";
import { createWave2AcademicFinanceCollabSlice } from "../../src/domain/index.mjs";

// Item 42, UEP-ADR-015 scenario 1 (proposed): a payment that times out after
// submission is reported indeterminate and reconciled with the provider before
// any retry. Only a confirmed payment becomes a receipt.

const context = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:bursar-01" };
const permitAll = { authorization: { async authorizeOperation() { return { permitted: true }; } } };
// Test values only, standing in for the institution's payment policy.
const policy = { timeout_ms: 25, max_attempts: 2 };

function provider(script) {
  const charges = [];
  const ledger = new Map();
  return {
    charges,
    ledger,
    p: {
      provider_ref: "provider:test-gateway",
      async charge({ idempotency_key, request }) {
        charges.push(idempotency_key);
        return script.charge({ idempotency_key, request, ledger });
      },
      async status({ idempotency_key }) {
        return script.status({ idempotency_key, ledger });
      },
    },
  };
}

const payment = { payment_id: "pay-1", learner_ref: "l-1", amount_minor: 50000, currency: "NGN" };

test("scenario 1: a charge that times out after the provider took it is indeterminate, then reconciled without charging twice", async () => {
  const gw = provider({
    // The provider records the charge but the response never arrives.
    charge: ({ idempotency_key, ledger }) => { ledger.set(idempotency_key, "ch_77"); return new Promise(() => {}); },
    status: ({ idempotency_key, ledger }) => (ledger.has(idempotency_key) ? { status: "SUCCEEDED", provider_ref: ledger.get(idempotency_key) } : { status: "NOT_FOUND" }),
  });
  const slice = createWave2AcademicFinanceCollabSlice({ sharedServices: permitAll, paymentProvider: gw.p, paymentPolicy: policy });
  const first = await slice.collectFeePayment({ context, payment });
  assert.equal(first.status, "INDETERMINATE");
  assert.equal(first.receipt_recorded, false);
  assert.equal(first.next_step, "RECONCILE_BEFORE_RETRY");
  assert.equal((await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" })).paid_minor, 0);
  await assert.rejects(slice.retryFeePayment({ context, paymentId: "pay-1" }), /EXTERNAL_OUTCOME_INDETERMINATE/);
  const rec = await slice.reconcileFeePayment({ context, paymentId: "pay-1" });
  assert.equal(rec.status, "SUCCEEDED");
  assert.equal(rec.receipt_recorded, true);
  assert.equal(gw.charges.length, 1);
  const bal = await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" });
  assert.equal(bal.paid_minor, 50000);
  assert.equal(bal.receipts[0].recorded_by, "payment-provider:ch_77");
  // Reconciling again changes nothing.
  await slice.reconcileFeePayment({ context, paymentId: "pay-1" });
  assert.equal((await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" })).receipt_count, 1);
});

test("a charge the provider never received is reconciled as failed and may be retried within the limit", async () => {
  let attempt = 0;
  const gw = provider({
    charge: ({ idempotency_key, ledger }) => {
      attempt += 1;
      if (attempt === 1) throw new Error("connection refused");
      ledger.set(idempotency_key, "ch_88");
      return { status: "SUCCEEDED", provider_ref: "ch_88" };
    },
    status: ({ idempotency_key, ledger }) => (ledger.has(idempotency_key) ? { status: "SUCCEEDED", provider_ref: ledger.get(idempotency_key) } : { status: "NOT_FOUND" }),
  });
  const slice = createWave2AcademicFinanceCollabSlice({ sharedServices: permitAll, paymentProvider: gw.p, paymentPolicy: policy });
  assert.equal((await slice.collectFeePayment({ context, payment })).status, "INDETERMINATE");
  const rec = await slice.reconcileFeePayment({ context, paymentId: "pay-1" });
  assert.equal(rec.status, "FAILED");
  assert.equal(rec.next_step, "RETRY_ALLOWED");
  const retried = await slice.retryFeePayment({ context, paymentId: "pay-1" });
  assert.equal(retried.status, "SUCCEEDED");
  assert.equal(retried.receipt_recorded, true);
  assert.deepEqual(gw.charges, ["t-1/inst-1:pay-1", "t-1/inst-1:pay-1"]);
});

test("declined payments record no receipt and stop at the attempt limit", async () => {
  const gw = provider({ charge: () => ({ status: "FAILED", reason: "declined" }), status: () => ({ status: "FAILED" }) });
  const slice = createWave2AcademicFinanceCollabSlice({ sharedServices: permitAll, paymentProvider: gw.p, paymentPolicy: policy });
  assert.equal((await slice.collectFeePayment({ context, payment })).receipt_recorded, false);
  const second = await slice.retryFeePayment({ context, paymentId: "pay-1" });
  assert.equal(second.next_step, "RETRY_LIMIT_REACHED");
  await assert.rejects(slice.retryFeePayment({ context, paymentId: "pay-1" }), /EXTERNAL_RETRY_LIMIT_REACHED/);
  assert.equal((await slice.getLearnerFeeBalance({ context, learnerRef: "l-1" })).receipt_count, 0);
});

test("payments need a provider, an institution policy, authorization and a connection", async () => {
  const gw = provider({ charge: () => ({ status: "SUCCEEDED", provider_ref: "x" }), status: () => ({ status: "SUCCEEDED", provider_ref: "x" }) });
  await assert.rejects(createWave2AcademicFinanceCollabSlice({ sharedServices: permitAll, paymentPolicy: policy }).collectFeePayment({ context, payment }), /PAYMENT_PROVIDER_UNAVAILABLE/);
  await assert.rejects(createWave2AcademicFinanceCollabSlice({ sharedServices: permitAll, paymentProvider: gw.p }).collectFeePayment({ context, payment }), /PAYMENT_POLICY_MISSING/);
  const slice = createWave2AcademicFinanceCollabSlice({ sharedServices: permitAll, paymentProvider: gw.p, paymentPolicy: policy });
  await assert.rejects(slice.collectFeePayment({ context, payment, mode: "OFFLINE" }), /PAYMENT_OFFLINE_FORBIDDEN/);
  await assert.rejects(slice.collectFeePayment({ context, payment: { ...payment, amount_minor: 0 } }), /INVALID|amount/);
  const denied = createWave2AcademicFinanceCollabSlice({ sharedServices: { authorization: { async authorizeOperation() { return { permitted: false }; } } }, paymentProvider: gw.p, paymentPolicy: policy });
  await assert.rejects(denied.collectFeePayment({ context, payment }), /UEP_AUTHORIZATION_DENIED/);
  assert.equal(gw.charges.length, 0);
  await slice.collectFeePayment({ context, payment });
  await assert.rejects(slice.collectFeePayment({ context, payment }), /EXTERNAL_OPERATION_EXISTS/);
});
