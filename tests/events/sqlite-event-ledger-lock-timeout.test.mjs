
import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";
import { createSqliteEventLedgerRepository } from "../../src/events/sqlite-event-ledger-repository.mjs";
import {
  EVENT_LEDGER_RECORD_SCOPE
} from "../../src/events/event-ledger-repository.mjs";

const TRUSTED_SCOPE = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
  record_owner_institution_id: "institution-001"
});

const retryWorkerSource = `
const { parentPort, workerData } = require("node:worker_threads");

(async () => {
  const { createSqliteEventLedgerRepository } =
    await import(workerData.moduleUrl);
  const repository =
    createSqliteEventLedgerRepository(workerData.databasePath);
  const gate = new Int32Array(workerData.gate);

  parentPort.postMessage({ type: "ready" });
  try {
    try {
      await repository.appendSubmission(
        workerData.input,
        workerData.trustedScope
      );
      parentPort.postMessage({
        type: "first-attempt",
        ok: true
      });
    } catch (error) {
      parentPort.postMessage({
        type: "first-attempt",
        ok: false,
        error: error.message
      });
    }

    while (Atomics.load(gate, 0) === 0) {
      Atomics.wait(gate, 0, 0);
    }

    const result = await repository.appendSubmission(
      workerData.input,
      workerData.trustedScope
    );
    parentPort.postMessage({
      type: "retry",
      ok: true,
      identity_result: result.identity_result
    });
  } catch (error) {
    parentPort.postMessage({
      type: "fatal",
      error: error.message
    });
  } finally {
    repository.close();
  }
})().catch((error) => {
  parentPort.postMessage({ type: "fatal", error: error.message });
});
`;

function nextMessage(worker) {
  return new Promise((resolve, reject) => {
    worker.once("message", resolve);
    worker.once("error", reject);
  });
}

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "uep-lock-timeout-"));
  const databasePath = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(databasePath);

  return {
    databasePath,
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

test("lock timeout leaves no partial write and the same repository can retry", async () => {
  const db = fixture();
  const gateBuffer =
    new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
  const gate = new Int32Array(gateBuffer);
  const lockConnection = new DatabaseSync(db.databasePath);
  lockConnection.exec("PRAGMA busy_timeout = 5000");

  let worker;

  try {
    lockConnection.exec("BEGIN IMMEDIATE");

    const moduleUrl = pathToFileURL(
      fileURLToPath(
        new URL("../../src/events/sqlite-event-ledger-repository.mjs", import.meta.url)
      )
    ).href;

    worker = new Worker(retryWorkerSource, {
      eval: true,
      workerData: {
        moduleUrl,
        databasePath: db.databasePath,
        gate: gateBuffer,
        trustedScope: TRUSTED_SCOPE,
        input: {
          submission_id: "submission-after-timeout",
          event: {
            event_id: "event-after-timeout",
            tenant_id: TRUSTED_SCOPE.tenant_id,
            record_scope: TRUSTED_SCOPE.record_scope,
            record_owner_institution_id:
              TRUSTED_SCOPE.record_owner_institution_id
          },
          canonical_content: '{"event_id":"event-after-timeout"}',
          disposition: "PENDING"
        }
      }
    });

    const ready = await nextMessage(worker);
    assert.deepEqual(ready, { type: "ready" });

    const firstAttempt = await nextMessage(worker);
    assert.equal(firstAttempt.type, "first-attempt");
    assert.equal(firstAttempt.ok, false);
    assert.match(firstAttempt.error, /database is locked/i);

    lockConnection.exec("ROLLBACK");
    lockConnection.close();

    const retryPromise = nextMessage(worker);
    Atomics.store(gate, 0, 1);
    Atomics.notify(gate, 0);

    const retry = await retryPromise;
    assert.deepEqual(retry, {
      type: "retry",
      ok: true,
      identity_result: "FIRST_SEEN"
    });

    const exitCode = await new Promise((resolve, reject) => {
      worker.once("error", reject);
      worker.once("exit", resolve);
    });
    assert.equal(exitCode, 0);
    worker = undefined;

    const verificationRepository =
      createSqliteEventLedgerRepository(db.databasePath);
    try {
      const identity =
        await verificationRepository.getEventIdentity(
          "event-after-timeout",
          TRUSTED_SCOPE
        );
      const records =
        await verificationRepository.getSubmissionsByEventId(
          "event-after-timeout",
          TRUSTED_SCOPE
        );

      assert.equal(identity.first_submission_id, "submission-after-timeout");
      assert.equal(records.length, 1);
      assert.equal(records[0].submission_id, "submission-after-timeout");
    } finally {
      verificationRepository.close();
    }
  } finally {
    if (lockConnection.isOpen) {
      lockConnection.exec("ROLLBACK");
      lockConnection.close();
    }

    if (worker) {
      await worker.terminate();
    }

    db.cleanup();
  }
});
