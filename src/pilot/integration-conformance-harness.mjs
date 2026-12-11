export const SUPPORTED_CONTRACT_MAJOR = 1;
export const CURRENT_CONTRACT_VERSION = "1.0.0";

function parseSemver(version) {
  if (typeof version !== "string") return null;
  const match = /^([0-9]+)[.]([0-9]+)[.]([0-9]+)$/.exec(version.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3])
  };
}

export function evaluateContractCompatibility(contractVersion) {
  const parsed = parseSemver(contractVersion);
  if (!parsed) {
    return { compatible: false, reason: "invalid_semver_format" };
  }
  if (parsed.major !== SUPPORTED_CONTRACT_MAJOR) {
    return {
      compatible: false,
      reason: `unsupported_major_version_${parsed.major}`
    };
  }
  return {
    compatible: true,
    negotiatedVersion: CURRENT_CONTRACT_VERSION,
    clientVersion: contractVersion
  };
}

export function validateExternalIntegrationEnvelope({
  envelope,
  authenticatedTenantId,
  authenticatedInstitutionId,
  institutionLifecycleState
}) {
  if (institutionLifecycleState !== "active") {
    return {
      accepted: false,
      code: "institution_not_active",
      reason: `Institution must be active before accepting external integration traffic (got ${institutionLifecycleState})`
    };
  }

  if (envelope === null || typeof envelope !== "object" || Array.isArray(envelope)) {
    return { accepted: false, code: "malformed_envelope", reason: "Envelope must be a JSON object" };
  }

  const compat = evaluateContractCompatibility(envelope.contract_version);
  if (!compat.compatible) {
    return { accepted: false, code: "incompatible_contract_version", reason: compat.reason };
  }

  const requiredStrings = ["event_id", "event_type", "tenant_id", "institution_id", "occurred_at", "producer_system"];
  for (const field of requiredStrings) {
    if (typeof envelope[field] !== "string" || envelope[field].trim().length === 0) {
      return { accepted: false, code: "missing_required_field", reason: `Missing required field: ${field}` };
    }
  }

  // Events cannot establish or spoof their own tenant or institution ownership
  if (envelope.tenant_id !== authenticatedTenantId) {
    return {
      accepted: false,
      code: "tenant_ownership_mismatch",
      reason: "Envelope tenant_id does not match authenticated tenant scope"
    };
  }
  if (envelope.institution_id !== authenticatedInstitutionId) {
    return {
      accepted: false,
      code: "institution_ownership_mismatch",
      reason: "Envelope institution_id does not match authenticated institution scope"
    };
  }

  // External systems cannot self-assert final ledger acceptance or platform authority
  if (envelope.disposition !== undefined && envelope.disposition !== "PENDING") {
    return {
      accepted: false,
      code: "self_asserted_disposition_forbidden",
      reason: "External producers cannot self-assert accepted/final event disposition"
    };
  }
  if (envelope.platform_authority !== undefined) {
    return {
      accepted: false,
      code: "self_asserted_authority_forbidden",
      reason: "Events cannot assert platform authority"
    };
  }

  return {
    accepted: true,
    disposition: "PENDING",
    negotiatedVersion: compat.negotiatedVersion,
    tenantId: authenticatedTenantId,
    institutionId: authenticatedInstitutionId
  };
}

export function runIntegrationConformanceSuite({ tenantId, institutionId }) {
  const vectors = [
    {
      name: "valid_v1_minor_compatible_event",
      input: {
        authenticatedTenantId: tenantId,
        authenticatedInstitutionId: institutionId,
        institutionLifecycleState: "active",
        envelope: {
          contract_version: "1.2.0",
          event_id: "evt-conf-001",
          event_type: "learner.enrollment.recorded",
          tenant_id: tenantId,
          institution_id: institutionId,
          occurred_at: "2026-12-11T12:00:00.000Z",
          producer_system: "sis-connector-v1"
        }
      },
      expectAccepted: true
    },
    {
      name: "rejects_breaking_v2_contract",
      input: {
        authenticatedTenantId: tenantId,
        authenticatedInstitutionId: institutionId,
        institutionLifecycleState: "active",
        envelope: {
          contract_version: "2.0.0",
          event_id: "evt-conf-002",
          event_type: "learner.enrollment.recorded",
          tenant_id: tenantId,
          institution_id: institutionId,
          occurred_at: "2026-12-11T12:00:00.000Z",
          producer_system: "sis-connector-v2"
        }
      },
      expectAccepted: false,
      expectCode: "incompatible_contract_version"
    },
    {
      name: "rejects_cross_institution_ownership_spoofing",
      input: {
        authenticatedTenantId: tenantId,
        authenticatedInstitutionId: institutionId,
        institutionLifecycleState: "active",
        envelope: {
          contract_version: "1.0.0",
          event_id: "evt-conf-003",
          event_type: "learner.enrollment.recorded",
          tenant_id: tenantId,
          institution_id: "other-institution",
          occurred_at: "2026-12-11T12:00:00.000Z",
          producer_system: "sis-connector-v1"
        }
      },
      expectAccepted: false,
      expectCode: "institution_ownership_mismatch"
    },
    {
      name: "rejects_self_asserted_accepted_disposition",
      input: {
        authenticatedTenantId: tenantId,
        authenticatedInstitutionId: institutionId,
        institutionLifecycleState: "active",
        envelope: {
          contract_version: "1.0.0",
          event_id: "evt-conf-004",
          event_type: "learner.enrollment.recorded",
          tenant_id: tenantId,
          institution_id: institutionId,
          occurred_at: "2026-12-11T12:00:00.000Z",
          producer_system: "sis-connector-v1",
          disposition: "ACCEPTED"
        }
      },
      expectAccepted: false,
      expectCode: "self_asserted_disposition_forbidden"
    },
    {
      name: "rejects_unverified_or_suspended_institution",
      input: {
        authenticatedTenantId: tenantId,
        authenticatedInstitutionId: institutionId,
        institutionLifecycleState: "registered",
        envelope: {
          contract_version: "1.0.0",
          event_id: "evt-conf-005",
          event_type: "learner.enrollment.recorded",
          tenant_id: tenantId,
          institution_id: institutionId,
          occurred_at: "2026-12-11T12:00:00.000Z",
          producer_system: "sis-connector-v1"
        }
      },
      expectAccepted: false,
      expectCode: "institution_not_active"
    }
  ];

  const results = vectors.map((vector) => {
    const actual = validateExternalIntegrationEnvelope(vector.input);
    const passed =
      actual.accepted === vector.expectAccepted &&
      (vector.expectCode === undefined || actual.code === vector.expectCode);
    return {
      name: vector.name,
      passed,
      actual
    };
  });

  return {
    passed: results.every((r) => r.passed),
    total: results.length,
    results
  };
}
