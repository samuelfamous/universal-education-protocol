
import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  applyEventLedgerMigrations
} from "../helpers/sqlite-event-ledger-database.mjs";
import {
  createSqliteEventLedgerRepository
} from "../../src/events/sqlite-event-ledger-repository.mjs";
import {
  EVENT_LEDGER_REPOSITORY_RESULT,
  EVENT_LEDGER_RECORD_SCOPE
} from "../../src/events/event-ledger-repository.mjs";

const TRUSTED_SCOPE = Object.freeze({
  tenant_id: "tenant-001",
  record_scope: EVENT_LEDGER_RECORD_SCOPE.INSTITUTION,
  record_owner_institution_id: "institution-001"
});

const workerSource = `
const { parentPort, workerData } = require("node:worker_threads");

(async () => {
  const { createSqliteEventLedgerRepository } =
    await import(workerData.moduleUrl);

  const repository =
    createSqliteEventLedgerRepository(workerData.databasePath);

  const gate = new Int32Array(workerData.gate);

  Atomics.add(gate, 0, 1);
  Atomics.notify(gate, 0);

  while (Atomics.load(gate, 1) === 0) {
    Atomics.wait(gate, 1, 0);
  }

  try {
    const result = await repository[workerData.method](
      workerData.input,
      workerData.trustedScope
    );
    parentPort.postMessage({ ok: true, result });

    if (workerData.holdOpenAfterResult) {
      Atomics.wait(gate, 2, 0);
    }
  } catch (error) {
    parentPort.postMessage({ ok: false, error: error.message });
  } finally {
    repository.close();
  }
})().catch((error) => {
  parentPort.postMessage({ ok: false, error: error.message });
});
`;

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "uep-multi-connection-"));
  const databasePath = join(directory, "ledger.sqlite");
  applyEventLedgerMigrations(databasePath);

  return {
    databasePath,
    cleanup() {
      rmSync(directory, { recursive: true, force: true });
    }
  };
}

function submission(id, canonicalContent) {
  return {
    submission_id: id,
    event: {
      event_id: "event-shared",
      event_type: "student.record.updated",
      tenant_id: TRUSTED_SCOPE.tenant_id,
      record_scope: TRUSTED_SCOPE.record_scope,
      record_owner_institution_id:
        TRUSTED_SCOPE.record_owner_institution_id
    },
    canonical_content: canonicalContent,
    disposition: "PENDING"
  };
}

function transition(id, target) {
  return {
    transition_id: id,
    submission_id: "submission-shared",
    event_id: "event-shared",
    from_disposition: "PENDING",
    to_disposition: target,
    actor_ref: "actor-001",
    authorization_evidence_ref: "evidence-001",
    reason: "Concurrent disposition review",
    occurred_at: "2026-11-21T14:00:00.000Z"
  };
}

async function runWorkers(databasePath, operations) {
  const gateBuffer = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT * 2);
  const gate = new Int32Array(gateBuffer);

  const moduleUrl = pathToFileURL(
    fileURLToPath(
      new URL("../../src/events/sqlite-event-ledger-repository.mjs", import.meta.url)
    )
  ).href;

  const workers = operations.map(({ method, input }) => {
    const worker = new Worker(workerSource, {
      eval: true,
      workerData: {
        moduleUrl,
        databasePath,
        method,
        input,
        trustedScope: TRUSTED_SCOPE,
        gate: gateBuffer
      }
    });

    return new Promise((resolve, reject) => {
      let message;
      let hasMessage = false;
      let hasExited = false;
      let exitCode;
      let settled = false;

      const fail = (error) => {
        if (settled) {
          return;
        }

        settled = true;
        reject(error);
      };

      const finish = () => {
        if (settled || !hasMessage || !hasExited) {
          return;
        }

        if (exitCode !== 0) {
          fail(new Error("Worker exited with code " + exitCode));
          return;
        }

        settled = true;
        resolve(message);
      };

      worker.once("message", (result) => {
        message = result;
        hasMessage = true;
        finish();
      });

      worker.once("error", fail);

      worker.once("exit", (code) => {
        hasExited = true;
        exitCode = code;

        if (!hasMessage && code === 0) {
          fail(new Error("Worker exited without returning a result."));
          return;
        }

        finish();
      });
    });
  });

  while (Atomics.load(gate, 0) < operations.length) {
    await new Promise((resolve) => setImmediate(resolve));
  }

  Atomics.store(gate, 1, 1);
  Atomics.notify(gate, 1);

  return Promise.all(workers);
}

test("independent connections serialize identical event submissions", async () => {
  const db = fixture();
  const repository = createSqliteEventLedgerRepository(db.databasePath);

  try {
    const results = await runWorkers(db.databasePath, [
      {
        method: "appendSubmission",
        input: submission("submission-a", '{"event_id":"event-shared"}')
      },
      {
        method: "appendSubmission",
        input: submission("submission-b", '{"event_id":"event-shared"}')
      }
    ]);

    assert.equal(results.every((result) => result.ok), true);

    const identities = results.map((result) => result.result.identity_result);

    assert.equal(
      identities.filter(
        (value) => value === EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
      ).length,
      1
    );

    assert.equal(
      identities.filter(
        (value) => value === EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE
      ).length,
      1
    );

    const records =
      await repository.getSubmissionsByEventId(
        "event-shared",
        TRUSTED_SCOPE
      );

    assert.equal(records.length, 2);
    assert.equal(
      (await repository.getEventIdentity(
        "event-shared",
        TRUSTED_SCOPE
      )).integrity_conflict_detected,
      false
    );
  } finally {
    repository.close();
    db.cleanup();
  }
});

