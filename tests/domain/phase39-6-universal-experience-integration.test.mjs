import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  EXPERIENCE_PERSONAS,
  ACCESSIBLE_DESIGN_TOKENS,
  createAccessibleProductFoundation,
  renderAccessibleExperienceShell,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
  createSafeguardingAndTransportationSlice,
  createUniversalExperienceOrchestrator,
} from "../../src/domain/index.mjs";

async function buildEnv({ denyActions = new Set() } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async ({ requesting_domain_id, domain_id, action }) => {
    const dom = requesting_domain_id ?? domain_id;
    const key = `${dom}:${action}`;
    if (denyActions.has(key) || denyActions.has(action)) {
      return { permitted: false, decision: "DENY", reason: `uep_denied:${key}` };
    }
    return {
      permitted: true,
      decision: "PERMIT",
      evidence_ref: `uep-ev-${domain_id}-${action}`,
    };
  };

  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: authorize,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: authorize,
  });

  const offlineQueue = [];
  const offlineBridge = {
    async captureOfflineCommand(entry) {
      offlineQueue.push(entry);
      return { local_action_id: `local-39-6-${offlineQueue.length}`, authoritative_acceptance: false };
    },
  };

  return {
    sharedServices,
    dataBoundary: platform.dataBoundary,
    offlineBridge,
    offlineQueue,
  };
}

