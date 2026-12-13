import { createPublicKey, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";

export const OFFLINE_AUTHORITY_SNAPSHOT_DOMAIN = "uep.offline.authority_snapshot.v1";
export const DEFAULT_MAX_OFFLINE_VALIDITY_MS = 24 * 60 * 60 * 1000; // 24 hours

export const AUTHORITY_SNAPSHOT_STATUS = Object.freeze({
  VERIFIED: "VERIFIED",
  EXPIRED: "EXPIRED",
  REVOKED: "REVOKED",
  STALE_REVISION: "STALE_REVISION",
  CLOCK_ROLLBACK_DETECTED: "CLOCK_ROLLBACK_DETECTED",
  SCOPE_OR_OPERATION_DENIED: "SCOPE_OR_OPERATION_DENIED",
  INVALID_SIGNATURE: "INVALID_SIGNATURE",
  MALFORMED: "MALFORMED"
});

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireIsoTimestamp(value, fieldName) {
  const text = requireNonEmpty(value, fieldName);
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) {
    throw new TypeError(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return { text, ms };
}

function canonicalize(value) {
  return JSON.stringify(value, (_, item) => {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      return Object.keys(item)
        .sort()
        .reduce((acc, key) => {
          acc[key] = item[key];
          return acc;
        }, {});
    }
    return item;
  });
}

export function buildCanonicalAuthoritySnapshotPayload({
  snapshot_id,
  tenant_id,
  institution_id,
  device_id,
  actor_ref,
  policy_ref = "default-institutional-offline-policy",
  policy_version = "1.0.0",
  authority_revision,
  allowed_operations,
  issued_at,
  expires_at,
  key_id
}) {
  const snapshotId = requireNonEmpty(snapshot_id, "snapshot_id");
  const tenantId = requireNonEmpty(tenant_id, "tenant_id");
  const institutionId = requireNonEmpty(institution_id, "institution_id");
  const deviceId = requireNonEmpty(device_id, "device_id");
  const actorRef = requireNonEmpty(actor_ref, "actor_ref");
  const policyRef = requireNonEmpty(policy_ref, "policy_ref");
  const policyVersion = requireNonEmpty(policy_version, "policy_version");
  const keyId = requireNonEmpty(key_id, "key_id");
  const issued = requireIsoTimestamp(issued_at, "issued_at");
  const expires = requireIsoTimestamp(expires_at, "expires_at");

  if (!Number.isSafeInteger(authority_revision) || authority_revision <= 0) {
    throw new TypeError("authority_revision must be a positive safe integer.");
  }
  if (expires.ms <= issued.ms) {
    throw new TypeError("expires_at must be strictly after issued_at.");
  }
  if (!Array.isArray(allowed_operations) || allowed_operations.length === 0) {
    throw new TypeError("allowed_operations must be a non-empty array.");
  }

  const normalizedOps = [
    ...new Set(allowed_operations.map((op) => requireNonEmpty(op, "allowed_operation")))
  ].sort();

  return canonicalize({
    domain: OFFLINE_AUTHORITY_SNAPSHOT_DOMAIN,
    snapshot_id: snapshotId,
    tenant_id: tenantId,
    institution_id: institutionId,
    device_id: deviceId,
    actor_ref: actorRef,
    policy_ref: policyRef,
    policy_version: policyVersion,
    authority_revision,
    allowed_operations: normalizedOps,
    issued_at: issued.text,
    expires_at: expires.text,
    key_id: keyId
  });
}

export function signOfflineAuthoritySnapshot({
  privateKey,
  key_id,
  snapshot_id,
  tenant_id,
  institution_id,
  device_id,
  actor_ref,
  policy_ref = "default-institutional-offline-policy",
  policy_version = "1.0.0",
  authority_revision,
  allowed_operations,
  issued_at,
  expires_at
}) {
  if (!privateKey) {
    throw new TypeError("privateKey is required to sign an offline authority snapshot.");
  }

  const canonical = buildCanonicalAuthoritySnapshotPayload({
    snapshot_id,
    tenant_id,
    institution_id,
    device_id,
    actor_ref,
    policy_ref,
    policy_version,
    authority_revision,
    allowed_operations,
    issued_at,
    expires_at,
    key_id
  });

  const normalizedOps = [...new Set(allowed_operations.map((op) => op.trim()))].sort();
  const signature = cryptoSign(
    null,
    Buffer.from(canonical, "utf8"),
    privateKey
  ).toString("base64url");

  return Object.freeze({
    snapshot_version: "1.0.0",
    algorithm: "Ed25519",
    key_id: key_id.trim(),
    snapshot_id: snapshot_id.trim(),
    tenant_id: tenant_id.trim(),
    institution_id: institution_id.trim(),
    device_id: device_id.trim(),
    actor_ref: actor_ref.trim(),
    policy_ref: policy_ref.trim(),
    policy_version: policy_version.trim(),
    authority_revision,
    allowed_operations: Object.freeze(normalizedOps),
    issued_at: issued_at.trim(),
    expires_at: expires_at.trim(),
    signature
  });
}

/**
 * Verifies Ed25519-signed institutional offline authority snapshots with:
 * - Tenant, institution, device, actor, and operation scope enforcement
 * - Bounded maximum offline validity window enforcement
 * - Monotonic clock rollback high-water-mark protection
 * - Revocation and authority revision freshness checks
 */
export function createSqliteAuthorityHighWaterMarkStore(db, { scopeKey = "default-device" } = {}) {
  if (!db || typeof db.exec !== "function" || typeof db.prepare !== "function") {
    throw new TypeError("A valid SQLite database instance is required.");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS offline_authority_high_water_marks (
      scope_key TEXT PRIMARY KEY CHECK (length(trim(scope_key)) > 0),
      clock_high_water_mark_iso TEXT,
      min_authority_revision INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
  `);
  const getStmt = db.prepare(
    "SELECT clock_high_water_mark_iso, min_authority_revision FROM offline_authority_high_water_marks WHERE scope_key = ?"
  );
  const upsertStmt = db.prepare(`
    INSERT INTO offline_authority_high_water_marks (
      scope_key, clock_high_water_mark_iso, min_authority_revision, updated_at
    ) VALUES (?, ?, ?, ?)
    ON CONFLICT(scope_key) DO UPDATE SET
      clock_high_water_mark_iso = excluded.clock_high_water_mark_iso,
      min_authority_revision = excluded.min_authority_revision,
      updated_at = excluded.updated_at
  `);

  return Object.freeze({
    readState() {
      const row = getStmt.get(scopeKey);
      if (!row) {
        return { clock_high_water_mark_iso: null, min_authority_revision: 1 };
      }
      return {
        clock_high_water_mark_iso: row.clock_high_water_mark_iso ?? null,
        min_authority_revision: Number(row.min_authority_revision ?? 1)
      };
    },
    writeState({ clock_high_water_mark_iso = null, min_authority_revision = 1 } = {}) {
      upsertStmt.run(
        scopeKey,
        clock_high_water_mark_iso,
        Math.max(1, Number(min_authority_revision) || 1),
        new Date().toISOString()
      );
    }
  });
}

export function createOfflineAuthoritySnapshotVerifier({
  resolveAuthorityPublicKey,
  isSnapshotRevoked = async () => false,
  nowFn = () => new Date().toISOString(),
  maxOfflineValidityMs = DEFAULT_MAX_OFFLINE_VALIDITY_MS,
  allowedClockJitterMs = 5_000,
  initialHighWaterMarkIso = null,
  highWaterMarkStore = null
}) {
  if (typeof resolveAuthorityPublicKey !== "function") {
    throw new TypeError("resolveAuthorityPublicKey must be a function.");
  }
  if (!Number.isFinite(maxOfflineValidityMs) || maxOfflineValidityMs <= 0) {
    throw new TypeError("maxOfflineValidityMs must be a positive number.");
  }

  const persistedInitial = highWaterMarkStore && typeof highWaterMarkStore.readState === "function" ? highWaterMarkStore.readState() : null;
  const seedIso = persistedInitial?.clock_high_water_mark_iso ?? initialHighWaterMarkIso;
  let highWaterMarkMs =
    typeof seedIso === "string" && Number.isFinite(Date.parse(seedIso))
      ? Date.parse(seedIso)
      : null;
  let persistedMinRevision = Math.max(1, Number(persistedInitial?.min_authority_revision ?? 1));

  function persistHighWaterState() {
    if (highWaterMarkStore && typeof highWaterMarkStore.writeState === "function") {
      highWaterMarkStore.writeState({
        clock_high_water_mark_iso: highWaterMarkMs === null ? null : new Date(highWaterMarkMs).toISOString(),
        min_authority_revision: persistedMinRevision
      });
    }
  }

  function observeTrustedTimestamp(timestampMs) {
    if (Number.isFinite(timestampMs)) {
      if (highWaterMarkMs === null || timestampMs > highWaterMarkMs) {
        highWaterMarkMs = timestampMs;
        persistHighWaterState();
      }
    }
  }

  function getClockHighWaterMark() {
    return highWaterMarkMs === null ? null : new Date(highWaterMarkMs).toISOString();
  }

  async function verifySnapshot({
    snapshot,
    expected_tenant_id,
    expected_institution_id,
    expected_device_id,
    expected_actor_ref,
    required_operation,
    minimum_authority_revision = 1
  }) {
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.MALFORMED,
        reason: "Missing structured offline authority snapshot."
      });
    }

    if (snapshot.algorithm !== "Ed25519") {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.MALFORMED,
        reason: `Unsupported snapshot algorithm: ${String(snapshot.algorithm)}`
      });
    }

    let canonical;
    try {
      canonical = buildCanonicalAuthoritySnapshotPayload(snapshot);
    } catch (err) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.MALFORMED,
        reason: `Malformed authority snapshot: ${err.message}`
      });
    }

    const issuedMs = Date.parse(snapshot.issued_at);
    const expiresMs = Date.parse(snapshot.expires_at);
    if (expiresMs - issuedMs > maxOfflineValidityMs) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.MALFORMED,
        reason: `Authority snapshot validity window (${expiresMs - issuedMs}ms) exceeds maximum allowed (${maxOfflineValidityMs}ms).`
      });
    }

    if (snapshot.tenant_id !== expected_tenant_id) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.SCOPE_OR_OPERATION_DENIED,
        reason: "Authority snapshot tenant_id mismatch."
      });
    }
    if (snapshot.institution_id !== expected_institution_id) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.SCOPE_OR_OPERATION_DENIED,
        reason: "Authority snapshot institution_id mismatch."
      });
    }
    if (snapshot.device_id !== expected_device_id) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.SCOPE_OR_OPERATION_DENIED,
        reason: "Authority snapshot device_id mismatch."
      });
    }
    if (expected_actor_ref && snapshot.actor_ref !== expected_actor_ref) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.SCOPE_OR_OPERATION_DENIED,
        reason: "Authority snapshot actor_ref mismatch."
      });
    }
    if (
      required_operation &&
      (!Array.isArray(snapshot.allowed_operations) ||
        !snapshot.allowed_operations.includes(required_operation))
    ) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.SCOPE_OR_OPERATION_DENIED,
        reason: `Operation "${required_operation}" is not authorized by offline authority snapshot.`
      });
    }

    const effectiveMinRevision = Math.max(minimum_authority_revision, persistedMinRevision);
    if (
      typeof snapshot.authority_revision !== "number" ||
      snapshot.authority_revision < effectiveMinRevision
    ) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.STALE_REVISION,
        reason: `Authority snapshot revision ${snapshot.authority_revision} is stale (minimum ${minimum_authority_revision}).`
      });
    }

    // Verify cryptographic authenticity before advancing or trusting snapshot timestamps
    if (typeof snapshot.signature !== "string" || snapshot.signature.trim().length === 0) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.INVALID_SIGNATURE,
        reason: "Missing authority snapshot signature."
      });
    }

    const keyRecord = await resolveAuthorityPublicKey({
      tenant_id: expected_tenant_id,
      institution_id: expected_institution_id,
      key_id: snapshot.key_id
    });
    if (!keyRecord || keyRecord.revoked === true) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.INVALID_SIGNATURE,
        reason: "Authority snapshot signing key is unknown or revoked."
      });
    }

    const rawKey =
      typeof keyRecord === "object" && "publicKey" in keyRecord ? keyRecord.publicKey : keyRecord;
    let pubKey;
    try {
      pubKey = typeof rawKey === "string" ? createPublicKey(rawKey) : rawKey;
    } catch (err) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.INVALID_SIGNATURE,
        reason: `Invalid authority public key: ${err.message}`
      });
    }

    let signatureValid = false;
    try {
      signatureValid = cryptoVerify(
        null,
        Buffer.from(canonical, "utf8"),
        pubKey,
        Buffer.from(snapshot.signature, "base64url")
      );
    } catch {
      signatureValid = false;
    }

    if (!signatureValid) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.INVALID_SIGNATURE,
        reason: "Authority snapshot Ed25519 signature verification failed."
      });
    }

    // Authenticated snapshot issued_at anchors the minimum monotonic clock floor
    observeTrustedTimestamp(issuedMs);

    const nowMs = Date.parse(nowFn());
    if (!Number.isFinite(nowMs)) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.MALFORMED,
        reason: "Device clock returned invalid timestamp."
      });
    }

    if (highWaterMarkMs !== null && nowMs + allowedClockJitterMs < highWaterMarkMs) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.CLOCK_ROLLBACK_DETECTED,
        reason: `Device clock rollback detected: current=${new Date(nowMs).toISOString()}, high_water_mark=${new Date(highWaterMarkMs).toISOString()}.`
      });
    }

    observeTrustedTimestamp(nowMs);

    if (expiresMs <= nowMs) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.EXPIRED,
        reason: "Offline authority snapshot has expired."
      });
    }

    if (await isSnapshotRevoked(snapshot.snapshot_id)) {
      return Object.freeze({
        verified: false,
        status: AUTHORITY_SNAPSHOT_STATUS.REVOKED,
        reason: `Offline authority snapshot ${snapshot.snapshot_id} is revoked.`
      });
    }

    if (snapshot.authority_revision > persistedMinRevision) {
      persistedMinRevision = snapshot.authority_revision;
      persistHighWaterState();
    }
    return Object.freeze({
      verified: true,
      status: AUTHORITY_SNAPSHOT_STATUS.VERIFIED,
      snapshot_id: snapshot.snapshot_id,
      policy_ref: snapshot.policy_ref,
      policy_version: snapshot.policy_version,
      authority_revision: snapshot.authority_revision,
      expires_at: snapshot.expires_at,
      verified_at: new Date(nowMs).toISOString()
    });
  }

  return Object.freeze({
    verifySnapshot,
    observeTrustedTimestamp: (iso) => observeTrustedTimestamp(Date.parse(iso)),
    getClockHighWaterMark
  });
}
