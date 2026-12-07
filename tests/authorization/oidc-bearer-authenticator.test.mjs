
import test from "node:test";
import assert from "node:assert/strict";
import {
  generateKeyPair,
  exportJWK,
  createLocalJWKSet,
  SignJWT
} from "jose";
import { createOidcBearerAuthenticator } from "../../src/authorization/oidc-bearer-authenticator.mjs";

const ISSUER = "https://identity.example.test";
const AUDIENCE = "urn:uep:api";
const NOW = new Date("2026-12-04T18:00:00.000Z");

async function fixture() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = "test-key-1";
  jwk.alg = "RS256";
  jwk.use = "sig";
  const keySet = createLocalJWKSet({ keys: [jwk] });

  async function token(overrides = {}, options = {}) {
    const payload = {
      sub: "external-subject-123",
      iat: Math.floor(NOW.getTime() / 1000),
      exp: Math.floor(NOW.getTime() / 1000) + 300,
      ...overrides
    };
    return new SignJWT(payload)
      .setProtectedHeader({ alg: "RS256", kid: "test-key-1", typ: "JWT" })
      .setIssuer(options.issuer ?? ISSUER)
      .setAudience(options.audience ?? AUDIENCE)
      .sign(privateKey);
  }

  const authenticator = createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    keySet,
    now: () => new Date(NOW)
  });

  return { authenticator, token };
}

test("authenticates a correctly signed token and returns only verified identity claims", async () => {
  const { authenticator, token } = await fixture();
  const result = await authenticator.authenticateAuthorizationHeader("Bearer " + await token());
  assert.equal(result.status, "authenticated");
  assert.deepEqual(result.principal, {
    verified: true,
    issuer: ISSUER,
    subject: "external-subject-123"
  });
  assert.equal(Object.hasOwn(result.principal, "email"), false);
  assert.equal(Object.hasOwn(result.principal, "tenant_id"), false);
});

test("rejects a missing bearer token", async () => {
  const { authenticator } = await fixture();
  assert.deepEqual(
    await authenticator.authenticateAuthorizationHeader(undefined),
    { status: "unauthenticated", reason: "missing_bearer_token" }
  );
});

test("rejects malformed authorization headers", async () => {
  const { authenticator } = await fixture();
  for (const header of ["Basic abc", "Bearer", "Bearer token with spaces", "Bearer " + "a".repeat(16385)]) {
    const result = await authenticator.authenticateAuthorizationHeader(header);
    assert.equal(result.status, "unauthenticated");
  }
});

test("rejects a token with the wrong audience", async () => {
  const { authenticator, token } = await fixture();
  const wrongAudience = await token({}, { audience: "urn:another:api" });
  const result = await authenticator.authenticateAuthorizationHeader("Bearer " + wrongAudience);
  assert.equal(result.status, "unauthenticated");
});

test("rejects a token with the wrong issuer", async () => {
  const { authenticator, token } = await fixture();
  const wrongIssuer = await token({}, { issuer: "https://attacker.example.test" });
  const result = await authenticator.authenticateAuthorizationHeader("Bearer " + wrongIssuer);
  assert.equal(result.status, "unauthenticated");
});

test("rejects expired tokens", async () => {
  const { authenticator, token } = await fixture();
  const expired = await token({ exp: Math.floor(NOW.getTime() / 1000) - 60 });
  const result = await authenticator.authenticateAuthorizationHeader("Bearer " + expired);
  assert.equal(result.status, "unauthenticated");
});

test("rejects tokens issued in the future beyond clock tolerance", async () => {
  const { authenticator, token } = await fixture();
  const future = await token({ iat: Math.floor(NOW.getTime() / 1000) + 120 });
  const result = await authenticator.authenticateAuthorizationHeader("Bearer " + future);
  assert.equal(result.status, "unauthenticated");
});

test("rejects tokens without a subject", async () => {
  const { authenticator, token } = await fixture();
  const missingSubject = await token({ sub: "" });
  const result = await authenticator.authenticateAuthorizationHeader("Bearer " + missingSubject);
  assert.equal(result.status, "unauthenticated");
});

test("reports key-service failures as unavailable rather than invalid credentials", async () => {
  const authenticator = createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    keySet: async () => { throw new Error("JWKS transport unavailable"); },
    now: () => new Date(NOW)
  });
  const result = await authenticator.authenticateAuthorizationHeader(
    "Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.signature"
  );
  assert.equal(result.status, "unavailable");
});

test("rejects insecure or incomplete authenticator configuration", () => {
  assert.throws(() => createOidcBearerAuthenticator({
    issuer: "http://identity.example.test",
    audience: AUDIENCE,
    keySet: async () => ({})
  }), /HTTPS/);
  assert.throws(() => createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: "",
    keySet: async () => ({})
  }), /audience/);
  assert.throws(() => createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    keySet: async () => ({}),
    algorithms: []
  }), /algorithms/);
});


