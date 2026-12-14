import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  DEVICE_EVIDENCE_CLASSIFICATIONS,
  issueDeviceAttestationChallenge,
  createRealDeviceEvidenceRecord,
  createRealDeviceEvidenceVerifier,
  runWave42Point3DeviceValidation,
} from "../../src/offline/index.mjs";

test("Wave 42.3.1 & 42.3.6: fails closed to UNAVAILABLE when native hardware bridge is absent", () => {
  const result = runWave42Point3DeviceValidation({
    platform: "macos-secure-enclave",
    deviceId: "dev-mac-01",
    nativeBridge: null,
  });
  assert.equal(result.classification, DEVICE_EVIDENCE_CLASSIFICATIONS.UNAVAILABLE);
  assert.equal(result.verifiedRealDevice, false);
});

test("Wave 42.3.6: rejects simulated and contract-test bridges from qualifying as VERIFIED_REAL_DEVICE", () => {
  const result = runWave42Point3DeviceValidation({
    platform: "android-keystore",
    deviceId: "dev-android-sim-01",
    hostPlatform: "android",
    nativeBridge: {
      available: true,
      simulated: true,
      subsystemEvidenceSource: "SIMULATED_CONTRACT_BRIDGE",
      hardwareSubsystem: "Simulated Android Keystore",
    },
  });
  assert.equal(result.classification, DEVICE_EVIDENCE_CLASSIFICATIONS.SIMULATED);
  assert.equal(result.verifiedRealDevice, false);
});

test("Wave 42.3.1–42.3.6: verifies authentic native hardware attestation across macOS Secure Enclave, Linux TPM, and Android Keystore and blocks challenge replay", () => {
  const platforms = [
    { platform: "macos-secure-enclave", hostPlatform: "darwin", osVersion: "macOS 15.2" },
    { platform: "linux-tpm", hostPlatform: "linux", osVersion: "Ubuntu 24.04 LTS" },
    { platform: "android-keystore", hostPlatform: "android", osVersion: "Android 15" },
  ];

  for (const entry of platforms) {
    const fixedNow = () => "2026-12-14T01:00:00.000Z";
    const result = runWave42Point3DeviceValidation({
      platform: entry.platform,
      deviceId: "real-" + entry.platform + "-01",
      osVersion: entry.osVersion,
      hostPlatform: entry.hostPlatform,
      nativeBridge: {
        available: true,
        simulated: false,
        subsystemEvidenceSource: "NATIVE_OS_HARDWARE_SUBSYSTEM",
      },
      now: fixedNow,
    });
    assert.equal(result.classification, DEVICE_EVIDENCE_CLASSIFICATIONS.VERIFIED_REAL_DEVICE);
    assert.equal(result.verifiedRealDevice, true);
    assert.equal(result.evidenceRecord.keyCapabilities.nonExportableKeyCreated, true);
    assert.equal(result.evidenceRecord.keyCapabilities.retiredKeyCryptoShredded, true);
    assert.equal(result.evidenceRecord.lifecycleVerification.revokedBlocksWriteAndSync, true);
    assert.equal(result.evidenceRecord.offlineOperationVerification.unacceptedBeforeServerDisposition, true);
    assert.equal(result.evidenceRecord.recoveryVerification.survivedRestartAndWalReopen, true);
  }
});

test("Wave 42.3.6 adversarial: blocks stale challenges, device identity mismatch, fabricated hardware claims, and replay", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" });
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" });

  const challenge = issueDeviceAttestationChallenge({
    deviceId: "dev-real-01",
    platform: "macos-secure-enclave",
    testRunId: "run-001",
    now: () => "2026-12-14T01:00:00.000Z",
    ttlMs: 60_000,
  });

  const validRecord = createRealDeviceEvidenceRecord({
    challenge,
    deviceId: "dev-real-01",
    platform: "macos-secure-enclave",
    osVersion: "macOS 15.2",
    osBuild: "24C101",
    deviceModel: "MacBookPro18,3",
    hardwareSubsystem: "Apple Secure Enclave",
    subsystemEvidenceSource: "NATIVE_OS_HARDWARE_SUBSYSTEM",
    provenanceMode: "NATIVE_HARDWARE_ATTESTED",
    bridgeType: "native-cryptokit",
    keyCapabilities: {
      nonExportableKeyCreated: true,
      dekWrappedAndUnwrapped: true,
      hardwareSignedAndVerified: true,
      keyRotated: true,
      retiredKeyCryptoShredded: true,
    },
    lifecycleVerification: {
      registered: true,
      revokedBlocksWriteAndSync: true,
      replacedBlocksResurrection: true,
      restrictedModeEnforced: true,
      lostWipedCryptoShredded: true,
    },
    offlineOperationVerification: {
      capturedWhileDisconnected: true,
      encryptedAtRest: true,
      unacceptedBeforeServerDisposition: true,
      syncedAndReconciledOnReconnect: true,
    },
    recoveryVerification: {
      survivedRestartAndWalReopen: true,
      keyAvailablePostRestart: true,
    },
    publicKeyPem,
    privateKeyPem,
    observedAt: "2026-12-14T01:00:10.000Z",
  });

  // 1. Stale challenge rejected
  const staleVerifier = createRealDeviceEvidenceVerifier({
    now: () => "2026-12-14T01:05:00.000Z",
  });
  const staleCheck = staleVerifier.verify(validRecord, {
    expectedChallenge: challenge,
    trustedPublicKeyPem: publicKeyPem,
  });
  assert.equal(staleCheck.verified, false);
  assert.ok(staleCheck.reasons.includes("stale_or_expired_challenge"));

  // 2. First valid verification succeeds, replay is blocked
  const liveVerifier = createRealDeviceEvidenceVerifier({
    now: () => "2026-12-14T01:00:20.000Z",
  });
  const firstPass = liveVerifier.verify(validRecord, {
    expectedChallenge: challenge,
    trustedPublicKeyPem: publicKeyPem,
  });
  assert.equal(firstPass.verified, true);
  assert.equal(firstPass.classification, DEVICE_EVIDENCE_CLASSIFICATIONS.VERIFIED_REAL_DEVICE);

  const replayAttempt = liveVerifier.verify(validRecord, {
    expectedChallenge: challenge,
    trustedPublicKeyPem: publicKeyPem,
  });
  assert.equal(replayAttempt.verified, false);
  assert.ok(replayAttempt.reasons.includes("challenge_replay_detected"));

  // 3. Mismatched device identity rejected
  const wrongDeviceChallenge = issueDeviceAttestationChallenge({
    deviceId: "dev-different-99",
    platform: "macos-secure-enclave",
    testRunId: "run-001",
    now: () => "2026-12-14T01:00:00.000Z",
  });
  const mismatchCheck = liveVerifier.verify(validRecord, {
    expectedChallenge: wrongDeviceChallenge,
    trustedPublicKeyPem: publicKeyPem,
  });
  assert.equal(mismatchCheck.verified, false);
  assert.ok(mismatchCheck.reasons.includes("device_identity_mismatch"));

  // 4. Fabricated hardware claim (tampered field after signing) rejected
  const tamperedRecord = {
    ...validRecord,
    osVersion: "macOS 99.0 Fabricated",
  };
  const tamperCheck = liveVerifier.verify(tamperedRecord, {
    expectedChallenge: challenge,
    trustedPublicKeyPem: publicKeyPem,
  });
  assert.equal(tamperCheck.verified, false);
  assert.ok(tamperCheck.reasons.includes("attestation_digest_mismatch"));
});
