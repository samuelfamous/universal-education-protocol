import { generateKeyPairSync, randomBytes, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";

export const DEVICE_TRUST_STATE = Object.freeze({
  PROVISIONED: "PROVISIONED",
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  REVOKED: "REVOKED",
  REPLACED: "REPLACED",
  LOST_WIPED: "LOST_WIPED"
});

function requireNonEmpty(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

/**
 * Manages device-bound cryptographic identity (Ed25519), Data Encryption Keys (DEKs),
 * rotation, revocation, replacement handoff, and lost-device crypto-shredding.
 */
export function createDeviceTrustManager({
  tenant_id,
  institution_id,
  device_id,
  initial_dek_id = "dek-v1",
  initial_dek = randomBytes(32),
  initial_signing_key_id = "dev-sig-v1",
  initial_signing_keypair = generateKeyPairSync("ed25519")
}) {
  const tenantId = requireNonEmpty(tenant_id, "tenant_id");
  const institutionId = requireNonEmpty(institution_id, "institution_id");
  const deviceId = requireNonEmpty(device_id, "device_id");

  if (!Buffer.isBuffer(initial_dek) || initial_dek.length !== 32) {
    throw new TypeError("initial_dek must be a 32-byte Buffer.");
  }

  let trustState = DEVICE_TRUST_STATE.ACTIVE;
  let statusReason = "Provisioned and active";
  let replacedByDeviceId = null;
  let activeDekId = requireNonEmpty(initial_dek_id, "initial_dek_id");
  let activeSigningKeyId = requireNonEmpty(initial_signing_key_id, "initial_signing_key_id");

  // Historical DEKs retained for decrypting older local rows until explicitly crypto-shredded
  const dekRing = new Map([[activeDekId, Buffer.from(initial_dek)]]);
  const signingKeys = new Map([
    [
      activeSigningKeyId,
      {
        key_id: activeSigningKeyId,
        privateKey: initial_signing_keypair.privateKey,
        publicKey: initial_signing_keypair.publicKey,
        revoked: false
      }
    ]
  ]);
  const auditTrail = [];

  function recordEvent(type, detail, occurredAt = new Date().toISOString()) {
    auditTrail.push(
      Object.freeze({
        event_type: type,
        tenant_id: tenantId,
        institution_id: institutionId,
        device_id: deviceId,
        trust_state: trustState,
        detail,
        occurred_at: occurredAt
      })
    );
  }

  recordEvent("DEVICE_PROVISIONED", `Active with DEK=${activeDekId}, signingKey=${activeSigningKeyId}`);

  function assertOperational(operation = "device operation") {
    if (trustState !== DEVICE_TRUST_STATE.ACTIVE) {
      throw new Error(
        `Device ${deviceId} is in state ${trustState} (${statusReason}); ${operation} blocked.`
      );
    }
  }

  function getActiveEncryptionKey() {
    assertOperational("local encryption");
    const dek = dekRing.get(activeDekId);
    if (!dek) {
      throw new Error(`Active DEK ${activeDekId} is unavailable.`);
    }
    return Object.freeze({
      key_id: activeDekId,
      dek: Buffer.from(dek)
    });
  }

  function resolveDekByKeyId(keyId) {
    if (trustState === DEVICE_TRUST_STATE.LOST_WIPED) {
      return null;
    }
    const dek = dekRing.get(keyId);
    return dek ? Buffer.from(dek) : null;
  }

  function signDeviceAssertion(payloadBuffer) {
    assertOperational("device assertion signing");
    const entry = signingKeys.get(activeSigningKeyId);
    if (!entry || entry.revoked) {
      throw new Error(`Active device signing key ${activeSigningKeyId} is revoked.`);
    }
    const sig = cryptoSign(null, payloadBuffer, entry.privateKey).toString("base64url");
    return Object.freeze({
      device_id: deviceId,
      key_id: activeSigningKeyId,
      signature: sig
    });
  }

  function verifyDeviceAssertion(payloadBuffer, { key_id, signature }) {
    const entry = signingKeys.get(key_id);
    if (!entry || entry.revoked) {
      return false;
    }
    try {
      return cryptoVerify(
        null,
        payloadBuffer,
        entry.publicKey,
        Buffer.from(signature, "base64url")
      );
    } catch {
      return false;
    }
  }

  function rotateKeys({
    new_dek_id,
    new_dek = randomBytes(32),
    new_signing_key_id,
    new_signing_keypair = generateKeyPairSync("ed25519"),
    occurred_at = new Date().toISOString()
  }) {
    assertOperational("key rotation");
    const nextDekId = requireNonEmpty(new_dek_id, "new_dek_id");
    const nextSigId = requireNonEmpty(new_signing_key_id, "new_signing_key_id");
    if (dekRing.has(nextDekId)) {
      throw new Error(`DEK ID ${nextDekId} already exists.`);
    }
    if (signingKeys.has(nextSigId)) {
      throw new Error(`Signing key ID ${nextSigId} already exists.`);
    }
    if (!Buffer.isBuffer(new_dek) || new_dek.length !== 32) {
      throw new TypeError("new_dek must be a 32-byte Buffer.");
    }

    dekRing.set(nextDekId, Buffer.from(new_dek));
    activeDekId = nextDekId;

    signingKeys.set(nextSigId, {
      key_id: nextSigId,
      privateKey: new_signing_keypair.privateKey,
      publicKey: new_signing_keypair.publicKey,
      revoked: false
    });
    activeSigningKeyId = nextSigId;

    recordEvent("DEVICE_KEYS_ROTATED", `Rotated to DEK=${nextDekId}, signingKey=${nextSigId}`, occurred_at);
  }

  function revokeDevice({ reason = "Device trust revoked by institution", occurred_at = new Date().toISOString() } = {}) {
    trustState = DEVICE_TRUST_STATE.REVOKED;
    statusReason = requireNonEmpty(reason, "reason");
    for (const entry of signingKeys.values()) {
      entry.revoked = true;
    }
    recordEvent("DEVICE_REVOKED", statusReason, occurred_at);
  }

  function replaceDevice({
    replacement_device_id,
    reason = "Replaced by new institutional device",
    occurred_at = new Date().toISOString()
  }) {
    const nextDevice = requireNonEmpty(replacement_device_id, "replacement_device_id");
    if (nextDevice === deviceId) {
      throw new TypeError("replacement_device_id must differ from current device_id.");
    }
    trustState = DEVICE_TRUST_STATE.REPLACED;
    replacedByDeviceId = nextDevice;
    statusReason = requireNonEmpty(reason, "reason");
    for (const entry of signingKeys.values()) {
      entry.revoked = true;
    }
    recordEvent("DEVICE_REPLACED", `Replaced by ${nextDevice}: ${statusReason}`, occurred_at);
  }

  function declareLostAndCryptoShred({
    reason = "Device reported lost or stolen; DEKs zeroized",
    occurred_at = new Date().toISOString()
  } = {}) {
    trustState = DEVICE_TRUST_STATE.LOST_WIPED;
    statusReason = requireNonEmpty(reason, "reason");
    for (const dek of dekRing.values()) {
      dek.fill(0);
    }
    dekRing.clear();
    for (const entry of signingKeys.values()) {
      entry.revoked = true;
    }
    recordEvent("DEVICE_LOST_CRYPTO_SHREDDED", statusReason, occurred_at);
  }

  function getStatus() {
    return Object.freeze({
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId,
      trust_state: trustState,
      status_reason: statusReason,
      replaced_by_device_id: replacedByDeviceId,
      active_dek_id: activeDekId,
      active_signing_key_id: activeSigningKeyId,
      retained_dek_count: dekRing.size
    });
  }

  return Object.freeze({
    assertOperational,
    getActiveEncryptionKey,
    resolveDekByKeyId,
    signDeviceAssertion,
    verifyDeviceAssertion,
    rotateKeys,
    revokeDevice,
    replaceDevice,
    declareLostAndCryptoShred,
    getStatus,
    getAuditTrail: () => Object.freeze([...auditTrail])
  });
}


export const DEVICE_TRUST_CAPABILITY = Object.freeze({
  READ: "read",
  WRITE: "write",
  SYNC: "sync",
  RETAIN: "retain"
});

export function evaluateDeviceTrustCapability({ trustState, capability }) {
  const state = typeof trustState === "string" ? trustState : "";
  const cap = typeof capability === "string" ? capability : "";
  if (!Object.values(DEVICE_TRUST_CAPABILITY).includes(cap)) {
    return Object.freeze({
      allowed: false,
      cryptoShredded: state === DEVICE_TRUST_STATE.LOST_WIPED,
      reason: "Unknown device trust capability requested."
    });
  }
  if (state === DEVICE_TRUST_STATE.ACTIVE || state === DEVICE_TRUST_STATE.RESTRICTED) {
    return Object.freeze({
      allowed: true,
      cryptoShredded: false,
      reason: null
    });
  }
  if (state === DEVICE_TRUST_STATE.REVOKED || state === DEVICE_TRUST_STATE.REPLACED) {
    const allowed = cap === DEVICE_TRUST_CAPABILITY.READ || cap === DEVICE_TRUST_CAPABILITY.RETAIN;
    return Object.freeze({
      allowed,
      cryptoShredded: false,
      reason: allowed
        ? null
        : `Device in ${state} state cannot perform ${cap} operations.`
    });
  }
  if (state === DEVICE_TRUST_STATE.LOST_WIPED) {
    const allowed = cap === DEVICE_TRUST_CAPABILITY.RETAIN;
    return Object.freeze({
      allowed,
      cryptoShredded: true,
      reason: allowed
        ? null
        : `Device in ${state} state is crypto-shredded and cannot perform ${cap} operations.`
    });
  }
  return Object.freeze({
    allowed: false,
    cryptoShredded: false,
    reason: "Device trust state is unrecognized or untrusted."
  });
}

export function assertDeviceTrustCapability({ trustState, capability }) {
  const decision = evaluateDeviceTrustCapability({ trustState, capability });
  if (!decision.allowed) {
    throw new Error(decision.reason || "Device trust capability denied.");
  }
  return decision;
}