test("Phase 39.6 (Workstreams 1–6): Universal navigation, cross-domain workflows, unified notifications/tasks, role-scoped views, offline UX, and accessible shell", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-6-full-"));
  const env = await buildEnv();

  const identityAndInstitutions = createIdentityAndInstitutionsSlice({
    dbPath: path.join(tmpDir, "identity.sqlite"),
    ...env,
  });
  const learningAndTeaching = createLearningAndTeachingSlice({
    dbPath: path.join(tmpDir, "learning.sqlite"),
    ...env,
  });
  const assessmentAndRecords = createAssessmentAndRecordsSlice({
    dbPath: path.join(tmpDir, "records.sqlite"),
    ...env,
  });
  const safeguardingAndTransportation = createSafeguardingAndTransportationSlice({
    dbPath: path.join(tmpDir, "safeguarding.sqlite"),
    ...env,
  });

  const orchestrator = createUniversalExperienceOrchestrator({
    identityAndInstitutions,
    learningAndTeaching,
    assessmentAndRecords,
    safeguardingAndTransportation,
    sharedServices: env.sharedServices,
  });

  const tenantId = "tenant-ng-lagos";
  const institutionId = "school-ikeja-01";
  const adminActor = {
    actor_ref: "actor:principal-01",
    tenant_id: tenantId,
    institution_id: institutionId,
    roles: ["INSTITUTION_ADMIN"],
    authenticated: true,
  };
  const educatorCtx = { tenant_id: tenantId, institution_id: institutionId, actor_ref: "actor:teacher-01" };
  const familyCtx = { tenant_id: tenantId, institution_id: institutionId, actor_ref: "guardian:father-01" };
  const learnerCtx = { tenant_id: tenantId, institution_id: institutionId, actor_ref: "learner:zainab-01" };
  const partnerCtx = { tenant_id: tenantId, institution_id: institutionId, actor_ref: "partner:waec-verifier" };

  // 1. Universal navigation & identity-aware workspace across all 5 personas
  const familyWorkspace = await orchestrator.resolveUniversalExperienceWorkspace({
    context: familyCtx,
    persona: EXPERIENCE_PERSONAS.FAMILY,
    mode: "ONLINE",
    accessibilityPreferences: { highContrast: true, reducedMotion: true, lowBandwidth: true },
  });
  assert.equal(familyWorkspace.persona, "FAMILY");
  assert.equal(familyWorkspace.second_authorization_system, false);
  assert.equal(familyWorkspace.navigation.length, 4);
  assert.equal(familyWorkspace.accessibility.tokens.wcag_target, ACCESSIBLE_DESIGN_TOKENS.wcag_target);

  // 6. Responsive, accessible product foundation HTML shell
  const htmlShell = renderAccessibleExperienceShell({ workspace: familyWorkspace });
  assert.match(htmlShell, /role="navigation"/);
  assert.match(htmlShell, /aria-live="assertive"/);
  assert.match(htmlShell, /data-high-contrast="true"/);
  assert.match(htmlShell, /data-low-bandwidth="true"/);

  // 2. Institutional onboarding + Educator daily workflow + Learning pathway
  await orchestrator.executeInstitutionalOnboarding({
    adminActor,
    tenantId,
    institutionId,
    term: { term_id: "2026-T1", label: "Term 1", starts_on: "2026-09-01", ends_on: "2026-12-20" },
    educatorMember: { actor_id: "actor:teacher-01", role: "EDUCATOR" },
    learnerMember: { actor_id: "learner:zainab-01", role: "LEARNER" },
    authorizedGuardian: {
      custody_id: "cust-zainab-01",
      guardian_ref: "guardian:father-01",
      relationship: "FATHER",
    },
  });

  const educatorRun = await orchestrator.executeEducatorDailyWorkflow({
    context: educatorCtx,
    lesson: {
      lesson_id: "les-bio-01",
      course_code: "BIO-101",
      title: "Cell Organelles",
      objectives: ["Identify eukaryotic organelles"],
    },
    pathway: {
      pathway_id: "path-bio-01",
      learner_ref: "learner:zainab-01",
      title: "Foundational Biology",
      milestones: ["les-bio-01"],
    },
    attendanceMarks: [
      { mark_id: "att-z-01", session_id: "sess-01", learner_ref: "learner:zainab-01", status: "PRESENT" },
    ],
  });
  assert.equal(educatorRun.authoritative_acceptance, true);

  // 5. Offline-first experience & explicit authority limitations
  const offlineProgress = await orchestrator.executeLearnerOfflineProgressAndAssessment({
    context: learnerCtx,
    checkpoint: { checkpoint_id: "chk-z-01", learner_ref: "learner:zainab-01", lesson_id: "les-bio-01", mastery_score: 0.9 },
    evaluation: { evaluation_id: "eval-z-01", learner_ref: "learner:zainab-01", course_code: "BIO-101", score: 91, max_score: 100 },
  });
  assert.equal(offlineProgress.authoritative_acceptance, false);
  assert.equal(offlineProgress.offline_feedback.queued_locally, true);

  const offlineUx = orchestrator.getOfflineExperienceStatus({
    mode: "OFFLINE",
    offlineQueue: env.offlineQueue,
  });
  assert.equal(offlineUx.connectivity_mode, "OFFLINE");
  assert.equal(offlineUx.queued_total, 2);
  assert.equal(offlineUx.authoritative_acceptance, false);
  assert.ok(offlineUx.limitations.length >= 3);

  // Official grading, credentialing, single-use pickup pass handover, and CST safeguarding alert
  await orchestrator.executeOfficialGradingAndCredentialing({
    context: educatorCtx,
    transcriptEntry: {
      entry_id: "tr-z-01",
      learner_ref: "learner:zainab-01",
      term_id: "2026-T1",
      course_code: "BIO-101",
      grade: "A",
      credits: 4,
    },
    credential: {
      credential_id: "cred-z-bio-01",
      learner_ref: "learner:zainab-01",
      credential_type: "BIOLOGY_HONORS",
    },
  });

  const handover = await orchestrator.executeFamilyDismissalHandover({
    context: educatorCtx,
    pickupPass: {
      pass_id: "pass-z-01",
      learner_ref: "learner:zainab-01",
      collector_ref: "guardian:father-01",
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    },
    handover: {
      handover_id: "ho-z-01",
      learner_ref: "learner:zainab-01",
      guardian_ref: "guardian:father-01",
      staff_acknowledged: true,
    },
  });
  assert.equal(handover.release_authorized, true);
  assert.equal(handover.pass_consumed, true);

  const cstResponse = await orchestrator.executeSafeguardingAlertResponseWorkflow({
    context: educatorCtx,
    terminal: { terminal_id: "cst-lab-1", room_id: "room-bio", device_id: "dev-cst-1" },
    alert: {
      alert_id: "alt-z-01",
      learner_ref: "learner:zainab-01",
      room_id: "room-bio",
      terminal_id: "cst-lab-1",
      alert_type: "UNSCHEDULED_EXIT",
      severity: "HIGH",
      details: "Learner exited room without scheduled pass",
    },
    acknowledgmentNote: "Educator verified learner at nurse station",
  });
  assert.equal(cstResponse.acknowledgment.status, "ACKNOWLEDGED_IN_PROGRESS");
  assert.equal(cstResponse.acknowledgment_is_completion, false);

  // 3. Unified notifications and tasks
  const inbox = await orchestrator.getUnifiedNotificationsAndTasks({
    context: familyCtx,
    learnerRef: "learner:zainab-01",
    offlineQueue: env.offlineQueue,
  });
  assert.equal(inbox.no_false_completion_enforced, true);
  assert.ok(inbox.notifications.length >= 1);
  assert.ok(inbox.tasks.some((t) => t.category === "SAFEGUARDING_ALERT" && t.acknowledgment_is_completion === false));
  assert.ok(inbox.tasks.some((t) => t.category === "OFFLINE_SYNC_PENDING" && t.status === "PENDING_INSTITUTIONAL_VERIFICATION"));

  // 4. Role- & relationship-aware views
  const familyView = await orchestrator.getRoleScopedExperienceView({
    context: familyCtx,
    persona: EXPERIENCE_PERSONAS.FAMILY,
    learnerRef: "learner:zainab-01",
    credentialId: "cred-z-bio-01",
  });
  assert.equal(familyView.credential_verification.verified, true);
  assert.equal(familyView.handover_events.length, 1);

  const partnerView = await orchestrator.getRoleScopedExperienceView({
    context: partnerCtx,
    persona: EXPERIENCE_PERSONAS.AUTHORIZED_PARTNER,
    learnerRef: "learner:zainab-01",
    credentialId: "cred-z-bio-01",
  });
  assert.equal(partnerView.credential_verification.verified, true);
  assert.equal(partnerView.handover_events, undefined);
  assert.ok(partnerView.redacted_domains.includes("child_safeguarding"));

  learningAndTeaching.close();
  assessmentAndRecords.close();
  safeguardingAndTransportation.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 39.6 (Workstream 7 — End-to-End Assurance): Experience layer cannot bypass UEP denials, relationship scope, or safeguarding controls", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-6-sec-"));
  const env = await buildEnv({
    denyActions: new Set(["child_safeguarding:safeguarding.issue_pickup_pass"]),
  });

  const identityAndInstitutions = createIdentityAndInstitutionsSlice({
    dbPath: path.join(tmpDir, "identity.sqlite"),
    ...env,
  });
  const learningAndTeaching = createLearningAndTeachingSlice({
    dbPath: path.join(tmpDir, "learning.sqlite"),
    ...env,
  });
  const assessmentAndRecords = createAssessmentAndRecordsSlice({
    dbPath: path.join(tmpDir, "records.sqlite"),
    ...env,
  });
  const safeguardingAndTransportation = createSafeguardingAndTransportationSlice({
    dbPath: path.join(tmpDir, "safeguarding.sqlite"),
    ...env,
  });

  const orchestrator = createUniversalExperienceOrchestrator({
    identityAndInstitutions,
    learningAndTeaching,
    assessmentAndRecords,
    safeguardingAndTransportation,
    sharedServices: env.sharedServices,
  });

  const tenantId = "tenant-ng-lagos";
  const institutionId = "school-ikeja-01";
  const familyCtx = { tenant_id: tenantId, institution_id: institutionId, actor_ref: "guardian:unlinked-01" };

  // Navigation items denied by UEP are stripped from workspace navigation
  const workspace = await orchestrator.resolveUniversalExperienceWorkspace({
    context: familyCtx,
    persona: EXPERIENCE_PERSONAS.FAMILY,
  });
  assert.ok(workspace.filtered_out_navigation.some((d) => d.nav_id === "family-safeguarding"));
  assert.ok(!workspace.navigation.some((n) => n.nav_id === "family-safeguarding"));

  // Unlinked family actor cannot view another learner records
  await assert.rejects(
    () =>
      orchestrator.getRoleScopedExperienceView({
        context: familyCtx,
        persona: EXPERIENCE_PERSONAS.FAMILY,
        learnerRef: "learner:other-child-99",
      }),
    /EXPERIENCE_RELATIONSHIP_DENIED/
  );

  // Learner cannot view another learner records
  await assert.rejects(
    () =>
      orchestrator.getRoleScopedExperienceView({
        context: { tenant_id: tenantId, institution_id: institutionId, actor_ref: "learner:student-a" },
        persona: EXPERIENCE_PERSONAS.LEARNER,
        learnerRef: "learner:student-b",
      }),
    /EXPERIENCE_SCOPE_DENIED/
  );

  // Experience handover cannot bypass standalone token prohibition in safeguarding slice
  await assert.rejects(
    () =>
      orchestrator.executeFamilyDismissalHandover({
        context: { tenant_id: tenantId, institution_id: institutionId, actor_ref: "actor:teacher-01" },
        handover: {
          handover_id: "ho-bypass-attempt",
          learner_ref: "learner:student-a",
          guardian_ref: "guardian:unlinked-01",
          standalone_token_release: true,
        },
      }),
    /TOKEN_NEVER_ESTABLISHES_RELEASE_AUTHORITY/
  );

  learningAndTeaching.close();
  assessmentAndRecords.close();
  safeguardingAndTransportation.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
