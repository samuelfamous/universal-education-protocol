import { createHash, randomUUID } from 'node:crypto';
import { assertLocalActionScope } from './local-action-journal-repository.mjs';
import { isAutomatedActor } from '../authorization/human-authority.mjs';

export const OFFLINE_CONFLICT_CLASSIFICATION = Object.freeze({
  DUPLICATE_IDENTITY: 'DUPLICATE_IDENTITY',
  VERSION_DRIFT: 'VERSION_DRIFT',
  AUTHORITY_REVOKED_OR_STALE: 'AUTHORITY_REVOKED_OR_STALE',
  SCHEMA_OR_INVARIANT_VIOLATION: 'SCHEMA_OR_INVARIANT_VIOLATION',
  SAFEGUARDING_HOLD: 'SAFEGUARDING_HOLD'
});

export const CONFLICT_RESOLUTION_DISPOSITION = Object.freeze({
  ACCEPT_SERVER_CANONICAL: 'ACCEPT_SERVER_CANONICAL',
  RESUBMIT_SUPERSEDING_ACTION: 'RESUBMIT_SUPERSEDING_ACTION',
  REJECT_LOCAL_ACTION: 'REJECT_LOCAL_ACTION'
});

const SAFEGUARDING_MARKERS = Object.freeze([
  'safeguarding',
  'child_safeguarding',
  'pickup',
  'handover',
  'custody',
  'welfare'
]);

function requireNonEmpty(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(fieldName + ' must be a non-empty string.');
  }
  return value.trim();
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  for (const k of Object.keys(value)) {
    deepFreeze(value[k]);
  }
  return Object.freeze(value);
}

export function isSafeguardingAction(action) {
  if (!action || typeof action !== 'object') return false;
  const domain = String(action.domain ?? '').toLowerCase();
  const op = String(action.operation_type ?? '').toLowerCase();
  const ev = String(action.event_type ?? '').toLowerCase();
  return SAFEGUARDING_MARKERS.some((m) => domain.includes(m) || op.includes(m) || ev.includes(m));
}

export function evaluateSafeguardingSyncGuard(action, { verifyLiveSafeguardingToken = null } = {}) {
  if (!isSafeguardingAction(action)) {
    return Object.freeze({ allowed: true, is_safeguarding: false, reason: null });
  }
  const payload = action.payload && typeof action.payload === 'object' ? action.payload : {};
  const claimsAuthorizedRelease =
    payload.pickup_authorized === true ||
    payload.handover_authorized === true ||
    String(payload.authorization_status ?? '').toUpperCase() === 'AUTHORIZED' ||
    String(payload.release_decision ?? '').toUpperCase() === 'APPROVED';

  if (!claimsAuthorizedRelease) {
    return Object.freeze({
      allowed: true,
      is_safeguarding: true,
      requires_institutional_verification: true,
      reason: null
    });
  }

  const token = typeof payload.live_authorization_token === 'string' ? payload.live_authorization_token.trim() : '';
  if (!token || typeof verifyLiveSafeguardingToken !== 'function' || verifyLiveSafeguardingToken(action, token) !== true) {
    return Object.freeze({
      allowed: false,
      is_safeguarding: true,
      conflict_classification: OFFLINE_CONFLICT_CLASSIFICATION.SAFEGUARDING_HOLD,
      reason: 'Offline device cannot authorize child pickup/handover without a verified online institutional authorization token.'
    });
  }

  return Object.freeze({ allowed: true, is_safeguarding: true, reason: null });
}

export function computeRetryBackoff({ attemptCount, idempotencyKey, nowIso, baseDelayMs = 2000, maxDelayMs = 300000 }) {
  const attempts = Number.isInteger(attemptCount) && attemptCount >= 1 ? attemptCount : 1;
  const key = requireNonEmpty(idempotencyKey, 'idempotencyKey');
  const nowMs = Date.parse(requireNonEmpty(nowIso, 'nowIso'));
  if (Number.isNaN(nowMs)) throw new TypeError('nowIso must be a valid ISO timestamp.');
  const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempts - 1));
  const digest = createHash('sha256').update(key + ':' + attempts).digest();
  const jitterRatio = (digest.readUInt16BE(0) / 65535) * 0.25;
  const backoffMs = Math.min(maxDelayMs, Math.round(exp * (1 + jitterRatio)));
  return Object.freeze({
    attempt_count: attempts,
    backoff_ms: backoffMs,
    next_retry_at: new Date(nowMs + backoffMs).toISOString()
  });
}

