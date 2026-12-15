import crypto from "node:crypto";
import { canonicalJson, sha256Hex } from "./generate-phase42-partner-handoff.mjs";

export const PHASE42_INSTITUTIONAL_JOURNEY_SCHEMA =
  "omnied.phase42-institutional-journey-evidence.v1";

export const PHASE42_CANONICAL_DOMAIN_IDS = Object.freeze(
  Array.from({ length: 15 }, (_, i) => `OM-D${String(i + 1).padStart(2, "0")}`),
);

const SHA256 = /^[a-f0-9]{64}$/i;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validTimestamp(value) {
  return (
    typeof value === "string" &&
    ISO_UTC.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(Date.parse(value)).toISOString() ===
      new Date(value).toISOString()
  );
}

function validEvidence(item) {
  return (
    isObject(item) &&
    item.verified === true &&
    typeof item.evidenceRef === "string" &&
    item.evidenceRef.trim().length > 0 &&
    typeof item.evidenceDigest === "string" &&
    SHA256.test(item.evidenceDigest)
  );
}

function uniqueBy(items, field) {
  return (
    Array.isArray(items) &&
    new Set(items.map((item) => item?.[field])).size === items.length
  );
}

function validateExactTrustScopes(scopes) {
  if (!Array.isArray(scopes) || scopes.length === 0) {
    return false;
  }

  const seen = new Set();

  for (const scope of scopes) {
    if (
      !isObject(scope) ||
      Object.keys(scope).length !== 2 ||
      !Object.hasOwn(scope, "tenantId") ||
      !Object.hasOwn(scope, "institutionId") ||
      typeof scope.tenantId !== "string" ||
      !scope.tenantId.trim() ||
      typeof scope.institutionId !== "string" ||
      !scope.institutionId.trim()
    ) {
      return false;
    }

    const identity = JSON.stringify([scope.tenantId, scope.institutionId]);
    if (seen.has(identity)) return false;
    seen.add(identity);
  }

  return true;
}

export function computeInstitutionalJourneyDigest(record) {
  if (!isObject(record)) {
    throw new TypeError("Journey record must be an object.");
  }

  const payload = { ...record };
  delete payload.payloadDigest;
  delete payload.signature;

  return sha256Hex(canonicalJson(payload));
}

