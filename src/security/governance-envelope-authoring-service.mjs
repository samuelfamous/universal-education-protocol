import { randomUUID } from "node:crypto";
import { ARTIFACT_TYPE_REQUIRED_ROLE } from "../persistence/sqlite-key-lifecycle.mjs";
import { ENFORCEMENT_STATUS } from "../authorization/policy-enforcement-point.mjs";
import { verifySignedArtifact } from "./cryptographic-trust-verifier.mjs";
import { PROVENANCE_KIND, registerProductionProvenance } from "./production-provenance.mjs";

export const GOVERNANCE_ENVELOPE_ACTIONS = Object.freeze({
  RECORD: "governance.envelope.record"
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

function validateScopeDescriptor({ tenantId, scopeType, institutionId, platformSystemScope }) {
  if (!nonEmptyString(tenantId)) {
    throw new TypeError("tenantId is required");
  }
  if (scopeType === "institution") {
    if (!nonEmptyString(institutionId)) {
      throw new TypeError("institutionId is required for institution-scoped governance envelopes");
    }
    return { tenantId, scopeType: "institution", institutionId };
  }
  if (scopeType === "platform_system") {
    if (!nonEmptyString(platformSystemScope)) {
      throw new TypeError("platformSystemScope is required for platform_system-scoped governance envelopes");
    }
    return { tenantId, scopeType: "platform_system", platformSystemScope };
  }
  if (scopeType === "tenant") {
    return { tenantId, scopeType: "tenant" };
  }
  throw new TypeError(`Unsupported governance envelope scopeType: ${scopeType}`);
}

export function createGovernanceEnvelopeAuthoringService({
  keyRepository,
  resolveTrustedContext,
  evaluatePolicy,
  enforceDecision,
  resolveTenantAuthorityRevision,
  distributedConsistency = null,
  trustedClock = () => new Date().toISOString()
} = {}) {
  if (
    !keyRepository ||
    typeof keyRepository.recordSignedGovernanceEnvelope !== "function" ||
    typeof keyRepository.getSigningKey !== "function"
  ) {
    throw new TypeError("A key lifecycle repository with envelope persistence and key lookup is required");
  }
  if (typeof resolveTrustedContext !== "function") {
    throw new TypeError("resolveTrustedContext is required");
  }
  if (typeof evaluatePolicy !== "function") {
    throw new TypeError("evaluatePolicy is required");
  }
  if (typeof enforceDecision !== "function") {
    throw new TypeError("enforceDecision is required");
  }
  if (typeof resolveTenantAuthorityRevision !== "function") {
    throw new TypeError("resolveTenantAuthorityRevision is required");
  }
  if (typeof trustedClock !== "function") {
    throw new TypeError("trustedClock must be a function");
  }
  if (
    distributedConsistency !== null &&
    (typeof distributedConsistency !== "object" || typeof distributedConsistency.evaluatePreCommit !== "function")
  ) {
    throw new TypeError("distributedConsistency must be null or an object with an evaluatePreCommit function");
  }

  async function recordGovernanceEnvelope({
    authenticatedIdentity,
    envelopeRef,
    artifactType,
    targetRef,
    tenantId,
    scopeType = "institution",
    institutionId = null,
    platformSystemScope = null,
    expectedAuthorityRef = null,
    expectedAuthorityRevision,
    envelope
  } = {}) {
    if (
      !authenticatedIdentity ||
      authenticatedIdentity.verified !== true ||
      !nonEmptyString(authenticatedIdentity.actor_ref)
    ) {
      throw new Error("Unauthenticated caller cannot author signed governance envelopes");
    }

    if (
      !nonEmptyString(envelopeRef) ||
      !nonEmptyString(artifactType) ||
      !nonEmptyString(targetRef) ||
      !nonEmptyString(tenantId) ||
      !envelope ||
      typeof envelope !== "object" ||
      !nonEmptyString(envelope.authority_ref)
    ) {
      throw new TypeError("envelopeRef, artifactType, targetRef, tenantId, and signed envelope are required");
    }

    const expectedRole = ARTIFACT_TYPE_REQUIRED_ROLE[artifactType];
    if (!expectedRole) {
      throw new TypeError(`Unsupported governance artifact type: ${artifactType}`);
    }

    const expectedScope = validateScopeDescriptor({
      tenantId,
      scopeType,
      institutionId,
      platformSystemScope
    });

    const authorityRef = nonEmptyString(expectedAuthorityRef)
      ? expectedAuthorityRef
      : envelope.authority_ref;

    if (envelope.authority_ref !== authorityRef) {
      throw new Error(
        `Envelope authority_ref "${envelope.authority_ref}" does not match expected authority "${authorityRef}"`
      );
    }

    const trustedContext = await resolveTrustedContext({
      authenticatedIdentity,
      tenantId,
      institutionId: scopeType === "institution" ? institutionId : null,
      platformSystemScope: scopeType === "platform_system" ? platformSystemScope : null,
      action: GOVERNANCE_ENVELOPE_ACTIONS.RECORD,
      resourceRef: targetRef
    });

    if (!trustedContext || trustedContext.resolved !== true || !trustedContext.actor?.actor_ref) {
      throw new Error("Trusted actor and authority context could not be resolved");
    }

    if (trustedContext.actor.actor_ref !== authenticatedIdentity.actor_ref) {
      throw new Error("Resolved trusted actor does not match authenticated identity");
    }

    const currentRevision = await resolveTenantAuthorityRevision(tenantId);
    if (
      !Number.isSafeInteger(currentRevision) ||
      currentRevision < 1 ||
      expectedAuthorityRevision !== currentRevision
    ) {
      throw new Error(
        `Stale or invalid tenant authority revision for ${tenantId}: expected ${expectedAuthorityRevision}, current ${currentRevision}`
      );
    }

    const recordedAt = trustedClock();
    if (!nonEmptyString(recordedAt) || !Number.isFinite(Date.parse(recordedAt))) {
      throw new TypeError("trustedClock must return a valid ISO-8601 UTC timestamp");
    }

    const requestId = `gov-env-authz:${randomUUID()}`;
    const operationContext = deepFreeze({
      request_id: requestId,
      actor_ref: trustedContext.actor.actor_ref,
      action: GOVERNANCE_ENVELOPE_ACTIONS.RECORD,
      resource_ref: targetRef,
      artifact_type: artifactType,
      envelope_ref: envelopeRef,
      tenant_id: tenantId,
      institution_id: scopeType === "institution" ? institutionId : null,
      resource_owner_institution_id: scopeType === "institution" ? institutionId : null,
      platform_system_scope: scopeType === "platform_system" ? platformSystemScope : null,
      authority_ref: authorityRef,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt: recordedAt
    });

    let persistedRecord;
    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        const verification = await verifySignedArtifact({
          envelope,
          expectedRole,
          expectedScope,
          expectedAuthorityRef: authorityRef,
          keyRepository,
          now: () => new Date(recordedAt),
          historicalVerification: false
        });

        if (!verification || verification.verified !== true) {
          throw new Error(
            `Cryptographic verification failed for governance envelope: ${verification?.reason ?? "unknown_failure"}`
          );
        }

        if (distributedConsistency !== null) {
          const distCheck = await distributedConsistency.evaluatePreCommit({
            trustedContext,
            operationContext,
            authorizationEvidence: decisionEvidence,
            envelopeRef,
            artifactType,
            targetRef,
            commitAt: recordedAt
          });
          if (!distCheck || distCheck.allow_commit !== true) {
            throw new Error(distCheck?.reason ?? "Distributed consistency pre-commit check failed");
          }
        }

        persistedRecord = keyRepository.recordSignedGovernanceEnvelope({
          envelopeRef,
          artifactType,
          targetRef,
          tenantId,
          envelope,
          recordedAt,
          expectedAuthorityRevision: currentRevision,
          requireActiveKey: true
        });

        return persistedRecord;
      }
    });

    if (!enforcement || enforcement.status !== ENFORCEMENT_STATUS.EXECUTED) {
      throw new Error(
        `Governance envelope authoring rejected: ${enforcement?.reason ?? "enforcement_denied"}`
      );
    }

    return persistedRecord;
  }

  return registerProductionProvenance(
    Object.freeze({
      recordGovernanceEnvelope
    }),
    {
      kind: PROVENANCE_KIND.GOVERNANCE_ENVELOPE_AUTHORING_SERVICE,
      sourceModule: "src/security/governance-envelope-authoring-service.mjs",
      ownerToken: keyRepository
    }
  );
}
