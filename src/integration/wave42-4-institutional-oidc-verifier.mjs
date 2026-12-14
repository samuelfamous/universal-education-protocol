import crypto from "node:crypto";

export const ALLOWED_ASYMMETRIC_JWT_ALGS = Object.freeze(["RS256", "ES256", "EdDSA"]);

const PLACEHOLDER_HOST_PATTERNS = Object.freeze([
  "example.com",
  "example.org",
  "example.net",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  ".local",
  ".test",
  ".invalid",
  "mock",
  "simulated",
  "stub",
  "dummy",
  "placeholder",
]);

function base64UrlDecode(segment) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64");
}

export function classifyIssuerEndpoint(issuerUrl, { allowLocalHarness = false } = {}) {
  if (typeof issuerUrl !== "string" || issuerUrl.trim().length === 0) {
    return Object.freeze({ valid: false, isSimulatedOrLocal: true, reason: "missing_issuer_url" });
  }
  let parsed;
  try {
    parsed = new URL(issuerUrl);
  } catch {
    return Object.freeze({ valid: false, isSimulatedOrLocal: true, reason: "malformed_issuer_url" });
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLocalOrPlaceholder = PLACEHOLDER_HOST_PATTERNS.some(
    (pattern) => hostname === pattern || hostname.endsWith(pattern) || hostname.includes(pattern)
  );

  if (parsed.protocol !== "https:") {
    if (allowLocalHarness && parsed.protocol === "http:" && (hostname === "127.0.0.1" || hostname === "localhost")) {
      return Object.freeze({
        valid: true,
        isSimulatedOrLocal: true,
        reason: "local_http_harness_permitted_for_protocol_verification_only",
      });
    }
    return Object.freeze({ valid: false, isSimulatedOrLocal: true, reason: "non_https_issuer_rejected" });
  }

  if (isLocalOrPlaceholder) {
    return Object.freeze({
      valid: allowLocalHarness,
      isSimulatedOrLocal: true,
      reason: "placeholder_or_local_issuer_cannot_qualify_as_external_institution",
    });
  }

  return Object.freeze({
    valid: true,
    isSimulatedOrLocal: false,
    reason: "external_https_issuer",
  });
}


async function fetchWithTimeout(fetchImpl, url, init, timeoutMs, label) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("timeoutMs must be a positive finite number");
  }
  const controller = new AbortController();
  let timeoutHandle;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutHandle = setTimeout(() => {
      const error = new Error(`${label} timed out after ${timeoutMs} ms`);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      Promise.resolve().then(() =>
        fetchImpl(url, {
          ...init,
          signal: controller.signal,
        })
      ),
      timeoutPromise,
    ]);
  } finally {
    clearTimeout(timeoutHandle);
  }
}

export async function fetchAndVerifyOidcDiscovery({
  issuerUrl,
  fetchImpl = globalThis.fetch,
  allowLocalHarness = false,
  timeoutMs = 10000,
} = {}) {
  const endpointCheck = classifyIssuerEndpoint(issuerUrl, { allowLocalHarness });
  if (!endpointCheck.valid) {
    throw new Error("OIDC discovery rejected issuer endpoint: " + endpointCheck.reason);
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("fetchImpl is required for OIDC discovery");
  }

  let normalizedIssuer = issuerUrl;
  while (normalizedIssuer.endsWith("/")) {
    normalizedIssuer = normalizedIssuer.slice(0, -1);
  }
  const discoveryUrl = normalizedIssuer + "/.well-known/openid-configuration";
  const res = await fetchWithTimeout(
    fetchImpl,
    discoveryUrl,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    },
    timeoutMs,
    "OIDC discovery"
  );
  if (!res || !res.ok) {
    throw new Error("OIDC discovery HTTP failure: " + String(res?.status ?? "unreachable"));
  }

  const doc = await res.json();
  if (!doc || typeof doc !== "object") {
    throw new Error("Invalid OIDC discovery JSON document");
  }
  if (doc.issuer !== normalizedIssuer) {
    throw new Error("OIDC discovery issuer mismatch: expected " + normalizedIssuer + " got " + String(doc.issuer));
  }
  if (typeof doc.jwks_uri !== "string" || doc.jwks_uri.trim().length === 0) {
    throw new Error("OIDC discovery missing jwks_uri");
  }

  const jwksCheck = classifyIssuerEndpoint(doc.jwks_uri, { allowLocalHarness });
  if (!jwksCheck.valid) {
    throw new Error("OIDC discovery rejected jwks_uri: " + jwksCheck.reason);
  }

  const supportedAlgs = Array.isArray(doc.id_token_signing_alg_values_supported)
    ? doc.id_token_signing_alg_values_supported
    : [];
  const asymmetricSupported = supportedAlgs.filter((alg) => ALLOWED_ASYMMETRIC_JWT_ALGS.includes(alg));
  if (supportedAlgs.length > 0 && asymmetricSupported.length === 0) {
    throw new Error("OIDC provider advertises no supported asymmetric signing algorithms");
  }

  const jwksRes = await fetchWithTimeout(
    fetchImpl,
    doc.jwks_uri,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    },
    timeoutMs,
    "OIDC JWKS"
  );
  if (!jwksRes || !jwksRes.ok) {
    throw new Error("OIDC JWKS fetch failure: " + String(jwksRes?.status ?? "unreachable"));
  }
  const jwksDoc = await jwksRes.json();
  if (!jwksDoc || !Array.isArray(jwksDoc.keys) || jwksDoc.keys.length === 0) {
    throw new Error("OIDC JWKS document contains no keys");
  }

  const keysByKid = new Map();
  for (const jwk of jwksDoc.keys) {
    if (!jwk || typeof jwk !== "object" || jwk.kty === "oct") {
      continue;
    }
    if (jwk.use && jwk.use !== "sig") {
      continue;
    }
    const keyObject = crypto.createPublicKey({ key: jwk, format: "jwk" });
    const kid = typeof jwk.kid === "string" && jwk.kid.length > 0 ? jwk.kid : "default";

    if (keysByKid.has(kid)) {
      throw new Error("OIDC JWKS contains duplicate key identifier: " + kid);
    }

    keysByKid.set(kid, Object.freeze({
      kid,
      kty: jwk.kty,
      crv: jwk.crv ?? null,
      alg: jwk.alg ?? null,
      keyObject,
    }));
  }

  if (keysByKid.size === 0) {
    throw new Error("OIDC JWKS contains no usable asymmetric verification keys");
  }

  return Object.freeze({
    issuer: normalizedIssuer,
    jwksUri: doc.jwks_uri,
    authorizationEndpoint: doc.authorization_endpoint ?? null,
    tokenEndpoint: doc.token_endpoint ?? null,
    isSimulatedOrLocal: endpointCheck.isSimulatedOrLocal || jwksCheck.isSimulatedOrLocal,
    keysByKid,
  });
}

