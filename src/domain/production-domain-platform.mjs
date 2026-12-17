// Production domain platform (item 89).
//
// Builds the OmniEd domain platform with file-backed slices and binds the
// catalogue's commands and queries to slice methods, so the web routes from
// items 86 to 88 reach real domain logic. The first bindings cover classroom
// attendance, finance and collaboration; other catalogue capabilities stay
// unbound and are refused (HANDLER_NOT_REGISTERED) until they are added.
//
// Fail closed:
//   - production needs a data directory, a policy decision function and the
//     identity authority repository; slices never fall back to memory there;
//   - slices verify identity through the request scope opened by the route;
//   - a payload whose tenant or institution differs from the verified actor's
//     is refused before any slice runs.

import fs from "node:fs";
import path from "node:path";
import { createOmniEdDomainCatalog } from "./omnied-domain-catalog.mjs";
import { createOmniEdDomainPlatform } from "./omnied-domain-platform.mjs";
import { createOmniEdSharedServices } from "./omnied-shared-services.mjs";
import { createRequestScopedIdentity } from "./request-scoped-identity.mjs";
import { createLearningAndTeachingSlice } from "./slices/learning-and-teaching-slice.mjs";
import { createWave2AcademicFinanceCollabSlice } from "./slices/wave2-academic-finance-collab-slice.mjs";
import { createWave1SchoolOperationsSlice } from "./slices/wave1-school-operations-slice.mjs";
import { createWave3AiAndIntegrationsSlice } from "./slices/wave3-ai-and-integrations-slice.mjs";
import { createAssessmentAndRecordsSlice } from "./slices/assessment-and-records-slice.mjs";
import { createIdentityAndInstitutionsSlice } from "./slices/identity-and-institutions-slice.mjs";
import { createSafeguardingAndTransportationSlice } from "./slices/safeguarding-and-transportation-slice.mjs";

function sliceContext(actor) {
  return Object.freeze({
    tenant_id: actor.tenant_id,
    institution_id: actor.institution_id,
    actor_ref: actor.actor_ref,
    roles: actor.roles ?? [],
    authenticated: true,
  });
}

// The record a slice receives: the payload without the scope fields, which
// come from the verified actor instead.
function recordOf(payload) {
  const { tenant_id, institution_id, ...rest } = payload;
  return rest;
}

function assertPayloadScope(payload, actor) {
  if (payload.tenant_id !== undefined && payload.tenant_id !== actor.tenant_id) {
    throw new Error("INVALID_SCOPE: payload.tenant_id does not match the verified actor's tenant.");
  }
  if (payload.institution_id !== undefined && payload.institution_id !== actor.institution_id) {
    throw new Error("INVALID_SCOPE: payload.institution_id does not match the verified actor's institution.");
  }
}

