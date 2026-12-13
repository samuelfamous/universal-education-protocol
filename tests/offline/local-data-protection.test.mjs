import test from "node:test";
import assert from "node:assert/strict";
import {
  createEphemeralTestDeviceKeyProvider,
  createUnavailableDeviceKeyProvider
} from "../../src/offline/device-key-provider.mjs";
import {
  LOCAL_DATA_CLASSIFICATION,
  createLocalDataProtection
} from "../../src/offline/local-data-protection.mjs";

const baseAad = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  device_id: "device-tablet-01",
  action_id: "act-101",
  event_id: "evt-101",
  payload_digest: "sha256-digest-101",
  data_classification: LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD
};

test("fails closed when provider is unavailable or lacks explicit test opt-in", () => {
  const unavailable = createUnavailableDeviceKeyProvider({
    runtime_platform: "linux-arm64",
    reason: "No hardware keystore configured"
  });
  assert.throws(
    () => createLocalDataProtection({ deviceKeyProvider: unavailable }),
    /unavailable.*failing closed/i
  );

  const testProvider = createEphemeralTestDeviceKeyProvider({
    tenant_id: baseAad.tenant_id,
    institution_id: baseAad.institution_id,
    device_id: baseAad.device_id
  });
  assert.throws(
    () => createLocalDataProtection({ deviceKeyProvider: testProvider }),
    /forbidden outside test environments/i
  );
});

test("encrypts and decrypts with wrapped DEK, blocks cross-scope/tamper/revocation, and supports rewrap", () => {
  const provider = createEphemeralTestDeviceKeyProvider({
    tenant_id: baseAad.tenant_id,
    institution_id: baseAad.institution_id,
    device_id: baseAad.device_id
  });
  provider.provisionKey({ key_id: "master-k1" });

  const protector = createLocalDataProtection({
    deviceKeyProvider: provider,
    allowEphemeralTestProvider: true
  });

  const secretPayload = JSON.stringify({
    learner_ref: "learner:stu-77",
    lesson_id: "bio-cell-101",
    score: 94
  });

  const protectedRec = protector.protectRecord({
    plaintext: secretPayload,
    aadContext: baseAad
  });
  assert.equal(JSON.stringify(protectedRec).includes("stu-77"), false);

  const decrypted = protector.unprotectRecord({
    protectedRecord: protectedRec,
    aadContext: baseAad
  });
  assert.equal(decrypted, secretPayload);

  // Rejects cross-scope or tampered AAD
  assert.throws(
    () =>
      protector.unprotectRecord({
        protectedRecord: protectedRec,
        aadContext: { ...baseAad, institution_id: "inst-kano-02" }
      }),
    /LocalDataProtection integrity failure/i
  );

  // Rejects tampered ciphertext
  const tampered = {
    ...protectedRec,
    ciphertext: protectedRec.ciphertext.slice(0, -4) + "ABCD"
  };
  assert.throws(
    () =>
      protector.unprotectRecord({
        protectedRecord: tampered,
        aadContext: baseAad
      }),
    /LocalDataProtection integrity failure/i
  );

  // Supports key rotation and DEK re-wrapping
  provider.rotateKey({ new_key_id: "master-k2", retire_previous: false });
  const rewrapped = protector.rewrapRecord({
    protectedRecord: protectedRec,
    aadContext: baseAad,
    newWrappingKeyId: "master-k2"
  });
  assert.equal(rewrapped.wrapped_dek.wrapping_key_id, "master-k2");
  assert.equal(
    protector.unprotectRecord({ protectedRecord: rewrapped, aadContext: baseAad }),
    secretPayload
  );

  // Revoking wrapping keys blocks unwrapping
  provider.retireKey({ key_id: "master-k2", compromised: true });
  assert.throws(
    () =>
      protector.unprotectRecord({
        protectedRecord: rewrapped,
        aadContext: baseAad
      }),
    /COMPROMISED_REVOKED/i
  );
});

test("zeroizes unwrapped DEK buffer on both success and failure exit paths", () => {
  const baseProvider = createEphemeralTestDeviceKeyProvider({
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    device_id: "dev-1"
  });
  baseProvider.provisionKey({ key_id: "master-k1" });

  let lastUnwrappedDek = null;
  const wrappedProvider = {
    ...baseProvider,
    unwrapDataKey(wrappedDek) {
      const dek = baseProvider.unwrapDataKey(wrappedDek);
      lastUnwrappedDek = dek;
      return dek;
    }
  };

  const aadContext = {
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    device_id: "dev-1",
    action_id: "act-1",
    event_id: "evt-1",
    payload_digest: "sha256:abc",
    data_classification: LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD
  };

  const protector = createLocalDataProtection({
    deviceKeyProvider: wrappedProvider,
    allowEphemeralTestProvider: true
  });

  const protectedRec = protector.protectRecord({
    plaintext: JSON.stringify({ lesson: "fractions" }),
    aadContext,
    wrappingKeyId: "master-k1"
  });

  const plain = protector.unprotectRecord({ protectedRecord: protectedRec, aadContext });
  assert.equal(plain, JSON.stringify({ lesson: "fractions" }));
  assert.ok(Buffer.isBuffer(lastUnwrappedDek));
  assert.ok(lastUnwrappedDek.every((byte) => byte === 0));

  const badIvRec = {
    ...protectedRec,
    iv: Buffer.from("short").toString("base64url")
  };
  assert.throws(
    () => protector.unprotectRecord({ protectedRecord: badIvRec, aadContext }),
    /Invalid IV or authentication tag length/i
  );
  assert.ok(lastUnwrappedDek.every((byte) => byte === 0));
});
