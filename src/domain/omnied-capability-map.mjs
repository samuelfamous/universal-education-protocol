import { createOmniEdDomainCatalog } from "./omnied-domain-catalog.mjs";

export const OMNIED_CAPABILITY_IDS = Object.freeze([
  "identity_and_institutional_access",
  "institutional_governance_and_policy",
  "learner_enrollment_and_records",
  "child_safeguarding_and_custody",
  "curriculum_and_lesson_delivery",
  "classroom_attendance_and_presence",
  "self_paced_learning_and_mastery",
  "assessment_and_grading",
  "credentials_and_verifiable_awards",
  "laboratories_and_practical_sessions",
  "family_and_ai_learning_support",
  "operations_finance_and_ecosystem_integrations"
]);

const RAW_CAPABILITY_SPECS = [
  {
    capability_id: "identity_and_institutional_access",
    title: "Identity, Memberships & Institutional Access",
    description: "Actor onboarding, role assignments, institutional memberships, and cryptographic device trust binding.",
    primary_domain_id: "identity_and_access",
    collaborating_domain_ids: ["security_and_trust", "institution_governance"],
    entry_commands: ["register_membership", "revoke_membership"],
    entry_queries: ["get_actor_membership"],
    offline_capable: true
  },
  {
    capability_id: "institutional_governance_and_policy",
    title: "Institutional Policy, Calendar & Regulatory Governance",
    description: "Multi-reviewer policy publication, academic term schedules, authority revisions, and compliance reporting.",
    primary_domain_id: "institution_governance",
    collaborating_domain_ids: ["identity_and_access", "analytics_and_reporting"],
    entry_commands: ["publish_policy_revision", "configure_academic_term"],
    entry_queries: ["get_active_policy"],
    offline_capable: true
  },
  {
    capability_id: "learner_enrollment_and_records",
    title: "Learner Enrollment & Verified Academic Records",
    description: "Student admissions, cohort placement, transcript records, and synthetic records exchange.",
    primary_domain_id: "learner_records",
    collaborating_domain_ids: ["identity_and_access", "institution_governance"],
    entry_commands: ["enroll_learner", "record_transcript_entry"],
    entry_queries: ["get_learner_profile"],
    offline_capable: true
  },
  {
    capability_id: "child_safeguarding_and_custody",
    title: "Child Safeguarding, Custody & Transportation Protection",
    description: "Verified guardian pickup release, transit boarding/dropoff checkpoints, incident escalation, and fail-closed custody verification.",
    primary_domain_id: "child_safeguarding",
    collaborating_domain_ids: ["identity_and_access", "learner_records", "family_communication"],
    entry_commands: ["record_pickup_handoff", "record_transit_checkpoint", "log_safeguarding_incident"],
    entry_queries: ["verify_custody_clearance"],
    offline_capable: true
  },
  {
    capability_id: "curriculum_and_lesson_delivery",
    title: "Curriculum Alignment, Content Bundles & Lesson Delivery",
    description: "Structured syllabi, offline OER content bundles, educator lesson planning, and peer co-planning.",
    primary_domain_id: "teaching_and_curriculum",
    collaborating_domain_ids: ["identity_and_access", "institution_governance", "resources_and_content", "collaboration"],
    entry_commands: ["record_lesson_plan", "publish_curriculum_unit"],
    entry_queries: ["get_lesson_plan"],
    offline_capable: true
  },
  {
    capability_id: "classroom_attendance_and_presence",
    title: "Classroom Attendance & Session Roll Call",
    description: "Session roll call capture, absence reconciliation, and guardian notification triggers.",
    primary_domain_id: "classroom_attendance",
    collaborating_domain_ids: ["identity_and_access", "learner_records", "family_communication"],
    entry_commands: ["record_attendance_mark"],
    entry_queries: ["get_session_attendance"],
    offline_capable: true
  },
  {
    capability_id: "self_paced_learning_and_mastery",
    title: "Self-Paced Learning & Mastery Progression",
    description: "Offline module completion, formative mastery tracking, and personalized study milestones.",
    primary_domain_id: "learning_progress",
    collaborating_domain_ids: ["learner_records", "teaching_and_curriculum", "resources_and_content"],
    entry_commands: ["record_learning_progress"],
    entry_queries: ["get_learner_mastery"],
    offline_capable: true
  },
  {
    capability_id: "assessment_and_grading",
    title: "Assessment Administration & Grading",
    description: "Quiz and exam attempt scoring, rubric evaluation, and moderated grade recording.",
    primary_domain_id: "assessment",
    collaborating_domain_ids: ["learner_records", "teaching_and_curriculum"],
    entry_commands: ["record_score"],
    entry_queries: ["get_assessment_scores"],
    offline_capable: true
  },
  {
    capability_id: "credentials_and_verifiable_awards",
    title: "Credentials & Verifiable Institutional Awards",
    description: "Completion certificates, skill badges, and cryptographic verification against UEP evidence.",
    primary_domain_id: "credentials_and_certification",
    collaborating_domain_ids: ["learner_records", "assessment", "institution_governance", "security_and_trust"],
    entry_commands: ["issue_credential"],
    entry_queries: ["verify_credential"],
    offline_capable: true
  },
  {
    capability_id: "laboratories_and_practical_sessions",
    title: "Laboratories, Practical Learning & Bench Safety",
    description: "Science/technical lab sessions, safety clearance verification, and practical competency observations.",
    primary_domain_id: "laboratories_and_practical_learning",
    collaborating_domain_ids: ["learner_records", "teaching_and_curriculum", "institutional_operations"],
    entry_commands: ["record_lab_observation"],
    entry_queries: ["get_lab_session"],
    offline_capable: true
  },
  {
    capability_id: "family_and_ai_learning_support",
    title: "Family Engagement & Policy-Bounded AI Tutoring",
    description: "Guardian notices/consents paired with safeguarding-governed AI study and teaching assistance.",
    primary_domain_id: "family_communication",
    collaborating_domain_ids: ["learner_records", "child_safeguarding", "ai_learning_companion", "learning_progress"],
    entry_commands: ["record_family_notice"],
    entry_queries: ["list_family_notices"],
    offline_capable: true
  },
  {
    capability_id: "operations_finance_and_ecosystem_integrations",
    title: "Campus Operations, Fee Ledger & Ecosystem Integrations",
    description: "Facility readiness, tuition/bursary receipts, regulatory reporting, and vetted external SIS/LMS connectors.",
    primary_domain_id: "institutional_operations",
    collaborating_domain_ids: ["institution_governance", "finance_and_bursary", "analytics_and_reporting", "integration_and_marketplace", "security_and_trust"],
    entry_commands: ["record_operations_task"],
    entry_queries: ["list_operations_tasks"],
    offline_capable: false
  }
];

