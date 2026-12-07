import { createImmutableSnapshot } from "../security/immutable-snapshot.mjs";
import { createHash } from "node:crypto";

export const POLICY_AUTHORITY_VERIFICATION_FAILURE = Object.freeze({
  INVALID_INPUT: "invalid_input",
  SCOPE_MISMATCH: "scope_mismatch",
  POLICY_SET_UNAVAILABLE: "policy_set_unavailable",
  POLICY_SET_INACTIVE: "policy_set_inactive",
  POLICY_VERSION_UNAVAILABLE: "policy_version_unavailable",
  POLICY_DIGEST_INVALID: "policy_digest_invalid",
  PUBLICATION_HISTORY_UNAVAILABLE: "publication_history_unavailable",
  PUBLICATION_HISTORY_INVALID: "publication_history_invalid",
  PUBLICATION_UNVERIFIED: "publication_unverified",
  POLICY_NOT_PUBLISHED: "policy_not_published",
  POLICY_SUPERSEDED: "policy_superseded",
  PUBLICATION_REVISION_MISMATCH: "publication_revision_mismatch",
  APPROVALS_UNAVAILABLE: "approvals_unavailable",
  APPROVALS_INVALID: "approvals_invalid",
  GOVERNANCE_MISMATCH: "governance_mismatch",
  POLICY_REVOKED: "policy_revoked",
  REVOCATION_UNVERIFIED: "revocation_unverified",
  VERIFIER_FAILURE: "verifier_failure"
});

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

function unverified(reason) {
  return deepFreeze({
    verified: false,
    current: false,
    reason
  });
}

function resolveOperationScope(operationContext, decisionEvidence) {
  const tenantId = operationContext.tenant_id;
  if (!nonEmptyString(tenantId)) return null;

  const resourceScope = isObject(operationContext.resource_scope)
    ? operationContext.resource_scope
    : isObject(decisionEvidence?.resource_scope)
      ? decisionEvidence.resource_scope
      : null;

  if (!isObject(resourceScope)) {
    if (nonEmptyString(operationContext.resource_owner_institution_id)) {
      return {
        tenantId,
        scopeType: "institution",
        institutionId: operationContext.resource_owner_institution_id,
        platformSystemScope: null,
        evidenceScope: {
          type: "institution_scoped",
          tenant_id: tenantId,
          institution_id: operationContext.resource_owner_institution_id
        }
      };
    }

    return null;
  }

  if (resourceScope.type === "institution_scoped") {
    if (!nonEmptyString(resourceScope.resource_owner_institution_id)) {
      return null;
    }

    return {
      tenantId,
      scopeType: "institution",
      institutionId: resourceScope.resource_owner_institution_id,
      platformSystemScope: null,
      evidenceScope: {
        type: "institution_scoped",
        tenant_id: tenantId,
        institution_id: resourceScope.resource_owner_institution_id
      }
    };
  }

  if (resourceScope.type === "platform_system_scoped") {
    if (!nonEmptyString(resourceScope.platform_system_scope)) {
      return null;
    }

    return {
      tenantId,
      scopeType: "platform_system",
      institutionId: null,
      platformSystemScope: resourceScope.platform_system_scope,
      evidenceScope: {
        type: "platform_system_scoped",
        tenant_id: tenantId,
        platform_system_scope: resourceScope.platform_system_scope
      }
    };
  }

  return null;
}

function matchesRecordedScope(recordedScope, expectedScope) {
  if (!isObject(recordedScope)) return false;
  if (recordedScope.tenant_id !== expectedScope.tenantId) return false;
  if (recordedScope.type !== expectedScope.evidenceScope.type) return false;

  if (expectedScope.evidenceScope.type === "institution_scoped") {
    return recordedScope.institution_id === expectedScope.institutionId;
  }

  return recordedScope.platform_system_scope === expectedScope.platformSystemScope;
}

function validatePublicationHistory(events, policySetRef) {
  if (!Array.isArray(events) || events.length === 0) {
    return false;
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
      return false;
    }

    eventRefs.add(event.publication_event_ref);
  }

  return true;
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

function computeVerifiedContentDigest(policyVersion) {
  if (
    !nonEmptyString(policyVersion.policy_document_json) ||
    !nonEmptyString(policyVersion.content_digest)
  ) {
    return null;
  }

  if (!/^sha256:[a-f0-9]{64}$/.test(policyVersion.content_digest)) {
    return null;
  }

  const actualDigest = `sha256:${createHash("sha256")
    .update(policyVersion.policy_document_json, "utf8")
    .digest("hex")}`;

  if (actualDigest !== policyVersion.content_digest) {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(policyVersion.policy_document_json);
  } catch {
    return null;
  }

  if (!isObject(parsed)) {
    return null;
  }

  return actualDigest;
}

