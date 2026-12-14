import crypto from "node:crypto";

export const REAL_DEVICE_EVIDENCE_SCHEMA_VERSION = "omnied.real-device-evidence.v1";

export const DEVICE_EVIDENCE_CLASSIFICATIONS = Object.freeze({
  VERIFIED_REAL_DEVICE: "VERIFIED_REAL_DEVICE",
  SIMULATED: "SIMULATED",
  UNAVAILABLE: "UNAVAILABLE",
  PENDING_EVIDENCE: "PENDING_EVIDENCE",
});

export const SUPPORTED_REAL_DEVICE_PLATFORMS = Object.freeze([
  "macos-secure-enclave",
  "linux-tpm",
  "android-keystore",
]);

const SIMULATED_MARKERS = Object.freeze([
  "simulated",
  "mock",
  "emulated",
  "contract-test",
  "ephemeral",
  "stub",
  "fake",
  "in-memory",
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function canonicalize(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalize(item)).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return "{" + keys.map((key) => JSON.stringify(key) + ":" + canonicalize(value[key])).join(",") + "}";
}

export function computeAttestationDigest(unsignedRecord) {
  const { signature, attestationDigest, ...rest } = unsignedRecord;
  return crypto.createHash("sha256").update(canonicalize(rest)).digest("hex");
}

export function issueDeviceAttestationChallenge({
  deviceId,
  platform,
  testRunId,
  now = () => new Date().toISOString(),
  ttlMs = 300_000,
} = {}) {
  if (!isNonEmptyString(deviceId)) {
    throw new Error("deviceId is required to issue attestation challenge");
  }
  if (!SUPPORTED_REAL_DEVICE_PLATFORMS.includes(platform)) {
    throw new Error("Unsupported real-device platform: " + String(platform));
  }
  if (!isNonEmptyString(testRunId)) {
    throw new Error("testRunId is required to issue attestation challenge");
  }
  const issuedAt = now();
  const issuedMs = Date.parse(issuedAt);
  if (!Number.isFinite(issuedMs)) {
    throw new Error("Invalid challenge issuedAt timestamp");
  }
  const expiresAt = new Date(issuedMs + ttlMs).toISOString();
  const challengeNonce = crypto.randomBytes(24).toString("hex");
  return Object.freeze({
    schemaVersion: REAL_DEVICE_EVIDENCE_SCHEMA_VERSION,
    challengeId: crypto.randomUUID(),
    challengeNonce,
    deviceId: deviceId.trim(),
    platform,
    testRunId: testRunId.trim(),
    issuedAt,
    expiresAt,
  });
}

function containsSimulatedMarker(record) {
  const fieldsToInspect = [
    record.provenanceMode,
    record.bridgeType,
    record.hardwareSubsystem,
    record.subsystemEvidenceSource,
    record.osBuild,
    record.deviceModel,
  ];
  for (const field of fieldsToInspect) {
    if (typeof field !== "string") continue;
    const lower = field.toLowerCase();
    if (SIMULATED_MARKERS.some((marker) => lower.includes(marker))) {
      return true;
    }
  }
  return record.isSimulated === true || record.emulated === true || record.contractTestBridge === true;
}

export function createRealDeviceEvidenceRecord({
  challenge,
  deviceId,
  platform,
  osVersion,
  osBuild,
  deviceModel,
  hardwareSubsystem,
  subsystemEvidenceSource,
  provenanceMode,
  bridgeType,
  keyCapabilities,
  lifecycleVerification,
  offlineOperationVerification,
  recoveryVerification,
  publicKeyPem,
  privateKeyPem,
  observedAt = new Date().toISOString(),
}) {
  if (!challenge || typeof challenge !== "object") {
    throw new Error("challenge is required to create real-device evidence");
  }
  const unsigned = {
    schemaVersion: REAL_DEVICE_EVIDENCE_SCHEMA_VERSION,
    evidenceId: crypto.randomUUID(),
    testRunId: challenge.testRunId,
    challengeId: challenge.challengeId,
    challengeNonce: challenge.challengeNonce,
    deviceId,
    platform,
    osVersion,
    osBuild,
    deviceModel,
    hardwareSubsystem,
    subsystemEvidenceSource,
    provenanceMode,
    bridgeType,
    keyCapabilities: {
      nonExportableKeyCreated: Boolean(keyCapabilities?.nonExportableKeyCreated),
      dekWrappedAndUnwrapped: Boolean(keyCapabilities?.dekWrappedAndUnwrapped),
      hardwareSignedAndVerified: Boolean(keyCapabilities?.hardwareSignedAndVerified),
      keyRotated: Boolean(keyCapabilities?.keyRotated),
      retiredKeyCryptoShredded: Boolean(keyCapabilities?.retiredKeyCryptoShredded),
    },
    lifecycleVerification: {
      registered: Boolean(lifecycleVerification?.registered),
      revokedBlocksWriteAndSync: Boolean(lifecycleVerification?.revokedBlocksWriteAndSync),
      replacedBlocksResurrection: Boolean(lifecycleVerification?.replacedBlocksResurrection),
      restrictedModeEnforced: Boolean(lifecycleVerification?.restrictedModeEnforced),
      lostWipedCryptoShredded: Boolean(lifecycleVerification?.lostWipedCryptoShredded),
    },
    offlineOperationVerification: {
      capturedWhileDisconnected: Boolean(offlineOperationVerification?.capturedWhileDisconnected),
      encryptedAtRest: Boolean(offlineOperationVerification?.encryptedAtRest),
      unacceptedBeforeServerDisposition: Boolean(offlineOperationVerification?.unacceptedBeforeServerDisposition),
      syncedAndReconciledOnReconnect: Boolean(offlineOperationVerification?.syncedAndReconciledOnReconnect),
    },
    recoveryVerification: {
      survivedRestartAndWalReopen: Boolean(recoveryVerification?.survivedRestartAndWalReopen),
      keyAvailablePostRestart: Boolean(recoveryVerification?.keyAvailablePostRestart),
    },
    publicKeyPem,
    observedAt,
  };
  const attestationDigest = computeAttestationDigest(unsigned);
  const signable = Buffer.from(attestationDigest, "utf8");
  const signature = crypto.sign(null, signable, privateKeyPem).toString("base64");
  return Object.freeze({
    ...unsigned,
    attestationDigest,
    signature,
  });
}

export function createRealDeviceEvidenceVerifier({
  now = () => new Date().toISOString(),
} = {}) {
  const consumedChallenges = new Set();

  return Object.freeze({
    verify(record, { expectedChallenge, trustedPublicKeyPem } = {}) {
      if (!record || typeof record !== "object") {
        return Object.freeze({
          classification: DEVICE_EVIDENCE_CLASSIFICATIONS.PENDING_EVIDENCE,
          verified: false,
          reasons: Object.freeze(["missing_evidence_record"]),
        });
      }

      if (record.provenanceMode === "UNAVAILABLE" || record.hardwareAvailable === false) {
        return Object.freeze({
          classification: DEVICE_EVIDENCE_CLASSIFICATIONS.UNAVAILABLE,
          verified: false,
          reasons: Object.freeze(["hardware_keystore_unavailable"]),
        });
      }

      if (containsSimulatedMarker(record)) {
        return Object.freeze({
          classification: DEVICE_EVIDENCE_CLASSIFICATIONS.SIMULATED,
          verified: false,
          reasons: Object.freeze(["simulated_or_contract_bridge_rejected"]),
        });
      }

      const reasons = [];

      if (record.schemaVersion !== REAL_DEVICE_EVIDENCE_SCHEMA_VERSION) {
        reasons.push("invalid_schema_version");
      }
      if (!SUPPORTED_REAL_DEVICE_PLATFORMS.includes(record.platform)) {
        reasons.push("unsupported_platform");
      }
      if (!isNonEmptyString(record.deviceId) || !isNonEmptyString(record.osVersion) || !isNonEmptyString(record.hardwareSubsystem)) {
        reasons.push("missing_device_or_hardware_identity");
      }
      if (!isNonEmptyString(record.subsystemEvidenceSource) || record.subsystemEvidenceSource !== "NATIVE_OS_HARDWARE_SUBSYSTEM") {
        reasons.push("unverified_subsystem_evidence_source");
      }
      if (record.provenanceMode !== "NATIVE_HARDWARE_ATTESTED") {
        reasons.push("invalid_provenance_mode");
      }

      if (!expectedChallenge || typeof expectedChallenge !== "object") {
        reasons.push("missing_expected_challenge");
      } else {
        if (record.challengeId !== expectedChallenge.challengeId || record.challengeNonce !== expectedChallenge.challengeNonce) {
          reasons.push("challenge_nonce_mismatch");
        }
        if (record.deviceId !== expectedChallenge.deviceId) {
          reasons.push("device_identity_mismatch");
        }
        if (record.platform !== expectedChallenge.platform) {
          reasons.push("platform_mismatch");
        }
        if (record.testRunId !== expectedChallenge.testRunId) {
          reasons.push("test_run_id_mismatch");
        }
        const currentMs = Date.parse(now());
        const expiryMs = Date.parse(expectedChallenge.expiresAt);
        const observedMs = Date.parse(record.observedAt);
        if (!Number.isFinite(currentMs) || !Number.isFinite(expiryMs) || currentMs > expiryMs) {
          reasons.push("stale_or_expired_challenge");
        }
        if (!Number.isFinite(observedMs) || observedMs > expiryMs) {
          reasons.push("evidence_observed_after_challenge_expiry");
        }
        if (consumedChallenges.has(expectedChallenge.challengeId)) {
          reasons.push("challenge_replay_detected");
        }
      }

      const keyCaps = record.keyCapabilities ?? {};
      if (
        !keyCaps.nonExportableKeyCreated ||
        !keyCaps.dekWrappedAndUnwrapped ||
        !keyCaps.hardwareSignedAndVerified ||
        !keyCaps.keyRotated ||
        !keyCaps.retiredKeyCryptoShredded
      ) {
        reasons.push("incomplete_native_key_storage_verification");
      }

      const life = record.lifecycleVerification ?? {};
      if (
        !life.registered ||
        !life.revokedBlocksWriteAndSync ||
        !life.replacedBlocksResurrection ||
        !life.restrictedModeEnforced ||
        !life.lostWipedCryptoShredded
      ) {
        reasons.push("incomplete_device_lifecycle_verification");
      }

      const offline = record.offlineOperationVerification ?? {};
      if (
        !offline.capturedWhileDisconnected ||
        !offline.encryptedAtRest ||
        !offline.unacceptedBeforeServerDisposition ||
        !offline.syncedAndReconciledOnReconnect
      ) {
        reasons.push("incomplete_offline_operation_verification");
      }

      const recovery = record.recoveryVerification ?? {};
      if (!recovery.survivedRestartAndWalReopen || !recovery.keyAvailablePostRestart) {
        reasons.push("incomplete_recovery_verification");
      }

      const expectedDigest = computeAttestationDigest(record);
      if (record.attestationDigest !== expectedDigest) {
        reasons.push("attestation_digest_mismatch");
      }

      const verifyKey = trustedPublicKeyPem ?? record.publicKeyPem;
      if (!isNonEmptyString(verifyKey) || !isNonEmptyString(record.signature)) {
        reasons.push("missing_cryptographic_signature");
      } else {
        try {
          const validSig = crypto.verify(
            null,
            Buffer.from(expectedDigest, "utf8"),
            verifyKey,
            Buffer.from(record.signature, "base64")
          );
          if (!validSig) {
            reasons.push("invalid_cryptographic_signature");
          }
        } catch {
          reasons.push("malformed_cryptographic_signature");
        }
      }

      if (reasons.length > 0) {
        return Object.freeze({
          classification: DEVICE_EVIDENCE_CLASSIFICATIONS.PENDING_EVIDENCE,
          verified: false,
          reasons: Object.freeze(reasons),
        });
      }

      consumedChallenges.add(expectedChallenge.challengeId);
      return Object.freeze({
        classification: DEVICE_EVIDENCE_CLASSIFICATIONS.VERIFIED_REAL_DEVICE,
        verified: true,
        reasons: Object.freeze([]),
        deviceId: record.deviceId,
        platform: record.platform,
        testRunId: record.testRunId,
        attestationDigest: record.attestationDigest,
      });
    },
  });
}
