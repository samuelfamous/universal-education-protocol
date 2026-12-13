import test from "node:test";
import assert from "node:assert/strict";
import {
  DEVICE_TRUST_STATE,
  DEVICE_TRUST_CAPABILITY,
  evaluateDeviceTrustCapability,
  assertDeviceTrustCapability
} from "../../src/offline/device-trust-manager.mjs";

test("REVOKED and REPLACED allow read and retain but block write and sync without crypto-shredding", () => {
  for (const state of [DEVICE_TRUST_STATE.REVOKED, DEVICE_TRUST_STATE.REPLACED]) {
    assert.equal(evaluateDeviceTrustCapability({ trustState: state, capability: DEVICE_TRUST_CAPABILITY.READ }).allowed, true);
    assert.equal(evaluateDeviceTrustCapability({ trustState: state, capability: DEVICE_TRUST_CAPABILITY.RETAIN }).allowed, true);
    assert.equal(evaluateDeviceTrustCapability({ trustState: state, capability: DEVICE_TRUST_CAPABILITY.WRITE }).allowed, false);
    assert.equal(evaluateDeviceTrustCapability({ trustState: state, capability: DEVICE_TRUST_CAPABILITY.SYNC }).allowed, false);
    assert.equal(evaluateDeviceTrustCapability({ trustState: state, capability: DEVICE_TRUST_CAPABILITY.READ }).cryptoShredded, false);
    assert.throws(() => assertDeviceTrustCapability({ trustState: state, capability: DEVICE_TRUST_CAPABILITY.WRITE }));
    assert.throws(() => assertDeviceTrustCapability({ trustState: state, capability: DEVICE_TRUST_CAPABILITY.SYNC }));
  }
});

test("LOST_WIPED marks device crypto-shredded and blocks read, write, and sync while allowing retain policy", () => {
  const readDec = evaluateDeviceTrustCapability({ trustState: DEVICE_TRUST_STATE.LOST_WIPED, capability: DEVICE_TRUST_CAPABILITY.READ });
  assert.equal(readDec.allowed, false);
  assert.equal(readDec.cryptoShredded, true);
  assert.equal(evaluateDeviceTrustCapability({ trustState: DEVICE_TRUST_STATE.LOST_WIPED, capability: DEVICE_TRUST_CAPABILITY.WRITE }).allowed, false);
  assert.equal(evaluateDeviceTrustCapability({ trustState: DEVICE_TRUST_STATE.LOST_WIPED, capability: DEVICE_TRUST_CAPABILITY.SYNC }).allowed, false);
  assert.equal(evaluateDeviceTrustCapability({ trustState: DEVICE_TRUST_STATE.LOST_WIPED, capability: DEVICE_TRUST_CAPABILITY.RETAIN }).allowed, true);
  assert.throws(() => assertDeviceTrustCapability({ trustState: DEVICE_TRUST_STATE.LOST_WIPED, capability: DEVICE_TRUST_CAPABILITY.READ }));
});
