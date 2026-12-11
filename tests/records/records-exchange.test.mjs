import test from "node:test";
import assert from "node:assert/strict";

import {
  createInMemoryRecordsExchangeRepository,
  ExchangeConflictError,
  ExchangeNotFoundError,
  InvalidExchangeTransitionError,
  validateExchangeRequest
} from "../../src/records/records-exchange.mjs";

function request(overrides = {}) {
  return {
    tenantId: "tenant-alpha",
    issuerInstitutionId: "college-a",
    recipientInstitutionId: "college-b",
    recordReference: "opaque-record-ref-001",
    recordType: "OFFICIAL_TRANSCRIPT",
    purpose: "TRANSFER_CREDIT_EVALUATION",
    idempotencyKey: "request-001",
    ...overrides
  };
}

test("validates a minimal institution-to-institution exchange request", () => {
  const result = validateExchangeRequest(request());
  assert.equal(result.issuerInstitutionId, "college-a");
  assert.equal(result.recipientInstitutionId, "college-b");
  assert.equal(Object.isFrozen(result), true);
});

test("rejects issuer and recipient being the same institution", () => {
  assert.throws(
    () => validateExchangeRequest(request({
      recipientInstitutionId: "college-a"
    })),
    /different institutions/
  );
});

test("rejects record references containing email addresses", () => {
  assert.throws(
    () => validateExchangeRequest(request({
      recordReference: "student@example.edu"
    })),
    /email address/
  );
});

test("creates an exchange in RECEIVED state with an audit event", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const exchange = repository.create(request());

  assert.equal(exchange.state, "RECEIVED");
  assert.equal(exchange.version, 1);

  const events = repository.listEvents(exchange.exchangeId, "tenant-alpha");
  assert.equal(events.length, 1);
  assert.equal(events[0].eventType, "EXCHANGE_RECEIVED");
});

test("repeated idempotency key and same payload returns existing exchange", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const first = repository.create(request());
  const second = repository.create(request());

  assert.equal(first.exchangeId, second.exchangeId);
});

test("idempotency key reused with different payload returns conflict", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  repository.create(request());

  assert.throws(
    () => repository.create(request({ recordReference: "different-ref" })),
    ExchangeConflictError
  );
});

test("enforces the permitted lifecycle", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  let exchange = repository.create(request());

  for (const nextState of [
    "VALIDATING",
    "VERIFIED",
    "EVALUATION_PENDING",
    "COMPLETED"
  ]) {
    exchange = repository.transition({
      exchangeId: exchange.exchangeId,
      tenantId: "tenant-alpha",
      expectedVersion: exchange.version,
      nextState,
      actor: "test-principal"
    });
  }

  assert.equal(exchange.state, "COMPLETED");
  assert.equal(exchange.version, 5);
});

test("does not allow evaluation before issuer verification", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const exchange = repository.create(request());

  assert.throws(
    () => repository.transition({
      exchangeId: exchange.exchangeId,
      tenantId: "tenant-alpha",
      expectedVersion: 1,
      nextState: "EVALUATION_PENDING",
      actor: "test-principal"
    }),
    InvalidExchangeTransitionError
  );
});

test("rejects stale concurrent updates using optimistic version checks", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const exchange = repository.create(request());

  repository.transition({
    exchangeId: exchange.exchangeId,
    tenantId: "tenant-alpha",
    expectedVersion: 1,
    nextState: "VALIDATING",
    actor: "test-principal"
  });

  assert.throws(
    () => repository.transition({
      exchangeId: exchange.exchangeId,
      tenantId: "tenant-alpha",
      expectedVersion: 1,
      nextState: "QUARANTINED",
      actor: "test-principal"
    }),
    ExchangeConflictError
  );
});

test("tenant cannot read another tenant's exchange", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const exchange = repository.create(request());

  assert.throws(
    () => repository.get(exchange.exchangeId, "tenant-beta"),
    ExchangeNotFoundError
  );
});

test("tenant cannot transition another tenant's exchange", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const exchange = repository.create(request());

  assert.throws(
    () => repository.transition({
      exchangeId: exchange.exchangeId,
      tenantId: "tenant-beta",
      expectedVersion: 1,
      nextState: "VALIDATING",
      actor: "test-principal"
    }),
    ExchangeNotFoundError
  );
});

test("audit history is immutable and returned as snapshots", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const exchange = repository.create(request());
  const events = repository.listEvents(exchange.exchangeId, "tenant-alpha");

  assert.equal(Object.isFrozen(events), true);
  assert.equal(Object.isFrozen(events[0]), true);
  assert.throws(() => events.push({ eventType: "FORGED" }), TypeError);
});

test("completed exchanges cannot transition again", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  let exchange = repository.create(request());

  for (const nextState of [
    "VALIDATING",
    "VERIFIED",
    "EVALUATION_PENDING",
    "COMPLETED"
  ]) {
    exchange = repository.transition({
      exchangeId: exchange.exchangeId,
      tenantId: "tenant-alpha",
      expectedVersion: exchange.version,
      nextState,
      actor: "test-principal"
    });
  }

  assert.throws(
    () => repository.transition({
      exchangeId: exchange.exchangeId,
      tenantId: "tenant-alpha",
      expectedVersion: exchange.version,
      nextState: "QUARANTINED",
      actor: "test-principal"
    }),
    InvalidExchangeTransitionError
  );
});

test("reference repository explicitly disclaims production guarantees", () => {
  const repository = createInMemoryRecordsExchangeRepository();
  const capabilities = repository.getCapabilities();

  assert.equal(capabilities.durable, false);
  assert.equal(capabilities.authorizationEnforced, false);
  assert.equal(capabilities.productionReady, false);
});
