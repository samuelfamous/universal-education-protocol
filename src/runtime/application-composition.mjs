import { createOidcBearerAuthenticator } from "../authorization/oidc-bearer-authenticator.mjs";
import { createRequestScopedIdentity } from "../domain/request-scoped-identity.mjs";
import { createDomainCommandEndpoint, createDomainQueryEndpoint } from "./domain-command-endpoint.mjs";
import { createSqliteTrustedContextProviders } from "../authorization/sqlite-identity-authority.mjs";
import { createPolicyAuthorityResolver } from "../authorization/policy-authority-resolver.mjs";
import { createPolicyAuthorityVerifier } from "../authorization/policy-authority-verifier.mjs";
import { createEventSubmissionService } from "../application/event-submission-service.mjs";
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
import { createSigningKeyLifecycleService } from "../security/signing-key-lifecycle-service.mjs";
import { createGovernanceEnvelopeAuthoringService } from "../security/governance-envelope-authoring-service.mjs";
import { createAuthorizedRecordsExchangeService } from "../records/records-exchange-service.mjs";
import { createAuthorizedRecordsReconciliationService } from "../records/records-reconciliation-service.mjs";
import { ReconciliationBoundaryError, ReconciliationConflictError, ReconciliationNotFoundError, ReconciliationValidationError } from "../records/records-reconciliation.mjs";
import {
  PROVENANCE_KIND,
  assertProductionProvenance,
  assertSecurityVerifier,
  getProductionProvenance,
  registerProductionProvenance
} from "../security/production-provenance.mjs";
import {
  assertNotTestFixture,
  createSecurityProviderAssurance,
  validateOidcTrustConfiguration
} from "../security/provider-assurance.mjs";

function requireFunction(name, value) {
  if (typeof value !== "function") {
    throw new TypeError(`${name} must be a function.`);
  }
}

function requireObject(name, value) {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new TypeError(`${name} must be an object.`);
  }
}

function requireMethods(name, value, methods) {
  requireObject(name, value);

  for (const method of methods) {
    requireFunction(`${name}.${method}`, value[method]);
  }
}

const IDENTITY_REPOSITORY_METHODS = Object.freeze([
  "resolveActorByExternalIdentity",
  "resolveTenantForActor",
  "resolveTenantAuthorityRevision",
  "resolveResource",
  "resolveInstitutionMembership",
  "resolvePlatformSystemAuthority",
  "resolveServicePrincipal"
]);

const EVENT_REPOSITORY_METHODS = Object.freeze([
  "appendFencedSubmission",
  "getEventIdentity",
  "getSubmissionsByEventId",
  "appendDispositionTransition",
  "getDispositionHistory"
]);

const POLICY_AUTHORITY_REPOSITORY_METHODS = Object.freeze([
  "resolvePolicySet",
  "resolvePolicySetByRef",
  "resolvePolicyVersion",
  "listPolicyVersions",
  "listPolicyApprovals",
  "listPolicyReferences",
  "listPublicationEvents"
]);

const POLICY_AUTHORITY_VERIFIERS = Object.freeze([
  "resolvePolicyKey",
  "verifyPublicationEvent",
  "verifyApprovals",
  "checkPolicyRevocation"
]);

const PIP_PROVIDER_METHODS = Object.freeze([
  "permissions",
  "relationships",
  "restrictions",
  "delegations"
]);

/**
 * Composes production authentication and event-submission services.
 *
 * Enforces ADR-021 production trust boundaries:
 * - Rejects test fixtures and unverified components.
 * - Validates OIDC trust configuration.
 * - When strictProvenance is enabled (mandatory in production), verifies
 *   unforgeable construction provenance and shared persistence ownership across
 *   all repositories and policy information providers.
 * - Wraps mandatory security providers in fail-closed assurance tracking.
 */
