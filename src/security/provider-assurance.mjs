import {
  getProductionProvenance,
  isTestFixture,
  markTestFixture
} from "./production-provenance.mjs";

function isObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Validates OIDC bearer authenticator configuration at composition time.
 * Ensures issuer, audience, key resolution, and safe asymmetric algorithms
 * are explicitly configured before accepting production composition.
 */
export function validateOidcTrustConfiguration(oidcOptions) {
  if (!isObject(oidcOptions)) {
    throw new TypeError("oidcOptions must be an object");
  }

  if (isTestFixture(oidcOptions)) {
    throw new TypeError("oidcOptions cannot be a test fixture");
  }

  if (!nonEmptyString(oidcOptions.issuer)) {
    throw new TypeError("oidcOptions.issuer must be a non-empty string");
  }

  if (!nonEmptyString(oidcOptions.audience)) {
    throw new TypeError("oidcOptions.audience must be a non-empty string");
  }

  const hasJwksUri = nonEmptyString(oidcOptions.jwksUri);
  const hasKeySet = typeof oidcOptions.keySet === "function";

  if (!hasJwksUri && !hasKeySet) {
    throw new TypeError(
      "oidcOptions must provide either a valid jwksUri or a keySet resolver function"
    );
  }

  if (oidcOptions.jwksUri !== undefined) {
    if (isTestFixture(oidcOptions.jwksUri)) {
      throw new TypeError("oidcOptions.jwksUri cannot be a test fixture");
    }
    let parsedJwks;
    try {
      parsedJwks = new URL(oidcOptions.jwksUri);
    } catch {
      throw new TypeError("oidcOptions.jwksUri must be a valid HTTPS URL");
    }
    if (
      parsedJwks.protocol !== "https:" ||
      parsedJwks.username ||
      parsedJwks.password ||
      parsedJwks.hash
    ) {
      throw new TypeError("oidcOptions.jwksUri must be a valid HTTPS URL without credentials or fragments");
    }
  }

  if (oidcOptions.jwksCacheMaxAgeMs !== undefined) {
    if (!Number.isInteger(oidcOptions.jwksCacheMaxAgeMs) || oidcOptions.jwksCacheMaxAgeMs < 1000 || oidcOptions.jwksCacheMaxAgeMs > 3600000) {
      throw new RangeError("oidcOptions.jwksCacheMaxAgeMs must be an integer between 1000 and 3600000");
    }
  }

  if (oidcOptions.jwksCooldownMs !== undefined) {
    if (!Number.isInteger(oidcOptions.jwksCooldownMs) || oidcOptions.jwksCooldownMs < 0 || oidcOptions.jwksCooldownMs > 300000) {
      throw new RangeError("oidcOptions.jwksCooldownMs must be an integer between 0 and 300000");
    }
  }

  if (oidcOptions.jwksTimeoutMs !== undefined) {
    if (!Number.isInteger(oidcOptions.jwksTimeoutMs) || oidcOptions.jwksTimeoutMs < 100 || oidcOptions.jwksTimeoutMs > 30000) {
      throw new RangeError("oidcOptions.jwksTimeoutMs must be an integer between 100 and 30000");
    }
  }

  if (oidcOptions.keySet !== undefined && isTestFixture(oidcOptions.keySet)) {
    throw new TypeError("oidcOptions.keySet cannot be a test fixture");
  }

  if (oidcOptions.algorithms !== undefined) {
    if (
      !Array.isArray(oidcOptions.algorithms) ||
      oidcOptions.algorithms.length === 0
    ) {
      throw new TypeError(
        "oidcOptions.algorithms must be a non-empty array when provided"
      );
    }

    for (const alg of oidcOptions.algorithms) {
      if (!nonEmptyString(alg) || alg.toLowerCase() === "none") {
        throw new TypeError(
          `oidcOptions.algorithms contains invalid algorithm: ${String(alg)}`
        );
      }
    }
  }
}

/**
 * Rejects any callback or provider object marked as a test fixture.
 */
export function assertNotTestFixture(value, label) {
  if (isTestFixture(value)) {
    throw new TypeError(
      `${label} is marked as a test fixture and cannot be used in production composition`
    );
  }
}

/**
 * Marks a security provider callback or adapter as a test-only fixture so
 * production composition rejects accidental substitution.
 */
export function markTestSecurityProvider(provider, label = "test_security_provider") {
  return markTestFixture(provider, label);
}

/**
 * Creates an operational assurance tracker and fail-closed wrapper set for
 * mandatory security providers. Tracks recent verification failures so
 * authorization readiness reflects degraded external authorities without
 * conflating database liveness with authorization health.
 */
