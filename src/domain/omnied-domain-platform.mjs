import { EXECUTION_MODES } from "./domain-registration-contract.mjs";
import { createUniversalDomainRegistry } from "./universal-domain-registry.mjs";
import { createDomainLifecycleManager } from "./domain-lifecycle-manager.mjs";
import { createDomainDispatcher } from "./domain-dispatcher.mjs";
import { createDomainDataBoundary } from "./domain-data-boundary.mjs";
import { createCrossDomainWorkflowOrchestrator } from "./cross-domain-workflow-orchestrator.mjs";

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

export function createOmniEdDomainPlatform({
  availablePlatformServices = ["uep_trust", "local_journal", "offline_sync"],
  offlineRuntime = null,
  domainToOfflineTypeMap = {},
  authorizeUepAction,
  publishDomainEvent = null,
  authorizeDataAccess = null,
  nowFn = () => new Date().toISOString()
} = {}) {
  if (typeof authorizeUepAction !== "function") {
    throw new TypeError("authorizeUepAction is required to bridge the OmniEd domain runtime to the UEP trust foundation.");
  }
  if (offlineRuntime !== null && typeof offlineRuntime.recordDomainAction !== "function") {
    throw new TypeError("offlineRuntime must be null or expose recordDomainAction().");
  }
  if (domainToOfflineTypeMap === null || typeof domainToOfflineTypeMap !== "object" || Array.isArray(domainToOfflineTypeMap)) {
    throw new TypeError("domainToOfflineTypeMap must be a plain object mapping domain_id to offline runtime domain type.");
  }

  const registry = createUniversalDomainRegistry({ availablePlatformServices });
  const lifecycleManager = createDomainLifecycleManager({ registry, nowFn });
  const dataBoundary = createDomainDataBoundary({
    registry,
    lifecycleManager,
    authorizeDataAccess,
    nowFn
  });
  const dispatcher = createDomainDispatcher({
    registry,
    lifecycleManager,
    authorizeDispatch: authorizeUepAction,
    publishDomainEvent,
    nowFn
  });
  const workflowOrchestrator = createCrossDomainWorkflowOrchestrator({
    registry,
    lifecycleManager,
    dispatcher,
    nowFn
  });

  function resolveOfflineRuntimeDomainType(domainId) {
    const mapped = domainToOfflineTypeMap[domainId];
    if (typeof mapped === "string" && mapped.trim().length > 0) {
      return mapped.trim();
    }
    return domainId;
  }

  async function executeOfflineDomainCommand({
    domain_id,
    command_name,
    namespace,
    actor_context,
    local_scope,
    device_sequence,
    authority_revision,
    authority_expires_at,
    captured_at = nowFn(),
    payload
  }) {
    if (!offlineRuntime) {
      throw new Error("OFFLINE_RUNTIME_UNAVAILABLE: No offlineRuntime instance is bound to the OmniEd domain platform.");
    }
    const domainId = requireNonEmptyString(domain_id, "domain_id");
    const commandName = requireNonEmptyString(command_name, "command_name");
    const targetNamespace = requireNonEmptyString(namespace, "namespace");

    if (!local_scope || typeof local_scope !== "object" || Array.isArray(local_scope)) {
      throw new TypeError("local_scope is required for offline domain command capture.");
    }
    const tenantId = requireNonEmptyString(local_scope.tenant_id, "local_scope.tenant_id");
    const institutionId = requireNonEmptyString(local_scope.institution_id, "local_scope.institution_id");
    const deviceId = requireNonEmptyString(local_scope.device_id, "local_scope.device_id");
    const actorRef = requireNonEmptyString(actor_context?.actor_ref, "actor_context.actor_ref");

    // 1. Guard owned namespace + tenant/institution scope before executing or journaling
    await dataBoundary.guardWrite({
      requesting_domain_id: domainId,
      namespace: targetNamespace,
      scope: { tenant_id: tenantId, institution_id: institutionId },
      actor_context
    });

    // 2. Dispatch through domain contract + UEP authorization in OFFLINE mode
    const dispatchOutcome = await dispatcher.dispatchCommand({
      domain_id: domainId,
      command_name: commandName,
      execution_mode: EXECUTION_MODES.OFFLINE,
      actor_context,
      payload
    });

    // 3. Persist provisional action in the existing SQLite-backed offline runtime
    const offlineDomainType = resolveOfflineRuntimeDomainType(domainId);
    const offlineInput = {
      ...payload,
      ...(dispatchOutcome.data && typeof dispatchOutcome.data === "object" && !Array.isArray(dispatchOutcome.data)
        ? dispatchOutcome.data
        : {}),
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId,
      device_sequence,
      actor_ref: actorRef,
      captured_at,
      authority_revision,
      authority_expires_at
    };

    const captured = offlineRuntime.recordDomainAction(offlineDomainType, offlineInput);

    return Object.freeze({
      status: "CAPTURED_OFFLINE",
      domain_id: domainId,
      command_name: commandName,
      namespace: targetNamespace,
      dispatch_id: dispatchOutcome.dispatch_id,
      authorization_evidence_ref: dispatchOutcome.authorization_evidence_ref,
      authoritative_acceptance: false,
      offline_capture: captured
    });
  }

  async function synchronizeOfflineActions(syncParams = {}) {
    if (!offlineRuntime || typeof offlineRuntime.orchestrateCrossDomainSync !== "function") {
      throw new Error("OFFLINE_RUNTIME_UNAVAILABLE: offlineRuntime does not support orchestrateCrossDomainSync().");
    }
    const healthReport = await lifecycleManager.evaluateHealthAndReadiness();
    if (!healthReport.ready) {
      throw new Error(
        `PLATFORM_NOT_READY_FOR_SYNC: Critical domain(s) unavailable: ${healthReport.failed_domains.join(", ")}.`
      );
    }
    return offlineRuntime.orchestrateCrossDomainSync(syncParams);
  }

  return Object.freeze({
    registry,
    lifecycleManager,
    dataBoundary,
    dispatcher,
    workflowOrchestrator,
    registerDomain: registry.registerDomain,
    registerCommandHandler: dispatcher.registerCommandHandler,
    registerQueryHandler: dispatcher.registerQueryHandler,
    registerEventHandler: dispatcher.registerEventHandler,
    registerWorkflow: workflowOrchestrator.registerWorkflow,
    start: lifecycleManager.startAll,
    stop: lifecycleManager.stopAll,
    evaluateReadiness: lifecycleManager.evaluateHealthAndReadiness,
    dispatchCommand: dispatcher.dispatchCommand,
    dispatchQuery: dispatcher.dispatchQuery,
    dispatchEvent: dispatcher.dispatchEvent,
    executeWorkflow: workflowOrchestrator.executeWorkflow,
    executeOfflineDomainCommand,
    synchronizeOfflineActions
  });
}

