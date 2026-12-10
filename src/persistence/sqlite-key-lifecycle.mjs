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

export const ARTIFACT_TYPE_REQUIRED_ROLE = Object.freeze({
  policy_publication: KEY_ROLES.POLICY_PUBLICATION,
  policy_approval: KEY_ROLES.POLICY_APPROVAL,
  policy_revocation: KEY_ROLES.REVOCATION_ATTESTATION,
  decision_evidence: KEY_ROLES.DECISION_AUTHORITY,
  decision_revocation: KEY_ROLES.REVOCATION_ATTESTATION
});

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

function parseStrictUtcTimestamp(value, label = "timestamp") {
  if (!nonEmptyString(value) || !value.endsWith("Z")) {
    throw new TypeError(`${label} must be an ISO-8601 UTC timestamp ending in Z`);
  }
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) {
    throw new TypeError(`${label} must be a valid ISO-8601 UTC date`);
  }
  return ts;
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

export function assertPublicJwkOnly(publicJwk, expectedAlgorithm = null) {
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
  if (publicJwk.kty === "OKP") {
    if (publicJwk.crv !== "Ed25519" || !nonEmptyString(publicJwk.x)) {
      throw new TypeError("OKP publicJwk must specify crv Ed25519 and x");
    }
    if (expectedAlgorithm && expectedAlgorithm !== "EdDSA") {
      throw new TypeError(`OKP Ed25519 JWK is incompatible with algorithm ${expectedAlgorithm}`);
    }
  } else if (publicJwk.kty === "EC") {
    if (publicJwk.crv !== "P-256" || !nonEmptyString(publicJwk.x) || !nonEmptyString(publicJwk.y)) {
      throw new TypeError("EC publicJwk must specify crv P-256, x, and y");
    }
    if (expectedAlgorithm && expectedAlgorithm !== "ES256") {
      throw new TypeError(`EC P-256 JWK is incompatible with algorithm ${expectedAlgorithm}`);
    }
  } else if (publicJwk.kty === "RSA") {
    if (!nonEmptyString(publicJwk.n) || !nonEmptyString(publicJwk.e)) {
      throw new TypeError("RSA publicJwk must specify n and e");
    }
    if (expectedAlgorithm && expectedAlgorithm !== "RS256") {
      throw new TypeError(`RSA JWK is incompatible with algorithm ${expectedAlgorithm}`);
    }
  } else {
    throw new TypeError(`Unsupported JWK key type: ${publicJwk.kty}`);
  }
}