export function createSecurityProviderAssurance({
  policyEvaluator,
  resolveSubmissionContext,
  verifyAuthenticity,
  checkRevocation,
  verifyDependencySnapshot,
  verifyObligations,
  policyAuthorityOptions,
  oidcAuthenticator = null,
  authorizationReadinessProbe = null
} = {}) {
  function describeProvider(fn, fallbackRole) {
    const prov = getProductionProvenance(fn);
    return Object.freeze({
      role: fallbackRole,
      provenance_verified: prov !== null,
      authority: prov?.dependencies?.authority ?? null,
      source_module: prov?.sourceModule ?? null
    });
  }

  const providerMeta = {
    context_resolver: describeProvider(resolveSubmissionContext, "context_resolver"),
    policy_evaluator: describeProvider(policyEvaluator, "policy_evaluator"),
    authenticity: describeProvider(verifyAuthenticity, "authenticity"),
    revocation: describeProvider(checkRevocation, "revocation"),
    dependencies: describeProvider(verifyDependencySnapshot, "dependencies"),
    obligations: describeProvider(verifyObligations, "obligations"),
    policy_publication: describeProvider(policyAuthorityOptions?.verifyPublicationEvent, "policy_publication"),
    policy_approvals: describeProvider(policyAuthorityOptions?.verifyApprovals, "policy_approvals"),
    policy_revocation: describeProvider(policyAuthorityOptions?.checkPolicyRevocation, "policy_revocation")
  };

  const providerHealth = {
    context_resolver: { healthy: true, lastFailure: null },
    policy_evaluator: { healthy: true, lastFailure: null },
    authenticity: { healthy: true, lastFailure: null },
    revocation: { healthy: true, lastFailure: null },
    dependencies: { healthy: true, lastFailure: null },
    obligations: { healthy: true, lastFailure: null },
    policy_publication: { healthy: true, lastFailure: null },
    policy_approvals: { healthy: true, lastFailure: null },
    policy_revocation: { healthy: true, lastFailure: null }
  };

  function recordSuccess(key) {
    if (providerHealth[key]) {
      providerHealth[key].healthy = true;
      providerHealth[key].lastFailure = null;
    }
  }

  function recordFailure(key, reason) {
    if (providerHealth[key]) {
      providerHealth[key].healthy = false;
      providerHealth[key].lastFailure = String(reason || "unavailable");
    }
  }


  async function wrappedResolveSubmissionContext(input) {
    try {
      const result = await resolveSubmissionContext(input);
      if (!isObject(result)) {
        recordFailure("context_resolver", "malformed_submission_context");
        throw new Error("Submission context resolver returned invalid context");
      }
      recordSuccess("context_resolver");
      return result;
    } catch (error) {
      recordFailure("context_resolver", "context_resolution_unavailable");
      throw error;
    }
  }

  async function wrappedPolicyEvaluator(input) {
    try {
      const result = await policyEvaluator(input);
      if (!isObject(result) || typeof result.outcome !== "string") {
        recordFailure("policy_evaluator", "malformed_policy_decision");
        return Object.freeze({
          outcome: "INDETERMINATE",
          reason_code: "malformed_policy_decision"
        });
      }
      recordSuccess("policy_evaluator");
      return result;
    } catch {
      recordFailure("policy_evaluator", "policy_evaluator_unavailable");
      return Object.freeze({
        outcome: "INDETERMINATE",
        reason_code: "policy_evaluator_unavailable"
      });
    }
  }

  async function wrappedVerifyAuthenticity(input) {
    try {
      const result = await verifyAuthenticity(input);
      if (typeof result !== "boolean") {
        recordFailure("authenticity", "malformed_authenticity_result");
        return false;
      }
      recordSuccess("authenticity");
      return result;
    } catch {
      recordFailure("authenticity", "authenticity_verifier_unavailable");
      return false;
    }
  }

  async function wrappedCheckRevocation(input) {
    try {
      const result = await checkRevocation(input);
      if (
        !isObject(result) ||
        result.verified !== true ||
        typeof result.revoked !== "boolean"
      ) {
        recordFailure("revocation", "indeterminate_revocation_result");
        return Object.freeze({
          verified: false,
          revoked: true,
          reason: "indeterminate_revocation_result"
        });
      }
      recordSuccess("revocation");
      return result;
    } catch {
      recordFailure("revocation", "revocation_verifier_unavailable");
      return Object.freeze({
        verified: false,
        revoked: true,
        reason: "revocation_verifier_unavailable"
      });
    }
  }

  async function wrappedVerifyDependencySnapshot(input) {
    try {
      const result = await verifyDependencySnapshot(input);
      if (
        !isObject(result) ||
        typeof result.verified !== "boolean" ||
        typeof result.current !== "boolean"
      ) {
        recordFailure("dependencies", "malformed_dependency_verification");
        return Object.freeze({
          verified: false,
          current: false,
          reason: "malformed_dependency_verification"
        });
      }
      recordSuccess("dependencies");
      return result;
    } catch {
      recordFailure("dependencies", "dependency_verifier_unavailable");
      return Object.freeze({
        verified: false,
        current: false,
        reason: "dependency_verifier_unavailable"
      });
    }
  }

  async function wrappedVerifyObligations(input) {
    try {
      const result = await verifyObligations(input);
      if (!isObject(result) || typeof result.satisfied !== "boolean") {
        recordFailure("obligations", "malformed_obligation_verification");
        return Object.freeze({
          satisfied: false,
          reason: "malformed_obligation_verification"
        });
      }
      recordSuccess("obligations");
      return result;
    } catch {
      recordFailure("obligations", "obligation_verifier_unavailable");
      return Object.freeze({
        satisfied: false,
        reason: "obligation_verifier_unavailable"
      });
    }
  }

  async function wrappedVerifyPublicationEvent(input) {
    try {
      const result = await policyAuthorityOptions.verifyPublicationEvent(input);
      if (!isObject(result) || result.verified !== true) {
        recordFailure("policy_publication", "unverified_publication_event");
        return Object.freeze({ verified: false });
      }
      recordSuccess("policy_publication");
      return result;
    } catch (error) {
      recordFailure("policy_publication", "publication_verifier_unavailable");
      throw error;
    }
  }

  async function wrappedVerifyApprovals(input) {
    try {
      const result = await policyAuthorityOptions.verifyApprovals(input);
      if (!isObject(result) || result.verified !== true) {
        recordFailure("policy_approvals", "unverified_approvals");
        return Object.freeze({ verified: false });
      }
      recordSuccess("policy_approvals");
      return result;
    } catch (error) {
      recordFailure("policy_approvals", "approval_verifier_unavailable");
      throw error;
    }
  }

  async function wrappedCheckPolicyRevocation(input) {
    try {
      const result = await policyAuthorityOptions.checkPolicyRevocation(input);
      if (
        !isObject(result) ||
        result.verified !== true ||
        typeof result.revoked !== "boolean"
      ) {
        recordFailure("policy_revocation", "indeterminate_policy_revocation");
        return Object.freeze({
          verified: false,
          revoked: true
        });
      }
      recordSuccess("policy_revocation");
      return result;
    } catch (error) {
      recordFailure("policy_revocation", "policy_revocation_unavailable");
      throw error;
    }
  }

  function getAuthorizationStatus() {
    let externalProbeResult = { ready: true, details: null };

    if (typeof authorizationReadinessProbe === "function") {
      try {
        const probe = authorizationReadinessProbe();
        if (!isObject(probe) || probe.ready !== true) {
          externalProbeResult = {
            ready: false,
            details: isObject(probe) ? probe : { reason: "probe_not_ready" }
          };
        } else {
          externalProbeResult = {
            ready: true,
            details: probe
          };
        }
      } catch {
        externalProbeResult = {
          ready: false,
          details: {
            reason: "probe_exception"
          }
        };
      }
    }

    const providersSnapshot = {};
    let allProvidersHealthy = true;

    if (oidcAuthenticator !== null && typeof oidcAuthenticator.getStatus === "function") {
      const oidcStatus = oidcAuthenticator.getStatus();
      const oidcProv = getProductionProvenance(oidcAuthenticator);
      const oidcHealthy = oidcStatus?.healthy === true;
      if (!oidcHealthy) {
        allProvidersHealthy = false;
      }
      providersSnapshot.oidc_authenticator = Object.freeze({
        healthy: oidcHealthy,
        last_failure: oidcHealthy ? null : (oidcStatus?.last_failure ?? "authentication_provider_unavailable"),
        provenance_verified: oidcProv !== null,
        authority: oidcProv?.dependencies?.authority ?? null
      });
    }

    for (const [key, status] of Object.entries(providerHealth)) {
      if (!status.healthy) {
        allProvidersHealthy = false;
      }
      const meta = providerMeta[key];
      providersSnapshot[key] = Object.freeze({
        healthy: status.healthy,
        last_failure: status.lastFailure,
        provenance_verified: meta?.provenance_verified ?? false,
        authority: meta?.authority ?? null
      });
    }

    const ready = allProvidersHealthy && externalProbeResult.ready;

    return Object.freeze({
      ready,
      providers: Object.freeze(providersSnapshot),
      probe: externalProbeResult.details
    });
  }

  return Object.freeze({
    policyEvaluator: wrappedPolicyEvaluator,
    resolveSubmissionContext: wrappedResolveSubmissionContext,
    verifyAuthenticity: wrappedVerifyAuthenticity,
    checkRevocation: wrappedCheckRevocation,
    verifyDependencySnapshot: wrappedVerifyDependencySnapshot,
    verifyObligations: wrappedVerifyObligations,
    policyAuthorityOptions: Object.freeze({
      resolvePolicyKey: policyAuthorityOptions.resolvePolicyKey,
      verifyPublicationEvent: wrappedVerifyPublicationEvent,
      verifyApprovals: wrappedVerifyApprovals,
      checkPolicyRevocation: wrappedCheckPolicyRevocation
    }),
    getAuthorizationStatus
  });
}
