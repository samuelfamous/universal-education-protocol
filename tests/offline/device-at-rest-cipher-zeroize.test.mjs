import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  encryptLocalRecordAtRest,
  decryptLocalRecordAtRest
} from "../../src/offline/device-at-rest-cipher.mjs";

test("decryptLocalRecordAtRest zeroizes resolved DEK buffer on both success and failure", () => {
  const masterDek = randomBytes(32);
  const aadContext = {
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    device_id: "dev-1",
    action_id: "act-1",
    event_id: "evt-1",
    payload_digest: "sha256:deadbeef"
  };

  const envelopeJson = encryptLocalRecordAtRest({
    plaintextJson: JSON.stringify({ note: "sensitive" }),
    keyId: "dek-1",
    dek: Buffer.from(masterDek),
    aadContext
  });

  let lastResolvedDek = null;
  const resolveDekByKeyId = (keyId) => {
    assert.equal(keyId, "dek-1");
    lastResolvedDek = Buffer.from(masterDek);
    return lastResolvedDek;
  };

  // 1. Success path zeroizes DEK
  const decrypted = decryptLocalRecordAtRest({
    encryptedEnvelopeJson: envelopeJson,
    resolveDekByKeyId,
    aadContext
  });
  assert.equal(decrypted, JSON.stringify({ note: "sensitive" }));
  assert.ok(Buffer.isBuffer(lastResolvedDek));
  assert.ok(lastResolvedDek.every((b) => b === 0));

  // 2. Failure path (tampered ciphertext) still zeroizes DEK
  const parsed = JSON.parse(envelopeJson);
  parsed.ct = parsed.ct.slice(0, -4) + "AAAA";
  assert.throws(() =>
    decryptLocalRecordAtRest({
      encryptedEnvelopeJson: JSON.stringify(parsed),
      resolveDekByKeyId,
      aadContext
    })
  );
  assert.ok(lastResolvedDek.every((b) => b === 0));
});
