import { randomUUID } from "node:crypto";
import {
  resolveTrustedAuthorizationContext,
  TRUSTED_CONTEXT_STATUS
} from "../authorization/trusted-context.mjs";
import {
  evaluateAuthorizationDecision,
  AUTHORIZATION_OUTCOME
} from "../authorization/policy-decision-point.mjs";
import {
  enforceAuthorizationDecision,
  ENFORCEMENT_STATUS
} from "../authorization/policy-enforcement-point.mjs";
import {
  ingestAuthorizedEventSubmission
} from "../events/event-ledger-ingestion.mjs";
import {
  createImmutableSnapshot
} from "../security/immutable-snapshot.mjs";

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function unavailable(reason) {
  return Object.freeze({ status: "unavailable", reason });
}

function resolveLedgerScope(context) {
  const resource = context.resource;
  if (resource.record_scope === "institution_scoped") {
    return Object.freeze({
      tenant_id: context.tenant.tenant_id,
      record_scope: resource.record_scope,
      record_owner_institution_id: resource.record_owner_institution_id
    });
  }
  if (resource.record_scope === "platform_system_scoped") {
    return Object.freeze({
      tenant_id: context.tenant.tenant_id,
      record_scope: resource.record_scope,
      platform_system_scope: resource.platform_system_scope
    });
  }
  return null;
}

function resolveOperationScope(context) {
  const resource = context.resource;
  if (resource.record_scope === "institution_scoped") {
    const membership = context.institutional_membership;
    if (!membership) return null;
    return {
      type: "institution_scoped",
      requesting_institution_id: membership.institution_id,
      resource_owner_institution_id: resource.record_owner_institution_id
    };
  }
  if (resource.record_scope === "platform_system_scoped") {
    const authority = context.platform_system_authority;
    if (!authority) return null;
    return {
      type: "platform_system_scoped",
      platform_system_scope: resource.platform_system_scope,
      authority_ref: authority.authority_ref,
      accountable_owner_ref: authority.accountable_owner_ref
    };
  }
  return null;
}

function resolvePrincipal(context) {
  if (context.actor.actor_type === "person") return { type: "person" };
  const service = context.service_principal;
  if (!service) return null;
  return {
    type: "service",
    service_principal_ref: service.service_principal_ref,
    accountable_owner_ref: service.accountable_owner_ref
  };
}

function eventMatchesTrustedScope(event, context) {
  if (!isObject(event)) return false;
  if (event.tenant_id !== context.tenant.tenant_id) return false;
  if (event.record_scope !== context.resource.record_scope) return false;
  if (event.record_scope === "institution_scoped") {
    return event.record_owner_institution_id ===
      context.resource.record_owner_institution_id;
  }
  if (event.record_scope === "platform_system_scoped") {
    return event.platform_system_scope ===
      context.resource.platform_system_scope;
  }
  return false;
}


