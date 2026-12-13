import http from "node:http";
import { RecordsExchangeService } from "./records-exchange-service.mjs";

const CONSOLE_HTML = "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"utf-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n  <title>OmniEd Institutional Console \u2014 Records Exchange & Reconciliation</title>\n  <style>\n    :root { --bg: #0f172a; --card: #1e293b; --border: #334155; --text: #f8fafc; --muted: #94a3b8; --accent: #38bdf8; --ok: #22c55e; --warn: #f59e0b; --bad: #ef4444; }\n    * { box-sizing: border-box; }\n    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: var(--bg); color: var(--text); }\n    header { padding: 16px 24px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; background: #0b1120; }\n    header h1 { margin: 0; font-size: 18px; }\n    .badge { font-size: 11px; padding: 4px 8px; border-radius: 999px; background: #1e3a8a; color: #93c5fd; font-weight: 600; }\n    main { max-width: 1240px; margin: 0 auto; padding: 20px; display: grid; gap: 20px; }\n    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }\n    .card { background: var(--card); border: 1px solid var(--border); border-radius: 10px; padding: 16px; }\n    .kpi-label { font-size: 12px; color: var(--muted); text-transform: uppercase; }\n    .kpi-val { font-size: 26px; font-weight: 700; margin-top: 6px; color: var(--accent); }\n    h2 { margin: 0 0 12px 0; font-size: 15px; color: #e2e8f0; border-bottom: 1px solid var(--border); padding-bottom: 8px; }\n    table { width: 100%; border-collapse: collapse; font-size: 13px; }\n    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }\n    th { color: var(--muted); font-weight: 600; }\n    .notice { font-size: 12px; color: var(--muted); background: rgba(56,189,248,0.08); border: 1px solid rgba(56,189,248,0.25); padding: 10px 14px; border-radius: 8px; }\n  </style>\n</head>\n<body>\n  <header>\n    <div><h1>OmniEd Institutional Console</h1><div style=\"font-size:12px;color:#94a3b8;\">Records Exchange &amp; Cross-Channel Reconciliation</div></div>\n    <span class=\"badge\">SYNTHETIC RECORDS ONLY \u00b7 FAIL-CLOSED</span>\n  </header>\n  <main>\n    <div class=\"notice\"><strong>Governance Invariant:</strong> No real student PII permitted. No institution can authorize itself. Authoritative student records and academic decisions remain with the institution.</div>\n    <section class=\"kpis\" id=\"kpis\"></section>\n    <section class=\"card\"><h2>1. Institution Registry &amp; Bilateral Trust</h2><div id=\"institutions\"></div></section>\n    <section class=\"card\"><h2>2. Record Exchange &amp; Lifecycle Tracking</h2><div id=\"exchanges\"></div></section>\n    <section class=\"card\"><h2>3. Exception Management Queue</h2><div id=\"exceptions\"></div></section>\n    <section class=\"card\"><h2>4. Evidence &amp; Append-Only Audit Ledger</h2><div id=\"audit\"></div></section>\n  </main>\n  <script>\n    async function loadConsole() {\n      const token = new URLSearchParams(location.search).get(\"token\") || \"demo-registrar-token\";\n      const res = await fetch(\"/api/console/snapshot\", { headers: { Authorization: \"Bearer \" + token } });\n      if (!res.ok) { document.getElementById(\"kpis\").innerHTML = \"<div class=card>Unauthorized (?token=...)</div>\"; return; }\n      const data = await res.json(); const m = data.metrics;\n      document.getElementById(\"kpis\").innerHTML = [[\"Active Institutions\", m.activeInstitutions],[\"Trust Links\", m.activeTrustLinks],[\"Total Exchanges\", m.totalExchanges],[\"Reconciled\", m.reconciledCount + \" (\" + m.reconciliationRatePct + \"%)\"],[\"Open Exceptions\", m.openExceptionsCount]].map(([l, v]) => \"<div class=card><div class=kpi-label>\" + l + \"</div><div class=kpi-val>\" + v + \"</div></div>\").join(\"\");\n      document.getElementById(\"institutions\").innerHTML = \"<table><tr><th>ID</th><th>Institution</th><th>SIS</th><th>Status</th><th>Verified By</th></tr>\" + data.institutions.map(i => \"<tr><td>\" + i.institutionId + \"</td><td>\" + i.legalName + \"</td><td>\" + i.sisType + \"</td><td>\" + i.status + \"</td><td>\" + (i.verifiedBy || \"Pending\") + \"</td></tr>\").join(\"\") + \"</table>\";\n      document.getElementById(\"exchanges\").innerHTML = \"<table><tr><th>ID</th><th>Route</th><th>Token</th><th>Channel</th><th>State</th></tr>\" + data.exchanges.map(e => \"<tr><td>\" + e.exchangeId + \"</td><td>\" + e.issuerInstitutionId + \" -> \" + e.recipientInstitutionId + \"</td><td>\" + e.syntheticLearnerToken + \"</td><td>\" + e.intakeChannel + \"</td><td>\" + e.state + \"</td></tr>\").join(\"\") + \"</table>\";\n      document.getElementById(\"exceptions\").innerHTML = \"<table><tr><th>ID</th><th>Exchange</th><th>Type</th><th>Status</th><th>Summary</th></tr>\" + data.exceptions.map(x => \"<tr><td>\" + x.exceptionId + \"</td><td>\" + x.exchangeId + \"</td><td>\" + x.type + \"</td><td>\" + x.status + \"</td><td>\" + x.summary + \"</td></tr>\").join(\"\") + \"</table>\";\n      document.getElementById(\"audit\").innerHTML = \"<table><tr><th>Audit ID</th><th>Actor</th><th>Action</th><th>Target</th><th>Outcome</th></tr>\" + data.recentAudit.map(a => \"<tr><td>\" + a.auditId + \"</td><td>\" + a.actorId + \"</td><td>\" + a.action + \"</td><td>\" + a.targetId + \"</td><td>\" + a.outcome + \"</td></tr>\").join(\"\") + \"</table>\";\n    }\n    loadConsole();\n  </script>\n</body>\n</html>";

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 65536) reject(new Error("PAYLOAD_TOO_LARGE"));
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error("MALFORMED_JSON")); }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}

