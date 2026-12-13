import { generateKeyPairSync, randomBytes, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto';
import { DEVICE_KEY_STATUS } from './device-key-provider.mjs';

export const DEVICE_TRUST_STATE = Object.freeze({
  PROVISIONED: 'PROVISIONED',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  REVOKED: 'REVOKED',
  REPLACED: 'REPLACED',
  LOST_WIPED: 'LOST_WIPED'
});

export const WRAPPING_KEY_RETENTION_POLICY = Object.freeze({
  RETAIN_DECRYPT_ONLY: 'RETAIN_DECRYPT_ONLY',
  RETIRE_ALL: 'RETIRE_ALL'
});

function requireNonEmpty(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(label + ' must be a non-empty string.');
  }
  return value.trim();
}

function assertValidEd25519Keypair(keypair, label) {
  if (!keypair || typeof keypair !== 'object' || !keypair.privateKey || !keypair.publicKey) {
    throw new TypeError(label + ' must include privateKey and publicKey KeyObjects.');
  }
  if (keypair.privateKey.asymmetricKeyType !== 'ed25519' || keypair.publicKey.asymmetricKeyType !== 'ed25519') {
    throw new TypeError(label + ' must be an Ed25519 key pair.');
  }
  const probe = randomBytes(16);
  let verified = false;
  try {
    const sig = cryptoSign(null, probe, keypair.privateKey);
    verified = cryptoVerify(null, probe, keypair.publicKey, sig);
  } catch {
    verified = false;
  }
  if (!verified) {
    throw new TypeError(label + ' publicKey and privateKey do not form a valid matching Ed25519 pair.');
  }
}

