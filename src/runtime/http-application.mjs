import { randomUUID } from "node:crypto";
import { redactSensitiveValue, sanitizeDiagnosticMessage } from "../security/diagnostic-sanitizer.mjs";

const HEALTH_LIVE_PATH = "/health/live";
const HEALTH_READY_PATH = "/health/ready";
const EVENT_SUBMISSION_PATH = "/api/v1/events";
const SIGNING_KEY_LIFECYCLE_PATH = "/api/v1/authority/signing-keys";
const GOVERNANCE_ENVELOPE_PATH = "/api/v1/authority/governance-envelopes";
const RECORDS_EXCHANGE_PATH = "/api/v1/records/exchanges";
const DOMAIN_COMMAND_PATH = "/api/v1/domain/commands";
const DOMAIN_QUERY_PATH = "/api/v1/domain/queries";
const DEFAULT_MAX_REQUEST_BODY_BYTES = 1048576;
const DEFAULT_MAX_CONCURRENT_REQUESTS = 256;
const MAX_URL_LENGTH = 2048;

function sendJson(response, statusCode, payload, requestId, method, extraHeaders = {}, draining = false) {
  if (response.headersSent || response.writableEnded) {
    return;
  }
  const body = JSON.stringify({ ...payload, request_id: requestId });
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "x-request-id": requestId,
    ...(draining ? { connection: "close" } : {}),
    ...extraHeaders
  });
  response.end(method === "HEAD" ? undefined : body);
}

function normalizeReadinessResult(result) {
  if (result === null || typeof result !== "object") {
    return false;
  }
  if (result.overall !== undefined && typeof result.overall === "object") {
    return result.overall.ready === true;
  }
  return result.ready === true;
}

function isVerifiedPrincipal(principal) {
  return principal !== null &&
    typeof principal === "object" &&
    principal.verified === true &&
    typeof principal.issuer === "string" &&
    principal.issuer.length > 0 &&
    typeof principal.subject === "string" &&
    principal.subject.length > 0;
}

async function readJsonBody(request, maxBytes, bodyTimeoutMs) {
  const contentType = request.headers["content-type"] ?? "";
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    return { ok: false, statusCode: 415, code: "unsupported_media_type", message: "Content-Type must be application/json" };
  }

  const declaredLength = request.headers["content-length"];
  const transferEncoding = request.headers["transfer-encoding"];
  if (declaredLength !== undefined && transferEncoding !== undefined) {
    return { ok: false, statusCode: 400, code: "invalid_request_headers", message: "Conflicting Content-Length and Transfer-Encoding headers" };
  }

  if (declaredLength !== undefined) {
    if (!/^\d+$/.test(declaredLength)) {
      return { ok: false, statusCode: 400, code: "invalid_content_length", message: "Invalid Content-Length" };
    }
    if (Number(declaredLength) > maxBytes) {
      request.resume();
      return { ok: false, statusCode: 413, code: "request_body_too_large", message: "Request body exceeds the configured limit" };
    }
  }

  const chunks = [];
  let totalBytes = 0;
  let timedOut = false;
  let timer = null;

  if (Number.isSafeInteger(bodyTimeoutMs) && bodyTimeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      request.destroy(new Error("Request body read timed out"));
    }, bodyTimeoutMs);
    timer.unref();
  }

  try {
    for await (const chunk of request) {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        request.resume();
        return { ok: false, statusCode: 413, code: "request_body_too_large", message: "Request body exceeds the configured limit" };
      }
      chunks.push(chunk);
    }
  } catch {
    if (timedOut) {
      return { ok: false, statusCode: 408, code: "request_timeout", message: "Request body timed out" };
    }
    return { ok: false, statusCode: 400, code: "request_body_unreadable", message: "Request body could not be read" };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }

  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return { ok: false, statusCode: 400, code: "invalid_json", message: "Request body must contain valid JSON" };
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, statusCode: 400, code: "invalid_request_body", message: "Request body must be a JSON object" };
  }
  return { ok: true, value };
}

