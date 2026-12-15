import { randomUUID } from "node:crypto";
import {
  computePublicJwkThumbprint,
  KEY_ROLES,
  KEY_STATUS
} from "./sqlite-key-lifecycle.mjs";
import {
  PROVENANCE_KIND,
  registerProductionProvenance
} from "../security/production-provenance.mjs";
import { PHASE42_EVIDENCE_STAGES } from "../../scripts/phase42-evidence-attestation.mjs";

const ALLOWED_STAGES = Object.freeze([...PHASE42_EVIDENCE_STAGES, "INSTITUTIONAL_JOURNEY"]);

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function strictTimestamp(value, name) {
  if (!nonEmptyString(value) || !value.endsWith("Z")) {
    throw new TypeError(`${name} must be an ISO-8601 UTC timestamp`);
  }

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) {
    throw new TypeError(`${name} must be a valid UTC timestamp`);
  }

  return timestamp;
}

function freeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }

  for (const child of Object.values(value)) freeze(child);
  return Object.freeze(value);
}

function mapAuthorization(row, events) {
  if (!row) return null;

  const orderedEvents = events.map((event) => ({
    event_ref: event.event_ref,
    authorization_ref: event.authorization_ref,
    tenant_id: event.tenant_id,
    event_type: event.event_type,
    actor_ref: event.actor_ref,
    reason: event.reason,
    occurred_at: event.occurred_at
  }));

  const latestEvent = orderedEvents.at(-1) ?? null;

  return freeze({
    authorization_ref: row.authorization_ref,
    tenant_id: row.tenant_id,
    institution_id: row.institution_id,
    evidence_key_id: row.evidence_key_id,
    evidence_key_thumbprint: row.evidence_key_thumbprint,
    verifier_id: row.verifier_id,
    verifier_organization: row.verifier_organization ?? null,
    allowed_stages: JSON.parse(row.allowed_stages_json),
    not_before: row.not_before,
    not_after: row.not_after,
    governance_key_id: row.governance_key_id,
    authority_ref: row.authority_ref,
    authorization_envelope: JSON.parse(row.authorization_envelope_json),
    created_by_actor_ref: row.created_by_actor_ref,
    created_at: row.created_at,
    status: latestEvent?.event_type === "revoked" ? "revoked" : "active",
    events: orderedEvents
  });
}

