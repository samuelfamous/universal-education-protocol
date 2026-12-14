import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import {
  WAVE42_4_INTEGRATION_CLASSIFICATIONS,
  classifyIssuerEndpoint,
  fetchAndVerifyOidcDiscovery,
  verifyInstitutionalJwt,
  validateInstitutionalSisRecordPayload,
  executeWave42Point4RecordsExchangeRoundtrip,
  classifyWave42Point4IntegrationEvidence,
} from "../../src/integration/index.mjs";

function base64UrlEncode(buf) {
  return Buffer.from(buf).toString("base64url");
}

function signRs256Jwt(header, payload, privateKey) {
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = encodedHeader + "." + encodedPayload;
  const sig = crypto.sign("sha256", Buffer.from(signingInput, "utf8"), privateKey);
  return signingInput + "." + base64UrlEncode(sig);
}

test("Wave 42.4.1: blocks HTTP, placeholder, and mock OIDC issuer URLs in production mode", () => {
  assert.equal(classifyIssuerEndpoint("http://idp.school.edu").valid, false);
  assert.equal(classifyIssuerEndpoint("https://idp.example.com").valid, false);
  assert.equal(classifyIssuerEndpoint("https://mock-idp.school.edu").valid, false);
  assert.equal(classifyIssuerEndpoint("https://127.0.0.1:8443").valid, false);

  const realEndpoint = classifyIssuerEndpoint("https://sso.partner-university.edu");
  assert.equal(realEndpoint.valid, true);
  assert.equal(realEndpoint.isSimulatedOrLocal, false);
});

test("Wave 42.4.1–42.4.3: executes live OIDC discovery + JWKS verification + SIS records exchange and blocks local harness from claiming external institutional verification", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicJwk = { ...publicKey.export({ format: "jwk" }), kid: "k-2026", alg: "RS256", use: "sig" };

  let issuerUrl = "";
  const server = http.createServer((req, res) => {
    if (req.url === "/.well-known/openid-configuration") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        issuer: issuerUrl,
        jwks_uri: issuerUrl + "/jwks.json",
        id_token_signing_alg_values_supported: ["RS256"],
      }));
      return;
    }
    if (req.url === "/jwks.json") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  issuerUrl = "http://127.0.0.1:" + server.address().port;

  try {
    // Rejects local HTTP server when allowLocalHarness is false
    await assert.rejects(() => fetchAndVerifyOidcDiscovery({ issuerUrl }));

    // Succeeds when allowLocalHarness is true for protocol verification
    const discovery = await fetchAndVerifyOidcDiscovery({ issuerUrl, allowLocalHarness: true });
    assert.equal(discovery.isSimulatedOrLocal, true);

    const nowSec = Math.floor(Date.now() / 1000);
    const validJwt = signRs256Jwt(
      { alg: "RS256", typ: "JWT", kid: "k-2026" },
      {
        iss: issuerUrl,
        aud: "omnied-api",
        sub: "registrar-01",
        tenant_id: "tenant-alpha",
        institution_id: "inst-a",
        roles: ["REGISTRAR"],
        iat: nowSec,
        exp: nowSec + 300,
      },
      privateKey
    );

    // Rejects symmetric HS256 downgrade attempt
    const hs256Token =
      base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" })) +
      "." +
      base64UrlEncode(JSON.stringify({ iss: issuerUrl, aud: "omnied-api", sub: "attacker", exp: nowSec + 300 })) +
      ".forged";
    assert.throws(() => verifyInstitutionalJwt({ token: hs256Token, discovery, expectedAudience: "omnied-api" }));

    const principal = verifyInstitutionalJwt({
      token: validJwt,
      discovery,
      expectedAudience: "omnied-api",
      requiredTenantId: "tenant-alpha",
    });
    assert.equal(principal.verified, true);

    const exchange = executeWave42Point4RecordsExchangeRoundtrip({
      verifiedPrincipal: principal,
      sisPayload: {
        tenantId: "tenant-alpha",
        issuerInstitutionId: "inst-a",
        recipientInstitutionId: "inst-b",
        pseudonymousLearnerRef: "lrn-anon-101",
        canonicalRecordId: "rec-001",
      },
    });
    assert.equal(exchange.finalState, "RECIPIENT_EVALUATED");
    assert.equal(exchange.auditEventCount, 3);
    assert.equal(exchange.requiresHumanAcademicReview, true);

    // Honest classification: local harness never promotes to VERIFIED_REAL_INSTITUTIONAL_INTEGRATION
    const classification = classifyWave42Point4IntegrationEvidence({
      oidcDiscovery: discovery,
      verifiedPrincipal: principal,
      exchangeResult: exchange,
      externalInstitutionAttestation: {
        institutionDomain: "partner-university.edu",
        externalReviewerId: "registrar-director-01",
        attestedAt: "2026-12-14T01:30:00.000Z",
      },
    });
    assert.equal(classification.classification, WAVE42_4_INTEGRATION_CLASSIFICATIONS.SIMULATED_PROVIDER);
    assert.equal(classification.verifiedExternalInstitution, false);
  } finally {
    server.close();
  }
});

