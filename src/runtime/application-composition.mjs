import { createOidcBearerAuthenticator } from "../authorization/oidc-bearer-authenticator.mjs";
import { createSqliteTrustedContextProviders } from "../authorization/sqlite-identity-authority.mjs";
import { createPolicyAuthorityResolver } from "../authorization/policy-authority-resolver.mjs";
import { createPolicyAuthorityVerifier } from "../authorization/policy-authority-verifier.mjs";
import { createEventSubmissionService } from "../application/event-submission-service.mjs";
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
  policyAuthorityOptions,
  policyInformationProviders,
  policyEvaluator,
  resolveSubmissionContext,
  verifyAuthenticity,
  checkRevocation,
  verifyDependencySnapshot,
  verifyObligations,
  authorizationReadinessProbe,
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

  function getAuthorizationStatus() {
    return assurance.getAuthorizationStatus();
  }

  return registerProductionProvenance(
    Object.freeze({
      authenticateRequest,
      submitEvent,
      getAuthorizationStatus
    }),
    {
      kind: PROVENANCE_KIND.APPLICATION_COMPOSITION,
      sourceModule: "src/runtime/application-composition.mjs",
      ownerToken: sharedDatabaseOwner
    }
  );
}
