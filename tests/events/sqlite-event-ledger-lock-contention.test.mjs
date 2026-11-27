
import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createSqliteEventLedgerRepository } from "../../src/events/sqlite-event-ledger-repository.mjs";
import {
  EVENT_LEDGER_RECORD_SCOPE
} from "../../src/events/event-ledger-repository.mjs";

const TRUSTED_SCOPE = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
  record_owner_institution_id: "institution-001"
});

const contenderSource = `
const { parentPort, workerData } = require("node:worker_threads");

(async () => {
  const { createSqliteEventLedgerRepository } =
    await import(workerData.moduleUrl);
  const repository =
    createSqliteEventLedgerRepository(workerData.databasePath);
  const gate = new Int32Array(workerData.gate);

  parentPort.postMessage({ type: "ready" });
  while (Atomics.load(gate, 0) === 0) {
    Atomics.wait(gate, 0, 0);
  }

  parentPort.postMessage({ type: "attempting" });
  try {
    const result = await repository.appendSubmission(
      workerData.input,
      workerData.trustedScope
    );
    parentPort.postMessage({ type: "result", ok: true, result });
  } catch (error) {
    parentPort.postMessage({
      type: "result",
      ok: false,
      error: error.message
    });
  } finally {
    repository.close();
  }
})().catch((error) => {
  parentPort.postMessage({ type: "fatal", error: error.message });
});
`;

const lockHolderSource = `
const { parentPort, workerData } = require("node:worker_threads");
const { DatabaseSync } = require("node:sqlite");

const database = new DatabaseSync(workerData.databasePath);
database.exec("PRAGMA busy_timeout = 5000");
database.exec("BEGIN IMMEDIATE");
parentPort.postMessage({ type: "locked" });

const gate = new Int32Array(workerData.gate);
while (Atomics.load(gate, 0) === 0) {
  Atomics.wait(gate, 0, 0);
}

database.exec("ROLLBACK");
database.close();
parentPort.postMessage({ type: "released" });
`;

function nextMessage(worker) {
  return new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
  });
}

function nextExit(worker) {
  return new Promise((resolve, reject) => {
    worker.once("error", reject);
    worker.once("exit", resolve);
  });
}

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "uep-lock-contention-"));
  const databasePath = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(databasePath);

  return {
    databasePath,
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

test("repository writer waits for a competing SQLite write lock to be released", async () => {
  const db = fixture();
  const contenderGateBuffer =
    new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
  const contenderGate = new Int32Array(contenderGateBuffer);
  const lockGateBuffer =
    new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
  const lockGate = new Int32Array(lockGateBuffer);
  const moduleUrl = pathToFileURL(
    fileURLToPath(
      new URL("../../src/events/sqlite-event-ledger-repository.mjs", import.meta.url)
    )
  ).href;

  let contender;
  let lockHolder;

  try {
    contender = new Worker(contenderSource, {
      eval: true,
      workerData: {
        moduleUrl,
        databasePath: db.databasePath,
        gate: contenderGateBuffer,
        trustedScope: TRUSTED_SCOPE,
        input: {
          submission_id: "submission-after-lock",
          event: {
            event_id: "event-after-lock",
            tenant_id: TRUSTED_SCOPE.tenant_id,
            record_scope: TRUSTED_SCOPE.record_scope,
            record_owner_institution_id:
              TRUSTED_SCOPE.record_owner_institution_id
          },
          canonical_content: '{"event_id":"event-after-lock"}',
          disposition: "PENDING"
        }
      }
    });
    const contenderExitPromise = nextExit(contender);

    const ready = await nextMessage(contender);
    assert.deepEqual(ready, { type: "ready" });

    lockHolder = new Worker(lockHolderSource, {
      eval: true,
      workerData: {
        databasePath: db.databasePath,
        gate: lockGateBuffer
      }
    });
    const lockHolderExitPromise = nextExit(lockHolder);

    const locked = await nextMessage(lockHolder);
    assert.deepEqual(locked, { type: "locked" });

    const attemptingPromise = nextMessage(contender);
    Atomics.store(contenderGate, 0, 1);
    Atomics.notify(contenderGate, 0);

    const attempting = await attemptingPromise;
    assert.deepEqual(attempting, { type: "attempting" });

    const resultPromise = nextMessage(contender);
    const releasedPromise = nextMessage(lockHolder);
    Atomics.store(lockGate, 0, 1);
    Atomics.notify(lockGate, 0);

    const [result, released] = await Promise.all([
      resultPromise,
      releasedPromise
    ]);

    assert.deepEqual(released, { type: "released" });
    assert.equal(result.type, "result");
    assert.equal(result.ok, true);
    assert.equal(result.result.identity_result, "FIRST_SEEN");

    const [contenderExitCode, lockHolderExitCode] = await Promise.all([
      contenderExitPromise,
      lockHolderExitPromise
    ]);
    assert.equal(contenderExitCode, 0);
    assert.equal(lockHolderExitCode, 0);

    const verificationRepository =
      createSqliteEventLedgerRepository(db.databasePath);
    try {
      const records =
        await verificationRepository.getSubmissionsByEventId(
          "event-after-lock",
          TRUSTED_SCOPE
        );
      assert.equal(records.length, 1);
      assert.equal(records[0].submission_id, "submission-after-lock");
    } finally {
      verificationRepository.close();
    }
  } finally {
    Atomics.store(contenderGate, 0, 1);
    Atomics.notify(contenderGate, 0);
    Atomics.store(lockGate, 0, 1);
    Atomics.notify(lockGate, 0);

    if (contender) {
      await contender.terminate();
    }
    if (lockHolder) {
      await lockHolder.terminate();
    }

    db.cleanup();
  }
});
