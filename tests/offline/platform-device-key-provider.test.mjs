import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, generateKeyPairSync, randomBytes, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto';
import {
  KEY_PROTECTION_LEVEL,
  DEVICE_KEY_STATUS,
  createMacOsKeychainDeviceKeyProvider,
  createLinuxTpmDeviceKeyProvider,
  createLocalDataProtection,
  LOCAL_DATA_CLASSIFICATION,
  evaluatePlatformKeyProviderReadiness
} from '../../src/offline/index.mjs';

const scope = { tenant_id: 'tenant-ng-01', institution_id: 'inst-lagos-01', device_id: 'device-se-01' };

function createMockHardwareBridge() {
  const hwKeys = new Map();
  return {
    isAvailable: () => true,
    createHardwareKey: ({ tenant_id, institution_id, device_id, key_id }) => {
      const composite = tenant_id + '|' + institution_id + '|' + device_id + '|' + key_id;
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      hwKeys.set(composite, { kek: randomBytes(32), publicKey, privateKey });
      return { hardware_handle: composite, extractable: false };
    },
    deleteHardwareKey: ({ hardware_handle }) => {
      const entry = hwKeys.get(hardware_handle);
      if (entry) entry.kek.fill(0);
      hwKeys.delete(hardware_handle);
    },
    wrapWithHardwareKey: ({ hardware_handle, plaintext_dek }) => {
      const entry = hwKeys.get(hardware_handle);
      if (!entry) throw new Error('Hardware key handle destroyed');
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', entry.kek, iv);
      const ct = Buffer.concat([c.update(plaintext_dek), c.final()]);
      return { iv: iv.toString('base64url'), tag: c.getAuthTag().toString('base64url'), ct: ct.toString('base64url') };
    },
    unwrapWithHardwareKey: ({ hardware_handle, wrapped_payload }) => {
      const entry = hwKeys.get(hardware_handle);
      if (!entry) throw new Error('Hardware key handle destroyed');
      const d = createDecipheriv('aes-256-gcm', entry.kek, Buffer.from(wrapped_payload.iv, 'base64url'));
      d.setAuthTag(Buffer.from(wrapped_payload.tag, 'base64url'));
      return Buffer.concat([d.update(Buffer.from(wrapped_payload.ct, 'base64url')), d.final()]);
    },
    signWithHardwareKey: ({ hardware_handle, payload }) => {
      const entry = hwKeys.get(hardware_handle);
      if (!entry) throw new Error('Hardware key handle destroyed');
      return cryptoSign('sha256', payload, entry.privateKey).toString('base64url');
    },
    verifyWithHardwareKey: ({ hardware_handle, payload, signature }) => {
      const entry = hwKeys.get(hardware_handle);
      if (!entry) return false;
      return cryptoVerify('sha256', payload, entry.publicKey, Buffer.from(signature, 'base64url'));
    },
    getKeyAttestation: ({ key_id }) => ({ format: 'apple-app-attest-v1', key_id })
  };
}

test('fails closed to UNAVAILABLE when native bridge is absent or runtime platform mismatches', () => {
  const missingBridge = createMacOsKeychainDeviceKeyProvider({ ...scope, runtime_platform: 'darwin', nativeBridge: null });
  assert.equal(missingBridge.getCapabilities().protection_level, KEY_PROTECTION_LEVEL.UNAVAILABLE);
  assert.equal(evaluatePlatformKeyProviderReadiness(missingBridge).production_ready, false);
  assert.throws(() => missingBridge.provisionKey({ key_id: 'se-1' }), /unavailable/i);

  const wrongPlatform = createLinuxTpmDeviceKeyProvider({ ...scope, runtime_platform: 'darwin', nativeBridge: createMockHardwareBridge() });
  assert.equal(wrongPlatform.getCapabilities().protection_level, KEY_PROTECTION_LEVEL.UNAVAILABLE);
  assert.throws(() => createLocalDataProtection({ deviceKeyProvider: wrongPlatform }), /unavailable/i);
});

test('macOS Secure Enclave & Linux TPM adapters pass production readiness, LocalDataProtection, rotation, and crypto-shredding', () => {
  const macProvider = createMacOsKeychainDeviceKeyProvider({ ...scope, runtime_platform: 'darwin', nativeBridge: createMockHardwareBridge() });
  const macReadiness = evaluatePlatformKeyProviderReadiness(macProvider);
  assert.equal(macReadiness.production_ready, true);
  assert.equal(macReadiness.hardware_backed, true);

  macProvider.provisionKey({ key_id: 'se-k1' });
  assert.equal(macProvider.getKeyAttestation('se-k1').format, 'apple-app-attest-v1');

  const ldp = createLocalDataProtection({ deviceKeyProvider: macProvider, requireHardwareBacked: true });
  const aad = { ...scope, action_id: 'act-se-1', event_id: 'evt-se-1', payload_digest: 'dig-se-1', data_classification: LOCAL_DATA_CLASSIFICATION.SAFEGUARDING_SENSITIVE };
  const envelope = ldp.protectRecord({ plaintext: JSON.stringify({ note: 'protected' }), aadContext: aad });
  assert.equal(JSON.parse(ldp.unprotectRecord({ protectedRecord: envelope, aadContext: aad })).note, 'protected');

  macProvider.rotateKey({ new_key_id: 'se-k2', retire_previous: false });
  assert.equal(macProvider.getKeyStatus('se-k1').status, DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY);
  assert.equal(JSON.parse(ldp.unprotectRecord({ protectedRecord: envelope, aadContext: aad })).note, 'protected');
  macProvider.retireKey({ key_id: 'se-k1', compromised: true });
  assert.equal(macProvider.getKeyStatus('se-k1').status, DEVICE_KEY_STATUS.COMPROMISED_REVOKED);
  assert.throws(() => ldp.unprotectRecord({ protectedRecord: envelope, aadContext: aad }));

  const linuxProvider = createLinuxTpmDeviceKeyProvider({ ...scope, runtime_platform: 'linux', nativeBridge: createMockHardwareBridge() });
  const linuxReadiness = evaluatePlatformKeyProviderReadiness(linuxProvider);
  assert.equal(linuxReadiness.production_ready, true);
  assert.equal(linuxReadiness.hardware_backed, true);
});