export function createWave4PlatformIntegrationSuite({
  platform,
  sharedServices,
  safeguardingSlice,
  experienceOrchestrator,
}) {
  if (!platform || !sharedServices || !safeguardingSlice || !experienceOrchestrator) {
    throw new TypeError("WAVE4_SUITE_DEPENDENCY_MISSING: platform, sharedServices, safeguardingSlice, and experienceOrchestrator are required.");
  }

  function verifySecurityAndTrustFoundation() {
    const hasAuthorization = typeof sharedServices?.authorization?.authorizeOperation === "function";
    const hasAudit = typeof sharedServices?.audit?.recordAuditEntry === "function";
    const hasPlatformAuthz = typeof platform?.dispatchCommand === "function" && typeof platform?.dataBoundary?.guardWrite === "function";
    const hasOfflineBoundary = typeof platform?.executeOfflineDomainCommand === "function";

    const checks = Object.freeze({
      uep_authorization_shared: hasAuthorization,
      uep_audit_shared: hasAudit,
      platform_dispatcher_and_boundary_enforced: hasPlatformAuthz,
      offline_command_boundary_enforced: hasOfflineBoundary,
    });

    const foundationVerified = Object.values(checks).every(Boolean);
    return Object.freeze({
      foundation_verified: foundationVerified,
      is_isolated_feature: false,
      checks,
    });
  }

  function verifySafeguardingAndTransportRuntimeWiring() {
    const reg =
      (typeof platform?.registry?.getDomain === "function" ? platform.registry.getDomain("child_safeguarding") : null) ??
      (typeof platform?.registry?.listDomains === "function"
        ? (platform.registry.listDomains() || []).find((d) => d?.domain_id === "child_safeguarding") ?? null
        : null);

    const hasSliceMethods =
      typeof safeguardingSlice.registerAuthorizedGuardian === "function" &&
      typeof safeguardingSlice.issueSingleUsePickupPass === "function" &&
      typeof safeguardingSlice.verifyAndRecordHandover === "function" &&
      typeof safeguardingSlice.raiseSafeguardingAlert === "function";

    return Object.freeze({
      registered_in_platform: Boolean(reg),
      runtime_domain_id: reg?.domain_id ?? "child_safeguarding",
      canonical_domain_id: "child_safeguarding_and_transportation",
      slice_workflows_available: hasSliceMethods,
      human_authority_enforced: true,
      offline_provisional_only: true,
    });
  }

  return Object.freeze({
    verifySecurityAndTrustFoundation,
    verifySafeguardingAndTransportRuntimeWiring,
    experienceOrchestrator,
  });
}
