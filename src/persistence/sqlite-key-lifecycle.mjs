import { createHash, randomUUID } from "node:crypto";
import canonicalize from "canonicalize";
import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";

export const KEY_ROLES = Object.freeze({
  POLICY_PUBLICATION: "policy_publication",
  POLICY_APPROVAL: "policy_approval",
  REVOCATION_ATTESTATION: "revocation_attestation",
  DECISION_AUTHORITY: "decision_authority",
  SERVICE_IDENTITY: "service_identity"
});

export const KEY_STATUS = Object.freeze({
  PENDING: "pending",
  ACTIVE: "active",
  ROTATED: "rotated",
  SUSPENDED: "suspended",
  RETIRED: "retired",
  REVOKED: "revoked"
});

export const ALLOWED_KEY_ALGORITHMS = Object.freeze(["RS256", "ES256", "EdDSA"]);

const FORBIDDEN_PRIVATE_JWK_FIELDS = Object.freeze(["d", "p", "q", "dp", "dq", "qi", "oth", "k"]);

const ALLOWED_TRANSITIONS = Object.freeze({
  [KEY_STATUS.PENDING]: new Set([KEY_STATUS.ACTIVE, KEY_STATUS.REVOKED]),
  [KEY_STATUS.ACTIVE]: new Set([KEY_STATUS.ROTATED, KEY_STATUS.SUSPENDED, KEY_STATUS.RETIRED, KEY_STATUS.REVOKED]),
  [KEY_STATUS.SUSPENDED]: new Set([KEY_STATUS.ACTIVE, KEY_STATUS.RETIRED, KEY_STATUS.REVOKED]),
  [KEY_STATUS.ROTATED]: new Set([KEY_STATUS.RETIRED, KEY_STATUS.REVOKED]),
  [KEY_STATUS.RETIRED]: new Set([]),
  [KEY_STATUS.REVOKED]: new Set([])
});

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }
  for (const child of Object.values(value)) {
    deepFreeze(child);
  }
  return Object.freeze(value);
}

export function assertPublicJwkOnly(publicJwk) {
  if (publicJwk === null || typeof publicJwk !== "object" || Array.isArray(publicJwk)) {
    throw new TypeError("publicJwk must be a JWK object");
  }
  const serialized = JSON.stringify(publicJwk);
  if (serialized.includes("PRIVATE KEY")) {
    throw new Error("Private key material is prohibited in key lifecycle storage");
  }
  for (const field of FORBIDDEN_PRIVATE_JWK_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(publicJwk, field) && publicJwk[field] !== undefined) {
      throw new Error(`Private JWK parameter "${field}" is prohibited in key lifecycle storage`);
    }
  }
  if (!nonEmptyString(publicJwk.kty)) {
    throw new TypeError("publicJwk must declare a valid kty");
  }
}

export function computePublicJwkThumbprint(publicJwk) {
  assertPublicJwkOnly(publicJwk);
  const canonical = canonicalize(publicJwk);
  if (typeof canonical !== "string") {
    throw new TypeError("Unable to canonicalize publicJwk");
  }
  return `sha256:${createHash("sha256").update(canonical, "utf8").digest("hex")}`;
}

function mapKeyRow(row) {
  if (!row) return null;
  return deepFreeze({
    key_id: row.key_id,
    authority_ref: row.authority_ref,
    owner_actor_ref: row.owner_actor_ref,
    key_role: row.key_role,
    scope_type: row.scope_type,
    tenant_id: row.tenant_id,
    institution_id: row.institution_id ?? null,
    platform_system_scope: row.platform_system_scope ?? null,
    algorithm: row.algorithm,
    public_jwk: JSON.parse(row.public_jwk_json),
    public_key_thumbprint: row.public_key_thumbprint,
    status: row.status,
    compromise_revoked: row.compromise_revoked === 1,
    valid_from: row.valid_from,
    valid_until: row.valid_until,
    registered_at: row.registered_at,
    updated_at: row.updated_at
  });
}

function mapEventRow(row) {
  return deepFreeze({
    event_ref: row.event_ref,
    key_id: row.key_id,
    event_type: row.event_type,
    from_status: row.from_status ?? null,
    to_status: row.to_status,
    actor_ref: row.actor_ref,
    authority_ref: row.authority_ref,
    reason: row.reason,
    occurred_at: row.occurred_at
  });
}

