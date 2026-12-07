import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";

import { createRemoteJWKSet, jwtVerify } from "jose";

const DEFAULT_ALGORITHMS = Object.freeze(["RS256"]);
const DEFAULT_JWKS_CACHE_MAX_AGE_MS = 300_000;
const DEFAULT_JWKS_COOLDOWN_MS = 30_000;
const DEFAULT_JWKS_TIMEOUT_MS = 5_000;
const MAX_JWKS_CACHE_MAX_AGE_MS = 3_600_000;
const MAX_JWKS_COOLDOWN_MS = 300_000;
const MAX_JWKS_TIMEOUT_MS = 30_000;

const INVALID_TOKEN_CODES = new Set([
  "ERR_JWT_EXPIRED",
  "ERR_JWT_CLAIM_VALIDATION_FAILED",
  "ERR_JWT_INVALID",
  "ERR_JWS_INVALID",
  "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
  "ERR_JOSE_ALG_NOT_ALLOWED",
  "ERR_JWKS_NO_MATCHING_KEY",
  "ERR_JWKS_MULTIPLE_MATCHING_KEYS"
]);

function requireHttpsUrl(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(name + " must be a non-empty HTTPS URL");
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new TypeError(name + " must be a valid HTTPS URL");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hash) {
    throw new TypeError(name + " must be a valid HTTPS URL without credentials or fragments");
  }
  return parsed;
}

function requireBoundedInteger(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function invalidCredential(reason) {
  return Object.freeze({ status: "unauthenticated", reason });
}

function unavailable() {
  return Object.freeze({ status: "unavailable", reason: "authentication_provider_unavailable" });
}

export function createOidcBearerAuthenticator({
  issuer,
  audience,
  jwksUri,
  algorithms = DEFAULT_ALGORITHMS,
  clockToleranceSeconds = 5,
  jwksCacheMaxAgeMs = DEFAULT_JWKS_CACHE_MAX_AGE_MS,
  jwksCooldownMs = DEFAULT_JWKS_COOLDOWN_MS,
  jwksTimeoutMs = DEFAULT_JWKS_TIMEOUT_MS,
  now = () => new Date(),
  keySet
} = {}) {
  const issuerUrl = requireHttpsUrl(issuer, "issuer");
  if (issuerUrl.search || issuerUrl.hash) {
    throw new TypeError("issuer must not contain a query or fragment");
  }
  if (typeof audience !== "string" || audience.trim().length === 0) {
    throw new TypeError("audience must be a non-empty string");
  }
  if (!Array.isArray(algorithms) || algorithms.length === 0 ||
      algorithms.some((item) => typeof item !== "string" || item.trim().length === 0) ||
      new Set(algorithms).size !== algorithms.length) {
    throw new TypeError("algorithms must be a non-empty array of unique algorithm names");
  }
  if (algorithms.some((alg) => alg.trim().toLowerCase() === "none")) {
    throw new TypeError("algorithms must not include none");
  }
  requireBoundedInteger(clockToleranceSeconds, "clockToleranceSeconds", 0, 60);
  requireBoundedInteger(jwksCacheMaxAgeMs, "jwksCacheMaxAgeMs", 1_000, MAX_JWKS_CACHE_MAX_AGE_MS);
  requireBoundedInteger(jwksCooldownMs, "jwksCooldownMs", 0, MAX_JWKS_COOLDOWN_MS);
  requireBoundedInteger(jwksTimeoutMs, "jwksTimeoutMs", 100, MAX_JWKS_TIMEOUT_MS);

  if (typeof now !== "function") {
    throw new TypeError("now must be a function");
  }
  if (keySet !== undefined && (keySet === null || typeof keySet !== "function")) {
    throw new TypeError("keySet must be a JOSE key resolver function");
  }

  const verificationKeySet = keySet ?? createRemoteJWKSet(
    requireHttpsUrl(jwksUri, "jwksUri"),
    {
      cacheMaxAge: jwksCacheMaxAgeMs,
      cooldownDuration: jwksCooldownMs,
      timeoutDuration: jwksTimeoutMs
    }
  );
  const allowedAlgorithms = Object.freeze([...algorithms]);

  let healthy = true;
  let lastFailureReason = null;

  function recordHealthy() {
    healthy = true;
    lastFailureReason = null;
  }

  function recordUnavailable(reason = "authentication_provider_unavailable") {
    healthy = false;
    lastFailureReason = reason;
  }

  async function authenticateAuthorizationHeader(authorization) {
    if (authorization === undefined || authorization === null || authorization === "") {
      return invalidCredential("missing_bearer_token");
    }
    if (typeof authorization !== "string") {
      return invalidCredential("invalid_authorization_header");
    }

    const match = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/i.exec(authorization);
    if (!match || match[1].length > 16384) {
      return invalidCredential("invalid_bearer_token");
    }

    const token = match[1];
    let currentDate;
    try {
      currentDate = now();
      if (!(currentDate instanceof Date) || !Number.isFinite(currentDate.getTime())) {
        recordUnavailable("invalid_authentication_clock");
        return unavailable();
      }

      const verified = await jwtVerify(token, verificationKeySet, {
        issuer,
        audience,
        algorithms: allowedAlgorithms,
        clockTolerance: clockToleranceSeconds,
        currentDate
      });

      const claims = verified.payload;
      if (
        typeof verified.protectedHeader.alg !== "string" ||
        !allowedAlgorithms.includes(verified.protectedHeader.alg) ||
        typeof verified.protectedHeader.kid !== "string" ||
        verified.protectedHeader.kid.length === 0 ||
        typeof claims.iss !== "string" ||
        claims.iss !== issuer ||
        typeof claims.sub !== "string" ||
        claims.sub.trim().length === 0 ||
        typeof claims.iat !== "number" ||
        !Number.isFinite(claims.iat) ||
        typeof claims.exp !== "number" ||
        !Number.isFinite(claims.exp) ||
        claims.iat > currentDate.getTime() / 1000 + clockToleranceSeconds
      ) {
        recordHealthy();
        return invalidCredential("invalid_bearer_token");
      }

      recordHealthy();
      return Object.freeze({
        status: "authenticated",
        principal: Object.freeze({
          verified: true,
          issuer: claims.iss,
          subject: claims.sub
        })
      });
    } catch (error) {
      if (error && INVALID_TOKEN_CODES.has(error.code)) {
        recordHealthy();
        return invalidCredential("invalid_bearer_token");
      }
      recordUnavailable("jwks_verification_unavailable");
      return unavailable();
    }
  }

  function getStatus() {
    return Object.freeze({
      healthy,
      last_failure: lastFailureReason
    });
  }

  return registerProductionProvenance(
    Object.freeze({ authenticateAuthorizationHeader, getStatus }),
    {
      kind: PROVENANCE_KIND.OIDC_AUTHENTICATOR,
      sourceModule: "src/authorization/oidc-bearer-authenticator.mjs"
    }
  );
}