export function createOmniEdCapabilityMap({ catalog = createOmniEdDomainCatalog() } = {}) {
  const validatedCapabilities = RAW_CAPABILITY_SPECS.map((spec) => {
    const primaryEntry = catalog.getDomain(spec.primary_domain_id);
    if (!primaryEntry) {
      throw new Error(`UNKNOWN_PRIMARY_DOMAIN: Capability "${spec.capability_id}" references unregistered primary domain "${spec.primary_domain_id}".`);
    }

    const canonicalIds = new Set([primaryEntry.canonical_domain_id]);

    for (const collabId of spec.collaborating_domain_ids) {
      if (collabId === spec.primary_domain_id) {
        throw new Error(`DUPLICATE_COLLABORATING_DOMAIN: Capability "${spec.capability_id}" cannot list primary domain "${collabId}" as collaborating.`);
      }
      const collabEntry = catalog.getDomain(collabId);
      if (!collabEntry) {
        throw new Error(`UNKNOWN_COLLABORATING_DOMAIN: Capability "${spec.capability_id}" references unregistered collaborating domain "${collabId}".`);
      }
      canonicalIds.add(collabEntry.canonical_domain_id);
    }

    for (const cmd of spec.entry_commands) {
      if (!primaryEntry.contract.capabilities.commands[cmd]) {
        throw new Error(`UNKNOWN_CAPABILITY_COMMAND: Domain "${spec.primary_domain_id}" does not declare command "${cmd}" for capability "${spec.capability_id}".`);
      }
    }

    for (const qry of spec.entry_queries) {
      if (!primaryEntry.contract.capabilities.queries[qry]) {
        throw new Error(`UNKNOWN_CAPABILITY_QUERY: Domain "${spec.primary_domain_id}" does not declare query "${qry}" for capability "${spec.capability_id}".`);
      }
    }

    return Object.freeze({
      capability_id: spec.capability_id,
      title: spec.title,
      description: spec.description,
      primary_domain_id: spec.primary_domain_id,
      primary_canonical_domain_id: primaryEntry.canonical_domain_id,
      collaborating_domain_ids: Object.freeze(spec.collaborating_domain_ids.slice()),
      all_participating_domains: Object.freeze([spec.primary_domain_id, ...spec.collaborating_domain_ids]),
      canonical_domain_ids: Object.freeze(Array.from(canonicalIds)),
      entry_commands: Object.freeze(spec.entry_commands.slice()),
      entry_queries: Object.freeze(spec.entry_queries.slice()),
      offline_capable: spec.offline_capable === true
    });
  });

  const byId = new Map(validatedCapabilities.map((c) => [c.capability_id, c]));

  function listCapabilities() {
    return Object.freeze(validatedCapabilities.slice());
  }

  function getCapability(capabilityId) {
    return byId.get(capabilityId) ?? null;
  }

  function listCapabilitiesForDomain(domainId) {
    return Object.freeze(
      validatedCapabilities.filter((c) => c.all_participating_domains.includes(domainId))
    );
  }

  function listCapabilitiesForCanonicalDomain(canonicalDomainId) {
    return Object.freeze(
      validatedCapabilities.filter((c) => c.canonical_domain_ids.includes(canonicalDomainId))
    );
  }

  return Object.freeze({
    capability_ids: OMNIED_CAPABILITY_IDS,
    listCapabilities,
    getCapability,
    listCapabilitiesForDomain,
    listCapabilitiesForCanonicalDomain
  });
}

