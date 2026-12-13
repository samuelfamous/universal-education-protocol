import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  KEY_PROTECTION_LEVEL,
  DEVICE_KEY_STATUS,
  assertDeviceKeyProvider,
  createUnavailableDeviceKeyProvider,
  createEphemeralTestDeviceKeyProvider
} from "../../src/offline/device-key-provider.mjs";

const scope = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-01"
};

test("fails closed when platform-backed key storage is unavailable or ephemeral provider is used without explicit test opt-in", () => {
  const unavailable = createUnavailableDeviceKeyProvider({
    runtime_platform: "linux-headless",
    reason: "TPM 2.0 device node not provisioned"
  });

  assert.equal(unavailable.getCapabilities().protection_level, KEY_PROTECTION_LEVEL.UNAVAILABLE);
  assert.throws(() => assertDeviceKeyProvider(unavailable), /unavailable.*failing closed/i);
  assert.throws(() => unavailable.provisionKey({ key_id: "k1" }), /cannot execute provisionKey/i);

  const ephemeral = createEphemeralTestDeviceKeyProvider(scope);
  assert.throws(() => assertDeviceKeyProvider(ephemeral), /forbidden outside test environments/i);
  assert.throws(
    () =>
      assertDeviceKeyProvider(ephemeral, {
        allowEphemeralTestProvider: true,
        requireHardwareBacked: true
      }),
    /not hardware-backed/i
  );

  const validated = assertDeviceKeyProvider(ephemeral, { allowEphemeralTestProvider: true });
  assert.equal(validated.getCapabilities().exportable_private_keys, false);
});

test("supports non-exportable DEK wrapping, signing, key rotation, and retirement crypto-shredding", () => {
  const provider = assertDeviceKeyProvider(createEphemeralTestDeviceKeyProvider(scope), {
    allowEphemeralTestProvider: true
  });

  const k1 = provider.provisionKey({ key_id: "dev-master-v1" });
  assert.equal(k1.status, DEVICE_KEY_STATUS.ACTIVE);

  const rawDek = randomBytes(32);
  const wrapped = provider.wrapDataKey({ plaintext_dek: rawDek });
  assert.equal(wrapped.wrapping_key_id, "dev-master-v1");
  assert.deepEqual(provider.unwrapDataKey(wrapped), rawDek);

  const msg = Buffer.from("offline-sync-handshake-nonce-001", "utf8");
  const sig = provider.signWithDeviceKey({ payload: msg });
  assert.equal(
    provider.verifyWithDeviceKey({ key_id: "dev-master-v1", payload: msg, signature: sig.signature }),
    true
  );

  // Rotate to v2: v1 remains decrypt-only for historical wrapped DEKs, but cannot wrap new DEKs
  provider.rotateKey({ new_key_id: "dev-master-v2", retire_previous: false });
  assert.equal(provider.getKeyStatus("dev-master-v1").status, DEVICE_KEY_STATUS.ROTATED_DECRYPT_ONLY);
  assert.deepEqual(provider.unwrapDataKey(wrapped), rawDek);
  assert.throws(
    () => provider.wrapDataKey({ key_id: "dev-master-v1", plaintext_dek: randomBytes(32) }),
    /not ACTIVE/i
  );

  // Retiring v1 zeroizes its wrapping secret and blocks unwrapping and signature verification
  provider.retireKey({ key_id: "dev-master-v1", compromised: true });
  assert.equal(provider.getKeyStatus("dev-master-v1").status, DEVICE_KEY_STATUS.COMPROMISED_REVOKED);
  assert.throws(() => provider.unwrapDataKey(wrapped), /COMPROMISED_REVOKED/i);
  assert.equal(
    provider.verifyWithDeviceKey({ key_id: "dev-master-v1", payload: msg, signature: sig.signature }),
    false
  );
});
