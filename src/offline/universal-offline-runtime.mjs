import { createHash } from "node:crypto";
import { assertLocalActionScope } from "./local-action-journal-repository.mjs";
import { LOCAL_ACTION_STATE } from "./local-action-lifecycle.mjs";
import { DEVICE_TRUST_CAPABILITY, assertDeviceTrustCapability } from "./device-trust-manager.mjs";
import { UNIVERSAL_DOMAIN_CONTRACTS } from "./universal-domain-contracts.mjs";

export const DOMAIN_SYNC_PRIORITY = Object.freeze({
  child_safeguarding: 100,
  institutional_operations: 85,
  assessment: 75,
  attendance: 70,
  teaching_and_curriculum: 60,
  learning_and_curriculum: 55,
  family_communication: 45,
  collaboration: 35
});

export const OFFLINE_UX_STATUS = Object.freeze({
  SAVED_LOCALLY_UNVERIFIED: "SAVED_LOCALLY_UNVERIFIED",
  PENDING_SERVER_DISPOSITION: "PENDING_SERVER_DISPOSITION",
  INSTITUTIONALLY_ACCEPTED: "INSTITUTIONALLY_ACCEPTED",
  ACTION_REQUIRED: "ACTION_REQUIRED"
});

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

export function assertCrossDomainBoundary({
  localScope,
  action,
  expectedDomain = null
}) {
  const scope = assertLocalActionScope(localScope);
  if (!action || typeof action !== "object") {
    throw new TypeError("action is required.");
  }
  if (action.tenant_id !== scope.tenant_id) {
    throw new Error(`Cross-tenant boundary violation: action tenant ${action.tenant_id} != scope tenant ${scope.tenant_id}.`);
  }
  if (action.record_owner_institution_id && action.record_owner_institution_id !== scope.institution_id) {
    throw new Error(`Cross-institution boundary violation: owner ${action.record_owner_institution_id} != scope ${scope.institution_id}.`);
  }
  if (expectedDomain && action.domain !== expectedDomain) {
    throw new Error(`Domain contract mismatch: expected ${expectedDomain}, got ${action.domain}.`);
  }
  return Object.freeze({ verified: true, domain: action.domain, tenant_id: scope.tenant_id, institution_id: scope.institution_id });
}

export function projectOfflineUserExperienceState({
  actions = [],
  connectionProfile = "OFFLINE",
  hasActiveDeviceTrust = true
}) {
  let locallySavedCount = 0;
  let pendingDispositionCount = 0;
  let acceptedCount = 0;
  let actionRequiredCount = 0;

  for (const act of actions) {
    if (act.lifecycle_state === LOCAL_ACTION_STATE.ACCEPTED && act.authoritative_acceptance === true) {
      acceptedCount += 1;
    } else if (
      act.lifecycle_state === LOCAL_ACTION_STATE.REJECTED ||
      act.lifecycle_state === LOCAL_ACTION_STATE.QUARANTINED ||
      act.lifecycle_state === LOCAL_ACTION_STATE.CONFLICTED
    ) {
      actionRequiredCount += 1;
    } else if (
      act.lifecycle_state === LOCAL_ACTION_STATE.SUBMITTED ||
      act.lifecycle_state === LOCAL_ACTION_STATE.PENDING
    ) {
      pendingDispositionCount += 1;
    } else {
      locallySavedCount += 1;
    }
  }

  let primaryStatus = OFFLINE_UX_STATUS.SAVED_LOCALLY_UNVERIFIED;
  if (!hasActiveDeviceTrust || actionRequiredCount > 0) {
    primaryStatus = OFFLINE_UX_STATUS.ACTION_REQUIRED;
  } else if (pendingDispositionCount > 0) {
    primaryStatus = OFFLINE_UX_STATUS.PENDING_SERVER_DISPOSITION;
  } else if (locallySavedCount === 0 && acceptedCount > 0) {
    primaryStatus = OFFLINE_UX_STATUS.INSTITUTIONALLY_ACCEPTED;
  }

  return Object.freeze({
    primary_status: primaryStatus,
    connection_profile: connectionProfile,
    device_trust_active: Boolean(hasActiveDeviceTrust),
    authoritative_acceptance_guaranteed: false,
    counts: Object.freeze({
      saved_locally_unverified: locallySavedCount,
      pending_server_disposition: pendingDispositionCount,
      institutionally_accepted: acceptedCount,
      action_required: actionRequiredCount
    })
  });
}

