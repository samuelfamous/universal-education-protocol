import { createHash } from "node:crypto";
import { computePayloadDigest } from "./local-action-journal.mjs";
import { assertLocalActionScope } from "./local-action-journal-repository.mjs";
import { LOCAL_ACTION_STATE, isTerminalLocalActionState } from "./local-action-lifecycle.mjs";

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

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Defines a reusable domain-action contract for offline OmniEd workflows.
 *
 * Encapsulates domain/operation metadata, deterministic identity derivation,
 * payload normalization/validation, and canonical digest generation so individual
 * domain workflows do not re-implement journal plumbing.
 */
export function defineDomainActionContract({
  contract_name,
  domain,
  operation_type,
  event_type,
  action_id_prefix,
  event_id_prefix,
  idempotency_key_prefix,
  identity_seed_fields = [],
  validate_payload
}) {
  const contractName = requireNonEmpty(contract_name, "contract_name");
  const domainName = requireNonEmpty(domain, "domain");
  const operationType = requireNonEmpty(operation_type, "operation_type");
  const eventType = requireNonEmpty(event_type, "event_type");
  const actionPrefix = requireNonEmpty(action_id_prefix, "action_id_prefix");
  const eventPrefix = requireNonEmpty(event_id_prefix, "event_id_prefix");
  const idemPrefix = requireNonEmpty(idempotency_key_prefix, "idempotency_key_prefix");

  if (!Array.isArray(identity_seed_fields)) {
    throw new TypeError("identity_seed_fields must be an array of field names.");
  }
  const seedFields = Object.freeze(
    identity_seed_fields.map((field) => requireNonEmpty(field, "identity_seed_fields item"))
  );

  if (typeof validate_payload !== "function") {
    throw new TypeError("validate_payload must be a function.");
  }

  function deriveIdentity(input) {
    if (!isPlainObject(input)) {
      throw new TypeError("Action input must be a plain object.");
    }

    const tenantId = requireNonEmpty(input.tenant_id, "tenant_id");
    const institutionId = requireNonEmpty(input.institution_id, "institution_id");
    const deviceId = requireNonEmpty(input.device_id, "device_id");

    if (!Number.isSafeInteger(input.device_sequence) || input.device_sequence <= 0) {
      throw new TypeError("device_sequence must be a positive safe integer.");
    }

    const extraSeedValues = seedFields.map((field) =>
      requireNonEmpty(String(input[field] ?? ""), field)
    );

    const seed = [
      tenantId,
      institutionId,
      deviceId,
      String(input.device_sequence),
      ...extraSeedValues
    ].join("|");

    const digest = createHash("sha256").update(seed).digest("hex").slice(0, 24);

    return Object.freeze({
      action_id: `${actionPrefix}-${digest}`,
      event_id: `${eventPrefix}-${digest}`,
      idempotency_key: `${idemPrefix}-${tenantId}-${institutionId}-${deviceId}-${input.device_sequence}`
    });
  }

  function buildJournalActionInput(input) {
    if (!isPlainObject(input)) {
      throw new TypeError("Action input must be a plain object.");
    }

    const tenantId = requireNonEmpty(input.tenant_id, "tenant_id");
    const institutionId = requireNonEmpty(input.institution_id, "institution_id");
    const deviceId = requireNonEmpty(input.device_id, "device_id");
    const actorRef = requireNonEmpty(input.actor_ref, "actor_ref");
    const capturedAt = requireIso(input.captured_at, "captured_at");
    const occurredAt = requireIso(input.occurred_at ?? input.captured_at, "occurred_at");

    assertLocalActionScope({
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId
    });

    const normalizedPayload = validate_payload(input);
    if (!isPlainObject(normalizedPayload)) {
      throw new TypeError("validate_payload must return a non-null plain object.");
    }

    const payload = Object.freeze(structuredClone(normalizedPayload));
    const payloadDigest = computePayloadDigest(payload);
    const ids = deriveIdentity(input);

    return Object.freeze({
      action_id: ids.action_id,
      event_id: ids.event_id,
      idempotency_key: ids.idempotency_key,
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId,
      device_sequence: input.device_sequence,
      actor_ref: actorRef,
      domain: domainName,
      operation_type: operationType,
      event_type: eventType,
      ...(typeof input.correlation_id === "string" && input.correlation_id.trim().length > 0
        ? { correlation_id: input.correlation_id.trim() }
        : {}),
      ...(typeof input.causation_id === "string" && input.causation_id.trim().length > 0
        ? { causation_id: input.causation_id.trim() }
        : {}),
      captured_at: capturedAt,
      occurred_at: occurredAt,
      authority_revision: input.authority_revision ?? null,
      authority_expires_at: input.authority_expires_at ?? null,
      payload_digest: payloadDigest,
      payload
    });
  }

  return Object.freeze({
    contract_name: contractName,
    domain: domainName,
    operation_type: operationType,
    event_type: eventType,
    identity_seed_fields: seedFields,
    deriveIdentity,
    buildJournalActionInput
  });
}