export function verifyInstitutionalJwt({
  token,
  discovery,
  expectedAudience,
  requiredTenantId,
  requiredInstitutionId,
  nowEpochSeconds = () => Math.floor(Date.now() / 1000),
  clockSkewSeconds = 30,
  expectedNonce,
} = {}) {
  if (typeof token !== "string" || token.split(".").length !== 3) {
    throw new Error("Malformed JWT token");
  }
  const [rawHeader, rawPayload, rawSignature] = token.split(".");
  const header = JSON.parse(base64UrlDecode(rawHeader).toString("utf8"));
  const payload = JSON.parse(base64UrlDecode(rawPayload).toString("utf8"));

  if (!ALLOWED_ASYMMETRIC_JWT_ALGS.includes(header.alg)) {
    throw new Error("Rejected disallowed JWT algorithm: " + String(header.alg));
  }

  const keyEntry = header.kid
    ? discovery.keysByKid.get(header.kid)
    : (discovery.keysByKid.size === 1 ? [...discovery.keysByKid.values()][0] : null);
  if (!keyEntry) {
    throw new Error("No matching JWKS key found for kid: " + String(header.kid));
  }

  if (keyEntry.alg && keyEntry.alg !== header.alg) {
    throw new Error("JWT algorithm does not match the selected JWKS key");
  }

  const compatibleKey =
    (header.alg === "RS256" && keyEntry.kty === "RSA") ||
    (header.alg === "ES256" && keyEntry.kty === "EC" && keyEntry.crv === "P-256") ||
    (header.alg === "EdDSA" && keyEntry.kty === "OKP" &&
      ["Ed25519", "Ed448"].includes(keyEntry.crv));

  if (!compatibleKey) {
    throw new Error("JWT algorithm is incompatible with the selected JWKS key");
  }

  const signingInput = Buffer.from(rawHeader + "." + rawPayload, "utf8");
  const signatureBytes = base64UrlDecode(rawSignature);
  const digestAlg = header.alg === "EdDSA" ? null : "sha256";
  const verificationKey = header.alg === "ES256"
    ? { key: keyEntry.keyObject, dsaEncoding: "ieee-p1363" }
    : keyEntry.keyObject;
  const signatureValid = crypto.verify(digestAlg, signingInput, verificationKey, signatureBytes);
  if (!signatureValid) {
    throw new Error("JWT cryptographic signature verification failed");
  }

  if (payload.iss !== discovery.issuer) {
    throw new Error("JWT issuer mismatch");
  }
  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!expectedAudience || !audList.includes(expectedAudience)) {
    throw new Error("JWT audience mismatch");
  }
  const nowSec = nowEpochSeconds();
  if (typeof payload.exp !== "number" || nowSec >= payload.exp + clockSkewSeconds) {
    throw new Error("JWT token expired");
  }
  if (typeof payload.nbf === "number" && nowSec + clockSkewSeconds < payload.nbf) {
    throw new Error("JWT token not yet valid");
  }

  if (payload.iat !== undefined) {
    if (typeof payload.iat !== "number" || !Number.isFinite(payload.iat)) {
      throw new Error("JWT issued-at claim is invalid");
    }
    if (payload.iat > nowSec + clockSkewSeconds) {
      throw new Error("JWT issued-at claim is in the future");
    }
  }

  if (expectedNonce !== undefined && (
    typeof expectedNonce !== "string" ||
    expectedNonce.length === 0 ||
    payload.nonce !== expectedNonce
  )) {
    throw new Error("JWT nonce mismatch");
  }

  if (audList.length > 1 && payload.azp !== expectedAudience) {
    throw new Error("JWT authorized party mismatch");
  }
  if (payload.azp !== undefined && payload.azp !== expectedAudience) {
    throw new Error("JWT authorized party mismatch");
  }

  if (typeof payload.sub !== "string" || payload.sub.trim().length === 0) {
    throw new Error("JWT missing subject claim");
  }
  if (requiredTenantId && payload.tenant_id !== requiredTenantId) {
    throw new Error("JWT tenant_id claim mismatch");
  }
  if (requiredInstitutionId && payload.institution_id !== requiredInstitutionId) {
    throw new Error("JWT institution_id claim mismatch");
  }

  return Object.freeze({
    verified: true,
    issuer: payload.iss,
    subject: payload.sub,
    tenantId: payload.tenant_id ?? null,
    institutionId: payload.institution_id ?? null,
    roles: Object.freeze(Array.isArray(payload.roles) ? [...payload.roles] : []),
    isSimulatedOrLocalProvider: discovery.isSimulatedOrLocal,
  });
}
