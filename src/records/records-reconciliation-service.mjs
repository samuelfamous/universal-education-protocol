import { randomUUID } from "node:crypto";
import { ENFORCEMENT_STATUS } from "../authorization/policy-enforcement-point.mjs";
import { createImmutableSnapshot } from "../security/immutable-snapshot.mjs";
import {
  ReconciliationBoundaryError,
  validateReconciliationCandidate,
  validateReconciliationResolution
} from "./records-reconciliation.mjs";

export const RECORDS_RECONCILIATION_ACTIONS = Object.freeze({
  EVALUATE: "records.reconciliation.evaluate",
  RESOLVE: "records.reconciliation.resolve",
  READ: "records.reconciliation.read"
});

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function requireFunction(name, fn) {
  if (typeof fn !== "function") {
    throw new TypeError(`${name} is required`);
  }
}

function authorizationDeniedError(message) {
  const err = new Error(message);
  err.code = "POLICY_DENIED";
  return err;
}

export function createAuthorizedRecordsReconciliationService({
  repository,
  resolveTrustedContext,
  evaluatePolicy,
  enforceDecision,
  resolveTenantAuthorityRevision,
  resolveIssuerAuthority = null,
  distributedConsistency = null,
  trustedClock = () => new Date().toISOString()
} = {}) {
  if (!repository || typeof repository !== "object") {
    throw new TypeError("repository is required");
  }
  for (const method of ["recordEvaluation", "resolveCase", "getCase", "listEvidence", "listDecisions"]) {
    requireFunction(`repository.${method}`, repository[method]);
  }
  requireFunction("resolveTrustedContext", resolveTrustedContext);
  requireFunction("evaluatePolicy", evaluatePolicy);
  requireFunction("enforceDecision", enforceDecision);
  requireFunction("resolveTenantAuthorityRevision", resolveTenantAuthorityRevision);
  requireFunction("trustedClock", trustedClock);

  if (resolveIssuerAuthority !== null && typeof resolveIssuerAuthority !== "function") {
    throw new TypeError("resolveIssuerAuthority must be null or a function");
  }

  if (
    distributedConsistency !== null &&
    (typeof distributedConsistency !== "object" ||
      typeof distributedConsistency.evaluatePreCommit !== "function")
  ) {
    throw new TypeError(
      "distributedConsistency must be null or an object with an evaluatePreCommit function"
    );
  }

  function assertAuthenticated(authenticatedIdentity) {
    if (
      !authenticatedIdentity ||
      authenticatedIdentity.verified !== true ||
      !nonEmptyString(authenticatedIdentity.actor_ref)
    ) {
      throw authorizationDeniedError(
        "Unauthenticated caller cannot access records reconciliation operations"
      );
    }
  }

  async function resolveAndVerifyContext({
    authenticatedIdentity,
    tenantId,
    institutionId,
    action,
    resourceRef,
    expectedAuthorityRevision = null,
    requireRevision = true
  }) {
    const trustedContext = await resolveTrustedContext({
      authenticatedIdentity,
      tenantId,
      institutionId,
      platformSystemScope: null,
      action,
      resourceRef
    });

    if (
      !trustedContext ||
      trustedContext.resolved !== true ||
      trustedContext.trusted !== true ||
      !trustedContext.actor?.actor_ref
    ) {
      throw authorizationDeniedError(
        `Trusted actor and authority context could not be resolved (${trustedContext?.reason ?? "unresolved"})`
      );
    }

    if (trustedContext.actor.actor_ref !== authenticatedIdentity.actor_ref) {
      throw authorizationDeniedError(
        "Resolved trusted actor does not match authenticated identity"
      );
    }

    if (trustedContext.tenant?.tenant_id !== tenantId) {
      throw authorizationDeniedError("Trusted tenant boundary mismatch");
    }

    if (
      trustedContext.resource?.record_scope !== "institution_scoped" ||
      trustedContext.resource?.record_owner_institution_id !== institutionId
    ) {
      throw authorizationDeniedError(
        "Resource ownership does not match institutional scope"
      );
    }

    let currentRevision = null;
    if (requireRevision) {
      currentRevision = await resolveTenantAuthorityRevision(tenantId);
      const resolvedRevision =
        typeof trustedContext.authority_revision === "number"
          ? trustedContext.authority_revision
          : trustedContext.authority_revision?.revision;
      if (
        !Number.isSafeInteger(currentRevision) ||
        currentRevision <= 0 ||
        resolvedRevision !== currentRevision
      ) {
        throw authorizationDeniedError(
          `Tenant authority revision could not be verified for ${tenantId}`
        );
      }

      if (
        expectedAuthorityRevision !== null &&
        expectedAuthorityRevision !== currentRevision
      ) {
        throw authorizationDeniedError(
          `Stale or invalid tenant authority revision for ${tenantId}: expected ${expectedAuthorityRevision}, current ${currentRevision}`
        );
      }
    }

    return { trustedContext, currentRevision };
  }

  async function evaluateCandidate({
    authenticatedIdentity,
    candidate,
    expectedAuthorityRevision
  } = {}) {
    assertAuthenticated(authenticatedIdentity);
    const validated = validateReconciliationCandidate(candidate);

    if (
      !Number.isSafeInteger(expectedAuthorityRevision) ||
      expectedAuthorityRevision <= 0
    ) {
      throw new TypeError("expectedAuthorityRevision must be a positive safe integer");
    }

    const resourceRef = `records-reconciliation:${validated.tenantId}:${validated.reviewingInstitutionId}:${validated.idempotencyKey}`;

    const { trustedContext, currentRevision } = await resolveAndVerifyContext({
      authenticatedIdentity,
      tenantId: validated.tenantId,
      institutionId: validated.reviewingInstitutionId,
      action: RECORDS_RECONCILIATION_ACTIONS.EVALUATE,
      resourceRef,
      expectedAuthorityRevision,
      requireRevision: true
    });

    // If an authoritative issuer status resolver is wired, verify live issuer status so
    // stale/forged issuerEvidence claims cannot bypass revoked authority checks.
    let effectiveCandidate = validated;
    if (resolveIssuerAuthority !== null) {
      const liveIssuer = await resolveIssuerAuthority({
        tenantId: validated.tenantId,
        issuerInstitutionId: validated.issuerInstitutionId
      });
      const liveStatus =
        typeof liveIssuer?.status === "string"
          ? liveIssuer.status.trim().toLowerCase()
          : "unverified";
      const liveVerified = liveIssuer?.verified === true && liveStatus === "active";
      effectiveCandidate = createImmutableSnapshot({
        ...validated,
        issuerEvidence: {
          verified: validated.issuerEvidence.verified && liveVerified,
          authorityStatus: liveVerified ? validated.issuerEvidence.authorityStatus : liveStatus,
          attestationRef: liveVerified ? validated.issuerEvidence.attestationRef : null
        }
      });
    }

    const occurredAt = trustedClock();
    const requestId = `rec-recon-eval:${randomUUID()}`;
    const operationContext = createImmutableSnapshot({
      request_id: requestId,
      actor_ref: trustedContext.actor.actor_ref,
      action: RECORDS_RECONCILIATION_ACTIONS.EVALUATE,
      resource_ref: resourceRef,
      tenant_id: validated.tenantId,
      institution_id: validated.reviewingInstitutionId,
      resource_owner_institution_id: validated.reviewingInstitutionId,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let recorded;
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
            throw new Error(
              distCheck?.reason ?? "Distributed consistency pre-commit check failed"
            );
          }
        }

        recorded = repository.recordEvaluation(effectiveCandidate, {
          expectedAuthorityRevision: currentRevision
        });
        return recorded;
      }
    });

    if (
      !enforcement ||
      enforcement.status !== ENFORCEMENT_STATUS.EXECUTED ||
      enforcement.executed !== true
    ) {
      throw authorizationDeniedError(
        `Records reconciliation evaluation denied by policy enforcement (${enforcement?.reason ?? "unexecuted"})`
      );
    }

    return createImmutableSnapshot({
      status: "executed",
      action: RECORDS_RECONCILIATION_ACTIONS.EVALUATE,
      actor_ref: trustedContext.actor.actor_ref,
      tenant_authority_revision: currentRevision,
      reconciliationCase: recorded.reconciliationCase,
      evidence: recorded.evidence,
      idempotentReplay: recorded.idempotentReplay
    });
  }

  async function resolveReconciliationCase({
    authenticatedIdentity,
    resolution,
    expectedAuthorityRevision
  } = {}) {
    assertAuthenticated(authenticatedIdentity);
    const validated = validateReconciliationResolution(resolution);

    if (
      !Number.isSafeInteger(expectedAuthorityRevision) ||
      expectedAuthorityRevision <= 0
    ) {
      throw new TypeError("expectedAuthorityRevision must be a positive safe integer");
    }

    const existingCase = repository.getCase(validated.caseId, validated.tenantId);
    if (existingCase.reviewingInstitutionId !== validated.reviewingInstitutionId) {
      throw authorizationDeniedError(
        "Reconciliation case does not belong to reviewing institution"
      );
    }

    const resourceRef = `records-reconciliation:${validated.tenantId}:${existingCase.caseId}`;
    const { trustedContext, currentRevision } = await resolveAndVerifyContext({
      authenticatedIdentity,
      tenantId: validated.tenantId,
      institutionId: validated.reviewingInstitutionId,
      action: RECORDS_RECONCILIATION_ACTIONS.RESOLVE,
      resourceRef,
      expectedAuthorityRevision,
      requireRevision: true
    });

    // Rule 4 & 6: Enforce human reviewer at the trusted identity layer (not just caller JSON)
    if (trustedContext.actor.actor_type !== "person") {
      throw new ReconciliationBoundaryError(
        "Reconciliation resolution requires an authorized human person actor"
      );
    }

    const occurredAt = trustedClock();
    const requestId = `rec-recon-resolve:${randomUUID()}`;
    const operationContext = createImmutableSnapshot({
      request_id: requestId,
      actor_ref: trustedContext.actor.actor_ref,
      action: RECORDS_RECONCILIATION_ACTIONS.RESOLVE,
      resource_ref: resourceRef,
      tenant_id: validated.tenantId,
      institution_id: validated.reviewingInstitutionId,
      resource_owner_institution_id: validated.reviewingInstitutionId,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let resolvedResult;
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
            throw new Error(
              distCheck?.reason ?? "Distributed consistency pre-commit check failed"
            );
          }
        }

        resolvedResult = repository.resolveCase(validated, {
          actorRef: trustedContext.actor.actor_ref,
          expectedAuthorityRevision: currentRevision
        });
        return resolvedResult;
      }
    });

    if (
      !enforcement ||
      enforcement.status !== ENFORCEMENT_STATUS.EXECUTED ||
      enforcement.executed !== true
    ) {
      throw authorizationDeniedError(
        `Records reconciliation resolution denied by policy enforcement (${enforcement?.reason ?? "unexecuted"})`
      );
    }

    return createImmutableSnapshot({
      status: "executed",
      action: RECORDS_RECONCILIATION_ACTIONS.RESOLVE,
      actor_ref: trustedContext.actor.actor_ref,
      tenant_authority_revision: currentRevision,
      reconciliationCase: resolvedResult.reconciliationCase,
      decision: resolvedResult.decision
    });
  }

  async function inspectReconciliationCase({
    authenticatedIdentity,
    tenantId,
    institutionId,
    caseId
  } = {}) {
    assertAuthenticated(authenticatedIdentity);
    if (
      !nonEmptyString(tenantId) ||
      !nonEmptyString(institutionId) ||
      !nonEmptyString(caseId)
    ) {
      throw new TypeError("tenantId, institutionId, and caseId are required");
    }

    const reconciliationCase = repository.getCase(caseId, tenantId);
    if (
      reconciliationCase.reviewingInstitutionId !== institutionId &&
      reconciliationCase.issuerInstitutionId !== institutionId
    ) {
      throw authorizationDeniedError(
        "Institution is not a party to this reconciliation case"
      );
    }

    const resourceRef = `records-reconciliation:${tenantId}:${reconciliationCase.caseId}`;
    const { trustedContext, currentRevision } = await resolveAndVerifyContext({
      authenticatedIdentity,
      tenantId,
      institutionId,
      action: RECORDS_RECONCILIATION_ACTIONS.READ,
      resourceRef,
      requireRevision: true
    });

    const occurredAt = trustedClock();
    const operationContext = createImmutableSnapshot({
      request_id: `rec-recon-read:${randomUUID()}`,
      actor_ref: trustedContext.actor.actor_ref,
      action: RECORDS_RECONCILIATION_ACTIONS.READ,
      resource_ref: resourceRef,
      tenant_id: tenantId,
      institution_id: institutionId,
      resource_owner_institution_id: institutionId,
      tenant_authority_revision: currentRevision
    });

    const decisionEvidence = await evaluatePolicy({
      trustedContext,
      operationContext,
      occurredAt
    });

    let evidence;
    let decisions;
    const enforcement = await enforceDecision({
      decisionEvidence,
      trustedContext,
      operationContext,
      execute: async () => {
        evidence = repository.listEvidence(reconciliationCase.caseId, tenantId);
        decisions = repository.listDecisions(reconciliationCase.caseId, tenantId);
        return { evidence, decisions };
      }
    });

    if (
      !enforcement ||
      enforcement.status !== ENFORCEMENT_STATUS.EXECUTED ||
      enforcement.executed !== true
    ) {
      throw authorizationDeniedError(
        `Records reconciliation read denied by policy enforcement (${enforcement?.reason ?? "unexecuted"})`
      );
    }

    return createImmutableSnapshot({
      reconciliationCase,
      evidence,
      decisions
    });
  }

  return Object.freeze({
    evaluateCandidate,
    resolveReconciliationCase,
    inspectReconciliationCase
  });
}