export function createSqliteKeyLifecycleRepository(database) {
  if (database === null || typeof database !== "object" || typeof database.prepare !== "function") {
    throw new TypeError("A SQLite database handle is required");
  }

  const insertKeyStmt = database.prepare(`
    INSERT INTO authority_signing_keys (
      key_id, authority_ref, owner_actor_ref, key_role,
      scope_type, tenant_id, institution_id, platform_system_scope,
      algorithm, public_jwk_json, public_key_thumbprint,
      status, compromise_revoked, valid_from, valid_until,
      registered_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
  `);

  const insertEventStmt = database.prepare(`
    INSERT INTO authority_signing_key_events (
      event_ref, key_id, event_type, from_status, to_status,
      actor_ref, authority_ref, reason, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const selectKeyStmt = database.prepare("SELECT * FROM authority_signing_keys WHERE key_id = ?");
  const selectKeysByAuthorityStmt = database.prepare(`
    SELECT * FROM authority_signing_keys
    WHERE tenant_id = ? AND authority_ref = ?
    ORDER BY registered_at ASC, key_id ASC
  `);
  const selectEventsStmt = database.prepare(`
    SELECT * FROM authority_signing_key_events
    WHERE key_id = ?
    ORDER BY occurred_at ASC, rowid ASC
  `);
  const updateKeyStatusStmt = database.prepare(`
    UPDATE authority_signing_keys
    SET status = ?,
        compromise_revoked = ?,
        valid_until = COALESCE(?, valid_until),
        updated_at = ?
    WHERE key_id = ?
  `);

  function getSigningKey(keyId) {
    if (!nonEmptyString(keyId)) return null;
    return mapKeyRow(selectKeyStmt.get(keyId));
  }

  function listSigningKeysByAuthority({ tenantId, authorityRef }) {
    if (!nonEmptyString(tenantId) || !nonEmptyString(authorityRef)) {
      return deepFreeze([]);
    }
    return deepFreeze(selectKeysByAuthorityStmt.all(tenantId, authorityRef).map(mapKeyRow));
  }

  function listKeyLifecycleEvents(keyId) {
    if (!nonEmptyString(keyId)) {
      return deepFreeze([]);
    }
    return deepFreeze(selectEventsStmt.all(keyId).map(mapEventRow));
  }

  function registerSigningKey({
    keyId,
    authorityRef,
    ownerActorRef,
    keyRole,
    scopeType,
    tenantId,
    institutionId = null,
    platformSystemScope = null,
    algorithm,
    publicJwk,
    validFrom,
    validUntil,
    actorRef,
    reason = "Initial key enrollment",
    occurredAt
  }) {
    if (!nonEmptyString(keyId) || !nonEmptyString(authorityRef) || !nonEmptyString(ownerActorRef)) {
      throw new TypeError("keyId, authorityRef, and ownerActorRef are required");
    }
    if (!Object.values(KEY_ROLES).includes(keyRole)) {
      throw new TypeError(`Unsupported keyRole: ${keyRole}`);
    }
    if (!ALLOWED_KEY_ALGORITHMS.includes(algorithm)) {
      throw new TypeError(`Unsupported key algorithm: ${algorithm}`);
    }
    if (!nonEmptyString(tenantId) || !nonEmptyString(actorRef) || !nonEmptyString(occurredAt)) {
      throw new TypeError("tenantId, actorRef, and occurredAt are required");
    }

    assertPublicJwkOnly(publicJwk);
    const thumbprint = computePublicJwkThumbprint(publicJwk);
    const publicJwkJson = JSON.stringify({ ...publicJwk, kid: keyId, alg: algorithm });

    database.exec("BEGIN IMMEDIATE");
    try {
      insertKeyStmt.run(
        keyId, authorityRef, ownerActorRef, keyRole,
        scopeType, tenantId, institutionId, platformSystemScope,
        algorithm, publicJwkJson, thumbprint,
        KEY_STATUS.PENDING, validFrom, validUntil, occurredAt, occurredAt
      );
      insertEventStmt.run(
        `key-evt:${randomUUID()}`, keyId, "registered", null, KEY_STATUS.PENDING,
        actorRef, authorityRef, reason, occurredAt
      );
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    return getSigningKey(keyId);
  }

  function transitionSigningKey({
    keyId,
    targetStatus,
    actorRef,
    authorityRef,
    reason,
    occurredAt,
    compromise = false,
    newValidUntil = null
  }) {
    const existing = getSigningKey(keyId);
    if (!existing) {
      throw new Error(`Unknown signing key: ${keyId}`);
    }
    if (existing.authority_ref !== authorityRef) {
      throw new Error(`Authority ${authorityRef} does not own key ${keyId}`);
    }
    if (existing.compromise_revoked && targetStatus === KEY_STATUS.ACTIVE) {
      throw new Error(`Compromised key ${keyId} cannot be reactivated`);
    }

    const permitted = ALLOWED_TRANSITIONS[existing.status];
    if (!permitted || !permitted.has(targetStatus)) {
      throw new Error(`Invalid key lifecycle transition from ${existing.status} to ${targetStatus}`);
    }

    const nextCompromise =
      existing.compromise_revoked || (targetStatus === KEY_STATUS.REVOKED && compromise === true) ? 1 : 0;

    let eventType = targetStatus;
    if (existing.status === KEY_STATUS.SUSPENDED && targetStatus === KEY_STATUS.ACTIVE) {
      eventType = "reinstated";
    } else if (targetStatus === KEY_STATUS.ACTIVE) {
      eventType = "activated";
    } else if (targetStatus === KEY_STATUS.REVOKED && nextCompromise === 1) {
      eventType = "compromise_revoked";
    }

    database.exec("BEGIN IMMEDIATE");
    try {
      updateKeyStatusStmt.run(targetStatus, nextCompromise, newValidUntil, occurredAt, keyId);
      insertEventStmt.run(
        `key-evt:${randomUUID()}`, keyId, eventType, existing.status, targetStatus,
        actorRef, authorityRef, reason, occurredAt
      );
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    return getSigningKey(keyId);
  }

  function rotateSigningKey({
    currentKeyId,
    replacementKey,
    actorRef,
    authorityRef,
    reason = "Scheduled key rotation",
    occurredAt
  }) {
    const existing = getSigningKey(currentKeyId);
    if (!existing) {
      throw new Error(`Unknown signing key: ${currentKeyId}`);
    }
    if (existing.authority_ref !== authorityRef) {
      throw new Error(`Authority ${authorityRef} does not own key ${currentKeyId}`);
    }
    if (existing.status !== KEY_STATUS.ACTIVE) {
      throw new Error(`Only an active key can be rotated (current status: ${existing.status})`);
    }
    if (!replacementKey || replacementKey.keyId === currentKeyId) {
      throw new TypeError("Replacement key must have a distinct keyId");
    }

    registerSigningKey({
      ...replacementKey,
      authorityRef,
      actorRef,
      reason: `${reason} (replacement enrollment)`,
      occurredAt
    });

    transitionSigningKey({
      keyId: replacementKey.keyId,
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef,
      authorityRef,
      reason: `${reason} (replacement activation)`,
      occurredAt
    });

    const rotatedPrevious = transitionSigningKey({
      keyId: currentKeyId,
      targetStatus: KEY_STATUS.ROTATED,
      actorRef,
      authorityRef,
      reason,
      occurredAt,
      newValidUntil: occurredAt
    });

    return deepFreeze({
      previousKey: rotatedPrevious,
      activeKey: getSigningKey(replacementKey.keyId)
    });
  }

  const insertEnvelopeStmt = database.prepare(`
    INSERT INTO governance_signed_envelopes (
      envelope_ref, artifact_type, target_ref, tenant_id,
      authority_ref, key_id, envelope_json, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const selectEnvelopeStmt = database.prepare(`
    SELECT * FROM governance_signed_envelopes
    WHERE tenant_id = ? AND artifact_type = ? AND target_ref = ?
  `);

  function recordSignedGovernanceEnvelope({
    envelopeRef,
    artifactType,
    targetRef,
    tenantId,
    envelope,
    recordedAt
  }) {
    if (
      !nonEmptyString(envelopeRef) ||
      !nonEmptyString(artifactType) ||
      !nonEmptyString(targetRef) ||
      !nonEmptyString(tenantId) ||
      !envelope ||
      typeof envelope !== "object" ||
      !nonEmptyString(envelope.key_id) ||
      !nonEmptyString(envelope.authority_ref) ||
      !nonEmptyString(recordedAt)
    ) {
      throw new TypeError("Valid signed governance envelope metadata is required");
    }

    insertEnvelopeStmt.run(
      envelopeRef,
      artifactType,
      targetRef,
      tenantId,
      envelope.authority_ref,
      envelope.key_id,
      JSON.stringify(envelope),
      recordedAt
    );

    return getSignedGovernanceEnvelope({ tenantId, artifactType, targetRef });
  }

  function getSignedGovernanceEnvelope({ tenantId, artifactType, targetRef }) {
    if (!nonEmptyString(tenantId) || !nonEmptyString(artifactType) || !nonEmptyString(targetRef)) {
      return null;
    }
    const row = selectEnvelopeStmt.get(tenantId, artifactType, targetRef);
    if (!row) return null;
    return deepFreeze({
      envelope_ref: row.envelope_ref,
      artifact_type: row.artifact_type,
      target_ref: row.target_ref,
      tenant_id: row.tenant_id,
      authority_ref: row.authority_ref,
      key_id: row.key_id,
      envelope: JSON.parse(row.envelope_json),
      recorded_at: row.recorded_at
    });
  }

  return registerProductionProvenance(Object.freeze({
    getSigningKey,
    listSigningKeysByAuthority,
    listKeyLifecycleEvents,
    registerSigningKey,
    transitionSigningKey,
    rotateSigningKey,
    recordSignedGovernanceEnvelope,
    getSignedGovernanceEnvelope
  }), {
    kind: PROVENANCE_KIND.KEY_LIFECYCLE_REPOSITORY,
    sourceModule: "src/persistence/sqlite-key-lifecycle.mjs",
    ownerToken: database
  });
}
