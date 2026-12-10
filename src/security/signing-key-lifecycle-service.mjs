import { randomUUID } from "node:crypto";
import { KEY_STATUS } from "../persistence/sqlite-key-lifecycle.mjs";
import { ENFORCEMENT_STATUS } from "../authorization/policy-enforcement-point.mjs";
import { PROVENANCE_KIND, registerProductionProvenance } from "./production-provenance.mjs";

export const KEY_LIFECYCLE_ACTIONS = Object.freeze({
  BOOTSTRAP_TRUST_ANCHOR: "key.trust_anchor.bootstrap",
  ENROLL: "key.lifecycle.enroll",
  ACTIVATE: "key.lifecycle.activate",
  SUSPEND: "key.lifecycle.suspend",
  REINSTATE: "key.lifecycle.reinstate",
  RETIRE: "key.lifecycle.retire",
  REVOKE: "key.lifecycle.revoke",
  ROTATE: "key.lifecycle.rotate"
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

export function createSigningKeyLifecycleService({
  keyRepository,
  resolveTrustedContext,
  evaluatePolicy,
  enforceDecision,
  resolveTenantAuthorityRevision,
  verifyGovernanceBootstrap,
  distributedConsistency = null,
  trustedClock = () => new Date().toISOString()
} = {}) {
  if (!keyRepository || typeof keyRepository.registerSigningKey !== "function") {
    throw new TypeError("A signing key lifecycle repository is required");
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
  if (
    distributedConsistency !== null &&
    (typeof distributedConsistency !== "object" || typeof distributedConsistency.evaluatePreCommit !== "function")
  ) {
    throw new TypeError("distributedConsistency must be null or an object with an evaluatePreCommit function");
  }

  async function authorizeAndExecute({
    action,
    authenticatedIdentity,
    tenantId,
    institutionId = null,
    platformSystemScope = null,
    authorityRef,
    resourceRef,
    expectedAuthorityRevision,
    executeMutation
  }) {
    if (
      !authenticatedIdentity ||
      authenticatedIdentity.verified !== true ||
      !nonEmptyString(authenticatedIdentity.actor_ref)
    ) {
      throw new Error("Unauthenticated caller cannot mutate signing key lifecycle");
    }

    if (!nonEmptyString(tenantId) || !nonEmptyString(authorityRef) || !nonEmptyString(resourceRef)) {
      throw new TypeError("tenantId, authorityRef, and resourceRef are required");
    }

    const trustedContext = await resolveTrustedContext({
      authenticatedIdentity,
      tenantId,
      institutionId,
      platformSystemScope,
      action,
      resourceRef
    });

    if (!trustedContext || trustedContext.resolved !== true || !trustedContext.actor?.actor_ref) {
      throw new Error("Trusted actor and authority context could not be resolved");
    }

    if (trustedContext.actor.actor_ref !== authenticatedIdentity.actor_ref) {
      throw new Error("Resolved trusted actor does not match authenticated identity");
    }

    const currentRevision = await resolveTenantAuthorityRevision(tenantId);
    if (
      !Number.isInteger(currentRevision) ||
      currentRevision <= 0 ||
      expectedAuthorityRevision !== currentRevision
    ) {
      throw new Error(
        `Stale or invalid tenant authority revision for ${tenantId}: expected ${expectedAuthorityRevision}, current ${currentRevision}`
      );
    }

    const occurredAt = trustedClock();
    const requestId = `key-authz:${randomUUID()}`;
    const operationContext = deepFreeze({
      request_id: requestId,
      actor_ref: trustedContext.actor.actor_ref,
      action,
      resource_ref: resourceRef,
      tenant_id: tenantId,
      institution_id: institutionId,
      resource_owner_institution_id: institutionId,
      platform_system_scope: platformSystemScope,
      authority_ref: authorityRef,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let mutationResult;
    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        if (distributedConsistency !== null) {
          const distCheck = await distributedConsistency.evaluatePreCommit({
            trustedContext,
            operationContext,
            authorizationEvidence: decisionEvidence,
            commitAt: trustedClock()
          });
          if (!distCheck || distCheck.allow_commit !== true) {
            throw new Error(distCheck?.reason ?? "Distributed consistency pre-commit check failed");
          }
        }
        mutationResult = await executeMutation({
          verifiedActorRef: trustedContext.actor.actor_ref,
          occurredAt,
          tenantAuthorityRevision: currentRevision
        });
        return mutationResult;
      }
    });

    if (!enforcement || enforcement.status !== ENFORCEMENT_STATUS.EXECUTED || enforcement.executed !== true) {
      throw new Error(
        `Signing key lifecycle action "${action}" denied by policy enforcement (${enforcement?.reason ?? "unexecuted"})`
      );
    }

    return deepFreeze({
      status: "executed",
      action,
      actor_ref: trustedContext.actor.actor_ref,
      authority_ref: authorityRef,
      tenant_authority_revision: currentRevision,
      result: mutationResult
    });
  }

  async function bootstrapTrustAnchor({
    authenticatedIdentity,
    tenantId,
    institutionId = null,
    platformSystemScope = null,
    authorityRef,
    keySpec,
    governanceAttestation,
    expectedAuthorityRevision,
    reason = "Governed trust-anchor bootstrap"
  }) {
    if (typeof verifyGovernanceBootstrap !== "function") {
      throw new Error("Trust-anchor bootstrap verifier is not configured");
    }
    if (!governanceAttestation || typeof governanceAttestation !== "object") {
      throw new TypeError("Multi-approver governance attestation is required for trust-anchor bootstrap");
    }

    return authorizeAndExecute({
      action: KEY_LIFECYCLE_ACTIONS.BOOTSTRAP_TRUST_ANCHOR,
      authenticatedIdentity,
      tenantId,
      institutionId,
      platformSystemScope,
      authorityRef,
      resourceRef: `signing-key:${keySpec?.keyId ?? "unknown"}`,
      expectedAuthorityRevision,
      executeMutation: async ({
        verifiedActorRef,
        occurredAt,
        tenantAuthorityRevision
      }) => {
        const bootstrapCheck = await verifyGovernanceBootstrap({
          applicantActorRef: verifiedActorRef,
          authorityRef,
          tenantId,
          institutionId,
          platformSystemScope,
          keySpec,
          governanceAttestation
        });

        if (!bootstrapCheck || bootstrapCheck.verified !== true || bootstrapCheck.approved !== true) {
          throw new Error(
            `Trust-anchor bootstrap governance verification failed (${bootstrapCheck?.reason ?? "unverified"})`
          );
        }

        const approvers = Array.isArray(bootstrapCheck.approver_actor_refs)
          ? bootstrapCheck.approver_actor_refs
          : [];

        if (
          approvers.includes(verifiedActorRef) ||
          approvers.includes(keySpec.ownerActorRef)
        ) {
          throw new Error(
            "Trust-anchor bootstrap forbids self-elevation by applicant or key owner"
          );
        }

        return keyRepository.bootstrapSigningKey({
          ...keySpec,
          tenantId,
          institutionId,
          platformSystemScope,
          authorityRef,
          actorRef: verifiedActorRef,
          reason,
          occurredAt,
          expectedAuthorityRevision: tenantAuthorityRevision
        });
      }
    });
  }

  async function enrollKey({
    authenticatedIdentity,
    tenantId,
    institutionId = null,
    platformSystemScope = null,
    authorityRef,
    keySpec,
    expectedAuthorityRevision,
    reason = "Authorized key enrollment"
  }) {
    return authorizeAndExecute({
      action: KEY_LIFECYCLE_ACTIONS.ENROLL,
      authenticatedIdentity,
      tenantId,
      institutionId,
      platformSystemScope,
      authorityRef,
      resourceRef: `signing-key:${keySpec?.keyId ?? "unknown"}`,
      expectedAuthorityRevision,
      executeMutation: async ({
        verifiedActorRef,
        occurredAt,
        tenantAuthorityRevision
      }) =>
        keyRepository.registerSigningKey({
          ...keySpec,
          authorityRef,
          tenantId,
          institutionId,
          platformSystemScope,
          actorRef: verifiedActorRef,
          reason,
          occurredAt,
          expectedAuthorityRevision: tenantAuthorityRevision
        })
    });
  }

  async function transitionKey({
    authenticatedIdentity,
    tenantId,
    institutionId = null,
    platformSystemScope = null,
    authorityRef,
    keyId,
    targetStatus,
    compromise = false,
    newValidUntil = null,
    expectedAuthorityRevision,
    reason
  }) {
    const actionMap = {
      [KEY_STATUS.ACTIVE]: KEY_LIFECYCLE_ACTIONS.ACTIVATE,
      [KEY_STATUS.SUSPENDED]: KEY_LIFECYCLE_ACTIONS.SUSPEND,
      [KEY_STATUS.RETIRED]: KEY_LIFECYCLE_ACTIONS.RETIRE,
      [KEY_STATUS.REVOKED]: KEY_LIFECYCLE_ACTIONS.REVOKE
    };
    const existing = keyRepository.getSigningKey(keyId);
    const action =
      existing?.status === KEY_STATUS.SUSPENDED && targetStatus === KEY_STATUS.ACTIVE
        ? KEY_LIFECYCLE_ACTIONS.REINSTATE
        : actionMap[targetStatus] ?? KEY_LIFECYCLE_ACTIONS.REVOKE;

    return authorizeAndExecute({
      action,
      authenticatedIdentity,
      tenantId,
      institutionId,
      platformSystemScope,
      authorityRef,
      resourceRef: `signing-key:${keyId}`,
      expectedAuthorityRevision,
      executeMutation: async ({
        verifiedActorRef,
        occurredAt,
        tenantAuthorityRevision
      }) =>
        keyRepository.transitionSigningKey({
          keyId,
          targetStatus,
          actorRef: verifiedActorRef,
          authorityRef,
          reason,
          occurredAt,
          compromise,
          newValidUntil,
          tenantId,
          expectedAuthorityRevision: tenantAuthorityRevision
        })
    });
  }

  async function rotateKey({
    authenticatedIdentity,
    tenantId,
    institutionId = null,
    platformSystemScope = null,
    authorityRef,
    currentKeyId,
    replacementKey,
    expectedAuthorityRevision,
    reason = "Authorized key rotation"
  }) {
    return authorizeAndExecute({
      action: KEY_LIFECYCLE_ACTIONS.ROTATE,
      authenticatedIdentity,
      tenantId,
      institutionId,
      platformSystemScope,
      authorityRef,
      resourceRef: `signing-key:${currentKeyId}`,
      expectedAuthorityRevision,
      executeMutation: async ({
        verifiedActorRef,
        occurredAt,
        tenantAuthorityRevision
      }) =>
        keyRepository.rotateSigningKey({
          currentKeyId,
          replacementKey: {
            ...replacementKey,
            tenantId,
            institutionId,
            platformSystemScope
          },
          tenantId,
          expectedAuthorityRevision: tenantAuthorityRevision,
          actorRef: verifiedActorRef,
          authorityRef,
          reason,
          occurredAt
        })
    });
  }

  return registerProductionProvenance(
    Object.freeze({
      bootstrapTrustAnchor,
      enrollKey,
      transitionKey,
      rotateKey
    }),
    {
      kind: PROVENANCE_KIND.KEY_LIFECYCLE_SERVICE,
      sourceModule: "src/security/signing-key-lifecycle-service.mjs",
      ownerToken: keyRepository
    }
  );
}