test("supports JWKS key rotation and rejects unknown or retired key IDs", async () => {
  const key1 = await generateKeyPair("RS256");
  const key2 = await generateKeyPair("RS256");
  const unknownKey = await generateKeyPair("RS256");

  const jwk1 = { ...(await exportJWK(key1.publicKey)), kid: "key-1", alg: "RS256", use: "sig" };
  const jwk2 = { ...(await exportJWK(key2.publicKey)), kid: "key-2", alg: "RS256", use: "sig" };

  let activeKeys = [jwk1];
  const dynamicKeySet = async (protectedHeader, token) => {
    const local = createLocalJWKSet({ keys: activeKeys });
    return local(protectedHeader, token);
  };

  const authenticator = createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    keySet: dynamicKeySet,
    now: () => new Date(NOW)
  });

  async function signWith(privateKey, kid) {
    return new SignJWT({
      sub: "external-subject-123",
      iat: Math.floor(NOW.getTime() / 1000),
      exp: Math.floor(NOW.getTime() / 1000) + 300
    })
      .setProtectedHeader({ alg: "RS256", kid, typ: "JWT" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .sign(privateKey);
  }

  // Phase 1: key-1 is active
  const tok1 = await signWith(key1.privateKey, "key-1");
  assert.equal((await authenticator.authenticateAuthorizationHeader("Bearer " + tok1)).status, "authenticated");

  // Unknown kid fails closed as unauthenticated
  const tokUnknown = await signWith(unknownKey.privateKey, "unknown-kid");
  assert.equal((await authenticator.authenticateAuthorizationHeader("Bearer " + tokUnknown)).status, "unauthenticated");

  // Phase 2: overlap window with key-1 and key-2
  activeKeys = [jwk1, jwk2];
  const tok2 = await signWith(key2.privateKey, "key-2");
  assert.equal((await authenticator.authenticateAuthorizationHeader("Bearer " + tok1)).status, "authenticated");
  assert.equal((await authenticator.authenticateAuthorizationHeader("Bearer " + tok2)).status, "authenticated");

  // Phase 3: key-1 retired; stale key-1 token rejected while key-2 succeeds
  activeKeys = [jwk2];
  assert.equal((await authenticator.authenticateAuthorizationHeader("Bearer " + tok1)).status, "unauthenticated");
  assert.equal((await authenticator.authenticateAuthorizationHeader("Bearer " + tok2)).status, "authenticated");
});

test("tracks JWKS outage in getStatus() and recovers only after verified authentication", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "key-1", alg: "RS256", use: "sig" };
  let outage = false;

  const authenticator = createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    keySet: async (header, token) => {
      if (outage) {
        throw new Error("SECRET_JWKS_UPSTREAM_TIMEOUT");
      }
      return createLocalJWKSet({ keys: [jwk] })(header, token);
    },
    now: () => new Date(NOW)
  });

  const validJwt = await new SignJWT({
    sub: "external-subject-123",
    iat: Math.floor(NOW.getTime() / 1000),
    exp: Math.floor(NOW.getTime() / 1000) + 300
  })
    .setProtectedHeader({ alg: "RS256", kid: "key-1", typ: "JWT" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .sign(privateKey);

  assert.equal(authenticator.getStatus().healthy, true);

  outage = true;
  const failed = await authenticator.authenticateAuthorizationHeader("Bearer " + validJwt);
  assert.equal(failed.status, "unavailable");
  assert.equal(authenticator.getStatus().healthy, false);
  assert.equal(authenticator.getStatus().last_failure, "jwks_verification_unavailable");

  outage = false;
  const recovered = await authenticator.authenticateAuthorizationHeader("Bearer " + validJwt);
  assert.equal(recovered.status, "authenticated");
  assert.equal(authenticator.getStatus().healthy, true);
  assert.equal(authenticator.getStatus().last_failure, null);
});

test("rejects out-of-bounds JWKS cache, cooldown, timeout, and none algorithm", () => {
  assert.throws(() => createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    jwksUri: "https://identity.example.test/.well-known/jwks.json",
    jwksCacheMaxAgeMs: 500
  }), /jwksCacheMaxAgeMs/);

  assert.throws(() => createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    jwksUri: "https://identity.example.test/.well-known/jwks.json",
    jwksCooldownMs: -1
  }), /jwksCooldownMs/);

  assert.throws(() => createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    jwksUri: "https://identity.example.test/.well-known/jwks.json",
    jwksTimeoutMs: 50
  }), /jwksTimeoutMs/);

  assert.throws(() => createOidcBearerAuthenticator({
    issuer: ISSUER,
    audience: AUDIENCE,
    jwksUri: "https://identity.example.test/.well-known/jwks.json",
    algorithms: ["none"]
  }), /none/);
});
