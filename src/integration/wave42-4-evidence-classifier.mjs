export const WAVE42_4_INTEGRATION_CLASSIFICATIONS = Object.freeze({
  VERIFIED_REAL_INSTITUTIONAL_INTEGRATION: "VERIFIED_REAL_INSTITUTIONAL_INTEGRATION",
  SIMULATED_PROVIDER: "SIMULATED_PROVIDER",
  UNREACHABLE_PROVIDER: "UNREACHABLE_PROVIDER",
  PENDING_EVIDENCE: "PENDING_EVIDENCE",
});

export function classifyWave42Point4IntegrationEvidence({
  oidcDiscovery,
  verifiedPrincipal,
  exchangeResult,
  externalInstitutionAttestation,
} = {}) {
  if (!oidcDiscovery || !verifiedPrincipal || !exchangeResult) {
    return Object.freeze({
      classification: WAVE42_4_INTEGRATION_CLASSIFICATIONS.PENDING_EVIDENCE,
      verifiedExternalInstitution: false,
      reasons: Object.freeze(["incomplete_oidc_or_exchange_execution"]),
    });
  }

  if (oidcDiscovery.isSimulatedOrLocal || verifiedPrincipal.isSimulatedOrLocalProvider) {
    return Object.freeze({
      classification: WAVE42_4_INTEGRATION_CLASSIFICATIONS.SIMULATED_PROVIDER,
      verifiedExternalInstitution: false,
      reasons: Object.freeze(["local_or_simulated_oidc_provider_cannot_qualify_as_external_institutional_evidence"]),
    });
  }

  const reasons = [];
  if (!externalInstitutionAttestation || typeof externalInstitutionAttestation !== "object") {
    reasons.push("missing_external_institution_attestation");
  } else {
    if (externalInstitutionAttestation.selfApproved === true || externalInstitutionAttestation.internalEngineeringSignoff === true) {
      reasons.push("internal_self_signoff_rejected");
    }
    if (typeof externalInstitutionAttestation.institutionDomain !== "string" || !externalInstitutionAttestation.institutionDomain.includes(".")) {
      reasons.push("missing_external_institution_domain");
    }
    if (typeof externalInstitutionAttestation.externalReviewerId !== "string" || !externalInstitutionAttestation.externalReviewerId.trim()) {
      reasons.push("missing_external_reviewer_identity");
    }
    if (typeof externalInstitutionAttestation.attestedAt !== "string" || !externalInstitutionAttestation.attestedAt.trim()) {
      reasons.push("missing_external_attestation_timestamp");
    }
  }

  if (exchangeResult.finalState !== "RECIPIENT_EVALUATED" || exchangeResult.requiresHumanAcademicReview !== true) {
    reasons.push("incomplete_records_exchange_state");
  }

  if (reasons.length > 0) {
    return Object.freeze({
      classification: WAVE42_4_INTEGRATION_CLASSIFICATIONS.PENDING_EVIDENCE,
      verifiedExternalInstitution: false,
      reasons: Object.freeze(reasons),
    });
  }

  return Object.freeze({
    classification: WAVE42_4_INTEGRATION_CLASSIFICATIONS.VERIFIED_REAL_INSTITUTIONAL_INTEGRATION,
    verifiedExternalInstitution: true,
    reasons: Object.freeze([]),
    issuer: oidcDiscovery.issuer,
    exchangeId: exchangeResult.exchangeId,
    canonicalDigest: exchangeResult.canonicalDigest,
  });
}