export function createUniversalOfflineRuntime({
  journalService,
  synchronizationService,
  deviceTrustManager = null,
  deviceRegistrationService = null,
  extraContracts = {}
}) {
  if (!journalService || typeof journalService.captureOfflineAction !== "function") {
    throw new TypeError("journalService with captureOfflineAction() is required.");
  }
  if (!synchronizationService || typeof synchronizationService.synchronizeAction !== "function") {
    throw new TypeError("synchronizationService with synchronizeAction() is required.");
  }

  const contractsByDomain = new Map(Object.entries(UNIVERSAL_DOMAIN_CONTRACTS));
  for (const [domainName, contractObj] of Object.entries(extraContracts ?? {})) {
    if (contractObj && typeof contractObj.buildJournalActionInput === "function") {
      contractsByDomain.set(domainName, contractObj);
    }
  }

  function resolveTrustState() {
    if (!deviceTrustManager || typeof deviceTrustManager.getStatus !== "function") {
      return null;
    }
    return deviceTrustManager.getStatus().trust_state;
  }

  function recordDomainAction(domain, input, { nowMs = Date.now(), queueImmediately = true } = {}) {
    const d = requireNonEmpty(domain, "domain");
    const contract = contractsByDomain.get(d);
    if (!contract) {
      throw new Error(`Unsupported offline domain contract: ${d}`);
    }
    const trustState = resolveTrustState();
    if (trustState !== null) {
      assertDeviceTrustCapability({
        trustState,
        capability: DEVICE_TRUST_CAPABILITY.CAPTURE
      });
    }
    const journalInput = contract.buildJournalActionInput({ ...input, domain: d });
    assertCrossDomainBoundary({
      localScope: {
        tenant_id: journalInput.tenant_id,
        institution_id: journalInput.institution_id,
        device_id: journalInput.device_id
      },
      action: journalInput,
      expectedDomain: d
    });

    const recorded = journalService.captureOfflineAction(
      { ...journalInput, queue_immediately: queueImmediately },
      { nowMs }
    );
    return Object.freeze({
      action: recorded,
      domain: d,
      lifecycle_state: recorded.lifecycle_state,
      authoritative_acceptance: false
    });
  }

  function planCrossDomainSyncBatch({ localScope, dependsOnByActionId = {} }) {
    const scope = assertLocalActionScope(localScope);
    const allActions = journalService.listActions({}, scope);
    const eligible = allActions.filter(
      (a) => a.lifecycle_state === LOCAL_ACTION_STATE.QUEUED || a.lifecycle_state === LOCAL_ACTION_STATE.RETRY_REQUIRED
    );

    const eligibleIds = new Set(eligible.map((a) => a.action_id));
    const ordered = [...eligible].sort((a, b) => {
      const pa = DOMAIN_SYNC_PRIORITY[a.domain] ?? 10;
      const pb = DOMAIN_SYNC_PRIORITY[b.domain] ?? 10;
      if (pb !== pa) return pb - pa;
      return Number(a.device_sequence ?? 0) - Number(b.device_sequence ?? 0);
    });

    const blocked = [];
    const runnable = [];
    const runnableIds = new Set();

    for (const item of ordered) {
      const deps = dependsOnByActionId[item.action_id] ?? [];
      const unmet = deps.filter((depId) => eligibleIds.has(depId) && !runnableIds.has(depId));
      if (unmet.length > 0) {
        blocked.push(Object.freeze({ action_id: item.action_id, domain: item.domain, unmet_dependencies: Object.freeze(unmet) }));
      } else {
        runnable.push(item);
        runnableIds.add(item.action_id);
      }
    }

    return Object.freeze({
      runnable_actions: Object.freeze(runnable),
      blocked_actions: Object.freeze(blocked)
    });
  }

  async function orchestrateCrossDomainSync({
    localScope,
    expectedCredentialVersion = null,
    dependsOnByActionId = {},
    nowIso = new Date().toISOString()
  }) {
    const scope = assertLocalActionScope(localScope);
    const trustState = resolveTrustState();
    if (trustState !== null) {
      assertDeviceTrustCapability({
        trustState,
        capability: DEVICE_TRUST_CAPABILITY.SYNC
      });
    }
    if (deviceRegistrationService && typeof deviceRegistrationService.assertDeviceAuthorized === "function") {
      const reg = deviceRegistrationService.getDeviceRegistration({
        tenant_id: scope.tenant_id,
        device_id: scope.device_id
      });
      if (reg && reg.state !== "UNREGISTERED") {
        deviceRegistrationService.assertDeviceAuthorized({
          tenant_id: scope.tenant_id,
          institution_id: scope.institution_id,
          device_id: scope.device_id,
          expected_credential_version: expectedCredentialVersion ?? reg.credential_version,
          allow_restricted: false
        });
      }
    }

    const plan = planCrossDomainSyncBatch({ localScope: scope, dependsOnByActionId });
    const outcomes = [];
    for (const item of plan.runnable_actions) {
      assertCrossDomainBoundary({ localScope: scope, action: item });
      const res = await synchronizationService.synchronizeAction(item.action_id, { localScope: scope, nowIso });
      outcomes.push(Object.freeze({ action_id: item.action_id, domain: item.domain, result: res }));
    }

    return Object.freeze({
      synchronized_count: outcomes.length,
      blocked_count: plan.blocked_actions.length,
      outcomes: Object.freeze(outcomes),
      blocked: plan.blocked_actions
    });
  }

  function createDeviceContinuityHandoff({
    sourceScope,
    targetDeviceId,
    nextActorRef,
    sessionCacheMap = null,
    issuedAt = new Date().toISOString()
  }) {
    const from = assertLocalActionScope(sourceScope);
    const toDevice = requireNonEmpty(targetDeviceId, "targetDeviceId");
    const nextActor = requireNonEmpty(nextActorRef, "nextActorRef");

    if (sessionCacheMap && typeof sessionCacheMap.clear === "function") {
      sessionCacheMap.clear();
    }

    const handoffToken = createHash("sha256")
      .update(`${from.tenant_id}|${from.institution_id}|${from.device_id}|${toDevice}|${nextActor}|${issuedAt}`)
      .digest("hex");

    return Object.freeze({
      handoff_id: `handoff-${handoffToken.slice(0, 12)}`,
      tenant_id: from.tenant_id,
      institution_id: from.institution_id,
      source_device_id: from.device_id,
      target_device_id: toDevice,
      next_actor_ref: nextActor,
      session_cache_cleared: Boolean(sessionCacheMap && typeof sessionCacheMap.clear === "function"),
      issued_at: issuedAt
    });
  }

  function acceptDeviceContinuityHandoff({ handoff, targetScope }) {
    const to = assertLocalActionScope(targetScope);
    if (!handoff || typeof handoff !== "object") {
      throw new TypeError("handoff record is required.");
    }
    if (handoff.tenant_id !== to.tenant_id || handoff.institution_id !== to.institution_id) {
      throw new Error("Continuity handoff tenant/institution mismatch.");
    }
    if (handoff.target_device_id !== to.device_id) {
      throw new Error(`Continuity handoff targets device ${handoff.target_device_id}, not ${to.device_id}.`);
    }
    return Object.freeze({
      accepted: true,
      handoff_id: handoff.handoff_id,
      tenant_id: to.tenant_id,
      institution_id: to.institution_id,
      device_id: to.device_id,
      actor_ref: handoff.next_actor_ref
    });
  }

  return Object.freeze({
    supportedDomains: () => Object.freeze([...contractsByDomain.keys()]),
    recordDomainAction,
    planCrossDomainSyncBatch,
    orchestrateCrossDomainSync,
    createDeviceContinuityHandoff,
    acceptDeviceContinuityHandoff
  });
}
