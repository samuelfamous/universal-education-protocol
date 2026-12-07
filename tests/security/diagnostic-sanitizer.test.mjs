import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeDiagnosticMessage, redactSensitiveValue } from "../../src/security/diagnostic-sanitizer.mjs";

test("sanitizeDiagnosticMessage strips bearer tokens, JWTs, URL credentials, and query strings", () => {
  const sampleJwt = "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.signaturepartvalue";
  const raw = `Auth failed for Bearer secret-token-123 and ${sampleJwt} at https://admin:s3cr3t@idp.uep.org/auth?code=abc123`;
  const sanitized = sanitizeDiagnosticMessage(raw);

  assert.equal(sanitized.includes("secret-token-123"), false);
  assert.equal(sanitized.includes("eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9"), false);
  assert.equal(sanitized.includes("s3cr3t"), false);
  assert.equal(sanitized.includes("abc123"), false);
  assert.equal(sanitized.includes("Bearer [REDACTED]"), true);
  assert.equal(sanitized.includes("[REDACTED_JWT]"), true);
});

test("redactSensitiveValue recursively redacts sensitive keys without mutating input", () => {
  const input = {
    issuer: "https://idp.uep.org",
    authorization: "Bearer top-secret",
    nested: {
      apiKey: "key-999",
      status: "ok"
    }
  };

  const redacted = redactSensitiveValue(input);
  assert.equal(redacted.issuer, "https://idp.uep.org");
  assert.equal(redacted.authorization, "[REDACTED]");
  assert.equal(redacted.nested.apiKey, "[REDACTED]");
  assert.equal(redacted.nested.status, "ok");
});

import { createHttpApplication } from "../../src/runtime/http-application.mjs";

test("HTTP /health/ready redacts bearer tokens, JWTs, and URL credentials from readiness diagnostics", async () => {
const app = createHttpApplication({
config: { nodeEnv: "production" },
readinessCheck: async () => ({
liveness: { status: "healthy", live: true, ready: true },
persistence: { status: "ready", ready: true },
application: { status: "ready", configured: true, ready: true },
authorization: {
status: "unavailable",
configured: true,
ready: false,
reason: "JWKS fetch failed for https://admin:secret@idp.uep.org/jwks?api_key=abc with Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.sig1234567890",
providers: {
oidc: {
healthy: false,
provenance_verified: true,
authority: "https://user:pass@idp.uep.org/.well-known/jwks.json?token=xyz"
}
}
},
overall: { status: "not_ready", ready: false, http_status: 503 }
})
});

let statusCode = 0;
let bodyText = "";
const req = {
method: "GET",
url: "/health/ready",
headers: {},
resume() {}
};
const res = {
headersSent: false,
writableEnded: false,
writeHead(code) { statusCode = code; this.headersSent = true; },
end(chunk) { bodyText = String(chunk ?? ""); this.writableEnded = true; }
};

await app(req, res);
assert.equal(statusCode, 503);
assert.ok(!bodyText.includes("secret"));
assert.ok(!bodyText.includes("pass"));
assert.ok(!bodyText.includes("api_key=abc"));
assert.ok(!bodyText.includes("token=xyz"));
assert.ok(!bodyText.includes("eyJhbGciOiJSUzI1NiJ9"));
assert.ok(bodyText.includes("[REDACTED]"));
});
