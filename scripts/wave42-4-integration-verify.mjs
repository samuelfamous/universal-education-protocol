import http from "node:http";
import crypto from "node:crypto";
import {
  fetchAndVerifyOidcDiscovery,
  verifyInstitutionalJwt,
  executeWave42Point4RecordsExchangeRoundtrip,
  classifyWave42Point4IntegrationEvidence,
} from "../src/integration/index.mjs";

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

const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = { ...publicKey.export({ format: "jwk" }), kid: "inst-key-2026-01", alg: "RS256", use: "sig" };

let serverUrl = "";
const server = http.createServer((req, res) => {
  if (req.url === "/.well-known/openid-configuration") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      issuer: serverUrl,
      jwks_uri: serverUrl + "/jwks.json",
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
serverUrl = "http://127.0.0.1:" + server.address().port;

try {
  const discovery = await fetchAndVerifyOidcDiscovery({
    issuerUrl: serverUrl,
    allowLocalHarness: true,
  });
  const nowSec = Math.floor(Date.now() / 1000);
  const jwt = signRs256Jwt(
    { alg: "RS256", typ: "JWT", kid: "inst-key-2026-01" },
    {
      iss: serverUrl,
      aud: "omnied-institutional-api",
      sub: "registrar-officer-01",
      tenant_id: "tenant-pilot-01",
      institution_id: "inst-sender-01",
      roles: ["REGISTRAR_EXCHANGE_OFFICER"],
      iat: nowSec,
      exp: nowSec + 300,
    },
    privateKey
  );

  const principal = verifyInstitutionalJwt({
    token: jwt,
    discovery,
    expectedAudience: "omnied-institutional-api",
    requiredTenantId: "tenant-pilot-01",
  });

  const exchange = executeWave42Point4RecordsExchangeRoundtrip({
    verifiedPrincipal: principal,
    sisPayload: {
      tenantId: "tenant-pilot-01",
      issuerInstitutionId: "inst-sender-01",
      recipientInstitutionId: "inst-receiver-02",
      pseudonymousLearnerRef: "lrn-anon-9042",
      canonicalRecordId: "rec-transcript-2026-001",
    },
  });

  const evidence = classifyWave42Point4IntegrationEvidence({
    oidcDiscovery: discovery,
    verifiedPrincipal: principal,
    exchangeResult: exchange,
    externalInstitutionAttestation: null,
  });

  console.log(JSON.stringify({
    wave: "42.4",
    protocolExecution: "PASS",
    exchangeState: exchange.finalState,
    auditEvents: exchange.auditEventCount,
    classification: evidence.classification,
    verifiedExternalInstitution: evidence.verifiedExternalInstitution,
    reasons: evidence.reasons,
  }, null, 2));
} finally {
  server.close();
}
