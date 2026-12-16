import { createServer } from "node:http";

import {
  createHttpApplication
} from "./http-application.mjs";

const SERVER_STATE = Object.freeze({
  CREATED: "created",
  LISTENING: "listening",
  CLOSING: "closing",
  CLOSED: "closed"
});

const DEFAULT_KEEP_ALIVE_TIMEOUT_MS = 5000;
const DEFAULT_MAX_HEADERS_COUNT = 100;
const DEFAULT_MAX_CONNECTIONS = 1024;
const DEFAULT_MAX_CONCURRENT_REQUESTS = 256;
const DEFAULT_MAX_REQUEST_BODY_BYTES = 1048576;

function validatePositiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError("Invalid HTTP server configuration");
  }
}

function validateConfig(config) {
  if (
    config === null ||
    typeof config !== "object" ||
    typeof config.host !== "string" ||
    config.host.trim().length === 0 ||
    !Number.isInteger(config.port) ||
    config.port < 0 ||
    config.port > 65535
  ) {
    throw new TypeError("Invalid HTTP server configuration");
  }

  validatePositiveInteger(config.requestTimeoutMs, "requestTimeoutMs");
  validatePositiveInteger(config.shutdownTimeoutMs, "shutdownTimeoutMs");

  if (config.headersTimeoutMs !== undefined) {
    validatePositiveInteger(config.headersTimeoutMs, "headersTimeoutMs");
    if (config.headersTimeoutMs > config.requestTimeoutMs) {
      throw new TypeError("Invalid HTTP server configuration");
    }
  }
  if (config.keepAliveTimeoutMs !== undefined) {
    validatePositiveInteger(config.keepAliveTimeoutMs, "keepAliveTimeoutMs");
  }
  if (config.maxHeadersCount !== undefined) {
    validatePositiveInteger(config.maxHeadersCount, "maxHeadersCount");
  }
  if (config.maxConnections !== undefined) {
    validatePositiveInteger(config.maxConnections, "maxConnections");
  }
  if (config.maxConcurrentRequests !== undefined) {
    validatePositiveInteger(config.maxConcurrentRequests, "maxConcurrentRequests");
  }
  if (config.maxRequestBodyBytes !== undefined) {
    validatePositiveInteger(config.maxRequestBodyBytes, "maxRequestBodyBytes");
  }
}

export function createHttpServer({
  config,
  readinessCheck,
  submitEvent,
  manageSigningKey,
  recordGovernanceEnvelope,
  manageRecordsExchange,
  manageRecordsReconciliation,
  executeDomainCommand,
  executeDomainQuery,
  authenticateRequest,
  operationalMonitor = null
} = {}) {
  validateConfig(config);

  let state = SERVER_STATE.CREATED;
  let activeRequests = 0;
  let drainWaiters = [];

  function notifyDrainIfIdle() {
    if (activeRequests === 0 && drainWaiters.length > 0) {
      const waiters = drainWaiters;
      drainWaiters = [];
      for (const resolve of waiters) {
        resolve();
      }
    }
  }

  const application = createHttpApplication({
    config,
    readinessCheck,
    submitEvent,
    manageSigningKey,
    recordGovernanceEnvelope,
    manageRecordsExchange,
    manageRecordsReconciliation,
    executeDomainCommand,
    executeDomainQuery,
    authenticateRequest,
    operationalMonitor,
    isDraining: () => state === SERVER_STATE.CLOSING || state === SERVER_STATE.CLOSED,
    onRequestStart: () => {
      activeRequests += 1;
    },
    onRequestEnd: () => {
      activeRequests = Math.max(0, activeRequests - 1);
      notifyDrainIfIdle();
    }
  });

  const server = createServer(application);

  server.requestTimeout = config.requestTimeoutMs;
  server.headersTimeout = config.headersTimeoutMs ?? Math.min(
    config.requestTimeoutMs,
    15000
  );
  server.keepAliveTimeout = config.keepAliveTimeoutMs ?? DEFAULT_KEEP_ALIVE_TIMEOUT_MS;
  server.maxHeadersCount = config.maxHeadersCount ?? DEFAULT_MAX_HEADERS_COUNT;
  server.maxConnections = config.maxConnections ?? DEFAULT_MAX_CONNECTIONS;

  let listenPromise = null;
  let closePromise = null;

  function listen() {
    if (state !== SERVER_STATE.CREATED) {
      return Promise.reject(
        new Error(`Cannot listen while server is ${state}`)
      );
    }

    if (listenPromise !== null) {
      return listenPromise;
    }

    listenPromise = new Promise((resolve, reject) => {
      const onError = (error) => {
        server.off("listening", onListening);
        listenPromise = null;
        reject(error);
      };

      const onListening = () => {
        server.off("error", onError);
        state = SERVER_STATE.LISTENING;
        resolve(server.address());
      };

      server.once("error", onError);
      server.once("listening", onListening);

      server.listen(config.port, config.host);
    });

    return listenPromise;
  }

  function close() {
    if (closePromise !== null) {
      return closePromise;
    }

    if (state === SERVER_STATE.CLOSED) {
      return Promise.resolve();
    }

    if (state === SERVER_STATE.CREATED) {
      state = SERVER_STATE.CLOSED;
      return Promise.resolve();
    }

    if (state !== SERVER_STATE.LISTENING) {
      return Promise.reject(
        new Error(`Cannot close server while server is ${state}`)
      );
    }

    state = SERVER_STATE.CLOSING;

    closePromise = new Promise((resolve, reject) => {
      let forceClosed = false;

      const timeout = setTimeout(() => {
        forceClosed = true;
        server.closeAllConnections();
      }, config.shutdownTimeoutMs);

      timeout.unref();

      const waitForInFlight = activeRequests === 0
        ? Promise.resolve()
        : new Promise((drainResolve) => {
            drainWaiters.push(drainResolve);
          });

      server.close((error) => {
        clearTimeout(timeout);
        state = SERVER_STATE.CLOSED;

        if (error) {
          reject(error);
          return;
        }

        resolve();
      });

      server.closeIdleConnections();

      void waitForInFlight.then(() => {
        if (!forceClosed) {
          server.closeIdleConnections();
        }
      });
    });

    return closePromise;
  }

  return Object.freeze({
    listen,
    close,

    get state() {
      return state;
    },

    get activeRequests() {
      return activeRequests;
    },

    get address() {
      return server.address();
    },

    get timeouts() {
      return Object.freeze({
        request: server.requestTimeout,
        headers: server.headersTimeout,
        keepAlive: server.keepAliveTimeout,
        shutdown: config.shutdownTimeoutMs
      });
    },

    get limits() {
      return Object.freeze({
        maxHeadersCount: server.maxHeadersCount,
        maxConnections: server.maxConnections,
        maxConcurrentRequests: config.maxConcurrentRequests ?? DEFAULT_MAX_CONCURRENT_REQUESTS,
        maxRequestBodyBytes: config.maxRequestBodyBytes ?? DEFAULT_MAX_REQUEST_BODY_BYTES
      });
    }
  });
}

export {
  SERVER_STATE
};
