import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";

import { createSqliteIdentityAuthorityRepository } from "../authorization/sqlite-identity-authority.mjs";

const REQUIRED_METHODS = Object.freeze([
  "resolveActorByExternalIdentity",
  "resolveTenantForActor",
  "resolveTenantAuthorityRevision",
  "resolveResource",
  "resolveInstitutionMembership",
  "resolvePlatformSystemAuthority",
  "resolveServicePrincipal"
]);

const STATE = Object.freeze({
  CREATED: "created",
  STARTING: "starting",
  READY: "ready",
  CLOSED: "closed",
  FAILED: "failed"
});

export function createIdentityAuthorityLifecycle({
  databaseLifecycle,
  repositoryFactory = createSqliteIdentityAuthorityRepository
} = {}) {
  if (
    databaseLifecycle === null ||
    typeof databaseLifecycle !== "object" ||
    typeof databaseLifecycle.getDatabase !== "function" ||
    typeof databaseLifecycle.getState !== "function"
  ) {
    throw new TypeError(
      "A database lifecycle with getDatabase() is required"
    );
  }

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
      throw new Error("Identity authority repository is not ready");
    }

    return repository;
  }

  async function start() {
    if (state === STATE.READY) {
      return getState();
    }

    if (state === STATE.STARTING) {
      return startPromise;
    }

    if (state !== STATE.CREATED) {
      throw new Error(
        "Identity authority lifecycle cannot start from " + state
      );
    }

    state = STATE.STARTING;

    startPromise = Promise.resolve().then(() => {
      try {
        if (databaseLifecycle.getState()?.ready !== true) {
          throw new Error(
            "Database lifecycle must be ready before identity authority startup"
          );
        }

        const database = databaseLifecycle.getDatabase();
        const candidate = repositoryFactory(database);

        if (
          candidate === null ||
          typeof candidate !== "object" ||
          REQUIRED_METHODS.some(
            (method) => typeof candidate[method] !== "function"
          )
        ) {
          throw new TypeError(
            "Identity authority repository is incomplete"
          );
        }

        repository = candidate;
        state = STATE.READY;

        return getState();
      } catch (error) {
        failure = Object.freeze({
          name: error?.name ?? "Error",
          message: error?.message ?? "Identity authority startup failed"
        });

        repository = null;
        state = STATE.FAILED;

        throw error;
      }
    });

    return startPromise;
  }

  async function close() {
    if (state === STATE.CLOSED) {
      return getState();
    }

    if (state === STATE.STARTING && startPromise !== null) {
      try {
        await startPromise;
      } catch {
        return getState();
      }
    }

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
    kind: PROVENANCE_KIND.IDENTITY_AUTHORITY_LIFECYCLE,
    sourceModule: "src/persistence/identity-authority-lifecycle.mjs",
    ownerToken: databaseLifecycle
  });
}
