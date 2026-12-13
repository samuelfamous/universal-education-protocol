import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import {
  createDeviceTrustManager,
  DEVICE_TRUST_STATE,
  WRAPPING_KEY_RETENTION_POLICY,
  createEphemeralTestDeviceKeyProvider,
  DEVICE_KEY_STATUS,
  createLocalDataProtection,
  LOCAL_DATA_CLASSIFICATION
} from '../../src/offline/index.mjs';

const scope = { tenant_id: 'tenant-ng-01', institution_id: 'inst-lagos-01', device_id: 'device-p19-01' };

test('Phase 19.1: rotateKeys is atomic, validates Ed25519 pair match, marks prior keys ROTATED_DECRYPT_ONLY, and logs structured IDs', () => {
  const tm = createDeviceTrustManager({ ...scope, zeroizeCallerBuffers: true });
  const mismatchedKp = { privateKey: generateKeyPairSync('ed25519').privateKey, publicKey: generateKeyPairSync('ed25519').publicKey };
  const rejectedDek = randomBytes(32);

  // Mismatched signing key pair fails atomically before mutating active DEK or signing key
  assert.throws(() => tm.rotateKeys({ new_dek_id: 'dek-bad', new_dek: rejectedDek, new_signing_key_id: 'sig-bad', new_signing_keypair: mismatchedKp }), /matching Ed25519 pair/i);
  assert.equal(tm.getStatus().active_dek_id, 'dek-v1');
  assert.equal(tm.getStatus().active_signing_key_id, 'dev-sig-v1');

  // Valid rotation copies caller DEK, zeroizes caller buffer when opted in, and marks v1 keys ROTATED_DECRYPT_ONLY
  const validDek = randomBytes(32);
  const expectedCopy = Buffer.from(validDek);
  tm.rotateKeys({ new_dek_id: 'dek-v2', new_dek: validDek, new_signing_key_id: 'dev-sig-v2' });
  assert.equal(validDek.every((b) => b === 0), true);
  assert.deepEqual(tm.getActiveEncryptionKey().dek, expectedCopy);

  const inv = tm.getKeyInventory();
  assert.equal(inv.deks.find((d) => d.key_id === 'dek-v1').status, DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY);
  assert.equal(inv.signing_keys.find((s) => s.key_id === 'dev-sig-v1').status, DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY);

  const rotEvent = tm.getAuditTrail().find((e) => e.event_type === 'DEVICE_KEYS_ROTATED');
  assert.equal(rotEvent.metadata.previous_dek_id, 'dek-v1');
  assert.equal(rotEvent.metadata.new_dek_id, 'dek-v2');
  assert.equal(rotEvent.metadata.previous_signing_key_id, 'dev-sig-v1');
  assert.equal(rotEvent.metadata.new_signing_key_id, 'dev-sig-v2');
});

test('Phase 19.2: verifyHistoricalDeviceAssertion verifies historical signature validity without granting current authority', () => {
  const tm = createDeviceTrustManager(scope);
  const payload = Buffer.from('attendance-batch-digest-001', 'utf8');
  const assertion = tm.signDeviceAssertion(payload);
  assert.equal(tm.verifyDeviceAssertion(payload, assertion), true);

  tm.revokeDevice({ reason: 'Educator transferred' });
  assert.equal(tm.verifyDeviceAssertion(payload, assertion), false);

  const hist = tm.verifyHistoricalDeviceAssertion(payload, assertion);
  assert.equal(hist.cryptographically_valid, true);
  assert.equal(hist.currently_authorized, false);
  assert.equal(hist.device_trust_state, DEVICE_TRUST_STATE.REVOKED);
});

test('Phase 19.3 & 19.4: explicit provider wrapping-key retention policy and honest LOST_WIPED destruction boundary', () => {
  const provider = createEphemeralTestDeviceKeyProvider(scope);
  provider.provisionKey({ key_id: 'wrap-k1' });
  const ldp = createLocalDataProtection({ deviceKeyProvider: provider, allowEphemeralTestProvider: true });
  const aad = { ...scope, action_id: 'a1', event_id: 'e1', payload_digest: 'd1', data_classification: LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD };
  const env = ldp.protectRecord({ plaintext: JSON.stringify({ ok: true }), aadContext: aad });

  const tm = createDeviceTrustManager({
    ...scope,
    deviceKeyProvider: provider,
    historicalDecryptionPolicy: WRAPPING_KEY_RETENTION_POLICY.RETAIN_DECRYPT_ONLY
  });
  tm.registerProviderWrappingKey('wrap-k1');

  // Revoking device under RETAIN_DECRYPT_ONLY keeps historical records decryptable
  tm.revokeDevice({ reason: 'Administrative audit hold' });
  assert.equal(JSON.parse(ldp.unprotectRecord({ protectedRecord: env, aadContext: aad })).ok, true);

  // LOST_WIPED retires provider wrapping keys and reports exact destruction boundary
  const boundary = tm.declareLostAndCryptoShred({ reason: 'Device stolen' });
  assert.equal(boundary.assurance_scope, 'MANAGER_AND_PROVIDER_BOUNDARY');
  assert.equal(boundary.manager_dek_ring_zeroized, true);
  assert.equal(boundary.provider_wrapping_keys_retired, true);
  assert.deepEqual(boundary.retired_provider_wrapping_key_ids, ['wrap-k1']);
  assert.equal(boundary.external_backups_and_other_processes_not_wiped, true);
  assert.throws(() => ldp.unprotectRecord({ protectedRecord: env, aadContext: aad }));
});
