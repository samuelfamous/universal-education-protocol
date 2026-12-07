import { PROVENANCE_KIND, registerProductionProvenance } from "../security/production-provenance.mjs";
function requireDatabase(database) {
  if (
    database === null ||
    typeof database !== "object" ||
    typeof database.prepare !== "function"
  ) {
    throw new TypeError("A ready SQLite database connection is required");
  }
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function deepFreeze(value) {
  if (
    value === null ||
    typeof value !== "object" ||
    Object.isFrozen(value)
  ) {
    return value;
  }

  for (const child of Object.values(value)) {
    deepFreeze(child);
  }

  return Object.freeze(value);
}

function validScope({
  tenantId,
  scopeType,
  institutionId,
  platformSystemScope
} = {}) {
  if (!nonEmpty(tenantId)) return false;

  if (scopeType === "institution") {
    return (
      nonEmpty(institutionId) &&
      platformSystemScope == null
    );
  }

  if (scopeType === "platform_system") {
    return (
      nonEmpty(platformSystemScope) &&
      institutionId == null
    );
  }

  return false;
}

function scopeParameters({
  tenantId,
  scopeType,
  institutionId,
  platformSystemScope
}) {
  return [
    tenantId,
    scopeType,
    institutionId ?? null,
    platformSystemScope ?? null
  ];
}

function parsePolicyDocument(json) {
  try {
    const value = JSON.parse(json);

    if (
      value === null ||
      typeof value !== "object" ||
      Array.isArray(value)
    ) {
      return null;
    }

    return deepFreeze(value);
  } catch {
    return null;
  }
}

function mapPolicySet(row) {
  if (!row) return null;

  return deepFreeze({
    policy_set_ref: row.policy_set_ref,
    tenant_id: row.tenant_id,
    scope_type: row.scope_type,
    institution_id: row.institution_id,
    platform_system_scope: row.platform_system_scope,
    policy_key: row.policy_key,
    display_name: row.display_name,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at
  });
}

function mapPolicyVersion(row) {
  if (!row) return null;

  const policyDocument = parsePolicyDocument(
    row.policy_document_json
  );

  return deepFreeze({
    policy_version_ref: row.policy_version_ref,
    policy_set_ref: row.policy_set_ref,
    tenant_id: row.tenant_id,
    scope_type: row.scope_type,
    institution_id: row.institution_id,
    platform_system_scope: row.platform_system_scope,
    policy_key: row.policy_key,
    policy_set_status: row.policy_set_status,
    version_number: row.version_number,
    policy_document_json: row.policy_document_json,
    policy_document: policyDocument,
    content_digest: row.content_digest,
    created_by_actor_ref: row.created_by_actor_ref,
    created_at: row.created_at
  });
}

function mapApproval(row) {
  return deepFreeze({
    approval_ref: row.approval_ref,
    policy_version_ref: row.policy_version_ref,
    reviewer_actor_ref: row.reviewer_actor_ref,
    decision: row.decision,
    authority_ref: row.authority_ref,
    reason: row.reason,
    decided_at: row.decided_at,
    provenance_ref: row.provenance_ref
  });
}

function mapPolicyReference(row) {
  return deepFreeze({
    policy_version_ref: row.policy_version_ref,
    reference_type: row.reference_type,
    reference_ref: row.reference_ref,
    created_at: row.created_at
  });
}

function mapPublicationEvent(row) {
  return deepFreeze({
    publication_event_ref: row.publication_event_ref,
    policy_set_ref: row.policy_set_ref,
    policy_version_ref: row.policy_version_ref,
    event_type: row.event_type,
    actor_ref: row.actor_ref,
    authority_ref: row.authority_ref,
    provenance_ref: row.provenance_ref,
    reason: row.reason,
    occurred_at: row.occurred_at
  });
}

/**
 * Read-only access to persisted authorization policy records.
 *
 * This repository:
 * - Uses the caller-owned SQLite connection.
 * - Never creates, migrates, or closes a database connection.
 * - Enforces tenant and exact scope boundaries in its queries.
 * - Returns immutable records.
 * - Does not determine approval authority or policy effectiveness.
 *
 * A policy set's status alone does not establish that a version is
 * approved, published, current, or effective.
 */
export function createSqlitePolicyAuthorityRepository(database) {
  requireDatabase(database);

  function resolvePolicySet({
    tenantId,
    scopeType,
    institutionId = null,
    platformSystemScope = null,
    policySetRef,
    policyKey
  } = {}) {
    if (
      !validScope({
        tenantId,
        scopeType,
        institutionId,
        platformSystemScope
      }) ||
      (!nonEmpty(policySetRef) && !nonEmpty(policyKey)) ||
      (nonEmpty(policySetRef) && nonEmpty(policyKey))
    ) {
      return null;
    }

    const identityColumn = nonEmpty(policySetRef)
      ? "policy_set_ref"
      : "policy_key";

    const identityValue = nonEmpty(policySetRef)
      ? policySetRef
      : policyKey;

    const row = database.prepare(`
      SELECT
        policy_set_ref,
        tenant_id,
        scope_type,
        institution_id,
        platform_system_scope,
        policy_key,
        display_name,
        status,
        created_at,
        updated_at
      FROM authorization_policy_sets
      WHERE tenant_id = ?
        AND scope_type = ?
        AND institution_id IS ?
        AND platform_system_scope IS ?
        AND ${identityColumn} = ?
    `).get(
      ...scopeParameters({
        tenantId,
        scopeType,
        institutionId,
        platformSystemScope
      }),
      identityValue
    );

    return mapPolicySet(row);
  }

  function resolvePolicySetByRef({
    tenantId,
    policySetRef
  } = {}) {
    if (!nonEmpty(tenantId) || !nonEmpty(policySetRef)) {
      return null;
    }

    const row = database.prepare(`
      SELECT
        policy_set_ref,
        tenant_id,
        scope_type,
        institution_id,
        platform_system_scope,
        policy_key,
        display_name,
        status,
        created_at,
        updated_at
      FROM authorization_policy_sets
      WHERE tenant_id = ?
        AND policy_set_ref = ?
    `).get(tenantId, policySetRef);

    return mapPolicySet(row);
  }

  function listPolicyVersions({
    tenantId,
    policySetRef
  } = {}) {
    if (!nonEmpty(tenantId) || !nonEmpty(policySetRef)) {
      return Object.freeze([]);
    }

    const rows = database.prepare(`
      SELECT
        version.policy_version_ref,
        version.policy_set_ref,
        policy_set.tenant_id,
        policy_set.scope_type,
        policy_set.institution_id,
        policy_set.platform_system_scope,
        policy_set.policy_key,
        policy_set.status AS policy_set_status,
        version.version_number,
        version.policy_document_json,
        version.content_digest,
        version.created_by_actor_ref,
        version.created_at
      FROM authorization_policy_versions AS version
      JOIN authorization_policy_sets AS policy_set
        ON policy_set.policy_set_ref = version.policy_set_ref
      WHERE policy_set.tenant_id = ?
        AND policy_set.policy_set_ref = ?
      ORDER BY version.version_number ASC
    `).all(tenantId, policySetRef);

    return Object.freeze(rows.map(mapPolicyVersion));
  }

  function resolvePolicyVersion({
    tenantId,
    policyVersionRef
  } = {}) {
    if (!nonEmpty(tenantId) || !nonEmpty(policyVersionRef)) {
      return null;
    }

    const row = database.prepare(`
      SELECT
        version.policy_version_ref,
        version.policy_set_ref,
        policy_set.tenant_id,
        policy_set.scope_type,
        policy_set.institution_id,
        policy_set.platform_system_scope,
        policy_set.policy_key,
        policy_set.status AS policy_set_status,
        version.version_number,
        version.policy_document_json,
        version.content_digest,
        version.created_by_actor_ref,
        version.created_at
      FROM authorization_policy_versions AS version
      JOIN authorization_policy_sets AS policy_set
        ON policy_set.policy_set_ref = version.policy_set_ref
      WHERE policy_set.tenant_id = ?
        AND version.policy_version_ref = ?
    `).get(tenantId, policyVersionRef);

    return mapPolicyVersion(row);
  }

  function listPolicyApprovals({
    tenantId,
    policyVersionRef
  } = {}) {
    if (!nonEmpty(tenantId) || !nonEmpty(policyVersionRef)) {
      return Object.freeze([]);
    }

    const rows = database.prepare(`
      SELECT
        approval.approval_ref,
        approval.policy_version_ref,
        approval.reviewer_actor_ref,
        approval.decision,
        approval.authority_ref,
        approval.reason,
        approval.decided_at,
        approval.provenance_ref
      FROM authorization_policy_approvals AS approval
      JOIN authorization_policy_versions AS version
        ON version.policy_version_ref = approval.policy_version_ref
      JOIN authorization_policy_sets AS policy_set
        ON policy_set.policy_set_ref = version.policy_set_ref
      WHERE policy_set.tenant_id = ?
        AND version.policy_version_ref = ?
      ORDER BY approval.decided_at ASC, approval.approval_ref ASC
    `).all(tenantId, policyVersionRef);

    return Object.freeze(rows.map(mapApproval));
  }

  function listPolicyReferences({
    tenantId,
    policyVersionRef
  } = {}) {
    if (!nonEmpty(tenantId) || !nonEmpty(policyVersionRef)) {
      return Object.freeze([]);
    }

    const rows = database.prepare(`
      SELECT
        reference.policy_version_ref,
        reference.reference_type,
        reference.reference_ref,
        reference.created_at
      FROM authorization_policy_references AS reference
      JOIN authorization_policy_versions AS version
        ON version.policy_version_ref = reference.policy_version_ref
      JOIN authorization_policy_sets AS policy_set
        ON policy_set.policy_set_ref = version.policy_set_ref
      WHERE policy_set.tenant_id = ?
        AND version.policy_version_ref = ?
      ORDER BY reference.reference_type ASC,
               reference.reference_ref ASC
    `).all(tenantId, policyVersionRef);

    return Object.freeze(rows.map(mapPolicyReference));
  }

  function listPublicationEvents({
    tenantId,
    policySetRef
  } = {}) {
    if (!nonEmpty(tenantId) || !nonEmpty(policySetRef)) {
      return Object.freeze([]);
    }

    const rows = database.prepare(`
      SELECT
        publication.publication_event_ref,
        publication.policy_set_ref,
        publication.policy_version_ref,
        publication.event_type,
        publication.actor_ref,
        publication.authority_ref,
        publication.provenance_ref,
        publication.reason,
        publication.occurred_at
      FROM authorization_policy_publication_events AS publication
      JOIN authorization_policy_sets AS policy_set
        ON policy_set.policy_set_ref = publication.policy_set_ref
      WHERE policy_set.tenant_id = ?
        AND policy_set.policy_set_ref = ?
      ORDER BY publication.occurred_at ASC,
               publication.publication_event_ref ASC
    `).all(tenantId, policySetRef);

    return Object.freeze(rows.map(mapPublicationEvent));
  }

  return registerProductionProvenance(Object.freeze({
    resolvePolicySet,
    resolvePolicySetByRef,
    listPolicyVersions,
    resolvePolicyVersion,
    listPolicyApprovals,
    listPolicyReferences,
    listPublicationEvents
  }), {
    kind: PROVENANCE_KIND.POLICY_AUTHORITY_REPOSITORY,
    sourceModule: "src/authorization/sqlite-policy-authority.mjs",
    ownerToken: database
  });
}
