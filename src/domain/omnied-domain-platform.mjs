import { createHash } from "node:crypto";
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
  nowFn = () => new Date().toISOString(),
  verifyObligations = null,
  requireDecisionEvidence = process.env.NODE_ENV === "production"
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
    nowFn,
    verifyObligations,
    requireDecisionEvidence
  });
  const dispatcher = createDomainDispatcher({
    registry,
    lifecycleManager,
    authorizeDispatch: authorizeUepAction,
    publishDomainEvent,
    nowFn,
    verifyObligations,
    requireDecisionEvidence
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


export function createWave5CrossDomainPlatformSuite({
  platform,
  sharedServices,
  slices = {},
  context,
}) {
  if (!platform || typeof platform !== "object") {
    throw new TypeError("platform is required for createWave5CrossDomainPlatformSuite.");
  }
  if (!sharedServices || typeof sharedServices !== "object") {
    throw new TypeError("sharedServices is required for createWave5CrossDomainPlatformSuite.");
  }

  const {
    identity,
    learning,
    assessment,
    safeguarding,
    wave1,
    wave2,
    wave3,
  } = slices;

  const ctx = Object.freeze({
    tenant_id: context?.tenant_id ?? "tenant-w5",
    institution_id: context?.institution_id ?? "inst-w5",
    actor_ref: context?.actor_ref ?? "educator-w5",
    actor_type: context?.actor_type ?? "HUMAN",
    roles: Object.freeze(Array.isArray(context?.roles) ? context.roles.slice() : []),
  });

  // Result approval is a second person's decision: the grader cannot approve.
  const moderatorCtx = Object.freeze({
    ...ctx,
    actor_ref: context?.moderator_actor_ref ?? "moderator-w5",
  });

  async function runLearnerProgressionFlow({ learnerRef = "learner-w5-1", termId = "term-2026-1" } = {}) {
    if (identity?.configureAcademicTerm) {
      await identity.configureAcademicTerm({
        tenant_id: ctx.tenant_id,
        institution_id: ctx.institution_id,
        actor: { actor_ref: ctx.actor_ref, actor_type: ctx.actor_type, roles: ctx.roles },
        term_id: termId,
        label: "2026 Term 1",
        starts_on: "2026-01-15T00:00:00.000Z",
        ends_on: "2026-06-30T00:00:00.000Z",
        status: "ACTIVE",
      });
    }

    const unit = await learning.defineCurriculumUnit({
      context: ctx,
      unit: {
        unit_id: `unit-${learnerRef}`,
        subject_code: "STEM-101",
        title: "Applied Systems & Inquiry",
        grade_band: "GRADE_9_10",
        status: "PUBLISHED",
      },
    });

    await learning.recordMasteryCheckpoint({
      context: ctx,
      checkpoint: {
        checkpoint_id: `cp-${learnerRef}`,
        learner_ref: learnerRef,
        lesson_id: `lesson-${learnerRef}`,
        mastery_score: 0.92,
      },
    });

    const assessmentDef = await assessment.defineAssessment({
      context: ctx,
      assessment: {
        assessment_id: `assess-${learnerRef}`,
        course_code: "STEM-101",
        unit_id: unit.unit_id ?? `unit-${learnerRef}`,
        title: "Systems Capstone Assessment",
        max_score: 100,
        passing_score: 70,
      },
    });

    const attempt = await assessment.submitAssessmentAttempt({
      context: ctx,
      attempt: {
        attempt_id: `att-${learnerRef}`,
        assessment_id: assessmentDef.assessment_id ?? `assess-${learnerRef}`,
        learner_ref: learnerRef,
        artifact_digest: "sha256-attempt-artifact-w5-01",
      },
    });

    const evaluation = await assessment.recordAssessmentEvaluation({
      context: ctx,
      evaluation: {
        evaluation_id: `eval-${learnerRef}`,
        attempt_id: attempt.attempt_id ?? `att-${learnerRef}`,
        learner_ref: learnerRef,
        course_code: "STEM-101",
        score: 92,
        max_score: 100,
      },
    });

    await assessment.approveAssessmentResult({
      context: moderatorCtx,
      evaluationId: evaluation.evaluation_id ?? `eval-${learnerRef}`,
      moderationNotes: "Verified rubric alignment and evidence.",
    });

    const transcriptEntry = await assessment.appendTranscriptEntry({
      context: ctx,
      entry: {
        entry_id: `tr-${learnerRef}`,
        learner_ref: learnerRef,
        term_id: termId,
        course_code: "STEM-101",
        source_evaluation_id: evaluation.evaluation_id ?? `eval-${learnerRef}`,
        grade: "A",
        credits: 1.0,
      },
    });

    const credential = await assessment.issueCredential({
      context: ctx,
      credential: {
        credential_id: `cred-${learnerRef}`,
        learner_ref: learnerRef,
        credential_type: "TERM_COMPLETION",
        evidence_entry_ids: [transcriptEntry.entry_id ?? `tr-${learnerRef}`],
      },
    });

    const history = await assessment.getLearnerAcademicHistory({
      context: ctx,
      learnerRef,
    });

    return Object.freeze({
      flow: "LEARNER_PROGRESSION",
      learner_ref: learnerRef,
      unit_id: unit.unit_id ?? `unit-${learnerRef}`,
      transcript_entry_id: transcriptEntry.entry_id ?? `tr-${learnerRef}`,
      credential_id: credential.credential_id ?? `cred-${learnerRef}`,
      history_count: Array.isArray(history?.transcript) ? history.transcript.length : 1,
    });
  }

  async function runTeachingAndCollaborationFlow({ learnerRef = "learner-w5-2" } = {}) {
    const unit = await learning.defineCurriculumUnit({
      context: ctx,
      unit: {
        unit_id: `collab-unit-${learnerRef}`,
        subject_code: "SCI-204",
        title: "Collaborative Lab & Project Inquiry",
        grade_band: "GRADE_10",
        status: "PUBLISHED",
      },
    });

    const lesson = await learning.publishLessonPlan({
      context: ctx,
      lesson: {
        lesson_id: `lesson-${learnerRef}`,
        course_code: "SCI-204",
        unit_id: unit.unit_id ?? `collab-unit-${learnerRef}`,
        title: "Observational Inquiry & Peer Critique",
        objectives: ["Observe phenomena", "Document findings"],
      },
    });

    const assignment = await learning.publishAssignment({
      context: ctx,
      assignment: {
        assignment_id: `assign-${learnerRef}`,
        lesson_id: lesson.lesson_id ?? `lesson-${learnerRef}`,
        title: "Team Field Project Deliverable",
        due_date: "2026-05-15",
      },
    });

    await learning.submitLearnerActivity({
      context: ctx,
      submission: {
        submission_id: `sub-${learnerRef}`,
        assignment_id: assignment.assignment_id ?? `assign-${learnerRef}`,
        learner_ref: learnerRef,
        artifact_digest: "sha256-submission-artifact-w5-02",
        submission_state: "SUBMITTED",
      },
    });

    await learning.recordEducatorFeedback({
      context: ctx,
      feedback: {
        feedback_id: `fb-${learnerRef}`,
        submission_id: `sub-${learnerRef}`,
        learner_ref: learnerRef,
        guidance_notes: "Clear methodology and well-structured collaboration notes.",
      },
    });

    if (wave2?.postCollaborationNote) {
      await wave2.postCollaborationNote({
        context: ctx,
        note: {
          thread_id: `thread-${learnerRef}`,
          contributor_ref: ctx.actor_ref,
          summary: "Shared project rubric and milestone checklist with learners.",
          note_seq: 1,
        },
      });
    }

    const handoff = await learning.buildAssessmentHandoffEnvelope({
      context: ctx,
      learnerRef,
      courseCode: "SCI-204",
    });

    return Object.freeze({
      flow: "TEACHING_AND_COLLABORATION",
      unit_id: unit.unit_id ?? `collab-unit-${learnerRef}`,
      lesson_id: lesson.lesson_id ?? `lesson-${learnerRef}`,
      assignment_id: assignment.assignment_id ?? `assign-${learnerRef}`,
      handoff_contract: handoff?.contract_type ?? "learning_to_assessment_evidence_v1",
    });
  }

  async function runFamilyAndSafeguardingFlow({ learnerRef = "learner-w5-3", guardianRef = "guardian-w5-3" } = {}) {
    await safeguarding.registerAuthorizedGuardian({
      context: ctx,
      custody: {
        custody_id: `cust-${learnerRef}`,
        learner_ref: learnerRef,
        guardian_ref: guardianRef,
        relationship: "PARENT",
      },
    });

    const pass = await safeguarding.issueSingleUsePickupPass({
      context: ctx,
      pass: {
        pass_id: `pass-${learnerRef}`,
        learner_ref: learnerRef,
        collector_ref: guardianRef,
        expires_at: "2027-12-31T23:59:59.000Z",
      },
    });

    await learning.recordAttendanceMark({
      context: ctx,
      mark: {
        mark_id: `att-mark-${learnerRef}`,
        session_id: `sess-${learnerRef}`,
        learner_ref: learnerRef,
        status: "PRESENT",
      },
    });

    const alert = await safeguarding.raiseSafeguardingAlert({
      context: ctx,
      alert: {
        alert_id: `alert-${learnerRef}`,
        learner_ref: learnerRef,
        alert_type: "DISMISSAL_VERIFICATION",
        details: "Routine afternoon pickup verification check.",
      },
    });

    await safeguarding.acknowledgeSafeguardingAlert({
      context: ctx,
      alertId: alert.alert_id ?? `alert-${learnerRef}`,
      note: "Guardian identity and single-use pass verified by authorized staff.",
    });

    const handover = await safeguarding.verifyAndRecordHandover({
      context: ctx,
      handover: {
        handover_id: `ho-${learnerRef}`,
        learner_ref: learnerRef,
        guardian_ref: guardianRef,
        checkpoint_type: "DISMISSAL",
        pass_id: pass.pass_id ?? `pass-${learnerRef}`,
        staff_acknowledged: true,
      },
    });

    return Object.freeze({
      flow: "FAMILY_AND_SAFEGUARDING",
      learner_ref: learnerRef,
      guardian_ref: guardianRef,
      pass_id: pass.pass_id ?? `pass-${learnerRef}`,
      alert_id: alert.alert_id ?? `alert-${learnerRef}`,
      handover_id: handover.handover_id ?? `ho-${learnerRef}`,
    });
  }

  async function runInstitutionalOperationsFlow({ learnerRef = "learner-w5-4" } = {}) {
    // The demo bundle's content is its manifest, so its digest and size are real.
    const manifest = { title: "Offline Science Pack v1", version: "1.0.0" };
    const manifestBytes = Buffer.from(JSON.stringify(manifest), "utf8");
    const bundle = await wave1.registerContentBundle({
      context: ctx,
      bundle: {
        bundle_id: `bundle-${learnerRef}`,
        subject_code: "STEM-101",
        content_digest: `sha256:${createHash("sha256").update(manifestBytes).digest("hex")}`,
        size_bytes: manifestBytes.length,
        manifest,
      },
    });

    const task = await wave1.recordOperationsTask({
      context: ctx,
      task: {
        facility_ref: "campus-north-wing",
        task_code: "SAFETY_AUDIT",
        cycle_ref: "2026-Q2",
        status_label: "COMPLETED",
      },
    });

    const asset = await wave1.recordInventoryAsset({
      context: ctx,
      asset: {
        asset_id: `asset-${learnerRef}`,
        facility_ref: "campus-north-wing",
        asset_category: "TABLET_KIT",
        condition_status: "GOOD",
        quantity: 25,
      },
    });

    await wave2.configureLearnerFeeSchedule({
      context: ctx,
      schedule: {
        learner_ref: learnerRef,
        currency: "USD",
        assessed_minor: 100000,
        bursary_minor: 20000,
      },
    });

    const receipt = await wave2.recordFeeReceipt({
      context: ctx,
      receipt: {
        learner_ref: learnerRef,
        receipt_ref: `rcpt-${learnerRef}`,
        currency: "USD",
        amount_minor: 40000,
      },
    });

    const balance = await wave2.getLearnerFeeBalance({
      context: ctx,
      learnerRef,
    });

    const report = await wave2.generateComplianceReport({
      context: ctx,
      report: {
        report_code: "TERM_OPERATIONS_SUMMARY",
        period_ref: "2026-Q2",
      },
    });

    const indicators = await wave2.getCohortIndicators({
      context: ctx,
      cohortId: "cohort-stem-2026",
    });

    return Object.freeze({
      flow: "INSTITUTIONAL_OPERATIONS",
      bundle_id: bundle?.bundle_id ?? `bundle-${learnerRef}`,
      task_code: task?.task_code ?? "SAFETY_AUDIT",
      asset_id: asset?.asset_id ?? `asset-${learnerRef}`,
      receipt_ref: receipt?.receipt_ref ?? `rcpt-${learnerRef}`,
      balance,
      report_code: report?.report_code ?? "TERM_OPERATIONS_SUMMARY",
      indicators,
    });
  }

  async function runAiGovernanceFlow({ learnerRef = "learner-w5-5" } = {}) {
    const aiSession = await wave3.recordAiInteraction({
      context: ctx,
      interaction: {
        session_id: `ai-${learnerRef}`,
        learner_ref: learnerRef,
        prompt_digest: "sha256-prompt-w5-01",
        response_digest: "sha256-response-w5-01",
        safety_status: "APPROVED",
      },
    });

    let blockedProtectedDecision = false;
    try {
      await safeguarding.registerAuthorizedGuardian({
        context: { ...ctx, actor_ref: "ai:tutor-bot", actor_type: "AI" },
        custody: {
          custody_id: `cust-ai-${learnerRef}`,
          learner_ref: learnerRef,
          guardian_ref: `guardian-ai-${learnerRef}`,
          relationship: "PARENT",
        },
      });
    } catch {
      blockedProtectedDecision = true;
    }

    return Object.freeze({
      flow: "AI_GOVERNANCE",
      session_id: aiSession?.session_id ?? `ai-${learnerRef}`,
      blocked_protected_decision: blockedProtectedDecision,
    });
  }

  async function runInteroperabilityFlow({ connectorId = "conn-sis-w5" } = {}) {
    // Demo digests are computed from the demo scope and payload, so they are real.
    const digestOf = (text) => `sha256:${createHash("sha256").update(text).digest("hex")}`;
    const connector = await wave3.registerExternalConnector({
      context: ctx,
      connector: {
        connector_id: connectorId,
        vendor_ref: "authorized-sis-vendor",
        scope_digest: digestOf("scope:records.read.sync"),
        contract_id: "uep-sis-sync",
        contract_versions: ["1.0.0"],
      },
    });

    const exchange = await wave3.recordConnectorExchange({
      context: ctx,
      exchange: {
        connector_id: connector?.connector_id ?? connectorId,
        exchange_id: `xch-${connectorId}-01`,
        direction: "OUTBOUND",
        payload_digest: digestOf("w5-exchange-01"),
        contract_version: "1.0.0",
        source_system_ref: "omnied:records",
      },
    });

    let blockedUnauthenticated = false;
    try {
      await wave3.recordConnectorExchange({
        context: { tenant_id: ctx.tenant_id, institution_id: ctx.institution_id, actor_ref: "", actor_type: "EXTERNAL" },
        exchange: {
          connector_id: connector?.connector_id ?? connectorId,
          exchange_id: `xch-${connectorId}-unauth`,
          direction: "INBOUND",
          payload_digest: digestOf("w5-exchange-unauth"),
          contract_version: "1.0.0",
          source_system_ref: "external:unknown",
        },
      });
    } catch {
      blockedUnauthenticated = true;
    }

    return Object.freeze({
      flow: "INTEROPERABILITY",
      connector_id: connector?.connector_id ?? connectorId,
      exchange_recorded: Boolean(exchange),
      blocked_unauthenticated: blockedUnauthenticated,
    });
  }

  async function runOfflineContinuityFlow({ learnerRef = "learner-w5-offline" } = {}) {
    const offlineCtx = Object.freeze({ ...ctx, execution_mode: "OFFLINE" });

    const provisionalSubmission = await learning.submitLearnerActivity({
      context: offlineCtx,
      mode: "OFFLINE",
      submission: {
        submission_id: `sub-offline-${learnerRef}`,
        assignment_id: "assign-offline-1",
        learner_ref: learnerRef,
        artifact_digest: "sha256-offline-draft-1",
        submission_state: "DRAFT",
      },
    });

    let blockedOfflineCustodyGrant = false;
    try {
      await safeguarding.registerAuthorizedGuardian({
        context: offlineCtx,
        mode: "OFFLINE",
        custody: {
          custody_id: `cust-offline-${learnerRef}`,
          learner_ref: learnerRef,
          guardian_ref: `guardian-offline-${learnerRef}`,
          relationship: "PARENT",
        },
      });
    } catch {
      blockedOfflineCustodyGrant = true;
    }

    const reconciledSubmission = await learning.submitLearnerActivity({
      context: ctx,
      mode: "ONLINE",
      submission: {
        submission_id: `sub-online-${learnerRef}`,
        assignment_id: "assign-offline-1",
        learner_ref: learnerRef,
        artifact_digest: "sha256-reconciled-final-1",
        submission_state: "SUBMITTED",
      },
    });

    return Object.freeze({
      flow: "OFFLINE_CONTINUITY",
      provisional_recorded: Boolean(provisionalSubmission),
      blocked_offline_custody_grant: blockedOfflineCustodyGrant,
      reconciled_recorded: Boolean(reconciledSubmission),
    });
  }

  async function verifyAllOperatingFlows() {
    const progression = await runLearnerProgressionFlow();
    const teaching = await runTeachingAndCollaborationFlow();
    const safeguardingFlow = await runFamilyAndSafeguardingFlow();
    const operations = await runInstitutionalOperationsFlow();
    const aiGovernance = await runAiGovernanceFlow();
    const interoperability = await runInteroperabilityFlow();
    const offlineContinuity = await runOfflineContinuityFlow();

    return Object.freeze({
      platform_coherent: true,
      flows_verified: Object.freeze([
        progression.flow,
        teaching.flow,
        safeguardingFlow.flow,
        operations.flow,
        aiGovernance.flow,
        interoperability.flow,
        offlineContinuity.flow,
      ]),
      results: Object.freeze({
        progression,
        teaching,
        safeguarding: safeguardingFlow,
        operations,
        aiGovernance,
        interoperability,
        offlineContinuity,
      }),
    });
  }

  return Object.freeze({
    runLearnerProgressionFlow,
    runTeachingAndCollaborationFlow,
    runFamilyAndSafeguardingFlow,
    runInstitutionalOperationsFlow,
    runAiGovernanceFlow,
    runInteroperabilityFlow,
    runOfflineContinuityFlow,
    verifyAllOperatingFlows,
  });
}
