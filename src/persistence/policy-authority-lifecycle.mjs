import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";
import {
  createSqlitePolicyAuthorityRepository
} from "../authorization/sqlite-policy-authority.mjs";

const STATE = Object.freeze({
  CREATED: "created",
  STARTING: "starting",
  READY: "ready",
  CLOSED: "closed",
  FAILED: "failed"
});

const REQUIRED_METHODS = Object.freeze([
  "resolvePolicySet",
  "resolvePolicySetByRef",
  "resolvePolicyVersion",
  "listPolicyVersions",
  "listPolicyApprovals",
  "listPolicyReferences",
  "listPublicationEvents"
]);

function assertDatabaseLifecycle(value) {
  if (
    value === null ||
    typeof value !== "object" ||
    typeof value.getDatabase !== "function" ||
    typeof value.getState !== "function"
  ) {
    throw new TypeError(
      "A database lifecycle with getDatabase() and getState() is required"
    );
  }
}

function assertRepository(repository) {
  if (repository === null || typeof repository !== "object") {
    throw new TypeError("Policy authority repository is invalid");
  }

  for (const method of REQUIRED_METHODS) {
    if (typeof repository[method] !== "function") {
      throw new TypeError(
        `Policy authority repository is missing ${method}()`
      );
    }
  }
}

export function createPolicyAuthorityLifecycle({
  databaseLifecycle,
  repositoryFactory = createSqlitePolicyAuthorityRepository
} = {}) {
  assertDatabaseLifecycle(databaseLifecycle);

  if (typeof repositoryFactory !== "function") {
    throw new TypeError("repositoryFactory must be a function");
  }

  let state = STATE.CREATED;
  let repository = null;
  let failure = null;
  let startPromise = null;

  function getState() {
    return Object.freeze({
      state,
      ready: state === STATE.READY,
      databaseState: databaseLifecycle.getState()?.state ?? null,
      failure
    });
  }

  function getRepository() {
    if (state !== STATE.READY || repository === null) {
      throw new Error("Policy authority repository is not ready");
    }

    return repository;
  }

  async function start() {
    if (state === STATE.READY) return getState();
    if (state === STATE.STARTING) return startPromise;

    if (state !== STATE.CREATED) {
      throw new Error(`Policy authority cannot start from state: ${state}`);
    }

    state = STATE.STARTING;

    startPromise = (async () => {
      try {
        if (databaseLifecycle.getState()?.ready !== true) {
          throw new Error(
            "Database lifecycle must be ready before policy authority startup"
          );
        }

        const database = databaseLifecycle.getDatabase();

        if (
          database === null ||
          typeof database !== "object" ||
          typeof database.prepare !== "function"
        ) {
          throw new TypeError("A ready SQLite connection is required");
        }

        const candidate = await repositoryFactory(database);
        assertRepository(candidate);

        repository = candidate;
        state = STATE.READY;

        return getState();
      } catch (error) {
        failure = Object.freeze({
          name: error?.name ?? "Error",
          message: error?.message ?? "Policy authority startup failed"
        });

        repository = null;
        state = STATE.FAILED;
        throw error;
      }
    })();

    return startPromise;
  }

  async function close() {
    if (state === STATE.CLOSED) return getState();

    if (state === STATE.STARTING && startPromise !== null) {
      try {
        await startPromise;
      } catch {
        // Preserve the startup failure while allowing cleanup.
      }
    }

    // The repository uses a caller-owned connection. Never close it here.
    repository = null;
    state = STATE.CLOSED;

    return getState();
  }

  return registerProductionProvenance(Object.freeze({
    start,
    close,
    getState,
    getRepository
  }), {
    kind: PROVENANCE_KIND.POLICY_AUTHORITY_LIFECYCLE,
    sourceModule: "src/persistence/policy-authority-lifecycle.mjs",
    ownerToken: databaseLifecycle
  });
}