export function verifyPhase42InstitutionalJourneyEvidence({
  record,
  tenantId,
  institutionId,
  trustStore,
  nowMs = Date.now(),
} = {}) {
  const reasons = [];

  if (!isObject(record)) {
    return Object.freeze({
      valid: false,
      reasons: Object.freeze(["journey_evidence_missing_or_invalid"]),
      evidenceDigest: null,
      verifiedDomainCount: 0,
      verifiedCapabilityAreaCount: 0,
      verifiedWorkflowCount: 0,
      signatureVerified: false,
    });
  }

  if (record.schemaVersion !== PHASE42_INSTITUTIONAL_JOURNEY_SCHEMA) {
    reasons.push("journey_schema_invalid");
  }

  if (record.tenantId !== tenantId) {
    reasons.push("journey_tenant_scope_mismatch");
  }

  if (record.institutionId !== institutionId) {
    reasons.push("journey_institution_scope_mismatch");
  }

  if (typeof record.runId !== "string" || !record.runId.trim()) {
    reasons.push("journey_run_id_missing");
  }

  if (!validTimestamp(record.issuedAt) || Date.parse(record.issuedAt) > nowMs) {
    reasons.push("journey_issued_at_invalid");
  }

  if (!validTimestamp(record.expiresAt) || Date.parse(record.expiresAt) <= nowMs) {
    reasons.push("journey_expired_or_expiry_invalid");
  }

  if (
    validTimestamp(record.issuedAt) &&
    validTimestamp(record.expiresAt) &&
    Date.parse(record.expiresAt) <= Date.parse(record.issuedAt)
  ) {
    reasons.push("journey_validity_window_invalid");
  }

  const verifier = record.verifier;
  if (
    !isObject(verifier) ||
    typeof verifier.verifierId !== "string" ||
    !verifier.verifierId.trim() ||
    typeof verifier.organization !== "string" ||
    !verifier.organization.trim() ||
    typeof verifier.role !== "string" ||
    !verifier.role.trim() ||
    verifier.independence !== "INDEPENDENT_EXTERNAL"
  ) {
    reasons.push("journey_independent_verifier_invalid");
  }

  const domains = record.domains;
  if (
    !Array.isArray(domains) ||
    domains.length !== PHASE42_CANONICAL_DOMAIN_IDS.length ||
    !uniqueBy(domains, "domainId")
  ) {
    reasons.push("journey_domain_inventory_invalid");
  } else {
    for (const id of PHASE42_CANONICAL_DOMAIN_IDS) {
      const entry = domains.find((item) => item?.domainId === id);
      if (!validEvidence(entry)) {
        reasons.push(`journey_domain_evidence_missing:${id}`);
      }
    }
    for (const entry of domains) {
      if (!PHASE42_CANONICAL_DOMAIN_IDS.includes(entry?.domainId)) {
        reasons.push("journey_unknown_domain");
      }
    }
  }

  const capabilities = record.capabilityAreas;
  if (
    !Array.isArray(capabilities) ||
    capabilities.length !== 12 ||
    !uniqueBy(capabilities, "capabilityAreaId") ||
    capabilities.some(
      (item) =>
        typeof item?.capabilityAreaId !== "string" ||
        !item.capabilityAreaId.trim() ||
        !validEvidence(item),
    )
  ) {
    reasons.push("journey_capability_inventory_invalid");
  }

  const workflows = record.crossDomainWorkflows;
  if (
    !Array.isArray(workflows) ||
    workflows.length < 7 ||
    !uniqueBy(workflows, "workflowId")
  ) {
    reasons.push("journey_cross_domain_workflow_inventory_invalid");
  } else {
    for (const workflow of workflows) {
      if (
        typeof workflow?.workflowId !== "string" ||
        !workflow.workflowId.trim() ||
        !PHASE42_CANONICAL_DOMAIN_IDS.includes(workflow.sourceDomainId) ||
        !PHASE42_CANONICAL_DOMAIN_IDS.includes(workflow.targetDomainId) ||
        workflow.sourceDomainId === workflow.targetDomainId ||
        !validEvidence(workflow)
      ) {
        reasons.push("journey_cross_domain_workflow_evidence_invalid");
      }
    }
  }

  if (
    !validEvidence(record.sharedAuthority) ||
    record.sharedAuthority.tenantAuthorityVerified !== true ||
    record.sharedAuthority.institutionAuthorityVerified !== true
  ) {
    reasons.push("journey_shared_authority_unverified");
  }

  if (
    !validEvidence(record.tenantInstitutionIsolation) ||
    record.tenantInstitutionIsolation.crossTenantAccessDenied !== true ||
    record.tenantInstitutionIsolation.crossInstitutionAccessDenied !== true
  ) {
    reasons.push("journey_tenant_institution_isolation_unverified");
  }

  const reporting = record.reporting;
  if (
    !validEvidence(reporting) ||
    reporting.reconciled !== true ||
    reporting.discrepancyCount !== 0
  ) {
    reasons.push("journey_reporting_reconciliation_unverified");
  }

  const keys = Array.isArray(trustStore?.keys) ? trustStore.keys : [];
  const matchingKeys = keys.filter(
    (key) => key?.keyId === record.signature?.keyId,
  );

  if (matchingKeys.length !== 1) {
    reasons.push("journey_trust_key_missing_or_ambiguous");
  }

  let signatureValid = false;

  if (matchingKeys.length === 1) {
    const key = matchingKeys[0];

    if (!validateExactTrustScopes(key.scopes)) {
      reasons.push("journey_trust_key_scopes_invalid");
    } else if (
      !key.scopes.some(
        (scope) =>
          scope.tenantId === tenantId &&
          scope.institutionId === institutionId,
      )
    ) {
      reasons.push("journey_trust_key_scope_not_authorized");
    }

    if (
      key.revokedAt &&
      (!validTimestamp(key.revokedAt) || Date.parse(key.revokedAt) <= nowMs)
    ) {
      reasons.push("journey_trust_key_revoked");
    }

    if (
      key.notBefore &&
      (!validTimestamp(key.notBefore) || Date.parse(key.notBefore) > nowMs)
    ) {
      reasons.push("journey_trust_key_not_yet_valid");
    }

    if (
      key.notAfter &&
      (!validTimestamp(key.notAfter) || Date.parse(key.notAfter) <= nowMs)
    ) {
      reasons.push("journey_trust_key_expired");
    }

    if (
      !Array.isArray(key.allowedStages) ||
      !key.allowedStages.includes("INSTITUTIONAL_JOURNEY")
    ) {
      reasons.push("journey_trust_key_stage_not_authorized");
    }

    if (
      key.verifierId !== verifier?.verifierId ||
      key.organization !== verifier?.organization
    ) {
      reasons.push("journey_trust_key_verifier_mismatch");
    }

    const expectedDigest = computeInstitutionalJourneyDigest(record);

    if (
      typeof record.payloadDigest !== "string" ||
      !SHA256.test(record.payloadDigest) ||
      record.payloadDigest.toLowerCase() !== expectedDigest.toLowerCase()
    ) {
      reasons.push("journey_payload_digest_invalid");
    }

    try {
      if (
        typeof key.publicKeyPem === "string" &&
        typeof record.signature?.value === "string" &&
        record.payloadDigest === expectedDigest
      ) {
        signatureValid = crypto.verify(
          null,
          Buffer.from(expectedDigest, "utf8"),
          key.publicKeyPem,
          Buffer.from(record.signature.value, "base64"),
        );
      }
    } catch {
      signatureValid = false;
    }

    if (!signatureValid) {
      reasons.push("journey_signature_invalid");
    }
  }

  return Object.freeze({
    valid: reasons.length === 0,
    reasons: Object.freeze(reasons),
    evidenceDigest: typeof record.payloadDigest === "string"
      ? record.payloadDigest
      : null,
    verifiedDomainCount: Array.isArray(domains)
      ? domains.filter(validEvidence).length
      : 0,
    verifiedCapabilityAreaCount: Array.isArray(capabilities)
      ? capabilities.filter(validEvidence).length
      : 0,
    verifiedWorkflowCount: Array.isArray(workflows)
      ? workflows.filter(validEvidence).length
      : 0,
    signatureVerified: signatureValid,
  });
}
