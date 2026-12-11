import { createHash } from "node:crypto";

export const INTAKE_CHANNELS = Object.freeze([
  "PARCHMENT",
  "DIRECT_EMAIL",
  "POSTAL_MAIL",
  "IN_PERSON_SEALED",
  "NSC_VERIFY",
]);

export const RECORD_TYPES = Object.freeze([
  "TRANSFER_TRANSCRIPT_METADATA",
  "ENROLLMENT_VERIFICATION",
  "PRIOR_LEARNING_ASSESSMENT_REF",
  "COURSE_EQUIVALENCY_REQUEST",
]);

export const EXCHANGE_LIFECYCLE_STATES = Object.freeze([
  "DISPATCHED",
  "RECEIVED",
  "VALIDATED",
  "MATCHED",
  "EVALUATION_REQUESTED",
  "RECONCILED",
  "QUARANTINED",
  "UNMATCHED_HOLD",
  "CONFLICT_HOLD",
]);

export const EXCEPTION_TYPES = Object.freeze([
  "UNMATCHED_LEARNER_TOKEN",
  "PROVENANCE_UNVERIFIED",
  "INTEGRITY_CONFLICT",
  "CROSS_CHANNEL_DUPLICATE",
]);

const FORBIDDEN_PII_KEYS = new Set([
  "ssn",
  "socialsecuritynumber",
  "dob",
  "dateofbirth",
  "studentname",
  "firstname",
  "lastname",
  "fullname",
  "email",
  "studentemail",
  "phone",
  "address",
  "gpa",
  "grades",
  "transcriptgrades",
]);

function scanForPiiKeys(value, path = "") {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => scanForPiiKeys(item, path + "[" + idx + "]"));
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (FORBIDDEN_PII_KEYS.has(normalized)) {
      throw new Error("PII_BOUNDARY_VIOLATION: Forbidden field " + key + " at " + (path || "root"));
    }
    scanForPiiKeys(nested, path ? path + "." + key : key);
  }
}

export function canonicalizeObject(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalizeObject(item)).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalizeObject(value[k])).join(",") + "}";
}

export function computeRecordDigest(payload) {
  return createHash("sha256").update(canonicalizeObject(payload)).digest("hex");
}

export function validateSyntheticRecordExchangeInput(input) {
  if (!input || typeof input !== "object") {
    throw new Error("INVALID_EXCHANGE_INPUT: Exchange payload must be an object");
  }

  scanForPiiKeys(input);

  const requiredStrings = [
    "tenantId",
    "exchangeId",
    "issuerInstitutionId",
    "recipientInstitutionId",
    "syntheticLearnerToken",
    "recordType",
    "intakeChannel",
    "provenanceRef",
    "occurredAt",
  ];

  for (const field of requiredStrings) {
    if (typeof input[field] !== "string" || input[field].trim().length === 0) {
      throw new Error("INVALID_EXCHANGE_INPUT: Missing required field " + field);
    }
  }

  if (!input.syntheticLearnerToken.startsWith("SYNTH-")) {
    throw new Error("SYNTHETIC_DATA_REQUIRED: syntheticLearnerToken must start with SYNTH-");
  }

  if (input.issuerInstitutionId === input.recipientInstitutionId) {
    throw new Error("SELF_EXCHANGE_FORBIDDEN: Issuer and recipient institutions must be distinct");
  }

  if (!INTAKE_CHANNELS.includes(input.intakeChannel)) {
    throw new Error("UNSUPPORTED_INTAKE_CHANNEL: " + input.intakeChannel);
  }

  if (!RECORD_TYPES.includes(input.recordType)) {
    throw new Error("UNSUPPORTED_RECORD_TYPE: " + input.recordType);
  }

  if (input.academicDecisionMade === true) {
    throw new Error("GOVERNANCE_BOUNDARY_VIOLATION: OmniEd cannot issue automatic academic-credit or admissions decisions");
  }

  if (!input.recordMetadata || typeof input.recordMetadata !== "object" || Array.isArray(input.recordMetadata)) {
    throw new Error("INVALID_EXCHANGE_INPUT: recordMetadata object is required");
  }

  const canonicalPayload = {
    recordType: input.recordType,
    syntheticLearnerToken: input.syntheticLearnerToken,
    issuerInstitutionId: input.issuerInstitutionId,
    recipientInstitutionId: input.recipientInstitutionId,
    recordMetadata: input.recordMetadata,
  };

  return Object.freeze({
    tenantId: input.tenantId.trim(),
    exchangeId: input.exchangeId.trim(),
    issuerInstitutionId: input.issuerInstitutionId.trim(),
    recipientInstitutionId: input.recipientInstitutionId.trim(),
    syntheticLearnerToken: input.syntheticLearnerToken.trim(),
    recordType: input.recordType,
    intakeChannel: input.intakeChannel,
    provenanceRef: input.provenanceRef.trim(),
    provenanceVerified: input.provenanceVerified === true,
    matchedToSyntheticProfile: input.matchedToSyntheticProfile !== false,
    occurredAt: input.occurredAt.trim(),
    recordMetadata: Object.freeze({ ...input.recordMetadata }),
    canonicalDigest: computeRecordDigest(canonicalPayload),
    academicDecisionMade: false,
  });
}
