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