export function createSqliteInstitutionalEvidenceAuthorizationRepository(database) {
  if (
    !database ||
    typeof database !== "object" ||
    typeof database.prepare !== "function"
  ) {
    throw new TypeError("A SQLite database handle is required");
  }

  const selectAuthorization = database.prepare(`
    SELECT *
    FROM institutional_evidence_authorizations
    WHERE authorization_ref = ?
  `);

  const selectEvents = database.prepare(`
    SELECT *
    FROM institutional_evidence_authorization_events
    WHERE authorization_ref = ?
    ORDER BY occurred_at ASC, rowid ASC
  `);

  const selectEvidenceKey = database.prepare(`
    SELECT *
    FROM authority_signing_keys
    WHERE key_id = ?
  `);

  const insertAuthorization = database.prepare(`
    INSERT INTO institutional_evidence_authorizations (
      authorization_ref,
      tenant_id,
      institution_id,
      evidence_key_id,
      evidence_key_thumbprint,
      verifier_id,
      verifier_organization,
      allowed_stages_json,
      not_before,
      not_after,
      governance_key_id,
      authority_ref,
      authorization_envelope_json,
      created_by_actor_ref,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEvent = database.prepare(`
    INSERT INTO institutional_evidence_authorization_events (
      event_ref,
      authorization_ref,
      tenant_id,
      event_type,
      actor_ref,
      reason,
      occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  function assertAuthorityRevision(tenantId, expectedAuthorityRevision) {
    if (
      !nonEmptyString(tenantId) ||
      !Number.isSafeInteger(expectedAuthorityRevision) ||
      expectedAuthorityRevision < 1
    ) {
      throw new TypeError("A tenant and positive authority revision are required");
    }

    const current = database.prepare(`
      SELECT revision
      FROM tenant_authority_revisions
      WHERE tenant_id = ?
    `).get(tenantId);

    if (!current || current.revision !== expectedAuthorityRevision) {
      throw new Error(
        `Stale tenant authority revision: expected ${expectedAuthorityRevision}, found ${current?.revision ?? "missing"}`
      );
    }
  }

  function getAuthorization(authorizationRef) {
    if (!nonEmptyString(authorizationRef)) return null;

    return mapAuthorization(
      selectAuthorization.get(authorizationRef),
      selectEvents.all(authorizationRef)
    );
  }

  function listAuthorizations({ tenantId, institutionId } = {}) {
    if (!nonEmptyString(tenantId)) return freeze([]);

    const rows = nonEmptyString(institutionId)
      ? database.prepare(`
          SELECT *
          FROM institutional_evidence_authorizations
          WHERE tenant_id = ? AND institution_id = ?
          ORDER BY created_at ASC, authorization_ref ASC
        `).all(tenantId, institutionId)
      : database.prepare(`
          SELECT *
          FROM institutional_evidence_authorizations
          WHERE tenant_id = ?
          ORDER BY created_at ASC, authorization_ref ASC
        `).all(tenantId);

    return freeze(rows.map((row) =>
      mapAuthorization(row, selectEvents.all(row.authorization_ref))
    ));
  }

  function authorizeEvidenceSigner({
    authorizationRef = `evidence-auth:${randomUUID()}`,
    tenantId,
    institutionId,
    evidenceKeyId,
    verifierId,
    verifierOrganization,
    allowedStages,
    notBefore,
    notAfter,
    governanceKeyId,
    authorityRef,
    authorizationEnvelope,
    actorRef,
    reason,
    createdAt,
    expectedAuthorityRevision
  } = {}) {
    if (
      ![
        authorizationRef,
        tenantId,
        institutionId,
        evidenceKeyId,
        verifierId,
        verifierOrganization,
        governanceKeyId,
        authorityRef,
        actorRef,
        reason
      ].every(nonEmptyString)
    ) {
      throw new TypeError("Evidence authorization identity and audit metadata are required");
    }

    if (evidenceKeyId === governanceKeyId) {
      throw new Error("Evidence and governance signing keys must be distinct");
    }

    if (!Array.isArray(allowedStages) || allowedStages.length === 0) {
      throw new TypeError("At least one authorized evidence stage is required");
    }

    const stages = [...allowedStages];

    if (
      stages.some((stage) => !ALLOWED_STAGES.includes(stage)) ||
      new Set(stages).size !== stages.length
    ) {
      throw new TypeError("Evidence authorization contains invalid or duplicate stages");
    }

    stages.sort();

    const notBeforeMs = strictTimestamp(notBefore, "notBefore");
    const notAfterMs = strictTimestamp(notAfter, "notAfter");
    strictTimestamp(createdAt, "createdAt");

    if (notAfterMs <= notBeforeMs) {
      throw new RangeError("notAfter must be later than notBefore");
    }

    if (
      !authorizationEnvelope ||
      typeof authorizationEnvelope !== "object" ||
      authorizationEnvelope.key_id !== governanceKeyId ||
      authorizationEnvelope.authority_ref !== authorityRef
    ) {
      throw new TypeError("A matching signed governance authorization envelope is required");
    }

    database.exec("BEGIN IMMEDIATE");

    try {
      // This must remain the first database operation in this transaction.
      assertAuthorityRevision(tenantId, expectedAuthorityRevision);

      const evidenceKey = selectEvidenceKey.get(evidenceKeyId);
      const governanceKey = selectEvidenceKey.get(governanceKeyId);

      if (!evidenceKey || !governanceKey) {
        throw new Error("Evidence or governance signing key does not exist");
      }

      if (
        evidenceKey.tenant_id !== tenantId ||
        evidenceKey.scope_type !== "institution" ||
        evidenceKey.institution_id !== institutionId ||
        evidenceKey.algorithm !== "EdDSA" ||
        evidenceKey.public_jwk_json === undefined
      ) {
        throw new Error("Evidence signing key has an invalid tenant, institution, or algorithm");
      }

      if (
        evidenceKey.status !== KEY_STATUS.ACTIVE ||
        evidenceKey.compromise_revoked === 1
      ) {
        throw new Error("Evidence signing key is not active and uncompromised");
      }

      const evidenceJwk = JSON.parse(evidenceKey.public_jwk_json);
      if (evidenceJwk.kty !== "OKP" || evidenceJwk.crv !== "Ed25519") {
        throw new Error("Evidence signing key must be an Ed25519 public key");
      }

      const thumbprint = computePublicJwkThumbprint(evidenceJwk);

      if (
        governanceKey.tenant_id !== tenantId ||
        governanceKey.authority_ref !== authorityRef ||
        governanceKey.key_role !== KEY_ROLES.POLICY_APPROVAL ||
        governanceKey.status !== KEY_STATUS.ACTIVE ||
        governanceKey.compromise_revoked === 1
      ) {
        throw new Error("Governance authorization key is not an active policy approval key");
      }

      const createdAtMs = Date.parse(createdAt);
      const evidenceKeyValidFrom = Date.parse(evidenceKey.valid_from);
      const evidenceKeyValidUntil = Date.parse(evidenceKey.valid_until);
      const governanceKeyValidFrom = Date.parse(governanceKey.valid_from);
      const governanceKeyValidUntil = Date.parse(governanceKey.valid_until);

      if (
        !Number.isFinite(createdAtMs) ||
        !Number.isFinite(evidenceKeyValidFrom) ||
        !Number.isFinite(evidenceKeyValidUntil) ||
        !Number.isFinite(governanceKeyValidFrom) ||
        !Number.isFinite(governanceKeyValidUntil) ||
        evidenceKeyValidFrom >= evidenceKeyValidUntil ||
        governanceKeyValidFrom >= governanceKeyValidUntil
      ) {
        throw new Error("Signing keys contain invalid validity timestamps");
      }

      if (
        notBeforeMs < evidenceKeyValidFrom ||
        notAfterMs > evidenceKeyValidUntil
      ) {
        throw new Error("Authorization validity exceeds evidence key validity");
      }

      if (
        createdAtMs < governanceKeyValidFrom ||
        createdAtMs >= governanceKeyValidUntil
      ) {
        throw new Error("Governance authorization key is outside its validity window");
      }

      insertAuthorization.run(
        authorizationRef,
        tenantId,
        institutionId,
        evidenceKeyId,
        thumbprint,
        verifierId,
        verifierOrganization,
        JSON.stringify(stages),
        notBefore,
        notAfter,
        governanceKeyId,
        authorityRef,
        JSON.stringify(authorizationEnvelope),
        actorRef,
        createdAt
      );

      insertEvent.run(
        `evidence-auth-event:${randomUUID()}`,
        authorizationRef,
        tenantId,
        "authorized",
        actorRef,
        reason,
        createdAt
      );

      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    return getAuthorization(authorizationRef);
  }

  function revokeEvidenceSigner({
    authorizationRef,
    tenantId,
    actorRef,
    reason,
    occurredAt,
    expectedAuthorityRevision
  } = {}) {
    if (
      ![
        authorizationRef,
        tenantId,
        actorRef,
        reason
      ].every(nonEmptyString)
    ) {
      throw new TypeError("Authorization reference and revocation audit metadata are required");
    }

    strictTimestamp(occurredAt, "occurredAt");

    database.exec("BEGIN IMMEDIATE");

    try {
      // This must remain the first database operation in this transaction.
      assertAuthorityRevision(tenantId, expectedAuthorityRevision);

      const current = getAuthorization(authorizationRef);

      if (!current || current.tenant_id !== tenantId) {
        throw new Error("Evidence authorization does not exist in the requested tenant");
      }

      if (current.status === "revoked") {
        throw new Error("Evidence authorization has already been revoked");
      }

      insertEvent.run(
        `evidence-auth-event:${randomUUID()}`,
        authorizationRef,
        tenantId,
        "revoked",
        actorRef,
        reason,
        occurredAt
      );

      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }

    return getAuthorization(authorizationRef);
  }

  return registerProductionProvenance(
    Object.freeze({
      authorizeEvidenceSigner,
      revokeEvidenceSigner,
      getAuthorization,
      listAuthorizations
    }),
    {
      kind: PROVENANCE_KIND.KEY_LIFECYCLE_REPOSITORY,
      sourceModule: "src/persistence/sqlite-institutional-evidence-authorization.mjs",
      ownerToken: database
    }
  );
}
