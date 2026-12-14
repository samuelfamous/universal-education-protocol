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
    signedAt: new Date(nowMs - 60_000).toISOString(),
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
    const attackerKeys = makeEd25519KeyPair();
    const trustedAuthority = {
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      publicKeyPem: authorityKeys.publicKey,
      allowedRoles: ["University Registrar & Compliance Officer"],
      revokedKeyIds: [],
      revokedOfficerIds: [],
    };

    // 1. Unattested packet holds fail-closed
    const initialVerify = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      nowMs,
    });
    assert.equal(initialVerify.valid, true);
    assert.equal(initialVerify.promoted, false);
    assert.equal(initialVerify.decision, "HOLD_PENDING_EXTERNAL_EVIDENCE");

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
      receipts = makeSignedBundleReceipts(generated, authorityKeys.privateKey, nowMs),
    } = {}) => {
      const base = {
        schemaVersion: "omnied.phase42-external-signoff.v2",
        status: "ATTESTED_EXTERNAL_INSTITUTION",
        tenantId: "tenant-univ-01",
        institutionId: "inst-univ-01",
        institutionDomain: "partner-state.edu",
        challenge: generated.challenge,
        evidenceBundleDigest: generated.evidenceBundleDigest,
        selfApproved,
        internalAuthorSignoff: false,
        authorizedOfficerId: officerId,
        authorizedOfficerRole: role,
        attestedAt: new Date(nowMs).toISOString(),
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
      nowMs,
    });
    assert.equal(selfApprovedResult.promoted, false);
    assert.ok(selfApprovedResult.reasons.includes("internal_self_approval_prohibited"));

    // Untrusted key blocked
    const untrustedKeyAtt = buildSignedAttestation({ signerPriv: attackerKeys.privateKey });
    fs.writeFileSync(attPath, JSON.stringify(untrustedKeyAtt, null, 2) + "\n", "utf8");
    const untrustedKeyResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      nowMs,
    });
    assert.equal(untrustedKeyResult.promoted, false);
    assert.ok(untrustedKeyResult.reasons.includes("invalid_institutional_signature"));

    // Expired attestation blocked
    const expiredAtt = buildSignedAttestation({ expiresAt: new Date(nowMs - 1000).toISOString() });
    fs.writeFileSync(attPath, JSON.stringify(expiredAtt, null, 2) + "\n", "utf8");
    const expiredResult = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      nowMs,
    });
    assert.equal(expiredResult.promoted, false);
    assert.ok(expiredResult.reasons.includes("attestation_expired_or_missing_expiry"));

    // Valid promotion with live OIDC verifier hook
    const validAtt = buildSignedAttestation();
    fs.writeFileSync(attPath, JSON.stringify(validAtt, null, 2) + "\n", "utf8");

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
        exp: Math.floor((nowMs + 5 * 60_000) / 1000),
      })
    ).toString("base64url");
    const sig = crypto.sign("RSA-SHA256", Buffer.from(`${header}.${claims}`), oidcKeyPair.privateKey).toString("base64url");
    const idTokenJwt = `${header}.${claims}.${sig}`;

    const promotedVerify = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      usedChallenges,
      nowMs,
      oidcVerifier: async () =>
        verifyLiveOidcFederation({
          issuerUrl: "https://sso.partner-state.edu",
          expectedAudience: "omnied-institutional-api",
          expectedNonce: generated.challenge.nonce,
          idTokenJwt,
          discoveryPayload: {
            issuer: "https://sso.partner-state.edu",
            jwks_uri: "https://sso.partner-state.edu/jwks.json",
          },
          jwksPayload: { keys: [publicJwk] },
          nowMs,
        }),
    });

    assert.equal(promotedVerify.promoted, true);
    assert.equal(promotedVerify.decision, "GO_INDEPENDENT_PILOT");

    // Replaying the same challenge nonce must fail closed
    const replayVerify = await verifyPhase42PartnerHandoffPacket(packetDir, {
      trustedAuthority,
      usedChallenges,
      nowMs,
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