/**
 * Builds a workflow client bound to a domain-action contract, journalService,
 * and synchronizationService.
 */
export function createContractOfflineWorkflow({
  contract,
  journalService,
  synchronizationService,
  requireFreshAuthority = false,
  getDeviceTrustState = null
}) {
  if (!contract || typeof contract.buildJournalActionInput !== "function") {
    throw new TypeError("A valid domain action contract is required.");
  }
  if (!journalService || typeof journalService.captureOfflineAction !== "function") {
    throw new TypeError("A valid journalService is required.");
  }
  if (!synchronizationService || typeof synchronizationService.synchronizeAction !== "function") {
    throw new TypeError("A valid synchronizationService is required.");
  }

  function assertCapturePreconditions(journalInput, nowMs) {
    if (typeof getDeviceTrustState === "function") {
      const trustState = getDeviceTrustState();
      if (trustState !== "ACTIVE") {
        throw new Error(`Device trust state ${String(trustState)} blocks offline domain action capture.`);
      }
    }
    if (requireFreshAuthority) {
      if (
        typeof journalInput.authority_revision !== "number" ||
        !Number.isSafeInteger(journalInput.authority_revision) ||
        journalInput.authority_revision < 1
      ) {
        throw new Error("Offline capture requires a valid institutional authority_revision.");
      }
      if (typeof journalInput.authority_expires_at !== "string" || Number.isNaN(Date.parse(journalInput.authority_expires_at))) {
        throw new Error("Offline capture requires a valid authority_expires_at timestamp.");
      }
      if (Date.parse(journalInput.authority_expires_at) <= nowMs) {
        throw new Error("Offline institutional authority snapshot has expired; capture blocked.");
      }
    }
  }

  function recordOfflineAction(input, { nowMs = Date.now(), queueImmediately = true } = {}) {
    const journalInput = contract.buildJournalActionInput(input);
    assertCapturePreconditions(journalInput, nowMs);
    const recorded = journalService.captureOfflineAction(
      {
        ...journalInput,
        queue_immediately: queueImmediately
      },
      { nowMs }
    );

    return Object.freeze({
      action: recorded,
      authoritative_acceptance: recorded.authoritative_acceptance,
      lifecycle_state: recorded.lifecycle_state
    });
  }

  function recordIdempotentOfflineAction(input, { nowMs = Date.now(), queueImmediately = true } = {}) {
    const journalInput = contract.buildJournalActionInput(input);
    const scope = {
      tenant_id: journalInput.tenant_id,
      institution_id: journalInput.institution_id,
      device_id: journalInput.device_id
    };
    const existing = journalService.getAction(journalInput.action_id, scope);
    if (existing) {
      if (existing.payload_digest !== journalInput.payload_digest) {
        throw new Error(`Integrity conflict: action ${journalInput.action_id} already captured with a different payload digest.`);
      }
      return Object.freeze({
        action: existing,
        authoritative_acceptance: existing.authoritative_acceptance,
        lifecycle_state: existing.lifecycle_state,
        deduplicated: true
      });
    }
    const created = recordOfflineAction(input, { nowMs, queueImmediately });
    return Object.freeze({
      ...created,
      deduplicated: false
    });
  }

  function listActions(localScope, extraFilters = {}) {
    const scope = assertLocalActionScope(localScope);
    return journalService.listActions(
      {
        ...(isPlainObject(extraFilters) ? extraFilters : {}),
        action_type: contract.operation_type
      },
      scope
    );
  }

  async function syncAction(actionId, { localScope, nowIso } = {}) {
    return synchronizationService.synchronizeAction(actionId, { localScope, nowIso });
  }

  async function syncPendingBatch({ localScope, limit, nowIso } = {}) {
    return synchronizationService.synchronizePendingBatch({
      localScope,
      limit,
      nowIso
    });
  }

  async function reconcileDisposition(params) {
    if (typeof synchronizationService.reconcileDispositionUpdate !== "function") {
      throw new TypeError("synchronizationService must expose reconcileDispositionUpdate.");
    }
    return synchronizationService.reconcileDispositionUpdate(params);
  }

  return Object.freeze({
    contract,
    recordOfflineAction,
    recordIdempotentOfflineAction,
    listActions,
    syncAction,
    syncPendingBatch,
    reconcileDisposition,
    isTerminalState: (state) =>
      state === LOCAL_ACTION_STATE.ACCEPTED ||
      state === LOCAL_ACTION_STATE.REJECTED ||
      state === LOCAL_ACTION_STATE.CONFLICTED ||
      isTerminalLocalActionState(state)
  });
}
