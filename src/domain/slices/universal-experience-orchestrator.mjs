export const UNIVERSAL_EXPERIENCE_ORCHESTRATOR_VERSION = "v2";

export const EXPERIENCE_PERSONAS = Object.freeze({
  LEARNER: "LEARNER",
  EDUCATOR: "EDUCATOR",
  FAMILY: "FAMILY",
  INSTITUTION_ADMIN: "INSTITUTION_ADMIN",
  AUTHORIZED_PARTNER: "AUTHORIZED_PARTNER",
});

export const ACCESSIBLE_DESIGN_TOKENS = Object.freeze({
  wcag_target: "WCAG-2.2-AA",
  min_touch_target_px: 44,
  min_contrast_ratio: 4.5,
  supports_reduced_motion: true,
  supports_high_contrast: true,
  supports_screen_reader_landmarks: true,
  low_bandwidth_mode_supported: true,
});

const PERSONA_NAVIGATION_CATALOG = Object.freeze({
  LEARNER: Object.freeze([
    Object.freeze({ nav_id: "learn-pathways", label: "My Learning & Pathways", domain_id: "teaching_and_curriculum", action: "learning.read_pathway" }),
    Object.freeze({ nav_id: "my-assessments", label: "Assessments & Grades", domain_id: "assessment", action: "assessment.read_transcript" }),
    Object.freeze({ nav_id: "my-credentials", label: "Credentials", domain_id: "assessment", action: "assessment.verify_credential" }),
    Object.freeze({ nav_id: "offline-sync", label: "Offline Queue & Sync", domain_id: "teaching_and_curriculum", action: "learning.record_mastery" }),
  ]),
  EDUCATOR: Object.freeze([
    Object.freeze({ nav_id: "teaching-sessions", label: "Lessons & Attendance", domain_id: "teaching_and_curriculum", action: "learning.publish_lesson" }),
    Object.freeze({ nav_id: "grading-moderation", label: "Grading & Moderation", domain_id: "assessment", action: "assessment.append_transcript" }),
    Object.freeze({ nav_id: "classroom-safeguarding", label: "Classroom Safeguarding (CST)", domain_id: "child_safeguarding", action: "safeguarding.raise_alert" }),
    Object.freeze({ nav_id: "dismissal-handover", label: "Dismissal & Pickup Verification", domain_id: "child_safeguarding", action: "safeguarding.record_handover" }),
  ]),
  FAMILY: Object.freeze([
    Object.freeze({ nav_id: "learner-overview", label: "Child Progress & Attendance", domain_id: "teaching_and_curriculum", action: "learning.read_pathway" }),
    Object.freeze({ nav_id: "family-safeguarding", label: "Pickup Passes & Handover", domain_id: "child_safeguarding", action: "safeguarding.issue_pickup_pass" }),
    Object.freeze({ nav_id: "transport-tracking", label: "School Transport", domain_id: "child_safeguarding", action: "safeguarding.record_route_event" }),
    Object.freeze({ nav_id: "family-notifications", label: "Notifications & Alerts", domain_id: "child_safeguarding", action: "safeguarding.list_notifications" }),
  ]),
  INSTITUTION_ADMIN: Object.freeze([
    Object.freeze({ nav_id: "institution-governance", label: "Terms, Members & Policy", domain_id: "institution_governance", action: "identity.register_membership" }),
    Object.freeze({ nav_id: "academic-records", label: "Transcripts & Credentials", domain_id: "assessment", action: "assessment.issue_credential" }),
    Object.freeze({ nav_id: "safeguarding-command", label: "Safeguarding & Transport Command", domain_id: "child_safeguarding", action: "safeguarding.register_guardian" }),
    Object.freeze({ nav_id: "records-exchange", label: "Partner Records Exchange", domain_id: "institution_governance", action: "identity.configure_term" }),
  ]),
  AUTHORIZED_PARTNER: Object.freeze([
    Object.freeze({ nav_id: "partner-exchange", label: "Scoped Records Exchange", domain_id: "assessment", action: "assessment.verify_credential" }),
    Object.freeze({ nav_id: "transport-partner", label: "Assigned Route Manifests", domain_id: "child_safeguarding", action: "safeguarding.record_route_event" }),
  ]),
});