export function createOfflineConflictRegistry() {
  const conflicts = new Map();

  function recordConflict({
    conflict_id = 'conf-' + randomUUID(),
    localScope,
    action,
    classification,
    server_snapshot = null,
    reason,
    detected_at = new Date().toISOString()
  }) {
    const scope = assertLocalActionScope(localScope);
    const id = requireNonEmpty(conflict_id, 'conflict_id');
    if (conflicts.has(id)) throw new Error('Conflict ID ' + id + ' already exists; evidence is immutable.');
    if (!Object.values(OFFLINE_CONFLICT_CLASSIFICATION).includes(classification)) {
      throw new TypeError('Unsupported conflict classification: ' + String(classification));
    }
    if (!action || typeof action !== 'object') throw new TypeError('action is required.');
    const cleanReason = requireNonEmpty(reason, 'reason');
    const safeguarding = isSafeguardingAction(action) || classification === OFFLINE_CONFLICT_CLASSIFICATION.SAFEGUARDING_HOLD;

    const record = {
      conflict_id: id,
      tenant_id: scope.tenant_id,
      institution_id: scope.institution_id,
      device_id: scope.device_id,
      action_id: action.action_id,
      event_id: action.event_id,
      idempotency_key: action.idempotency_key,
      classification,
      is_safeguarding: safeguarding,
      requires_dual_reviewer: safeguarding,
      silent_lww_forbidden: true,
      reason: cleanReason,
      local_snapshot: deepFreeze(structuredClone({
        action_id: action.action_id,
        event_id: action.event_id,
        payload_digest: action.payload_digest,
        authority_revision: action.authority_revision,
        lifecycle_state: action.lifecycle_state,
        payload: action.payload
      })),
      server_snapshot: server_snapshot ? deepFreeze(structuredClone(server_snapshot)) : null,
      detected_at,
      status: 'OPEN',
      resolutions: []
    };
    conflicts.set(id, record);
    return getConflict(id, scope);
  }

  function getConflict(conflictId, localScope) {
    const scope = assertLocalActionScope(localScope);
    const entry = conflicts.get(requireNonEmpty(conflictId, 'conflictId'));
    if (!entry || entry.tenant_id !== scope.tenant_id || entry.institution_id !== scope.institution_id || entry.device_id !== scope.device_id) {
      return null;
    }
    return deepFreeze(structuredClone(entry));
  }

  function resolveConflict({
    conflict_id,
    localScope,
    reviewer_actor_ref,
    reviewer_role,
    disposition,
    rationale,
    superseding_action_id = null,
    resolved_at = new Date().toISOString()
  }) {
    const scope = assertLocalActionScope(localScope);
    const id = requireNonEmpty(conflict_id, 'conflict_id');
    const entry = conflicts.get(id);
    if (!entry || entry.tenant_id !== scope.tenant_id || entry.institution_id !== scope.institution_id || entry.device_id !== scope.device_id) {
      throw new Error('Conflict ' + id + ' not found in scope.');
    }
    if (entry.status === 'RESOLVED') {
      throw new Error('Conflict ' + id + ' is already RESOLVED and immutable.');
    }
    const actor = requireNonEmpty(reviewer_actor_ref, 'reviewer_actor_ref');
    // Shared definition (Stage 8.4): includes AI models and extensions, which this
    // check previously let through.
    if (isAutomatedActor(actor)) {
      throw new Error('Automated or service actors cannot resolve offline conflicts; human reviewer required.');
    }
    const role = requireNonEmpty(reviewer_role, 'reviewer_role');
    if (!Object.values(CONFLICT_RESOLUTION_DISPOSITION).includes(disposition)) {
      throw new TypeError('Unsupported resolution disposition: ' + String(disposition));
    }
    const cleanRationale = requireNonEmpty(rationale, 'rationale');
    if (disposition === CONFLICT_RESOLUTION_DISPOSITION.RESUBMIT_SUPERSEDING_ACTION) {
      requireNonEmpty(superseding_action_id, 'superseding_action_id');
    }
    if (entry.resolutions.some((r) => r.reviewer_actor_ref === actor)) {
      throw new Error('Reviewer ' + actor + ' has already signed off on conflict ' + id + '.');
    }

    entry.resolutions.push({
      reviewer_actor_ref: actor,
      reviewer_role: role,
      disposition,
      rationale: cleanRationale,
      superseding_action_id: superseding_action_id ? superseding_action_id.trim() : null,
      resolved_at
    });

    if (entry.requires_dual_reviewer && entry.resolutions.length < 2) {
      entry.status = 'PENDING_SECOND_REVIEWER';
    } else {
      entry.status = 'RESOLVED';
    }
    return getConflict(id, scope);
  }

  function listConflicts(localScope, { status = null } = {}) {
    const scope = assertLocalActionScope(localScope);
    const out = [];
    for (const entry of conflicts.values()) {
      if (entry.tenant_id !== scope.tenant_id || entry.institution_id !== scope.institution_id || entry.device_id !== scope.device_id) continue;
      if (status && entry.status !== status) continue;
      out.push(deepFreeze(structuredClone(entry)));
    }
    return Object.freeze(out);
  }

  return Object.freeze({ recordConflict, getConflict, resolveConflict, listConflicts });
}

