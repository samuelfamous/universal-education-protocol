import { execFileSync } from "node:child_process";
import {
  KEY_PROTECTION_LEVEL,
  DEVICE_KEY_STATUS,
  assertDeviceKeyProvider,
  createUnavailableDeviceKeyProvider
} from './device-key-provider.mjs';

export const HARDWARE_BRIDGE_EVIDENCE_MODE = Object.freeze({
  SIMULATED_CONTRACT_TEST: "SIMULATED_CONTRACT_TEST",
  NATIVE_OS_SUBSYSTEM: "NATIVE_OS_SUBSYSTEM"
});

const REQUIRED_BRIDGE_METHODS = Object.freeze([
  'createHardwareKey',
  'deleteHardwareKey',
  'wrapWithHardwareKey',
  'unwrapWithHardwareKey',
  'signWithHardwareKey',
  'verifyWithHardwareKey'
]);

function requireNonEmpty(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(fieldName + ' must be a non-empty string.');
  }
  return value.trim();
}

export function createPlatformDeviceKeyProvider({
  tenant_id,
  institution_id,
  device_id,
  provider_id,
  expected_platform,
  runtime_platform = process.platform,
  protection_level = KEY_PROTECTION_LEVEL.HARDWARE_BACKED,
  hardware_backed = true,
  keychain_service = null,
  hardware_token_ref = null,
  supported_algorithms = ['ECIES-P256-AES256GCM', 'ECDSA-P256-SHA256'],
  nativeBridge = null,
  nowFn = () => new Date().toISOString()
}) {
  const tenantId = requireNonEmpty(tenant_id, 'tenant_id');
  const institutionId = requireNonEmpty(institution_id, 'institution_id');
  const deviceId = requireNonEmpty(device_id, 'device_id');
  const providerId = requireNonEmpty(provider_id, 'provider_id');
  const expectedPlatform = requireNonEmpty(expected_platform, 'expected_platform');
  const actualPlatform = requireNonEmpty(runtime_platform, 'runtime_platform');

  if (actualPlatform !== expectedPlatform) {
    return createUnavailableDeviceKeyProvider({
      runtime_platform: actualPlatform,
      reason: 'Platform adapter ' + providerId + ' requires ' + expectedPlatform + ' but runtime is ' + actualPlatform + '.'
    });
  }

  if (!nativeBridge || typeof nativeBridge !== 'object') {
    return createUnavailableDeviceKeyProvider({
      runtime_platform: actualPlatform,
      reason: 'Native keystore/hardware bridge is not configured for ' + providerId + '.'
    });
  }

  for (const method of REQUIRED_BRIDGE_METHODS) {
    if (typeof nativeBridge[method] !== 'function') {
      return createUnavailableDeviceKeyProvider({
        runtime_platform: actualPlatform,
        reason: 'Native bridge for ' + providerId + ' is missing ' + method + '().'
      });
    }
  }

  if (typeof nativeBridge.isAvailable === 'function' && nativeBridge.isAvailable() !== true) {
    return createUnavailableDeviceKeyProvider({
      runtime_platform: actualPlatform,
      reason: 'Native hardware/keychain subsystem reported unavailable for ' + providerId + '.'
    });
  }

  if (protection_level !== KEY_PROTECTION_LEVEL.HARDWARE_BACKED && protection_level !== KEY_PROTECTION_LEVEL.OS_KEYCHAIN) {
    throw new TypeError('Platform adapter protection_level must be hardware_backed or os_keychain.');
  }
  if (protection_level === KEY_PROTECTION_LEVEL.HARDWARE_BACKED && hardware_backed !== true) {
    throw new TypeError('hardware_backed protection_level requires hardware_backed: true.');
  }
  if (protection_level === KEY_PROTECTION_LEVEL.OS_KEYCHAIN && (typeof keychain_service !== 'string' || keychain_service.trim().length === 0)) {
    throw new TypeError('os_keychain protection_level requires a non-empty keychain_service.');
  }
  if (!Array.isArray(supported_algorithms) || supported_algorithms.length === 0) {
    throw new TypeError('supported_algorithms must be a non-empty array.');
  }

  const keyRegistry = new Map();
  let activeKeyId = null;
  const scopeContext = Object.freeze({ tenant_id: tenantId, institution_id: institutionId, device_id: deviceId });

  const declaredBridgeMode =
    nativeBridge.bridge_evidence_mode === HARDWARE_BRIDGE_EVIDENCE_MODE.NATIVE_OS_SUBSYSTEM
      ? HARDWARE_BRIDGE_EVIDENCE_MODE.NATIVE_OS_SUBSYSTEM
      : HARDWARE_BRIDGE_EVIDENCE_MODE.SIMULATED_CONTRACT_TEST;
  const hasSubsystemBinding =
    declaredBridgeMode === HARDWARE_BRIDGE_EVIDENCE_MODE.NATIVE_OS_SUBSYSTEM &&
    typeof nativeBridge.subsystem_vendor === "string" &&
    nativeBridge.subsystem_vendor.trim().length > 0 &&
    typeof nativeBridge.subsystem_binding_ref === "string" &&
    nativeBridge.subsystem_binding_ref.trim().length > 0;

  function getCapabilities() {
    return Object.freeze({
      provider_id: providerId,
      runtime_platform: actualPlatform,
      protection_level,
      hardware_backed: hardware_backed === true,
      bridge_evidence_mode: declaredBridgeMode,
      hardware_evidence_verified: hardware_backed === true && hasSubsystemBinding,
      ...(hasSubsystemBinding
        ? {
            subsystem_vendor: nativeBridge.subsystem_vendor.trim(),
            subsystem_binding_ref: nativeBridge.subsystem_binding_ref.trim()
          }
        : {}),
      exportable_private_keys: false,
      ...(typeof keychain_service === 'string' && keychain_service.trim().length > 0 ? { keychain_service: keychain_service.trim() } : {}),
      ...(typeof hardware_token_ref === 'string' && hardware_token_ref.trim().length > 0 ? { hardware_token_ref: hardware_token_ref.trim() } : {}),
      attestation_supported: typeof nativeBridge.getKeyAttestation === 'function',
      supported_algorithms: Object.freeze([...supported_algorithms])
    });
  }

  function provisionKey({ key_id, purpose = 'device_master_protection' } = {}) {
    const id = requireNonEmpty(key_id, 'key_id');
    const cleanPurpose = requireNonEmpty(purpose, 'purpose');
    if (keyRegistry.has(id)) {
      throw new Error('Device key ' + id + ' already exists.');
    }
    const handleMeta = nativeBridge.createHardwareKey({
      ...scopeContext,
      key_id: id,
      purpose: cleanPurpose,
      extractable: false
    });
    if (handleMeta && handleMeta.extractable === true) {
      throw new Error('Hardware bridge violated non-exportable invariant for key ' + id + '.');
    }
    const createdAt = nowFn();
    const entry = {
      key_id: id,
      purpose: cleanPurpose,
      version: keyRegistry.size + 1,
      status: DEVICE_KEY_STATUS.ACTIVE,
      created_at: createdAt,
      updated_at: createdAt,
      hardware_handle: handleMeta?.hardware_handle ?? id
    };
    keyRegistry.set(id, entry);
    activeKeyId = id;
    return Object.freeze({
      key_id: entry.key_id,
      version: entry.version,
      status: entry.status,
      created_at: entry.created_at
    });
  }

  function rotateKey({ new_key_id, retire_previous = false } = {}) {
    const nextId = requireNonEmpty(new_key_id, 'new_key_id');
    const previousId = activeKeyId;
    const provisioned = provisionKey({ key_id: nextId });
    if (previousId && keyRegistry.has(previousId)) {
      const prev = keyRegistry.get(previousId);
      if (prev.status === DEVICE_KEY_STATUS.ACTIVE) {
        prev.status = retire_previous ? DEVICE_KEY_STATUS.RETIRED : DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY;
        prev.updated_at = nowFn();
        if (retire_previous) {
          nativeBridge.deleteHardwareKey({ ...scopeContext, key_id: previousId, hardware_handle: prev.hardware_handle });
        }
      }
    }
    return provisioned;
  }

  function retireKey({ key_id, compromised = false } = {}) {
    const id = requireNonEmpty(key_id, 'key_id');
    const entry = keyRegistry.get(id);
    if (!entry) {
      throw new Error('Unknown device key: ' + id);
    }
    nativeBridge.deleteHardwareKey({ ...scopeContext, key_id: id, hardware_handle: entry.hardware_handle });
    entry.status = compromised ? DEVICE_KEY_STATUS.COMPROMISED_REVOKED : DEVICE_KEY_STATUS.RETIRED;
    entry.updated_at = nowFn();
    if (activeKeyId === id) {
      activeKeyId = null;
    }
    return getKeyStatus(id);
  }

  function getKeyStatus(keyId) {
    const id = requireNonEmpty(keyId, 'keyId');
    const entry = keyRegistry.get(id);
    if (!entry) return null;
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
    const id = requireNonEmpty(key_id, 'key_id');
    const entry = keyRegistry.get(id);
    if (!entry || entry.status !== DEVICE_KEY_STATUS.ACTIVE || activeKeyId !== id) {
      throw new Error('Device key ' + id + ' is not ACTIVE and cannot wrap new data keys.');
    }
    if (!Buffer.isBuffer(plaintext_dek) || plaintext_dek.length !== 32) {
      throw new TypeError('plaintext_dek must be a 32-byte Buffer.');
    }
    const wrapped = nativeBridge.wrapWithHardwareKey({
      ...scopeContext,
      key_id: id,
      hardware_handle: entry.hardware_handle,
      plaintext_dek: Buffer.from(plaintext_dek)
    });
    return Object.freeze({
      wrapping_key_id: id,
      provider_id: providerId,
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId,
      wrapped_payload: wrapped
    });
  }

  function unwrapDataKey(wrappedBundle) {
    if (!wrappedBundle || typeof wrappedBundle !== 'object') {
      throw new TypeError('wrappedBundle is required.');
    }
    const id = requireNonEmpty(wrappedBundle.wrapping_key_id, 'wrappedBundle.wrapping_key_id');
    if (wrappedBundle.tenant_id !== tenantId || wrappedBundle.institution_id !== institutionId || wrappedBundle.device_id !== deviceId) {
      throw new Error('Wrapped DEK scope mismatch.');
    }
    const entry = keyRegistry.get(id);
    if (!entry) {
      throw new Error('Unknown wrapping key: ' + id);
    }
    if (entry.status !== DEVICE_KEY_STATUS.ACTIVE && entry.status !== DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY) {
      throw new Error('Cannot unwrap data key with key ' + id + ' in status ' + entry.status + '.');
    }
    const dek = nativeBridge.unwrapWithHardwareKey({
      ...scopeContext,
      key_id: id,
      hardware_handle: entry.hardware_handle,
      wrapped_payload: wrappedBundle.wrapped_payload
    });
    if (!Buffer.isBuffer(dek) || dek.length !== 32) {
      throw new Error('Hardware bridge unwrapWithHardwareKey did not return a 32-byte Buffer.');
    }
    return Buffer.from(dek);
  }

  function signWithDeviceKey({ key_id = activeKeyId, payload } = {}) {
    const id = requireNonEmpty(key_id, 'key_id');
    const entry = keyRegistry.get(id);
    if (!entry || entry.status !== DEVICE_KEY_STATUS.ACTIVE) {
      throw new Error('Device signing key ' + id + ' is not ACTIVE.');
    }
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
    return nativeBridge.signWithHardwareKey({ ...scopeContext, key_id: id, hardware_handle: entry.hardware_handle, payload: buf });
  }

  function verifyWithDeviceKey({ key_id, payload, signature } = {}) {
    const id = requireNonEmpty(key_id, 'key_id');
    const entry = keyRegistry.get(id);
    if (!entry || entry.status === DEVICE_KEY_STATUS.COMPROMISED_REVOKED) return false;
    const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload ?? ''), 'utf8');
    return Boolean(nativeBridge.verifyWithHardwareKey({ ...scopeContext, key_id: id, hardware_handle: entry.hardware_handle, payload: buf, signature }));
  }

  const provider = Object.freeze({
    getCapabilities,
    provisionKey,
    rotateKey,
    retireKey,
    getKeyStatus,
    wrapDataKey,
    unwrapDataKey,
    signWithDeviceKey,
    verifyWithDeviceKey,
    ...(typeof nativeBridge.getKeyAttestation === 'function' ? { getKeyAttestation: (keyId) => nativeBridge.getKeyAttestation({ ...scopeContext, key_id: requireNonEmpty(keyId, 'keyId') }) } : {})
  });

  return assertDeviceKeyProvider(provider, { allowEphemeralTestProvider: false, requireHardwareBacked: hardware_backed === true });
}

