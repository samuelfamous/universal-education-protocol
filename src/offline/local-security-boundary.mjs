import { createHash, randomUUID } from "node:crypto";
import { LOCAL_ACTION_STATE, isTerminalLocalActionState } from "./local-action-lifecycle.mjs";
import { LOCAL_DATA_CLASSIFICATION } from "./local-data-protection.mjs";
import { DEVICE_TRUST_CAPABILITY, assertDeviceTrustCapability } from "./device-trust-manager.mjs";

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireIso(value, fieldName) {
  const text = requireNonEmpty(value, fieldName);
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) {
    throw new TypeError(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return { text, ms };
}

function canonicalPayloadDigest(payload) {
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

/**
 * LocalIntegrityVerifier:
 * Audits scoped journal actions and transition logs for sequence continuity,
 * canonical payload digest integrity, optional AEAD ciphertext validity, and
 * ensures unverifiable/tampered actions are never treated as accepted.
 */
export function createLocalIntegrityVerifier({
  repository,
  localDataProtection = null
}) {
  if (!repository || typeof repository.listActions !== "function" || typeof repository.getTransitionHistory !== "function") {
    throw new TypeError("repository with listActions() and getTransitionHistory() is required.");
  }

  function verifyScopeIntegrity({
    localScope,
    expected_credential_version = null,
    observed_credential_version = null
  }) {
    if (!localScope || typeof localScope !== "object") {
      throw new TypeError("localScope is required.");
    }

    if (
      typeof expected_credential_version === "number" &&
      typeof observed_credential_version === "number" &&
      observed_credential_version < expected_credential_version
    ) {
      return Object.freeze({
        valid: false,
        status: "DATABASE_ROLLBACK_DETECTED",
        reason: `Observed credential_version (${observed_credential_version}) predates expected version (${expected_credential_version}).`,
        anomalies: Object.freeze(["DATABASE_ROLLBACK_DETECTED"])
      });
    }

    let actions;
    try {
      actions = repository.listActions({}, localScope);
    } catch (err) {
      return Object.freeze({
        valid: false,
        status: "CORRUPT_JOURNAL_READ",
        reason: err.message,
        anomalies: Object.freeze([err.message])
      });
    }

    const anomalies = [];
    let previousSequence = 0;

    for (const action of actions) {
      if (
        action.tenant_id !== localScope.tenant_id ||
        action.record_owner_institution_id !== localScope.institution_id ||
        action.device_id !== localScope.device_id
      ) {
        anomalies.push(`Scope violation on action ${action.action_id}`);
      }

      if (!Number.isSafeInteger(action.device_sequence) || action.device_sequence <= previousSequence) {
        anomalies.push(
          `Non-monotonic device_sequence ${action.device_sequence} after ${previousSequence} on action ${action.action_id}`
        );
      }
      previousSequence = action.device_sequence;

      // Verify payload digest if plaintext payload is present
      if (action.payload && typeof action.payload === "object" && !action.payload.__encrypted_envelope) {
        const recomputed = canonicalPayloadDigest(action.payload);
        if (recomputed !== action.payload_digest) {
          anomalies.push(`Payload digest mismatch on action ${action.action_id}`);
        }
      }

      // If payload wraps a LocalDataProtection envelope, verify AEAD decryption
      if (
        localDataProtection &&
        action.payload &&
        typeof action.payload === "object" &&
        action.payload.__encrypted_envelope
      ) {
        try {
          const decryptedJson = localDataProtection.unprotectRecord({
            protectedRecord: action.payload.__encrypted_envelope,
            aadContext: {
              tenant_id: action.tenant_id,
              institution_id: action.record_owner_institution_id,
              device_id: action.device_id,
              action_id: action.action_id,
              event_id: action.event_id,
              payload_digest: action.payload_digest,
              data_classification:
                action.payload.__encrypted_envelope.data_classification ??
                LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD
            }
          });
          const parsed = JSON.parse(decryptedJson);
          if (canonicalPayloadDigest(parsed) !== action.payload_digest) {
            anomalies.push(`Decrypted payload digest mismatch on action ${action.action_id}`);
          }
        } catch (err) {
          anomalies.push(`AEAD decryption or authentication tag verification failed on action ${action.action_id}.`);
        }
      }

      // Authoritative acceptance invariant: ACCEPTED state requires verified server_evidence_ref
      if (
        action.lifecycle_state === LOCAL_ACTION_STATE.ACCEPTED &&
        (!action.authoritative_acceptance || !action.last_server_evidence_ref)
      ) {
        anomalies.push(
          `Unverified acceptance state on action ${action.action_id}: missing authoritative server evidence.`
        );
      }

      const transitions = repository.getTransitionHistory(action.action_id, localScope);
      if (!Array.isArray(transitions) || transitions.length === 0) {
        anomalies.push(`Missing append-only transition history for action ${action.action_id}`);
      } else {
        const lastTransition = transitions[transitions.length - 1];
        if (lastTransition.to_state !== action.lifecycle_state) {
          anomalies.push(
            `Transition history tail (${lastTransition.to_state}) disagrees with journal state (${action.lifecycle_state}) on action ${action.action_id}`
          );
        }
      }
    }

    return Object.freeze({
      valid: anomalies.length === 0,
      status: anomalies.length === 0 ? "INTEGRITY_VERIFIED" : "INTEGRITY_ANOMALY_DETECTED",
      checked_action_count: actions.length,
      anomalies: Object.freeze(anomalies)
    });
  }

  return Object.freeze({
    verifyScopeIntegrity
  });
}

/**
 * LocalRetentionService:
 * Enforces classification-specific offline retention periods, protects unsynced
 * records from premature deletion, retains immutable deletion audit records,
 * and sanitizes shared-device user session caches upon user handoff.
 */
export function createLocalRetentionService({
  retentionMaxAgeMsByClassification = {
    [LOCAL_DATA_CLASSIFICATION.SAFEGUARDING_SENSITIVE]: 4 * 60 * 60 * 1000, // 4 hours
    [LOCAL_DATA_CLASSIFICATION.ATTENDANCE_RECORD]: 7 * 24 * 60 * 60 * 1000, // 7 days
    [LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD]: 14 * 24 * 60 * 60 * 1000, // 14 days
    [LOCAL_DATA_CLASSIFICATION.OPERATIONAL_METADATA]: 30 * 24 * 60 * 60 * 1000 // 30 days
  },
  deviceTrustManager = null,
  nowFn = () => new Date().toISOString()
} = {}) {
  const deletionAuditLog = [];

  function evaluateRecordRetention({
    action,
    data_classification = LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD,
    now_iso = nowFn()
  }) {
    if (!action || typeof action !== "object") {
      throw new TypeError("action is required.");
    }
    const now = requireIso(now_iso, "now_iso");
    const maxAgeMs = retentionMaxAgeMsByClassification[data_classification];
    if (!Number.isFinite(maxAgeMs) || maxAgeMs <= 0) {
      throw new TypeError(`No retention policy configured for classification: ${data_classification}`);
    }

    const referenceIso = action.updated_at ?? action.captured_at ?? action.occurred_at;
    const refTime = requireIso(referenceIso, "action timestamp");
    const ageMs = now.ms - refTime.ms;
    const isSettledTerminal =
      action.lifecycle_state === LOCAL_ACTION_STATE.ACCEPTED ||
      action.lifecycle_state === LOCAL_ACTION_STATE.REJECTED;

    if (ageMs < maxAgeMs) {
      return Object.freeze({
        eligible_for_deletion: false,
        requires_sync_escalation: false,
        reason: "Within offline retention window.",
        age_ms: ageMs,
        max_age_ms: maxAgeMs
      });
    }

    if (!isSettledTerminal) {
      return Object.freeze({
        eligible_for_deletion: false,
        requires_sync_escalation: true,
        reason: `Action ${action.action_id} is in non-terminal state ${action.lifecycle_state}; cannot delete unsynced institutional evidence.`,
        age_ms: ageMs,
        max_age_ms: maxAgeMs
      });
    }

    return Object.freeze({
      eligible_for_deletion: true,
      requires_sync_escalation: false,
      reason: "Settled terminal record exceeded offline retention window.",
      age_ms: ageMs,
      max_age_ms: maxAgeMs
    });
  }

  function executeGovernedPurge({
    localScope,
    actions,
    deleteSettledActionFn,
    actor_ref,
    trustState = null,
    reason = "Scheduled retention enforcement",
    now_iso = nowFn()
  }) {
    const resolvedTrustState = trustState ?? deviceTrustManager?.getStatus?.().trust_state ?? null;
    if (resolvedTrustState !== null) {
      assertDeviceTrustCapability({
        trustState: resolvedTrustState,
        capability: DEVICE_TRUST_CAPABILITY.RETAIN
      });
    }
    if (!localScope || typeof localScope !== "object") {
      throw new TypeError("localScope is required.");
    }
    if (!Array.isArray(actions)) {
      throw new TypeError("actions must be an array.");
    }
    if (typeof deleteSettledActionFn !== "function") {
      throw new TypeError("deleteSettledActionFn must be a function.");
    }
    const actor = requireNonEmpty(actor_ref, "actor_ref");
    const now = requireIso(now_iso, "now_iso");

    const purgedIds = [];
    const retainedUnsyncedIds = [];

    for (const action of actions) {
      const classification =
        action?.payload?.__encrypted_envelope?.data_classification ??
        action?.data_classification ??
        LOCAL_DATA_CLASSIFICATION.EDUCATIONAL_RECORD;

      const decision = evaluateRecordRetention({
        action,
        data_classification: classification,
        now_iso: now.text
      });

      if (decision.eligible_for_deletion) {
        deleteSettledActionFn(action.action_id);
        purgedIds.push(action.action_id);
      } else if (decision.requires_sync_escalation) {
        retainedUnsyncedIds.push(action.action_id);
      }
    }

    const auditEntry = Object.freeze({
      audit_id: `ret-aud-${randomUUID()}`,
      tenant_id: localScope.tenant_id,
      institution_id: localScope.institution_id,
      device_id: localScope.device_id,
      actor_ref: actor,
      reason: requireNonEmpty(reason, "reason"),
      purged_action_ids: Object.freeze(purgedIds),
      retained_unsynced_action_ids: Object.freeze(retainedUnsyncedIds),
      occurred_at: now.text
    });
    deletionAuditLog.push(auditEntry);

    return auditEntry;
  }

  /**
   * Clears transient in-memory session state, draft forms, and decrypted caches
   * when a shared classroom device switches between educators or staff members.
   */
  function clearSharedDeviceSessionContext({
    previous_actor_ref,
    next_actor_ref = null,
    sessionCacheMap = null,
    sensitiveBuffers = [],
    occurred_at = nowFn()
  }) {
    const prevActor = requireNonEmpty(previous_actor_ref, "previous_actor_ref");
    const ts = requireIso(occurred_at, "occurred_at").text;

    if (sessionCacheMap && typeof sessionCacheMap.clear === "function") {
      sessionCacheMap.clear();
    }
    for (const buf of sensitiveBuffers) {
      if (Buffer.isBuffer(buf)) {
        buf.fill(0);
      }
    }

    return Object.freeze({
      cleared: true,
      previous_actor_ref: prevActor,
      next_actor_ref: next_actor_ref ? next_actor_ref.trim() : null,
      occurred_at: ts
    });
  }

  return Object.freeze({
    evaluateRecordRetention,
    executeGovernedPurge,
    clearSharedDeviceSessionContext,
    getDeletionAuditLog: () => Object.freeze([...deletionAuditLog])
  });
}

/**
 * SecureSynchronizationBoundary:
 * Composes DeviceRegistrationService, OfflineAuthoritySnapshotVerifier,
 * child-safeguarding high-impact verification rules, and the UEP offline
 * synchronization service without creating a competing authority system.
 */
export function createSecureSynchronizationBoundary({
  journalService = null,
  deviceTrustManager = null,
  deviceRegistrationService,
  authoritySnapshotVerifier,
  synchronizationService,
  highImpactOperationPrefixes = ["child.handover.", "safeguarding.release."]
}) {
  if (!deviceRegistrationService || typeof deviceRegistrationService.assertDeviceAuthorized !== "function") {
    throw new TypeError("deviceRegistrationService with assertDeviceAuthorized() is required.");
  }
  if (!authoritySnapshotVerifier || typeof authoritySnapshotVerifier.verifySnapshot !== "function") {
    throw new TypeError("authoritySnapshotVerifier with verifySnapshot() is required.");
  }
  if (!synchronizationService || typeof synchronizationService.synchronizeAction !== "function") {
    throw new TypeError("synchronizationService with synchronizeAction() is required.");
  }

  function assertChildSafeguardingControls({ operation_type, safeguarding_verification }) {
    const isHighImpact = highImpactOperationPrefixes.some((prefix) =>
      operation_type.startsWith(prefix)
    );
    if (!isHighImpact) {
      return;
    }

    if (!safeguarding_verification || typeof safeguarding_verification !== "object") {
      throw new Error(
        `High-impact safeguarding operation "${operation_type}" fails closed: missing verified guardian/staff handover evidence.`
      );
    }

    if (
      safeguarding_verification.staff_identity_verified !== true ||
      safeguarding_verification.guardian_authorization_verified !== true ||
      typeof safeguarding_verification.verification_evidence_ref !== "string" ||
      safeguarding_verification.verification_evidence_ref.trim().length === 0
    ) {
      throw new Error(
        `High-impact safeguarding operation "${operation_type}" fails closed: incomplete staff or guardian verification evidence.`
      );
    }
  }

  async function authorizeAndSynchronizeAction({
    action_id,
    localScope,
    expected_credential_version,
    authority_snapshot,
    safeguarding_verification = null,
    trustState = null,
    nowIso = new Date().toISOString()
  }) {
    if (!localScope || typeof localScope !== "object") {
      throw new TypeError("localScope is required.");
    }

    const resolvedTrustState = trustState ?? deviceTrustManager?.getStatus?.().trust_state ?? null;
    if (resolvedTrustState !== null) {
      assertDeviceTrustCapability({
        trustState: resolvedTrustState,
        capability: DEVICE_TRUST_CAPABILITY.SYNC
      });
    }

    const journalRef = journalService ?? synchronizationService.journal ?? synchronizationService.journalService;
    if (!journalRef || typeof journalRef.getAction !== "function") {
      throw new TypeError("synchronizationService must expose a journal with getAction().");
    }
    const action = journalRef.getAction(action_id, localScope);
    if (!action) {
      throw new Error(`Local action ${action_id} not found in scope.`);
    }

    // 1. Verify server-recognized device registration state and credential version
    const registration = deviceRegistrationService.assertDeviceAuthorized({
      tenant_id: localScope.tenant_id,
      institution_id: localScope.institution_id,
      device_id: localScope.device_id,
      expected_credential_version,
      required_operation: action.operation_type,
      allow_restricted: false
    });

    // 2. Verify signed institutional offline authority snapshot + clock rollback + revocation
    const snapshotResult = await authoritySnapshotVerifier.verifySnapshot({
      snapshot: authority_snapshot,
      expected_tenant_id: localScope.tenant_id,
      expected_institution_id: localScope.institution_id,
      expected_device_id: localScope.device_id,
      expected_actor_ref: action.actor_ref,
      required_operation: action.operation_type,
      minimum_authority_revision: action.authority_revision ?? 1
    });

    if (!snapshotResult.verified) {
      throw new Error(
        `Offline authority snapshot verification failed (${snapshotResult.status}): ${snapshotResult.reason}`
      );
    }

    // 3. Enforce high-impact child safeguarding controls where applicable
    assertChildSafeguardingControls({
      operation_type: action.operation_type,
      safeguarding_verification
    });

    // 4. Delegate to UEP synchronization service (which still enforces server authority & disposition verification)
    const syncResult = await synchronizationService.synchronizeAction(action_id, {
      localScope,
      nowIso
    });

    return Object.freeze({
      registration_id: registration.registration_id,
      snapshot_id: snapshotResult.snapshot_id,
      sync_result: syncResult
    });
  }

  return Object.freeze({
    assertChildSafeguardingControls,
    authorizeAndSynchronizeAction
  });
}