export async function createProductionDomainPlatform({
  env = process.env,
  dataDir = null,
  authorizeUepAction,
  identityAuthorityRepository,
  membershipAuthorityWriter = null,
} = {}) {
  const production = env?.NODE_ENV === "production";
  if (typeof authorizeUepAction !== "function") throw new TypeError("DOMAIN_POLICY_DECISION_REQUIRED: authorizeUepAction is required.");
  if (identityAuthorityRepository === null || typeof identityAuthorityRepository !== "object") {
    throw new TypeError("REQUEST_IDENTITY_REPOSITORY_REQUIRED: the identity authority repository is required.");
  }
  if (membershipAuthorityWriter !== null && typeof membershipAuthorityWriter?.applyMembershipStatus !== "function") {
    throw new TypeError("MEMBERSHIP_AUTHORITY_INVALID: membershipAuthorityWriter must provide applyMembershipStatus.");
  }
  if (production && (typeof dataDir !== "string" || dataDir.trim() === "")) {
    throw new Error("DOMAIN_DATA_DIR_REQUIRED: production domain slices need a data directory; they never run in memory.");
  }
  if (dataDir !== null && !fs.existsSync(dataDir)) {
    throw new Error("DOMAIN_DATA_DIR_MISSING: the domain data directory does not exist.");
  }
  const dbPath = (name) => (dataDir ? path.join(dataDir, `${name}.sqlite`) : ":memory:");

  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();

  const identity = createRequestScopedIdentity({ repository: identityAuthorityRepository });
  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction,
    resolveVerifiedActor: identity.resolveVerifiedActor,
    requireVerifiedIdentity: true,
  });
  const learning = createLearningAndTeachingSlice({ dbPath: dbPath("learning-and-teaching"), sharedServices, dataBoundary: platform.dataBoundary });
  const wave2 = createWave2AcademicFinanceCollabSlice({ dbPath: dbPath("finance-and-collaboration"), sharedServices });
  const wave1 = createWave1SchoolOperationsSlice({ dbPath: dbPath("school-operations"), sharedServices });
  const wave3 = createWave3AiAndIntegrationsSlice({ dbPath: dbPath("ai-and-integrations"), sharedServices });
  const records = createAssessmentAndRecordsSlice({ dbPath: dbPath("assessment-and-records"), sharedServices, dataBoundary: platform.dataBoundary });
  const institutions = createIdentityAndInstitutionsSlice({ dbPath: dbPath("identity-and-institutions"), sharedServices, dataBoundary: platform.dataBoundary, membershipAuthority: membershipAuthorityWriter, requireRecordedPolicyApprovals: true });
  const safeguarding = createSafeguardingAndTransportationSlice({ dbPath: dbPath("safeguarding-and-transportation"), sharedServices, dataBoundary: platform.dataBoundary });
  const accepted = (r) => ({ authoritative_acceptance: r?.authoritative_acceptance === true, data: r });

  const bind = (kind, domain_id, name, run) => {
    const handler = async ({ payload, context }) => {
      const actor = context.actor_context;
      assertPayloadScope(payload, actor);
      return run({ payload, ctx: sliceContext(actor) });
    };
    if (kind === "command") platform.registerCommandHandler({ domain_id, command_name: name, handler });
    else platform.registerQueryHandler({ domain_id, query_name: name, handler });
  };

  bind("command", "classroom_attendance", "record_attendance_mark", async ({ payload, ctx }) => {
    const r = await learning.recordAttendanceMark({ context: ctx, mark: { mark_id: payload.mark_id, session_id: payload.session_id, learner_ref: payload.learner_ref, status: payload.status } });
    return { authoritative_acceptance: r?.authoritative_acceptance === true, data: r };
  });
  bind("command", "finance_and_bursary", "record_fee_receipt", async ({ payload, ctx }) => {
    const r = await wave2.recordFeeReceipt({ context: ctx, receipt: { receipt_ref: payload.receipt_ref, learner_ref: payload.learner_ref, amount_minor: payload.amount_minor, currency: payload.currency } });
    return { authoritative_acceptance: r.authoritative_acceptance === true, data: r };
  });
  bind("query", "finance_and_bursary", "get_learner_fee_balance", async ({ payload, ctx }) => wave2.getLearnerFeeBalance({ context: ctx, learnerRef: payload.learner_ref }));
  bind("command", "collaboration", "post_collaboration_note", async ({ payload, ctx }) => {
    const r = await wave2.postCollaborationNote({ context: ctx, note: { thread_id: payload.thread_id, note_seq: payload.note_seq, contributor_ref: payload.contributor_ref, summary: payload.summary } });
    return { authoritative_acceptance: r.authoritative_acceptance === true, data: r };
  });
  bind("query", "collaboration", "list_thread_notes", async ({ payload, ctx }) => wave2.listThreadNotes({ context: ctx, threadId: payload.thread_id }));

  // Item 91: laboratories, reporting, school operations, family notices,
  // content, AI interactions and connectors.
  bind("command", "laboratories_and_practical_learning", "record_lab_observation", async ({ payload, ctx }) => accepted(await wave2.recordLabObservation({ context: ctx, observation: recordOf(payload) })));
  bind("query", "laboratories_and_practical_learning", "get_lab_session", async ({ payload, ctx }) => wave2.getLabSession({ context: ctx, labSessionId: payload.lab_session_id }));
  bind("command", "analytics_and_reporting", "generate_compliance_report", async ({ payload, ctx }) => accepted(await wave2.generateComplianceReport({ context: ctx, report: recordOf(payload) })));
  bind("query", "analytics_and_reporting", "get_cohort_indicators", async ({ payload, ctx }) => wave2.getCohortIndicators({ context: ctx, cohortId: payload.cohort_id }));
  bind("command", "institutional_operations", "record_operations_task", async ({ payload, ctx }) => accepted(await wave1.recordOperationsTask({ context: ctx, task: recordOf(payload) })));
  bind("query", "institutional_operations", "list_operations_tasks", async ({ payload, ctx }) => wave1.listOperationsTasks({ context: ctx, facilityRef: payload.facility_ref }));
  bind("command", "family_communication", "record_family_notice", async ({ payload, ctx }) => accepted(await wave1.recordFamilyNotice({ context: ctx, notice: recordOf(payload) })));
  bind("query", "family_communication", "list_family_notices", async ({ payload, ctx }) => wave1.listFamilyNotices({ context: ctx, learnerRef: payload.learner_ref }));
  bind("command", "resources_and_content", "register_content_bundle", async ({ payload, ctx }) => accepted(await wave1.registerContentBundle({ context: ctx, bundle: recordOf(payload) })));
  bind("query", "resources_and_content", "get_content_bundle", async ({ payload, ctx }) => wave1.getContentBundle({ context: ctx, bundleId: payload.bundle_id }));
  bind("command", "ai_learning_companion", "record_ai_interaction", async ({ payload, ctx }) => {
    if (payload.actor_ref !== ctx.actor_ref) throw new Error("INVALID_SCOPE: payload.actor_ref must be the verified actor.");
    const { actor_ref, ...interaction } = recordOf(payload);
    return accepted(await wave3.recordAiInteraction({ context: ctx, interaction }));
  });
  bind("query", "ai_learning_companion", "get_ai_session_summary", async ({ payload, ctx }) => wave3.getAiSessionSummary({ context: ctx, sessionId: payload.session_id }));
  bind("command", "integration_and_marketplace", "register_external_connector", async ({ payload, ctx }) => accepted(await wave3.registerExternalConnector({ context: ctx, connector: recordOf(payload) })));
  bind("query", "integration_and_marketplace", "get_external_connector", async ({ payload, ctx }) => wave3.getExternalConnector({ context: ctx, connectorId: payload.connector_id }));

  // Item 92: teaching, learning progress, transcripts and credentials. The
  // person named as author must be the verified actor; the catalogue's
  // plan_revision is the revision being written, so the slice is asked to
  // change revision plan_revision - 1 and two edits cannot overwrite each other.
  const sameActor = (value, field, ctx) => {
    if (value !== ctx.actor_ref) throw new Error(`INVALID_SCOPE: payload.${field} must be the verified actor.`);
  };
  bind("command", "teaching_and_curriculum", "record_lesson_plan", async ({ payload, ctx }) => {
    sameActor(payload.educator_ref, "educator_ref", ctx);
    if (!Number.isInteger(payload.plan_revision) || payload.plan_revision < 1) throw new Error("INVALID_FIELD: payload.plan_revision must be a whole number from 1.");
    const { educator_ref, plan_revision, expected_revision, ...lesson } = recordOf(payload);
    return accepted(await learning.publishLessonPlan({ context: ctx, lesson: { ...lesson, expected_revision: plan_revision - 1 } }));
  });
  bind("command", "teaching_and_curriculum", "publish_curriculum_unit", async ({ payload, ctx }) => accepted(await learning.defineCurriculumUnit({ context: ctx, unit: recordOf(payload) })));
  bind("query", "teaching_and_curriculum", "get_lesson_plan", async ({ payload, ctx }) => {
    const plan = (await learning.listLessonPlans({ context: ctx })).find((p) => p.lesson_id === payload.lesson_id);
    if (!plan) throw new Error("NOT_FOUND: lesson plan not found.");
    return plan;
  });
  bind("query", "learning_progress", "get_learner_mastery", async ({ payload, ctx }) => learning.listLearnerProgress({ context: ctx, learnerRef: payload.learner_ref }));
  bind("command", "learner_records", "record_transcript_entry", async ({ payload, ctx }) => {
    const { entry_ref, ...entry } = recordOf(payload);
    return accepted(await records.appendTranscriptEntry({ context: ctx, entry: { ...entry, entry_id: entry_ref } }));
  });
  bind("query", "learner_records", "get_learner_profile", async ({ payload, ctx }) => records.getLearnerAcademicHistory({ context: ctx, learnerRef: payload.learner_ref }));
  bind("query", "credentials_and_certification", "verify_credential", async ({ payload, ctx }) => records.verifyCredential({ context: ctx, credentialId: payload.credential_id }));

  // Item 93: academic terms, the policy in effect, safeguarding incidents and
  // transport checkpoints. Membership changes, policy publication, child
  // release, custody clearance and trust attestation stay unbound; the reasons
  // are recorded in EXECUTION-PROGRESS.md (item 93).
  const institutionArgs = (ctx) => ({ actor: ctx, tenant_id: ctx.tenant_id, institution_id: ctx.institution_id });
  bind("command", "institution_governance", "configure_academic_term", async ({ payload, ctx }) => {
    const r = await institutions.configureAcademicTerm({ ...institutionArgs(ctx), term_id: payload.term_id, label: payload.label, starts_on: payload.starts_at, ends_on: payload.ends_at, status: payload.status, updated_at: payload.updated_at ?? null, expected_revision: payload.expected_revision ?? 0 });
    return { authoritative_acceptance: true, data: r };
  });
  bind("query", "institution_governance", "get_active_policy", async ({ payload, ctx }) => institutions.getActivePolicyRevision({ ...institutionArgs(ctx), policy_key: payload.policy_key }));
  bind("command", "child_safeguarding", "log_safeguarding_incident", async ({ payload, ctx }) => {
    const { incident_id, ...alert } = recordOf(payload);
    return accepted(await safeguarding.raiseSafeguardingAlert({ context: ctx, alert: { ...alert, alert_id: incident_id } }));
  });
  bind("command", "child_safeguarding", "record_transit_checkpoint", async ({ payload, ctx }) => {
    const { checkpoint_type, ...event } = recordOf(payload);
    return accepted(await safeguarding.recordTransportRouteEvent({ context: ctx, event: { ...event, event_type: checkpoint_type } }));
  });

  // Item 96: membership changes are bound only when they write through to the
  // identity authority (item 95). Without the writer a revocation could not
  // remove access, so the capabilities stay unbound and are refused.
  const membershipCapabilities = [];
  if (membershipAuthorityWriter !== null) {
    bind("command", "identity_and_access", "register_membership", async ({ payload, ctx }) => {
      const r = await institutions.registerMembership({ ...institutionArgs(ctx), target_actor_id: payload.actor_ref, role: payload.role, status: payload.status ?? "ACTIVE", occurred_at: payload.occurred_at ?? null });
      return { authoritative_acceptance: true, data: r };
    });
    bind("command", "identity_and_access", "revoke_membership", async ({ payload, ctx }) => {
      const r = await institutions.revokeMembership({ ...institutionArgs(ctx), target_actor_id: payload.actor_ref, reason: payload.reason, occurred_at: payload.occurred_at ?? null });
      return { authoritative_acceptance: true, data: r };
    });
    bind("query", "identity_and_access", "get_actor_membership", async ({ payload, ctx }) => institutions.getActorMembership({ ...institutionArgs(ctx), target_actor_id: payload.actor_ref }));
    // Item 98: approvals are recorded by each approver as the verified actor,
    // and publication counts only those (recorded mode, item 97). Approvers
    // must be members known to the slice, so publication is bound with the
    // membership capabilities.
    bind("command", "institution_governance", "record_policy_approval", async ({ payload, ctx }) => {
      const r = await institutions.recordPolicyApproval({ ...institutionArgs(ctx), policy_key: payload.policy_key, revision: payload.revision, rules: payload.rules, approved_at: payload.approved_at ?? null });
      return { authoritative_acceptance: true, data: r };
    });
    bind("command", "institution_governance", "publish_policy_revision", async ({ payload, ctx }) => {
      const r = await institutions.publishPolicyRevision({ ...institutionArgs(ctx), policy_key: payload.policy_key, revision: payload.revision, rules: payload.rules, quorum_approvals: payload.quorum_approvals, published_at: payload.published_at ?? null, effective_from: payload.effective_from ?? null });
      return { authoritative_acceptance: true, data: r };
    });
    membershipCapabilities.push("institution_governance.record_policy_approval", "institution_governance.publish_policy_revision");
    membershipCapabilities.push("identity_and_access.register_membership", "identity_and_access.revoke_membership", "identity_and_access.get_actor_membership");
  }

  return Object.freeze({
    dispatchCommand: platform.dispatchCommand,
    dispatchQuery: platform.dispatchQuery,
    bound_capabilities: Object.freeze([
      "classroom_attendance.record_attendance_mark",
      "finance_and_bursary.record_fee_receipt",
      "finance_and_bursary.get_learner_fee_balance",
      "collaboration.post_collaboration_note",
      "collaboration.list_thread_notes",
      "laboratories_and_practical_learning.record_lab_observation",
      "laboratories_and_practical_learning.get_lab_session",
      "analytics_and_reporting.generate_compliance_report",
      "analytics_and_reporting.get_cohort_indicators",
      "institutional_operations.record_operations_task",
      "institutional_operations.list_operations_tasks",
      "family_communication.record_family_notice",
      "family_communication.list_family_notices",
      "resources_and_content.register_content_bundle",
      "resources_and_content.get_content_bundle",
      "ai_learning_companion.record_ai_interaction",
      "ai_learning_companion.get_ai_session_summary",
      "integration_and_marketplace.register_external_connector",
      "integration_and_marketplace.get_external_connector",
      "teaching_and_curriculum.record_lesson_plan",
      "teaching_and_curriculum.publish_curriculum_unit",
      "teaching_and_curriculum.get_lesson_plan",
      "learning_progress.get_learner_mastery",
      "learner_records.record_transcript_entry",
      "learner_records.get_learner_profile",
      "credentials_and_certification.verify_credential",
      "institution_governance.configure_academic_term",
      "institution_governance.get_active_policy",
      "child_safeguarding.log_safeguarding_incident",
      "child_safeguarding.record_transit_checkpoint",
      ...membershipCapabilities,
    ]),
  });
}