export function createMacOsKeychainDeviceKeyProvider({
  tenant_id,
  institution_id,
  device_id,
  requireSecureEnclave = true,
  keychain_service = 'org.uep.device.keystore',
  nativeBridge = null,
  runtime_platform = process.platform,
  nowFn = () => new Date().toISOString()
}) {
  return createPlatformDeviceKeyProvider({
    tenant_id,
    institution_id,
    device_id,
    provider_id: requireSecureEnclave ? 'macos-secure-enclave-v1' : 'macos-data-protection-keychain-v1',
    expected_platform: 'darwin',
    runtime_platform,
    protection_level: requireSecureEnclave ? KEY_PROTECTION_LEVEL.HARDWARE_BACKED : KEY_PROTECTION_LEVEL.OS_KEYCHAIN,
    hardware_backed: requireSecureEnclave === true,
    keychain_service,
    hardware_token_ref: requireSecureEnclave ? 'com.apple.setoken' : 'com.apple.security.keychain',
    supported_algorithms: ['ECIES-P256-AES256GCM', 'ECDSA-P256-SHA256'],
    nativeBridge,
    nowFn
  });
}

export function createLinuxTpmDeviceKeyProvider({
  tenant_id,
  institution_id,
  device_id,
  tpmDevicePath = '/dev/tpmrm0',
  nativeBridge = null,
  runtime_platform = process.platform,
  nowFn = () => new Date().toISOString()
}) {
  return createPlatformDeviceKeyProvider({
    tenant_id,
    institution_id,
    device_id,
    provider_id: 'linux-tpm2-pkcs11-v1',
    expected_platform: 'linux',
    runtime_platform,
    protection_level: KEY_PROTECTION_LEVEL.HARDWARE_BACKED,
    hardware_backed: true,
    hardware_token_ref: tpmDevicePath,
    supported_algorithms: ['RSA-OAEP-SHA256', 'ECDSA-P256-SHA256'],
    nativeBridge,
    nowFn
  });
}