const RECONCILIATION_CASES_BASE_PATH = "/api/v1/records/reconciliation/cases";
function parseReconciliationPath(pathname) {
  if (pathname === RECONCILIATION_CASES_BASE_PATH) return { kind: "collection" };
  const prefix = `${RECONCILIATION_CASES_BASE_PATH}/`;
  if (!pathname.startsWith(prefix)) return null;
  const parts = pathname.slice(prefix.length).split("/").filter(Boolean);
  if (parts.length === 1) return { kind: "case", caseId: decodeURIComponent(parts[0]) };
  if (parts.length === 2 && parts[1] === "history") return { kind: "history", caseId: decodeURIComponent(parts[0]) };
  if (parts.length === 2 && parts[1] === "decisions") return { kind: "decisions", caseId: decodeURIComponent(parts[0]) };
  return null;
}
function sendReconciliationResult(response, result, requestId, method, draining, successStatus = 200) {
  if (result && typeof result === "object" && result.status === "executed") { sendJson(response, successStatus, { status: "executed", data: result.data ?? null }, requestId, method, {}, draining); return; }
  if (result && typeof result === "object" && result.status === "denied") { sendJson(response, 403, { status: "error", error: { code: "records_reconciliation_forbidden", message: "Records reconciliation operation is not authorized" } }, requestId, method, {}, draining); return; }
  if (result && typeof result === "object" && result.status === "not_found") { sendJson(response, 404, { status: "error", error: { code: "records_reconciliation_not_found", message: "Reconciliation case was not found" } }, requestId, method, {}, draining); return; }
  if (result && typeof result === "object" && result.status === "conflict") { sendJson(response, 409, { status: "error", error: { code: "records_reconciliation_conflict", message: "Reconciliation state or authority revision conflict" } }, requestId, method, {}, draining); return; }
  if (result && typeof result === "object" && result.status === "invalid") { sendJson(response, 400, { status: "error", error: { code: "invalid_reconciliation_request", message: "Reconciliation request payload or parameters are invalid" } }, requestId, method, {}, draining); return; }
  sendJson(response, 503, { status: "error", error: { code: "records_reconciliation_unavailable", message: "Records reconciliation service is unavailable" } }, requestId, method, {}, draining);
}

