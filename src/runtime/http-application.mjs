import { randomUUID } from "node:crypto";

const HEALTH_LIVE_PATH = "/health/live";
const HEALTH_READY_PATH = "/health/ready";

function sendJson(response, statusCode, payload, requestId) {
  const body = JSON.stringify({
    ...payload,
    request_id: requestId
  });

  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "x-request-id": requestId
  });

  response.end(body);
}

function normalizeReadinessResult(result) {
  return (
    result !== null &&
    typeof result === "object" &&
    result.ready === true
  );
}

export function createHttpApplication({
  config,
  readinessCheck
} = {}) {
  if (
    config === null ||
    typeof config !== "object" ||
    typeof config.nodeEnv !== "string"
  ) {
    throw new TypeError("A valid runtime config is required");
  }

  if (typeof readinessCheck !== "function") {
    throw new TypeError("A readinessCheck function is required");
  }

  return async function handleRequest(request, response) {
    const requestId = randomUUID();

    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        sendJson(
          response,
          405,
          {
            status: "error",
            error: {
              code: "method_not_allowed",
              message: "Method not allowed"
            }
          },
          requestId
        );
        return;
      }

      const requestUrl = new URL(
        request.url ?? "/",
        "http://localhost"
      );

      if (requestUrl.pathname === HEALTH_LIVE_PATH) {
        sendJson(
          response,
          200,
          {
            status: "ok",
            data: {
              live: true
            }
          },
          requestId
        );
        return;
      }

      if (requestUrl.pathname === HEALTH_READY_PATH) {
        let readiness;

        try {
          readiness = await readinessCheck();
        } catch {
          readiness = null;
        }

        const ready = normalizeReadinessResult(readiness);

        sendJson(
          response,
          ready ? 200 : 503,
          {
            status: ready ? "ok" : "error",
            data: {
              ready
            },
            ...(
              ready
                ? {}
                : {
                    error: {
                      code: "service_not_ready",
                      message: "Service is not ready"
                    }
                  }
            )
          },
          requestId
        );
        return;
      }

      sendJson(
        response,
        404,
        {
          status: "error",
          error: {
            code: "route_not_found",
            message: "Route not found"
          }
        },
        requestId
      );
    } catch {
      if (!response.headersSent) {
        sendJson(
          response,
          500,
          {
            status: "error",
            error: {
              code: "internal_error",
              message: "An internal error occurred"
            }
          },
          requestId
        );
        return;
      }

      response.destroy();
    }
  };
}
