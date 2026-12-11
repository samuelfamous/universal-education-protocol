import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import {
  ExchangeConflictError,
  ExchangeNotFoundError,
  InvalidExchangeTransitionError
} from "../../src/records/records-exchange.mjs";
import {
  applyRecordsExchangeMigrations,
  createSqliteRecordsExchangeRepository
} from "../../src/records/sqlite-records-exchange-repository.mjs";

function tempDbPath(prefix = "records-exchange-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return {
    dir,
    dbPath: path.join(dir, "records.sqlite"),
    cleanup() {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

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

test("Phase 32.2: persists exchanges and lifecycle history across SQLite repository restarts", () => {
  const tmp = tempDbPath();
  try {
    const repo1 = createSqliteRecordsExchangeRepository({ dbPath: tmp.dbPath });
    let created = repo1.create(request());
    assert.equal(created.state, "RECEIVED");
    assert.equal(created.version, 1);

    created = repo1.transition({
      exchangeId: created.exchangeId,
      tenantId: "tenant-alpha",
      expectedVersion: 1,
      nextState: "VALIDATING",
      actor: "registrar-a"
    });
    created = repo1.transition({
      exchangeId: created.exchangeId,
      tenantId: "tenant-alpha",
      expectedVersion: 2,
      nextState: "VERIFIED",
      actor: "registrar-a"
    });
    repo1.close();

    // Reopen fresh connection against same SQLite file
    const repo2 = createSqliteRecordsExchangeRepository({ dbPath: tmp.dbPath });
    const reloaded = repo2.get(created.exchangeId, "tenant-alpha");
    assert.equal(reloaded.state, "VERIFIED");
    assert.equal(reloaded.version, 3);
    assert.equal(reloaded.recordReference, "opaque-record-ref-001");

    const events = repo2.listEvents(created.exchangeId, "tenant-alpha");
    assert.equal(events.length, 3);
    assert.deepEqual(
      events.map(e => e.toState),
      ["RECEIVED", "VALIDATING", "VERIFIED"]
    );
    assert.equal(Object.isFrozen(events), true);
    assert.equal(Object.isFrozen(events[0]), true);
    repo2.close();
  } finally {
    tmp.cleanup();
  }
});

test("Phase 32.2: enforces transaction-safe idempotency and rejects payload drift with 409", () => {
  const tmp = tempDbPath();
  try {
    const repo = createSqliteRecordsExchangeRepository({ dbPath: tmp.dbPath });
    const first = repo.create(request());
    const replay = repo.create(request());
    assert.equal(replay.exchangeId, first.exchangeId);
    assert.equal(replay.version, 1);

    assert.throws(
      () => repo.create(request({ recordReference: "opaque-record-ref-999" })),
      ExchangeConflictError
    );

    const events = repo.listEvents(first.exchangeId, "tenant-alpha");
    assert.equal(events.length, 1);
    repo.close();
  } finally {
    tmp.cleanup();
  }
});

test("Phase 32.2: database triggers block event history UPDATE/DELETE and exchange row DELETE or identity mutation", () => {
  const tmp = tempDbPath();
  try {
    const repo = createSqliteRecordsExchangeRepository({ dbPath: tmp.dbPath });
    const exchange = repo.create(request());
    repo.close();

    const rawDb = new DatabaseSync(tmp.dbPath);

    assert.throws(
      () => rawDb.exec("UPDATE records_exchange_events SET actor = 'forged'"),
      /append-only: updates are forbidden/
    );

    assert.throws(
      () => rawDb.exec("DELETE FROM records_exchange_events"),
      /append-only: deletes are forbidden/
    );

    assert.throws(
      () => rawDb.exec("DELETE FROM records_exchanges"),
      /rows cannot be deleted/
    );

    assert.throws(
      () =>
        rawDb.exec(
          "UPDATE records_exchanges SET record_reference = 'tampered', version = 2 WHERE exchange_id = '" +
            exchange.exchangeId +
            "'"
        ),
      /identity and request fields are immutable/
    );

    assert.throws(
      () =>
        rawDb.exec(
          "UPDATE records_exchanges SET state = 'COMPLETED', version = 5 WHERE exchange_id = '" +
            exchange.exchangeId +
            "'"
        ),
      /version must advance strictly by 1/
    );

    rawDb.close();
  } finally {
    tmp.cleanup();
  }
});

test("Phase 32.2: independent SQLite connections serialize concurrent idempotent creates and allow only one competing transition winner", async () => {
  const tmp = tempDbPath();
  try {
    const repoA = createSqliteRecordsExchangeRepository({ dbPath: tmp.dbPath });
    const repoB = createSqliteRecordsExchangeRepository({ dbPath: tmp.dbPath });

    // Concurrent idempotent creation across two independent connections
    const [createdA, createdB] = await Promise.all([
      Promise.resolve().then(() => repoA.create(request({ idempotencyKey: "concurrent-create-1" }))),
      Promise.resolve().then(() => repoB.create(request({ idempotencyKey: "concurrent-create-1" })))
    ]);

    assert.equal(createdA.exchangeId, createdB.exchangeId);
    assert.equal(repoA.listEvents(createdA.exchangeId, "tenant-alpha").length, 1);

    // Concurrent conflicting idempotency key across two independent connections
    const conflictResults = await Promise.allSettled([
      Promise.resolve().then(() =>
        repoA.create(request({ idempotencyKey: "concurrent-conflict-1", recordReference: "ref-A" }))
      ),
      Promise.resolve().then(() =>
        repoB.create(request({ idempotencyKey: "concurrent-conflict-1", recordReference: "ref-B" }))
      )
    ]);

    const fulfilled = conflictResults.filter(r => r.status === "fulfilled");
    const rejected = conflictResults.filter(r => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0].reason instanceof ExchangeConflictError);

    // Concurrent competing state transitions at version 1 -> exactly one winner
    const transitionResults = await Promise.allSettled([
      Promise.resolve().then(() =>
        repoA.transition({
          exchangeId: createdA.exchangeId,
          tenantId: "tenant-alpha",
          expectedVersion: 1,
          nextState: "VALIDATING",
          actor: "actor-a"
        })
      ),
      Promise.resolve().then(() =>
        repoB.transition({
          exchangeId: createdA.exchangeId,
          tenantId: "tenant-alpha",
          expectedVersion: 1,
          nextState: "QUARANTINED",
          actor: "actor-b"
        })
      )
    ]);

    const winners = transitionResults.filter(r => r.status === "fulfilled");
    const losers = transitionResults.filter(r => r.status === "rejected");
    assert.equal(winners.length, 1);
    assert.equal(losers.length, 1);
    assert.ok(losers[0].reason instanceof ExchangeConflictError);

    const finalState = repoA.get(createdA.exchangeId, "tenant-alpha");
    assert.equal(finalState.version, 2);
    assert.equal(repoA.listEvents(createdA.exchangeId, "tenant-alpha").length, 2);

    repoA.close();
    repoB.close();
  } finally {
    tmp.cleanup();
  }
});

test("Phase 32.2: enforces tenant isolation, terminal state locks, migration idempotency, and unmigrated fail-closed startup", () => {
  const tmp = tempDbPath();
  try {
    // Unmigrated database fails closed when autoMigrate is false
    const unmigratedConn = new DatabaseSync(tmp.dbPath);
    assert.throws(
      () => createSqliteRecordsExchangeRepository({ db: unmigratedConn, autoMigrate: false }),
      /unmigrated/
    );

    // Migrations are idempotent
    const m1 = applyRecordsExchangeMigrations(unmigratedConn);
    assert.deepEqual(m1.newlyApplied, [1]);
    const m2 = applyRecordsExchangeMigrations(unmigratedConn);
    assert.deepEqual(m2.newlyApplied, []);

    const repo = createSqliteRecordsExchangeRepository({ db: unmigratedConn, autoMigrate: false });
    const caps = repo.getCapabilities();
    assert.equal(caps.durable, true);
    assert.equal(caps.appendOnlyHistory, true);
    assert.equal(caps.transactionalIdempotency, true);
    assert.equal(caps.authorizationEnforced, false);
    assert.equal(caps.productionReady, false);

    let exchange = repo.create(request());
    assert.throws(() => repo.get(exchange.exchangeId, "tenant-beta"), ExchangeNotFoundError);
    assert.throws(
      () =>
        repo.transition({
          exchangeId: exchange.exchangeId,
          tenantId: "tenant-beta",
          expectedVersion: 1,
          nextState: "VALIDATING",
          actor: "intruder"
        }),
      ExchangeNotFoundError
    );

    for (const nextState of ["VALIDATING", "VERIFIED", "EVALUATION_PENDING", "COMPLETED"]) {
      exchange = repo.transition({
        exchangeId: exchange.exchangeId,
        tenantId: "tenant-alpha",
        expectedVersion: exchange.version,
        nextState,
        actor: "registrar-b"
      });
    }

    assert.throws(
      () =>
        repo.transition({
          exchangeId: exchange.exchangeId,
          tenantId: "tenant-alpha",
          expectedVersion: exchange.version,
          nextState: "QUARANTINED",
          actor: "registrar-b"
        }),
      InvalidExchangeTransitionError
    );

    repo.close();
    unmigratedConn.close();
  } finally {
    tmp.cleanup();
  }
});
