import { randomUUID } from "node:crypto";
import {
  validateEventEnvelope,
  validateMessageEnvelope
} from "../validation/uep-validators.mjs";
import { LOCAL_ACTION_STATE } from "./local-action-lifecycle.mjs";
import { assertLocalActionScope } from "./local-action-journal-repository.mjs";

export const ALLOWED_INGESTION_DISPOSITIONS = Object.freeze([
  "PENDING",
  "REJECTED",
  "QUARANTINED"
]);

export const ALLOWED_INGESTION_IDENTITY_RESULTS = Object.freeze([
  "FIRST_SEEN",
  "DUPLICATE",
  "INTEGRITY_CONFLICT"
]);

export const SYNC_FAILURE_REASON_CODE = Object.freeze({
  TRANSPORT_OR_SUBMISSION_FAILURE: "TRANSPORT_OR_SUBMISSION_FAILURE",
  MISSING_SERVER_SUBMISSION_ID: "MISSING_SERVER_SUBMISSION_ID",
  INVALID_SERVER_INGESTION_RESPONSE: "INVALID_SERVER_INGESTION_RESPONSE"
});

const ALLOWED_DISP_SET = new Set(ALLOWED_INGESTION_DISPOSITIONS);
const ALLOWED_ID_RES_SET = new Set(ALLOWED_INGESTION_IDENTITY_RESULTS);

function requireFunction(fn, name) {
  if (typeof fn !== "function") {
    throw new TypeError(`${name} must be a function.`);
  }
  return fn;
}