export function createHttpApplication({
  config,
  readinessCheck,
  submitEvent,
  manageSigningKey,
  recordGovernanceEnvelope,
  manageRecordsExchange,
  manageRecordsReconciliation,
  manageOfflinePlatform,
  executeDomainCommand,
  executeDomainQuery,
  authenticateRequest,
  isDraining = () => false,
  operationalMonitor = null,
  onRequestStart,
  onRequestEnd
} = {}) {
  if (config === null || typeof config !== "object" || typeof config.nodeEnv !== "string") {
    throw new TypeError("A valid runtime config is required");
  }
  if (typeof readinessCheck !== "function") {
    throw new TypeError("A readinessCheck function is required");
  }
  if (submitEvent !== undefined && typeof submitEvent !== "function") {
    throw new TypeError("submitEvent must be a function when provided");
  }
  if (manageSigningKey !== undefined && typeof manageSigningKey !== "function") {
    throw new TypeError("manageSigningKey must be a function when provided");
  }
  if (recordGovernanceEnvelope !== undefined && typeof recordGovernanceEnvelope !== "function") {
    throw new TypeError("recordGovernanceEnvelope must be a function when provided");
  }
  if (manageRecordsExchange !== undefined && typeof manageRecordsExchange !== "function") {
    throw new TypeError("manageRecordsExchange must be a function when provided");
  }
  if (manageRecordsReconciliation !== undefined && typeof manageRecordsReconciliation !== "function") {
    throw new TypeError("manageRecordsReconciliation must be a function when provided");
  }
  if (manageOfflinePlatform !== undefined && typeof manageOfflinePlatform !== "function") {
    throw new TypeError("manageOfflinePlatform must be a function when provided");
  }
  if (executeDomainCommand !== undefined && typeof executeDomainCommand !== "function") {
    throw new TypeError("executeDomainCommand must be a function when provided");
  }
  if (executeDomainQuery !== undefined && typeof executeDomainQuery !== "function") {
    throw new TypeError("executeDomainQuery must be a function when provided");
  }
  if ((typeof submitEvent === "function" || typeof manageSigningKey === "function" || typeof recordGovernanceEnvelope === "function" || typeof manageRecordsExchange === "function" || typeof manageRecordsReconciliation === "function" || typeof manageOfflinePlatform === "function" || typeof executeDomainCommand === "function" || typeof executeDomainQuery === "function") && typeof authenticateRequest !== "function") {
    throw new TypeError("authenticateRequest is required when protected endpoints are configured");
  }
  if (authenticateRequest !== undefined && typeof authenticateRequest !== "function") {
    throw new TypeError("authenticateRequest must be a function when provided");
  }
  if (typeof isDraining !== "function") {
    throw new TypeError("isDraining must be a function when provided");
  }
  if (
    operationalMonitor !== null &&
    (typeof operationalMonitor !== "object" || typeof operationalMonitor.collectDiagnostics !== "function")
  ) {
    throw new TypeError("operationalMonitor must be null or an object with collectDiagnostics()");
  }

  const maxBytes = config.maxRequestBodyBytes ?? DEFAULT_MAX_REQUEST_BODY_BYTES;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new TypeError("maxRequestBodyBytes must be a positive safe integer");
  }

  const maxConcurrentRequests = config.maxConcurrentRequests ?? DEFAULT_MAX_CONCURRENT_REQUESTS;
  if (!Number.isSafeInteger(maxConcurrentRequests) || maxConcurrentRequests < 1) {
    throw new TypeError("maxConcurrentRequests must be a positive safe integer");
  }

  const bodyTimeoutMs = config.requestTimeoutMs ?? null;
  if (bodyTimeoutMs !== null && (!Number.isSafeInteger(bodyTimeoutMs) || bodyTimeoutMs < 1)) {
    throw new TypeError("requestTimeoutMs must be a positive safe integer");
  }

  let activeRequests = 0;

  return async function handleRequest(request, response) {
    const requestId = randomUUID();
    const drainingNow = isDraining() === true;

    if (drainingNow) {
      request.resume();
      sendJson(
        response,
        503,
        { status: "error", error: { code: "server_shutting_down", message: "Server is shutting down" } },
        requestId,
        request.method,
        { "retry-after": "1" },
        true
      );
      return;
    }

    if (activeRequests >= maxConcurrentRequests) {
      request.resume();
      sendJson(
        response,
        503,
        { status: "error", error: { code: "service_busy", message: "Server concurrency limit reached" } },
        requestId,
        request.method,
        { "retry-after": "1" },
        isDraining() === true
      );
      return;
    }

    activeRequests += 1;
    if (typeof onRequestStart === "function") {
      onRequestStart();
    }

    try {
      const rawUrl = request.url ?? "/";
      if (typeof rawUrl !== "string" || rawUrl.length > MAX_URL_LENGTH) {
        request.resume();
        sendJson(
          response,
          414,
          { status: "error", error: { code: "uri_too_long", message: "Request URI exceeds maximum length" } },
          requestId,
          request.method,
          {},
          isDraining() === true
        );
        return;
      }

      let requestUrl;
      try {
        requestUrl = new URL(rawUrl, "http://localhost");
      } catch {
        request.resume();
        sendJson(
          response,
          400,
          { status: "error", error: { code: "invalid_request_uri", message: "Request URI is invalid" } },
          requestId,
          request.method,
          {},
          isDraining() === true
        );
        return;
      }

      if (requestUrl.pathname === HEALTH_LIVE_PATH || requestUrl.pathname === HEALTH_READY_PATH) {
        if (request.method !== "GET" && request.method !== "HEAD") {
          sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (requestUrl.pathname === HEALTH_LIVE_PATH) {
          sendJson(response, 200, { status: "ok", data: { live: true } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        let readiness;
        try { readiness = await readinessCheck(); } catch { readiness = null; }
        let operations = null;
        if (operationalMonitor !== null) {
          try {
            operations = redactSensitiveValue(operationalMonitor.collectDiagnostics());
          } catch {
            operations = {
              status: "critical",
              healthy: false,
              reason: "operational_diagnostics_unavailable"
            };
          }
        }
        const operationsHealthy = operations === null ? true : operations.healthy === true;
        const ready = !isDraining() && normalizeReadinessResult(readiness) && operationsHealthy;
        const live = readiness !== null && typeof readiness === "object" && readiness.liveness !== undefined
          ? readiness.liveness.ready !== false && readiness.liveness.live !== false
          : true;
        const planes = readiness !== null && typeof readiness === "object"
          ? {
              liveness: {
                status: readiness.liveness?.status ?? (live ? "healthy" : "stopped"),
                live,
                ready: live
              },
              ...(readiness.persistence !== undefined ? { persistence: { status: readiness.persistence?.status ?? (readiness.persistence?.ready === true ? "ready" : "unavailable"), ready: readiness.persistence?.ready === true } } : {}),
              ...(readiness.application !== undefined ? {
                application: {
                  status: readiness.application?.status ?? (readiness.application?.ready === true ? "ready" : "unavailable"),
                  configured: readiness.application?.configured === true,
                  ready: readiness.application?.ready === true,
                  ...(readiness.application?.failure ? { failure: { category: readiness.application.failure.category ?? "invalid_configuration", code: readiness.application.failure.code ?? "composition_failed" } } : {})
                }
              } : {}),
              ...(readiness.authorization !== undefined ? {
                authorization: {
                  status: readiness.authorization?.status ?? (readiness.authorization?.ready === true ? "ready" : "unavailable"),
                  configured: readiness.authorization?.configured === true,
                  ready: readiness.authorization?.ready === true,
                  reason: readiness.authorization?.reason ? sanitizeDiagnosticMessage(String(readiness.authorization.reason), "authorization_degraded") : null,
                  ...(readiness.authorization?.providers ? {
                    providers: Object.fromEntries(
                      Object.entries(readiness.authorization.providers).map(([k, v]) => [
                        k,
                        {
                          healthy: v?.healthy === true,
                          provenance_verified: v?.provenance_verified === true,
                          authority: v?.authority ? sanitizeDiagnosticMessage(String(v.authority), "authority") : null
                        }
                      ])
                    )
                  } : {})
                }
              } : {}),
              ...(readiness.overall !== undefined ? { overall: readiness.overall } : {})
            }
          : { liveness: { status: "healthy", live: true, ready: true } };
        sendJson(response, ready ? 200 : 503, {
          status: ready ? "ok" : "error",
          data: {
            ready,
            ...planes,
            ...(operations !== null ? { operations } : {})
          },
          ...(!ready ? { error: { code: "service_not_ready", message: "Service is not ready" } } : {})
        }, requestId, request.method, {}, isDraining() === true);
        return;
      }

      if (requestUrl.pathname === EVENT_SUBMISSION_PATH) {
        if (request.method !== "POST") {
          sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (typeof submitEvent !== "function") {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: "submission_service_unavailable", message: "Event submission is not configured" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let authentication;
        try {
          authentication = await authenticateRequest(request);
        } catch {
          authentication = { status: "unavailable" };
        }

        if (authentication?.status === "unauthenticated") {
          request.resume();
          sendJson(response, 401, {
            status: "error",
            error: { code: "authentication_required", message: "A valid bearer token is required" }
          }, requestId, request.method, { "www-authenticate": "Bearer realm=\"uep-api\"" }, isDraining() === true);
          return;
        }

        if (authentication?.status !== "authenticated" || !isVerifiedPrincipal(authentication.principal)) {
          request.resume();
          sendJson(response, 503, {
            status: "error",
            error: { code: "authentication_unavailable", message: "Request authentication could not be verified" }
          }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
        if (!parsed.ok) {
          sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let result;
        try {
          result = await submitEvent({
            submission: parsed.value,
            requestId,
            authenticatedPrincipal: authentication.principal
          });
        } catch {
          result = null;
        }
        if (result !== null && typeof result === "object" && result.status === "accepted") {
          sendJson(response, 202, { status: "accepted", data: result.data ?? null }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (result !== null && typeof result === "object" && result.status === "denied") {
          sendJson(response, 403, { status: "error", error: { code: "submission_forbidden", message: "Event submission is not authorized" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        sendJson(response, 503, { status: "error", error: { code: "submission_unavailable", message: "Event submission could not be authorized or completed" } }, requestId, request.method, {}, isDraining() === true);
        return;
      }

      // Item 86: domain commands. Identity comes from the verified bearer token
      // through the request-scoped identity, never from the body.
      if (requestUrl.pathname === DOMAIN_COMMAND_PATH || requestUrl.pathname === DOMAIN_QUERY_PATH) {
        const drain = isDraining() === true;
        const isQuery = requestUrl.pathname === DOMAIN_QUERY_PATH;
        const execute = isQuery ? executeDomainQuery : executeDomainCommand;
        if (request.method !== "POST") {
          sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, drain);
          return;
        }
        if (typeof execute !== "function") {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: isQuery ? "domain_queries_unavailable" : "domain_commands_unavailable", message: "This domain route is not configured" } }, requestId, request.method, {}, drain);
          return;
        }
        let authentication;
        try {
          authentication = await authenticateRequest(request);
        } catch {
          authentication = { status: "unavailable" };
        }
        if (authentication?.status === "unauthenticated") {
          request.resume();
          sendJson(response, 401, { status: "error", error: { code: "authentication_required", message: "A valid bearer token is required" } }, requestId, request.method, { "www-authenticate": "Bearer realm=\"uep-api\"" }, drain);
          return;
        }
        if (authentication?.status !== "authenticated" || !isVerifiedPrincipal(authentication.principal)) {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: "authentication_unavailable", message: "Request authentication could not be verified" } }, requestId, request.method, {}, drain);
          return;
        }
        const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
        if (!parsed.ok) {
          sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, drain);
          return;
        }
        let result;
        try {
          result = isQuery
            ? await execute({ query: parsed.value, requestId, authenticatedPrincipal: authentication.principal })
            : await execute({ command: parsed.value, requestId, authenticatedPrincipal: authentication.principal });
        } catch {
          result = null;
        }
        const code = typeof result?.code === "string" ? result.code : null;
        if (result?.status === "accepted") {
          sendJson(response, 200, { status: "accepted", data: result.data ?? null }, requestId, request.method, {}, drain);
        } else if (result?.status === "denied") {
          sendJson(response, 403, { status: "error", error: { code: code ?? "domain_command_forbidden", message: "The domain command is not authorized" } }, requestId, request.method, {}, drain);
        } else if (result?.status === "rejected") {
          sendJson(response, 400, { status: "error", error: { code: code ?? "invalid_domain_command", message: "The domain command was rejected" } }, requestId, request.method, {}, drain);
        } else if (result?.status === "conflict") {
          sendJson(response, 409, { status: "error", error: { code: code ?? "domain_command_conflict", message: "The record changed or already exists; read it again before changing it" } }, requestId, request.method, {}, drain);
        } else {
          sendJson(response, 503, { status: "error", error: { code: "domain_command_unavailable", message: "The domain command could not be completed" } }, requestId, request.method, {}, drain);
        }
        return;
      }

      if (requestUrl.pathname === SIGNING_KEY_LIFECYCLE_PATH) {
        if (request.method !== "POST") {
          sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (typeof manageSigningKey !== "function") {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: "key_lifecycle_unavailable", message: "Signing key lifecycle management is not configured" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let authentication;
        try {
          authentication = await authenticateRequest(request);
        } catch {
          authentication = { status: "unavailable" };
        }

        if (authentication?.status === "unauthenticated") {
          request.resume();
          sendJson(response, 401, {
            status: "error",
            error: { code: "authentication_required", message: "A valid bearer token is required" }
          }, requestId, request.method, { "www-authenticate": 'Bearer realm="uep-api"' }, isDraining() === true);
          return;
        }

        if (authentication?.status !== "authenticated" || !isVerifiedPrincipal(authentication.principal)) {
          request.resume();
          sendJson(response, 503, {
            status: "error",
            error: { code: "authentication_unavailable", message: "Request authentication could not be verified" }
          }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
        if (!parsed.ok) {
          sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let result;
        try {
          result = await manageSigningKey({
            command: parsed.value,
            requestId,
            authenticatedPrincipal: authentication.principal
          });
        } catch {
          result = null;
        }
        if (result !== null && typeof result === "object" && result.status === "executed") {
          sendJson(response, 200, { status: "executed", data: result.data ?? null }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (result !== null && typeof result === "object" && result.status === "denied") {
          sendJson(response, 403, { status: "error", error: { code: "key_lifecycle_forbidden", message: "Signing key lifecycle operation is not authorized" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        sendJson(response, 503, { status: "error", error: { code: "key_lifecycle_unavailable", message: "Signing key lifecycle operation could not be authorized or completed" } }, requestId, request.method, {}, isDraining() === true);
        return;
      }

      if (requestUrl.pathname === GOVERNANCE_ENVELOPE_PATH) {
        if (request.method !== "POST") {
          sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (typeof recordGovernanceEnvelope !== "function") {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: "governance_envelope_unavailable", message: "Governance envelope authoring is not configured" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let authentication;
        try {
          authentication = await authenticateRequest(request);
        } catch {
          authentication = { status: "unavailable" };
        }

        if (authentication?.status === "unauthenticated") {
          request.resume();
          sendJson(response, 401, {
            status: "error",
            error: { code: "authentication_required", message: "A valid bearer token is required" }
          }, requestId, request.method, { "www-authenticate": 'Bearer realm="uep-api"' }, isDraining() === true);
          return;
        }

        if (authentication?.status !== "authenticated" || !isVerifiedPrincipal(authentication.principal)) {
          request.resume();
          sendJson(response, 503, {
            status: "error",
            error: { code: "authentication_unavailable", message: "Request authentication could not be verified" }
          }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
        if (!parsed.ok) {
          sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let result;
        try {
          result = await recordGovernanceEnvelope({
            command: parsed.value,
            requestId,
            authenticatedPrincipal: authentication.principal
          });
        } catch {
          result = null;
        }
        if (result !== null && typeof result === "object" && result.status === "executed") {
          sendJson(response, 200, { status: "executed", data: result.data ?? null }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (result !== null && typeof result === "object" && result.status === "denied") {
          sendJson(response, 403, { status: "error", error: { code: "governance_envelope_forbidden", message: "Governance envelope authoring is not authorized" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        sendJson(response, 503, { status: "error", error: { code: "governance_envelope_unavailable", message: "Governance envelope authoring could not be authorized or completed" } }, requestId, request.method, {}, isDraining() === true);
        return;
      }

if (requestUrl.pathname.startsWith("/api/v1/offline/")) {
        const draining = isDraining() === true;
        if (typeof manageOfflinePlatform !== "function") {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: "offline_platform_unavailable", message: "Offline platform service is not configured" } }, requestId, request.method, {}, draining);
          return;
        }
        let authentication;
        try { authentication = await authenticateRequest(request); } catch { authentication = { status: "unavailable" }; }
        if (authentication?.status === "unauthenticated") {
          request.resume();
          sendJson(response, 401, { status: "error", error: { code: "authentication_required", message: "A valid bearer token is required" } }, requestId, request.method, { "www-authenticate": `Bearer realm="uep-api"` }, draining);
          return;
        }
        if (authentication?.status !== "authenticated" || !isVerifiedPrincipal(authentication.principal)) {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: "authentication_unavailable", message: "Request authentication could not be verified" } }, requestId, request.method, {}, draining);
          return;
        }

        let payload = {};
        if (request.method === "POST") {
          const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
          if (!parsed.ok) {
            sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, draining);
            return;
          }
          payload = parsed.value;
        } else if (request.method !== "GET") {
          request.resume();
          sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, draining);
          return;
        }

        const route = requestUrl.pathname.slice("/api/v1/offline/".length);
        let result;
        try {
          result = await manageOfflinePlatform({
            route,
            method: request.method,
            query: Object.fromEntries(requestUrl.searchParams.entries()),
            payload,
            requestId,
            authenticatedPrincipal: authentication.principal
          });
        } catch {
          result = null;
        }

        if (result?.status === "executed") {
          sendJson(response, result.statusCode ?? 200, { status: "executed", data: result.data ?? null }, requestId, request.method, {}, draining);
          return;
        }
        if (result?.status === "denied") {
          sendJson(response, 403, { status: "error", error: { code: result.code ?? "offline_platform_forbidden", message: result.message ?? "Offline platform operation is not authorized" } }, requestId, request.method, {}, draining);
          return;
        }
        if (result?.status === "conflict") {
          sendJson(response, 409, { status: "error", error: { code: result.code ?? "offline_platform_conflict", message: result.message ?? "Offline platform state or authority conflict" } }, requestId, request.method, {}, draining);
          return;
        }
        if (result?.status === "invalid") {
          sendJson(response, 400, { status: "error", error: { code: result.code ?? "invalid_offline_request", message: result.message ?? "Offline platform request is invalid" } }, requestId, request.method, {}, draining);
          return;
        }
        sendJson(response, 503, { status: "error", error: { code: "offline_platform_unavailable", message: "Offline platform service is unavailable" } }, requestId, request.method, {}, draining);
        return;
      }

      const reconRoute = parseReconciliationPath(requestUrl.pathname);
      if (reconRoute !== null) {
        const draining = isDraining() === true;
        if (typeof manageRecordsReconciliation !== "function") { request.resume(); sendJson(response, 503, { status: "error", error: { code: "records_reconciliation_unavailable", message: "Records reconciliation service is not configured" } }, requestId, request.method, {}, draining); return; }
        let authentication; try { authentication = await authenticateRequest(request); } catch { authentication = { status: "unavailable" }; }
        if (authentication?.status === "unauthenticated") { request.resume(); sendJson(response, 401, { status: "error", error: { code: "authentication_required", message: "A valid bearer token is required" } }, requestId, request.method, { "www-authenticate": `Bearer realm="uep-api"` }, draining); return; }
        if (authentication?.status !== "authenticated" || !isVerifiedPrincipal(authentication.principal)) { request.resume(); sendJson(response, 503, { status: "error", error: { code: "authentication_unavailable", message: "Request authentication could not be verified" } }, requestId, request.method, {}, draining); return; }
        let command; let successStatus = 200;
        if (reconRoute.kind === "collection") {
          if (request.method !== "POST") { request.resume(); sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, draining); return; }
          const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
          if (!parsed.ok) { sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, draining); return; }
          const candidate = parsed.value.candidate ?? parsed.value;
          const expectedAuthorityRevision = parsed.value.expectedAuthorityRevision ?? parsed.value.expected_authority_revision;
          command = { operation: "evaluate", payload: { candidate, expectedAuthorityRevision } };
          successStatus = 201;
        } else if (reconRoute.kind === "case" || reconRoute.kind === "history") {
          if (request.method !== "GET") { request.resume(); sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, draining); return; }
          const tenantId = requestUrl.searchParams.get("tenantId") ?? requestUrl.searchParams.get("tenant_id") ?? "";
          const institutionId = requestUrl.searchParams.get("institutionId") ?? requestUrl.searchParams.get("institution_id") ?? "";
          if (!tenantId || !institutionId || !reconRoute.caseId) { sendJson(response, 400, { status: "error", error: { code: "invalid_query_parameters", message: "tenantId and institutionId query parameters are required" } }, requestId, request.method, {}, draining); return; }
          command = { operation: "inspect", payload: { tenantId, institutionId, caseId: reconRoute.caseId } };
        } else if (reconRoute.kind === "decisions") {
          if (request.method !== "POST") { request.resume(); sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, draining); return; }
          const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
          if (!parsed.ok) { sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, draining); return; }
          const baseResolution = parsed.value.resolution ?? parsed.value;
          const expectedAuthorityRevision = parsed.value.expectedAuthorityRevision ?? parsed.value.expected_authority_revision;
          command = { operation: "resolve", payload: { resolution: { ...baseResolution, caseId: reconRoute.caseId }, expectedAuthorityRevision } };
        }
        let result; try { result = await manageRecordsReconciliation({ command, requestId, authenticatedPrincipal: authentication.principal }); } catch { result = null; }
        if (result?.status === "executed" && reconRoute.kind === "case") { sendJson(response, 200, { status: "executed", data: { reconciliationCase: result.data?.reconciliationCase ?? null } }, requestId, request.method, {}, draining); return; }
        if (result?.status === "executed" && reconRoute.kind === "history") { sendJson(response, 200, { status: "executed", data: { caseId: reconRoute.caseId, evidence: result.data?.evidence ?? [], decisions: result.data?.decisions ?? [] } }, requestId, request.method, {}, draining); return; }
        sendReconciliationResult(response, result, requestId, request.method, draining, successStatus);
        return;
      }
      if (requestUrl.pathname === RECORDS_EXCHANGE_PATH) {
        if (request.method !== "POST" && request.method !== "GET") {
          sendJson(response, 405, { status: "error", error: { code: "method_not_allowed", message: "Method not allowed" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (typeof manageRecordsExchange !== "function") {
          request.resume();
          sendJson(response, 503, { status: "error", error: { code: "records_exchange_unavailable", message: "Records exchange service is not configured" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let authentication;
        try {
          authentication = await authenticateRequest(request);
        } catch {
          authentication = { status: "unavailable" };
        }

        if (authentication?.status === "unauthenticated") {
          request.resume();
          sendJson(response, 401, {
            status: "error",
            error: { code: "authentication_required", message: "A valid bearer token is required" }
          }, requestId, request.method, { "www-authenticate": 'Bearer realm="uep-api"' }, isDraining() === true);
          return;
        }

        if (authentication?.status !== "authenticated" || !isVerifiedPrincipal(authentication.principal)) {
          request.resume();
          sendJson(response, 503, {
            status: "error",
            error: { code: "authentication_unavailable", message: "Request authentication could not be verified" }
          }, requestId, request.method, {}, isDraining() === true);
          return;
        }

        let command;
        if (request.method === "POST") {
          const parsed = await readJsonBody(request, maxBytes, bodyTimeoutMs);
          if (!parsed.ok) {
            sendJson(response, parsed.statusCode, { status: "error", error: { code: parsed.code, message: parsed.message } }, requestId, request.method, {}, isDraining() === true);
            return;
          }
          command = parsed.value;
        } else {
          const tenantId = requestUrl.searchParams.get("tenantId") ?? "";
          const institutionId = requestUrl.searchParams.get("institutionId") ?? "";
          const exchangeId = requestUrl.searchParams.get("exchangeId") ?? "";
          if (!tenantId || !institutionId || !exchangeId) {
            sendJson(response, 400, {
              status: "error",
              error: { code: "invalid_query_parameters", message: "tenantId, institutionId, and exchangeId are required" }
            }, requestId, request.method, {}, isDraining() === true);
            return;
          }
          command = {
            operation: "inspect",
            payload: { tenantId, institutionId, exchangeId }
          };
        }

        let result;
        try {
          result = await manageRecordsExchange({
            command,
            requestId,
            authenticatedPrincipal: authentication.principal
          });
        } catch {
          result = null;
        }
        if (result !== null && typeof result === "object" && result.status === "executed") {
          sendJson(response, 200, { status: "executed", data: result.data ?? null }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (result !== null && typeof result === "object" && result.status === "denied") {
          sendJson(response, 403, { status: "error", error: { code: "records_exchange_forbidden", message: "Records exchange operation is not authorized" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        if (result !== null && typeof result === "object" && result.status === "conflict") {
          sendJson(response, 409, { status: "error", error: { code: "records_exchange_conflict", message: "Records exchange conflicted with current state or authority revision" } }, requestId, request.method, {}, isDraining() === true);
          return;
        }
        sendJson(response, 503, { status: "error", error: { code: "records_exchange_unavailable", message: "Records exchange operation could not be authorized or completed" } }, requestId, request.method, {}, isDraining() === true);
        return;
      }

      sendJson(response, 404, { status: "error", error: { code: "route_not_found", message: "Route not found" } }, requestId, request.method, {}, isDraining() === true);
    } catch {
      if (!response.headersSent) {
        sendJson(response, 500, { status: "error", error: { code: "internal_error", message: "An internal error occurred" } }, requestId, request.method, {}, isDraining() === true);
        return;
      }
      response.destroy();
    } finally {
      activeRequests = Math.max(0, activeRequests - 1);
      if (typeof onRequestEnd === "function") {
        onRequestEnd();
      }
    }
  };
}
