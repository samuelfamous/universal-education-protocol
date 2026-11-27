export const PROVENANCE_STATUS = Object.freeze({
  VERIFIABLE_CLAIMS_PRESENT: "VERIFIABLE_CLAIMS_PRESENT",
  INCOMPLETE: "INCOMPLETE",
  UNVERIFIABLE: "UNVERIFIABLE",
  INVALID: "INVALID"
});

const nonEmpty = value =>
  typeof value === "string" && value.trim().length > 0;

export function assessEventProvenance(event) {
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    return Object.freeze({
      status: PROVENANCE_STATUS.INVALID,
      missing: Object.freeze(["event"]),
      explanation: "Event must be an object."
    });
  }

  const metadata = event.provenance_metadata;

  if (
    metadata !== undefined &&
    (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
  ) {
    return Object.freeze({
      status: PROVENANCE_STATUS.INVALID,
      missing: Object.freeze([]),
      explanation: "provenance_metadata must be an object when supplied."
    });
  }

  const missing = [];

  if (!nonEmpty(event.actor_ref)) {
    missing.push("actor_ref");
  }

  const hasSource =
    nonEmpty(event.source_device_ref) ||
    nonEmpty(metadata?.source_application) ||
    nonEmpty(metadata?.capture_method);

  if (!hasSource) {
    missing.push("source");
  }

  if (
    metadata?.verification_status === "unverifiable" ||
    metadata?.source_status === "unknown"
  ) {
    return Object.freeze({
      status: PROVENANCE_STATUS.UNVERIFIABLE,
      missing: Object.freeze(missing),
      explanation: "Provenance is explicitly marked unverifiable."
    });
  }

  if (missing.length > 0) {
    return Object.freeze({
      status: PROVENANCE_STATUS.INCOMPLETE,
      missing: Object.freeze(missing),
      explanation: "Required provenance claims are missing."
    });
  }

  return Object.freeze({
    status: PROVENANCE_STATUS.VERIFIABLE_CLAIMS_PRESENT,
    missing: Object.freeze([]),
    explanation: "Required claims are present; Trusted authentication and verification are still required."
  });
}