export function computePublicJwkThumbprint(publicJwk) {
  assertPublicJwkOnly(publicJwk);
  let rfc7638Members;
  if (publicJwk.kty === "OKP") {
    rfc7638Members = { crv: publicJwk.crv, kty: publicJwk.kty, x: publicJwk.x };
  } else if (publicJwk.kty === "EC") {
    rfc7638Members = { crv: publicJwk.crv, kty: publicJwk.kty, x: publicJwk.x, y: publicJwk.y };
  } else {
    rfc7638Members = { e: publicJwk.e, kty: publicJwk.kty, n: publicJwk.n };
  }
  const canonical = canonicalize(rfc7638Members);
  if (typeof canonical !== "string") {
    throw new TypeError("Unable to canonicalize RFC 7638 JWK members");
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
    WHERE key_id = ? AND status = ?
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

  function insertKeyAndAuditInCurrentTx({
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
    if (
      !nonEmptyString(keyId) ||
      !nonEmptyString(authorityRef) ||
      !nonEmptyString(ownerActorRef) ||
      !Object.values(KEY_ROLES).includes(keyRole) ||
      !["tenant", "institution", "platform_system"].includes(scopeType) ||
      !nonEmptyString(tenantId) ||
      !ALLOWED_KEY_ALGORITHMS.includes(algorithm) ||
      !nonEmptyString(actorRef) ||
      !nonEmptyString(reason)
    ) {
      throw new TypeError("Valid signing key registration metadata is required");
    }

    const validFromTs = parseStrictUtcTimestamp(validFrom, "validFrom");
    const validUntilTs = parseStrictUtcTimestamp(validUntil, "validUntil");
    parseStrictUtcTimestamp(occurredAt, "occurredAt");
    if (validUntilTs <= validFromTs) {
      throw new RangeError("validUntil must be strictly greater than validFrom");
    }

    assertPublicJwkOnly(publicJwk, algorithm);
    const thumbprint = computePublicJwkThumbprint(publicJwk);
    const publicJwkJson = canonicalize(publicJwk);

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
  }

  function transitionKeyInCurrentTx({
    keyId,
    targetStatus,
    expectedCurrentStatus = null,
    actorRef,
    authorityRef,
    reason,
    occurredAt,
    compromise = false,
    newValidUntil = null
  }) {
    if (!nonEmptyString(keyId) || !nonEmptyString(actorRef) || !nonEmptyString(authorityRef) || !nonEmptyString(reason)) {
      throw new TypeError("Valid signing key transition metadata is required");
    }
    parseStrictUtcTimestamp(occurredAt, "occurredAt");
    if (newValidUntil !== null) {
      parseStrictUtcTimestamp(newValidUntil, "newValidUntil");
    }

    const existing = getSigningKey(keyId);
    if (!existing) {
      throw new Error(`Unknown signing key: ${keyId}`);
    }
    if (expectedCurrentStatus !== null && existing.status !== expectedCurrentStatus) {
      throw new Error(`Concurrent key state conflict for ${keyId}: expected ${expectedCurrentStatus}, found ${existing.status}`);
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

    const updateInfo = updateKeyStatusStmt.run(
      targetStatus,
      nextCompromise,
      newValidUntil,
      occurredAt,
      keyId,
      existing.status
    );
    if (!updateInfo || updateInfo.changes !== 1) {
      throw new Error(`Concurrent modification detected while transitioning key ${keyId}`);
    }

    insertEventStmt.run(
      `key-evt:${randomUUID()}`, keyId, eventType, existing.status, targetStatus,
      actorRef, authorityRef, reason, occurredAt
    );
  }

  function assertCurrentTenantAuthorityRevision({
    tenantId,
    expectedAuthorityRevision
  }) {
    if (
      !nonEmptyString(tenantId) ||
      !Number.isSafeInteger(expectedAuthorityRevision) ||
      expectedAuthorityRevision < 1
    ) {
      throw new TypeError(
        "A tenant ID and positive expected authority revision are required"
      );
    }

    const current = database.prepare(`
      SELECT tenant_id, revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get(tenantId);

    if (!current) {
      throw new Error(
        `Tenant authority revision is missing for ${tenantId}`
      );
    }

    if (
      current.tenant_id !== tenantId ||
      !Number.isSafeInteger(current.revision) ||
      current.revision !== expectedAuthorityRevision
    ) {
      throw new Error(
        `Stale or invalid tenant authority revision for ${tenantId}: expected ${expectedAuthorityRevision}, found ${current.revision}`
      );
    }
  }

  function registerSigningKey(params) {
    database.exec("BEGIN IMMEDIATE");
    try {
      assertCurrentTenantAuthorityRevision({
        tenantId: params.tenantId,
        expectedAuthorityRevision: params.expectedAuthorityRevision
      });
      insertKeyAndAuditInCurrentTx(params);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    return getSigningKey(params.keyId);
  }

  function transitionSigningKey(params) {
    database.exec("BEGIN IMMEDIATE");
    try {
      assertCurrentTenantAuthorityRevision({
        tenantId: params.tenantId,
        expectedAuthorityRevision: params.expectedAuthorityRevision
      });
      transitionKeyInCurrentTx(params);
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
    return getSigningKey(params.keyId);
  }

  function bootstrapSigningKey(params) {
    const {
      tenantId,
      expectedAuthorityRevision,
      authorityRef,
      keyId,
      actorRef,
      reason = "Governed trust-anchor bootstrap",
      occurredAt
    } = params;

    database.exec("BEGIN IMMEDIATE");
    try {
      // Must remain the first database operation in this transaction.
      assertCurrentTenantAuthorityRevision({
        tenantId,
        expectedAuthorityRevision
      });

      const existingKeys = listSigningKeysByAuthority({
        tenantId,
        authorityRef
      });

      if (existingKeys.length > 0) {
        throw new Error(
          `Authority ${authorityRef} already has enrolled signing keys; bootstrap is single-use`
        );
      }

      insertKeyAndAuditInCurrentTx({
        ...params,
        reason: `${reason} (bootstrap enrollment)`
      });

      transitionKeyInCurrentTx({
        keyId,
        expectedCurrentStatus: KEY_STATUS.PENDING,
        targetStatus: KEY_STATUS.ACTIVE,
        actorRef,
        authorityRef,
        reason: `${reason} (bootstrap activation)`,
        occurredAt
      });

      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    return getSigningKey(keyId);
  }

  function rotateSigningKey({
    tenantId,
    expectedAuthorityRevision,
    currentKeyId,
    replacementKey,
    actorRef,
    authorityRef,
    reason = "Scheduled key rotation",
    occurredAt
  }) {
    if (!replacementKey || typeof replacementKey !== "object" || replacementKey.keyId === currentKeyId) {
      throw new TypeError("Replacement key must have a distinct keyId");
    }

    database.exec("BEGIN IMMEDIATE");
    try {
      assertCurrentTenantAuthorityRevision({
        tenantId,
        expectedAuthorityRevision
      });
      const existing = getSigningKey(currentKeyId);
      if (!existing) {
        throw new Error(`Unknown signing key: ${currentKeyId}`);
      }
      if (existing.tenant_id !== tenantId) {
        throw new Error(
          `Signing key ${currentKeyId} does not belong to tenant ${tenantId}`
        );
      }

      if (existing.authority_ref !== authorityRef) {
        throw new Error(`Authority ${authorityRef} does not own key ${currentKeyId}`);
      }

        if (replacementKey.ownerActorRef !== existing.owner_actor_ref) {
          throw new Error(
            "Replacement signing key must preserve the existing key owner"
          );
        }

      if (existing.status !== KEY_STATUS.ACTIVE) {
        throw new Error(
          `Only an active key can be rotated (current status: ${existing.status})`
        );
      }

      if (replacementKey.tenantId !== tenantId) {
        throw new Error(
          "Replacement signing key must belong to the fenced tenant"
        );
      }

      if (replacementKey.scopeType !== existing.scope_type) {
        throw new Error(
          "Replacement signing key must preserve the existing key scope type"
        );
      }

      if ((replacementKey.institutionId ?? null) !== (existing.institution_id ?? null)) {
        throw new Error(
          "Replacement signing key must preserve the existing institution scope"
        );
      }

      if ((replacementKey.platformSystemScope ?? null) !== (existing.platform_system_scope ?? null)) {
        throw new Error(
          "Replacement signing key must preserve the existing platform-system scope"
        );
      }

      if (replacementKey.keyRole !== existing.key_role) {
        throw new Error(
          "Replacement signing key must preserve the existing key role"
        );
      }

      insertKeyAndAuditInCurrentTx({
        ...replacementKey,
        authorityRef,
        actorRef,
        reason: `${reason} (replacement enrollment)`,
        occurredAt
      });

      transitionKeyInCurrentTx({
        keyId: replacementKey.keyId,
        expectedCurrentStatus: KEY_STATUS.PENDING,
        targetStatus: KEY_STATUS.ACTIVE,
        actorRef,
        authorityRef,
        reason: `${reason} (replacement activation)`,
        occurredAt
      });

      transitionKeyInCurrentTx({
        keyId: currentKeyId,
        expectedCurrentStatus: KEY_STATUS.ACTIVE,
        targetStatus: KEY_STATUS.ROTATED,
        actorRef,
        authorityRef,
        reason,
        occurredAt,
        newValidUntil: occurredAt
      });


      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    return deepFreeze({
      previousKey: getSigningKey(currentKeyId),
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

  function validateEnvelopePersistenceIntegrity({
    artifactType,
    targetRef,
    tenantId,
    envelope,
    requireActiveKey = false
  }) {
    const requiredRole = ARTIFACT_TYPE_REQUIRED_ROLE[artifactType];
    if (!requiredRole) {
      throw new TypeError(`Unsupported governance artifact type: ${artifactType}`);
    }
    if (!envelope.payload || typeof envelope.payload !== "object" || Array.isArray(envelope.payload)) {
      throw new TypeError("Signed governance envelope must contain an object payload");
    }
    if (nonEmptyString(envelope.artifact_type) && envelope.artifact_type !== artifactType) {
      throw new Error(`Envelope artifact_type "${envelope.artifact_type}" does not match "${artifactType}"`);
    }

    const keyRecord = getSigningKey(envelope.key_id);
    if (!keyRecord) {
      throw new Error(`Unknown signing key referenced by envelope: ${envelope.key_id}`);
    }
    if (keyRecord.authority_ref !== envelope.authority_ref) {
      throw new Error(`Envelope authority_ref "${envelope.authority_ref}" does not match key owner "${keyRecord.authority_ref}"`);
    }
    if (keyRecord.tenant_id !== tenantId) {
      throw new Error(`Signing key tenant "${keyRecord.tenant_id}" does not match record tenant "${tenantId}"`);
    }
    if (keyRecord.key_role !== requiredRole) {
      throw new Error(`Signing key role "${keyRecord.key_role}" cannot sign artifact type "${artifactType}"`);
    }
    if (requireActiveKey === true) {
      if (keyRecord.compromise_revoked === true) {
        throw new Error(`Signing key "${envelope.key_id}" is compromise-revoked`);
      }
      if (keyRecord.status !== KEY_STATUS.ACTIVE) {
        throw new Error(`Signing key "${envelope.key_id}" is not active (status: ${keyRecord.status})`);
      }
    }

    const payload = envelope.payload;
    if (nonEmptyString(payload.tenant_id) && payload.tenant_id !== tenantId) {
      throw new Error(`Envelope payload tenant_id "${payload.tenant_id}" does not match "${tenantId}"`);
    }
    if (nonEmptyString(payload.tenant_scope) && payload.tenant_scope !== tenantId) {
      throw new Error(`Envelope payload tenant_scope "${payload.tenant_scope}" does not match "${tenantId}"`);
    }

    const payloadTargetRef =
      artifactType === "policy_publication" ? payload.publication_event_ref
      : artifactType === "policy_approval" ? payload.approval_ref
      : artifactType === "decision_evidence" ? payload.decision_id
      : payload.target_ref;

    if (payloadTargetRef !== targetRef) {
      throw new Error(`Envelope payload target "${payloadTargetRef}" does not match targetRef "${targetRef}"`);
    }
  }

  function recordSignedGovernanceEnvelope({
    envelopeRef,
    artifactType,
    targetRef,
    tenantId,
    envelope,
    recordedAt,
    expectedAuthorityRevision,
    requireActiveKey = false
  }) {
    if (
      !nonEmptyString(envelopeRef) ||
      !nonEmptyString(artifactType) ||
      !nonEmptyString(targetRef) ||
      !nonEmptyString(tenantId) ||
      !envelope ||
      typeof envelope !== "object" ||
      !nonEmptyString(envelope.key_id) ||
      !nonEmptyString(envelope.authority_ref)
    ) {
      throw new TypeError("Valid signed governance envelope metadata is required");
    }
    parseStrictUtcTimestamp(recordedAt, "recordedAt");

    database.exec("BEGIN IMMEDIATE");
    try {
      if (expectedAuthorityRevision !== undefined) {
        assertCurrentTenantAuthorityRevision({
          tenantId,
          expectedAuthorityRevision
        });
      }

      validateEnvelopePersistenceIntegrity({
        artifactType,
        targetRef,
        tenantId,
        envelope,
        requireActiveKey
      });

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

      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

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
    bootstrapSigningKey,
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