/**
 * Creates an independent PEP current-policy authority verifier.
 *
 * Queries the authoritative policy repository and trusted governance
 * verifiers at enforcement time rather than echoing decision evidence,
 * and constructs returned attestations strictly from verified records.
 */
export function createPolicyAuthorityVerifier({
  repository,
  verifyPublicationEvent,
  verifyApprovals,
  checkPolicyRevocation
} = {}) {
  if (
    !isObject(repository) ||
    typeof repository.resolvePolicySetByRef !== "function" ||
    typeof repository.resolvePolicyVersion !== "function" ||
    typeof repository.listPolicyApprovals !== "function" ||
    typeof repository.listPublicationEvents !== "function"
  ) {
    throw new TypeError(
      "A complete policy authority repository is required"
    );
  }

  if (
    typeof verifyPublicationEvent !== "function" ||
    typeof verifyApprovals !== "function"
  ) {
    throw new TypeError(
      "Trusted publication and approval governance verifiers are required"
    );
  }

  if (typeof checkPolicyRevocation !== "function") {
    throw new TypeError(
      "A trusted policy revocation checker is required"
    );
  }

  return async function verifyPolicyAuthorityCurrent({
    policyAuthority,
    decisionEvidence,
    operationContext
  } = {}) {
    if (
      !isObject(policyAuthority) ||
      !isObject(operationContext) ||
      !nonEmptyString(policyAuthority.policy_set_ref) ||
      !nonEmptyString(policyAuthority.policy_key) ||
      !nonEmptyString(policyAuthority.policy_version_ref) ||
      !nonEmptyString(policyAuthority.policy_content_digest) ||
      !nonEmptyString(policyAuthority.publication_event_ref) ||
      !nonEmptyString(policyAuthority.publication_history_revision) ||
      !nonEmptyString(policyAuthority.governance_policy_ref) ||
      !nonEmptyString(policyAuthority.governance_policy_version) ||
      sortedUniqueStrings(policyAuthority.approval_refs) === null
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.INVALID_INPUT
      );
    }

    const expectedScope = resolveOperationScope(
      operationContext,
      decisionEvidence
    );

    if (!expectedScope || !matchesRecordedScope(policyAuthority.scope, expectedScope)) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.SCOPE_MISMATCH
      );
    }

    let policySet;
    try {
      policySet = await repository.resolvePolicySetByRef({
        tenantId: expectedScope.tenantId,
        policySetRef: policyAuthority.policy_set_ref
      });
    } catch {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SET_UNAVAILABLE
      );
    }

    if (!isObject(policySet)) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SET_UNAVAILABLE
      );
    }

    try {
      policySet = deepFreeze(structuredClone(policySet));
    } catch {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SET_UNAVAILABLE
      );
    }

    if (
      policySet.policy_set_ref !== policyAuthority.policy_set_ref ||
      policySet.policy_key !== policyAuthority.policy_key ||
      policySet.tenant_id !== expectedScope.tenantId ||
      policySet.scope_type !== expectedScope.scopeType ||
      policySet.institution_id !== expectedScope.institutionId ||
      policySet.platform_system_scope !== expectedScope.platformSystemScope
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SET_UNAVAILABLE
      );
    }

    if (policySet.status !== "active") {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SET_INACTIVE
      );
    }

    let policyVersion;
    let publicationEvents;
    let approvals;

    try {
      [policyVersion, publicationEvents, approvals] = await Promise.all([
        repository.resolvePolicyVersion({
          tenantId: expectedScope.tenantId,
          policyVersionRef: policyAuthority.policy_version_ref
        }),
        repository.listPublicationEvents({
          tenantId: expectedScope.tenantId,
          policySetRef: policySet.policy_set_ref
        }),
        repository.listPolicyApprovals({
          tenantId: expectedScope.tenantId,
          policyVersionRef: policyAuthority.policy_version_ref
        })
      ]);
    } catch {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.PUBLICATION_HISTORY_UNAVAILABLE
      );
    }

    if (
      !isObject(policyVersion) ||
      !Array.isArray(publicationEvents) ||
      !Array.isArray(approvals)
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_VERSION_UNAVAILABLE
      );
    }

    try {
      policyVersion = deepFreeze(structuredClone(policyVersion));
      publicationEvents = deepFreeze(structuredClone(publicationEvents));
      approvals = deepFreeze(structuredClone(approvals));
    } catch {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_VERSION_UNAVAILABLE
      );
    }

    if (
      policyVersion.policy_version_ref !== policyAuthority.policy_version_ref ||
      policyVersion.policy_set_ref !== policySet.policy_set_ref ||
      policyVersion.tenant_id !== expectedScope.tenantId ||
      policyVersion.scope_type !== expectedScope.scopeType ||
      policyVersion.institution_id !== expectedScope.institutionId ||
      policyVersion.platform_system_scope !== expectedScope.platformSystemScope ||
      policyVersion.policy_set_status !== "active"
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_VERSION_UNAVAILABLE
      );
    }

    const verifiedDigest = computeVerifiedContentDigest(policyVersion);

    if (
      !verifiedDigest ||
      verifiedDigest !== policyAuthority.policy_content_digest
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_DIGEST_INVALID
      );
    }

    if (!validatePublicationHistory(publicationEvents, policySet.policy_set_ref)) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.PUBLICATION_HISTORY_INVALID
      );
    }

    let publicationAttestation;
    try {
      publicationAttestation = await verifyPublicationEvent({
        publicationEvents,
        policySet,
        decisionEvidence,
        operationContext
      });
    } catch {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.VERIFIER_FAILURE
      );
    }

    const currentPublicationEvent = validatePublicationAttestation(
      publicationAttestation,
      publicationEvents
    );

    if (!currentPublicationEvent) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.PUBLICATION_UNVERIFIED
      );
    }

    if (currentPublicationEvent.event_type !== "published") {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_NOT_PUBLISHED
      );
    }

    if (
      currentPublicationEvent.policy_version_ref !== policyVersion.policy_version_ref ||
      currentPublicationEvent.publication_event_ref !== policyAuthority.publication_event_ref
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_SUPERSEDED
      );
    }

    if (
      publicationAttestation.history_revision !==
      policyAuthority.publication_history_revision
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.PUBLICATION_REVISION_MISMATCH
      );
    }

    if (!validateApprovalRecords(approvals, policyVersion.policy_version_ref)) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.APPROVALS_INVALID
      );
    }

    let approvalAttestation;
    try {
      approvalAttestation = await verifyApprovals({
        approvals,
        policySet,
        policyVersion,
        decisionEvidence,
        operationContext
      });
    } catch {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.VERIFIER_FAILURE
      );
    }

    if (!validateApprovalAttestation(approvalAttestation, approvals)) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.APPROVALS_INVALID
      );
    }

    const verifiedApprovalRefs = approvals
      .map(approval => approval.approval_ref)
      .sort();

    if (
      approvalAttestation.governance_policy_ref !==
        policyAuthority.governance_policy_ref ||
      approvalAttestation.governance_policy_version !==
        policyAuthority.governance_policy_version ||
      !sameStringSet(verifiedApprovalRefs, policyAuthority.approval_refs)
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.GOVERNANCE_MISMATCH
      );
    }

    let revocationResult;
    try {
      revocationResult = await checkPolicyRevocation({
        policySet: deepFreeze(structuredClone(policySet)),
        policyVersion: deepFreeze(structuredClone(policyVersion)),
        publicationEvent: deepFreeze(structuredClone(currentPublicationEvent)),
        approvals: deepFreeze(structuredClone(approvals)),
        decisionEvidence,
        operationContext
      });
    } catch {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.REVOCATION_UNVERIFIED
      );
    }

    if (
      !isObject(revocationResult) ||
      revocationResult.verified !== true ||
      typeof revocationResult.revoked !== "boolean"
    ) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.REVOCATION_UNVERIFIED
      );
    }

    if (revocationResult.revoked === true) {
      return unverified(
        POLICY_AUTHORITY_VERIFICATION_FAILURE.POLICY_REVOKED
      );
    }

    const verifiedScope =
      policySet.scope_type === "institution"
        ? {
            type: "institution_scoped",
            tenant_id: policySet.tenant_id,
            institution_id: policySet.institution_id
          }
        : {
            type: "platform_system_scoped",
            tenant_id: policySet.tenant_id,
            platform_system_scope: policySet.platform_system_scope
          };

    return deepFreeze({
      verified: true,
      current: true,
      policy_set_ref: policySet.policy_set_ref,
      policy_key: policySet.policy_key,
      policy_version_ref: policyVersion.policy_version_ref,
      policy_content_digest: verifiedDigest,
      publication_event_ref: currentPublicationEvent.publication_event_ref,
      publication_history_revision: publicationAttestation.history_revision,
      approval_refs: verifiedApprovalRefs,
      governance_policy_ref: approvalAttestation.governance_policy_ref,
      governance_policy_version: approvalAttestation.governance_policy_version,
      scope: verifiedScope
    });
  };
}
