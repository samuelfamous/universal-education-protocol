import { randomUUID } from "node:crypto";
import { verifySignedArtifact } from "./cryptographic-trust-verifier.mjs";
import {
  computePublicJwkThumbprint,
  KEY_ROLES,
  KEY_STATUS
} from "../persistence/sqlite-key-lifecycle.mjs";
import { PHASE42_EVIDENCE_STAGES } from "../../scripts/phase42-evidence-attestation.mjs";
import { ENFORCEMENT_STATUS } from "../authorization/policy-enforcement-point.mjs";
import {
  PROVENANCE_KIND,
  registerProductionProvenance
} from "./production-provenance.mjs";

export const INSTITUTIONAL_EVIDENCE_ACTIONS = Object.freeze({
  AUTHORIZE: "institutional.evidence.authorization.issue",
  REVOKE: "institutional.evidence.authorization.revoke"
});

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function freeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freeze(child);
  return Object.freeze(value);
}

export function createInstitutionalEvidenceAuthorizationService({
  authorizationRepository,
  keyRepository,
  resolveTrustedContext,
  resolveTenantAuthorityRevision,
  evaluatePolicy,
  enforceDecision,
  trustedClock = () => new Date().toISOString()
} = {}) {
  if (
    !authorizationRepository ||
    typeof authorizationRepository.authorizeEvidenceSigner !== "function" ||
    typeof authorizationRepository.revokeEvidenceSigner !== "function"
  ) {
    throw new TypeError("Institutional evidence authorization repository is required");
  }

  if (!keyRepository || typeof keyRepository.getSigningKey !== "function") {
    throw new TypeError("Signing key repository is required");
  }

  for (const [name, fn] of Object.entries({
    resolveTrustedContext,
    resolveTenantAuthorityRevision,
    evaluatePolicy,
    enforceDecision,
    trustedClock
  })) {
    if (typeof fn !== "function") throw new TypeError(`${name} is required`);
  }

  async function authorizeEvidenceSigner({
    authenticatedIdentity,
    tenantId,
    institutionId,
    evidenceKeyId,
    verifierId,
    verifierOrganization,
    allowedStages,
    notBefore,
    notAfter,
    governanceEnvelope,
    expectedAuthorityRevision,
    reason
  } = {}) {
    if (
      !authenticatedIdentity ||
      authenticatedIdentity.verified !== true ||
      !nonEmptyString(authenticatedIdentity.actor_ref)
    ) {
      throw new Error("Unauthenticated caller cannot authorize evidence signers");
    }

    const required = [
      tenantId, institutionId, evidenceKeyId, verifierId, verifierOrganization,
      notBefore, notAfter, reason
    ];

    if (!required.every(nonEmptyString) || !Array.isArray(allowedStages)) {
      throw new TypeError("Complete evidence authorization metadata is required");
    }

    if (
      !governanceEnvelope ||
      typeof governanceEnvelope !== "object" ||
      !nonEmptyString(governanceEnvelope.key_id) ||
      governanceEnvelope.key_id === evidenceKeyId
    ) {
      throw new Error("A distinct governance signing key is required");
    }

    const trustedContext = await resolveTrustedContext({
      authenticatedIdentity,
      tenantId,
      institutionId,
      action: INSTITUTIONAL_EVIDENCE_ACTIONS.AUTHORIZE,
      resourceRef: evidenceKeyId
    });

    if (
      !trustedContext ||
      trustedContext.resolved !== true ||
      trustedContext.actor?.actor_ref !== authenticatedIdentity.actor_ref
    ) {
      throw new Error("Trusted authorization context could not be resolved");
    }

    const currentRevision = await resolveTenantAuthorityRevision(tenantId);

    if (
      !Number.isSafeInteger(currentRevision) ||
      currentRevision < 1 ||
      currentRevision !== expectedAuthorityRevision
    ) {
      throw new Error("Stale or invalid tenant authority revision");
    }

    const occurredAt = trustedClock();

    if (!nonEmptyString(occurredAt) || !Number.isFinite(Date.parse(occurredAt))) {
      throw new TypeError("Trusted clock returned an invalid timestamp");
    }

    const evidenceKey = await keyRepository.getSigningKey(evidenceKeyId);
    const governanceKey = await keyRepository.getSigningKey(governanceEnvelope.key_id);

    if (!evidenceKey || !governanceKey) {
      throw new Error("Evidence or governance signing key was not found");
    }

    const occurredAtMs = Date.parse(occurredAt);
    const evidenceKeyNotBefore = Date.parse(evidenceKey?.valid_from);
    const evidenceKeyNotAfter = Date.parse(evidenceKey?.valid_until);

    if (
      evidenceKey.status !== KEY_STATUS.ACTIVE ||
      evidenceKey.compromise_revoked !== false ||
      !Number.isFinite(evidenceKeyNotBefore) ||
      !Number.isFinite(evidenceKeyNotAfter) ||
      evidenceKeyNotBefore > occurredAtMs ||
      evidenceKeyNotAfter <= occurredAtMs ||
      evidenceKeyNotBefore >= evidenceKeyNotAfter
    ) {
      throw new Error("Evidence signing key is inactive, compromised, or outside its validity window");
    }

    if (
      evidenceKey.public_jwk?.kty !== "OKP" ||
      evidenceKey.public_jwk?.crv !== "Ed25519" ||
      computePublicJwkThumbprint(evidenceKey.public_jwk) !==
        evidenceKey.public_key_thumbprint
    ) {
      throw new Error("Evidence signing key must have a valid, matching Ed25519 public-key thumbprint");
    }

    const allowedStageSet = new Set([...PHASE42_EVIDENCE_STAGES, "INSTITUTIONAL_JOURNEY"]);

    if (
      allowedStages.length === 0 ||
      new Set(allowedStages).size !== allowedStages.length ||
      allowedStages.some(
        (stage) => typeof stage !== "string" || !allowedStageSet.has(stage)
      )
    ) {
      throw new Error("Evidence authorization contains unsupported or duplicate stages");
    }

    if (
      evidenceKey.tenant_id !== tenantId ||
      evidenceKey.scope_type !== "institution" ||
      evidenceKey.institution_id !== institutionId ||
      evidenceKey.algorithm !== "EdDSA"
    ) {
      throw new Error("Evidence key is not scoped to the requested institution");
    }

    if (
      governanceKey.key_role !== KEY_ROLES.POLICY_APPROVAL ||
      governanceKey.tenant_id !== tenantId ||
      governanceKey.authority_ref !== governanceEnvelope.authority_ref
    ) {
      throw new Error("Governance signer is not an authorized policy approval key");
    }

    const expectedPayload = {
      purpose: "institutional_evidence_signer_authorization",
      tenant_id: tenantId,
      institution_id: institutionId,
      evidence_key_id: evidenceKeyId,
      evidence_key_thumbprint: evidenceKey.public_key_thumbprint,
      verifier_id: verifierId,
      verifier_organization: verifierOrganization,
      allowed_stages: [...allowedStages].sort(),
      not_before: notBefore,
      not_after: notAfter
    };

    const actualPayload = governanceEnvelope.payload;

    if (
      !actualPayload ||
      Object.keys(expectedPayload).some(
        (key) => JSON.stringify(actualPayload[key]) !== JSON.stringify(expectedPayload[key])
      ) ||
      Object.keys(actualPayload).length !== Object.keys(expectedPayload).length
    ) {
      throw new Error("Governance signature payload does not match the requested authorization");
    }

    const signatureVerification = await verifySignedArtifact({
      envelope: governanceEnvelope,
      expectedRole: KEY_ROLES.POLICY_APPROVAL,
      expectedScope: {
        tenantId,
        scopeType: "institution",
        institutionId
      },
      expectedAuthorityRef: governanceKey.authority_ref,
      keyRepository,
      now: () => new Date(occurredAt),
      historicalVerification: false
    });

    if (!signatureVerification?.verified) {
      throw new Error(
        `Governance authorization signature rejected: ${signatureVerification?.reason ?? "verification_failed"}`
      );
    }

    const operationContext = freeze({
      request_id: `evidence-auth:${randomUUID()}`,
      actor_ref: trustedContext.actor.actor_ref,
      action: INSTITUTIONAL_EVIDENCE_ACTIONS.AUTHORIZE,
      resource_ref: evidenceKeyId,
      tenant_id: tenantId,
      institution_id: institutionId,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let persisted;

    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        persisted = authorizationRepository.authorizeEvidenceSigner({
          tenantId,
          institutionId,
          evidenceKeyId,
          verifierId,
          verifierOrganization,
          allowedStages,
          notBefore,
          notAfter,
          governanceKeyId: governanceEnvelope.key_id,
          authorityRef: governanceEnvelope.authority_ref,
          authorizationEnvelope: governanceEnvelope,
          actorRef: trustedContext.actor.actor_ref,
          reason,
          createdAt: occurredAt,
          expectedAuthorityRevision: currentRevision
        });

        return persisted;
      }
    });

    if (enforcement?.status !== ENFORCEMENT_STATUS.EXECUTED) {
      throw new Error(`Evidence authorization denied: ${enforcement?.reason ?? "policy_denied"}`);
    }

    return persisted;
  }

  async function revokeEvidenceSigner({
    authenticatedIdentity,
    tenantId,
    authorizationRef,
    expectedAuthorityRevision,
    reason
  } = {}) {
    if (
      !authenticatedIdentity ||
      authenticatedIdentity.verified !== true ||
      !nonEmptyString(authenticatedIdentity.actor_ref)
    ) {
      throw new Error("Unauthenticated caller cannot revoke evidence authorization");
    }

    const current = authorizationRepository.getAuthorization(authorizationRef);

    if (!current || current.tenant_id !== tenantId) {
      throw new Error("Evidence authorization not found in requested tenant");
    }

    const trustedContext = await resolveTrustedContext({
      authenticatedIdentity,
      tenantId,
      institutionId: current.institution_id,
      action: INSTITUTIONAL_EVIDENCE_ACTIONS.REVOKE,
      resourceRef: authorizationRef
    });

    if (
      !trustedContext ||
      trustedContext.resolved !== true ||
      trustedContext.actor?.actor_ref !== authenticatedIdentity.actor_ref
    ) {
      throw new Error("Trusted revocation context could not be resolved");
    }

    const revision = await resolveTenantAuthorityRevision(tenantId);

    if (
      !Number.isSafeInteger(revision) ||
      revision !== expectedAuthorityRevision
    ) {
      throw new Error("Stale or invalid tenant authority revision");
    }

    const occurredAt = trustedClock();
    const operationContext = freeze({
      request_id: `evidence-revoke:${randomUUID()}`,
      actor_ref: trustedContext.actor.actor_ref,
      action: INSTITUTIONAL_EVIDENCE_ACTIONS.REVOKE,
      resource_ref: authorizationRef,
      tenant_id: tenantId,
      institution_id: current.institution_id,
      tenant_authority_revision: revision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let persisted;

    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        persisted = authorizationRepository.revokeEvidenceSigner({
          authorizationRef,
          tenantId,
          actorRef: trustedContext.actor.actor_ref,
          reason,
          occurredAt,
          expectedAuthorityRevision: revision
        });

        return persisted;
      }
    });

    if (enforcement?.status !== ENFORCEMENT_STATUS.EXECUTED) {
      throw new Error(`Evidence revocation denied: ${enforcement?.reason ?? "policy_denied"}`);
    }

    return persisted;
  }

  return registerProductionProvenance(
    Object.freeze({
      authorizeEvidenceSigner,
      revokeEvidenceSigner
    }),
    {
      kind: PROVENANCE_KIND.GOVERNANCE_ENVELOPE_AUTHORING_SERVICE,
      sourceModule: "src/security/institutional-evidence-authorization-service.mjs",
      ownerToken: authorizationRepository
    }
  );
}
