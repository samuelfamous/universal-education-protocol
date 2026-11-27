
import { createRuntimeConfig } from "./runtime-config.mjs";
import { createHttpServer } from "./http-server.mjs";

export const RUNTIME_STATE = Object.freeze({
  CREATED: "created",
  STARTING: "starting",
  RUNNING: "running",
  STOPPING: "stopping",
  STOPPED: "stopped",
  FAILED: "failed"
});

function validateServer(server) {
  if (
    server === null ||
    typeof server !== "object" ||
    typeof server.listen !== "function" ||
    typeof server.close !== "function"
  ) {
    throw new TypeError("Server factory returned an invalid server");
  }
}

function validateDatabaseLifecycle(databaseLifecycle) {
  if (
    databaseLifecycle !== null &&
    (
      typeof databaseLifecycle !== "object" ||
      typeof databaseLifecycle.start !== "function" ||
      typeof databaseLifecycle.close !== "function"
    )
  ) {
    throw new TypeError("Database lifecycle is invalid");
  }
}

async function closeResources(server, databaseLifecycle) {
  let firstError = null;

  try {
    await server.close();
  } catch (error) {
    firstError = error;
  }

  if (databaseLifecycle !== null) {
    try {
      await databaseLifecycle.close();
    } catch (error) {
      firstError ??= error;
    }
  }

  if (firstError !== null) {
    throw firstError;
  }
}

export function createRuntimeBootstrap({
  env = process.env,
  config,
  readinessCheck,
  serverFactory = createHttpServer,
  databaseLifecycle = null
} = {}) {
  if (typeof readinessCheck !== "function") {
    throw new TypeError("A readiness check is required");
  }

  if (typeof serverFactory !== "function") {
    throw new TypeError("A server factory is required");
  }

  validateDatabaseLifecycle(databaseLifecycle);

  const runtimeConfig = config ?? createRuntimeConfig(env);

  const server = serverFactory({
    config: runtimeConfig,
    readinessCheck
  });

  validateServer(server);

  let state = RUNTIME_STATE.CREATED;
  let startPromise = null;
  let stopPromise = null;
  let address = null;

  function start() {
    if (state === RUNTIME_STATE.RUNNING) {
      return Promise.resolve(address);
    }

    if (state === RUNTIME_STATE.STARTING) {
      return startPromise;
    }

    if (state !== RUNTIME_STATE.CREATED) {
      return Promise.reject(
        new Error(`Cannot start runtime while it is ${state}`)
      );
    }

    state = RUNTIME_STATE.STARTING;

    startPromise = (async () => {
      try {
        if (databaseLifecycle !== null) {
          await databaseLifecycle.start();
        }

        address = await server.listen();
        state = RUNTIME_STATE.RUNNING;
        return address;
      } catch (error) {
        state = RUNTIME_STATE.FAILED;

        try {
          await closeResources(server, databaseLifecycle);
        } catch {
          // Preserve the original startup failure.
        }

        address = null;
        throw error;
      }
    })();

    return startPromise;
  }

  function stop() {
    if (stopPromise !== null) {
      return stopPromise;
    }

    if (state === RUNTIME_STATE.STOPPED) {
      return Promise.resolve();
    }

    stopPromise = (async () => {
      if (state === RUNTIME_STATE.STARTING) {
        try {
          await startPromise;
        } catch {
          // Startup cleanup has already been attempted.
        }
      }

      if (state === RUNTIME_STATE.STOPPED) {
        return;
      }

      state = RUNTIME_STATE.STOPPING;

      try {
        await closeResources(server, databaseLifecycle);
        state = RUNTIME_STATE.STOPPED;
        address = null;
      } catch (error) {
        state = RUNTIME_STATE.FAILED;
        throw error;
      }
    })();

    return stopPromise;
  }

  return Object.freeze({
    start,
    stop,

    get state() {
      return state;
    },

    get config() {
      return runtimeConfig;
    },

    get address() {
      return address;
    }
  });
}