export function createInstitutionalConsoleServer({
  service = new RecordsExchangeService(),
  reconciliationService = null,
  offlinePlatformService = null,
  resolveActorFromToken,
} = {}) {
  if (typeof resolveActorFromToken !== "function") {
    throw new Error("AUTHENTICATOR_REQUIRED: resolveActorFromToken function must be provided");
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    const path = url.pathname;

    if (req.method === "GET" && path === "/health") {
      return sendJson(res, 200, { status: "OK", product: "omnied-institutional-console" });
    }

    if (req.method === "GET" && path === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(CONSOLE_HTML);
      return;
    }

    if (path.startsWith("/api/console/")) {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const actor = token ? await resolveActorFromToken(token) : null;
      if (!actor) {
        return sendJson(res, 401, { error: "UNAUTHENTICATED", message: "Valid bearer token required" });
      }

      try {
        if (req.method === "GET" && path === "/api/console/snapshot") {
          const tenantId = url.searchParams.get("tenantId") || actor.tenantId;
          return sendJson(res, 200, service.getConsoleSnapshot({ actor, tenantId }));
        }

        const body = await readJsonBody(req);

        if (req.method === "POST" && path === "/api/console/institutions") {
          return sendJson(res, 201, service.registerInstitution({ actor, tenantId: body.tenantId || actor.tenantId, ...body }));
        }
        if (req.method === "POST" && path === "/api/console/institutions/verify") {
          return sendJson(res, 200, service.verifyInstitution({ actor, tenantId: body.tenantId || actor.tenantId, ...body }));
        }
        if (req.method === "POST" && path === "/api/console/trust") {
          return sendJson(res, 201, service.establishTrustRelationship({ actor, tenantId: body.tenantId || actor.tenantId, ...body }));
        }
        if (req.method === "POST" && path === "/api/console/exchanges") {
          return sendJson(res, 201, service.submitRecordExchange({ actor, payload: { tenantId: actor.tenantId, ...body } }));
        }
        if (req.method === "POST" && path === "/api/console/exchanges/lifecycle") {
          return sendJson(res, 200, service.advanceLifecycle({ actor, tenantId: body.tenantId || actor.tenantId, ...body }));
        }
        if (req.method === "POST" && path === "/api/console/exceptions/resolve") {
          return sendJson(res, 200, service.resolveException({ actor, tenantId: body.tenantId || actor.tenantId, ...body }));
        }

if (path === "/api/console/offline/status" && req.method === "GET") {
          if (!offlinePlatformService) {
            return sendJson(res, 503, { error: "OFFLINE_PLATFORM_SERVICE_UNAVAILABLE" });
          }
          const tenantId = url.searchParams.get("tenantId") || actor.tenantId;
          const institutionId = url.searchParams.get("institutionId") || actor.institutionId;
          const status = await offlinePlatformService.getOfflineStatus({ actor, tenantId, institutionId });
          return sendJson(res, 200, status);
        }
        if (path === "/api/console/offline/sync" && req.method === "POST") {
          if (!offlinePlatformService) {
            return sendJson(res, 503, { error: "OFFLINE_PLATFORM_SERVICE_UNAVAILABLE" });
          }
          const outcome = await offlinePlatformService.triggerOfflineSync({
            actor,
            tenantId: body.tenantId || actor.tenantId,
            institutionId: body.institutionId || actor.institutionId,
            deviceId: body.deviceId
          });
          return sendJson(res, 200, outcome);
        }
        if (path === "/api/console/offline/conflicts/resolve" && req.method === "POST") {
          if (!offlinePlatformService) {
            return sendJson(res, 503, { error: "OFFLINE_PLATFORM_SERVICE_UNAVAILABLE" });
          }
          const resolved = await offlinePlatformService.resolveOfflineConflict({
            actor,
            tenantId: body.tenantId || actor.tenantId,
            institutionId: body.institutionId || actor.institutionId,
            ...body
          });
          return sendJson(res, 200, resolved);
        }

        if (path === "/api/console/reconciliation/cases" || path.startsWith("/api/console/reconciliation/cases/")) {
          if (!reconciliationService) {
            return sendJson(res, 503, { error: "RECONCILIATION_SERVICE_UNAVAILABLE" });
          }
          const authenticatedIdentity = {
            verified: true,
            issuer: actor.issuer || "https://idp.institutional.example",
            subject: actor.subject || actor.actorId,
            actor_ref: actor.actorRef || actor.actorId,
            actor_type: actor.actorType || "person",
            tenant_id: actor.tenantId
          };
          const suffix = path.slice("/api/console/reconciliation/cases".length);
          if (req.method === "POST" && suffix === "") {
            const evaluated = await reconciliationService.evaluateCandidate({
              authenticatedIdentity,
              candidate: { tenantId: actor.tenantId, ...(body.candidate ?? body) },
              expectedAuthorityRevision: body.expectedAuthorityRevision
            });
            return sendJson(res, 201, evaluated);
          }
          const parts = suffix.split("/").filter(Boolean);
          if (parts.length === 1 && req.method === "GET") {
            const inspected = await reconciliationService.inspectReconciliationCase({
              authenticatedIdentity,
              tenantId: url.searchParams.get("tenantId") || actor.tenantId,
              institutionId: url.searchParams.get("institutionId") || actor.institutionId,
              caseId: decodeURIComponent(parts[0])
            });
            return sendJson(res, 200, { reconciliationCase: inspected.reconciliationCase });
          }
          if (parts.length === 2 && parts[1] === "history" && req.method === "GET") {
            const inspected = await reconciliationService.inspectReconciliationCase({
              authenticatedIdentity,
              tenantId: url.searchParams.get("tenantId") || actor.tenantId,
              institutionId: url.searchParams.get("institutionId") || actor.institutionId,
              caseId: decodeURIComponent(parts[0])
            });
            return sendJson(res, 200, {
              caseId: decodeURIComponent(parts[0]),
              evidence: inspected.evidence,
              decisions: inspected.decisions
            });
          }
          if (parts.length === 2 && parts[1] === "decisions" && req.method === "POST") {
            const resolved = await reconciliationService.resolveReconciliationCase({
              authenticatedIdentity,
              resolution: {
                tenantId: actor.tenantId,
                reviewingInstitutionId: actor.institutionId,
                ...(body.resolution ?? body),
                caseId: decodeURIComponent(parts[0])
              },
              expectedAuthorityRevision: body.expectedAuthorityRevision
            });
            return sendJson(res, 200, resolved);
          }
        }

        return sendJson(res, 404, { error: "NOT_FOUND" });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "UNKNOWN_ERROR";
        const isForbidden =
          msg.includes("AUTHORIZATION_DENIED") ||
          msg.includes("TENANT_ISOLATION_VIOLATION") ||
          msg.includes("SELF_APPROVAL_FORBIDDEN") ||
          msg.includes("RECIPIENT_AUTHORITY_REQUIRED") ||
          msg.includes("ISSUER_SCOPE_MISMATCH") ||
          msg.includes("GOVERNANCE_BOUNDARY_VIOLATION") ||
          err?.code === "POLICY_DENIED" ||
          /denied by policy enforcement/i.test(msg) ||
          err?.name === "ReconciliationBoundaryError";
        const isConflict =
          err?.name === "ReconciliationConflictError" ||
          /stale or invalid tenant authority revision/i.test(msg);
        const isNotFound = err?.name === "ReconciliationNotFoundError";
        const status = isForbidden ? 403 : isNotFound ? 404 : isConflict ? 409 : 400;
        return sendJson(res, status, { error: msg });
      }
    }

    return sendJson(res, 404, { error: "NOT_FOUND" });
  });

  return { server, service };
}
