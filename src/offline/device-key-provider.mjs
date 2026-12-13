import {
  createCipheriv,
  createDecipheriv,
  generateKeyPairSync,
  randomBytes,
  sign as cryptoSign,
  verify as cryptoVerify
} from "node:crypto";

export const KEY_PROTECTION_LEVEL = Object.freeze({
  HARDWARE_BACKED: "hardware_backed",
  OS_KEYCHAIN: "os_keychain",
  EPHEMERAL_TEST_MEMORY: "ephemeral_test_memory",
  UNAVAILABLE: "unavailable"
});

export const DEVICE_KEY_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
  ROTATED_DECRYPT_ONLY: "ROTATED_DECRYPT_ONLY",
  RETIRED: "RETIRED",
  COMPROMISED_REVOKED: "COMPROMISED_REVOKED"
});

const REQUIRED_PROVIDER_METHODS = Object.freeze([
  "getCapabilities",
  "provisionKey",
  "rotateKey",
  "retireKey",
  "getKeyStatus",
  "wrapDataKey",
  "unwrapDataKey",
  "signWithDeviceKey",
  "verifyWithDeviceKey"
]);

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

/**
 * Validates that a concrete platform adapter satisfies the DeviceKeyProvider contract
 * without exposing raw private keys or falling back to insecure file-based secrets.
 */
export function assertDeviceKeyProvider(
  provider,
  { allowEphemeralTestProvider = false, requireHardwareBacked = false } = {}
) {
  if (!provider || typeof provider !== "object") {
    throw new TypeError("A DeviceKeyProvider instance is required.");
  }
  for (const method of REQUIRED_PROVIDER_METHODS) {
    if (typeof provider[method] !== "function") {
      throw new TypeError(`DeviceKeyProvider is missing required method: ${method}()`);
    }
  }

  const caps = provider.getCapabilities();
  if (!caps || typeof caps !== "object") {
    throw new TypeError("DeviceKeyProvider.getCapabilities() must return a capability descriptor.");
  }

  const providerId = requireNonEmpty(caps.provider_id, "capabilities.provider_id");
  const runtimePlatform = requireNonEmpty(caps.runtime_platform, "capabilities.runtime_platform");

  if (!Object.values(KEY_PROTECTION_LEVEL).includes(caps.protection_level)) {
    throw new TypeError(`Unsupported key protection_level: ${String(caps.protection_level)}`);
  }

  if (caps.exportable_private_keys !== false) {
    throw new Error(
      `DeviceKeyProvider (${providerId}) violates non-exportable private key invariant.`
    );
  }

  if (caps.protection_level === KEY_PROTECTION_LEVEL.UNAVAILABLE) {
    throw new Error(
      `DeviceKeyProvider (${providerId} on ${runtimePlatform}) reports protection_level=unavailable; failing closed.`
    );
  }

  if (caps.protection_level === KEY_PROTECTION_LEVEL.EPHEMERAL_TEST_MEMORY && !allowEphemeralTestProvider) {
    throw new Error(
      `Ephemeral test DeviceKeyProvider (${providerId}) is forbidden outside test environments.`
    );
  }

  if (requireHardwareBacked && caps.hardware_backed !== true) {
    throw new Error(
      `DeviceKeyProvider (${providerId} on ${runtimePlatform}) is not hardware-backed.`
    );
  }

  return provider;
}

/**
 * Fail-closed provider used when the host runtime lacks a supported platform-backed
 * keystore or Secure Enclave/TPM adapter. Never falls back to plaintext key files.
 */
export function createUnavailableDeviceKeyProvider({
  runtime_platform = process.platform,
  reason = "No platform-backed key storage adapter configured for this runtime."
} = {}) {
  const platform = requireNonEmpty(runtime_platform, "runtime_platform");
  const failReason = requireNonEmpty(reason, "reason");

  const failClosed = (op) => () => {
    throw new Error(`DeviceKeyProvider unavailable (${platform}): cannot execute ${op} — ${failReason}`);
  };

  return Object.freeze({
    getCapabilities: () =>
      Object.freeze({
        provider_id: "unavailable-fail-closed-provider",
        runtime_platform: platform,
        protection_level: KEY_PROTECTION_LEVEL.UNAVAILABLE,
        hardware_backed: false,
        exportable_private_keys: false,
        supported_algorithms: Object.freeze([]),
        unavailable_reason: failReason
      }),
    provisionKey: failClosed("provisionKey"),
    rotateKey: failClosed("rotateKey"),
    retireKey: failClosed("retireKey"),
    getKeyStatus: failClosed("getKeyStatus"),
    wrapDataKey: failClosed("wrapDataKey"),
    unwrapDataKey: failClosed("unwrapDataKey"),
    signWithDeviceKey: failClosed("signWithDeviceKey"),
    verifyWithDeviceKey: failClosed("verifyWithDeviceKey")
  });
}

