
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

function validateLifecycle(lifecycle) {
  if (
    lifecycle !== null &&
    (
      typeof lifecycle !== "object" ||
      typeof lifecycle.start !== "function" ||
      typeof lifecycle.close !== "function"
    )
  ) {
    throw new TypeError("Runtime lifecycle is invalid");
  }
}

async function closeResources(server, lifecycle) {
  let firstError = null;

  try {
    await server.close();
  } catch (error) {
    firstError = error;
  }

  if (lifecycle !== null) {
    try {
      await lifecycle.close();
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
  submitEvent,
  manageSigningKey,
  recordGovernanceEnvelope,
  manageRecordsExchange,
  manageRecordsReconciliation,
  executeDomainCommand,
  executeDomainQuery,
  serverFactory = createHttpServer,
  databaseLifecycle = null,
  lifecycle = null,
  authenticateRequest,
  operationalMonitor = null
} = {}) {
  if (typeof readinessCheck !== "function") {
    throw new TypeError("A readiness check is required");
  }

  if (typeof serverFactory !== "function") {
    throw new TypeError("A server factory is required");
  }

  if (databaseLifecycle !== null && lifecycle !== null) {
    throw new TypeError(
      "Provide either lifecycle or databaseLifecycle, not both"
    );
  }

  const managedLifecycle = lifecycle ?? databaseLifecycle;
  validateLifecycle(managedLifecycle);

  const hasExplicitEnv = arguments[0] !== undefined && Object.prototype.hasOwnProperty.call(arguments[0], "env");
  const envRuntimeConfig = createRuntimeConfig(env);

  if (config !== undefined) {
    if (config === null || typeof config !== "object" || Array.isArray(config)) {
      throw new TypeError("config must be a runtime configuration object");
    }

    if (envRuntimeConfig.isProduction || config.nodeEnv === "production") {
      const matchesEnv =
        hasExplicitEnv &&
        config.nodeEnv === envRuntimeConfig.nodeEnv &&
        config.host === envRuntimeConfig.host &&
        config.port === envRuntimeConfig.port &&
        config.requestTimeoutMs === envRuntimeConfig.requestTimeoutMs &&
        config.shutdownTimeoutMs === envRuntimeConfig.shutdownTimeoutMs &&
        config.maxRequestBodyBytes === envRuntimeConfig.maxRequestBodyBytes &&
        config.logLevel === envRuntimeConfig.logLevel;

      if (!matchesEnv) {
        const err = new TypeError(
          "Production bootstrap configuration must match the validated deployment environment; config overrides are not permitted."
        );
        err.code = "invalid_configuration";
        throw err;
      }
    }

    if (hasExplicitEnv && config.nodeEnv !== envRuntimeConfig.nodeEnv) {
      throw new TypeError(
        "Bootstrap runtime config nodeEnv must match the supplied environment."
      );
    }
  }

  const runtimeConfig = config ?? envRuntimeConfig;

  const server = serverFactory({
    config: runtimeConfig,
    readinessCheck,
    submitEvent,
    manageSigningKey,
    recordGovernanceEnvelope,
    manageRecordsExchange,
    manageRecordsReconciliation,
    executeDomainCommand,
    executeDomainQuery,
    authenticateRequest,
    operationalMonitor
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
        if (managedLifecycle !== null) {
          await managedLifecycle.start();
        }

        address = await server.listen();
        state = RUNTIME_STATE.RUNNING;
        return address;
      } catch (error) {
        state = RUNTIME_STATE.FAILED;

        try {
          await closeResources(server, managedLifecycle);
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
        await closeResources(server, managedLifecycle);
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