export function createDeviceTrustManager({
  tenant_id,
  institution_id,
  device_id,
  initial_dek_id = 'dek-v1',
  initial_dek = randomBytes(32),
  initial_signing_key_id = 'dev-sig-v1',
  initial_signing_keypair = generateKeyPairSync('ed25519'),
  deviceKeyProvider = null,
  historicalDecryptionPolicy = WRAPPING_KEY_RETENTION_POLICY.RETAIN_DECRYPT_ONLY,
  zeroizeCallerBuffers = false
}) {
  const tenantId = requireNonEmpty(tenant_id, 'tenant_id');
  const institutionId = requireNonEmpty(institution_id, 'institution_id');
  const deviceId = requireNonEmpty(device_id, 'device_id');

  if (!Buffer.isBuffer(initial_dek) || initial_dek.length !== 32) {
    throw new TypeError('initial_dek must be a 32-byte Buffer.');
  }
  if (!Object.values(WRAPPING_KEY_RETENTION_POLICY).includes(historicalDecryptionPolicy)) {
    throw new TypeError('Unsupported historicalDecryptionPolicy: ' + String(historicalDecryptionPolicy));
  }
  assertValidEd25519Keypair(initial_signing_keypair, 'initial_signing_keypair');

  let trustState = DEVICE_TRUST_STATE.ACTIVE;
  let statusReason = 'Provisioned and active';
  let replacedByDeviceId = null;
  let activeDekId = requireNonEmpty(initial_dek_id, 'initial_dek_id');
  let activeSigningKeyId = requireNonEmpty(initial_signing_key_id, 'initial_signing_key_id');
  let lastCryptoShredBoundary = null;

  const initialDekCopy = Buffer.from(initial_dek);
  if (zeroizeCallerBuffers) initial_dek.fill(0);

  const dekRing = new Map([[activeDekId, { key_id: activeDekId, dek: initialDekCopy, status: DEVICE_KEY_STATUS.ACTIVE }]]);
  const signingKeys = new Map([
    [
      activeSigningKeyId,
      {
        key_id: activeSigningKeyId,
        privateKey: initial_signing_keypair.privateKey,
        publicKey: initial_signing_keypair.publicKey,
        status: DEVICE_KEY_STATUS.ACTIVE,
        revoked: false
      }
    ]
  ]);
  const trackedProviderWrappingKeyIds = new Set();
  const auditTrail = [];

  function recordEvent(type, detail, occurredAt = new Date().toISOString(), metadata = null) {
    auditTrail.push(
      Object.freeze({
        event_type: type,
        tenant_id: tenantId,
        institution_id: institutionId,
        device_id: deviceId,
        trust_state: trustState,
        detail,
        ...(metadata ? { metadata: Object.freeze({ ...metadata }) } : {}),
        occurred_at: occurredAt
      })
    );
  }

  recordEvent('DEVICE_PROVISIONED', 'Active with DEK=' + activeDekId + ', signingKey=' + activeSigningKeyId, {
    active_dek_id: activeDekId,
    active_signing_key_id: activeSigningKeyId,
    historical_decryption_policy: historicalDecryptionPolicy
  });

  function registerProviderWrappingKey(wrappingKeyId) {
    const id = requireNonEmpty(wrappingKeyId, 'wrappingKeyId');
    trackedProviderWrappingKeyIds.add(id);
  }

  function applyProviderLifecyclePolicy({ compromised = false, forceRetireAll = false } = {}) {
    if (!deviceKeyProvider || typeof deviceKeyProvider.retireKey !== 'function') {
      return { provider_coordinated: false, retired_wrapping_key_ids: [], policy_applied: historicalDecryptionPolicy };
    }
    const shouldRetire = forceRetireAll || historicalDecryptionPolicy === WRAPPING_KEY_RETENTION_POLICY.RETIRE_ALL;
    if (!shouldRetire) {
      return { provider_coordinated: true, retired_wrapping_key_ids: [], policy_applied: historicalDecryptionPolicy };
    }
    const retiredIds = [];
    for (const keyId of trackedProviderWrappingKeyIds) {
      const st = typeof deviceKeyProvider.getKeyStatus === 'function' ? deviceKeyProvider.getKeyStatus(keyId) : null;
      if (!st || (st.status !== DEVICE_KEY_STATUS.RETIRED && st.status !== DEVICE_KEY_STATUS.COMPROMISED_REVOKED)) {
        deviceKeyProvider.retireKey({ key_id: keyId, compromised });
        retiredIds.push(keyId);
      }
    }
    return { provider_coordinated: true, retired_wrapping_key_ids: retiredIds, policy_applied: forceRetireAll ? 'CRYPTO_SHRED_ALL' : historicalDecryptionPolicy };
  }

  function assertOperational(operation = 'device operation') {
    if (trustState !== DEVICE_TRUST_STATE.ACTIVE) {
      throw new Error('Device ' + deviceId + ' is in state ' + trustState + ' (' + statusReason + '); ' + operation + ' blocked.');
    }
  }

  function getActiveEncryptionKey() {
    assertOperational('local encryption');
    const entry = dekRing.get(activeDekId);
    if (!entry || entry.status !== DEVICE_KEY_STATUS.ACTIVE) {
      throw new Error('Active DEK ' + activeDekId + ' is unavailable.');
    }
    return Object.freeze({ key_id: activeDekId, dek: Buffer.from(entry.dek) });
  }

  function resolveDekByKeyId(keyId) {
    if (trustState === DEVICE_TRUST_STATE.LOST_WIPED) return null;
    const entry = dekRing.get(keyId);
    if (!entry) return null;
    if (entry.status !== DEVICE_KEY_STATUS.ACTIVE && entry.status !== DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY) return null;
    return Buffer.from(entry.dek);
  }

  function signDeviceAssertion(payloadBuffer) {
    assertOperational('device assertion signing');
    const entry = signingKeys.get(activeSigningKeyId);
    if (!entry || entry.revoked || entry.status !== DEVICE_KEY_STATUS.ACTIVE) {
      throw new Error('Active device signing key ' + activeSigningKeyId + ' is revoked.');
    }
    const sig = cryptoSign(null, payloadBuffer, entry.privateKey).toString('base64url');
    return Object.freeze({ device_id: deviceId, key_id: activeSigningKeyId, signature: sig });
  }

  function verifyDeviceAssertion(payloadBuffer, { key_id, signature }) {
    const entry = signingKeys.get(key_id);
    if (!entry || entry.revoked || entry.status !== DEVICE_KEY_STATUS.ACTIVE || trustState !== DEVICE_TRUST_STATE.ACTIVE) {
      return false;
    }
    try {
      return cryptoVerify(null, payloadBuffer, entry.publicKey, Buffer.from(signature, 'base64url'));
    } catch {
      return false;
    }
  }

  function verifyHistoricalDeviceAssertion(payloadBuffer, { key_id, signature }) {
    const entry = signingKeys.get(key_id);
    if (!entry) {
      return Object.freeze({ cryptographically_valid: false, key_id: key_id ?? null, key_status: null, currently_authorized: false, device_trust_state: trustState });
    }
    let valid = false;
    try {
      valid = cryptoVerify(null, payloadBuffer, entry.publicKey, Buffer.from(signature, 'base64url'));
    } catch {
      valid = false;
    }
    const currentlyAuthorized = valid && !entry.revoked && entry.status === DEVICE_KEY_STATUS.ACTIVE && trustState === DEVICE_TRUST_STATE.ACTIVE;
    return Object.freeze({
      cryptographically_valid: valid,
      key_id: entry.key_id,
      key_status: entry.status,
      currently_authorized: currentlyAuthorized,
      device_trust_state: trustState
    });
  }

  function rotateKeys({
    new_dek_id,
    new_dek = randomBytes(32),
    new_signing_key_id,
    new_signing_keypair = generateKeyPairSync('ed25519'),
    new_provider_wrapping_key_id = null,
    retire_previous_wrapping_key = false,
    occurred_at = new Date().toISOString()
  }) {
    assertOperational('key rotation');
    const nextDekId = requireNonEmpty(new_dek_id, 'new_dek_id');
    const nextSigId = requireNonEmpty(new_signing_key_id, 'new_signing_key_id');
    if (dekRing.has(nextDekId)) throw new Error('DEK ID ' + nextDekId + ' already exists.');
    if (signingKeys.has(nextSigId)) throw new Error('Signing key ID ' + nextSigId + ' already exists.');
    if (!Buffer.isBuffer(new_dek) || new_dek.length !== 32) throw new TypeError('new_dek must be a 32-byte Buffer.');
    assertValidEd25519Keypair(new_signing_keypair, 'new_signing_keypair');

    const prevDekId = activeDekId;
    const prevSigId = activeSigningKeyId;
    const copiedDek = Buffer.from(new_dek);
    if (zeroizeCallerBuffers) new_dek.fill(0);

    try {
      if (new_provider_wrapping_key_id !== null) {
        const nextWrapId = requireNonEmpty(new_provider_wrapping_key_id, 'new_provider_wrapping_key_id');
        if (!deviceKeyProvider || typeof deviceKeyProvider.rotateKey !== 'function') {
          throw new Error('Cannot rotate provider wrapping key without an attached deviceKeyProvider.');
        }
        deviceKeyProvider.rotateKey({ new_key_id: nextWrapId, retire_previous: retire_previous_wrapping_key === true });
        trackedProviderWrappingKeyIds.add(nextWrapId);
      }

      const prevDekEntry = dekRing.get(prevDekId);
      if (prevDekEntry && prevDekEntry.status === DEVICE_KEY_STATUS.ACTIVE) {
        prevDekEntry.status = DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY;
      }
      const prevSigEntry = signingKeys.get(prevSigId);
      if (prevSigEntry && prevSigEntry.status === DEVICE_KEY_STATUS.ACTIVE) {
        prevSigEntry.status = DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY;
      }

      dekRing.set(nextDekId, { key_id: nextDekId, dek: copiedDek, status: DEVICE_KEY_STATUS.ACTIVE });
      activeDekId = nextDekId;

      signingKeys.set(nextSigId, {
        key_id: nextSigId,
        privateKey: new_signing_keypair.privateKey,
        publicKey: new_signing_keypair.publicKey,
        status: DEVICE_KEY_STATUS.ACTIVE,
        revoked: false
      });
      activeSigningKeyId = nextSigId;
    } catch (err) {
      copiedDek.fill(0);
      throw err;
    }

    recordEvent('DEVICE_KEYS_ROTATED', 'Rotated DEK ' + prevDekId + '->' + nextDekId + ', signingKey ' + prevSigId + '->' + nextSigId, occurred_at, {
      previous_dek_id: prevDekId,
      new_dek_id: nextDekId,
      previous_signing_key_id: prevSigId,
      new_signing_key_id: nextSigId,
      previous_key_status: DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY
    });
  }

  function revokeDevice({ reason = 'Device trust revoked by institution', occurred_at = new Date().toISOString() } = {}) {
    trustState = DEVICE_TRUST_STATE.REVOKED;
    statusReason = requireNonEmpty(reason, 'reason');
    for (const entry of signingKeys.values()) {
      entry.revoked = true;
      entry.status = DEVICE_KEY_STATUS.COMPROMISED_REVOKED;
    }
    const providerOutcome = applyProviderLifecyclePolicy({ compromised: true, forceRetireAll: false });
    recordEvent('DEVICE_REVOKED', statusReason, occurred_at, providerOutcome);
  }

  function replaceDevice({
    replacement_device_id,
    reason = 'Replaced by new institutional device',
    occurred_at = new Date().toISOString()
  }) {
    const nextDevice = requireNonEmpty(replacement_device_id, 'replacement_device_id');
    if (nextDevice === deviceId) throw new TypeError('replacement_device_id must differ from current device_id.');
    trustState = DEVICE_TRUST_STATE.REPLACED;
    replacedByDeviceId = nextDevice;
    statusReason = requireNonEmpty(reason, 'reason');
    for (const entry of signingKeys.values()) {
      entry.revoked = true;
      entry.status = DEVICE_KEY_STATUS.RETIRED;
    }
    const providerOutcome = applyProviderLifecyclePolicy({ compromised: false, forceRetireAll: false });
    recordEvent('DEVICE_REPLACED', 'Replaced by ' + nextDevice + ': ' + statusReason, occurred_at, { replacement_device_id: nextDevice, ...providerOutcome });
  }

  function declareLostAndCryptoShred({
    reason = 'Device reported lost or stolen; manager DEKs zeroized',
    occurred_at = new Date().toISOString()
  } = {}) {
    trustState = DEVICE_TRUST_STATE.LOST_WIPED;
    statusReason = requireNonEmpty(reason, 'reason');
    const zeroizedDekIds = [...dekRing.keys()];
    for (const entry of dekRing.values()) {
      entry.dek.fill(0);
      entry.status = DEVICE_KEY_STATUS.COMPROMISED_REVOKED;
    }
    dekRing.clear();
    for (const entry of signingKeys.values()) {
      entry.revoked = true;
      entry.status = DEVICE_KEY_STATUS.COMPROMISED_REVOKED;
    }
    const providerOutcome = applyProviderLifecyclePolicy({ compromised: true, forceRetireAll: true });
    lastCryptoShredBoundary = Object.freeze({
      assurance_scope: providerOutcome.provider_coordinated ? 'MANAGER_AND_PROVIDER_BOUNDARY' : 'MANAGER_DEK_RING_ONLY',
      manager_dek_ring_zeroized: true,
      zeroized_manager_dek_ids: Object.freeze(zeroizedDekIds),
      provider_wrapping_keys_retired: providerOutcome.provider_coordinated,
      retired_provider_wrapping_key_ids: Object.freeze(providerOutcome.retired_wrapping_key_ids),
      external_backups_and_other_processes_not_wiped: true
    });
    recordEvent('DEVICE_LOST_CRYPTO_SHREDDED', statusReason, occurred_at, lastCryptoShredBoundary);
    return lastCryptoShredBoundary;
  }

  function getKeyInventory() {
    return Object.freeze({
      deks: Object.freeze([...dekRing.values()].map((d) => Object.freeze({ key_id: d.key_id, status: d.status }))),
      signing_keys: Object.freeze([...signingKeys.values()].map((s) => Object.freeze({ key_id: s.key_id, status: s.status, revoked: s.revoked }))),
      tracked_provider_wrapping_key_ids: Object.freeze([...trackedProviderWrappingKeyIds]),
      historical_decryption_policy: historicalDecryptionPolicy
    });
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
      retained_dek_count: dekRing.size,
      historical_decryption_policy: historicalDecryptionPolicy,
      crypto_shred_boundary: lastCryptoShredBoundary
    });
  }

  return Object.freeze({
    assertOperational,
    registerProviderWrappingKey,
    getActiveEncryptionKey,
    resolveDekByKeyId,
    signDeviceAssertion,
    verifyDeviceAssertion,
    verifyHistoricalDeviceAssertion,
    rotateKeys,
    revokeDevice,
    replaceDevice,
    declareLostAndCryptoShred,
    getKeyInventory,
    getStatus,
    getAuditTrail: () => Object.freeze([...auditTrail])
  });
}

