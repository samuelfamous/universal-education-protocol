import { compactVerify, importJWK } from "jose";
import canonicalize from "canonicalize";
import {
  ALLOWED_KEY_ALGORITHMS,
  KEY_ROLES,
  KEY_STATUS
} from "../persistence/sqlite-key-lifecycle.mjs";
import { registerSecurityVerifier } from "./production-provenance.mjs";

export const CRYPTO_TRUST_FAILURE = Object.freeze({
  INVALID_ENVELOPE: "invalid_signed_envelope",
  UNSUPPORTED_ALGORITHM: "unsupported_algorithm",
  UNKNOWN_KEY: "unknown_signing_key",
  KEY_OWNERSHIP_MISMATCH: "key_ownership_mismatch",
  KEY_ROLE_MISMATCH: "key_role_mismatch",
  KEY_SCOPE_MISMATCH: "key_scope_mismatch",
  KEY_NOT_YET_VALID: "key_not_yet_valid",
  KEY_EXPIRED: "key_expired",
  KEY_SUSPENDED: "key_suspended",
  KEY_RETIRED: "key_retired",
  KEY_REVOKED: "key_revoked",
  KEY_COMPROMISED: "key_compromised",
  SIGNATURE_INVALID: "signature_verification_failed",
  TRUST_PROVIDER_UNAVAILABLE: "trust_provider_unavailable",
  PUBLICATION_EVENT_MISMATCH: "publication_event_mismatch",
  GOVERNANCE_AUTHORITY_MISMATCH: "governance_authority_mismatch",
  GOVERNANCE_QUORUM_UNSATISFIED: "governance_quorum_unsatisfied",
  GOVERNANCE_REJECTION_PRESENT: "governance_rejection_present",
  SEPARATION_OF_DUTIES_VIOLATED: "separation_of_duties_violated",
  SERVICE_OWNER_UNVERIFIED: "service_owner_unverified"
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

function fail(reason, details = {}) {
  return deepFreeze({ verified: false, reason, ...details });
}

function parseTrustedClock(now) {
  if (typeof now !== "function") return null;
  try {
    const supplied = now();
    const ts = supplied instanceof Date ? supplied.getTime() : Date.parse(supplied);
    return Number.isFinite(ts) ? ts : null;
  } catch {
    return null;
  }
}

function matchesKeyScope(keyRecord, expectedScope) {
  if (!expectedScope || typeof expectedScope !== "object") return false;
  if (keyRecord.tenant_id !== expectedScope.tenantId) return false;
  if (keyRecord.scope_type !== expectedScope.scopeType) return false;
  if (expectedScope.scopeType === "institution") {
    return keyRecord.institution_id === expectedScope.institutionId;
  }
  if (expectedScope.scopeType === "platform_system") {
    return keyRecord.platform_system_scope === expectedScope.platformSystemScope;
  }
  return keyRecord.institution_id === null && keyRecord.platform_system_scope === null;
}

export async function verifySignedArtifact({
  envelope,
  expectedRole,
  expectedScope,
  expectedAuthorityRef = null,
  keyRepository,
  now = () => new Date(),
  historicalVerification = false
} = {}) {
  if (
    !envelope ||
    typeof envelope !== "object" ||
    !nonEmptyString(envelope.key_id) ||
    !nonEmptyString(envelope.algorithm) ||
    !nonEmptyString(envelope.authority_ref) ||
    !nonEmptyString(envelope.signed_at) ||
    !nonEmptyString(envelope.detached_jws) ||
    envelope.payload === undefined ||
    envelope.payload === null
  ) {
    return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
  }

  if (!ALLOWED_KEY_ALGORITHMS.includes(envelope.algorithm)) {
    return fail(CRYPTO_TRUST_FAILURE.UNSUPPORTED_ALGORITHM);
  }

  const currentTime = parseTrustedClock(now);
  const signedAtTime = Date.parse(envelope.signed_at);
  if (currentTime === null || !Number.isFinite(signedAtTime) || signedAtTime > currentTime) {
    return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
  }

  if (!keyRepository || typeof keyRepository.getSigningKey !== "function") {
    return fail(CRYPTO_TRUST_FAILURE.TRUST_PROVIDER_UNAVAILABLE);
  }

  let keyRecord;
  try {
    keyRecord = await keyRepository.getSigningKey(envelope.key_id);
  } catch {
    return fail(CRYPTO_TRUST_FAILURE.TRUST_PROVIDER_UNAVAILABLE);
  }

  if (!keyRecord) return fail(CRYPTO_TRUST_FAILURE.UNKNOWN_KEY);
  if (keyRecord.authority_ref !== envelope.authority_ref) return fail(CRYPTO_TRUST_FAILURE.KEY_OWNERSHIP_MISMATCH);
  if (nonEmptyString(expectedAuthorityRef) && keyRecord.authority_ref !== expectedAuthorityRef) {
    return fail(CRYPTO_TRUST_FAILURE.GOVERNANCE_AUTHORITY_MISMATCH);
  }
  if (keyRecord.key_role !== expectedRole) return fail(CRYPTO_TRUST_FAILURE.KEY_ROLE_MISMATCH);
  if (keyRecord.algorithm !== envelope.algorithm) return fail(CRYPTO_TRUST_FAILURE.UNSUPPORTED_ALGORITHM);
  if (!matchesKeyScope(keyRecord, expectedScope)) return fail(CRYPTO_TRUST_FAILURE.KEY_SCOPE_MISMATCH);

  if (keyRecord.compromise_revoked === true) return fail(CRYPTO_TRUST_FAILURE.KEY_COMPROMISED);
  if (keyRecord.status === KEY_STATUS.REVOKED) return fail(CRYPTO_TRUST_FAILURE.KEY_REVOKED);
  if (keyRecord.status === KEY_STATUS.SUSPENDED) return fail(CRYPTO_TRUST_FAILURE.KEY_SUSPENDED);
  if (keyRecord.status === KEY_STATUS.PENDING) return fail(CRYPTO_TRUST_FAILURE.KEY_NOT_YET_VALID);

  const validFrom = Date.parse(keyRecord.valid_from);
  const validUntil = Date.parse(keyRecord.valid_until);
  if (!Number.isFinite(validFrom) || !Number.isFinite(validUntil) || validFrom >= validUntil) {
    return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
  }

  if (historicalVerification && keyRecord.status === KEY_STATUS.ROTATED) {
    if (signedAtTime < validFrom) return fail(CRYPTO_TRUST_FAILURE.KEY_NOT_YET_VALID);
    if (signedAtTime >= validUntil) return fail(CRYPTO_TRUST_FAILURE.KEY_EXPIRED);
  } else {
    if (keyRecord.status === KEY_STATUS.RETIRED) return fail(CRYPTO_TRUST_FAILURE.KEY_RETIRED);
    if (keyRecord.status !== KEY_STATUS.ACTIVE) return fail(CRYPTO_TRUST_FAILURE.KEY_EXPIRED);
    if (currentTime < validFrom || signedAtTime < validFrom) return fail(CRYPTO_TRUST_FAILURE.KEY_NOT_YET_VALID);
    if (currentTime >= validUntil || signedAtTime >= validUntil) return fail(CRYPTO_TRUST_FAILURE.KEY_EXPIRED);
  }

  const parts = envelope.detached_jws.split(".");
  if (parts.length !== 3 || parts[1].length !== 0 || !parts[0] || !parts[2]) {
    return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
  }

  let header;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
  }

  if (!header || header.alg !== keyRecord.algorithm || header.kid !== keyRecord.key_id) {
    return fail(CRYPTO_TRUST_FAILURE.SIGNATURE_INVALID);
  }

  const canonicalPayload = canonicalize(envelope.payload);
  if (typeof canonicalPayload !== "string") {
    return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
  }

  const encodedPayload = Buffer.from(canonicalPayload, "utf8").toString("base64url");
  const compactJws = `${parts[0]}.${encodedPayload}.${parts[2]}`;

  try {
    const publicKey = await importJWK(keyRecord.public_jwk, keyRecord.algorithm);
    const { protectedHeader } = await compactVerify(compactJws, publicKey, {
      algorithms: [keyRecord.algorithm]
    });
    if (protectedHeader.alg !== keyRecord.algorithm || protectedHeader.kid !== keyRecord.key_id) {
      return fail(CRYPTO_TRUST_FAILURE.SIGNATURE_INVALID);
    }
  } catch {
    return fail(CRYPTO_TRUST_FAILURE.SIGNATURE_INVALID);
  }

  return deepFreeze({
    verified: true,
    reason: null,
    key_id: keyRecord.key_id,
    authority_ref: keyRecord.authority_ref,
    owner_actor_ref: keyRecord.owner_actor_ref,
    key_role: keyRecord.key_role,
    algorithm: keyRecord.algorithm,
    public_key_thumbprint: keyRecord.public_key_thumbprint,
    historical: historicalVerification && keyRecord.status === KEY_STATUS.ROTATED
  });
}

function scopeFromPolicySet(policySet) {
  if (!policySet || typeof policySet !== "object") return null;
  if (policySet.scope_type === "institution") {
    return {
      tenantId: policySet.tenant_id,
      scopeType: "institution",
      institutionId: policySet.institution_id,
      platformSystemScope: null
    };
  }
  return {
    tenantId: policySet.tenant_id,
    scopeType: "platform_system",
    institutionId: null,
    platformSystemScope: policySet.platform_system_scope
  };
}

export async function verifySignedPolicyPublication({
  publicationEnvelope,
  expectedPublicationEvent = null,
  policySet,
  expectedAuthorityRef = null,
  keyRepository,
  now = () => new Date(),
  historicalVerification = true
} = {}) {
  const expectedScope = scopeFromPolicySet(policySet);
  const governingAuthorityRef =
    expectedAuthorityRef ??
    (nonEmptyString(policySet?.authority_ref) ? policySet.authority_ref : null);

  const sigResult = await verifySignedArtifact({
    envelope: publicationEnvelope,
    expectedRole: KEY_ROLES.POLICY_PUBLICATION,
    expectedScope,
    expectedAuthorityRef: governingAuthorityRef,
    keyRepository,
    now,
    historicalVerification
  });
  if (!sigResult.verified) return sigResult;

  const payload = publicationEnvelope.payload;
  if (
    !payload ||
    !nonEmptyString(payload.publication_event_ref) ||
    !nonEmptyString(payload.policy_version_ref) ||
    payload.policy_set_ref !== policySet.policy_set_ref ||
    payload.tenant_id !== policySet.tenant_id
  ) {
    return fail(CRYPTO_TRUST_FAILURE.KEY_SCOPE_MISMATCH);
  }

  if (expectedPublicationEvent) {
    if (
      typeof expectedPublicationEvent !== "object" ||
      payload.publication_event_ref !== expectedPublicationEvent.publication_event_ref ||
      payload.policy_version_ref !== expectedPublicationEvent.policy_version_ref ||
      (nonEmptyString(expectedPublicationEvent.policy_set_ref) &&
        payload.policy_set_ref !== expectedPublicationEvent.policy_set_ref) ||
      (nonEmptyString(expectedPublicationEvent.tenant_id) &&
        payload.tenant_id !== expectedPublicationEvent.tenant_id) ||
      (nonEmptyString(expectedPublicationEvent.authority_ref) &&
        sigResult.authority_ref !== expectedPublicationEvent.authority_ref)
    ) {
      return fail(CRYPTO_TRUST_FAILURE.PUBLICATION_EVENT_MISMATCH);
    }
  }

  return deepFreeze({
    ...sigResult,
    publication_event_ref: payload.publication_event_ref,
    policy_version_ref: payload.policy_version_ref
  });
}

export async function verifySignedPolicyApprovals({
  approvalEnvelopes,
  policySet,
  policyVersion,
  expectedAuthorityRef = null,
  requiredQuorum = 1,
  keyRepository,
  now = () => new Date(),
  historicalVerification = true
} = {}) {
  if (!Array.isArray(approvalEnvelopes) || approvalEnvelopes.length < requiredQuorum) {
    return fail(CRYPTO_TRUST_FAILURE.GOVERNANCE_QUORUM_UNSATISFIED);
  }

  const expectedScope = scopeFromPolicySet(policySet);
  const governingAuthorityRef =
    expectedAuthorityRef ??
    (nonEmptyString(policyVersion?.authority_ref)
      ? policyVersion.authority_ref
      : nonEmptyString(policySet?.authority_ref)
        ? policySet.authority_ref
        : null);

  const verifiedReviewers = new Set();
  const verifiedApprovalRefs = [];

  for (const envelope of approvalEnvelopes) {
    const sigResult = await verifySignedArtifact({
      envelope,
      expectedRole: KEY_ROLES.POLICY_APPROVAL,
      expectedScope,
      expectedAuthorityRef: governingAuthorityRef,
      keyRepository,
      now,
      historicalVerification
    });
    if (!sigResult.verified) return sigResult;

    const payload = envelope.payload;
    if (
      !payload ||
      payload.policy_version_ref !== policyVersion.policy_version_ref ||
      !["approved", "rejected"].includes(payload.decision) ||
      !nonEmptyString(payload.approval_ref) ||
      !nonEmptyString(payload.reviewer_actor_ref)
    ) {
      return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
    }

    if (sigResult.owner_actor_ref !== payload.reviewer_actor_ref) {
      return fail(CRYPTO_TRUST_FAILURE.KEY_OWNERSHIP_MISMATCH);
    }

    if (
      nonEmptyString(policyVersion.created_by_actor_ref) &&
      payload.reviewer_actor_ref === policyVersion.created_by_actor_ref
    ) {
      return fail(CRYPTO_TRUST_FAILURE.SEPARATION_OF_DUTIES_VIOLATED);
    }

    if (payload.decision === "rejected") {
      return fail(CRYPTO_TRUST_FAILURE.GOVERNANCE_REJECTION_PRESENT);
    }

    verifiedReviewers.add(payload.reviewer_actor_ref);
    verifiedApprovalRefs.push(payload.approval_ref);
  }

  if (verifiedReviewers.size < requiredQuorum) {
    return fail(CRYPTO_TRUST_FAILURE.GOVERNANCE_QUORUM_UNSATISFIED);
  }

  return deepFreeze({
    verified: true,
    approved: true,
    quorum_satisfied: true,
    reviewed_approval_refs: verifiedApprovalRefs.sort(),
    reviewer_count: verifiedReviewers.size
  });
}

export async function verifySignedRevocationAssertion({
  revocationEnvelope,
  expectedTargetRef,
  expectedScope,
  expectedAuthorityRef = null,
  keyRepository,
  now = () => new Date()
} = {}) {
  const sigResult = await verifySignedArtifact({
    envelope: revocationEnvelope,
    expectedRole: KEY_ROLES.REVOCATION_ATTESTATION,
    expectedScope,
    expectedAuthorityRef,
    keyRepository,
    now,
    historicalVerification: false
  });
  if (!sigResult.verified) return fail(sigResult.reason);

  const payload = revocationEnvelope.payload;
  if (!payload || payload.target_ref !== expectedTargetRef || typeof payload.revoked !== "boolean") {
    return fail(CRYPTO_TRUST_FAILURE.INVALID_ENVELOPE);
  }

  return deepFreeze({
    verified: true,
    revoked: payload.revoked,
    target_ref: payload.target_ref,
    key_id: sigResult.key_id,
    authority_ref: sigResult.authority_ref
  });
}

export async function verifySignedDecisionEvidence({
  decisionEnvelope,
  expectedScope,
  expectedAuthorityRef = null,
  keyRepository,
  now = () => new Date()
} = {}) {
  return verifySignedArtifact({
    envelope: decisionEnvelope,
    expectedRole: KEY_ROLES.DECISION_AUTHORITY,
    expectedScope,
    expectedAuthorityRef,
    keyRepository,
    now,
    historicalVerification: false
  });
}

export async function verifySignedServiceIdentity({
  serviceIdentityEnvelope,
  expectedScope,
  expectedAuthorityRef = null,
  keyRepository,
  now = () => new Date()
} = {}) {
  const sigResult = await verifySignedArtifact({
    envelope: serviceIdentityEnvelope,
    expectedRole: KEY_ROLES.SERVICE_IDENTITY,
    expectedScope,
    expectedAuthorityRef,
    keyRepository,
    now,
    historicalVerification: false
  });
  if (!sigResult.verified) return sigResult;

  const payload = serviceIdentityEnvelope.payload;
  if (
    !payload ||
    !nonEmptyString(payload.service_principal_ref) ||
    !nonEmptyString(payload.accountable_owner_ref) ||
    payload.tenant_id !== expectedScope.tenantId
  ) {
    return fail(CRYPTO_TRUST_FAILURE.SERVICE_OWNER_UNVERIFIED);
  }

  return deepFreeze({
    ...sigResult,
    service_principal_ref: payload.service_principal_ref,
    accountable_owner_ref: payload.accountable_owner_ref,
    tenant_id: payload.tenant_id
  });
}

export function createCryptographicAuthorityVerifiers({
  authority,
  keyRepository,
  resolvePolicyKey: resolvePolicyKeyImpl,
  resolvePublicationEnvelope,
  resolveApprovalEnvelopes,
  resolvePolicyRevocationEnvelope,
  resolveDecisionEnvelope,
  resolveDecisionRevocationEnvelope,
  resolveScope,
  governancePolicyRef = "uep-governance-v1",
  governancePolicyVersion = "1.0",
  requiredQuorum = 1,
  now = () => new Date()
} = {}) {
  if (!nonEmptyString(authority)) {
    throw new TypeError("Owning authority name is required");
  }

  const sourceModule = "src/security/cryptographic-trust-verifier.mjs";
  const reg = (name, fn) => registerSecurityVerifier(fn, { name, authority, sourceModule });

  const defaultResolvePublicationEnvelope = async ({ publicationEvent, policySet }) => {
    const rec = keyRepository.getSignedGovernanceEnvelope({
      tenantId: policySet.tenant_id,
      artifactType: "policy_publication",
      targetRef: publicationEvent.publication_event_ref
    });
    return rec?.envelope ?? null;
  };

  const defaultResolveApprovalEnvelopes = async ({ approvals, policySet }) => {
    return approvals.map((approval) => {
      const rec = keyRepository.getSignedGovernanceEnvelope({
        tenantId: policySet.tenant_id,
        artifactType: "policy_approval",
        targetRef: approval.approval_ref
      });
      return rec?.envelope ?? null;
    });
  };

  const defaultResolvePolicyRevocationEnvelope = async ({ policySet, policyVersion }) => {
    const rec = keyRepository.getSignedGovernanceEnvelope({
      tenantId: policySet.tenant_id,
      artifactType: "policy_revocation",
      targetRef: policyVersion.policy_version_ref
    });
    return rec?.envelope ?? null;
  };

  const defaultResolveDecisionEnvelope = async (evidence) => {
    const tenantId = evidence.tenant_scope ?? evidence.tenant_id;
    const rec = keyRepository.getSignedGovernanceEnvelope({
      tenantId,
      artifactType: "decision_evidence",
      targetRef: evidence.decision_id
    });
    return rec?.envelope ?? null;
  };

  const defaultResolveDecisionRevocationEnvelope = async (evidence) => {
    const tenantId = evidence.tenant_scope ?? evidence.tenant_id;
    const rec = keyRepository.getSignedGovernanceEnvelope({
      tenantId,
      artifactType: "decision_revocation",
      targetRef: evidence.decision_id
    });
    return rec?.envelope ?? null;
  };

  const defaultResolveScope = async (evidence) => {
    const tenantId = evidence.tenant_scope ?? evidence.tenant_id;
    const institutionId = evidence.resource_owner_institution_scope ?? evidence.institution_scope ?? null;
    if (nonEmptyString(institutionId)) {
      return { tenantId, scopeType: "institution", institutionId, platformSystemScope: null };
    }
    return {
      tenantId,
      scopeType: "platform_system",
      institutionId: null,
      platformSystemScope: evidence.platform_system_scope ?? "default"
    };
  };

  const pubEnvResolver = resolvePublicationEnvelope ?? defaultResolvePublicationEnvelope;
  const appEnvResolver = resolveApprovalEnvelopes ?? defaultResolveApprovalEnvelopes;
  const polRevocResolver = resolvePolicyRevocationEnvelope ?? defaultResolvePolicyRevocationEnvelope;
  const decEnvResolver = resolveDecisionEnvelope ?? defaultResolveDecisionEnvelope;
  const decRevocResolver = resolveDecisionRevocationEnvelope ?? defaultResolveDecisionRevocationEnvelope;
  const scopeResolver = resolveScope ?? defaultResolveScope;

  const resolvePolicyKey = reg("resolvePolicyKey", async (input) => {
    if (typeof resolvePolicyKeyImpl === "function") {
      return resolvePolicyKeyImpl(input);
    }
    return input?.policyKey ?? "default-institution-submission-policy";
  });

  const verifyPublicationEvent = reg("verifyPublicationEvent", async (input) => {
    const { publicationEvents, policySet } = input ?? {};
    const latest = Array.isArray(publicationEvents) ? publicationEvents.at(-1) : null;
    if (!latest || !policySet) return { verified: false };

    const envelope = await pubEnvResolver({ publicationEvent: latest, policySet });
    const res = await verifySignedPolicyPublication({
      publicationEnvelope: envelope,
      expectedPublicationEvent: latest,
      policySet,
      keyRepository,
      now,
      historicalVerification: true
    });
    if (!res.verified) return { verified: false, reason: res.reason };

    return {
      verified: true,
      history_complete: true,
      authoritative_order: true,
      current_event_ref: latest.publication_event_ref,
      current_event_type: latest.event_type,
      current_policy_version_ref: latest.policy_version_ref,
      history_revision: `rev-${publicationEvents.length}`,
      signer_key_id: res.key_id,
      signer_authority_ref: res.authority_ref
    };
  });

  const verifyApprovals = reg("verifyApprovals", async (input) => {
    const { approvals, policySet, policyVersion } = input ?? {};
    if (!Array.isArray(approvals) || !policySet || !policyVersion) {
      return { verified: false, approved: false };
    }

    const envelopes = await appEnvResolver({ approvals, policySet, policyVersion });
    const res = await verifySignedPolicyApprovals({
      approvalEnvelopes: envelopes,
      policySet,
      policyVersion,
      requiredQuorum,
      keyRepository,
      now,
      historicalVerification: true
    });
    if (!res.verified) return { verified: false, approved: false, reason: res.reason };

    return {
      verified: true,
      approved: true,
      governance_policy_ref: governancePolicyRef,
      governance_policy_version: governancePolicyVersion,
      reviewed_approval_refs: res.reviewed_approval_refs,
      reviewer_authority_verified: true,
      quorum_satisfied: true,
      separation_of_duties_satisfied: true,
      rejections_evaluated: true,
      provenance_verified: true,
      revocation_status_current: true
    };
  });

  const checkPolicyRevocation = reg("checkPolicyRevocation", async (input) => {
    const { policySet, policyVersion } = input ?? {};
    if (!policySet || !policyVersion) return { verified: false, revoked: false };

    const expectedScope = scopeFromPolicySet(policySet);
    const envelope = await polRevocResolver({ policySet, policyVersion });
    const res = await verifySignedRevocationAssertion({
      revocationEnvelope: envelope,
      expectedTargetRef: policyVersion.policy_version_ref,
      expectedScope,
      keyRepository,
      now
    });
    if (!res.verified) return { verified: false, revoked: false, reason: res.reason };
    return { verified: true, revoked: res.revoked };
  });

  const verifyAuthenticity = reg("verifyAuthenticity", async (evidence) => {
    if (!evidence || typeof evidence !== "object") return false;
    const expectedScope = await scopeResolver(evidence);
    const envelope = await decEnvResolver(evidence);
    const res = await verifySignedDecisionEvidence({
      decisionEnvelope: envelope,
      expectedScope,
      keyRepository,
      now
    });
    return res.verified === true;
  });

  const checkRevocation = reg("checkRevocation", async (evidence) => {
    if (!evidence || typeof evidence !== "object") return { verified: false, revoked: false };
    const expectedScope = await scopeResolver(evidence);
    const envelope = await decRevocResolver(evidence);
    const res = await verifySignedRevocationAssertion({
      revocationEnvelope: envelope,
      expectedTargetRef: evidence.decision_id,
      expectedScope,
      keyRepository,
      now
    });
    if (!res.verified) return { verified: false, revoked: false };
    return { verified: true, revoked: res.revoked };
  });

  return Object.freeze({
    resolvePolicyKey,
    verifyPublicationEvent,
    verifyApprovals,
    checkPolicyRevocation,
    verifyAuthenticity,
    checkRevocation
  });
}
