import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const AT_REST_CIPHER_ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function requireNonEmpty(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
  return value.trim();
}

function assertAes256Key(keyBuffer, label = "dek") {
  if (!Buffer.isBuffer(keyBuffer) || keyBuffer.length !== 32) {
    throw new TypeError(`${label} must be a 32-byte (256-bit) Buffer.`);
  }
}

export function buildRecordAad({
  tenant_id,
  institution_id,
  device_id,
  action_id,
  event_id,
  payload_digest
}) {
  const canonical = JSON.stringify({
    v: 1,
    tenant_id: requireNonEmpty(tenant_id, "tenant_id"),
    institution_id: requireNonEmpty(institution_id, "institution_id"),
    device_id: requireNonEmpty(device_id, "device_id"),
    action_id: requireNonEmpty(action_id, "action_id"),
    event_id: requireNonEmpty(event_id, "event_id"),
    payload_digest: requireNonEmpty(payload_digest, "payload_digest")
  });
  return Buffer.from(canonical, "utf8");
}

/**
 * Encrypts sensitive local educational JSON payloads at rest using AES-256-GCM
 * with row-bound AAD so ciphertext cannot be transplanted across records or devices.
 */
export function encryptLocalRecordAtRest({
  plaintextJson,
  keyId,
  dek,
  aadContext
}) {
  const jsonText = requireNonEmpty(plaintextJson, "plaintextJson");
  const activeKeyId = requireNonEmpty(keyId, "keyId");
  assertAes256Key(dek, "dek");

  const iv = randomBytes(IV_BYTES);
  const aad = buildRecordAad(aadContext);
  const cipher = createCipheriv(AT_REST_CIPHER_ALGORITHM, dek, iv, {
    authTagLength: TAG_BYTES
  });
  cipher.setAAD(aad);

  const ciphertext = Buffer.concat([
    cipher.update(jsonText, "utf8"),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();

  return JSON.stringify({
    __encrypted_at_rest: true,
    alg: AT_REST_CIPHER_ALGORITHM,
    key_id: activeKeyId,
    iv: iv.toString("base64url"),
    tag: authTag.toString("base64url"),
    ct: ciphertext.toString("base64url")
  });
}

/**
 * Decrypts and authenticates an AES-256-GCM encrypted at-rest envelope.
 * Fails closed on key mismatch, AAD tampering, or ciphertext modification.
 */
export function decryptLocalRecordAtRest({
  encryptedEnvelopeJson,
  resolveDekByKeyId,
  aadContext
}) {
  const raw = requireNonEmpty(encryptedEnvelopeJson, "encryptedEnvelopeJson");
  if (typeof resolveDekByKeyId !== "function") {
    throw new TypeError("resolveDekByKeyId must be a function.");
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Corrupt encrypted at-rest envelope JSON.");
  }

  if (!parsed || parsed.__encrypted_at_rest !== true || parsed.alg !== AT_REST_CIPHER_ALGORITHM) {
    throw new Error("Record is not a valid AES-256-GCM encrypted at-rest envelope.");
  }

  const keyId = requireNonEmpty(parsed.key_id, "envelope.key_id");
  const dek = resolveDekByKeyId(keyId);
  if (!dek) {
    throw new Error(`Data encryption key "${keyId}" is unavailable or destroyed (crypto-shredded).`);
  }

  let plaintext = null;
  try {
    assertAes256Key(dek, `dek(${keyId})`);

    const iv = Buffer.from(requireNonEmpty(parsed.iv, "envelope.iv"), "base64url");
    const tag = Buffer.from(requireNonEmpty(parsed.tag, "envelope.tag"), "base64url");
    const ct = Buffer.from(requireNonEmpty(parsed.ct, "envelope.ct"), "base64url");

    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
      throw new Error("Invalid IV or authentication tag length in encrypted at-rest envelope.");
    }

    const aad = buildRecordAad(aadContext);
    const decipher = createDecipheriv(AT_REST_CIPHER_ALGORITHM, dek, iv, {
      authTagLength: TAG_BYTES
    });
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);

    try {
      plaintext = Buffer.concat([
        decipher.update(ct),
        decipher.final()
      ]);
      return plaintext.toString("utf8");
    } catch {
      throw new Error("At-rest AEAD integrity verification failed: local record tampered or AAD mismatch.");
    }
  } finally {
    if (Buffer.isBuffer(plaintext)) {
      plaintext.fill(0);
    }
    if (Buffer.isBuffer(dek)) {
      dek.fill(0);
    }
  }
}
