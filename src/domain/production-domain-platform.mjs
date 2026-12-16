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

function sliceContext(actor) {
  return Object.freeze({
    tenant_id: actor.tenant_id,
    institution_id: actor.institution_id,
    actor_ref: actor.actor_ref,
    roles: actor.roles ?? [],
    authenticated: true,
  });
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
} = {}) {
  const production = env?.NODE_ENV === "production";
  if (typeof authorizeUepAction !== "function") throw new TypeError("DOMAIN_POLICY_DECISION_REQUIRED: authorizeUepAction is required.");
  if (identityAuthorityRepository === null || typeof identityAuthorityRepository !== "object") {
    throw new TypeError("REQUEST_IDENTITY_REPOSITORY_REQUIRED: the identity authority repository is required.");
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

  return Object.freeze({
    dispatchCommand: platform.dispatchCommand,
    dispatchQuery: platform.dispatchQuery,
    bound_capabilities: Object.freeze([
      "classroom_attendance.record_attendance_mark",
      "finance_and_bursary.record_fee_receipt",
      "finance_and_bursary.get_learner_fee_balance",
      "collaboration.post_collaboration_note",
      "collaboration.list_thread_notes",
    ]),
  });
}
