import { createHash, createPublicKey, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";

export const SERVER_DISPOSITION_PROOF_DOMAIN = "uep.offline.server_disposition.v1";

const ALLOWED_DISPOSITIONS = new Set([
  "ACCEPTED",
  "REJECTED",
  "QUARANTINED",
  "PENDING"
]);

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireIsoTimestamp(value, fieldName) {
  const text = requireNonEmptyString(value, fieldName);
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) {
    throw new TypeError(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return { text, ms: parsed };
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

export function buildCanonicalDispositionPayload({
  tenant_id,
  institution_id,
  action_id,
  event_id,
  idempotency_key,
  payload_digest,
  server_submission_id,
  disposition,
  server_evidence_ref,
  authority_revision = null,
  key_id,
  issued_at,
  expires_at
}) {
  const tenantId = requireNonEmptyString(tenant_id, "tenant_id");
  const institutionId = requireNonEmptyString(institution_id, "institution_id");
  const actionId = requireNonEmptyString(action_id, "action_id");
  const eventId = requireNonEmptyString(event_id, "event_id");
  const idempotencyKey = requireNonEmptyString(idempotency_key, "idempotency_key");
  const payloadDigest = requireNonEmptyString(payload_digest, "payload_digest");
  const submissionId = requireNonEmptyString(server_submission_id, "server_submission_id");
  const disp = requireNonEmptyString(disposition, "disposition");
  const evidenceRef = requireNonEmptyString(server_evidence_ref, "server_evidence_ref");
  const keyId = requireNonEmptyString(key_id, "key_id");
  const issued = requireIsoTimestamp(issued_at, "issued_at");
  const expires = requireIsoTimestamp(expires_at, "expires_at");

  if (!ALLOWED_DISPOSITIONS.has(disp)) {
    throw new TypeError(`Unsupported disposition: ${disp}`);
  }
  if (expires.ms <= issued.ms) {
    throw new TypeError("expires_at must be strictly later than issued_at.");
  }
  if (
    authority_revision !== null &&
    (!Number.isSafeInteger(authority_revision) || authority_revision <= 0)
  ) {
    throw new TypeError("authority_revision must be null or a positive safe integer.");
  }

  return canonicalize({
    domain: SERVER_DISPOSITION_PROOF_DOMAIN,
    tenant_id: tenantId,
    institution_id: institutionId,
    action_id: actionId,
    event_id: eventId,
    idempotency_key: idempotencyKey,
    payload_digest: payloadDigest,
    server_submission_id: submissionId,
    disposition: disp,
    server_evidence_ref: evidenceRef,
    authority_revision,
    key_id: keyId,
    issued_at: issued.text,
    expires_at: expires.text
  });
}

export function signServerDispositionProof({
  privateKey,
  key_id,
  tenant_id,
  institution_id,
  action_id,
  event_id,
  idempotency_key,
  payload_digest,
  server_submission_id,
  disposition,
  server_evidence_ref,
  authority_revision = null,
  issued_at,
  expires_at
}) {
  if (!privateKey) {
    throw new TypeError("privateKey is required to sign a server disposition proof.");
  }
  const canonicalPayload = buildCanonicalDispositionPayload({
    tenant_id,
    institution_id,
    action_id,
    event_id,
    idempotency_key,
    payload_digest,
    server_submission_id,
    disposition,
    server_evidence_ref,
    authority_revision,
    key_id,
    issued_at,
    expires_at
  });

  const signature = cryptoSign(
    null,
    Buffer.from(canonicalPayload, "utf8"),
    privateKey
  ).toString("base64url");

  return Object.freeze({
    proof_version: "1.0.0",
    algorithm: "Ed25519",
    key_id: key_id.trim(),
    tenant_id: tenant_id.trim(),
    institution_id: institution_id.trim(),
    action_id: action_id.trim(),
    event_id: event_id.trim(),
    idempotency_key: idempotency_key.trim(),
    payload_digest: payload_digest.trim(),
    server_submission_id: server_submission_id.trim(),
    disposition: disposition.trim(),
    server_evidence_ref: server_evidence_ref.trim(),
    authority_revision,
    issued_at: issued_at.trim(),
    expires_at: expires_at.trim(),
    signature
  });
}

/**
 * Creates an Ed25519 cryptographic verifier for UEP server-issued disposition proofs
 * with built-in proof replay detection and strict authority-revision fencing.
 */
export function createSqliteDispositionReplayStore(db) {
  if (!db || typeof db.exec !== "function" || typeof db.prepare !== "function") {
    throw new TypeError("A valid SQLite database instance is required.");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS offline_consumed_disposition_proofs (
      proof_fingerprint TEXT PRIMARY KEY CHECK (length(proof_fingerprint) = 64),
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      action_id TEXT NOT NULL,
      server_submission_id TEXT NOT NULL,
      disposition TEXT NOT NULL,
      key_id TEXT NOT NULL,
      consumed_at TEXT NOT NULL
    );
  `);
  const selectStmt = db.prepare(
    "SELECT proof_fingerprint FROM offline_consumed_disposition_proofs WHERE proof_fingerprint = ?"
  );
  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO offline_consumed_disposition_proofs (
      proof_fingerprint, tenant_id, institution_id, action_id,
      server_submission_id, disposition, key_id, consumed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  return Object.freeze({
    hasConsumedProof(fingerprint) {
      return Boolean(selectStmt.get(fingerprint));
    },
    recordConsumedProof(fingerprint, meta = {}) {
      insertStmt.run(
        fingerprint,
        meta.tenant_id ?? "unknown",
        meta.institution_id ?? "unknown",
        meta.action_id ?? "unknown",
        meta.server_submission_id ?? "unknown",
        meta.disposition ?? "UNKNOWN",
        meta.key_id ?? "unknown",
        meta.consumed_at ?? new Date().toISOString()
      );
    }
  });
}

export function createCryptographicServerDispositionVerifier({
  resolveVerificationKey,
  nowFn = () => new Date().toISOString(),
  maxClockSkewMs = 60_000,
  preventProofReplay = true,
  replayStore = null
}) {
  if (typeof resolveVerificationKey !== "function") {
    throw new TypeError("resolveVerificationKey must be a function.");
  }
  if (typeof nowFn !== "function") {
    throw new TypeError("nowFn must be a function.");
  }

  const consumedProofDigests = new Set();

  return async function verifyServerDisposition({
    action,
    localScope,
    server_submission_id,
    disposition,
    server_evidence_ref,
    disposition_proof,
    observed_authority_revision
  }) {
    if (!action || typeof action !== "object") {
      return Object.freeze({ verified: false, reason: "Missing local action record." });
    }
    if (!disposition_proof || typeof disposition_proof !== "object" || Array.isArray(disposition_proof)) {
      return Object.freeze({
        verified: false,
        reason: "Missing structured cryptographic disposition_proof object."
      });
    }

    if (disposition_proof.algorithm !== "Ed25519") {
      return Object.freeze({
        verified: false,
        reason: `Unsupported disposition proof algorithm: ${String(disposition_proof.algorithm)}`
      });
    }

    const expectedTenant = localScope?.tenant_id ?? action.tenant_id;
    const expectedInstitution =
      localScope?.institution_id ?? action.record_owner_institution_id ?? action.institution_id;

    if (disposition_proof.tenant_id !== expectedTenant) {
      return Object.freeze({
        verified: false,
        reason: `Proof tenant_id mismatch: expected ${expectedTenant}, got ${disposition_proof.tenant_id}`
      });
    }
    if (disposition_proof.institution_id !== expectedInstitution) {
      return Object.freeze({
        verified: false,
        reason: `Proof institution_id mismatch: expected ${expectedInstitution}, got ${disposition_proof.institution_id}`
      });
    }
    if (disposition_proof.action_id !== action.action_id) {
      return Object.freeze({
        verified: false,
        reason: `Proof action_id mismatch: expected ${action.action_id}, got ${disposition_proof.action_id}`
      });
    }
    if (disposition_proof.event_id !== action.event_id) {
      return Object.freeze({
        verified: false,
        reason: `Proof event_id mismatch: expected ${action.event_id}, got ${disposition_proof.event_id}`
      });
    }
    if (disposition_proof.idempotency_key !== action.idempotency_key) {
      return Object.freeze({
        verified: false,
        reason: "Proof idempotency_key does not match local action."
      });
    }
    if (disposition_proof.payload_digest !== action.payload_digest) {
      return Object.freeze({
        verified: false,
        reason: "Proof payload_digest does not match local action digest."
      });
    }
    if (disposition_proof.server_submission_id !== server_submission_id) {
      return Object.freeze({
        verified: false,
        reason: `Proof server_submission_id mismatch: expected ${server_submission_id}, got ${disposition_proof.server_submission_id}`
      });
    }
    if (disposition_proof.disposition !== disposition) {
      return Object.freeze({
        verified: false,
        reason: `Proof disposition mismatch: expected ${disposition}, got ${disposition_proof.disposition}`
      });
    }
    if (disposition_proof.server_evidence_ref !== server_evidence_ref) {
      return Object.freeze({
        verified: false,
        reason: "Proof server_evidence_ref does not match reconciliation request."
      });
    }

    if (
      typeof action.authority_revision === "number" &&
      (typeof disposition_proof.authority_revision !== "number" ||
        disposition_proof.authority_revision < action.authority_revision)
    ) {
      return Object.freeze({
        verified: false,
        reason: `Proof authority_revision (${disposition_proof.authority_revision}) is missing or predates action revision (${action.authority_revision}).`
      });
    }

    if (
      typeof observed_authority_revision === "number" &&
      typeof disposition_proof.authority_revision === "number" &&
      disposition_proof.authority_revision < observed_authority_revision
    ) {
      return Object.freeze({
        verified: false,
        reason: `Proof authority_revision ${disposition_proof.authority_revision} predates observed revision ${observed_authority_revision}.`
      });
    }

    let canonicalPayload;
    try {
      canonicalPayload = buildCanonicalDispositionPayload({
        tenant_id: disposition_proof.tenant_id,
        institution_id: disposition_proof.institution_id,
        action_id: disposition_proof.action_id,
        event_id: disposition_proof.event_id,
        idempotency_key: disposition_proof.idempotency_key,
        payload_digest: disposition_proof.payload_digest,
        server_submission_id: disposition_proof.server_submission_id,
        disposition: disposition_proof.disposition,
        server_evidence_ref: disposition_proof.server_evidence_ref,
        authority_revision: disposition_proof.authority_revision ?? null,
        key_id: disposition_proof.key_id,
        issued_at: disposition_proof.issued_at,
        expires_at: disposition_proof.expires_at
      });
    } catch (error) {
      return Object.freeze({
        verified: false,
        reason: `Malformed disposition proof metadata: ${error.message}`
      });
    }

    const nowMs = Date.parse(nowFn());
    const issuedMs = Date.parse(disposition_proof.issued_at);
    const expiresMs = Date.parse(disposition_proof.expires_at);

    if (!Number.isFinite(nowMs)) {
      return Object.freeze({ verified: false, reason: "Verifier clock returned invalid timestamp." });
    }
    if (issuedMs > nowMs + maxClockSkewMs) {
      return Object.freeze({
        verified: false,
        reason: "Disposition proof issued_at is in the future beyond allowed clock skew."
      });
    }
    if (expiresMs <= nowMs) {
      return Object.freeze({
        verified: false,
        reason: "Disposition proof has expired."
      });
    }

    if (typeof disposition_proof.signature !== "string" || disposition_proof.signature.trim().length === 0) {
      return Object.freeze({
        verified: false,
        reason: "Missing disposition proof signature."
      });
    }

    const proofFingerprint = createHash("sha256")
      .update(`${canonicalPayload}|${disposition_proof.signature}`)
      .digest("hex");

    const alreadyConsumed = consumedProofDigests.has(proofFingerprint) || (replayStore && (await replayStore.hasConsumedProof(proofFingerprint)) === true);
    if (preventProofReplay && alreadyConsumed) {
      return Object.freeze({
        verified: false,
        reason: "Disposition proof replay detected: proof has already been consumed."
      });
    }

    const keyRecord = await resolveVerificationKey({
      tenant_id: expectedTenant,
      institution_id: expectedInstitution,
      key_id: disposition_proof.key_id
    });

    if (!keyRecord) {
      return Object.freeze({
        verified: false,
        reason: `No trusted key found for tenant=${expectedTenant}, institution=${expectedInstitution}, key_id=${disposition_proof.key_id}`
      });
    }

    if (typeof keyRecord === "object" && keyRecord !== null && keyRecord.revoked === true) {
      return Object.freeze({
        verified: false,
        reason: `Verification key ${disposition_proof.key_id} is revoked.`
      });
    }

    const rawPublicKey =
      typeof keyRecord === "object" && keyRecord !== null && "publicKey" in keyRecord
        ? keyRecord.publicKey
        : keyRecord;

    let publicKeyObject;
    try {
      publicKeyObject =
        typeof rawPublicKey === "string" ? createPublicKey(rawPublicKey) : rawPublicKey;
    } catch (error) {
      return Object.freeze({
        verified: false,
        reason: `Invalid public key material: ${error.message}`
      });
    }

    let validSignature = false;
    try {
      validSignature = cryptoVerify(
        null,
        Buffer.from(canonicalPayload, "utf8"),
        publicKeyObject,
        Buffer.from(disposition_proof.signature, "base64url")
      );
    } catch {
      validSignature = false;
    }

    if (!validSignature) {
      return Object.freeze({
        verified: false,
        reason: "Ed25519 signature verification failed for disposition proof."
      });
    }

    if (preventProofReplay) {
      consumedProofDigests.add(proofFingerprint);
      if (replayStore && typeof replayStore.recordConsumedProof === "function") {
        await replayStore.recordConsumedProof(proofFingerprint, {
          tenant_id: expectedTenant,
          institution_id: expectedInstitution,
          action_id: action.action_id,
          server_submission_id,
          disposition,
          key_id: disposition_proof.key_id,
          consumed_at: new Date(nowMs).toISOString()
        });
      }
    }

    return Object.freeze({
      verified: true,
      key_id: disposition_proof.key_id,
      verified_at: new Date(nowMs).toISOString()
    });
  };
}
