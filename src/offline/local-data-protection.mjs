import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { assertDeviceKeyProvider } from "./device-key-provider.mjs";

export const LOCAL_DATA_PROTECTION_VERSION = "1.0.0";
export const LOCAL_CIPHER_ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export const LOCAL_DATA_CLASSIFICATION = Object.freeze({
  EDUCATIONAL_RECORD: "educational_record",
  ATTENDANCE_RECORD: "attendance_record",
  SAFEGUARDING_SENSITIVE: "safeguarding_sensitive",
  OPERATIONAL_METADATA: "operational_metadata"
});

const CLASSIFICATION_SET = new Set(Object.values(LOCAL_DATA_CLASSIFICATION));

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function zeroizeBuffer(buf) {
  if (Buffer.isBuffer(buf)) {
    buf.fill(0);
  }
}

export function buildLocalProtectionAad({
  tenant_id,
  institution_id,
  device_id,
  action_id,
  event_id,
  payload_digest,
  data_classification
}) {
  const classification = requireNonEmpty(data_classification, "data_classification");
  if (!CLASSIFICATION_SET.has(classification)) {
    throw new TypeError(`Unsupported data_classification: ${classification}`);
  }

  const canonical = JSON.stringify({
    v: 1,
    tenant_id: requireNonEmpty(tenant_id, "tenant_id"),
    institution_id: requireNonEmpty(institution_id, "institution_id"),
    device_id: requireNonEmpty(device_id, "device_id"),
    action_id: requireNonEmpty(action_id, "action_id"),
    event_id: requireNonEmpty(event_id, "event_id"),
    payload_digest: requireNonEmpty(payload_digest, "payload_digest"),
    data_classification: classification
  });

  return Buffer.from(canonical, "utf8");
}

/**
 * Creates a LocalDataProtection boundary backed by a DeviceKeyProvider.
 * Sensitive data is encrypted with a per-record 256-bit DEK wrapped by the
 * DeviceKeyProvider and authenticated with row- and scope-bound AAD.
 */
export function createLocalDataProtection({
  deviceKeyProvider,
  allowEphemeralTestProvider = false,
  requireHardwareBacked = false
}) {
  const provider = assertDeviceKeyProvider(deviceKeyProvider, {
    allowEphemeralTestProvider,
    requireHardwareBacked
  });

  function protectRecord({
    plaintext,
    aadContext,
    wrappingKeyId
  }) {
    const plainTextStr =
      typeof plaintext === "string"
        ? requireNonEmpty(plaintext, "plaintext")
        : JSON.stringify(plaintext);
    if (typeof plainTextStr !== "string" || plainTextStr.length === 0) {
      throw new TypeError("plaintext must produce non-empty content.");
    }

    const aad = buildLocalProtectionAad(aadContext);
    const dek = randomBytes(32);
    const iv = randomBytes(IV_LENGTH);

    try {
      const wrappedDek = provider.wrapDataKey({
        ...(typeof wrappingKeyId === "string" && wrappingKeyId.trim().length > 0
          ? { key_id: wrappingKeyId.trim() }
          : {}),
        plaintext_dek: dek
      });

      const cipher = createCipheriv(LOCAL_CIPHER_ALGORITHM, dek, iv, {
        authTagLength: TAG_LENGTH
      });
      cipher.setAAD(aad);

      const ciphertext = Buffer.concat([
        cipher.update(plainTextStr, "utf8"),
        cipher.final()
      ]);
      const authTag = cipher.getAuthTag();

      return Object.freeze({
        protection_version: LOCAL_DATA_PROTECTION_VERSION,
        algorithm: LOCAL_CIPHER_ALGORITHM,
        data_classification: aadContext.data_classification.trim(),
        wrapped_dek: wrappedDek,
        iv: iv.toString("base64url"),
        tag: authTag.toString("base64url"),
        ciphertext: ciphertext.toString("base64url")
      });
    } finally {
      zeroizeBuffer(dek);
    }
  }

  function unprotectRecord({
    protectedRecord,
    aadContext
  }) {
    if (!protectedRecord || typeof protectedRecord !== "object") {
      throw new TypeError("protectedRecord must be an object.");
    }
    if (
      protectedRecord.protection_version !== LOCAL_DATA_PROTECTION_VERSION ||
      protectedRecord.algorithm !== LOCAL_CIPHER_ALGORITHM
    ) {
      throw new Error("Unsupported or unrecognized protected record format.");
    }

    const dek = provider.unwrapDataKey(protectedRecord.wrapped_dek);
    let decrypted = null;
    try {
      if (!Buffer.isBuffer(dek) || dek.length !== 32) {
        throw new Error("DeviceKeyProvider.unwrapDataKey did not return a valid 32-byte DEK.");
      }

      const aad = buildLocalProtectionAad({
        ...aadContext,
        data_classification:
          aadContext?.data_classification ?? protectedRecord.data_classification
      });

      const iv = Buffer.from(requireNonEmpty(protectedRecord.iv, "protectedRecord.iv"), "base64url");
      const tag = Buffer.from(requireNonEmpty(protectedRecord.tag, "protectedRecord.tag"), "base64url");
      const ct = Buffer.from(
        requireNonEmpty(protectedRecord.ciphertext, "protectedRecord.ciphertext"),
        "base64url"
      );

      if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
        throw new Error("Invalid IV or authentication tag length in protected record.");
      }

      const decipher = createDecipheriv(LOCAL_CIPHER_ALGORITHM, dek, iv, {
        authTagLength: TAG_LENGTH
      });
      decipher.setAAD(aad);
      decipher.setAuthTag(tag);

      decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
      return decrypted.toString("utf8");
    } catch (error) {
      if (
        error instanceof TypeError ||
        error.message === "DeviceKeyProvider.unwrapDataKey did not return a valid 32-byte DEK." ||
        error.message === "Invalid IV or authentication tag length in protected record."
      ) {
        throw error;
      }
      throw new Error(
        "LocalDataProtection integrity failure: ciphertext, tag, or AAD verification failed."
      );
    } finally {
      zeroizeBuffer(decrypted);
      zeroizeBuffer(dek);
    }
  }

  function rewrapRecord({
    protectedRecord,
    aadContext,
    newWrappingKeyId
  }) {
    const plaintext = unprotectRecord({ protectedRecord, aadContext });
    return protectRecord({
      plaintext,
      aadContext,
      wrappingKeyId: newWrappingKeyId
    });
  }

  return Object.freeze({
    getProviderCapabilities: () => provider.getCapabilities(),
    protectRecord,
    unprotectRecord,
    rewrapRecord
  });
}
