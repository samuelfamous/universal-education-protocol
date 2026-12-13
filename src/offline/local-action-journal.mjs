import { createHash } from "node:crypto";
import { LOCAL_ACTION_STATE } from "./local-action-lifecycle.mjs";
import {
  LOCAL_ACTION_REPOSITORY_RESULT,
  assertLocalActionJournalRepository,
  assertLocalActionScope
} from "./local-action-journal-repository.mjs";

export const LOCAL_ACTION_SCOPE = Object.freeze({
  INSTITUTION: "institution_scoped"
});

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireIso(value, fieldName) {
  const text = requireNonEmpty(value, fieldName);
  if (Number.isNaN(Date.parse(text))) {
    throw new TypeError(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return text;
}

export function computePayloadDigest(payload) {
  const canonical = JSON.stringify(payload, (_, item) => {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      return Object.keys(item)
        .sort()
        .reduce((acc, key) => {
          acc[key] = item[key];
          return acc;
        }, {});
    }
    return item;
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function createLocalActionJournalService({ repository }) {
  const journalRepo = assertLocalActionJournalRepository(repository);

  function captureOfflineAction(input, { nowMs = Date.now() } = {}) {
    if (!isPlainObject(input)) {
      throw new TypeError("Local action input must be an object.");
    }

    const actionId = requireNonEmpty(input.action_id, "action_id");
    const eventId = requireNonEmpty(input.event_id, "event_id");
    const idempotencyKey = requireNonEmpty(input.idempotency_key, "idempotency_key");
    const tenantId = requireNonEmpty(input.tenant_id, "tenant_id");
    const institutionId = requireNonEmpty(
      input.institution_id ?? input.record_owner_institution_id,
      "institution_id"
    );
    const deviceId = requireNonEmpty(input.device_id, "device_id");
    const actorRef = requireNonEmpty(input.actor_ref, "actor_ref");
    const domain = requireNonEmpty(input.domain, "domain");
    const operationType = requireNonEmpty(input.operation_type, "operation_type");
    const eventType = requireNonEmpty(input.event_type ?? operationType, "event_type");

    if (!Number.isSafeInteger(input.device_sequence) || input.device_sequence <= 0) {
      throw new TypeError("device_sequence must be a positive safe integer.");
    }

    const capturedAt = requireIso(input.captured_at ?? input.occurred_at, "captured_at");
    const occurredAt = requireIso(input.occurred_at ?? capturedAt, "occurred_at");

    let authorityRevision = null;
    let authorityExpiresAt = null;
    if (input.authority_revision !== undefined && input.authority_revision !== null) {
      if (!Number.isSafeInteger(input.authority_revision) || input.authority_revision <= 0) {
        throw new TypeError("authority_revision must be a positive safe integer when provided.");
      }
      authorityRevision = input.authority_revision;
    }
    if (input.authority_expires_at !== undefined && input.authority_expires_at !== null) {
      authorityExpiresAt = requireIso(input.authority_expires_at, "authority_expires_at");
      if (Date.parse(authorityExpiresAt) <= nowMs) {
        throw new Error("Offline authority context has expired; local capture rejected.");
      }
    }

    if (!isPlainObject(input.payload)) {
      throw new TypeError("payload must be a plain object.");
    }

    const computedPayloadDigest = computePayloadDigest(input.payload);
    if (typeof input.payload_digest === "string" && input.payload_digest.trim().length > 0) {
      if (input.payload_digest.trim() !== computedPayloadDigest) {
        throw new TypeError("Supplied payload_digest does not match canonical payload SHA-256 digest.");
      }
    }
    const payloadDigest = computedPayloadDigest;

    const correlationId =
      typeof input.correlation_id === "string" && input.correlation_id.trim().length > 0
        ? input.correlation_id.trim()
        : null;
    const causationId =
      typeof input.causation_id === "string" && input.causation_id.trim().length > 0
        ? input.causation_id.trim()
        : null;

    const localScope = assertLocalActionScope({
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId
    });

    const eventEnvelope = Object.freeze({
      event_id: eventId,
      event_type: eventType,
      schema_version: "0.1.0",
      record_scope: "institution_scoped",
      tenant_id: tenantId,
      record_owner_institution_id: institutionId,
      actor_ref: actorRef,
      source_device_ref: deviceId,
      device_sequence: input.device_sequence,
      idempotency_key: idempotencyKey,
      ...(correlationId ? { correlation_id: correlationId } : {}),
      ...(causationId ? { causation_id: causationId } : {}),
      occurred_at: occurredAt,
      recorded_at: capturedAt,
      provenance_metadata: Object.freeze({
        capture_method: "offline",
        device_id: deviceId,
        payload_sha256: payloadDigest
      }),
      integrity_metadata: Object.freeze({
        payload_sha256: payloadDigest,
        verification_status: "pending"
      }),
      payload: structuredClone(input.payload)
    });

    const appendResult = journalRepo.appendAction(
      {
        action_id: actionId,
        action_type: operationType,
        action_schema_version: input.action_schema_version ?? "1.0.0",
        event_id: eventId,
        idempotency_key: idempotencyKey,
        device_sequence: input.device_sequence,
        actor_ref: actorRef,
        domain,
        correlation_id: correlationId,
        causation_id: causationId,
        payload_digest: payloadDigest,
        payload: input.payload,
        event: eventEnvelope,
        authority_revision: authorityRevision,
        authority_expires_at: authorityExpiresAt,
        occurred_at: occurredAt,
        captured_at: capturedAt
      },
      localScope
    );

    if (appendResult.outcome === LOCAL_ACTION_REPOSITORY_RESULT.INTEGRITY_CONFLICT) {
      throw new Error(`Integrity conflict on action_id ${actionId} or event_id ${eventId}.`);
    }
    if (appendResult.outcome === LOCAL_ACTION_REPOSITORY_RESULT.DUPLICATE) {
      throw new Error(`Action ${actionId} is already captured.`);
    }

    if (input.queue_immediately === true) {
      return journalRepo.appendTransition(
        {
          action_id: actionId,
          from_state: LOCAL_ACTION_STATE.CAPTURED,
          to_state: LOCAL_ACTION_STATE.QUEUED,
          actor_ref: actorRef,
          reason: "Queued immediately after durable local capture",
          occurred_at: capturedAt
        },
        localScope
      );
    }

    return appendResult.action;
  }

  function queueAction({ action_id, localScope, actor_ref, transition_id, occurred_at, reason = "Queued for synchronization" }) {
    return journalRepo.appendTransition(
      {
        action_id,
        to_state: LOCAL_ACTION_STATE.QUEUED,
        actor_ref,
        transition_id,
        reason,
        occurred_at
      },
      localScope
    );
  }

  function beginSubmission({ action_id, localScope, actor_ref, transition_id, attempt_message_id, occurred_at, reason = "Attempting delivery" }) {
    return journalRepo.appendTransition(
      {
        action_id,
        to_state: LOCAL_ACTION_STATE.SUBMITTING,
        actor_ref,
        transition_id,
        attempt_message_id,
        reason,
        occurred_at
      },
      localScope
    );
  }

  function recordSubmitted({
    action_id,
    localScope,
    actor_ref,
    transition_id,
    attempt_message_id,
    server_submission_id,
    occurred_at,
    reason = "Received by submission service"
  }) {
    if (typeof journalRepo.applyVerifiedServerTransition !== "function") {
      throw new TypeError("Repository must support applyVerifiedServerTransition.");
    }
    return journalRepo.applyVerifiedServerTransition(
      {
        action_id,
        to_state: LOCAL_ACTION_STATE.SUBMITTED,
        actor_ref,
        transition_id,
        attempt_message_id,
        server_submission_id,
        reason,
        occurred_at
      },
      localScope,
      { verifiedAcceptance: false }
    );
  }

  function recordAwaitingDisposition({
    action_id,
    localScope,
    actor_ref,
    transition_id,
    server_submission_id,
    server_disposition = "PENDING",
    server_evidence_ref,
    observed_authority_revision,
    occurred_at,
    reason = "Awaiting authoritative institutional disposition"
  }) {
    if (typeof journalRepo.applyVerifiedServerTransition !== "function") {
      throw new TypeError("Repository must support applyVerifiedServerTransition.");
    }
    return journalRepo.applyVerifiedServerTransition(
      {
        action_id,
        to_state: LOCAL_ACTION_STATE.PENDING,
        actor_ref,
        transition_id,
        server_submission_id,
        server_disposition,
        server_evidence_ref,
        observed_authority_revision,
        reason,
        occurred_at
      },
      localScope,
      { verifiedAcceptance: false }
    );
  }

  function recordVerifiedDispositionOutcome({
    action_id,
    localScope,
    actor_ref,
    transition_id,
    to_state,
    server_submission_id,
    server_disposition,
    server_evidence_ref,
    verified_acceptance = false,
    observed_authority_revision,
    occurred_at,
    reason
  }) {
    if (typeof journalRepo.applyVerifiedServerTransition !== "function") {
      throw new TypeError("Repository must support applyVerifiedServerTransition.");
    }
    return journalRepo.applyVerifiedServerTransition(
      {
        action_id,
        to_state,
        actor_ref,
        transition_id,
        server_submission_id,
        server_disposition,
        server_evidence_ref,
        observed_authority_revision,
        reason,
        occurred_at
      },
      localScope,
      {
        verifiedAcceptance:
          verified_acceptance === true &&
          to_state === LOCAL_ACTION_STATE.ACCEPTED &&
          server_disposition === "ACCEPTED"
      }
    );
  }

  function markRetryRequired({
    action_id,
    localScope,
    actor_ref,
    transition_id,
    attempt_message_id,
    occurred_at,
    reason = "Unknown or interrupted submission outcome; safe retry required"
  }) {
    return journalRepo.appendTransition(
      {
        action_id,
        to_state: LOCAL_ACTION_STATE.RETRY_REQUIRED,
        actor_ref,
        transition_id,
        attempt_message_id,
        reason,
        occurred_at
      },
      localScope
    );
  }

  function markConflicted({
    action_id,
    localScope,
    actor_ref,
    transition_id,
    server_submission_id,
    server_disposition,
    occurred_at,
    reason = "Integrity conflict detected; requires explicit resolution"
  }) {
    if (typeof journalRepo.applyVerifiedServerTransition !== "function") {
      throw new TypeError("Repository must support applyVerifiedServerTransition.");
    }
    return journalRepo.applyVerifiedServerTransition(
      {
        action_id,
        to_state: LOCAL_ACTION_STATE.CONFLICTED,
        actor_ref,
        transition_id,
        server_submission_id,
        server_disposition,
        reason,
        occurred_at
      },
      localScope,
      { verifiedAcceptance: false }
    );
  }

  return Object.freeze({
    captureOfflineAction,
    queueAction,
    beginSubmission,
    recordSubmitted,
    recordAwaitingDisposition,
    recordVerifiedDispositionOutcome,
    markRetryRequired,
    markConflicted,
    getAction: (actionId, localScope) => journalRepo.getAction(actionId, localScope),
    listActions: (filters, localScope) => journalRepo.listActions(filters, localScope),
    getQueuedActions: (limit, localScope) => journalRepo.getQueuedActions(limit, localScope),
    getTransitionHistory: (actionId, localScope) => journalRepo.getTransitionHistory(actionId, localScope),
    close: journalRepo.close
  });
}
