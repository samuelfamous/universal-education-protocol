import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createExternalOperationLedger } from "../../src/runtime/external-operation-ledger.mjs";

// Item 42: outcomes of external calls are never guessed (UEP-ADR-015 5.4, 5.7).

const never = () => new Promise(() => {});
function ledger() {
  const db = new DatabaseSync(":memory:");
  return { l: createExternalOperationLedger({ db }), db };
}
const base = { tenantId: "t1", providerRef: "provider:test", request: { amount: 5 }, timeoutMs: 20, maxAttempts: 2 };

test("a timeout or a thrown call is INDETERMINATE, not success or failure", async () => {
  const { l } = ledger();
  assert.equal((await l.submit({ ...base, operationId: "op1", call: never })).status, "INDETERMINATE");
  assert.equal((await l.submit({ ...base, operationId: "op2", call: async () => { throw new Error("socket reset"); } })).status, "INDETERMINATE");
  assert.equal((await l.submit({ ...base, operationId: "op3", call: async () => ({ status: "PENDING" }) })).status, "INDETERMINATE");
  assert.equal((await l.submit({ ...base, operationId: "op4", call: async () => ({ status: "SUCCEEDED", provider_ref: "ch_1" }) })).status, "SUCCEEDED");
  assert.equal((await l.submit({ ...base, operationId: "op5", call: async () => ({ status: "FAILED", reason: "card declined" }) })).status, "FAILED");
  assert.deepEqual(l.history({ tenantId: "t1", operationId: "op1" }).map((h) => [h.kind, h.outcome, h.detail]), [["SUBMIT", "INDETERMINATE", "timeout"]]);
});

test("no retry while the outcome is indeterminate; reconciliation decides first", async () => {
  const { l } = ledger();
  await l.submit({ ...base, operationId: "op1", call: never });
  await assert.rejects(l.retry({ tenantId: "t1", operationId: "op1", call: async () => ({ status: "SUCCEEDED", provider_ref: "x" }), timeoutMs: 20 }), /EXTERNAL_OUTCOME_INDETERMINATE/);
  // Provider still unsure, or the status query fails: stays indeterminate.
  assert.equal((await l.reconcile({ tenantId: "t1", operationId: "op1", statusQuery: async () => ({ status: "UNKNOWN" }) })).status, "INDETERMINATE");
  assert.equal((await l.reconcile({ tenantId: "t1", operationId: "op1", statusQuery: async () => { throw new Error("down"); } })).status, "INDETERMINATE");
  // The provider did take it: reconciled as succeeded, and no second charge is possible.
  const ok = await l.reconcile({ tenantId: "t1", operationId: "op1", statusQuery: async ({ idempotency_key }) => ({ status: "SUCCEEDED", provider_ref: `ch_for_${idempotency_key}` }) });
  assert.equal(ok.status, "SUCCEEDED");
  assert.equal(ok.provider_result_ref, "ch_for_t1:op1");
  await assert.rejects(l.retry({ tenantId: "t1", operationId: "op1", call: never, timeoutMs: 20 }), /EXTERNAL_OPERATION_ALREADY_SUCCEEDED/);
});

test("retries reuse the idempotency key and stop at the policy limit", async () => {
  const { l } = ledger();
  const keys = [];
  const decline = async ({ idempotency_key }) => { keys.push(idempotency_key); return { status: "FAILED", reason: "declined" }; };
  await l.submit({ ...base, operationId: "op1", call: decline });
  const second = await l.retry({ tenantId: "t1", operationId: "op1", call: decline, timeoutMs: 20 });
  assert.equal(second.attempts, 2);
  await assert.rejects(l.retry({ tenantId: "t1", operationId: "op1", call: decline, timeoutMs: 20 }), /EXTERNAL_RETRY_LIMIT_REACHED/);
  assert.deepEqual(keys, ["t1:op1", "t1:op1"]);
  // NOT_FOUND at reconciliation means the provider never received it: a definite failure.
  await l.submit({ ...base, operationId: "op2", call: never });
  assert.equal((await l.reconcile({ tenantId: "t1", operationId: "op2", statusQuery: async () => ({ status: "NOT_FOUND" }) })).status, "FAILED");
});

test("timeouts and attempt limits must come from policy; operations cannot be resubmitted or rewritten", async () => {
  const { l, db } = ledger();
  await assert.rejects(l.submit({ ...base, operationId: "op1", call: never, timeoutMs: undefined }), /EXTERNAL_OPERATION_POLICY_MISSING/);
  await assert.rejects(l.submit({ ...base, operationId: "op1", call: never, maxAttempts: 0 }), /EXTERNAL_OPERATION_POLICY_MISSING/);
  await assert.rejects(l.submit({ ...base, operationId: "op1", call: null }), /EXTERNAL_PROVIDER_UNAVAILABLE/);
  await l.submit({ ...base, operationId: "op1", call: never });
  await assert.rejects(l.submit({ ...base, operationId: "op1", call: never }), /EXTERNAL_OPERATION_EXISTS/);
  for (const sql of ["UPDATE external_operations SET request_json = '{}'", "UPDATE external_operations SET max_attempts = 99", "UPDATE external_operation_attempts SET outcome = 'SUCCEEDED'", "DELETE FROM external_operation_attempts"]) {
    assert.throws(() => db.exec(sql), /APPEND_ONLY_VIOLATION/, sql);
  }
});