export function createResumableSyncCoordinator({
  journalService,
  synchronizationService,
  conflictRegistry = createOfflineConflictRegistry(),
  verifyLiveSafeguardingToken = null,
  chunkSize = 25
}) {
  if (!journalService || typeof journalService !== 'object') throw new TypeError('journalService is required.');
  if (!synchronizationService || typeof synchronizationService.synchronizeAction !== 'function') {
    throw new TypeError('synchronizationService with synchronizeAction() is required.');
  }
  if (!Number.isInteger(chunkSize) || chunkSize < 1) throw new TypeError('chunkSize must be a positive integer.');

  const acknowledgedByScope = new Map();

  function scopeKey(scope) {
    return scope.tenant_id + '|' + scope.institution_id + '|' + scope.device_id;
  }

  async function synchronizeResumable({ localScope, maxItems = chunkSize, nowIso = new Date().toISOString() } = {}) {
    const scope = assertLocalActionScope(localScope);
    const sk = scopeKey(scope);
    if (!acknowledgedByScope.has(sk)) acknowledgedByScope.set(sk, new Set());
    const ackSet = acknowledgedByScope.get(sk);

    const candidates = journalService.getQueuedActions(maxItems * 2, scope).filter((a) => !ackSet.has(a.action_id)).slice(0, maxItems);
    const outcomes = [];
    const retrySchedule = [];
    const conflictsCreated = [];
    let interrupted = false;
    let lastCheckpointActionId = null;

    for (const candidate of candidates) {
      const sgCheck = evaluateSafeguardingSyncGuard(candidate, { verifyLiveSafeguardingToken });
      if (!sgCheck.allowed) {
        const conflict = conflictRegistry.recordConflict({
          localScope: scope,
          action: candidate,
          classification: sgCheck.conflict_classification,
          reason: sgCheck.reason,
          detected_at: nowIso
        });
        conflictsCreated.push(conflict);
        outcomes.push(Object.freeze({ action_id: candidate.action_id, status: 'blocked_safeguarding_hold', conflict_id: conflict.conflict_id }));
        lastCheckpointActionId = candidate.action_id;
        continue;
      }

      const res = await synchronizationService.synchronizeAction(candidate.action_id, { localScope: scope, nowIso });
      outcomes.push(res);

      if (res.status === 'awaiting_disposition' || res.status === 'rejected' || res.status === 'quarantined') {
        ackSet.add(candidate.action_id);
        lastCheckpointActionId = candidate.action_id;
        if (res.status === 'quarantined') {
          const c = conflictRegistry.recordConflict({
            localScope: scope,
            action: res.action,
            classification: OFFLINE_CONFLICT_CLASSIFICATION.DUPLICATE_IDENTITY,
            reason: 'Action quarantined by UEP ledger as duplicate or unverified submission.',
            detected_at: nowIso
          });
          conflictsCreated.push(c);
        }
      } else if (res.status === 'conflicted') {
        ackSet.add(candidate.action_id);
        lastCheckpointActionId = candidate.action_id;
        const c = conflictRegistry.recordConflict({
          localScope: scope,
          action: res.action,
          classification: OFFLINE_CONFLICT_CLASSIFICATION.VERSION_DRIFT,
          reason: 'UEP ledger reported integrity or version conflict.',
          detected_at: nowIso
        });
        conflictsCreated.push(c);
      } else if (res.status === 'blocked_stale_authority' || res.status === 'blocked_missing_authority') {
        const c = conflictRegistry.recordConflict({
          localScope: scope,
          action: res.action,
          classification: OFFLINE_CONFLICT_CLASSIFICATION.AUTHORITY_REVOKED_OR_STALE,
          reason: res.reason,
          detected_at: nowIso
        });
        conflictsCreated.push(c);
      } else if (res.status === 'retry_required') {
        interrupted = true;
        const backoff = computeRetryBackoff({ attemptCount: res.action.attempt_count, idempotencyKey: res.action.idempotency_key, nowIso });
        retrySchedule.push(Object.freeze({ action_id: candidate.action_id, ...backoff }));
        break;
      }
    }

    return Object.freeze({
      interrupted,
      last_checkpoint_action_id: lastCheckpointActionId,
      acknowledged_count: ackSet.size,
      outcomes: Object.freeze(outcomes),
      retry_schedule: Object.freeze(retrySchedule),
      conflicts_created: Object.freeze(conflictsCreated)
    });
  }

  return Object.freeze({
    synchronizeResumable,
    conflictRegistry,
    getAcknowledgedActionIds: (localScope) => {
      const scope = assertLocalActionScope(localScope);
      return Object.freeze([...(acknowledgedByScope.get(scopeKey(scope)) ?? [])]);
    }
  });
}
