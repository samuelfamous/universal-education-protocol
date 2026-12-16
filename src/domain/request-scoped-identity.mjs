// Request-scoped verified identity for the domain layer (item 84).
//
// The trusted-context providers are bound to one request's externally
// verified principal (an OIDC bearer token checked by the HTTP layer), but
// shared services take one identity resolver when they are built. This module
// bridges the two: the HTTP layer runs each request inside
// `runWithAuthenticatedPrincipal`, and the resolver reads that request's
// principal from async-local storage.
//
// Fail closed: outside such a request there is no principal, and the resolver
// reports the identity as unverified. Nothing a caller puts in a command's
// context can stand in for the principal.

import { AsyncLocalStorage } from "node:async_hooks";
import { createSqliteTrustedContextProviders } from "../authorization/sqlite-identity-authority.mjs";
import { createTrustedIdentityResolver, IDENTITY_RESOLUTION_FAILURE } from "./trusted-identity-resolver.mjs";

// One store for the process (item 89). The web route opens the request scope,
// and the domain slices' shared services resolve identity inside it, so both
// must see the same store. Each request still carries only its own principal.
const storage = new AsyncLocalStorage();

export function createRequestScopedIdentity({ repository, createProviders = createSqliteTrustedContextProviders } = {}) {
  if (repository === null || typeof repository !== "object") {
    throw new TypeError("REQUEST_IDENTITY_REPOSITORY_REQUIRED: an identity authority repository is required.");
  }

  function runWithAuthenticatedPrincipal(principal, fn) {
    if (principal === null || typeof principal !== "object" || principal.verified !== true) {
      throw new TypeError("REQUEST_PRINCIPAL_UNVERIFIED: only an externally verified principal can scope a request.");
    }
    if (typeof fn !== "function") throw new TypeError("fn must be a function.");
    return storage.run(Object.freeze({ principal: Object.freeze({ ...principal }) }), fn);
  }

  async function resolveVerifiedActor(claims = {}) {
    const store = storage.getStore();
    if (!store) return Object.freeze({ verified: false, reason: IDENTITY_RESOLUTION_FAILURE.PROVIDERS_UNAVAILABLE });
    let providers;
    try {
      providers = createProviders({ repository, authenticatedPrincipal: store.principal });
    } catch {
      return Object.freeze({ verified: false, reason: IDENTITY_RESOLUTION_FAILURE.PROVIDER_FAILURE });
    }
    return createTrustedIdentityResolver({
      resolveAuthenticatedActor: providers.resolveAuthenticatedActor,
      resolveTenantContext: providers.resolveTenantContext,
      resolveInstitutionMembership: providers.resolveInstitutionMembership,
    })(claims);
  }

  return Object.freeze({ runWithAuthenticatedPrincipal, resolveVerifiedActor });
}
