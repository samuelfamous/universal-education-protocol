// Domain command endpoint for the web API (item 86).
//
// Runs one domain command for an authenticated request. The actor context
// handed to the domain platform is built from server-verified identity, never
// from the request body:
//   1. The request runs inside the request-scoped identity (item 84), bound to
//      the principal the HTTP layer verified from the bearer token.
//   2. The caller's actor, tenant and institution claims must match what the
//      server's identity authority resolves. Roles come from the server.
//   3. A body that tries to supply an actor context, roles or an identity
//      assurance is refused.
//   4. Only ONLINE commands are accepted here. Offline captures go through the
//      offline sync routes.
// Outcomes are reported by code only; internal error messages never reach the
// caller.

const REFUSED_BODY_FIELDS = ["actor_context", "roles", "identity_assurance", "authenticated", "execution_mode_override"];

function text(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function codeOf(err) {
  const m = /^([A-Z][A-Z0-9_]+):/.exec(err instanceof Error ? err.message : String(err));
  return m ? m[1] : null;
}

const DENIED_CODES = new Set(["UEP_AUTHORIZATION_DENIED", "IDENTITY_VERIFICATION_FAILED", "HUMAN_AUTHORITY_REQUIRED", "DECISION_EVIDENCE_MISSING", "OBLIGATIONS_UNVERIFIED"]);
const REJECTED_PREFIXES = ["INVALID_", "UNKNOWN_", "HANDLER_NOT_REGISTERED", "MISSING_REQUIRED_FIELD", "CAPABILITY_", "EXECUTION_MODE_", "CALLER_TIMESTAMP_REFUSED", "GOVERNANCE_", "POLICY_"];

export function createDomainCommandEndpoint({ requestScopedIdentity, dispatchCommand } = {}) {
  if (typeof dispatchCommand !== "function") throw new TypeError("DOMAIN_ENDPOINT_DISPATCH_REQUIRED: dispatchCommand is required.");
  return createDomainEndpoint({ requestScopedIdentity, kind: "command", dispatch: dispatchCommand });
}

// Item 87: queries follow the same identity rules. A query names query_name.
export function createDomainQueryEndpoint({ requestScopedIdentity, dispatchQuery } = {}) {
  if (typeof dispatchQuery !== "function") throw new TypeError("DOMAIN_ENDPOINT_DISPATCH_REQUIRED: dispatchQuery is required.");
  const run = createDomainEndpoint({ requestScopedIdentity, kind: "query", dispatch: dispatchQuery });
  return ({ query, requestId, authenticatedPrincipal } = {}) => run({ command: query, requestId, authenticatedPrincipal });
}

function createDomainEndpoint({ requestScopedIdentity, kind, dispatch }) {
  if (typeof requestScopedIdentity?.runWithAuthenticatedPrincipal !== "function" || typeof requestScopedIdentity?.resolveVerifiedActor !== "function") {
    throw new TypeError("DOMAIN_ENDPOINT_IDENTITY_REQUIRED: a request-scoped identity is required.");
  }
  const nameField = kind === "query" ? "query_name" : "command_name";

  return async function executeDomainCapability({ command, requestId, authenticatedPrincipal } = {}) {
    if (command === null || typeof command !== "object" || Array.isArray(command)) {
      return { status: "rejected", code: kind === "query" ? "INVALID_QUERY" : "INVALID_COMMAND" };
    }
    const refused = REFUSED_BODY_FIELDS.find((f) => Object.prototype.hasOwnProperty.call(command, f));
    if (refused) return { status: "rejected", code: "CALLER_IDENTITY_FIELDS_REFUSED" };
    const domainId = text(command.domain_id);
    const commandName = text(command[nameField]);
    const actorRef = text(command.actor_ref);
    const tenantId = text(command.tenant_id);
    const institutionId = text(command.institution_id);
    if (!domainId || !commandName || !actorRef || !tenantId) return { status: "rejected", code: kind === "query" ? "INVALID_QUERY" : "INVALID_COMMAND" };
    if (command.execution_mode !== undefined && command.execution_mode !== "ONLINE") return { status: "rejected", code: "ONLINE_COMMANDS_ONLY" };
    const payload = command.payload ?? {};
    if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return { status: "rejected", code: kind === "query" ? "INVALID_QUERY" : "INVALID_COMMAND" };

    try {
      return await requestScopedIdentity.runWithAuthenticatedPrincipal(authenticatedPrincipal, async () => {
        const identity = await requestScopedIdentity.resolveVerifiedActor({ actor_ref: actorRef, tenant_id: tenantId, institution_id: institutionId });
        if (identity?.verified !== true) return { status: "denied", code: "IDENTITY_VERIFICATION_FAILED" };
        const actorContext = Object.freeze({
          actor_ref: identity.actor_ref,
          tenant_id: identity.tenant_id,
          institution_id: identity.institution_id,
          roles: Object.freeze([...(identity.roles ?? [])]),
          identity_assurance: identity.identity_assurance,
          authenticated: true,
          request_id: requestId ?? null,
        });
        let outcome;
        try {
          outcome = await dispatch({ domain_id: domainId, [nameField]: commandName, execution_mode: "ONLINE", actor_context: actorContext, payload });
        } catch (err) {
          const code = codeOf(err);
          if (code && DENIED_CODES.has(code)) return { status: "denied", code };
          // A conflict means the record changed or already exists: the caller
          // must read it again, not retry blindly, so it is not "unavailable".
          if (code && (code.endsWith("_CONFLICT") || code.startsWith("CONFLICT_"))) return { status: "conflict", code };
          if (code && REJECTED_PREFIXES.some((p) => code.startsWith(p))) return { status: "rejected", code };
          return { status: "unavailable", code: "DOMAIN_COMMAND_FAILED" };
        }
        return {
          status: "accepted",
          data: {
            dispatch_id: outcome?.dispatch_id ?? null,
            domain_id: domainId,
            [nameField]: commandName,
            authoritative_acceptance: outcome?.authoritative_acceptance === true,
            result: outcome?.data ?? null,
          },
        };
      });
    } catch {
      // The principal could not open a request scope.
      return { status: "denied", code: "IDENTITY_VERIFICATION_FAILED" };
    }
  };
}