export function createEventSubmissionService({
  repository,
  trustedContextProviderFactory,
  policyInformationProviders,
  policyAuthorityResolver,
  policyEvaluator,
  resolveSubmissionContext,
  verifyAuthenticity,
  checkRevocation,
  verifyDependencySnapshot,
  verifyPolicyAuthorityCurrent,
  verifyObligations,
  distributedConsistency = null,
  idFactory = randomUUID,
  now = () => new Date()
} = {}) {
  if (!repository || typeof repository.appendFencedSubmission !== "function") {
    throw new TypeError("A valid event ledger repository is required.");
  }
  if (typeof trustedContextProviderFactory !== "function") {
    throw new TypeError("A request-scoped trusted context provider factory is required.");
  }
  if (!isObject(policyInformationProviders)) {
    throw new TypeError("Policy information providers are required.");
  }
  if (policyAuthorityResolver !== undefined && (!isObject(policyAuthorityResolver) || typeof policyAuthorityResolver.resolve !== "function")) {
    throw new TypeError("Policy authority resolver must provide a resolve function when supplied.");
  }
  if (verifyPolicyAuthorityCurrent !== undefined && typeof verifyPolicyAuthorityCurrent !== "function") {
    throw new TypeError("Policy authority verifier must be a function when supplied.");
  }
  if (typeof policyEvaluator !== "function") {
    throw new TypeError("A policy evaluator is required.");
  }
  if (typeof resolveSubmissionContext !== "function") {
    throw new TypeError("A submission context resolver is required.");
  }
  if (typeof verifyAuthenticity !== "function" || typeof checkRevocation !== "function") {
    throw new TypeError("Decision authenticity and revocation verifiers are required.");
  }
  if (distributedConsistency !== null && (!isObject(distributedConsistency) || typeof distributedConsistency.evaluatePreCommit !== "function")) {
    throw new TypeError("distributedConsistency must provide evaluatePreCommit() when supplied.");
  }
  if (typeof idFactory !== "function" || typeof now !== "function") {
    throw new TypeError("Valid ID and clock providers are required.");
  }

  const submitEvent = async function submitEvent({
    submission,
    requestId,
    authenticatedPrincipal
  } = {}) {
    let submissionSnapshot;
    try {
      submissionSnapshot = createImmutableSnapshot(submission);
    } catch {
      return unavailable("invalid_submission");
    }

    if (!isObject(submissionSnapshot) || !isObject(submissionSnapshot.event)) {
      return unavailable("invalid_submission");
    }

    if (
      !isObject(authenticatedPrincipal) ||
      authenticatedPrincipal.verified !== true ||
      typeof authenticatedPrincipal.issuer !== "string" ||
      !authenticatedPrincipal.issuer.trim() ||
      typeof authenticatedPrincipal.subject !== "string" ||
      !authenticatedPrincipal.subject.trim()
    ) {
      return unavailable("authenticated_principal_unavailable");
    }

    const requestPrincipal = Object.freeze({
      verified: true,
      issuer: authenticatedPrincipal.issuer,
      subject: authenticatedPrincipal.subject
    });

    let lookupContext;
    try {
      lookupContext = await resolveSubmissionContext({
        submission: submissionSnapshot,
        requestId,
        authenticatedPrincipal: requestPrincipal
      });
    } catch {
      return unavailable("submission_context_unavailable");
    }

    if (!isObject(lookupContext) || typeof lookupContext.resource_ref !== "string" || !lookupContext.resource_ref.trim()) {
      return unavailable("submission_resource_unresolved");
    }

    let trustedContextProviders;
    try {
      trustedContextProviders = trustedContextProviderFactory({
        authenticatedPrincipal: requestPrincipal
      });
    } catch {
      return unavailable("trusted_context_provider_unavailable");
    }

    if (!isObject(trustedContextProviders)) {
      return unavailable("trusted_context_provider_unavailable");
    }

    const action = "event.submission.create";
    let requestTime;
    let decisionRequestId;
    try {
      const currentTime = now();
      if (!(currentTime instanceof Date) || Number.isNaN(currentTime.getTime())) {
        return unavailable("clock_unavailable");
      }
      requestTime = currentTime.toISOString();
      decisionRequestId = idFactory();
    } catch {
      return unavailable("request_metadata_unavailable");
    }
    if (typeof decisionRequestId !== "string" || !decisionRequestId.trim()) {
      return unavailable("request_metadata_unavailable");
    }

    const trustedRequest = {
      action,
      resource_ref: lookupContext.resource_ref,
      tenant_context: lookupContext.tenant_context,
      institution_context: lookupContext.institution_context
    };
    let trustedContext;
    try {
      trustedContext = await resolveTrustedAuthorizationContext(trustedRequest, trustedContextProviders);
    } catch {
      return unavailable("trusted_context_unavailable");
    }
    if (trustedContext.status !== TRUSTED_CONTEXT_STATUS.RESOLVED || trustedContext.trusted !== true) {
      return unavailable("trusted_context_unavailable");
    }
    if (submissionSnapshot.event.actor_ref !== trustedContext.actor.actor_ref || !eventMatchesTrustedScope(submissionSnapshot.event, trustedContext)) {
      return unavailable("event_trusted_context_mismatch");
    }

    const ledgerScope = resolveLedgerScope(trustedContext);
    const resourceScope = resolveOperationScope(trustedContext);
    const principal = resolvePrincipal(trustedContext);
    if (!ledgerScope || !resourceScope || !principal) {
      return unavailable("trusted_scope_unresolved");
    }

    const decisionRequest = {
      decision_request_id: decisionRequestId,
      action,
      resource_ref: trustedContext.resource.resource_ref,
      tenant_context: lookupContext.tenant_context,
      institution_context: lookupContext.institution_context,
      purpose: lookupContext.purpose,
      request_time: requestTime,
      enforcement_context: lookupContext.enforcement_context
    };

    let decision;
    try {
      decision = await evaluateAuthorizationDecision({
        request: decisionRequest,
        trustedContext,
        policyInformationProviders,
        ...(policyAuthorityResolver !== undefined ? { policyAuthorityResolver } : {}),
        policyEvaluator,
        idFactory,
        now
      });
    } catch {
      return unavailable("authorization_evaluation_failed");
    }
    if (!isObject(decision) || !Object.values(AUTHORIZATION_OUTCOME).includes(decision.outcome)) {
      return unavailable("authorization_decision_invalid");
    }
    if (decision.outcome === AUTHORIZATION_OUTCOME.DENY) {
      return Object.freeze({ status: "denied", reason: decision.reason ?? "policy_denied" });
    }
    if (decision.outcome !== AUTHORIZATION_OUTCOME.PERMIT) {
      return unavailable("authorization_not_permitted");
    }

    const operationContext = {
      actor_ref: trustedContext.actor.actor_ref,
      action,
      resource_ref: trustedContext.resource.resource_ref,
      tenant_id: trustedContext.tenant.tenant_id,
      resource_scope: resourceScope,
      principal,
      authority_revision: trustedContext.authority_revision
    };

    let ingestionResult = null;
    const enforcement = await enforceAuthorizationDecision({
      decision,
      operationContext,
      verifyAuthenticity,
      checkRevocation,
      ...(typeof verifyDependencySnapshot === "function" ? { verifyDependencySnapshot } : {}),
      ...(typeof verifyPolicyAuthorityCurrent === "function" ? { verifyPolicyAuthorityCurrent } : {}),
      ...(typeof verifyObligations === "function" ? { verifyObligations } : {}),
      now,
      executeOperation: async (executionContext) => {
        const authorizationEvidence =
          executionContext.authorization_evidence;

        const expectedRevision =
          trustedContext.authority_revision;

        if (
          executionContext.actor_ref !== trustedContext.actor.actor_ref ||
          executionContext.action !== action ||
          executionContext.resource_ref !== trustedContext.resource.resource_ref ||
          executionContext.tenant_id !== trustedContext.tenant.tenant_id ||
          !isObject(expectedRevision) ||
          !isObject(executionContext.authority_revision) ||
          executionContext.authority_revision.tenant_id !==
            expectedRevision.tenant_id ||
          executionContext.authority_revision.revision !==
            expectedRevision.revision ||
          !isObject(authorizationEvidence) ||
          authorizationEvidence.evidence_schema_version !== "0.5.0" ||
          authorizationEvidence.outcome !== "PERMIT" ||
          authorizationEvidence.action !== action ||
          authorizationEvidence.actor_ref !== trustedContext.actor.actor_ref ||
          authorizationEvidence.resource_ref !==
            trustedContext.resource.resource_ref ||
          authorizationEvidence.tenant_scope !==
            trustedContext.tenant.tenant_id ||
          authorizationEvidence.authority_revision?.tenant_id !==
            expectedRevision.tenant_id ||
          authorizationEvidence.authority_revision?.revision !==
            expectedRevision.revision
        ) {
          throw new Error("Trusted execution context mismatch");
        }

        if (distributedConsistency !== null) {
          const distCheck = await distributedConsistency.evaluatePreCommit({
            trustedContext,
            operationContext,
            authorizationEvidence,
            submission: submissionSnapshot,
            commitAt: typeof now === "function" ? new Date(now()).toISOString() : new Date().toISOString()
          });
          if (!distCheck || distCheck.allow_commit !== true) {
            throw new Error(distCheck?.reason ?? "Distributed consistency check failed");
          }
        }

        ingestionResult = await ingestAuthorizedEventSubmission(
          { ...submissionSnapshot, received_at: requestTime },
          repository,
          ledgerScope,
          authorizationEvidence,
          trustedContext.resource.resource_ref
        );
      }
    });

    if (enforcement.status === ENFORCEMENT_STATUS.DENIED) {
      return Object.freeze({ status: "denied", reason: enforcement.reason ?? "policy_denied" });
    }
    if (enforcement.status !== ENFORCEMENT_STATUS.EXECUTED || !ingestionResult) {
      return unavailable(enforcement.reason ?? "enforcement_failed");
    }

    return Object.freeze({
      status: "accepted",
      data: Object.freeze({
        submission_id: submissionSnapshot.submission_id,
        disposition: ingestionResult.final_assessment.disposition,
        authoritative_acceptance: false
      })
    });
  };

  return Object.freeze({ submitEvent });
}
