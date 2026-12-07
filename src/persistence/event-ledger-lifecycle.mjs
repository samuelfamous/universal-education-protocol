import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";
import { createSqliteEventLedgerRepository } from "../events/sqlite-event-ledger-repository.mjs";

const REPOSITORY_METHODS = Object.freeze([
  "appendSubmission",
  "getEventIdentity",
  "getSubmissionsByEventId",
  "getEligibleAcceptedSubmissionsByEventId",
  "appendDispositionTransition",
  "getDispositionHistory"
]);

const STATES = Object.freeze({
  CREATED: "CREATED",
  STARTING: "STARTING",
  READY: "READY",
  CLOSING: "CLOSING",
  CLOSED: "CLOSED",
  FAILED: "FAILED"
});

function assertDatabaseLifecycle(value) {
  if (
    value === null ||
    typeof value !== "object" ||
    typeof value.start !== "function" ||
    typeof value.close !== "function" ||
    typeof value.getState !== "function" ||
    typeof value.getDatabase !== "function"
  ) {
    throw new TypeError(
      "databaseLifecycle must provide start(), close(), and getState()"
    );
  }
}

function assertRepository(value) {
  if (value === null || typeof value !== "object") {
    throw new TypeError("Repository factory must return a repository object");
  }

  for (const method of REPOSITORY_METHODS) {
    if (typeof value[method] !== "function") {
      throw new TypeError(
        `Repository is missing required method: ${method}`
      );
    }
  }

  if (typeof value.close !== "function") {
    throw new TypeError("Repository must provide close()");
  }
}

export function createEventLedgerLifecycle({
  databaseLifecycle,
  repositoryFactory = createSqliteEventLedgerRepository
} = {}) {
  assertDatabaseLifecycle(databaseLifecycle);

  if (typeof repositoryFactory !== "function") {
    throw new TypeError("repositoryFactory must be a function");
  }

  let state = STATES.CREATED;
  let repository = null;
  let startPromise = null;
  let closePromise = null;
  let failure = null;

  function getState() {
    const databaseState = databaseLifecycle.getState();

    return Object.freeze({
      state,
      ready: state === STATES.READY,
      databaseState: databaseState?.state ?? null
    });
  }

  function getRepository() {
    if (state !== STATES.READY || repository === null) {
      throw new Error("Event ledger repository is not ready");
    }

    return repository;
  }

  async function start() {
    if (state === STATES.READY) {
      return getState();
    }

    if (state === STATES.STARTING) {
      return startPromise;
    }

    if (state !== STATES.CREATED) {
      throw failure ?? new Error(
        `Cannot start event ledger lifecycle from state ${state}`
      );
    }

    state = STATES.STARTING;

    startPromise = (async () => {
      try {
        await databaseLifecycle.start();

        const databaseState = databaseLifecycle.getState();

        if (databaseState?.ready !== true) {
          throw new Error("Database lifecycle did not become ready");
        }

        const database = databaseLifecycle.getDatabase();

        if (
          database === null ||
          typeof database !== "object" ||
          typeof database.prepare !== "function" ||
          typeof database.exec !== "function"
        ) {
          throw new Error(
            "Database lifecycle did not provide a ready SQLite connection"
          );
        }

        const candidate = await repositoryFactory(database);

        try {
          assertRepository(candidate);
        } catch (error) {
          if (typeof candidate?.close === "function") {
            try {
              await candidate.close();
            } catch {
              // Preserve the repository validation error.
            }
          }

          throw error;
        }

        repository = candidate;
        state = STATES.READY;

        return getState();
      } catch (error) {
        failure = error;

        if (repository !== null) {
          try {
            await repository.close();
          } catch {
            // Preserve the original startup error.
          }

          repository = null;
        }

        try {
          await databaseLifecycle.close();
        } catch {
          // Preserve the original startup error.
        }

        state = STATES.FAILED;
        throw error;
      }
    })();

    return startPromise;
  }

  async function close() {
    if (state === STATES.CLOSED) {
      return getState();
    }

    if (closePromise !== null) {
      return closePromise;
    }

    closePromise = (async () => {
      if (state === STATES.STARTING && startPromise !== null) {
        try {
          await startPromise;
        } catch {
          // Startup performs its own cleanup; shutdown still completes.
        }
      }

      if (state === STATES.CLOSED) {
        return getState();
      }

      state = STATES.CLOSING;
      let closeError = null;

      if (repository !== null) {
        try {
          await repository.close();
        } catch (error) {
          closeError = error;
        }

        repository = null;
      }

      const databaseState = databaseLifecycle.getState();

      if (databaseState?.state !== "CLOSED") {
        try {
          await databaseLifecycle.close();
        } catch (error) {
          closeError ??= error;
        }
      }

      if (closeError !== null) {
        failure = closeError;
        state = STATES.FAILED;
        throw closeError;
      }

      state = STATES.CLOSED;
      return getState();
    })();

    return closePromise;
  }

  return registerProductionProvenance(Object.freeze({
    start,
    close,
    getState,
    getRepository
  }), {
    kind: PROVENANCE_KIND.EVENT_LEDGER_LIFECYCLE,
    sourceModule: "src/persistence/event-ledger-lifecycle.mjs",
    ownerToken: databaseLifecycle
  });
}
