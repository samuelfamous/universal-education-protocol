export const EVENT_DISPOSITIONS = Object.freeze({
  PENDING: "PENDING",
  ACCEPTED: "ACCEPTED",
  REJECTED: "REJECTED",
  QUARANTINED: "QUARANTINED",
  SUPERSEDED: "SUPERSEDED"
});

const dispositionValues = new Set(
  Object.values(EVENT_DISPOSITIONS)
);

export function isEventDisposition(value) {
  return dispositionValues.has(value);
}

export function isAcceptedInstitutionalEvent(disposition) {
  return disposition === EVENT_DISPOSITIONS.ACCEPTED;
}

export function isNonAcceptedSubmission(disposition) {
  return (
    disposition === EVENT_DISPOSITIONS.PENDING ||
    disposition === EVENT_DISPOSITIONS.REJECTED ||
    disposition === EVENT_DISPOSITIONS.QUARANTINED
  );
}

export function requiresFurtherDispositionReview(disposition) {
  return (
    disposition === EVENT_DISPOSITIONS.PENDING ||
    disposition === EVENT_DISPOSITIONS.QUARANTINED
  );
}

export function isSupersededEvent(disposition) {
  return disposition === EVENT_DISPOSITIONS.SUPERSEDED;
}
