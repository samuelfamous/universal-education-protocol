import {
  assertEventLedgerRepository,
  assertTrustedLedgerScope,
  EVENT_LEDGER_REPOSITORY_RESULT
} from "./event-ledger-repository.mjs";
import {
  evaluateEventForIngestion,
  INGESTION_DECISION
} from "./event-ingestion.mjs";

function validateInput(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Ingestion input must be an object.");
  }

  if (typeof input.submission_id !== "string" || !input.submission_id) {
    throw new TypeError("A non-empty submission_id is required.");
  }

  if (
    input.event === null ||
    typeof input.event !== "object" ||
    Array.isArray(input.event)
  ) {
    throw new TypeError("An event object is required.");
  }

  if (
    typeof input.event.event_id !== "string" ||
    !input.event.event_id
  ) {
    throw new TypeError(
      "An event_id is required for identity-based ledger recording."
    );
  }

  if (typeof input.canonical_content !== "string") {
    throw new TypeError("canonical_content must be supplied by the caller.");
  }
}

function buildFinalAssessment(assessment, ledgerRecord) {
  const identityResult = ledgerRecord.identity_result;
  const identityReasons = [];

  if (identityResult === EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE) {
    identityReasons.push(
      "This submission duplicates an existing event identity and cannot independently establish institutional truth."
    );
  } else if (
    identityResult === EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT
  ) {
    identityReasons.push(
      "Different canonical content was submitted under an existing event identity. The event identity is blocked from acceptance pending integrity review."
    );
  } else if (
    identityResult !== EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
  ) {
    throw new Error("Repository returned an unsupported event identity result.");
  }

  const decision =
    assessment.disposition === "REJECTED"
      ? assessment.decision
      : identityResult === EVENT_LEDGER_REPOSITORY_RESULT.DUPLICATE
        ? INGESTION_DECISION.DUPLICATE_SUBMISSION
        : identityResult === EVENT_LEDGER_REPOSITORY_RESULT.INTEGRITY_CONFLICT
          ? INGESTION_DECISION.INTEGRITY_CONFLICT
          : assessment.decision;

  return Object.freeze({
    ...assessment,
    decision,
    disposition: ledgerRecord.disposition,
    reasons: Object.freeze([
      ...assessment.reasons,
      ...identityReasons
    ]),
    identity_result: identityResult,
    authoritative_acceptance: false
  });
}

/**
 * Runs provisional ingestion checks and records the resulting initial
 * disposition within an independently resolved trusted ledger scope.
 *
 * trustedScope must be resolved by an upstream trusted service. It must
 * never be derived from event payload claims or caller-selected tenant IDs.
 *
 * Canonical content must be supplied by an independently selected profile.
 * This service does not authenticate provenance, authorize the event,
 * or accept an event as institutional truth.
 */
export async function ingestEventSubmission(input, repository, trustedScope) {
  validateInput(input);
  assertEventLedgerRepository(repository);
  assertTrustedLedgerScope(trustedScope);

  const assessment = evaluateEventForIngestion(input.event);

  const ledgerRecord = await repository.appendSubmission({
    submission_id: input.submission_id,
    event: input.event,
    canonical_content: input.canonical_content,
    disposition: assessment.disposition,
    received_at: input.received_at ?? null
  }, trustedScope);

  const finalAssessment = buildFinalAssessment(assessment, ledgerRecord);

  return Object.freeze({
    assessment,
    final_assessment: finalAssessment,
    ledger_record: ledgerRecord,
    authoritative_acceptance: false
  });
}