export function createApplicationComposition({
  oidcOptions,
  identityAuthorityRepository,
  eventLedgerRepository,
  policyAuthorityRepository,
  keyLifecycleRepository = null,
  recordsExchangeRepository = null,
  recordsReconciliationRepository = null,
  // Item 88: optional OmniEd domain platform. When given, the domain command
  // and query routes are composed with request-scoped verified identity from
  // the same identity authority repository the bearer authenticator uses.
  domainPlatform = null,
  verifyGovernanceBootstrap = null,
  policyAuthorityOptions,
  policyInformationProviders,
  policyEvaluator,
  resolveSubmissionContext,
  verifyAuthenticity,
  checkRevocation,
  verifyDependencySnapshot,
  verifyObligations,
  authorizationReadinessProbe,
  distributedConsistency = null,
  strictProvenance = false,
  idFactory,
  now
} = {}) {
  validateOidcTrustConfiguration(oidcOptions);

  requireMethods(
    "identityAuthorityRepository",
    identityAuthorityRepository,
    IDENTITY_REPOSITORY_METHODS
  );
  assertNotTestFixture(identityAuthorityRepository, "identityAuthorityRepository");

  requireMethods(
    "eventLedgerRepository",
    eventLedgerRepository,
    EVENT_REPOSITORY_METHODS
  );
  assertNotTestFixture(eventLedgerRepository, "eventLedgerRepository");

  requireMethods(
    "policyAuthorityRepository",
    policyAuthorityRepository,
    POLICY_AUTHORITY_REPOSITORY_METHODS
  );
  assertNotTestFixture(policyAuthorityRepository, "policyAuthorityRepository");

  requireMethods(
    "policyAuthorityOptions",
    policyAuthorityOptions,
    POLICY_AUTHORITY_VERIFIERS
  );
  assertNotTestFixture(policyAuthorityOptions, "policyAuthorityOptions");
  assertNotTestFixture(policyAuthorityOptions.resolvePolicyKey, "policyAuthorityOptions.resolvePolicyKey");
  assertNotTestFixture(policyAuthorityOptions.verifyPublicationEvent, "policyAuthorityOptions.verifyPublicationEvent");
  assertNotTestFixture(policyAuthorityOptions.verifyApprovals, "policyAuthorityOptions.verifyApprovals");
  assertNotTestFixture(policyAuthorityOptions.checkPolicyRevocation, "policyAuthorityOptions.checkPolicyRevocation");

  requireMethods(
    "policyInformationProviders",
    policyInformationProviders,
    PIP_PROVIDER_METHODS
  );
  assertNotTestFixture(policyInformationProviders, "policyInformationProviders");

  let executeDomainCommand = null;
  let executeDomainQuery = null;
  if (domainPlatform !== null && domainPlatform !== undefined) {
    requireMethods("domainPlatform", domainPlatform, ["dispatchCommand", "dispatchQuery"]);
    assertNotTestFixture(domainPlatform, "domainPlatform");
    const requestScopedIdentity = createRequestScopedIdentity({ repository: identityAuthorityRepository });
    executeDomainCommand = createDomainCommandEndpoint({ requestScopedIdentity, dispatchCommand: domainPlatform.dispatchCommand });
    executeDomainQuery = createDomainQueryEndpoint({ requestScopedIdentity, dispatchQuery: domainPlatform.dispatchQuery });
  }

  requireFunction("policyEvaluator", policyEvaluator);
  assertNotTestFixture(policyEvaluator, "policyEvaluator");

  requireFunction("resolveSubmissionContext", resolveSubmissionContext);
  assertNotTestFixture(resolveSubmissionContext, "resolveSubmissionContext");

  requireFunction("verifyAuthenticity", verifyAuthenticity);
  assertNotTestFixture(verifyAuthenticity, "verifyAuthenticity");

  requireFunction("checkRevocation", checkRevocation);
  assertNotTestFixture(checkRevocation, "checkRevocation");

  requireFunction("verifyDependencySnapshot", verifyDependencySnapshot);
  assertNotTestFixture(verifyDependencySnapshot, "verifyDependencySnapshot");

  requireFunction("verifyObligations", verifyObligations);
  assertNotTestFixture(verifyObligations, "verifyObligations");

  if (authorizationReadinessProbe !== undefined && authorizationReadinessProbe !== null) {
    requireFunction("authorizationReadinessProbe", authorizationReadinessProbe);
  }

  if (distributedConsistency !== undefined && distributedConsistency !== null) {
    requireMethods("distributedConsistency", distributedConsistency, ["evaluatePreCommit"]);
    assertNotTestFixture(distributedConsistency.evaluatePreCommit, "distributedConsistency.evaluatePreCommit");
  }

  if (idFactory !== undefined) {
    requireFunction("idFactory", idFactory);
  }

  if (now !== undefined) {
    requireFunction("now", now);
  }

  let sharedDatabaseOwner = null;

  // Even outside strictProvenance, prevent split-brain SQLite ownership across provenanced repositories.
  const provenancedRepos = [
    ["eventLedgerRepository", eventLedgerRepository],
    ["identityAuthorityRepository", identityAuthorityRepository],
    ["policyAuthorityRepository", policyAuthorityRepository],
    ...(keyLifecycleRepository !== null ? [["keyLifecycleRepository", keyLifecycleRepository]] : []),
    ["policyInformationProviders", policyInformationProviders]
  ]
    .map(([label, repo]) => [label, getProductionProvenance(repo)])
    .filter(([, record]) => record !== null && record.ownerToken !== null);

  if (provenancedRepos.length > 1) {
    const expectedToken = provenancedRepos[0][1].ownerToken;
    for (const [label, record] of provenancedRepos.slice(1)) {
      if (record.ownerToken !== expectedToken) {
        throw new TypeError(
          `${label} does not share the same SQLite database lifecycle owner as ${provenancedRepos[0][0]}`
        );
      }
    }
  }

  if (strictProvenance) {
    assertSecurityVerifier(policyEvaluator, { label: "policyEvaluator" });
    assertSecurityVerifier(resolveSubmissionContext, { label: "resolveSubmissionContext" });
    assertSecurityVerifier(verifyAuthenticity, { label: "verifyAuthenticity" });
    assertSecurityVerifier(checkRevocation, { label: "checkRevocation" });
    assertSecurityVerifier(verifyDependencySnapshot, { label: "verifyDependencySnapshot" });
    assertSecurityVerifier(verifyObligations, { label: "verifyObligations" });
    assertSecurityVerifier(policyAuthorityOptions.resolvePolicyKey, { label: "policyAuthorityOptions.resolvePolicyKey" });
    assertSecurityVerifier(policyAuthorityOptions.verifyPublicationEvent, { label: "policyAuthorityOptions.verifyPublicationEvent" });
    assertSecurityVerifier(policyAuthorityOptions.verifyApprovals, { label: "policyAuthorityOptions.verifyApprovals" });
    assertSecurityVerifier(policyAuthorityOptions.checkPolicyRevocation, { label: "policyAuthorityOptions.checkPolicyRevocation" });

    const ledgerProvenance = assertProductionProvenance(eventLedgerRepository, {
      expectedKind: PROVENANCE_KIND.EVENT_LEDGER_REPOSITORY,
      label: "eventLedgerRepository"
    });

    sharedDatabaseOwner = ledgerProvenance.ownerToken;
    if (!sharedDatabaseOwner) {
      throw new TypeError(
        "eventLedgerRepository lacks a verified SQLite database owner"
      );
    }

    assertProductionProvenance(identityAuthorityRepository, {
      expectedKind: PROVENANCE_KIND.IDENTITY_AUTHORITY_REPOSITORY,
      requiredOwnerToken: sharedDatabaseOwner,
      label: "identityAuthorityRepository"
    });

    assertProductionProvenance(policyAuthorityRepository, {
      expectedKind: PROVENANCE_KIND.POLICY_AUTHORITY_REPOSITORY,
      requiredOwnerToken: sharedDatabaseOwner,
      label: "policyAuthorityRepository"
    });

    assertProductionProvenance(policyInformationProviders, {
      expectedKind: PROVENANCE_KIND.POLICY_INFORMATION_PROVIDERS,
      requiredOwnerToken: sharedDatabaseOwner,
      label: "policyInformationProviders"
    });

    if (keyLifecycleRepository === null) {
      throw new TypeError(
        "keyLifecycleRepository is required when strictProvenance is enabled"
      );
    }

    assertProductionProvenance(keyLifecycleRepository, {
      expectedKind: PROVENANCE_KIND.KEY_LIFECYCLE_REPOSITORY,
      requiredOwnerToken: sharedDatabaseOwner,
      label: "keyLifecycleRepository"
    });
  }

  const oidcAuthenticator = createOidcBearerAuthenticator(oidcOptions);
  assertProductionProvenance(oidcAuthenticator, {
    expectedKind: PROVENANCE_KIND.OIDC_AUTHENTICATOR,
    label: "oidcAuthenticator"
  });

  const assurance = createSecurityProviderAssurance({
    policyEvaluator,
    resolveSubmissionContext,
    verifyAuthenticity,
    checkRevocation,
    verifyDependencySnapshot,
    verifyObligations,
    policyAuthorityOptions,
    oidcAuthenticator,
    authorizationReadinessProbe: authorizationReadinessProbe ?? null
  });

  const policyAuthorityResolver = createPolicyAuthorityResolver({
    repository: policyAuthorityRepository,
    resolvePolicyKey: assurance.policyAuthorityOptions.resolvePolicyKey,
    verifyApprovals: assurance.policyAuthorityOptions.verifyApprovals,
    verifyPublicationEvent: assurance.policyAuthorityOptions.verifyPublicationEvent
  });

  const verifyPolicyAuthorityCurrent = createPolicyAuthorityVerifier({
    repository: policyAuthorityRepository,
    verifyPublicationEvent: assurance.policyAuthorityOptions.verifyPublicationEvent,
    verifyApprovals: assurance.policyAuthorityOptions.verifyApprovals,
    checkPolicyRevocation: assurance.policyAuthorityOptions.checkPolicyRevocation
  });

  requireFunction(
    "verifyPolicyAuthorityCurrent",
    verifyPolicyAuthorityCurrent
  );

  const trustedContextProviderFactory = ({
    authenticatedPrincipal
  } = {}) => createSqliteTrustedContextProviders({
    repository: identityAuthorityRepository,
    authenticatedPrincipal
  });

  const eventSubmissionService = createEventSubmissionService({
    repository: eventLedgerRepository,
    trustedContextProviderFactory,
    policyInformationProviders,
    policyEvaluator: assurance.policyEvaluator,
    resolveSubmissionContext: assurance.resolveSubmissionContext,
    verifyAuthenticity: assurance.verifyAuthenticity,
    checkRevocation: assurance.checkRevocation,
    verifyDependencySnapshot: assurance.verifyDependencySnapshot,
    verifyPolicyAuthorityCurrent,
    policyAuthorityResolver,
    verifyObligations: assurance.verifyObligations,
    ...(distributedConsistency !== null ? { distributedConsistency } : {}),
    ...(idFactory !== undefined ? { idFactory } : {}),
    ...(now !== undefined ? { now } : {})
  });

  requireFunction(
    "eventSubmissionService.submitEvent",
    eventSubmissionService?.submitEvent
  );

  async function authenticateRequest(request) {
    if (
      request === null ||
      typeof request !== "object" ||
      request.headers === null ||
      typeof request.headers !== "object"
    ) {
      return Object.freeze({
        status: "unauthenticated",
        reason: "invalid_request"
      });
    }

    return oidcAuthenticator.authenticateAuthorizationHeader(
      request.headers.authorization
    );
  }

  async function submitEvent({
    submission,
    requestId,
    authenticatedPrincipal
  } = {}) {
    return eventSubmissionService.submitEvent({
      submission,
      requestId,
      authenticatedPrincipal
    });
  }


  const resolveAuthorityRevision = async (tenantId) => {
    const res =
      (await identityAuthorityRepository.resolveTenantAuthorityRevision({ tenantId })) ??
      (await identityAuthorityRepository.resolveTenantAuthorityRevision(tenantId));
    if (typeof res === "number") return res;
    if (res && typeof res === "object" && Number.isInteger(res.revision)) return res.revision;
    return null;
  };

  const resolveTrustedContextForOperation = async ({
    authenticatedIdentity,
    tenantId,
    institutionId,
    platformSystemScope,
    action,
    resourceRef
  }) => {
    const providers = trustedContextProviderFactory({
      authenticatedPrincipal: {
        verified: true,
        issuer: authenticatedIdentity.issuer,
        subject: authenticatedIdentity.subject
      }
    });
    const ctx = await resolveTrustedAuthorizationContext(
      {
        action,
        resource_ref: resourceRef,
        tenant_context: tenantId,
        ...(institutionId ? { institution_context: institutionId } : {}),
        ...(platformSystemScope ? { platform_system_scope: platformSystemScope } : {})
      },
      providers
    );
    return {
      ...ctx,
      resolved: ctx?.status === TRUSTED_CONTEXT_STATUS.RESOLVED && ctx?.trusted === true
    };
  };

  const evaluatePolicyForOperation = async ({ trustedContext, operationContext, occurredAt, purpose, enforcementContext, domainLabel }) => {
    const decision = await evaluateAuthorizationDecision({
      request: {
        decision_request_id: operationContext.request_id,
        action: operationContext.action,
        resource_ref: trustedContext.resource.resource_ref,
        tenant_context: trustedContext.tenant.tenant_id,
        ...(trustedContext.institutional_membership?.institution_id
          ? { institution_context: trustedContext.institutional_membership.institution_id }
          : {}),
        purpose,
        request_time: occurredAt,
        enforcement_context: enforcementContext
      },
      trustedContext,
      policyInformationProviders,
      policyAuthorityResolver,
      policyEvaluator: assurance.policyEvaluator,
      ...(idFactory !== undefined ? { idFactory } : {}),
      ...(now !== undefined ? { now } : {})
    });
    if (decision?.outcome === AUTHORIZATION_OUTCOME.DENY) {
      const err = new Error(`${domainLabel} action "${operationContext.action}" denied by policy enforcement`);
      err.code = "POLICY_DENIED";
      throw err;
    }
    if (decision?.outcome !== AUTHORIZATION_OUTCOME.PERMIT) {
      throw new Error(`${domainLabel} action "${operationContext.action}" not permitted (${decision?.outcome ?? "unknown"})`);
    }
    return decision;
  };

  const enforceDecisionForOperation = async ({ decisionEvidence, trustedContext, operationContext, execute }) => {
    const resource = trustedContext.resource;
    const resourceScope =
      resource.record_scope === "institution_scoped"
        ? {
            type: "institution_scoped",
            requesting_institution_id: trustedContext.institutional_membership.institution_id,
            resource_owner_institution_id: resource.record_owner_institution_id
          }
        : {
            type: "platform_system_scoped",
            platform_system_scope: resource.platform_system_scope,
            authority_ref: trustedContext.platform_system_authority.authority_ref,
            accountable_owner_ref: trustedContext.platform_system_authority.accountable_owner_ref
          };
    const principal =
      trustedContext.actor.actor_type === "person"
        ? { type: "person" }
        : {
            type: "service",
            service_principal_ref: trustedContext.service_principal.service_principal_ref,
            accountable_owner_ref: trustedContext.service_principal.accountable_owner_ref
          };
    return enforceAuthorizationDecision({
      decision: decisionEvidence,
      operationContext: {
        actor_ref: trustedContext.actor.actor_ref,
        action: operationContext.action,
        resource_ref: trustedContext.resource.resource_ref,
        tenant_id: trustedContext.tenant.tenant_id,
        resource_scope: resourceScope,
        principal,
        authority_revision: trustedContext.authority_revision
      },
      verifyAuthenticity: assurance.verifyAuthenticity,
      checkRevocation: assurance.checkRevocation,
      verifyDependencySnapshot: assurance.verifyDependencySnapshot,
      verifyPolicyAuthorityCurrent,
      verifyObligations: assurance.verifyObligations,
      ...(now !== undefined ? { now } : {}),
      executeOperation: async () => execute()
    });
  };

  const getTrustedIsoTimestamp = () => {
    const d = typeof now === "function" ? now() : new Date();
    return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
  };

  let signingKeyLifecycleService = null;
  let governanceEnvelopeAuthoringService = null;
  if (keyLifecycleRepository !== null) {
    assertNotTestFixture(keyLifecycleRepository, "keyLifecycleRepository");
    if (verifyGovernanceBootstrap !== null && verifyGovernanceBootstrap !== undefined) {
      requireFunction("verifyGovernanceBootstrap", verifyGovernanceBootstrap);
      assertNotTestFixture(verifyGovernanceBootstrap, "verifyGovernanceBootstrap");
      if (strictProvenance) {
        assertSecurityVerifier(verifyGovernanceBootstrap, { label: "verifyGovernanceBootstrap" });
      }
    }

    signingKeyLifecycleService = createSigningKeyLifecycleService({
      keyRepository: keyLifecycleRepository,
      resolveTenantAuthorityRevision: resolveAuthorityRevision,
      verifyGovernanceBootstrap,
      ...(distributedConsistency !== null ? { distributedConsistency } : {}),
      trustedClock: getTrustedIsoTimestamp,
      resolveTrustedContext: resolveTrustedContextForOperation,
      evaluatePolicy: ({ trustedContext, operationContext, occurredAt }) =>
        evaluatePolicyForOperation({
          trustedContext,
          operationContext,
          occurredAt,
          purpose: "signing_key_lifecycle",
          enforcementContext: "authority_signing_key_lifecycle",
          domainLabel: "Signing key lifecycle"
        }),
      enforceDecision: enforceDecisionForOperation
    });

    governanceEnvelopeAuthoringService = createGovernanceEnvelopeAuthoringService({
      keyRepository: keyLifecycleRepository,
      resolveTrustedContext: resolveTrustedContextForOperation,
      evaluatePolicy: ({ trustedContext, operationContext, occurredAt }) =>
        evaluatePolicyForOperation({
          trustedContext,
          operationContext,
          occurredAt,
          purpose: "governance_envelope_authoring",
          enforcementContext: "authority_governance_envelope_authoring",
          domainLabel: "Governance envelope authoring"
        }),
      enforceDecision: enforceDecisionForOperation,
      resolveTenantAuthorityRevision: resolveAuthorityRevision,
      ...(distributedConsistency !== null ? { distributedConsistency } : {}),
      trustedClock: getTrustedIsoTimestamp
    });
  }

  async function manageSigningKey({ command, authenticatedPrincipal } = {}) {
    if (signingKeyLifecycleService === null) {
      return Object.freeze({ status: "unavailable", reason: "key_lifecycle_unconfigured" });
    }
    if (
      !command ||
      typeof command !== "object" ||
      typeof command.operation !== "string" ||
      !command.payload ||
      typeof command.payload !== "object"
    ) {
      return Object.freeze({ status: "unavailable", reason: "invalid_key_lifecycle_command" });
    }
    if (
      !authenticatedPrincipal ||
      authenticatedPrincipal.verified !== true ||
      typeof authenticatedPrincipal.issuer !== "string" ||
      typeof authenticatedPrincipal.subject !== "string"
    ) {
      return Object.freeze({ status: "unavailable", reason: "authenticated_principal_unavailable" });
    }
    try {
      const actorRecord = await identityAuthorityRepository.resolveActorByExternalIdentity({
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject
      });
      if (!actorRecord || typeof actorRecord.actor_ref !== "string") {
        return Object.freeze({ status: "unavailable", reason: "actor_unresolved" });
      }
      const authenticatedIdentity = Object.freeze({
        verified: true,
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject,
        actor_ref: actorRecord.actor_ref
      });
      const input = { ...command.payload, authenticatedIdentity };
      let result;
      switch (command.operation) {
        case "bootstrap":
          result = await signingKeyLifecycleService.bootstrapTrustAnchor(input);
          break;
        case "enroll":
          result = await signingKeyLifecycleService.enrollKey(input);
          break;
        case "transition":
          result = await signingKeyLifecycleService.transitionKey(input);
          break;
        case "rotate":
          result = await signingKeyLifecycleService.rotateKey(input);
          break;
        default:
          return Object.freeze({ status: "unavailable", reason: "unsupported_key_lifecycle_operation" });
      }
      return Object.freeze({ status: "executed", data: result });
    } catch (error) {
      if (error?.code === "POLICY_DENIED" || /denied by policy enforcement/i.test(String(error?.message ?? ""))) {
        return Object.freeze({ status: "denied", reason: "policy_denied" });
      }
      return Object.freeze({ status: "unavailable", reason: "key_lifecycle_operation_failed" });
    }
  }


  let recordsExchangeService = null;
  let recordsReconciliationService = null;
  if (recordsExchangeRepository !== null) {
    assertNotTestFixture(recordsExchangeRepository, "recordsExchangeRepository");
    recordsExchangeService = createAuthorizedRecordsExchangeService({
      repository: recordsExchangeRepository,
      resolveTrustedContext: resolveTrustedContextForOperation,
      evaluatePolicy: ({ trustedContext, operationContext, occurredAt }) =>
        evaluatePolicyForOperation({
          trustedContext,
          operationContext,
          occurredAt,
          purpose: "records_exchange",
          enforcementContext: "records_exchange_workflow",
          domainLabel: "Records exchange"
        }),
      enforceDecision: enforceDecisionForOperation,
      resolveTenantAuthorityRevision: resolveAuthorityRevision,
      ...(distributedConsistency !== null ? { distributedConsistency } : {}),
      trustedClock: getTrustedIsoTimestamp
    });
  }

  async function manageRecordsExchange({ command, authenticatedPrincipal } = {}) {
    if (recordsExchangeService === null) {
      return Object.freeze({ status: "unavailable", reason: "records_exchange_unconfigured" });
    }
    if (
      !command ||
      typeof command !== "object" ||
      typeof command.operation !== "string" ||
      !command.payload ||
      typeof command.payload !== "object"
    ) {
      return Object.freeze({ status: "unavailable", reason: "invalid_records_exchange_command" });
    }
    if (
      !authenticatedPrincipal ||
      authenticatedPrincipal.verified !== true ||
      typeof authenticatedPrincipal.issuer !== "string" ||
      typeof authenticatedPrincipal.subject !== "string"
    ) {
      return Object.freeze({ status: "unavailable", reason: "authenticated_principal_unavailable" });
    }
    try {
      const actorRecord = await identityAuthorityRepository.resolveActorByExternalIdentity({
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject
      });
      if (!actorRecord || typeof actorRecord.actor_ref !== "string") {
        return Object.freeze({ status: "unavailable", reason: "actor_unresolved" });
      }
      const authenticatedIdentity = Object.freeze({
        verified: true,
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject,
        actor_ref: actorRecord.actor_ref
      });
      const input = { ...command.payload, authenticatedIdentity };
      let data;
      switch (command.operation) {
        case "create":
          data = await recordsExchangeService.createExchange(input);
          break;
        case "transition":
          data = await recordsExchangeService.transitionExchange(input);
          break;
        case "inspect":
          data = await recordsExchangeService.inspectExchange(input);
          break;
        default:
          return Object.freeze({ status: "unavailable", reason: "unsupported_records_exchange_operation" });
      }
      return Object.freeze({ status: "executed", data });
    } catch (error) {
      if (error?.code === "POLICY_DENIED" || /denied by policy enforcement/i.test(String(error?.message ?? ""))) {
        return Object.freeze({ status: "denied", reason: "policy_denied" });
      }
      if (error?.name === "ExchangeConflictError" || error?.statusCode === 409) {
        return Object.freeze({ status: "conflict", reason: "exchange_conflict" });
      }
      return Object.freeze({ status: "unavailable", reason: "records_exchange_operation_failed" });
    }
  }

  if (recordsReconciliationRepository !== null) {
    assertNotTestFixture(recordsReconciliationRepository, "recordsReconciliationRepository");
    recordsReconciliationService = createAuthorizedRecordsReconciliationService({
      repository: recordsReconciliationRepository,
      resolveTrustedContext: resolveTrustedContextForOperation,
      evaluatePolicy: ({ trustedContext, operationContext, occurredAt }) =>
        evaluatePolicyForOperation({
          trustedContext,
          operationContext,
          occurredAt,
          purpose: "records_reconciliation",
          enforcementContext: "records_reconciliation_workflow",
          domainLabel: "Records reconciliation"
        }),
      enforceDecision: enforceDecisionForOperation,
      resolveTenantAuthorityRevision: resolveAuthorityRevision,
      ...(distributedConsistency !== null ? { distributedConsistency } : {}),
      trustedClock: getTrustedIsoTimestamp
    });
  }

  async function manageRecordsReconciliation({ command, authenticatedPrincipal } = {}) {
    if (recordsReconciliationService === null) {
      return Object.freeze({ status: "unavailable", reason: "records_reconciliation_unconfigured" });
    }
    if (
      !command ||
      typeof command !== "object" ||
      typeof command.operation !== "string" ||
      !command.payload ||
      typeof command.payload !== "object"
    ) {
      return Object.freeze({ status: "invalid", reason: "invalid_records_reconciliation_command" });
    }
    if (
      !authenticatedPrincipal ||
      authenticatedPrincipal.verified !== true ||
      typeof authenticatedPrincipal.issuer !== "string" ||
      typeof authenticatedPrincipal.subject !== "string"
    ) {
      return Object.freeze({ status: "unavailable", reason: "authenticated_principal_unavailable" });
    }
    try {
      const actorRecord = await identityAuthorityRepository.resolveActorByExternalIdentity({
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject
      });
      if (!actorRecord || typeof actorRecord.actor_ref !== "string") {
        return Object.freeze({ status: "denied", reason: "actor_unresolved" });
      }
      const authenticatedIdentity = Object.freeze({
        verified: true,
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject,
        actor_ref: actorRecord.actor_ref
      });
      const input = { ...command.payload, authenticatedIdentity };
      let data;
      switch (command.operation) {
        case "evaluate":
          data = await recordsReconciliationService.evaluateCandidate(input);
          break;
        case "inspect":
          data = await recordsReconciliationService.inspectReconciliationCase(input);
          break;
        case "resolve":
          data = await recordsReconciliationService.resolveReconciliationCase(input);
          break;
        default:
          return Object.freeze({ status: "invalid", reason: "unsupported_records_reconciliation_operation" });
      }
      return Object.freeze({ status: "executed", data });
    } catch (error) {
      if (/stale or invalid tenant authority revision/i.test(String(error?.message ?? ""))) {
        return Object.freeze({ status: "conflict", reason: "stale_authority_revision" });
      }
      if (
        error?.code === "POLICY_DENIED" ||
        /denied by policy enforcement/i.test(String(error?.message ?? "")) ||
        error instanceof ReconciliationBoundaryError
      ) {
        return Object.freeze({ status: "denied", reason: "policy_denied" });
      }
      if (error instanceof ReconciliationNotFoundError || error?.statusCode === 404) {
        return Object.freeze({ status: "not_found", reason: "reconciliation_case_not_found" });
      }
      if (error instanceof ReconciliationConflictError || error?.statusCode === 409) {
        return Object.freeze({ status: "conflict", reason: "reconciliation_conflict" });
      }
      if (error instanceof ReconciliationValidationError || error?.statusCode === 400) {
        return Object.freeze({ status: "invalid", reason: "reconciliation_validation_error" });
      }
      return Object.freeze({ status: "unavailable", reason: "records_reconciliation_operation_failed" });
    }
  }

  async function recordGovernanceEnvelope({ command, authenticatedPrincipal } = {}) {
    if (governanceEnvelopeAuthoringService === null) {
      return Object.freeze({ status: "unavailable", reason: "governance_envelope_unconfigured" });
    }
    if (!command || typeof command !== "object" || Array.isArray(command)) {
      return Object.freeze({ status: "unavailable", reason: "invalid_governance_envelope_command" });
    }
    if (
      !authenticatedPrincipal ||
      authenticatedPrincipal.verified !== true ||
      typeof authenticatedPrincipal.issuer !== "string" ||
      typeof authenticatedPrincipal.subject !== "string"
    ) {
      return Object.freeze({ status: "unavailable", reason: "authenticated_principal_unavailable" });
    }
    try {
      const actorRecord = await identityAuthorityRepository.resolveActorByExternalIdentity({
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject
      });
      if (!actorRecord || typeof actorRecord.actor_ref !== "string") {
        return Object.freeze({ status: "unavailable", reason: "actor_unresolved" });
      }
      const authenticatedIdentity = Object.freeze({
        verified: true,
        issuer: authenticatedPrincipal.issuer,
        subject: authenticatedPrincipal.subject,
        actor_ref: actorRecord.actor_ref
      });
      const data = await governanceEnvelopeAuthoringService.recordGovernanceEnvelope({
        ...command,
        authenticatedIdentity
      });
      return Object.freeze({ status: "executed", data });
    } catch (error) {
      if (error?.code === "POLICY_DENIED" || /denied by policy enforcement/i.test(String(error?.message ?? ""))) {
        return Object.freeze({ status: "denied", reason: "policy_denied" });
      }
      return Object.freeze({ status: "unavailable", reason: "governance_envelope_operation_failed" });
    }
  }

  function getAuthorizationStatus() {
    return assurance.getAuthorizationStatus();
  }

  return registerProductionProvenance(
    Object.freeze({
      authenticateRequest,
      submitEvent,
      ...(signingKeyLifecycleService !== null ? { manageSigningKey } : {}),
      ...(governanceEnvelopeAuthoringService !== null ? { recordGovernanceEnvelope } : {}),
      ...(recordsExchangeService !== null ? { manageRecordsExchange } : {}),
      ...(recordsReconciliationService !== null ? { manageRecordsReconciliation } : {}),
      ...(executeDomainCommand !== null ? { executeDomainCommand, executeDomainQuery } : {}),
      getAuthorizationStatus
    }),
    {
      kind: PROVENANCE_KIND.APPLICATION_COMPOSITION,
      sourceModule: "src/runtime/application-composition.mjs",
      ownerToken: sharedDatabaseOwner
    }
  );
}
