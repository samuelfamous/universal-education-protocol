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

function validateConfig(config) {
  if (
    config === null ||
    typeof config !== "object" ||
    typeof config.host !== "string" ||
    config.host.trim().length === 0 ||
    !Number.isInteger(config.port) ||
    config.port < 0 ||
    config.port > 65535 ||
    !Number.isInteger(config.requestTimeoutMs) ||
    config.requestTimeoutMs < 1 ||
    !Number.isInteger(config.shutdownTimeoutMs) ||
    config.shutdownTimeoutMs < 1
  ) {
    throw new TypeError("Invalid HTTP server configuration");
  }
}

export function createHttpServer({
  config,
  readinessCheck
} = {}) {
  validateConfig(config);

  const application = createHttpApplication({
    config,
    readinessCheck
  });

  const server = createServer(application);

  server.requestTimeout = config.requestTimeoutMs;
  server.headersTimeout = Math.min(
    config.requestTimeoutMs,
    15000
  );
  server.keepAliveTimeout = 5000;

  let state = SERVER_STATE.CREATED;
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
      const timeout = setTimeout(() => {
        server.closeAllConnections();
      }, config.shutdownTimeoutMs);

      timeout.unref();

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
    });

    return closePromise;
  }

  return Object.freeze({
    listen,
    close,

    get state() {
      return state;
    },

    get address() {
      return server.address();
    },

    get timeouts() {
      return Object.freeze({
        request: server.requestTimeout,
        headers: server.headersTimeout,
        keepAlive: server.keepAliveTimeout
      });
    }
  });
}

export {
  SERVER_STATE
};
