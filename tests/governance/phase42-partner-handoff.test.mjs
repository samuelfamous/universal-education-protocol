import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createSignedReceipt,
  generatePhase42PartnerHandoffPacket,
  signCanonicalPayload,
} from "../../scripts/generate-phase42-partner-handoff.mjs";
import {
  verifyLiveOidcFederation,
  verifyPhase42PartnerHandoffPacket,
} from "../../scripts/verify-phase42-partner-handoff.mjs";

function makeEd25519KeyPair() {
  return crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}

function makeSignedBundleReceipts(generated, signerPrivateKeyPem, nowMs) {
  const baseOpts = {
    tenantId: "tenant-univ-01",
    institutionId: "inst-univ-01",
    institutionDomain: "partner-state.edu",
    evidenceBundleDigest: generated.evidenceBundleDigest,
    challenge: generated.challenge,
    signerPrivateKeyPem,
    signedAt: new Date(nowMs + 1_000).toISOString(),
    expiresAt: new Date(nowMs + 10 * 60_000).toISOString(),
  };

  return {
    wave42_1_cleanConfigVerified: createSignedReceipt({
      ...baseOpts,
      wave: "42.1",
      claim: { cleanStaging: true, productionFailClosed: true },
    }),
    wave42_2_sqliteRehearsalVerified: createSignedReceipt({
      ...baseOpts,
      wave: "42.2",
      claim: { sqliteMode: "0600", dirMode: "0700", restartVerified: true },
    }),
    wave42_3_realDeviceAttestationReceipt: createSignedReceipt({
      ...baseOpts,
      wave: "42.3",
      claim: { classification: "VERIFIED_REAL_DEVICE", digest: "a".repeat(64) },
    }),
    wave42_4_externalOidcAndSisReceipt: createSignedReceipt({
      ...baseOpts,
      wave: "42.4",
      claim: { oidcIssuer: "https://sso.partner-state.edu", sisPseudonymousOnly: true },
    }),
    wave42_5_restoreDrillReceipt: createSignedReceipt({
      ...baseOpts,
      wave: "42.5",
      claim: { backupVerified: true, restoreVerified: true, rpoMet: true, rtoMet: true },
    }),
  };
}

