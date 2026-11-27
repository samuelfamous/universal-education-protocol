import { validateEventEnvelope } from "../validation/uep-validators.mjs";
import {
  assessEventOwnership,
  OWNERSHIP_ASSESSMENT
} from "./event-ownership.mjs";
import {
  assessEventProvenance,
  PROVENANCE_STATUS
} from "./event-provenance.mjs";

export const INGESTION_DECISION = Object.freeze({
  REJECTED: "REJECTED",
  REQUIRES_TRUSTED_VERIFICATION: "REQUIRES_TRUSTED_VERIFICATION",
  REQUIRES_PROVENANCE_REVIEW: "REQUIRES_PROVENANCE_REVIEW",
  DUPLICATE_SUBMISSION: "DUPLICATE_SUBMISSION",
  INTEGRITY_CONFLICT: "INTEGRITY_CONFLICT",
  READY_FOR_AUTHORITATIVE_PROCESSING: "READY_FOR_AUTHORITATIVE_PROCESSING"
});

export function evaluateEventForIngestion(event) {
  const validation = validateEventEnvelope(event);

  if (!validation.valid) {
    return Object.freeze({
      decision: INGESTION_DECISION.REJECTED,
      disposition: "REJECTED",
      reasons: Object.freeze(["Event envelope failed structural validation."]),
      validation_errors: validation.errors,
      ownership: null,
      provenance: null,
      authoritative_acceptance: false
    });
  }

  const ownership = assessEventOwnership(event);
  const provenance = assessEventProvenance(event);

  if (ownership.status === OWNERSHIP_ASSESSMENT.INVALID) {
    return Object.freeze({
      decision: INGESTION_DECISION.REJECTED,
      disposition: "REJECTED",
      reasons: ownership.errors,
      validation_errors: Object.freeze([]),
      ownership,
      provenance,
      authoritative_acceptance: false
    });
  }

  if (
    provenance.status === PROVENANCE_STATUS.INVALID ||
    provenance.status === PROVENANCE_STATUS.UNVERIFIABLE
  ) {
    return Object.freeze({
      decision: INGESTION_DECISION.REQUIRES_PROVENANCE_REVIEW,
      disposition: "QUARANTINED",
      reasons: Object.freeze([
        "Provenance claims require review before authoritative processing."
      ]),
      validation_errors: Object.freeze([]),
      ownership,
      provenance,
      authoritative_acceptance: false
    });
  }

  const reasons = [
    ...ownership.verification_requirements,
    ...provenance.missing.map((field) =>
      "Missing provenance claim: " + field
    ),
    "Trusted institutional and authorization services have not verified this event."
  ];

  return Object.freeze({
    decision: INGESTION_DECISION.REQUIRES_TRUSTED_VERIFICATION,
    disposition: "PENDING",
    reasons: Object.freeze(reasons),
    validation_errors: Object.freeze([]),
    ownership,
    provenance,
    authoritative_acceptance: false
  });
}
