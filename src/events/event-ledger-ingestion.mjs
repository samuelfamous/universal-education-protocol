import {
  assertEventLedgerRepository,
  assertTrustedLedgerScope,
  EVENT_LEDGER_REPOSITORY_RESULT
} from "./event-ledger-repository.mjs";
import {
  evaluateEventForIngestion,
  INGESTION_DECISION
} from "./event-ingestion.mjs";
import {
  canonicalizeEventIdentity
} from "./event-identity-canonicalization.mjs";
import {
  createImmutableSnapshot
} from "../security/immutable-snapshot.mjs";

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function validateInput(input) {
  if (!isObject(input)) {
    throw new TypeError("Ingestion input must be an object.");
  }

  if (typeof input.submission_id !== "string" || !input.submission_id) {
    throw new TypeError("A non-empty submission_id is required.");
  }

  if (!isObject(input.event)) {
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

  if (Object.hasOwn(input, "canonical_content")) {
    throw new TypeError(
      "Caller-supplied canonical_content is not accepted; identity is generated internally."
    );
  }
}

function validateAuthorizedSubmission(
  input,
  trustedScope,
  decisionEvidence,
  trustedResourceRef
) {
  if (!isObject(decisionEvidence)) {
    throw new TypeError(
      "Verified authorization decision evidence is required."
    );
  }

  if (decisionEvidence.evidence_schema_version !== "0.5.0") {
    throw new Error(
      "Authorized event submission requires authorization evidence schema v0.5.0."
    );
  }

  if (decisionEvidence.outcome !== "PERMIT") {
    throw new Error(
      "Authorized event submission requires a PERMIT decision."
    );
  }

  if (decisionEvidence.action !== "event.submission.create") {
    throw new Error(
      "Authorization evidence action does not permit event submission."
    );
  }

  if (
    decisionEvidence.tenant_scope !== trustedScope.tenant_id
  ) {
    throw new Error(
      "Authorization evidence tenant does not match trusted ledger scope."
    );
  }

  if (
    decisionEvidence.actor_ref !== input.event.actor_ref
  ) {
    throw new Error(
      "Authorization evidence actor does not match the event actor."
    );
  }

  if (
    typeof trustedResourceRef !== "string" ||
    !trustedResourceRef.trim()
  ) {
    throw new TypeError(
      "A trusted submission resource reference is required."
    );
  }

  if (decisionEvidence.resource_ref !== trustedResourceRef) {
    throw new Error(
      "Authorization evidence resource does not match the trusted resource."
    );
  }

  const authorityRevision = decisionEvidence.authority_revision;

  if (
    !isObject(authorityRevision) ||
    authorityRevision.tenant_id !== trustedScope.tenant_id ||
    !Number.isSafeInteger(authorityRevision.revision) ||
    authorityRevision.revision <= 0
  ) {
    throw new Error(
      "Authorization evidence requires a valid tenant authority revision."
    );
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
      "Different canonical identity content was submitted under an existing event identity. The event identity is blocked from acceptance pending integrity review."
    );
  } else if (
    identityResult !== EVENT_LEDGER_REPOSITORY_RESULT.FIRST_SEEN
  ) {
    throw new Error(
      "Repository returned an unsupported event identity result."
    );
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

async function performIngestion(
  input,
  trustedScope,
  appendRecord
) {
  const assessment = evaluateEventForIngestion(input.event);
  const identity = canonicalizeEventIdentity(input.event);

  const ledgerRecord = await appendRecord({
    submission_id: input.submission_id,
    event: input.event,
    identity_profile: identity.identity_profile,
    canonical_content: identity.canonical_content,
    disposition: assessment.disposition,
    received_at: input.received_at ?? null
  }, trustedScope);

  const finalAssessment = buildFinalAssessment(
    assessment,
    ledgerRecord
  );

  return Object.freeze({
    assessment,
    identity,
    final_assessment: finalAssessment,
    ledger_record: ledgerRecord,
    authoritative_acceptance: false
  });
}

/**
 * Low-level provisional ingestion API.
 *
 * This operation does not authenticate the caller, authorize the event,
 * or establish institutional truth. Its caller must independently establish
 * trusted context before using it.
 *
 * Authorized application workflows must use
 * ingestAuthorizedEventSubmission instead.
 */
export async function ingestEventSubmission(
  input,
  repository,
  trustedScope
) {
  validateInput(input);
  assertEventLedgerRepository(repository);
  assertTrustedLedgerScope(trustedScope);

  return performIngestion(
    input,
    trustedScope,
    (record, scope) => repository.appendSubmission(record, scope)
  );
}

/**
 * PEP-authorized provisional event ingestion.
 *
 * decisionEvidence must be the immutable evidence forwarded by the
 * Policy Enforcement Point after successful verification.
 *
 * The repository must enforce the authority revision at commit time.
 * This function's structural checks do not establish evidence authenticity
 * or prove that the authority revision is still current.
 */
export async function ingestAuthorizedEventSubmission(
  input,
  repository,
  trustedScope,
  decisionEvidence,
  trustedResourceRef
) {
  input = createImmutableSnapshot(input);
  trustedScope = createImmutableSnapshot(trustedScope);
  decisionEvidence = createImmutableSnapshot(decisionEvidence);

  validateInput(input);
  assertEventLedgerRepository(repository);
  assertTrustedLedgerScope(trustedScope);

  if (typeof repository.appendFencedSubmission !== "function") {
    throw new TypeError(
      "Authorized ingestion requires a repository with appendFencedSubmission."
    );
  }

  validateAuthorizedSubmission(
    input,
    trustedScope,
    decisionEvidence,
    trustedResourceRef
  );

  return performIngestion(
    input,
    trustedScope,
    (record, scope) => repository.appendFencedSubmission(
      record,
      scope,
      decisionEvidence,
      trustedResourceRef
    )
  );
}