export const DEVICE_TRUST_CAPABILITY = Object.freeze({
  READ: 'read',
  WRITE: 'write',
  SYNC: 'sync',
  RETAIN: 'retain'
});

export function evaluateDeviceTrustCapability({ trustState, capability }) {
  const state = typeof trustState === 'string' ? trustState : '';
  const cap = typeof capability === 'string' ? capability : '';
  if (!Object.values(DEVICE_TRUST_CAPABILITY).includes(cap)) {
    return Object.freeze({ allowed: false, cryptoShredded: state === DEVICE_TRUST_STATE.LOST_WIPED, reason: 'Unknown device trust capability requested.' });
  }
  if (state === DEVICE_TRUST_STATE.ACTIVE || state === DEVICE_TRUST_STATE.RESTRICTED) {
    return Object.freeze({ allowed: true, cryptoShredded: false, reason: null });
  }
  if (state === DEVICE_TRUST_STATE.REVOKED || state === DEVICE_TRUST_STATE.REPLACED) {
    const allowed = cap === DEVICE_TRUST_CAPABILITY.READ || cap === DEVICE_TRUST_CAPABILITY.RETAIN;
    return Object.freeze({ allowed, cryptoShredded: false, reason: allowed ? null : 'Device in ' + state + ' state cannot perform ' + cap + ' operations.' });
  }
  if (state === DEVICE_TRUST_STATE.LOST_WIPED) {
    const allowed = cap === DEVICE_TRUST_CAPABILITY.RETAIN;
    return Object.freeze({ allowed, cryptoShredded: true, reason: allowed ? null : 'Device in ' + state + ' state is crypto-shredded and cannot perform ' + cap + ' operations.' });
  }
  return Object.freeze({ allowed: false, cryptoShredded: false, reason: 'Device trust state is unrecognized or untrusted.' });
}

export function assertDeviceTrustCapability({ trustState, capability }) {
  const decision = evaluateDeviceTrustCapability({ trustState, capability });
  if (!decision.allowed) throw new Error(decision.reason || 'Device trust capability denied.');
  return decision;
}