test("independent connections preserve one baseline during conflicting submissions", async () => {
  const db = fixture();
  const repository = createSqliteEventLedgerRepository(db.databasePath);

  try {
    const results = await runWorkers(db.databasePath, [
      {
        method: "appendSubmission",
        input: submission("submission-a", '{"version":1}')
      },
      {
        method: "appendSubmission",
        input: submission("submission-b", '{"version":2}')
      }
    ]);

    assert.equal(results.every((result) => result.ok), true);

    const identities = results.map((result) => result.result.identity_result);

    assert.equal(
      identities.filter(
        (value) => value === EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
      ).length,
      1
    );

    assert.equal(
      identities.filter(
        (value) => value === EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT
      ).length,
      1
    );

    const identity = await repository.getEventIdentity(
      "event-shared",
      TRUSTED_SCOPE
    );
    const records =
      await repository.getSubmissionsByEventId(
        "event-shared",
        TRUSTED_SCOPE
      );

    assert.equal(identity.integrity_conflict_detected, true);
    assert.equal(records.length, 2);
    assert.equal(
      records.find(
        (record) => record.identity_result ===
          EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
      ).canonical_content,
      identity.canonical_content
    );
  } finally {
    repository.close();
    db.cleanup();
  }
});

test("independent connections allow only one competing disposition transition", async () => {
  const db = fixture();
  const repository = createSqliteEventLedgerRepository(db.databasePath);

  try {
    await repository.appendSubmission({
      submission_id: "submission-shared",
      event: {
        event_id: "event-shared",
        tenant_id: TRUSTED_SCOPE.tenant_id,
        record_scope: TRUSTED_SCOPE.record_scope,
        record_owner_institution_id:
          TRUSTED_SCOPE.record_owner_institution_id
      },
      canonical_content: '{"event_id":"event-shared"}',
      disposition: "PENDING"
    }, TRUSTED_SCOPE);

    const results = await runWorkers(db.databasePath, [
      {
        method: "appendDispositionTransition",
        input: transition("transition-accept", "ACCEPTED")
      },
      {
        method: "appendDispositionTransition",
        input: transition("transition-reject", "REJECTED")
      }
    ]);

    assert.equal(
      results.filter((result) => result.ok).length,
      1
    );

    assert.equal(
      results.filter(
        (result) =>
          !result.ok &&
          result.error.includes("Stale disposition transition")
      ).length,
      1
    );

    const history =
      await repository.getDispositionHistory(
        "submission-shared",
        TRUSTED_SCOPE
      );

    assert.equal(history.length, 1);
    assert.equal(
      ["ACCEPTED", "REJECTED"].includes(history[0].to_disposition),
      true
    );
  } finally {
    repository.close();
    db.cleanup();
  }
});

test("committed submissions survive abrupt worker termination and repository reopen", async () => {
  const db = fixture();
  const gateBuffer = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT * 3);
  const gate = new Int32Array(gateBuffer);
  const moduleUrl = pathToFileURL(
    fileURLToPath(
      new URL("../../src/events/sqlite-event-ledger-repository.mjs", import.meta.url)
    )
  ).href;

  let worker;

  try {
    worker = new Worker(workerSource, {
      eval: true,
      workerData: {
        moduleUrl,
        databasePath: db.databasePath,
        method: "appendSubmission",
        input: submission(
          "submission-crash",
          '{"event_id":"event-shared","version":1}'
        ),
        trustedScope: TRUSTED_SCOPE,
        gate: gateBuffer,
        holdOpenAfterResult: true
      }
    });

    const resultPromise = new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
    });

    while (Atomics.load(gate, 0) < 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }

    Atomics.store(gate, 1, 1);
    Atomics.notify(gate, 1);

    const result = await resultPromise;
    assert.equal(result.ok, true);
    assert.equal(
      result.result.identity_result,
      EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
    );

    const exitCode = await worker.terminate();
    assert.notEqual(exitCode, 0);

    worker = undefined;

    const recoveredRepository =
      createSqliteEventLedgerRepository(db.databasePath);

    try {
      const identity =
        await recoveredRepository.getEventIdentity(
          "event-shared",
          TRUSTED_SCOPE
        );
      const records =
        await recoveredRepository.getSubmissionsByEventId(
          "event-shared",
          TRUSTED_SCOPE
        );

      assert.equal(
        identity.canonical_content,
        '{"event_id":"event-shared","version":1}'
      );
      assert.equal(identity.first_submission_id, "submission-crash");
      assert.equal(identity.integrity_conflict_detected, false);
      assert.equal(records.length, 1);
      assert.equal(records[0].submission_id, "submission-crash");
      assert.equal(records[0].disposition, "PENDING");
    } finally {
      recoveredRepository.close();
    }
  } finally {
    if (worker) {
      await worker.terminate();
    }

    db.cleanup();
  }
});
