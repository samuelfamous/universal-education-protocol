import {
  defineDomainActionContract,
  createContractOfflineWorkflow
} from "./domain-action-contract.mjs";
import {
  evaluateSafeguardingSyncGuard,
  OFFLINE_CONFLICT_CLASSIFICATION
} from "./synchronization-conflict-assurance.mjs";

export const SAFEGUARDING_EVENT_TYPES = Object.freeze([
  "pickup_request_intake",
  "handover_request_intake",
  "welfare_check",
  "custody_alert_note"
]);

const ALLOWED_SG_EVENT_SET = new Set(SAFEGUARDING_EVENT_TYPES);

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

export const childSafeguardingActionContract = defineDomainActionContract({
  contract_name: "child_safeguarding_event_v1",
  domain: "child_safeguarding",
  operation_type: "safeguarding.event.record",
  event_type: "education.safeguarding.event_recorded",
  action_id_prefix: "sgf",
  event_id_prefix: "evt-sgf",
  idempotency_key_prefix: "idem-sgf",
  identity_seed_fields: ["learner_ref", "safeguarding_event_type", "incident_ref"],
  validate_payload(input) {
    const learnerRef = requireNonEmpty(input.learner_ref, "learner_ref");
    const sgType = requireNonEmpty(input.safeguarding_event_type, "safeguarding_event_type");
    const incidentRef = requireNonEmpty(input.incident_ref, "incident_ref");

    if (!ALLOWED_SG_EVENT_SET.has(sgType)) {
      throw new TypeError(
        `Unsupported safeguarding_event_type: ${sgType}. Expected one of: ${SAFEGUARDING_EVENT_TYPES.join(", ")}.`
      );
    }

    return {
      learner_ref: learnerRef,
      safeguarding_event_type: sgType,
      incident_ref: incidentRef,
      authorization_status:
        typeof input.authorization_status === "string" && input.authorization_status.trim().length > 0
          ? input.authorization_status.trim()
          : "PENDING_INSTITUTIONAL_VERIFICATION",
      ...(typeof input.pickup_authorized === "boolean" ? { pickup_authorized: input.pickup_authorized } : {}),
      ...(typeof input.handover_authorized === "boolean" ? { handover_authorized: input.handover_authorized } : {}),
      ...(typeof input.release_decision === "string" && input.release_decision.trim().length > 0
        ? { release_decision: input.release_decision.trim() }
        : {}),
      ...(typeof input.live_authorization_token === "string" && input.live_authorization_token.trim().length > 0
        ? { live_authorization_token: input.live_authorization_token.trim() }
        : {}),
      ...(typeof input.guardian_ref === "string" && input.guardian_ref.trim().length > 0
        ? { guardian_ref: input.guardian_ref.trim() }
        : {}),
      ...(typeof input.notes === "string" && input.notes.trim().length > 0
        ? { notes: input.notes.trim() }
        : {})
    };
  }
});

export function deriveSafeguardingActionIdentity(input) {
  return childSafeguardingActionContract.deriveIdentity(input);
}

export function createChildSafeguardingWorkflow({
  journalService,
  synchronizationService,
  conflictRegistry = null,
  verifyLiveSafeguardingToken = null,
  requireFreshAuthority = true,
  getDeviceTrustState = null
}) {
  const baseWorkflow = createContractOfflineWorkflow({
    contract: childSafeguardingActionContract,
    journalService,
    synchronizationService,
    requireFreshAuthority,
    getDeviceTrustState
  });

  function recordOfflineSafeguardingEvent(input, options = {}) {
    const journalInput = childSafeguardingActionContract.buildJournalActionInput(input);
    const guard = evaluateSafeguardingSyncGuard(journalInput, { verifyLiveSafeguardingToken });
    if (!guard.allowed) {
      if (conflictRegistry && typeof conflictRegistry.recordConflict === "function") {
        conflictRegistry.recordConflict({
          localScope: {
            tenant_id: journalInput.tenant_id,
            institution_id: journalInput.institution_id,
            device_id: journalInput.device_id
          },
          action: {
            ...journalInput,
            lifecycle_state: "QUARANTINED"
          },
          classification: OFFLINE_CONFLICT_CLASSIFICATION.SAFEGUARDING_HOLD,
          reason: guard.reason,
          detected_at: journalInput.captured_at
        });
      }
      throw new Error(guard.reason);
    }

    return baseWorkflow.recordIdempotentOfflineAction(input, options);
  }

  return Object.freeze({
    contract: childSafeguardingActionContract,
    recordOfflineSafeguardingEvent,
    listInstitutionSafeguardingActions: (localScope, filters) =>
      baseWorkflow.listActions(localScope, filters),
    syncSafeguardingAction: baseWorkflow.syncAction,
    syncInstitutionSafeguardingQueue: baseWorkflow.syncPendingBatch,
    reconcileSafeguardingDisposition: baseWorkflow.reconcileDisposition,
    isTerminalState: baseWorkflow.isTerminalState
  });
}

export function verifyClassroomSafeguardingReadiness({
  safeguardingWorkflow,
  sampleIncidentInput,
  conflictRegistry = null
}) {
  let unverifiedBlocked = false;
  let blockReason = null;
  try {
    safeguardingWorkflow.recordOfflineSafeguardingEvent({
      ...sampleIncidentInput,
      pickup_authorized: true,
      authorization_status: "AUTHORIZED"
    });
  } catch (err) {
    unverifiedBlocked = true;
    blockReason = err.message;
  }

  const holdRecorded =
    !conflictRegistry ||
    typeof conflictRegistry.listConflicts !== "function" ||
    conflictRegistry.listConflicts({ tenant_id: sampleIncidentInput.tenant_id, institution_id: sampleIncidentInput.institution_id, device_id: sampleIncidentInput.device_id }).some((c) => c.classification === OFFLINE_CONFLICT_CLASSIFICATION.SAFEGUARDING_HOLD);

  return Object.freeze({
    ready: unverifiedBlocked && holdRecorded,
    unverified_handover_blocked: unverifiedBlocked,
    safeguarding_hold_recorded: holdRecorded,
    block_reason: blockReason
  });
}
