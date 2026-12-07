import { TRUSTED_CONTEXT_STATUS } from "./trusted-context.mjs";
import { createImmutableSnapshot } from "../security/immutable-snapshot.mjs";

import { createHash } from "node:crypto";

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" &&
    value.trim().length > 0;
}

function parseTime(value) {
  if (!nonEmptyString(value)) return null;

  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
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

function sortedUniqueStrings(values) {
  if (
    !Array.isArray(values) ||
    !values.every(nonEmptyString)
  ) {
    return null;
  }

  const sorted = [...values].sort();

  if (new Set(sorted).size !== sorted.length) {
    return null;
  }

  return sorted;
}

function sameStringSet(left, right) {
  const normalizedLeft = sortedUniqueStrings(left);
  const normalizedRight = sortedUniqueStrings(right);

  return normalizedLeft !== null &&
    normalizedRight !== null &&
    normalizedLeft.length === normalizedRight.length &&
    normalizedLeft.every(
      (value, index) => value === normalizedRight[index]
    );
}

function indeterminate(reason, source) {
  return deepFreeze({
    status: POLICY_AUTHORITY_STATUS.INDETERMINATE,
    resolved: false,
    authorization_granted: false,
    reason,
    ...(source ? { source } : {})
  });
}

export const POLICY_AUTHORITY_STATUS = Object.freeze({
  RESOLVED: "RESOLVED",
  INDETERMINATE: "INDETERMINATE"
});

export const POLICY_AUTHORITY_FAILURE = Object.freeze({
  INVALID_INPUT: "invalid_input",
  TRUSTED_CONTEXT_UNAVAILABLE: "trusted_context_unavailable",
  POLICY_KEY_UNAVAILABLE: "policy_key_unavailable",
  POLICY_SET_UNAVAILABLE: "policy_set_unavailable",
  POLICY_SET_INACTIVE: "policy_set_inactive",
  POLICY_VERSION_UNAVAILABLE: "policy_version_unavailable",
  POLICY_DOCUMENT_INVALID: "policy_document_invalid",
  POLICY_DIGEST_INVALID: "policy_digest_invalid",
  POLICY_REFERENCES_UNAVAILABLE: "policy_references_unavailable",
  PUBLICATION_HISTORY_UNAVAILABLE: "publication_history_unavailable",
  PUBLICATION_HISTORY_INVALID: "publication_history_invalid",
  PUBLICATION_UNVERIFIED: "publication_unverified",
  POLICY_NOT_PUBLISHED: "policy_not_published",
  APPROVALS_UNAVAILABLE: "approvals_unavailable",
  APPROVALS_INVALID: "approvals_invalid",
  VERIFIER_UNAVAILABLE: "verifier_unavailable",
  VERIFIER_FAILURE: "verifier_failure"
});

function resolveTrustedScope(trustedContext) {
  if (
    !isObject(trustedContext) ||
    trustedContext.status !== TRUSTED_CONTEXT_STATUS.RESOLVED ||
    trustedContext.trusted !== true ||
    !isObject(trustedContext.actor) ||
    !nonEmptyString(trustedContext.actor.actor_ref) ||
    !isObject(trustedContext.tenant) ||
    !nonEmptyString(trustedContext.tenant.tenant_id) ||
    !isObject(trustedContext.resource) ||
    trustedContext.resource.tenant_id !==
      trustedContext.tenant.tenant_id
  ) {
    return null;
  }

  const resource = trustedContext.resource;
  const tenantId = trustedContext.tenant.tenant_id;

  if (resource.record_scope === "institution_scoped") {
    const membership = trustedContext.institutional_membership;

    if (
      !isObject(membership) ||
      membership.actor_ref !== trustedContext.actor.actor_ref ||
      membership.tenant_id !== tenantId ||
      !nonEmptyString(membership.institution_id) ||
      !nonEmptyString(resource.record_owner_institution_id)
    ) {
      return null;
    }

    // Policy scope follows resource ownership, not the requesting
    // actor's institutional membership.
    return {
      tenantId,
      scopeType: "institution",
      institutionId: resource.record_owner_institution_id,
      platformSystemScope: null
    };
  }

  if (resource.record_scope === "platform_system_scoped") {
    const authority = trustedContext.platform_system_authority;

    if (
      !isObject(authority) ||
      authority.actor_ref !== trustedContext.actor.actor_ref ||
      authority.tenant_id !== tenantId ||
      authority.platform_system_scope !==
        resource.platform_system_scope ||
      !nonEmptyString(authority.authority_ref) ||
      !nonEmptyString(authority.accountable_owner_ref)
    ) {
      return null;
    }

    return {
      tenantId,
      scopeType: "platform_system",
      institutionId: null,
      platformSystemScope: resource.platform_system_scope
    };
  }

  return null;
}

function validatePublicationHistory(events, policySetRef) {
  if (!Array.isArray(events) || events.length === 0) {
    return {
      valid: false,
      reason: POLICY_AUTHORITY_FAILURE.PUBLICATION_HISTORY_INVALID
    };
  }

  const eventRefs = new Set();

  for (const event of events) {
    if (
      !isObject(event) ||
      !nonEmptyString(event.publication_event_ref) ||
      !nonEmptyString(event.policy_set_ref) ||
      event.policy_set_ref !== policySetRef ||
      !nonEmptyString(event.policy_version_ref) ||
      !["published", "suspended", "retired"].includes(event.event_type) ||
      parseTime(event.occurred_at) === null ||
      eventRefs.has(event.publication_event_ref)
    ) {
      return {
        valid: false,
        reason: POLICY_AUTHORITY_FAILURE.PUBLICATION_HISTORY_INVALID
      };
    }

    eventRefs.add(event.publication_event_ref);
  }

  // Deliberately do not infer authoritative order from timestamps,
  // reference identifiers, or repository result ordering.
  return {
    valid: true,
    events
  };
}

function validateApprovalRecords(approvals, policyVersionRef) {
  if (!Array.isArray(approvals) || approvals.length === 0) {
    return false;
  }

  const approvalRefs = new Set();

  for (const approval of approvals) {
    if (
      !isObject(approval) ||
      !nonEmptyString(approval.approval_ref) ||
      approvalRefs.has(approval.approval_ref) ||
      approval.policy_version_ref !== policyVersionRef ||
      !nonEmptyString(approval.reviewer_actor_ref) ||
      !nonEmptyString(approval.authority_ref) ||
      !nonEmptyString(approval.provenance_ref) ||
      !["approved", "rejected"].includes(approval.decision) ||
      parseTime(approval.decided_at) === null
    ) {
      return false;
    }

    approvalRefs.add(approval.approval_ref);
  }

  return true;
}

function validateApprovalAttestation(result, approvals) {
  if (
    !isObject(result) ||
    result.verified !== true ||
    result.approved !== true ||
    !nonEmptyString(result.governance_policy_ref) ||
    !nonEmptyString(result.governance_policy_version) ||
    result.reviewer_authority_verified !== true ||
    result.quorum_satisfied !== true ||
    result.separation_of_duties_satisfied !== true ||
    result.rejections_evaluated !== true ||
    result.provenance_verified !== true ||
    result.revocation_status_current !== true
  ) {
    return false;
  }

  const suppliedRefs = sortedUniqueStrings(
    result.reviewed_approval_refs
  );

  const expectedRefs = approvals
    .map(approval => approval.approval_ref)
    .sort();

  return suppliedRefs !== null &&
    sameStringSet(suppliedRefs, expectedRefs);
}

function validatePublicationAttestation(result, events) {
  if (
    !isObject(result) ||
    result.verified !== true ||
    result.history_complete !== true ||
    result.authoritative_order !== true ||
    !nonEmptyString(result.current_event_ref) ||
    !nonEmptyString(result.current_event_type) ||
    !nonEmptyString(result.current_policy_version_ref) ||
    !nonEmptyString(result.history_revision)
  ) {
    return null;
  }

  const event = events.find(
    candidate =>
      candidate.publication_event_ref === result.current_event_ref
  );

  if (
    !event ||
    event.event_type !== result.current_event_type ||
    event.policy_version_ref !== result.current_policy_version_ref
  ) {
    return null;
  }

  return event;
}

function verifyPolicyContent(policyVersion) {
  if (
    !nonEmptyString(policyVersion.policy_document_json) ||
    !nonEmptyString(policyVersion.content_digest)
  ) {
    return null;
  }

  const expectedDigest = policyVersion.content_digest;

  if (!/^sha256:[a-f0-9]{64}$/.test(expectedDigest)) {
    return null;
  }

  const actualDigest = createHash("sha256")
    .update(policyVersion.policy_document_json, "utf8")
    .digest("hex");

  if (`sha256:${actualDigest}` !== expectedDigest) {
    return null;
  }

  let document;

  try {
    document = JSON.parse(policyVersion.policy_document_json);
  } catch {
    return null;
  }

  if (!isObject(document)) {
    return null;
  }

  return document;
}

/**
 * Resolves authoritative policy metadata for a trusted tenant and scope.
 *
 * This component does not grant authorization.
 *
 * Policy content integrity is verified internally using SHA-256 over
 * the exact persisted policy_document_json UTF-8 representation.
 *
 * Publication and approval governance remain delegated to trusted
 * configured verifiers. Those verifiers must attest facts that the
 * current persistence schema cannot independently establish.
 *
 * Publication verifier contract:
 * {
 *   verified: true,
 *   history_complete: true,
 *   authoritative_order: true,
 *   current_event_ref: string,
 *   current_event_type: "published" | "suspended" | "retired",
 *   current_policy_version_ref: string,
 *   history_revision: string
 * }
 *
 * Approval verifier contract:
 * {
 *   verified: true,
 *   approved: true,
 *   governance_policy_ref: string,
 *   governance_policy_version: string,
 *   reviewed_approval_refs: string[],
 *   reviewer_authority_verified: true,
 *   quorum_satisfied: true,
 *   separation_of_duties_satisfied: true,
 *   rejections_evaluated: true,
 *   provenance_verified: true,
 *   revocation_status_current: true
 * }
 */
export function createPolicyAuthorityResolver({
  repository,
  resolvePolicyKey,
  verifyApprovals,
  verifyPublicationEvent
} = {}) {
  if (
    !isObject(repository) ||
    typeof repository.resolvePolicySet !== "function" ||
    typeof repository.listPolicyVersions !== "function" ||
    typeof repository.listPolicyApprovals !== "function" ||
    typeof repository.listPolicyReferences !== "function" ||
    typeof repository.listPublicationEvents !== "function"
  ) {
    throw new TypeError(
      "A complete policy authority repository is required"
    );
  }

  if (
    typeof resolvePolicyKey !== "function" ||
    typeof verifyApprovals !== "function" ||
    typeof verifyPublicationEvent !== "function"
  ) {
    throw new TypeError(
      "Trusted policy selection and governance verifiers are required"
    );
  }

  return Object.freeze({
    async resolve({ trustedContext, action } = {}) {
      if (!nonEmptyString(action)) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.INVALID_INPUT
        );
      }

      const scope = resolveTrustedScope(trustedContext);

      if (!scope) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.TRUSTED_CONTEXT_UNAVAILABLE
        );
      }

      let policyKey;

      try {
        policyKey = await resolvePolicyKey({
          trustedContext,
          action,
          scope: deepFreeze({ ...scope })
        });
      } catch {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_KEY_UNAVAILABLE
        );
      }

      if (!nonEmptyString(policyKey)) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_KEY_UNAVAILABLE
        );
      }

      let policySet;

      try {
        policySet = await repository.resolvePolicySet({
          ...scope,
          policyKey
        });
      } catch {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_SET_UNAVAILABLE
        );
      }

      if (
        !isObject(policySet) ||
        !nonEmptyString(policySet.policy_set_ref) ||
        policySet.tenant_id !== scope.tenantId ||
        policySet.scope_type !== scope.scopeType ||
        policySet.institution_id !== scope.institutionId ||
        policySet.platform_system_scope !== scope.platformSystemScope ||
        policySet.policy_key !== policyKey
      ) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_SET_UNAVAILABLE
        );
      }

      if (policySet.status !== "active") {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_SET_INACTIVE
        );
      }

      let versions;
      let publicationEvents;

      try {
        [versions, publicationEvents] = await Promise.all([
          repository.listPolicyVersions({
            tenantId: scope.tenantId,
            policySetRef: policySet.policy_set_ref
          }),
          repository.listPublicationEvents({
            tenantId: scope.tenantId,
            policySetRef: policySet.policy_set_ref
          })
        ]);
      } catch {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.PUBLICATION_HISTORY_UNAVAILABLE
        );
      }

      const history = validatePublicationHistory(
        publicationEvents,
        policySet.policy_set_ref
      );

      if (!history.valid) {
        return indeterminate(history.reason);
      }

      let publicationAttestation;

      try {
        publicationAttestation = await verifyPublicationEvent({
          publicationEvents: history.events,
          policySet,
          trustedContext
        });
      } catch {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.VERIFIER_FAILURE
        );
      }

      const publicationEvent = validatePublicationAttestation(
        publicationAttestation,
        history.events
      );

      if (!publicationEvent) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.PUBLICATION_UNVERIFIED
        );
      }

      if (publicationEvent.event_type !== "published") {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_NOT_PUBLISHED
        );
      }

      if (
        !Array.isArray(versions) ||
        !versions.every(isObject)
      ) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_VERSION_UNAVAILABLE
        );
      }

      const policyVersion = versions.find(
        version =>
          version.policy_version_ref ===
          publicationEvent.policy_version_ref
      );

      if (
        !isObject(policyVersion) ||
        !nonEmptyString(policyVersion.policy_version_ref) ||
        policyVersion.tenant_id !== scope.tenantId ||
        policyVersion.policy_set_ref !== policySet.policy_set_ref ||
        policyVersion.scope_type !== scope.scopeType ||
        policyVersion.institution_id !== scope.institutionId ||
        policyVersion.platform_system_scope !== scope.platformSystemScope ||
        policyVersion.policy_set_status !== "active" ||
        !Number.isSafeInteger(policyVersion.version_number) ||
        policyVersion.version_number < 1
      ) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_VERSION_UNAVAILABLE
        );
      }

      const policyDocument = verifyPolicyContent(policyVersion);

      if (!policyDocument) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_DIGEST_INVALID
        );
      }

      let references;
      let approvals;

      try {
        [references, approvals] = await Promise.all([
          repository.listPolicyReferences({
            tenantId: scope.tenantId,
            policyVersionRef: policyVersion.policy_version_ref
          }),
          repository.listPolicyApprovals({
            tenantId: scope.tenantId,
            policyVersionRef: policyVersion.policy_version_ref
          })
        ]);
      } catch {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.APPROVALS_UNAVAILABLE
        );
      }

      if (
        !Array.isArray(references) ||
        references.length === 0 ||
        !references.every(reference =>
          isObject(reference) &&
          reference.policy_version_ref === policyVersion.policy_version_ref &&
          nonEmptyString(reference.reference_type) &&
          nonEmptyString(reference.reference_ref)
        )
      ) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_REFERENCES_UNAVAILABLE
        );
      }

      const policyReferences = references
        .map(reference =>
          `${reference.reference_type}:${reference.reference_ref}`
        )
        .sort();

      if (
        new Set(policyReferences).size !== policyReferences.length
      ) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.POLICY_REFERENCES_UNAVAILABLE
        );
      }

      if (
        !validateApprovalRecords(
          approvals,
          policyVersion.policy_version_ref
        )
      ) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.APPROVALS_INVALID
        );
      }

      let approvalAttestation;

      try {
        approvalAttestation = await verifyApprovals({
          approvals,
          policySet,
          policyVersion,
          trustedContext
        });
      } catch {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.VERIFIER_FAILURE
        );
      }

      if (
        !validateApprovalAttestation(
          approvalAttestation,
          approvals
        )
      ) {
        return indeterminate(
          POLICY_AUTHORITY_FAILURE.APPROVALS_INVALID
        );
      }

      const approvalRefs = approvals
        .map(approval => approval.approval_ref)
        .sort();

      return deepFreeze({
        status: POLICY_AUTHORITY_STATUS.RESOLVED,
        resolved: true,
        authorization_granted: false,
        policy_set_ref: policySet.policy_set_ref,
        policy_key: policySet.policy_key,
        policy_version_ref: policyVersion.policy_version_ref,
        policy_version:
          `${policySet.policy_key}@${policyVersion.version_number}`,
        policy_content_digest: policyVersion.content_digest,
        policy_references: policyReferences,
        policy_document: structuredClone(policyDocument),
        publication_event_ref: publicationEvent.publication_event_ref,
        publication_history_revision:
          publicationAttestation.history_revision,
        approval_refs: approvalRefs,
        governance_policy_ref:
          approvalAttestation.governance_policy_ref,
        governance_policy_version:
          approvalAttestation.governance_policy_version,
        scope: { ...scope }
      });
    }
  });
}
