const STATE = Object.freeze({
  CREATED: "created",
  STARTING: "starting",
  READY: "ready",
  CLOSING: "closing",
  CLOSED: "closed",
  FAILED: "failed"
});

function assertLifecycle(value, name) {
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.start !== "function" ||
    typeof value.close !== "function" ||
    typeof value.getState !== "function"
  ) {
    throw new TypeError(
      name + " must provide start(), close(), and getState()"
    );
  }
}

export function createApplicationPersistenceLifecycle({
  eventLedgerLifecycle,
  identityAuthorityLifecycle,
  policyAuthorityLifecycle = null,
  keyLifecycleLifecycle = null
} = {}) {
  assertLifecycle(eventLedgerLifecycle, "eventLedgerLifecycle");
  assertLifecycle(identityAuthorityLifecycle, "identityAuthorityLifecycle");

  if (policyAuthorityLifecycle !== null) {
    assertLifecycle(policyAuthorityLifecycle, "policyAuthorityLifecycle");
  }

  if (keyLifecycleLifecycle !== null) {
    assertLifecycle(keyLifecycleLifecycle, "keyLifecycleLifecycle");
  }

  let state = STATE.CREATED;
  let startPromise = null;
  let closePromise = null;
  let failure = null;

  function getState() {
    const ledger = eventLedgerLifecycle.getState();
    const identity = identityAuthorityLifecycle.getState();
    const policy = policyAuthorityLifecycle?.getState() ?? null;
    const keyLifecycle = keyLifecycleLifecycle?.getState() ?? null;

    const componentsReady =
      ledger.ready === true &&
      identity.ready === true &&
      (policy === null || policy.ready === true) &&
      (keyLifecycle === null || keyLifecycle.ready === true);

    return Object.freeze({
      state,
      ready: state === STATE.READY && componentsReady,
      eventLedger: ledger,
      identityAuthority: identity,
      policyAuthority: policy,
      keyLifecycle,
      failure
    });
  }

  async function closeResources() {
    let firstError = null;

    // Reverse startup order. The event-ledger lifecycle closes the
    // shared database, so it must be closed last.
    if (keyLifecycleLifecycle !== null) {
      try {
        await keyLifecycleLifecycle.close();
      } catch (error) {
        firstError = error;
      }
    }

    if (policyAuthorityLifecycle !== null) {
      try {
        await policyAuthorityLifecycle.close();
      } catch (error) {
        firstError ??= error;
      }
    }

    try {
      await identityAuthorityLifecycle.close();
    } catch (error) {
      firstError ??= error;
    }

    try {
      await eventLedgerLifecycle.close();
    } catch (error) {
      firstError ??= error;
    }

    if (firstError !== null) {
      throw firstError;
    }
  }

  function start() {
    if (state === STATE.READY) {
      return Promise.resolve(getState());
    }

    if (state === STATE.STARTING) {
      return startPromise;
    }

    if (state !== STATE.CREATED) {
      return Promise.reject(
        new Error("Application persistence cannot start from " + state)
      );
    }

    state = STATE.STARTING;

    startPromise = (async () => {
      try {
        await eventLedgerLifecycle.start();
        await identityAuthorityLifecycle.start();

        if (policyAuthorityLifecycle !== null) {
          await policyAuthorityLifecycle.start();
        }

        if (keyLifecycleLifecycle !== null) {
          await keyLifecycleLifecycle.start();
        }

        const result = getState();

        if (
          !result.eventLedger.ready ||
          !result.identityAuthority.ready ||
          (
            result.policyAuthority !== null &&
            !result.policyAuthority.ready
          ) ||
          (
            result.keyLifecycle !== null &&
            !result.keyLifecycle.ready
          )
        ) {
          throw new Error(
            "Application persistence components did not become ready"
          );
        }

        state = STATE.READY;
        return getState();
      } catch (error) {
        failure = Object.freeze({
          name: error?.name ?? "Error",
          message:
            error?.message ?? "Application persistence startup failed"
        });

        state = STATE.FAILED;

        try {
          await closeResources();
        } catch {
          // Preserve the original startup failure.
        }

        throw error;
      }
    })();

    return startPromise;
  }

  function close() {
    if (state === STATE.CLOSED) {
      return Promise.resolve(getState());
    }

    if (closePromise !== null) {
      return closePromise;
    }

    closePromise = (async () => {
      if (state === STATE.STARTING && startPromise !== null) {
        try {
          await startPromise;
        } catch {
          // Startup cleanup has already been attempted.
        }
      }

      if (state === STATE.CLOSED) {
        return getState();
      }

      state = STATE.CLOSING;

      try {
        await closeResources();
        state = STATE.CLOSED;
        return getState();
      } catch (error) {
        failure = Object.freeze({
          name: error?.name ?? "Error",
          message:
            error?.message ?? "Application persistence shutdown failed"
        });

        state = STATE.FAILED;
        throw error;
      }
    })();

    return closePromise;
  }

  return Object.freeze({
    start,
    close,
    getState
  });
}