function assertNonEmptyString(val, name) {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`INVALID_EXPERIENCE_INPUT: ${name} must be a non-empty string.`);
  }
}

// A locale is a BCP 47 language tag (for example "en", "yo-NG", "zh-Hant-TW").
// Anything else is refused rather than written into the page.
const LOCALE_TAG = /^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/;

// Every value written into the shell is escaped, so a label, persona or
// preference can never become markup or break out of an attribute.
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function createAccessibleProductFoundation({
  locale = "en",
  highContrast = false,
  reducedMotion = false,
  screenReaderOptimized = true,
  lowBandwidth = false,
} = {}) {
  const cleanLocale = String(locale || "en");
  if (!LOCALE_TAG.test(cleanLocale)) {
    throw new Error(`INVALID_EXPERIENCE_INPUT: locale "${cleanLocale}" is not a language tag.`);
  }
  return Object.freeze({
    tokens: ACCESSIBLE_DESIGN_TOKENS,
    preferences: Object.freeze({
      locale: cleanLocale,
      high_contrast: Boolean(highContrast),
      reduced_motion: Boolean(reducedMotion),
      screen_reader_optimized: Boolean(screenReaderOptimized),
      low_bandwidth: Boolean(lowBandwidth),
    }),
    landmarks: Object.freeze({
      skip_link_target: "#main-content",
      banner_role: "banner",
      navigation_role: "navigation",
      navigation_aria_label: "OmniEd Universal Workspace Navigation",
      main_role: "main",
      safeguarding_live_region: "assertive",
      status_live_region: "polite",
    }),
    keyboard_shortcuts: Object.freeze([
      Object.freeze({ key: "Alt+1", target: "main-content", description: "Skip to main workspace content" }),
      Object.freeze({ key: "Alt+2", target: "universal-nav", description: "Focus universal workspace navigation" }),
      Object.freeze({ key: "Alt+3", target: "notifications-center", description: "Open unified notifications and tasks" }),
    ]),
  });
}

export function renderAccessibleExperienceShell({ workspace, foundation = workspace?.accessibility ?? createAccessibleProductFoundation() }) {
  if (!workspace || typeof workspace !== "object") {
    throw new Error("INVALID_EXPERIENCE_INPUT: workspace object is required.");
  }
  const navItemsHtml = (workspace.navigation || [])
    .map((item) => `<li><a href="#${encodeURIComponent(String(item.nav_id ?? ""))}" data-domain="${escapeHtml(item.domain_id)}">${escapeHtml(item.label)}</a></li>`)
    .join("");
  const offlineBanner = workspace.offline_status?.is_offline
    ? `<div role="status" aria-live="polite" data-offline="true">Offline Mode: Actions queued locally; institutional acceptance pending sync.</div>`
    : `<div role="status" aria-live="polite" data-offline="false">Connected: Institutional UEP verification active.</div>`;

  const e = escapeHtml;
  const prefs = foundation.preferences;
  const marks = foundation.landmarks;
  return [
    "<!doctype html>",
    `<html lang="${e(prefs.locale)}" data-high-contrast="${e(prefs.high_contrast)}" data-reduced-motion="${e(prefs.reduced_motion)}" data-low-bandwidth="${e(prefs.low_bandwidth)}">`,
    '<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>OmniEd Universal Workspace</title></head>',
    "<body>",
    `<a href="${e(marks.skip_link_target)}" class="skip-link">Skip to main content</a>`,
    `<header role="${e(marks.banner_role)}"><h1>OmniEd</h1><span data-persona="${e(workspace.persona)}">${e(workspace.persona)}</span></header>`,
    `<nav id="universal-nav" role="${e(marks.navigation_role)}" aria-label="${e(marks.navigation_aria_label)}"><ul>${navItemsHtml}</ul></nav>`,
    `<section id="safeguarding-alerts" role="region" aria-live="${e(marks.safeguarding_live_region)}" aria-label="Safeguarding Alerts"></section>`,
    offlineBanner,
    `<main id="main-content" role="${e(marks.main_role)}" tabindex="-1"></main>`,
    "</body></html>",
  ].join("");
}