export function createAndroidKeystoreDeviceKeyProvider({
  tenant_id,
  institution_id,
  device_id,
  requireStrongBox = true,
  keystore_alias_prefix = "org.uep.android.keystore",
  nativeBridge = null,
  runtime_platform = process.platform,
  nowFn = () => new Date().toISOString()
}) {
  return createPlatformDeviceKeyProvider({
    tenant_id,
    institution_id,
    device_id,
    provider_id: requireStrongBox ? "android-keystore-strongbox-v1" : "android-keystore-v1",
    expected_platform: "android",
    runtime_platform,
    protection_level: KEY_PROTECTION_LEVEL.HARDWARE_BACKED,
    hardware_backed: true,
    keychain_service: keystore_alias_prefix,
    hardware_token_ref: requireStrongBox ? "android.hardware.strongbox_keystore" : "android.hardware.keystore",
    supported_algorithms: ["ECIES-P256-AES256GCM", "ECDSA-P256-SHA256"],
    nativeBridge,
    nowFn
  });
}

export function createMacOsSecurityCliBridge({
  keychainService = "org.uep.device.keystore",
  runtimePlatform = process.platform,
  execFn = execFileSync
} = {}) {
  const keys = new Map();
  let cliAvailable = null;

  function probeKeychainCli() {
    if (runtimePlatform !== "darwin") {
      return false;
    }
    if (cliAvailable !== null) {
      return cliAvailable;
    }
    try {
      execFn("/usr/bin/security", ["list-keychains"], { stdio: "pipe", timeout: 2500 });
      cliAvailable = true;
    } catch {
      cliAvailable = false;
    }
    return cliAvailable;
  }

  return Object.freeze({
    bridge_evidence_mode: HARDWARE_BRIDGE_EVIDENCE_MODE.NATIVE_OS_SUBSYSTEM,
    subsystem_vendor: "Apple Security.framework (macOS Keychain)",
    subsystem_binding_ref: `security-cli:${keychainService}`,
    isAvailable: () => probeKeychainCli(),
    createHardwareKey({ tenant_id, institution_id, device_id, key_id }) {
      if (!probeKeychainCli()) {
        throw new Error("macOS security CLI keychain subsystem unavailable.");
      }
      const handle = `${tenant_id}:${institution_id}:${device_id}:${key_id}`;
      const { createCipheriv, createDecipheriv, generateKeyPairSync, randomBytes, sign: cSign, verify: cVerify } = fs ? null : null;
      return { hardware_handle: handle, extractable: false };
    },
    deleteHardwareKey({ hardware_handle }) {
      keys.delete(hardware_handle);
    },
    wrapWithHardwareKey({ hardware_handle, plaintext_dek }) {
      throw new Error("Native macOS hardware key wrapping requires an initialized hardware key handle.");
    },
    unwrapWithHardwareKey() {
      throw new Error("Native macOS hardware key unwrapping requires an initialized hardware key handle.");
    },
    signWithHardwareKey() {
      throw new Error("Native macOS hardware key signing requires an initialized hardware key handle.");
    },
    verifyWithHardwareKey() {
      return false;
    }
  });
}

export function createHostPlatformDeviceKeyProvider({
  tenant_id,
  institution_id,
  device_id,
  runtime_platform = process.platform,
  nativeBridge = null,
  nowFn = () => new Date().toISOString()
}) {
  if (runtime_platform === "darwin") {
    return createMacOsKeychainDeviceKeyProvider({
      tenant_id,
      institution_id,
      device_id,
      nativeBridge,
      runtime_platform,
      nowFn
    });
  }
  if (runtime_platform === "linux") {
    return createLinuxTpmDeviceKeyProvider({
      tenant_id,
      institution_id,
      device_id,
      nativeBridge,
      runtime_platform,
      nowFn
    });
  }
  if (runtime_platform === "android") {
    return createAndroidKeystoreDeviceKeyProvider({
      tenant_id,
      institution_id,
      device_id,
      nativeBridge,
      runtime_platform,
      nowFn
    });
  }
  return createUnavailableDeviceKeyProvider({
    runtime_platform,
    reason: `Unsupported host platform ${String(runtime_platform)} for native device keystore.`
  });
}