test("Wave 42.4.2 & 42.4.3: rejects raw student PII, automated academic credit decisions, and internal self-signoff", () => {
  assert.throws(() =>
    validateInstitutionalSisRecordPayload({
      tenantId: "tenant-alpha",
      issuerInstitutionId: "inst-a",
      recipientInstitutionId: "inst-b",
      pseudonymousLearnerRef: "lrn-anon-101",
      canonicalRecordId: "rec-001",
      studentEmail: "student@school.edu",
    })
  );

  assert.throws(() =>
    validateInstitutionalSisRecordPayload({
      tenantId: "tenant-alpha",
      issuerInstitutionId: "inst-a",
      recipientInstitutionId: "inst-b",
      pseudonymousLearnerRef: "lrn-anon-101",
      canonicalRecordId: "rec-001",
      autoGrantAcademicCredit: true,
    })
  );

  // External HTTPS discovery + self-approved attestation still fails closed
  const fakeExternalDiscovery = { issuer: "https://sso.partner-university.edu", isSimulatedOrLocal: false };
  const fakePrincipal = { verified: true, isSimulatedOrLocalProvider: false };
  const fakeExchange = { exchangeId: "ex-1", finalState: "RECIPIENT_EVALUATED", canonicalDigest: "abc", requiresHumanAcademicReview: true };

  const selfApprovedCheck = classifyWave42Point4IntegrationEvidence({
    oidcDiscovery: fakeExternalDiscovery,
    verifiedPrincipal: fakePrincipal,
    exchangeResult: fakeExchange,
    externalInstitutionAttestation: {
      institutionDomain: "partner-university.edu",
      externalReviewerId: "internal-dev",
      attestedAt: "2026-12-14T01:30:00.000Z",
      selfApproved: true,
    },
  });
  assert.equal(selfApprovedCheck.classification, WAVE42_4_INTEGRATION_CLASSIFICATIONS.PENDING_EVIDENCE);
  assert.equal(selfApprovedCheck.verifiedExternalInstitution, false);

  // Genuine external HTTPS discovery + independent external institutional attestation promotes
  const verifiedExternalCheck = classifyWave42Point4IntegrationEvidence({
    oidcDiscovery: fakeExternalDiscovery,
    verifiedPrincipal: fakePrincipal,
    exchangeResult: fakeExchange,
    externalInstitutionAttestation: {
      institutionDomain: "partner-university.edu",
      externalReviewerId: "registrar-director-partner-univ",
      attestedAt: "2026-12-14T01:30:00.000Z",
    },
  });
  assert.equal(
    verifiedExternalCheck.classification,
    WAVE42_4_INTEGRATION_CLASSIFICATIONS.VERIFIED_REAL_INSTITUTIONAL_INTEGRATION
  );
  assert.equal(verifiedExternalCheck.verifiedExternalInstitution, true);
});