test("Phase 42 handoff enforces cryptographic signoff, independent authority, live OIDC, and adversarial fail-closed cases", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-handoff-"));
  const nowMs = Date.parse("2026-12-14T02:00:00.000Z");

  try {
    assert.throws(() =>
      generatePhase42PartnerHandoffPacket({
        outDir: path.join(tmpDir, "bad-http"),
        tenantId: "t-1",
        institutionId: "i-1",
        institutionName: "Test Univ",
        institutionDomain: "partner-univ.edu",
        oidcIssuerUrl: "http://sso.partner-univ.edu",
        generatedAt: new Date(nowMs).toISOString(),
      })
    );

    assert.throws(() =>
      generatePhase42PartnerHandoffPacket({
        outDir: path.join(tmpDir, "bad-example"),
        tenantId: "t-1",
        institutionId: "i-1",
        institutionName: "Test Univ",
        institutionDomain: "example.com",
        oidcIssuerUrl: "https://sso.example.com",
        generatedAt: new Date(nowMs).toISOString(),
      })
    );

    const packetDir = path.join(tmpDir, "valid-intake");
    const generated = generatePhase42PartnerHandoffPacket({
      outDir: packetDir,
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionName: "Partner State University",
      institutionDomain: "partner-state.edu",
      oidcIssuerUrl: "https://sso.partner-state.edu",
      generatedAt: new Date(nowMs).toISOString(),
    });

    assert.equal(generated.files.length, 4);

    const authorityKeys = makeEd25519KeyPair();
    const receiptKeys = makeEd25519KeyPair();
    const attackerKeys = makeEd25519KeyPair();
    const acceptanceEvidenceDigest = "b".repeat(64);
    const trustedAuthority = {
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionDomain: "partner-state.edu",
      oidcIssuerUrl: "https://sso.partner-state.edu",
      oidcAudience: "omnied-institutional-api",
      keyId: "registrar-key-1",
      publicKeyPem: authorityKeys.publicKey,
      allowedRoles: ["University Registrar & Compliance Officer"],
      allowedOfficerIds: ["provost-office-01"],
      receiptKeyId: "verifier-receipt-key-1",
      receiptPublicKeyPem: receiptKeys.publicKey,
      revokedKeyIds: [],
      revokedOfficerIds: [],
    };

    // 1. Unattested packet holds fail-closed
    const initialVerify = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      nowMs,
    });
    assert.equal(initialVerify.valid, false);
    assert.equal(initialVerify.bundleDigestValid, true);
    assert.equal(initialVerify.promoted, false);
    assert.equal(initialVerify.decision, "HOLD_PENDING_EXTERNAL_EVIDENCE");
    assert.ok(initialVerify.reasons.includes("live_oidc_verifier_required"));
    assert.ok(initialVerify.reasons.includes("durable_challenge_replay_store_required"));

    // 2. Editing JSON without valid cryptographic signature fails closed
    const attPath = path.join(packetDir, "04-external-institutional-signoff-attestation.json");
    const forgedJsonOnly = JSON.parse(fs.readFileSync(attPath, "utf8"));
    forgedJsonOnly.status = "ATTESTED_EXTERNAL_INSTITUTION";
    forgedJsonOnly.authorizedOfficerId = "provost-office-01";
    forgedJsonOnly.authorizedOfficerRole = "University Registrar & Compliance Officer";
    forgedJsonOnly.attestedAt = new Date(nowMs).toISOString();
    forgedJsonOnly.expiresAt = new Date(nowMs + 10 * 60_000).toISOString();
    fs.writeFileSync(attPath, JSON.stringify(forgedJsonOnly, null, 2) + "\n", "utf8");

    const unsignedEditResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      nowMs,
    });
    assert.equal(unsignedEditResult.promoted, false);
    assert.ok(unsignedEditResult.reasons.includes("invalid_institutional_signature"));

    // 3. Valid external officer signature + signed receipts + live OIDC promotes cleanly
    const usedChallenges = new Set();
    const buildSignedAttestation = ({
      signerPriv = authorityKeys.privateKey,
      keyId = "registrar-key-1",
      officerId = "provost-office-01",
      role = "University Registrar & Compliance Officer",
      selfApproved = false,
      expiresAt = new Date(nowMs + 10 * 60_000).toISOString(),
      receipts = makeSignedBundleReceipts(generated, receiptKeys.privateKey, nowMs),
    } = {}) => {
      const base = {
        schemaVersion: "omnied.phase42-external-signoff.v2",
        packetMode: "INSTITUTION_SPECIFIC",
        syntheticDemonstrationOnly: false,
        status: "ATTESTED_EXTERNAL_INSTITUTION",
        tenantId: "tenant-univ-01",
        institutionId: "inst-univ-01",
        institutionDomain: "partner-state.edu",
        challenge: generated.challenge,
        evidenceBundleDigest: generated.evidenceBundleDigest,
        acceptanceEvidenceDigest,
        selfApproved,
        internalAuthorSignoff: false,
        authorizedOfficerId: officerId,
        authorizedOfficerRole: role,
        attestedAt: new Date(nowMs + 2_000).toISOString(),
        expiresAt,
        wave42VerificationReceipts: receipts,
      };
      return {
        ...base,
        institutionalSignature: signCanonicalPayload(base, signerPriv, keyId),
      };
    };

    // Self-approval blocked even with signature
    const selfSigned = buildSignedAttestation({ selfApproved: true });
    fs.writeFileSync(attPath, JSON.stringify(selfSigned, null, 2) + "\n", "utf8");
    const selfApprovedResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      nowMs,
    });
    assert.equal(selfApprovedResult.promoted, false);
    assert.ok(selfApprovedResult.reasons.includes("internal_self_approval_prohibited"));

    // Untrusted key blocked
    const untrustedKeyAtt = buildSignedAttestation({ signerPriv: attackerKeys.privateKey });
    fs.writeFileSync(attPath, JSON.stringify(untrustedKeyAtt, null, 2) + "\n", "utf8");
    const untrustedKeyResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      nowMs,
    });
    assert.equal(untrustedKeyResult.promoted, false);
    assert.ok(untrustedKeyResult.reasons.includes("invalid_institutional_signature"));

    // Expired attestation blocked
    const expiredAtt = buildSignedAttestation({ expiresAt: new Date(nowMs - 1000).toISOString() });
    fs.writeFileSync(attPath, JSON.stringify(expiredAtt, null, 2) + "\n", "utf8");
    const expiredResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      nowMs,
    });
    assert.equal(expiredResult.promoted, false);
    assert.ok(expiredResult.reasons.includes("attestation_expired_or_missing_expiry"));

    const invalidReceiptClaims = makeSignedBundleReceipts(generated, receiptKeys.privateKey, nowMs);
    invalidReceiptClaims.wave42_3_realDeviceAttestationReceipt = createSignedReceipt({
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionDomain: "partner-state.edu",
      evidenceBundleDigest: generated.evidenceBundleDigest,
      challenge: generated.challenge,
      wave: "42.3",
      claim: { classification: "SIMULATED", digest: "a".repeat(64) },
      signerPrivateKeyPem: receiptKeys.privateKey,
      signerKeyId: "verifier-receipt-key-1",
      signedAt: new Date(nowMs + 1_000).toISOString(),
      expiresAt: new Date(nowMs + 10 * 60_000).toISOString(),
    });
    const invalidReceiptAttestation = buildSignedAttestation({ receipts: invalidReceiptClaims });
    fs.writeFileSync(attPath, JSON.stringify(invalidReceiptAttestation, null, 2) + "\n", "utf8");
    const invalidReceiptResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      nowMs,
    });
    assert.equal(invalidReceiptResult.valid, false);
    assert.ok(invalidReceiptResult.reasons.includes("wave42_3_realDeviceAttestationReceipt_claim_requirements_unmet"));

    // A valid institutional signature cannot be replayed against a different acceptance evidence digest.
    const validAtt = buildSignedAttestation({});
    validAtt.acceptanceEvidenceDigest = "c".repeat(64);
    validAtt.institutionalSignature = signCanonicalPayload(
      Object.fromEntries(Object.entries(validAtt).filter(([key]) => key !== "institutionalSignature")),
      authorityKeys.privateKey,
      "registrar-key-1",
    );
    fs.writeFileSync(attPath, JSON.stringify(validAtt, null, 2) + "\n", "utf8");
    const substitutedEvidenceResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      nowMs,
    });
    assert.equal(substitutedEvidenceResult.valid, false);
    assert.ok(substitutedEvidenceResult.reasons.includes("acceptance_evidence_digest_mismatch"));

    // Valid handoff proof with live OIDC verifier hook
    const signedValidAtt = buildSignedAttestation();
    fs.writeFileSync(attPath, JSON.stringify(signedValidAtt, null, 2) + "\n", "utf8");

    const oidcKeyPair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const publicJwk = oidcKeyPair.publicKey.export({ format: "jwk" });
    publicJwk.kid = "oidc-key-1";
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";

    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "oidc-key-1" })).toString("base64url");
    const claims = Buffer.from(
      JSON.stringify({
        iss: "https://sso.partner-state.edu",
        aud: "omnied-institutional-api",
        sub: "registrar-service-account",
        nonce: generated.challenge.nonce,
        iat: Math.floor((nowMs - 60_000) / 1000),
        exp: Math.floor((nowMs + 5 * 60_000) / 1000),
      })
    ).toString("base64url");
    const sig = crypto.sign("RSA-SHA256", Buffer.from(`${header}.${claims}`), oidcKeyPair.privateKey).toString("base64url");
    const idTokenJwt = `${header}.${claims}.${sig}`;

    const oidcVerifier = async ({ expectedIssuer, expectedAudience, expectedNonce }) =>
      verifyLiveOidcFederation({
          issuerUrl: expectedIssuer,
          expectedAudience,
          expectedNonce,
          idTokenJwt,
          discoveryPayload: {
            issuer: "https://sso.partner-state.edu",
            jwks_uri: "https://sso.partner-state.edu/jwks.json",
          },
          jwksPayload: { keys: [publicJwk] },
          nowMs,
        });
    const consumeChallenge = async ({ nonce }) => {
      if (usedChallenges.has(nonce)) return false;
      usedChallenges.add(nonce);
      return true;
    };
    const promotedVerify = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      consumeChallenge,
      nowMs,
      oidcVerifier,
    });

    assert.equal(promotedVerify.valid, true);
    assert.equal(promotedVerify.promoted, false);
    assert.equal(promotedVerify.decision, "HANDOFF_VERIFIED_PENDING_PHASE42_ACCEPTANCE");

    // Replaying the same challenge nonce must fail closed
    const replayVerify = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      expectedAcceptanceEvidenceDigest: acceptanceEvidenceDigest,
      consumeChallenge,
      nowMs,
      oidcVerifier,
    });
    assert.equal(replayVerify.promoted, false);
    assert.ok(replayVerify.reasons.includes("challenge_replay_detected"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Phase 42 handoff distinguishes synthetic demo packets from institution-specific packets and aligns 42.5-42.7 checklist", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-handoff-modes-"));
  const nowMs = Date.parse("2026-12-14T02:00:00.000Z");
  try {
    assert.throws(() => generatePhase42PartnerHandoffPacket({ outDir: path.join(tmpDir, "missing-inst") }));
    const demoDir = path.join(tmpDir, "demo-packet");
    const demoResult = generatePhase42PartnerHandoffPacket({ outDir: demoDir, demonstration: true, generatedAt: new Date(nowMs).toISOString() });
    assert.equal(demoResult.packetMode, "DEMONSTRATION_SYNTHETIC");
    assert.equal(demoResult.syntheticDemonstrationOnly, true);
    const demoManifest = JSON.parse(fs.readFileSync(path.join(demoDir, "01-institutional-onboarding-manifest.json"), "utf8"));
    assert.ok(demoManifest.institution.tenantId.startsWith("DEMO_SYNTHETIC_"));
    const instDir = path.join(tmpDir, "inst-packet");
    const instResult = generatePhase42PartnerHandoffPacket({
      outDir: instDir,
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionName: "Partner State University",
      institutionDomain: "partner-state.edu",
      oidcIssuerUrl: "https://sso.partner-state.edu",
      generatedAt: new Date(nowMs).toISOString(),
    });
    assert.equal(instResult.packetMode, "INSTITUTION_SPECIFIC");
    assert.equal(instResult.syntheticDemonstrationOnly, false);
    const instManifest = JSON.parse(fs.readFileSync(path.join(instDir, "01-institutional-onboarding-manifest.json"), "utf8"));
    assert.equal(instManifest.identityFederation.discoveryEndpoint, "https://sso.partner-state.edu/.well-known/openid-configuration");
    const sisSample = JSON.parse(fs.readFileSync(path.join(instDir, "02-canonical-sis-sample-payload.json"), "utf8"));
    assert.equal(sisSample.sampleClassification, "ILLUSTRATIVE_NON_AUTHORITATIVE_SAMPLE");
    const checklist = fs.readFileSync(path.join(instDir, "03-phase42-pilot-deployment-checklist.md"), "utf8");
    assert.ok(checklist.includes("Phase 42.5 - Live Institutional Connectivity"));
    assert.ok(checklist.includes("Phase 42.6 - Operational Resilience & Low-Data Acceptance"));
    assert.ok(checklist.includes("Phase 42.7 - Independent Institutional Acceptance & Signoff"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("OIDC verification enforces ES256 key binding, required claims, nonce, and trusted JWKS origin", async () => {
  const nowMs = Date.parse("2026-12-14T02:00:00.000Z");
  const issuerUrl = "https://sso.partner-state.edu";
  const nonce = "challenge-nonce-with-at-least-16-characters";
  const audience = "omnied-institutional-api";
  const keyPair = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = keyPair.publicKey.export({ format: "jwk" });
  Object.assign(jwk, { kid: "ec-key-1", alg: "ES256", use: "sig", key_ops: ["verify"] });

  const header = Buffer.from(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "ec-key-1" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    iss: issuerUrl,
    aud: audience,
    sub: "registrar-service-account",
    nonce,
    iat: Math.floor((nowMs - 30_000) / 1000),
    exp: Math.floor((nowMs + 300_000) / 1000),
  })).toString("base64url");
  const signingInput = Buffer.from(`${header}.${payload}`);
  const signature = crypto.sign("sha256", signingInput, {
    key: keyPair.privateKey,
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  const idTokenJwt = `${header}.${payload}.${signature}`;

  const verified = await verifyLiveOidcFederation({
    issuerUrl,
    expectedAudience: audience,
    expectedNonce: nonce,
    idTokenJwt,
    discoveryPayload: { issuer: issuerUrl, jwks_uri: `${issuerUrl}/jwks.json` },
    jwksPayload: { keys: [jwk] },
    nowMs,
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.subject, "registrar-service-account");

  await assert.rejects(() => verifyLiveOidcFederation({
    issuerUrl,
    expectedAudience: audience,
    expectedNonce: nonce,
    idTokenJwt,
    discoveryPayload: { issuer: issuerUrl, jwks_uri: `${issuerUrl}/jwks.json` },
    jwksPayload: { keys: [{ ...jwk, alg: "RS256" }] },
    nowMs,
  }), /jwk_algorithm_mismatch/);

  await assert.rejects(() => verifyLiveOidcFederation({
    issuerUrl,
    expectedAudience: audience,
    expectedNonce: "different-challenge-nonce-12345",
    idTokenJwt,
    discoveryPayload: { issuer: issuerUrl, jwks_uri: `${issuerUrl}/jwks.json` },
    jwksPayload: { keys: [jwk] },
    nowMs,
  }), /nonce_mismatch/);

  await assert.rejects(() => verifyLiveOidcFederation({
    issuerUrl,
    expectedAudience: audience,
    expectedNonce: nonce,
    idTokenJwt,
    discoveryPayload: { issuer: issuerUrl, jwks_uri: "https://attacker.example/jwks.json" },
    jwksPayload: { keys: [jwk] },
    nowMs,
  }), /jwks_origin_not_trusted/);

  await assert.rejects(() => verifyLiveOidcFederation({
    issuerUrl: "https://127.0.0.1",
    expectedAudience: audience,
    expectedNonce: nonce,
    idTokenJwt,
    discoveryPayload: { issuer: "https://127.0.0.1", jwks_uri: "https://127.0.0.1/jwks.json" },
    jwksPayload: { keys: [jwk] },
    nowMs,
  }), /public DNS hostname/);
});

test("OIDC metadata fetch rejects redirects, non-JSON responses, and oversized responses", async () => {
  const issuerUrl = "https://sso.partner-state.edu";
  const common = {
    issuerUrl,
    expectedAudience: "omnied-institutional-api",
    expectedNonce: "challenge-nonce-with-at-least-16-characters",
    idTokenJwt: "e30.e30.AA",
    nowMs: Date.parse("2026-12-14T02:00:00.000Z"),
  };

  await assert.rejects(() => verifyLiveOidcFederation({
    ...common,
    fetchImpl: async (_url, init) => {
      assert.equal(init.redirect, "error");
      return new Response("redirect", { status: 302, headers: { "content-type": "application/json" } });
    },
  }), /http_failure/);

  await assert.rejects(() => verifyLiveOidcFederation({
    ...common,
    fetchImpl: async () => new Response("{}", { status: 200, headers: { "content-type": "text/plain" } }),
  }), /content_type_invalid/);

  await assert.rejects(() => verifyLiveOidcFederation({
    ...common,
    fetchImpl: async () => new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json", "content-length": String(2 * 1024 * 1024) },
    }),
  }), /response_too_large/);
});