export function createUniversalExperienceOrchestrator({
  identityAndInstitutions,
  learningAndTeaching,
  assessmentAndRecords,
  safeguardingAndTransportation,
  sharedServices = null,
} = {}) {
  if (
    !identityAndInstitutions ||
    !learningAndTeaching ||
    !assessmentAndRecords ||
    !safeguardingAndTransportation
  ) {
    throw new Error(
      "ORCHESTRATOR_SLICE_MISSING: identityAndInstitutions, learningAndTeaching, assessmentAndRecords, and safeguardingAndTransportation are required."
    );
  }

  function denyDecision(reason) {
    return Object.freeze({ permitted: false, decision: "DENY", reason });
  }

  // Workspace authorization fails closed: an authorization error, an unavailable
  // service, a malformed decision, or a permit that is not bound to the requested
  // tenant and institution never exposes protected navigation or operations.
  function classifyAuthorizationError(err) {
    const message = String(err?.message || "");
    if (message.includes("UEP_AUTHORIZATION_DENIED")) return message;
    if (message.includes("IDENTITY_VERIFICATION_FAILED") || message.includes("UNVERIFIED_ACTOR_CONTEXT")) {
      return "INSTITUTIONAL_CONTEXT_UNRESOLVED";
    }
    return "AUTHORIZATION_SERVICE_UNAVAILABLE";
  }

  function normalizeBoundDecision(decision, context) {
    if (!decision || typeof decision !== "object" || decision.permitted !== true || decision.decision === "DENY") {
      return denyDecision(decision?.reason ?? "UEP_DENIED");
    }
    const actor = decision.actor;
    if (
      !actor ||
      actor.tenant_id !== context.tenant_id ||
      actor.institution_id !== context.institution_id
    ) {
      return denyDecision("INSTITUTIONAL_CONTEXT_UNRESOLVED");
    }
    return decision;
  }

  async function evaluateUepPermission({ context, domainId, action, resourceRef }) {
    if (context?.authenticated === false) {
      return denyDecision("UNAUTHENTICATED");
    }
    if (typeof sharedServices?.authorization?.authorizeOperation === "function") {
      let decision;
      try {
        decision = await sharedServices.authorization.authorizeOperation({
          requesting_domain_id: domainId,
          action,
          resource_ref: resourceRef,
          actor_context: {
            actor_ref: context.actor_ref,
            tenant_id: context.tenant_id,
            institution_id: context.institution_id,
            roles: Array.isArray(context.roles) ? context.roles : ["member"],
            authenticated: context.authenticated !== false,
          },
          execution_mode: "ONLINE",
        });
      } catch (err) {
        return denyDecision(classifyAuthorizationError(err));
      }
      return normalizeBoundDecision(decision, context);
    }
    if (typeof sharedServices?.authorizeDomainAction === "function") {
      let decision;
      try {
        decision = await sharedServices.authorizeDomainAction({
          domain_id: domainId,
          action,
          resource_ref: resourceRef,
          context,
        });
      } catch (err) {
        return denyDecision(classifyAuthorizationError(err));
      }
      return normalizeBoundDecision(decision, context);
    }
    return denyDecision("AUTHORIZATION_SERVICE_UNAVAILABLE");
  }

  return Object.freeze({
    async resolveUniversalExperienceWorkspace({
      context,
      persona,
      mode = "ONLINE",
      accessibilityPreferences = {},
    }) {
      assertNonEmptyString(context?.tenant_id, "context.tenant_id");
      assertNonEmptyString(context?.institution_id, "context.institution_id");
      assertNonEmptyString(context?.actor_ref, "context.actor_ref");

      const normalizedPersona = String(persona ?? "").trim().toUpperCase();
      const candidateNav = PERSONA_NAVIGATION_CATALOG[normalizedPersona];
      if (!candidateNav) {
        throw new Error(`UNSUPPORTED_EXPERIENCE_PERSONA: ${persona}`);
      }

      const authorizedNav = [];
      const deniedNav = [];

      for (const item of candidateNav) {
        const decision = await evaluateUepPermission({
          context,
          domainId: item.domain_id,
          action: item.action,
          resourceRef: `nav:${item.nav_id}`,
        });
        if (decision.permitted) {
          authorizedNav.push(Object.freeze({ ...item, authorized: true }));
        } else {
          deniedNav.push(Object.freeze({ nav_id: item.nav_id, domain_id: item.domain_id, reason: decision.reason ?? "UEP_DENIED" }));
        }
      }

      const foundation = createAccessibleProductFoundation(accessibilityPreferences);
      const isOffline = String(mode).toUpperCase() === "OFFLINE";

      return Object.freeze({
        persona: normalizedPersona,
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        actor_ref: context.actor_ref,
        navigation: Object.freeze(authorizedNav),
        filtered_out_navigation: Object.freeze(deniedNav),
        authorization_status: deniedNav.some((d) => d.reason === "AUTHORIZATION_SERVICE_UNAVAILABLE")
          ? "AUTHORIZATION_SERVICE_UNAVAILABLE"
          : deniedNav.some((d) => d.reason === "INSTITUTIONAL_CONTEXT_UNRESOLVED")
            ? "INSTITUTIONAL_CONTEXT_UNRESOLVED"
            : "EVALUATED",
        offline_status: Object.freeze({
          mode: isOffline ? "OFFLINE" : "ONLINE",
          is_offline: isOffline,
          authoritative_acceptance: !isOffline,
          authority_notice: isOffline
            ? "Offline mode active: writes are queued locally as provisional and require institutional online verification."
            : "Online mode active: actions are evaluated against institutional UEP authority.",
        }),
        accessibility: foundation,
        second_authorization_system: false,
      });
    },

    // Direct navigation (deep link, bookmarked route, typed URL) must be
    // re-authorized server-side; it never relies on the rendered menu.
    async authorizeNavigationTarget({ context, persona, navId }) {
      assertNonEmptyString(context?.tenant_id, "context.tenant_id");
      assertNonEmptyString(context?.institution_id, "context.institution_id");
      assertNonEmptyString(context?.actor_ref, "context.actor_ref");
      const normalizedPersona = String(persona ?? "").trim().toUpperCase();
      const candidateNav = PERSONA_NAVIGATION_CATALOG[normalizedPersona];
      const item = candidateNav?.find((n) => n.nav_id === navId);
      if (!item) {
        return Object.freeze({ permitted: false, decision: "DENY", nav_id: navId ?? null, reason: "NAVIGATION_TARGET_NOT_IN_PERSONA_SCOPE" });
      }
      const decision = await evaluateUepPermission({
        context,
        domainId: item.domain_id,
        action: item.action,
        resourceRef: `nav:${item.nav_id}`,
      });
      if (decision.permitted !== true) {
        return Object.freeze({ permitted: false, decision: "DENY", nav_id: item.nav_id, reason: decision.reason ?? "UEP_DENIED" });
      }
      return Object.freeze({
        permitted: true,
        decision: "PERMIT",
        nav_id: item.nav_id,
        domain_id: item.domain_id,
        action: item.action,
        evidence_ref: decision.evidence_ref ?? null,
      });
    },

    async executeInstitutionalOnboarding({
      adminActor,
      tenantId,
      institutionId,
      term,
      educatorMember,
      learnerMember,
      authorizedGuardian,
    }) {
      const configuredTerm = await identityAndInstitutions.configureAcademicTerm({
        actor: adminActor,
        tenant_id: tenantId,
        institution_id: institutionId,
        term_id: term.term_id,
        label: term.label,
        starts_on: term.starts_on,
        ends_on: term.ends_on,
      });

      const educator = await identityAndInstitutions.registerMembership({
        actor: adminActor,
        tenant_id: tenantId,
        institution_id: institutionId,
        target_actor_id: educatorMember.actor_id,
        role: educatorMember.role ?? "EDUCATOR",
      });

      const learner = await identityAndInstitutions.registerMembership({
        actor: adminActor,
        tenant_id: tenantId,
        institution_id: institutionId,
        target_actor_id: learnerMember.actor_id,
        role: learnerMember.role ?? "LEARNER",
      });

      const guardian = await safeguardingAndTransportation.registerAuthorizedGuardian({
        context: {
          tenant_id: tenantId,
          institution_id: institutionId,
          actor_ref: adminActor.actor_ref || adminActor.actor_id,
        },
        mode: "ONLINE",
        custody: {
          custody_id: authorizedGuardian.custody_id,
          learner_ref: learnerMember.actor_id,
          guardian_ref: authorizedGuardian.guardian_ref,
          relationship: authorizedGuardian.relationship,
          authority_role: authorizedGuardian.authority_role ?? "CUSTODIAL_GUARDIAN",
        },
      });

      return Object.freeze({
        term: configuredTerm,
        educator,
        learner,
        guardian,
      });
    },

    async executeEducatorDailyWorkflow({
      context,
      lesson,
      attendanceMarks = [],
      pathway = null,
      mode = "ONLINE",
    }) {
      const publishedLesson = await learningAndTeaching.publishLessonPlan({
        context,
        lesson,
        mode,
      });

      let assignedPathway = null;
      if (pathway && typeof learningAndTeaching.assignLearningPathway === "function") {
        assignedPathway = await learningAndTeaching.assignLearningPathway({
          context,
          pathway,
          mode,
        });
      }

      const recordedMarks = [];
      for (const mark of attendanceMarks) {
        const res = await learningAndTeaching.recordAttendanceMark({
          context,
          mark,
          mode,
        });
        recordedMarks.push(res);
      }

      return Object.freeze({
        lesson: publishedLesson,
        pathway: assignedPathway,
        attendance_marks: Object.freeze(recordedMarks),
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    async executeLearnerOfflineProgressAndAssessment({
      context,
      checkpoint,
      evaluation,
    }) {
      const mastery = await learningAndTeaching.recordMasteryCheckpoint({
        context,
        mode: "OFFLINE",
        checkpoint,
      });

      const assessment = await assessmentAndRecords.recordAssessmentEvaluation({
        context,
        mode: "OFFLINE",
        evaluation,
      });

      return Object.freeze({
        mastery,
        assessment,
        authoritative_acceptance: false,
        offline_feedback: Object.freeze({
          queued_locally: true,
          sync_state: "PROVISIONAL_OFFLINE",
          limitations: "Provisional local capture only; official grades and mastery require online institutional verification.",
        }),
      });
    },

    async executeOfficialGradingAndCredentialing({
      context,
      transcriptEntry,
      credential = null,
    }) {
      const transcript = await assessmentAndRecords.appendTranscriptEntry({
        context,
        mode: "ONLINE",
        entry: transcriptEntry,
      });

      let issuedCredential = null;
      if (credential) {
        issuedCredential = await assessmentAndRecords.issueCredential({
          context,
          mode: "ONLINE",
          credential,
        });
      }

      return Object.freeze({
        transcript,
        credential: issuedCredential,
        authoritative_acceptance: true,
      });
    },

    async executeFamilyDismissalHandover({
      context,
      handover,
      pickupPass = null,
      mode = "ONLINE",
    }) {
      let issuedPass = null;
      if (pickupPass && typeof safeguardingAndTransportation.issueSingleUsePickupPass === "function") {
        issuedPass = await safeguardingAndTransportation.issueSingleUsePickupPass({
          context,
          pass: pickupPass,
        });
      }

      const handoverResult = await safeguardingAndTransportation.verifyAndRecordHandover({
        context,
        handover: issuedPass ? { ...handover, pass_id: issuedPass.pass_id } : handover,
        mode,
      });

      return Object.freeze({
        ...handoverResult,
        issued_pass: issuedPass,
      });
    },

    async executeSafeguardingAlertResponseWorkflow({
      context,
      terminal = null,
      alert,
      acknowledgmentNote = null,
    }) {
      let enrolledTerminal = null;
      if (terminal && typeof safeguardingAndTransportation.enrollSafeguardingTerminal === "function") {
        enrolledTerminal = await safeguardingAndTransportation.enrollSafeguardingTerminal({
          context,
          terminal,
        });
      }

      const raised = await safeguardingAndTransportation.raiseSafeguardingAlert({
        context,
        alert,
      });

      let acknowledged = null;
      if (acknowledgmentNote) {
        acknowledged = await safeguardingAndTransportation.acknowledgeSafeguardingAlert({
          context,
          alertId: alert.alert_id,
          note: acknowledgmentNote,
        });
      }

      return Object.freeze({
        terminal: enrolledTerminal,
        alert: raised,
        acknowledgment: acknowledged,
        acknowledgment_is_completion: false,
      });
    },

    async getUnifiedNotificationsAndTasks({
      context,
      learnerRef,
      offlineQueue = [],
    }) {
      assertNonEmptyString(context?.tenant_id, "context.tenant_id");
      assertNonEmptyString(context?.institution_id, "context.institution_id");
      assertNonEmptyString(context?.actor_ref, "context.actor_ref");
      assertNonEmptyString(learnerRef, "learnerRef");

      const perm = await evaluateUepPermission({
        context,
        domainId: "child_safeguarding",
        action: "safeguarding.list_notifications",
        resourceRef: `learner:${learnerRef}`,
      });
      if (!perm.permitted) {
        throw new Error(`UEP_EXPERIENCE_ACCESS_DENIED: ${perm.reason ?? "Not authorized to inspect learner notifications"}`);
      }

      const guardianNotices =
        typeof safeguardingAndTransportation.listGuardianNotifications === "function"
          ? await safeguardingAndTransportation.listGuardianNotifications({
              context,
              learnerRef,
            })
          : [];

      const activeAlerts = guardianNotices.filter(
        (n) => String(n.notification_type || n.event_type || n.category || "").includes("ALERT") || String(n.notification_id || "").includes("alt-")
      );

      const tasks = [];
      for (const alert of activeAlerts) {
        if (alert.status !== "RESOLVED") {
          const alertRef = alert.alert_id || alert.notification_id;
          tasks.push(
            Object.freeze({
              task_id: `task-alert-${alertRef}`,
              category: "SAFEGUARDING_ALERT",
              priority: alert.severity || "HIGH",
              status: alert.status || "ACKNOWLEDGED_IN_PROGRESS",
              acknowledgment_is_completion: false,
              summary: `Safeguarding alert ${alertRef} requires physical verification & resolution.`,
            })
          );
        }
      }

      for (let i = 0; i < offlineQueue.length; i += 1) {
        const queued = offlineQueue[i];
        tasks.push(
          Object.freeze({
            task_id: `task-offline-${i + 1}`,
            category: "OFFLINE_SYNC_PENDING",
            priority: queued.domain_id === "child_safeguarding" ? "URGENT" : "NORMAL",
            status: "PENDING_INSTITUTIONAL_VERIFICATION",
            acknowledgment_is_completion: false,
            summary: `Offline ${queued.action} awaiting institutional online reconciliation.`,
          })
        );
      }

      return Object.freeze({
        learner_ref: learnerRef,
        notifications: Object.freeze(guardianNotices.map((n) => Object.freeze({ ...n }))),
        safeguarding_alerts: Object.freeze(activeAlerts.map((a) => Object.freeze({ ...a }))),
        tasks: Object.freeze(tasks),
        no_false_completion_enforced: true,
      });
    },

    getOfflineExperienceStatus({
      mode = "OFFLINE",
      offlineQueue = [],
      lastSyncAt = null,
    } = {}) {
      const normalizedMode = String(mode).toUpperCase();
      const isOffline = normalizedMode === "OFFLINE";
      const safeguardingPending = offlineQueue.filter((item) => item.domain_id === "child_safeguarding").length;

      return Object.freeze({
        connectivity_mode: isOffline ? "OFFLINE" : "ONLINE",
        queued_total: offlineQueue.length,
        safeguarding_queued: safeguardingPending,
        last_sync_at: lastSyncAt,
        authoritative_acceptance: !isOffline && offlineQueue.length === 0,
        limitations: Object.freeze([
          "Offline captures remain provisional until verified by online institutional UEP services.",
          "Offline child handover records are marked PENDING_INSTITUTIONAL_VERIFICATION and never grant final release authority.",
          "Official credentials and final grades cannot be issued offline.",
        ]),
      });
    },

    async getRoleScopedExperienceView({
      context,
      persona,
      learnerRef,
      credentialId = null,
    }) {
      assertNonEmptyString(context?.tenant_id, "context.tenant_id");
      assertNonEmptyString(context?.institution_id, "context.institution_id");
      assertNonEmptyString(context?.actor_ref, "context.actor_ref");
      assertNonEmptyString(learnerRef, "learnerRef");

      const normalizedPersona = String(persona ?? "").trim().toUpperCase();
      if (!PERSONA_NAVIGATION_CATALOG[normalizedPersona]) {
        throw new Error(`UNSUPPORTED_EXPERIENCE_PERSONA: ${persona}`);
      }

      // Learners can only inspect their own learnerRef via the experience view
      if (normalizedPersona === "LEARNER" && context.actor_ref !== learnerRef) {
        throw new Error("EXPERIENCE_SCOPE_DENIED: Learners can only view their own records.");
      }

      // Families must be active authorized guardians/collectors in the safeguarding domain
      if (normalizedPersona === "FAMILY") {
        let linked = false;
        if (typeof safeguardingAndTransportation.listAuthorizedGuardians === "function") {
          const guardians = safeguardingAndTransportation.listAuthorizedGuardians({
            tenantId: context.tenant_id,
            institutionId: context.institution_id,
            learnerRef,
          });
          linked = guardians.some((g) => g.guardian_ref === context.actor_ref && g.status === "ACTIVE");
        } else {
          const handovers = await safeguardingAndTransportation.listHandoverEvents({
            context,
            learnerRef,
          });
          const notices = await safeguardingAndTransportation.listGuardianNotifications({
            context,
            learnerRef,
          });
          linked =
            handovers.some((h) => h.guardian_ref === context.actor_ref && h.release_authorized === true) ||
            notices.some((n) => n.recipient_ref === context.actor_ref || n.guardian_ref === context.actor_ref);
        }
        if (!linked) {
          throw new Error("EXPERIENCE_RELATIONSHIP_DENIED: Family actor is not an active authorized guardian for this learner.");
        }
      }

      const viewDecision = await evaluateUepPermission({
        context,
        domainId: "teaching_and_curriculum",
        action: "learning.read_pathway",
        resourceRef: `learner:${learnerRef}`,
      });
      if (!viewDecision.permitted) {
        throw new Error(`UEP_EXPERIENCE_ACCESS_DENIED: ${viewDecision.reason ?? "UEP denied experience view"}`);
      }

      const summary = await this.getLearnerUnifiedSummary({
        context,
        learnerRef,
        credentialId,
      });

      // Authorized partners only receive credential verification, never raw internal progress or safeguarding events
      if (normalizedPersona === "AUTHORIZED_PARTNER") {
        return Object.freeze({
          persona: normalizedPersona,
          learner_ref: learnerRef,
          credential_verification: summary.credential_verification,
          redacted_domains: Object.freeze(["learning_and_teaching", "child_safeguarding", "transcript_details"]),
        });
      }

      return Object.freeze({
        persona: normalizedPersona,
        ...summary,
      });
    },

    // Each part is read through its own domain's authorized read, so a caller
    // only sees the parts its authorization permits; any denial fails the call.
    async getLearnerUnifiedSummary({ context, learnerRef, credentialId = null }) {
      const progress = await learningAndTeaching.listLearnerProgress({ context, learnerRef });
      const transcript = await assessmentAndRecords.getTranscript({ context, learnerRef });
      const handovers = await safeguardingAndTransportation.listHandoverEvents({ context, learnerRef });
      const credentialVerification = credentialId
        ? await assessmentAndRecords.verifyCredential({ context, credentialId })
        : null;

      return Object.freeze({
        learner_ref: learnerRef,
        progress_checkpoints: progress,
        transcript_entries: transcript,
        handover_events: handovers,
        credential_verification: credentialVerification,
      });
    },
  });
}
