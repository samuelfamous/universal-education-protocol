import { createHash } from "node:crypto";

export const SIS_INTEGRATION_CONTRACT_VERSION = "uep.sis.educational-record.v1";

const SUPPORTED_CREDENTIAL_TYPES = Object.freeze([
  "ENROLLMENT_VERIFICATION",
  "COURSE_COMPLETION",
  "TRANSCRIPT_SUMMARY",
  "DEGREE_CONFERRED",
]);

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${fieldName} must be a non-empty string`);
  }
  return value.trim();
}

function canonicalizeJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  const entries = keys.map(
    (key) => `${JSON.stringify(key)}:${canonicalizeJson(value[key])}`
  );
  return `{${entries.join(",")}}`;
}

export function computeEducationalRecordDigest(canonicalRecord) {
  const serialized = canonicalizeJson(canonicalRecord);
  return createHash("sha256").update(serialized, "utf8").digest("hex");
}

export function translateSisPayloadToOmniEdEnvelope(sisInput) {
  if (!sisInput || typeof sisInput !== "object") {
    throw new Error("sisInput must be an object");
  }

  const contractVersion = assertNonEmptyString(
    sisInput.contractVersion,
    "contractVersion"
  );
  if (contractVersion !== SIS_INTEGRATION_CONTRACT_VERSION) {
    throw new Error(`Unsupported SIS contract version: ${contractVersion}`);
  }

  // Reject any attempt by an external SIS payload to self-assert trust or authority
  if ("trusted" in sisInput || "authorized" in sisInput || "authorityGrant" in sisInput) {
    throw new Error("External SIS payload cannot assert trust or authorization claims");
  }

  const tenantId = assertNonEmptyString(sisInput.tenantId, "tenantId");
  const institutionId = assertNonEmptyString(sisInput.institutionId, "institutionId");
  const recordId = assertNonEmptyString(sisInput.recordId, "recordId");
  const learnerPseudonym = assertNonEmptyString(
    sisInput.learnerPseudonym,
    "learnerPseudonym"
  );
  const credentialType = assertNonEmptyString(
    sisInput.credentialType,
    "credentialType"
  );
  if (!SUPPORTED_CREDENTIAL_TYPES.includes(credentialType)) {
    throw new Error(`Unsupported credentialType: ${credentialType}`);
  }

  const issuedAt = assertNonEmptyString(sisInput.issuedAt, "issuedAt");
  const lawfulBasisRef = assertNonEmptyString(
    sisInput.lawfulBasisRef,
    "lawfulBasisRef"
  );
  const sisSystemId = assertNonEmptyString(
    sisInput.provenance?.sisSystemId,
    "provenance.sisSystemId"
  );
  const extractionId = assertNonEmptyString(
    sisInput.provenance?.extractionId,
    "provenance.extractionId"
  );

  if (!sisInput.claims || typeof sisInput.claims !== "object" || Array.isArray(sisInput.claims)) {
    throw new Error("claims must be a non-null plain object");
  }

  const canonicalRecord = Object.freeze({
    contractVersion,
    tenantId,
    institutionId,
    recordId,
    learnerPseudonym,
    credentialType,
    issuedAt,
    lawfulBasisRef,
    claims: Object.freeze({ ...sisInput.claims }),
  });

  const digest = computeEducationalRecordDigest(canonicalRecord);

  return Object.freeze({
    contractVersion,
    tenantId,
    institutionId,
    recordId,
    digest,
    canonicalRecord,
    provenance: Object.freeze({
      sisSystemId,
      extractionId,
      adapterVersion: SIS_INTEGRATION_CONTRACT_VERSION,
    }),
  });
}

export function runSisAdapterConformanceSuite(adapterFn) {
  if (typeof adapterFn !== "function") {
    throw new Error("adapterFn must be a function");
  }

  const validSample = {
    contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
    tenantId: "tenant-conformance",
    institutionId: "inst-conformance",
    recordId: "rec-conformance-001",
    learnerPseudonym: "learner-hash-991",
    credentialType: "COURSE_COMPLETION",
    issuedAt: "2026-12-11T20:00:00.000Z",
    lawfulBasisRef: "consent-grant-2026-001",
    provenance: {
      sisSystemId: "banner-sis-prod",
      extractionId: "ext-20261211-01",
    },
    claims: {
      courseCode: "BIOL-110",
      grade: "A",
      credits: 4,
    },
  };

  const translated = adapterFn(validSample);
  if (!translated || typeof translated.digest !== "string" || translated.digest.length !== 64) {
    throw new Error("Conformance failure: adapter did not produce a valid SHA-256 digest");
  }

  // Must fail closed when lawfulBasisRef is missing
  let rejectedMissingLawfulBasis = false;
  try {
    const { lawfulBasisRef, ...withoutBasis } = validSample;
    adapterFn(withoutBasis);
  } catch {
    rejectedMissingLawfulBasis = true;
  }
  if (!rejectedMissingLawfulBasis) {
    throw new Error("Conformance failure: adapter accepted payload without lawfulBasisRef");
  }

  // Must fail closed on self-asserted authority claims
  let rejectedSelfAuthority = false;
  try {
    adapterFn({ ...validSample, trusted: true });
  } catch {
    rejectedSelfAuthority = true;
  }
  if (!rejectedSelfAuthority) {
    throw new Error("Conformance failure: adapter accepted self-asserted trusted flag");
  }

  return Object.freeze({
    status: "CONFORMANT",
    contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
    checksPassed: 3,
    sampleDigest: translated.digest,
  });
}