function requireNonEmptyString(value, name) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${name} must be a non-empty string.`);
  }
  return value.trim();
}

export const SYNC_FAILURE_CLASSIFICATION = Object.freeze({
  TRANSIENT_RETRYABLE: "TRANSIENT_RETRYABLE",
  PERMANENT_AUTHORIZATION_DENIAL: "PERMANENT_AUTHORIZATION_DENIAL",
  PERMANENT_DEVICE_REVOKED: "PERMANENT_DEVICE_REVOKED",
  PERMANENT_VALIDATION_FAILURE: "PERMANENT_VALIDATION_FAILURE"
});

export function classifySyncSubmissionError(error) {
  const code = typeof error?.code === "string" ? error.code.toUpperCase() : "";
  const status = Number(error?.status ?? error?.statusCode ?? 0);
  if (code === "DEVICE_REVOKED" || code === "DEVICE_LOST_WIPED") {
    return Object.freeze({
      classification: SYNC_FAILURE_CLASSIFICATION.PERMANENT_DEVICE_REVOKED,
      retryable: false,
      failure_code: "PERMANENT_DEVICE_REVOKED"
    });
  }
  if (
    error?.retryable === false ||
    code === "AUTHORIZATION_DENIED" ||
    code === "POLICY_DENIED" ||
    code === "FORBIDDEN" ||
    status === 401 ||
    status === 403
  ) {
    return Object.freeze({
      classification: SYNC_FAILURE_CLASSIFICATION.PERMANENT_AUTHORIZATION_DENIAL,
      retryable: false,
      failure_code: "PERMANENT_AUTHORIZATION_DENIAL"
    });
  }
  if (code === "SCHEMA_VALIDATION_FAILED" || status === 400 || status === 422) {
    return Object.freeze({
      classification: SYNC_FAILURE_CLASSIFICATION.PERMANENT_VALIDATION_FAILURE,
      retryable: false,
      failure_code: "PERMANENT_VALIDATION_FAILURE"
    });
  }
  return Object.freeze({
    classification: SYNC_FAILURE_CLASSIFICATION.TRANSIENT_RETRYABLE,
    retryable: true,
    failure_code: SYNC_FAILURE_REASON_CODE.TRANSPORT_OR_SUBMISSION_FAILURE
  });
}

export function validateIngestionResponseContract(ingestionResponse) {
  if (!ingestionResponse || typeof ingestionResponse !== "object" || Array.isArray(ingestionResponse)) {
    return Object.freeze({
      valid: false,
      failure_code: SYNC_FAILURE_REASON_CODE.INVALID_SERVER_INGESTION_RESPONSE,
      reason: "Server ingestion response must be a plain object."
    });
  }

  const rawSubId = ingestionResponse.submission_id;
  if (typeof rawSubId !== "string" || rawSubId.trim().length === 0) {
    return Object.freeze({
      valid: false,
      failure_code: SYNC_FAILURE_REASON_CODE.MISSING_SERVER_SUBMISSION_ID,
      reason: "Server ingestion response omitted server-issued submission_id."
    });
  }
  const submissionId = rawSubId.trim();
  if (submissionId.startsWith("sub-unassigned-")) {
    return Object.freeze({
      valid: false,
      failure_code: SYNC_FAILURE_REASON_CODE.MISSING_SERVER_SUBMISSION_ID,
      reason: "Client-fabricated submission_id prefix is prohibited."
    });
  }

  const rawDisposition = ingestionResponse.disposition;
  if (typeof rawDisposition !== "string" || !ALLOWED_DISP_SET.has(rawDisposition.trim())) {
    return Object.freeze({
      valid: false,
      failure_code: SYNC_FAILURE_REASON_CODE.INVALID_SERVER_INGESTION_RESPONSE,
      reason: `Unsupported or missing ingestion disposition: ${String(rawDisposition)}`
    });
  }
  const serverDisposition = rawDisposition.trim();

  const rawIdentityResult = ingestionResponse.identity_result;
  if (typeof rawIdentityResult !== "string" || !ALLOWED_ID_RES_SET.has(rawIdentityResult.trim())) {
    return Object.freeze({
      valid: false,
      failure_code: SYNC_FAILURE_REASON_CODE.INVALID_SERVER_INGESTION_RESPONSE,
      reason: `Unsupported or missing ingestion identity_result: ${String(rawIdentityResult)}`
    });
  }
  const identityResult = rawIdentityResult.trim();

  const serverEvidenceRef =
    typeof ingestionResponse.server_evidence_ref === "string" &&
    ingestionResponse.server_evidence_ref.trim().length > 0
      ? ingestionResponse.server_evidence_ref.trim()
      : submissionId;

  return Object.freeze({
    valid: true,
    submission_id: submissionId,
    disposition: serverDisposition,
    identity_result: identityResult,
    server_evidence_ref: serverEvidenceRef
  });
}

export function buildSynchronizationCommandEnvelope(
  action,
  {
    nowIso = new Date().toISOString(),
    messageId = `msg-${randomUUID()}`,
    contractVersion = "1.0.0"
  } = {}
) {
  if (!action || typeof action !== "object") {
    throw new TypeError("Local action record is required.");
  }

  const attemptMessageId = requireNonEmptyString(messageId, "messageId");

  return Object.freeze({
    message_id: attemptMessageId,
    message_type: "command",
    protocol_version: "0.1.0",
    contract_id: `omnied.${action.domain}.${action.operation_type}`,
    contract_version: contractVersion,
    producer_identity: `device:${action.device_id}`,
    created_at: nowIso,
    ...(action.correlation_id ? { correlation_id: action.correlation_id } : {}),
    causation_id: action.event_id,
    context_references: Object.freeze({
      tenant_id: action.tenant_id,
      ...(action.record_owner_institution_id
        ? { record_owner_institution_id: action.record_owner_institution_id }
        : {}),
      idempotency_key: action.idempotency_key,
      source_device_ref: action.device_id
    }),
    payload: Object.freeze({
      action_id: action.action_id,
      idempotency_key: action.idempotency_key,
      payload_digest: action.payload_digest,
      event: action.event
    })
  });
}

export function createOfflineSynchronizationService({
  journalService,
  submitAuthorizedEvent,
  resolveTrustedScope,
  resolveAuthorizationEvidence,
  verifyServerDisposition,
  getCurrentAuthorityRevision = null,
  onDiagnosticEvent = null,
  messageIdFactory = () => `msg-${randomUUID()}`
}) {
  if (!journalService || typeof journalService !== "object") {
    throw new TypeError("journalService is required.");
  }
  requireFunction(submitAuthorizedEvent, "submitAuthorizedEvent");
  requireFunction(resolveTrustedScope, "resolveTrustedScope");
  requireFunction(resolveAuthorizationEvidence, "resolveAuthorizationEvidence");
  requireFunction(verifyServerDisposition, "verifyServerDisposition");
  requireFunction(messageIdFactory, "messageIdFactory");

  function emitDiagnostic(event) {
    if (typeof onDiagnosticEvent === "function") {
      try {
        onDiagnosticEvent(Object.freeze(event));
      } catch {
        // Diagnostic sink must never break synchronization safety transitions
      }
    }
  }

  async function synchronizeAction(actionId, { localScope, nowIso = new Date().toISOString() } = {}) {
    const id = requireNonEmptyString(actionId, "actionId");
    const scope = assertLocalActionScope(localScope);
    const action = journalService.getAction(id, scope);
    if (!action) {
      throw new Error(`Local action ${id} was not found in scope.`);
    }

    if (
      action.lifecycle_state !== LOCAL_ACTION_STATE.QUEUED &&
      action.lifecycle_state !== LOCAL_ACTION_STATE.RETRY_REQUIRED
    ) {
      throw new Error(
        `Action ${id} is in state ${action.lifecycle_state} and cannot be synchronized.`
      );
    }

    const nowMs = Date.parse(nowIso);
    if (Number.isNaN(nowMs)) {
      throw new TypeError("nowIso must be a valid ISO-8601 timestamp.");
    }

    // 1. Fail closed when institutional authority evidence was not captured locally
    if (
      action.authority_revision === null ||
      action.authority_expires_at === null ||
      action.authority_available !== true
    ) {
      return Object.freeze({
        status: "blocked_missing_authority",
        authoritative_acceptance: false,
        reason: "Offline action lacks institutionally issued authority revision or expiry",
        action
      });
    }

    // 2. Fail closed before server submission if offline authority window expired
    if (Date.parse(action.authority_expires_at) <= nowMs) {
      return Object.freeze({
        status: "blocked_stale_authority",
        authoritative_acceptance: false,
        reason: "Offline authority window expired prior to synchronization",
        action
      });
    }

    // 3. Fail closed before server submission if tenant authority revision advanced
    let observedRevision = action.authority_revision;
    if (typeof getCurrentAuthorityRevision === "function") {
      observedRevision = await getCurrentAuthorityRevision(action.tenant_id);
      if (
        typeof observedRevision === "number" &&
        observedRevision > action.authority_revision
      ) {
        return Object.freeze({
          status: "blocked_stale_authority",
          authoritative_acceptance: false,
          reason: `Stale authority revision: captured at ${action.authority_revision}, current is ${observedRevision}`,
          action
        });
      }
    }

    // 4. Validate UEP event and message contracts before transmitting
    const eventValidation = validateEventEnvelope(action.event);
    if (!eventValidation.valid) {
      return Object.freeze({
        status: "blocked_invalid_contract",
        authoritative_acceptance: false,
        reason: "Event payload failed UEP event-envelope schema validation",
        action
      });
    }

    const attemptNumber = action.attempt_count + 1;
    const attemptMessageId = requireNonEmptyString(messageIdFactory(action), "attemptMessageId");
    const retryIdentity = Object.freeze({
      action_id: action.action_id,
      event_id: action.event_id,
      idempotency_key: action.idempotency_key,
      payload_digest: action.payload_digest,
      attempt_message_id: attemptMessageId,
      attempt_number: attemptNumber
    });

    const commandEnvelope = buildSynchronizationCommandEnvelope(action, {
      nowIso,
      messageId: attemptMessageId
    });
    const messageValidation = validateMessageEnvelope(commandEnvelope);
    if (!messageValidation.valid) {
      return Object.freeze({
        status: "blocked_invalid_contract",
        authoritative_acceptance: false,
        reason: "Outbound command failed UEP message-envelope schema validation",
        retry_identity: retryIdentity,
        action
      });
    }

    // 5. Layer 1 requires RETRY_REQUIRED -> QUEUED before SUBMITTING
    if (action.lifecycle_state === LOCAL_ACTION_STATE.RETRY_REQUIRED) {
      journalService.queueAction({
        action_id: id,
        localScope: scope,
        actor_ref: action.actor_ref,
        occurred_at: nowIso,
        reason: "Re-queued action after transient retry state"
      });
    }

    // 6. Transition QUEUED -> SUBMITTING
    journalService.beginSubmission({
      action_id: id,
      localScope: scope,
      actor_ref: action.actor_ref,
      attempt_message_id: attemptMessageId,
      occurred_at: nowIso,
      reason: `Submitting attempt ${attemptNumber} via message ${attemptMessageId}`
    });

    // 7. Execute authorized UEP submission; transient or unknown outcomes move SUBMITTING -> RETRY_REQUIRED
    let ingestionResponse;
    try {
      const trustedScope = await resolveTrustedScope(action);
      const authorizationEvidence = await resolveAuthorizationEvidence(action, trustedScope);
      ingestionResponse = await submitAuthorizedEvent({
        command_envelope: commandEnvelope,
        event: action.event,
        trusted_scope: trustedScope,
        authorization_evidence: authorizationEvidence,
        received_at: nowIso
      });
    } catch (error) {
      const classified = classifySyncSubmissionError(error);
      emitDiagnostic({
        category: classified.retryable ? "sync_submission_transport_error" : "sync_submission_permanent_denial",
        action_id: id,
        attempt_message_id: attemptMessageId,
        attempt_number: attemptNumber,
        classification: classified.classification,
        failure_code: classified.failure_code,
        error_name: typeof error?.name === "string" ? error.name : "Error",
        occurred_at: nowIso
      });
      if (!classified.retryable) {
        journalService.recordSubmitted({
          action_id: id,
          localScope: scope,
          actor_ref: action.actor_ref,
          attempt_message_id: attemptMessageId,
          server_submission_id: `denied-${attemptMessageId}`,
          occurred_at: nowIso,
          reason: `Submission halted by permanent policy or trust boundary (${classified.failure_code})`
        });
        journalService.recordAwaitingDisposition({
          action_id: id,
          localScope: scope,
          actor_ref: action.actor_ref,
          server_submission_id: `denied-${attemptMessageId}`,
          server_disposition: "PENDING",
          server_evidence_ref: `policy-denial-${attemptMessageId}`,
          observed_authority_revision: observedRevision,
          occurred_at: nowIso,
          reason: `Pending quarantine after policy/trust denial (${classified.failure_code})`
        });
        const quarantined = journalService.recordVerifiedDispositionOutcome({
          action_id: id,
          localScope: scope,
          actor_ref: action.actor_ref,
          to_state: LOCAL_ACTION_STATE.QUARANTINED,
          server_submission_id: `denied-${attemptMessageId}`,
          server_disposition: "QUARANTINED",
          server_evidence_ref: `policy-denial-${attemptMessageId}`,
          verified_acceptance: false,
          observed_authority_revision: observedRevision,
          occurred_at: nowIso,
          reason: `Non-retryable synchronization failure (${classified.failure_code})`
        });
        return Object.freeze({
          status: "quarantined_permanent_denial",
          classification: classified.classification,
          failure_code: classified.failure_code,
          authoritative_acceptance: false,
          retry_identity: retryIdentity,
          action: quarantined
        });
      }
      const retried = journalService.markRetryRequired({
        action_id: id,
        localScope: scope,
        actor_ref: action.actor_ref,
        attempt_message_id: attemptMessageId,
        occurred_at: nowIso,
        reason: `Unknown or interrupted submission outcome (${classified.failure_code})`
      });
      return Object.freeze({
        status: "retry_required",
        classification: classified.classification,
        failure_code: classified.failure_code,
        authoritative_acceptance: false,
        retry_identity: retryIdentity,
        action: retried
      });
    }

    // 7b. Validate explicit server ingestion response contract; never fabricate submission IDs or default missing fields
    const validatedResponse = validateIngestionResponseContract(ingestionResponse);
    if (!validatedResponse.valid) {
      emitDiagnostic({
        category: "sync_ingestion_response_invalid",
        action_id: id,
        attempt_message_id: attemptMessageId,
        attempt_number: attemptNumber,
        failure_code: validatedResponse.failure_code,
        detail: validatedResponse.reason,
        occurred_at: nowIso
      });
      const retried = journalService.markRetryRequired({
        action_id: id,
        localScope: scope,
        actor_ref: action.actor_ref,
        attempt_message_id: attemptMessageId,
        occurred_at: nowIso,
        reason: `Unverified or incomplete server ingestion response (${validatedResponse.failure_code})`
      });
      return Object.freeze({
        status: "retry_required",
        failure_code: validatedResponse.failure_code,
        authoritative_acceptance: false,
        retry_identity: retryIdentity,
        action: retried
      });
    }

    const submissionId = validatedResponse.submission_id;
    const serverDisposition = validatedResponse.disposition;
    const identityResult = validatedResponse.identity_result;
    const serverEvidenceRef = validatedResponse.server_evidence_ref;

    // 8. Record transport receipt (SUBMITTING -> SUBMITTED)
    journalService.recordSubmitted({
      action_id: id,
      localScope: scope,
      actor_ref: action.actor_ref,
      attempt_message_id: attemptMessageId,
      server_submission_id: submissionId,
      occurred_at: nowIso,
      reason: `Submission received by UEP service (submission_id=${submissionId})`
    });

    // 9. Integrity conflict moves SUBMITTED -> CONFLICTED
    if (identityResult === "INTEGRITY_CONFLICT") {
      const conflicted = journalService.markConflicted({
        action_id: id,
        localScope: scope,
        actor_ref: action.actor_ref,
        server_submission_id: submissionId,
        server_disposition: serverDisposition,
        occurred_at: nowIso,
        reason: "UEP ledger detected an integrity conflict for event_id"
      });
      return Object.freeze({
        status: "conflicted",
        authoritative_acceptance: false,
        retry_identity: retryIdentity,
        action: conflicted
      });
    }

    // 10. Enter server-backed PENDING state (never authoritative acceptance)
    const pending = journalService.recordAwaitingDisposition({
      action_id: id,
      localScope: scope,
      actor_ref: action.actor_ref,
      server_submission_id: submissionId,
      server_disposition: "PENDING",
      server_evidence_ref: serverEvidenceRef,
      observed_authority_revision: observedRevision,
      occurred_at: nowIso,
      reason: "Recorded in UEP event ledger; awaiting institutional disposition"
    });

    if (serverDisposition === "REJECTED") {
      const rejected = journalService.recordVerifiedDispositionOutcome({
        action_id: id,
        localScope: scope,
        actor_ref: action.actor_ref,
        to_state: LOCAL_ACTION_STATE.REJECTED,
        server_submission_id: submissionId,
        server_disposition: "REJECTED",
        server_evidence_ref: serverEvidenceRef,
        verified_acceptance: false,
        observed_authority_revision: observedRevision,
        occurred_at: nowIso,
        reason: "UEP submission rejected by receiving authority"
      });
      return Object.freeze({
        status: "rejected",
        authoritative_acceptance: false,
        retry_identity: retryIdentity,
        action: rejected
      });
    }

    if (serverDisposition === "QUARANTINED" || identityResult === "DUPLICATE") {
      const quarantined = journalService.recordVerifiedDispositionOutcome({
        action_id: id,
        localScope: scope,
        actor_ref: action.actor_ref,
        to_state: LOCAL_ACTION_STATE.QUARANTINED,
        server_submission_id: submissionId,
        server_disposition: "QUARANTINED",
        server_evidence_ref: serverEvidenceRef,
        verified_acceptance: false,
        observed_authority_revision: observedRevision,
        occurred_at: nowIso,
        reason:
          identityResult === "DUPLICATE"
            ? "Duplicate event identity quarantined by UEP ledger without secondary effect"
            : "Submission quarantined pending institutional verification"
      });
      return Object.freeze({
        status: "quarantined",
        authoritative_acceptance: false,
        retry_identity: retryIdentity,
        action: quarantined
      });
    }

    return Object.freeze({
      status: "awaiting_disposition",
      authoritative_acceptance: false,
      retry_identity: retryIdentity,
      action: pending
    });
  }

  async function reconcileDispositionUpdate({
    action_id,
    localScope,
    actor_ref,
    transition_id,
    server_submission_id,
    disposition,
    server_evidence_ref,
    disposition_proof,
    observed_authority_revision,
    occurred_at = new Date().toISOString(),
    reason
  }) {
    const id = requireNonEmptyString(action_id, "action_id");
    const scope = assertLocalActionScope(localScope);
    const subId = requireNonEmptyString(server_submission_id, "server_submission_id");
    const disp = requireNonEmptyString(disposition, "disposition");
    const evidenceRef = requireNonEmptyString(server_evidence_ref, "server_evidence_ref");

    const current = journalService.getAction(id, scope);
    if (!current) {
      throw new Error(`Local action ${id} was not found in scope.`);
    }
    if (current.server_submission_id && current.server_submission_id !== subId) {
      throw new Error(
        `Submission ID mismatch for action ${id}: expected ${current.server_submission_id}, got ${subId}.`
      );
    }

    const verification = await verifyServerDisposition({
      action: current,
      localScope: scope,
      server_submission_id: subId,
      disposition: disp,
      server_evidence_ref: evidenceRef,
      disposition_proof,
      observed_authority_revision
    });

    if (!verification || verification.verified !== true) {
      throw new Error(
        `Server disposition verification failed for action ${id}: ${verification?.reason ?? "unverified disposition evidence"}`
      );
    }

    let targetState;
    if (disp === "ACCEPTED") {
      targetState = LOCAL_ACTION_STATE.ACCEPTED;
    } else if (disp === "REJECTED") {
      targetState = LOCAL_ACTION_STATE.REJECTED;
    } else if (disp === "QUARANTINED") {
      targetState = LOCAL_ACTION_STATE.QUARANTINED;
    } else if (disp === "PENDING") {
      targetState = LOCAL_ACTION_STATE.PENDING;
    } else {
      throw new TypeError(`Unsupported disposition reconciliation target: ${disp}`);
    }

    const updated = journalService.recordVerifiedDispositionOutcome({
      action_id: id,
      localScope: scope,
      actor_ref: actor_ref ?? current.actor_ref,
      transition_id,
      to_state: targetState,
      server_submission_id: subId,
      server_disposition: disp,
      server_evidence_ref: evidenceRef,
      verified_acceptance: disp === "ACCEPTED",
      observed_authority_revision,
      occurred_at,
      reason: reason ?? `Verified institutional disposition updated to ${disp}`
    });

    return Object.freeze({
      status: disp.toLowerCase(),
      authoritative_acceptance: updated.authoritative_acceptance,
      action: updated
    });
  }

  async function synchronizePendingBatch({ localScope, limit = 100, nowIso = new Date().toISOString() } = {}) {
    const scope = assertLocalActionScope(localScope);
    const queue = journalService.getQueuedActions(limit, scope);
    const results = [];
    for (const item of queue) {
      const res = await synchronizeAction(item.action_id, { localScope: scope, nowIso });
      results.push(res);
    }
    return Object.freeze(results);
  }

  return Object.freeze({
    synchronizeAction,
    reconcileDispositionUpdate,
    synchronizePendingBatch
  });
}