/**
 * Explicit in-memory test provider implementing the full DeviceKeyProvider contract
 * for deterministic unit/integration tests. Marked ephemeral_test_memory so
 * assertDeviceKeyProvider rejects it unless allowEphemeralTestProvider: true is passed.
 */
export function createEphemeralTestDeviceKeyProvider({
  tenant_id,
  institution_id,
  device_id,
  nowFn = () => new Date().toISOString()
}) {
  const tenantId = requireNonEmpty(tenant_id, "tenant_id");
  const institutionId = requireNonEmpty(institution_id, "institution_id");
  const deviceId = requireNonEmpty(device_id, "device_id");

  const keys = new Map();
  let activeKeyId = null;

  function buildScopeAad(keyId, purpose) {
    return Buffer.from(
      JSON.stringify({
        v: 1,
        purpose,
        tenant_id: tenantId,
        institution_id: institutionId,
        device_id: deviceId,
        key_id: keyId
      }),
      "utf8"
    );
  }

  function provisionKey({ key_id, purpose = "device_master_protection" } = {}) {
    const id = requireNonEmpty(key_id, "key_id");
    if (keys.has(id)) {
      throw new Error(`Device key ${id} already exists.`);
    }
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const wrappingSecret = randomBytes(32);
    const createdAt = nowFn();

    const record = {
      key_id: id,
      purpose: requireNonEmpty(purpose, "purpose"),
      version: keys.size + 1,
      status: DEVICE_KEY_STATUS.ACTIVE,
      created_at: createdAt,
      updated_at: createdAt,
      wrappingSecret,
      privateKey,
      publicKey
    };
    keys.set(id, record);
    activeKeyId = id;

    return Object.freeze({
      key_id: record.key_id,
      version: record.version,
      status: record.status,
      created_at: record.created_at
    });
  }

  function rotateKey({ new_key_id, retire_previous = false } = {}) {
    const nextId = requireNonEmpty(new_key_id, "new_key_id");
    const previousId = activeKeyId;
    const provisioned = provisionKey({ key_id: nextId });

    if (previousId && keys.has(previousId)) {
      const prev = keys.get(previousId);
      if (prev.status === DEVICE_KEY_STATUS.ACTIVE) {
        prev.status = retire_previous
          ? DEVICE_KEY_STATUS.RETIRED
          : DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY;
        prev.updated_at = nowFn();
        if (retire_previous) {
          prev.wrappingSecret.fill(0);
        }
      }
    }
    return provisioned;
  }

  function retireKey({ key_id, compromised = false } = {}) {
    const id = requireNonEmpty(key_id, "key_id");
    const entry = keys.get(id);
    if (!entry) {
      throw new Error(`Unknown device key: ${id}`);
    }
    entry.status = compromised
      ? DEVICE_KEY_STATUS.COMPROMISED_REVOKED
      : DEVICE_KEY_STATUS.RETIRED;
    entry.updated_at = nowFn();
    entry.wrappingSecret.fill(0);
    if (activeKeyId === id) {
      activeKeyId = null;
    }
    return getKeyStatus(id);
  }

  function getKeyStatus(keyId) {
    const id = requireNonEmpty(keyId, "keyId");
    const entry = keys.get(id);
    if (!entry) {
      return null;
    }
    return Object.freeze({
      key_id: entry.key_id,
      purpose: entry.purpose,
      version: entry.version,
      status: entry.status,
      is_active: activeKeyId === entry.key_id && entry.status === DEVICE_KEY_STATUS.ACTIVE,
      created_at: entry.created_at,
      updated_at: entry.updated_at
    });
  }

  function wrapDataKey({ key_id = activeKeyId, plaintext_dek } = {}) {
    const id = requireNonEmpty(key_id, "key_id");
    const entry = keys.get(id);
    if (!entry || entry.status !== DEVICE_KEY_STATUS.ACTIVE || activeKeyId !== id) {
      throw new Error(`Device key ${id} is not ACTIVE and cannot wrap new data keys.`);
    }
    if (!Buffer.isBuffer(plaintext_dek) || plaintext_dek.length !== 32) {
      throw new TypeError("plaintext_dek must be a 32-byte Buffer.");
    }

    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", entry.wrappingSecret, iv);
    cipher.setAAD(buildScopeAad(id, "wrap_dek"));
    const ct = Buffer.concat([cipher.update(plaintext_dek), cipher.final()]);
    const tag = cipher.getAuthTag();

    return Object.freeze({
      wrapping_key_id: id,
      algorithm: "aes-256-gcm-kw",
      iv: iv.toString("base64url"),
      tag: tag.toString("base64url"),
      wrapped_dek: ct.toString("base64url")
    });
  }

  function unwrapDataKey(wrappedBundle) {
    if (!wrappedBundle || typeof wrappedBundle !== "object") {
      throw new TypeError("wrappedBundle must be an object.");
    }
    const id = requireNonEmpty(wrappedBundle.wrapping_key_id, "wrapping_key_id");
    const entry = keys.get(id);
    if (!entry) {
      throw new Error(`Unknown wrapping_key_id: ${id}`);
    }
    if (
      entry.status !== DEVICE_KEY_STATUS.ACTIVE &&
      entry.status !== DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY
    ) {
      throw new Error(`Device key ${id} is ${entry.status} and cannot unwrap data keys.`);
    }

    const iv = Buffer.from(requireNonEmpty(wrappedBundle.iv, "iv"), "base64url");
    const tag = Buffer.from(requireNonEmpty(wrappedBundle.tag, "tag"), "base64url");
    const ct = Buffer.from(requireNonEmpty(wrappedBundle.wrapped_dek, "wrapped_dek"), "base64url");

    const decipher = createDecipheriv("aes-256-gcm", entry.wrappingSecret, iv);
    decipher.setAAD(buildScopeAad(id, "wrap_dek"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  }

  function signWithDeviceKey({ key_id = activeKeyId, payload } = {}) {
    const id = requireNonEmpty(key_id, "key_id");
    const entry = keys.get(id);
    if (!entry || entry.status !== DEVICE_KEY_STATUS.ACTIVE || activeKeyId !== id) {
      throw new Error(`Device key ${id} is not ACTIVE and cannot sign assertions.`);
    }
    const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ""), "utf8");
    const sig = cryptoSign(null, data, entry.privateKey).toString("base64url");
    return Object.freeze({
      key_id: id,
      algorithm: "Ed25519",
      signature: sig
    });
  }

  function verifyWithDeviceKey({ key_id, payload, signature } = {}) {
    const id = requireNonEmpty(key_id, "key_id");
    const entry = keys.get(id);
    if (
      !entry ||
      entry.status === DEVICE_KEY_STATUS.COMPROMISED_REVOKED ||
      entry.status === DEVICE_KEY_STATUS.RETIRED
    ) {
      return false;
    }
    const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ""), "utf8");
    try {
      return cryptoVerify(null, data, entry.publicKey, Buffer.from(signature, "base64url"));
    } catch {
      return false;
    }
  }

  return Object.freeze({
    getCapabilities: () =>
      Object.freeze({
        provider_id: "ephemeral-test-memory-provider",
        runtime_platform: "node-test-memory",
        protection_level: KEY_PROTECTION_LEVEL.EPHEMERAL_TEST_MEMORY,
        hardware_backed: false,
        exportable_private_keys: false,
        supported_algorithms: Object.freeze(["Ed25519", "aes-256-gcm-kw"])
      }),
    provisionKey,
    rotateKey,
    retireKey,
    getKeyStatus,
    wrapDataKey,
    unwrapDataKey,
    signWithDeviceKey,
    verifyWithDeviceKey
  });
}
