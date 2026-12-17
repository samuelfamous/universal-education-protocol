import {
  EXECUTION_MODES,
  validateDomainRegistrationContract
} from "./domain-registration-contract.mjs";

export const DOMAIN_IMPLEMENTATION_STATUS = Object.freeze({
  PRODUCTION_READY: "PRODUCTION_READY",
  CORE_IMPLEMENTED: "CORE_IMPLEMENTED",
  CONTRACT_DEFINED: "CONTRACT_DEFINED"
});

/**
 * Layer 1: The authoritative OmniEd domain catalogue, OM-D01 to OM-D13.
 * Governance decision (15 December 2026, recorded in docs/master-plan/EXECUTION-PROGRESS.md):
 * OM-D01..OM-D13 is the official catalogue. The 15 "canonical product domains"
 * below are accountability units mapped onto it; they do not define new domains.
 */
export const OMNIED_RECONCILED_LOGICAL_DOMAIN_IDS = Object.freeze([
  "OM-D01",
  "OM-D02",
  "OM-D03",
  "OM-D04",
  "OM-D05",
  "OM-D06",
  "OM-D07",
  "OM-D08",
  "OM-D09",
  "OM-D10",
  "OM-D11",
  "OM-D12",
  "OM-D13"
]);

export const OMNIED_RECONCILED_LOGICAL_DOMAINS = Object.freeze([
  Object.freeze({ logical_domain_id: "OM-D01", title: "Institutional Structure and Governance", runtime_domain_ids: Object.freeze(["identity_and_access", "institution_governance", "analytics_and_reporting"]) }),
  Object.freeze({ logical_domain_id: "OM-D02", title: "Learning and Curriculum", runtime_domain_ids: Object.freeze(["teaching_and_curriculum", "learning_progress"]) }),
  Object.freeze({ logical_domain_id: "OM-D03", title: "Teaching and Delivery", runtime_domain_ids: Object.freeze(["teaching_and_curriculum", "classroom_attendance"]) }),
  Object.freeze({ logical_domain_id: "OM-D04", title: "Assessment and Academic Records", runtime_domain_ids: Object.freeze(["assessment", "learner_records", "credentials_and_certification"]) }),
  Object.freeze({ logical_domain_id: "OM-D05", title: "Collaboration and Projects", runtime_domain_ids: Object.freeze(["collaboration"]) }),
  Object.freeze({ logical_domain_id: "OM-D06", title: "Laboratories and Practical Learning", runtime_domain_ids: Object.freeze(["laboratories_and_practical_learning"]) }),
  Object.freeze({ logical_domain_id: "OM-D07", title: "Intelligence and Personalization", runtime_domain_ids: Object.freeze(["ai_learning_companion"]) }),
  Object.freeze({ logical_domain_id: "OM-D08", title: "Family Experience", runtime_domain_ids: Object.freeze(["family_communication"]) }),
  Object.freeze({ logical_domain_id: "OM-D09", title: "Communication and Community", runtime_domain_ids: Object.freeze(["family_communication"]) }),
  Object.freeze({ logical_domain_id: "OM-D10", title: "Institutional Operations and Safeguarding", runtime_domain_ids: Object.freeze(["institutional_operations", "child_safeguarding"]) }),
  Object.freeze({ logical_domain_id: "OM-D11", title: "Finance and Institutional Commerce", runtime_domain_ids: Object.freeze(["finance_and_bursary"]) }),
  Object.freeze({ logical_domain_id: "OM-D12", title: "Educational Resources and Content", runtime_domain_ids: Object.freeze(["resources_and_content"]) }),
  Object.freeze({ logical_domain_id: "OM-D13", title: "Integration and Extension Ecosystem", runtime_domain_ids: Object.freeze(["integration_and_marketplace"]) })
]);

export const RUNTIME_TO_LOGICAL_DOMAIN_MAP = Object.freeze({
  security_and_trust: "CROSS_CUTTING_SECURITY_AND_TRUST",
  identity_and_access: "OM-D01",
  institution_governance: "OM-D01",
  analytics_and_reporting: "OM-D01",
  teaching_and_curriculum: "OM-D02",
  learning_progress: "OM-D02",
  classroom_attendance: "OM-D03",
  assessment: "OM-D04",
  learner_records: "OM-D04",
  credentials_and_certification: "OM-D04",
  collaboration: "OM-D05",
  laboratories_and_practical_learning: "OM-D06",
  ai_learning_companion: "OM-D07",
  family_communication: "OM-D08",
  institutional_operations: "OM-D10",
  child_safeguarding: "OM-D10",
  finance_and_bursary: "OM-D11",
  resources_and_content: "OM-D12",
  integration_and_marketplace: "OM-D13"
});

export const OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS = Object.freeze([
"identity_and_access",
"institution_governance",
"learner_and_academic_records",
"child_safeguarding_and_transportation",
"teaching_learning_and_curriculum",
"assessment_and_examination",
"laboratories_and_practical_learning",
"resources_and_content",
"collaboration_and_community",
"family_engagement_and_communication",
"ai_learning_and_teaching_companion",
"institutional_operations",
"finance_and_bursary",
"integration_and_marketplace",
"security_and_trust"
]);

export const OMNIED_CANONICAL_PRODUCT_DOMAINS = Object.freeze([
Object.freeze({
canonical_domain_id: "identity_and_access",
title: "Identity and Access",
scope_summary: "Actor authentication bindings, institutional memberships, role assignments, and device trust lifecycle.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["identity_and_access"]),
assigned_capabilities: Object.freeze(["actor_identity_resolution", "institutional_membership_management", "role_assignment"])
}),
Object.freeze({
canonical_domain_id: "institution_governance",
title: "Institution Governance",
scope_summary: "Institutional policy sets, multi-reviewer approval quorums, academic terms, and regulatory compliance reporting.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["institution_governance", "analytics_and_reporting"]),
assigned_capabilities: Object.freeze(["policy_revision_governance", "academic_calendar_management", "regulatory_and_institutional_reporting"])
}),
Object.freeze({
canonical_domain_id: "learner_and_academic_records",
title: "Learner and Academic Records",
scope_summary: "Canonical student registry, cohort placements, verified academic transcripts, records exchange, and verifiable credentials.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["learner_records", "credentials_and_certification"]),
assigned_capabilities: Object.freeze(["learner_enrollment", "transcript_and_records_exchange", "credentials_and_certification"])
}),
Object.freeze({
canonical_domain_id: "child_safeguarding_and_transportation",
title: "Child Safeguarding and Transportation Protection",
scope_summary: "Guardian pickup custody verification, school transit handoff checkpoints, welfare holds, and immutable safeguarding escalation.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["child_safeguarding"]),
assigned_capabilities: Object.freeze(["custody_and_pickup_verification", "school_transportation_handoff_protection", "safeguarding_incident_escalation"])
}),
Object.freeze({
canonical_domain_id: "teaching_learning_and_curriculum",
title: "Teaching, Learning, and Curriculum",
scope_summary: "Syllabi, lesson delivery, classroom attendance roll calls, and self-paced offline/online mastery progression.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["teaching_and_curriculum", "classroom_attendance", "learning_progress"]),
assigned_capabilities: Object.freeze(["curriculum_and_lesson_planning", "classroom_attendance_tracking", "self_paced_learning_progress"])
}),
Object.freeze({
canonical_domain_id: "assessment_and_examination",
title: "Assessment and Examination",
scope_summary: "Formative quizzes, proctored examinations, rubric grading, and moderated score finalization.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["assessment"]),
assigned_capabilities: Object.freeze(["assessment_administration", "rubric_and_attempt_scoring", "grade_moderation"])
}),
Object.freeze({
canonical_domain_id: "laboratories_and_practical_learning",
title: "Laboratories and Practical Learning",
scope_summary: "Science/technical lab bookings, safety clearance checklists, practical experiments, and bench competency observations.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["laboratories_and_practical_learning"]),
assigned_capabilities: Object.freeze(["lab_session_scheduling", "practical_safety_clearance", "bench_observation_recording"])
}),
Object.freeze({
canonical_domain_id: "resources_and_content",
title: "Resources and Content",
scope_summary: "Offline-first OER bundles, textbooks, syllabus media packages, and content provenance manifests.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["resources_and_content"]),
assigned_capabilities: Object.freeze(["offline_content_bundle_packaging", "resource_catalog_indexing", "content_provenance_verification"])
}),
Object.freeze({
canonical_domain_id: "collaboration_and_community",
title: "Collaboration and Community",
scope_summary: "Moderated peer study groups, educator co-planning threads, and institutional community workspaces.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["collaboration"]),
assigned_capabilities: Object.freeze(["educator_co_planning", "moderated_peer_study_threads"])
}),
Object.freeze({
canonical_domain_id: "family_engagement_and_communication",
title: "Family Engagement and Communication",
scope_summary: "Low-data guardian notices, consent records, and caregiver-educator communication governed by safeguarding rules.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["family_communication"]),
assigned_capabilities: Object.freeze(["guardian_notices_and_alerts", "parental_consent_tracking", "caregiver_conference_logs"])
}),
Object.freeze({
canonical_domain_id: "ai_learning_and_teaching_companion",
title: "AI Learning and Teaching Companion",
scope_summary: "Policy-bounded AI study guidance, rubric drafting, and teacher assistance with child-safeguarding guardrails.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["ai_learning_companion"]),
assigned_capabilities: Object.freeze(["guardrailed_tutoring_sessions", "educator_rubric_drafting", "ai_guardrail_audit_logging"])
}),
Object.freeze({
canonical_domain_id: "institutional_operations",
title: "Institutional Operations",
scope_summary: "Campus facilities, device/textbook asset tracking, power/connectivity readiness, and daily operational checklists.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["institutional_operations"]),
assigned_capabilities: Object.freeze(["facility_and_asset_operations", "operational_readiness_checklists"])
}),
Object.freeze({
canonical_domain_id: "finance_and_bursary",
title: "Finance and Bursary",
scope_summary: "Tuition schedules, scholarship/bursary allocations, and auditable fee payment receipts.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["finance_and_bursary"]),
assigned_capabilities: Object.freeze(["tuition_and_bursary_accounting", "fee_receipt_recording"])
}),
Object.freeze({
canonical_domain_id: "integration_and_marketplace",
title: "Integration and Marketplace",
scope_summary: "Contract-bound third-party edtech connectors, SIS/LMS adapters, and vetted institutional app integrations.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
assigned_runtime_domain_ids: Object.freeze(["integration_and_marketplace"]),
assigned_capabilities: Object.freeze(["partner_connector_registration", "scoped_external_data_exchange"])
}),
Object.freeze({
canonical_domain_id: "security_and_trust",
title: "Security and Trust",
scope_summary: "UEP cryptographic authority, device key attestation, offline journal fencing, and tamper-evident audit verification.",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.PRODUCTION_READY,
assigned_runtime_domain_ids: Object.freeze(["security_and_trust"]),
assigned_capabilities: Object.freeze(["cryptographic_authority_enforcement", "device_trust_attestation", "tamper_evident_audit_verification"])
})
]);

export const OMNIED_AUTHORITATIVE_DOMAIN_CATALOGUE = Object.freeze({
  catalogue: "OM-D01..OM-D13",
  decided_on: "2026-12-15",
  decision_record: "docs/master-plan/EXECUTION-PROGRESS.md",
  canonical_product_domains_role: "ACCOUNTABILITY_UNITS"
});

export const DOMAIN_MAPPING_STATUS = Object.freeze({
  MAPPED: "MAPPED",
  MAPPED_BY_DECISION: "MAPPED_BY_DECISION",
  SPANS_MULTIPLE_LOGICAL_DOMAINS_BY_DECISION: "SPANS_MULTIPLE_LOGICAL_DOMAINS_BY_DECISION",
  CROSS_CUTTING_CONFIRMED: "CROSS_CUTTING_CONFIRMED",
  SPANS_MULTIPLE_LOGICAL_DOMAINS_PENDING_GOVERNANCE: "SPANS_MULTIPLE_LOGICAL_DOMAINS_PENDING_GOVERNANCE",
  CROSS_CUTTING_PENDING_GOVERNANCE: "CROSS_CUTTING_PENDING_GOVERNANCE",
  OWNERSHIP_PENDING_GOVERNANCE: "OWNERSHIP_PENDING_GOVERNANCE"
});

const OWNERSHIP_DECISION_RECORD = Object.freeze({
  decided_by: "Samuel Famous",
  decided_on: "2026-12-15",
  decision_record: "docs/master-plan/EXECUTION-PROGRESS.md"
});

/**
 * Ownership questions left by the catalogue decision, and how each was decided
 * (Samuel, 2026-12-15). A question with status OPEN must not be treated as
 * decided by code or evidence. Data classification and retention values are
 * separate governance inputs and are not decided by these answers.
 */
export const DOMAIN_OWNERSHIP_DECISIONS = Object.freeze([
  Object.freeze({
    question_id: "DOMAIN-OWN-01",
    summary: "Whether child safeguarding stays within OM-D10 or becomes a separately accountable domain.",
    logical_domain_ids: Object.freeze(["OM-D10"]),
    accountability_unit_ids: Object.freeze(["child_safeguarding_and_transportation", "institutional_operations"]),
    status: "DECIDED",
    resolution:
      "Safeguarding stays inside OM-D10 (no new domain identifier) as its own accountability unit. Its accountable owner is the institution's designated safeguarding lead, and it has its own data classification and retention, separate from institutional operations.",
    accountable_owner_role: Object.freeze({ child_safeguarding_and_transportation: "DESIGNATED_SAFEGUARDING_LEAD" }),
    ...OWNERSHIP_DECISION_RECORD
  }),
  Object.freeze({
    question_id: "DOMAIN-OWN-02",
    summary: "How teaching_learning_and_curriculum maps to OM-D02 (Learning and Curriculum) and OM-D03 (Teaching and Delivery).",
    logical_domain_ids: Object.freeze(["OM-D02", "OM-D03"]),
    accountability_unit_ids: Object.freeze(["teaching_learning_and_curriculum"]),
    status: "DECIDED",
    resolution:
      "Confirm the existing runtime split: OM-D02 owns curriculum, objectives, learning paths and learner progress (teaching_and_curriculum, learning_progress); OM-D03 owns lesson delivery and attendance (classroom_attendance).",
    ...OWNERSHIP_DECISION_RECORD
  }),
  Object.freeze({
    question_id: "DOMAIN-OWN-03",
    summary: "How family_engagement_and_communication maps to OM-D08 (Family Experience) and OM-D09 (Communication and Community); OM-D09 has no runtime module of its own.",
    logical_domain_ids: Object.freeze(["OM-D08", "OM-D09"]),
    accountability_unit_ids: Object.freeze(["family_engagement_and_communication"]),
    status: "DECIDED",
    resolution:
      "OM-D08 owns guardian-facing notices, consents and conferences (family_communication). OM-D09 owns institution-wide announcements and community messaging, built on the shared notification service. OM-D09 stays unbuilt until a pilot needs it.",
    deferred_logical_domain_ids: Object.freeze(["OM-D09"]),
    ...OWNERSHIP_DECISION_RECORD
  }),
  Object.freeze({
    question_id: "DOMAIN-OWN-04",
    summary: "Whether Security and Trust is confirmed as a cross-cutting shared capability rather than a domain in release evidence.",
    logical_domain_ids: Object.freeze([]),
    accountability_unit_ids: Object.freeze(["security_and_trust"]),
    status: "DECIDED",
    resolution:
      "Security and Trust is a cross-cutting shared capability, not a domain. Release evidence reports it separately from OM-D01..OM-D13.",
    ...OWNERSHIP_DECISION_RECORD
  })
]);

/** Ownership questions still open. Empty once every question is decided. */
export const OPEN_DOMAIN_OWNERSHIP_QUESTIONS = Object.freeze(
  DOMAIN_OWNERSHIP_DECISIONS.filter((q) => q.status === "OPEN")
);

function deriveAccountabilityUnitMappings() {
  const byUnit = new Map();
  for (const q of DOMAIN_OWNERSHIP_DECISIONS) {
    for (const unitId of q.accountability_unit_ids) {
      if (!byUnit.has(unitId)) byUnit.set(unitId, []);
      byUnit.get(unitId).push(q);
    }
  }
  return Object.freeze(
    OMNIED_CANONICAL_PRODUCT_DOMAINS.map((unit) => {
      const logical = [];
      let crossCutting = false;
      for (const runtimeId of unit.assigned_runtime_domain_ids) {
        const mapped = RUNTIME_TO_LOGICAL_DOMAIN_MAP[runtimeId];
        if (mapped === "CROSS_CUTTING_SECURITY_AND_TRUST") {
          crossCutting = true;
        } else if (mapped && !logical.includes(mapped)) {
          logical.push(mapped);
        }
      }
      const questions = byUnit.get(unit.canonical_domain_id) ?? [];
      const openQuestions = questions.filter((q) => q.status === "OPEN").map((q) => q.question_id);
      const decided = questions.filter((q) => q.status === "DECIDED").map((q) => q.question_id);
      const pending = openQuestions.length > 0 || (questions.length === 0 && (crossCutting || logical.length > 1));
      let status = DOMAIN_MAPPING_STATUS.MAPPED;
      if (crossCutting) status = pending ? DOMAIN_MAPPING_STATUS.CROSS_CUTTING_PENDING_GOVERNANCE : DOMAIN_MAPPING_STATUS.CROSS_CUTTING_CONFIRMED;
      else if (logical.length > 1) status = pending ? DOMAIN_MAPPING_STATUS.SPANS_MULTIPLE_LOGICAL_DOMAINS_PENDING_GOVERNANCE : DOMAIN_MAPPING_STATUS.SPANS_MULTIPLE_LOGICAL_DOMAINS_BY_DECISION;
      else if (openQuestions.length > 0) status = DOMAIN_MAPPING_STATUS.OWNERSHIP_PENDING_GOVERNANCE;
      else if (decided.length > 0) status = DOMAIN_MAPPING_STATUS.MAPPED_BY_DECISION;
      return Object.freeze({
        accountability_unit_id: unit.canonical_domain_id,
        logical_domain_ids: Object.freeze(logical.sort()),
        mapping_status: status,
        open_question_ids: Object.freeze(openQuestions),
        decided_question_ids: Object.freeze(decided)
      });
    })
  );
}

export const ACCOUNTABILITY_UNIT_TO_LOGICAL_DOMAIN_MAP = deriveAccountabilityUnitMappings();

/**
* Layer 2: Stable executable runtime domain module IDs registered on OmniEdDomainPlatform.
* Preserves existing runtime identifiers without conflating runtime modules with canonical product boundaries.
*/
export const OMNIED_RUNTIME_DOMAIN_IDS = Object.freeze([
"security_and_trust",
"identity_and_access",
"institution_governance",
"learner_records",
"child_safeguarding",
"teaching_and_curriculum",
"classroom_attendance",
"learning_progress",
"assessment",
"credentials_and_certification",
"laboratories_and_practical_learning",
"resources_and_content",
"collaboration",
"family_communication",
"ai_learning_companion",
"institutional_operations",
"finance_and_bursary",
"analytics_and_reporting",
"integration_and_marketplace"
]);

export const OMNIED_DOMAIN_TO_OFFLINE_TYPE_MAP = Object.freeze({
security_and_trust: "security_and_trust",
identity_and_access: "identity_and_access",
institution_governance: "institution_governance",
learner_records: "learner_records",
child_safeguarding: "child_safeguarding",
teaching_and_curriculum: "teaching_and_curriculum",
classroom_attendance: "classroom_attendance",
learning_progress: "learning_and_curriculum",
assessment: "assessment",
credentials_and_certification: "credentials_and_certification",
laboratories_and_practical_learning: "laboratories_and_practical_learning",
resources_and_content: "resources_and_content",
collaboration: "collaboration",
family_communication: "family_communication",
ai_learning_companion: "ai_learning_companion",
institutional_operations: "institutional_operations",
finance_and_bursary: "finance_and_bursary",
analytics_and_reporting: "analytics_and_reporting",
integration_and_marketplace: "integration_and_marketplace"
});

function createDefaultLifecycle(domainId) {
return Object.freeze({
initialize: async () => ({ initialized: true, domain_id: domainId }),
readiness: async () => ({ ready: true, domain_id: domainId }),
shutdown: async () => ({ stopped: true, domain_id: domainId })
});
}

function createDefaultHealth(critical) {
return Object.freeze({
check: async () => ({ healthy: true }),
critical_for_platform_readiness: critical
});
}

function buildRuntimeDomainRegistrations({ lifecycleOverrides = {}, healthOverrides = {} } = {}) {
const specs = [
{
domain_id: "security_and_trust",
canonical_domain_id: "security_and_trust",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.PRODUCTION_READY,
title: "Security, Cryptographic Trust & Attestation Runtime",
responsibility: "Provides UEP trust verification, device attestation checks, and tamper-evident audit anchoring.",
dependencies: { domains: [], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_trust_attestation: { version: "1.0.0", required_fields: ["tenant_id", "device_id", "attestation_digest"] }
},
queries: {
verify_trust_posture: { version: "1.0.0", required_fields: ["tenant_id", "device_id"] }
},
events: {
trust_attestation_recorded: { version: "1.0.0", required_fields: ["tenant_id", "device_id"] }
}
},
data_ownership: { namespaces: ["trust.attestations", "trust.audit_anchors"] },
authority: { decision_owner: "platform", policy_scope: "platform.security", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: true
},
{
domain_id: "identity_and_access",
canonical_domain_id: "identity_and_access",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Identity & Institutional Access Runtime",
responsibility: "Manages verified actor principals, institutional memberships, and role bindings.",
dependencies: { domains: ["security_and_trust"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
register_membership: { version: "1.0.0", required_fields: ["tenant_id", "institution_id", "actor_ref", "role"] },
revoke_membership: { version: "1.0.0", required_fields: ["tenant_id", "institution_id", "actor_ref", "reason"] }
},
queries: {
get_actor_membership: { version: "1.0.0", required_fields: ["tenant_id", "actor_ref"] }
},
events: {
membership_changed: { version: "1.0.0", required_fields: ["tenant_id", "actor_ref"] }
}
},
data_ownership: { namespaces: ["identity.accounts", "identity.memberships", "identity.roles"] },
authority: { decision_owner: "institution", policy_scope: "institution.identity", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: true
},
{
domain_id: "institution_governance",
canonical_domain_id: "institution_governance",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Institution Governance & Policy Runtime",
responsibility: "Governs institutional policy sets, approval quorums, academic terms, and delegated authority revisions.",
dependencies: { domains: ["identity_and_access"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
publish_policy_revision: { version: "1.0.0", required_fields: ["tenant_id", "institution_id", "policy_key", "revision"] },
record_policy_approval: { version: "1.0.0", required_fields: ["tenant_id", "institution_id", "policy_key", "revision", "rules"] },
configure_academic_term: { version: "1.0.0", required_fields: ["tenant_id", "institution_id", "term_id", "starts_at", "ends_at"] }
},
queries: {
get_active_policy: { version: "1.0.0", required_fields: ["tenant_id", "policy_key"] }
},
events: {
policy_published: { version: "1.0.0", required_fields: ["tenant_id", "policy_key", "revision"] }
}
},
data_ownership: { namespaces: ["governance.policies", "governance.approvals", "governance.calendar"] },
authority: { decision_owner: "institution", policy_scope: "institution.governance", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: true
},
{
domain_id: "learner_records",
canonical_domain_id: "learner_and_academic_records",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Learner Registry & Academic Records Runtime",
responsibility: "Maintains canonical learner enrollments, cohort placements, transfer records, and verified transcripts.",
dependencies: { domains: ["identity_and_access", "institution_governance"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
enroll_learner: { version: "1.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "cohort_id"] },
record_transcript_entry: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "term_id", "entry_ref"] }
},
queries: {
get_learner_profile: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] }
},
events: {
learner_enrolled: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "cohort_id"] }
}
},
data_ownership: { namespaces: ["records.enrollments", "records.transcripts", "records.profiles"] },
authority: { decision_owner: "institution", policy_scope: "institution.records", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: true
},
{
domain_id: "child_safeguarding",
canonical_domain_id: "child_safeguarding_and_transportation",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Child Safeguarding & Transportation Protection Runtime",
responsibility: "Enforces verified guardian pickup custody, transit boarding/dropoff checkpoints, welfare holds, and safeguarding escalations.",
dependencies: { domains: ["identity_and_access", "learner_records"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_pickup_handoff: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "guardian_ref", "pickup_code"] },
record_transit_checkpoint: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "route_id", "checkpoint_type"] },
log_safeguarding_incident: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "incident_id", "severity"] }
},
queries: {
verify_custody_clearance: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "guardian_ref"] }
},
events: {
safeguarding_alert_raised: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "incident_id"] }
}
},
data_ownership: { namespaces: ["safeguarding.custody", "safeguarding.transportation", "safeguarding.incidents", "safeguarding.audit"] },
authority: { decision_owner: "institution", policy_scope: "institution.safeguarding", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: true
},
{
domain_id: "teaching_and_curriculum",
canonical_domain_id: "teaching_learning_and_curriculum",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Teaching & Curriculum Planning Runtime",
responsibility: "Manages syllabi, lesson plans, and instructional units across terms and cohorts.",
dependencies: { domains: ["identity_and_access", "institution_governance"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_lesson_plan: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "educator_ref", "lesson_id", "plan_revision", "title"] },
publish_curriculum_unit: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "unit_id", "subject_code", "grade_band"] }
},
queries: {
get_lesson_plan: { version: "1.0.0", required_fields: ["tenant_id", "lesson_id"] }
},
events: {
lesson_plan_recorded: { version: "1.0.0", required_fields: ["tenant_id", "lesson_id", "plan_revision"] }
}
},
data_ownership: { namespaces: ["teaching.lesson_plans", "teaching.syllabi"] },
authority: { decision_owner: "institution", policy_scope: "institution.teaching", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "classroom_attendance",
canonical_domain_id: "teaching_learning_and_curriculum",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Classroom Attendance & Presence Capability Module",
responsibility: "Captures session roll calls, excused absences, and punctuality evidence within Teaching, Learning, and Curriculum.",
dependencies: { domains: ["identity_and_access", "learner_records"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_attendance_mark: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "session_id", "learner_ref", "status"] }
},
queries: {
get_session_attendance: { version: "1.0.0", required_fields: ["tenant_id", "session_id"] }
},
events: {
attendance_marked: { version: "1.0.0", required_fields: ["tenant_id", "session_id", "learner_ref", "status"] }
}
},
data_ownership: { namespaces: ["attendance.sessions", "attendance.roll_calls"] },
authority: { decision_owner: "institution", policy_scope: "institution.attendance", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "learning_progress",
canonical_domain_id: "teaching_learning_and_curriculum",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Learning Progress & Mastery Capability Module",
responsibility: "Tracks learner module completion, formative skill mastery, and offline study activity.",
dependencies: { domains: ["learner_records", "teaching_and_curriculum"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_learning_progress: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "module_id", "completion_pct"] }
},
queries: {
get_learner_mastery: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] }
},
events: {
mastery_updated: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "module_id"] }
}
},
data_ownership: { namespaces: ["learning.modules", "learning.mastery", "learning.activity"] },
authority: { decision_owner: "institution", policy_scope: "institution.learning", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "assessment",
canonical_domain_id: "assessment_and_examination",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Assessment & Examination Runtime",
responsibility: "Administers evaluations, rubric grading, attempt scoring, and moderated grade finalization.",
dependencies: { domains: ["learner_records", "teaching_and_curriculum"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_score: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "assessment_id", "learner_ref", "attempt_number", "score"] }
},
queries: {
get_assessment_scores: { version: "1.0.0", required_fields: ["tenant_id", "assessment_id"] }
},
events: {
score_recorded: { version: "1.0.0", required_fields: ["tenant_id", "assessment_id", "learner_ref", "score"] }
}
},
data_ownership: { namespaces: ["assessment.definitions", "assessment.scores", "assessment.rubrics"] },
authority: { decision_owner: "institution", policy_scope: "institution.assessment", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "credentials_and_certification",
canonical_domain_id: "learner_and_academic_records",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Credentials & Verifiable Certification Capability Module",
responsibility: "Issues institutional certificates, competency badges, and completion attestations within Learner & Academic Records.",
dependencies: { domains: ["learner_records", "assessment", "institution_governance"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
issue_credential: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "credential_code", "issued_at"] }
},
queries: {
verify_credential: { version: "1.0.0", required_fields: ["tenant_id", "credential_id"] }
},
events: {
credential_issued: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "credential_id"] }
}
},
data_ownership: { namespaces: ["credentials.awards", "credentials.badges", "credentials.verifications"] },
authority: { decision_owner: "institution", policy_scope: "institution.credentials", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "laboratories_and_practical_learning",
canonical_domain_id: "laboratories_and_practical_learning",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Laboratories & Practical Learning Contract Module",
responsibility: "Manages practical lab sessions, safety clearance checks, and bench observation records.",
dependencies: { domains: ["learner_records", "teaching_and_curriculum"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_lab_observation: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "lab_session_id", "learner_ref", "safety_cleared"] }
},
queries: {
get_lab_session: { version: "1.0.0", required_fields: ["tenant_id", "lab_session_id"] }
},
events: {
lab_observation_recorded: { version: "1.0.0", required_fields: ["tenant_id", "lab_session_id", "learner_ref"] }
}
},
data_ownership: { namespaces: ["labs.sessions", "labs.observations", "labs.safety_clearances"] },
authority: { decision_owner: "institution", policy_scope: "institution.laboratories", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "resources_and_content",
canonical_domain_id: "resources_and_content",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Resources & Offline Content Contract Module",
responsibility: "Manages OER packages, offline syllabus bundles, and verified educational resource manifests.",
dependencies: { domains: ["institution_governance", "teaching_and_curriculum"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
register_content_bundle: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "bundle_id", "content_digest", "subject_code"] }
},
queries: {
get_content_bundle: { version: "1.0.0", required_fields: ["tenant_id", "bundle_id"] }
},
events: {
content_bundle_registered: { version: "1.0.0", required_fields: ["tenant_id", "bundle_id"] }
}
},
data_ownership: { namespaces: ["resources.bundles", "resources.catalog", "resources.manifests"] },
authority: { decision_owner: "institution", policy_scope: "institution.resources", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "collaboration",
canonical_domain_id: "collaboration_and_community",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Collaboration & Community Runtime",
responsibility: "Supports moderated study groups, peer review notes, and educator co-planning threads.",
dependencies: { domains: ["identity_and_access", "teaching_and_curriculum"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
post_collaboration_note: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "thread_id", "contributor_ref", "note_seq", "summary"] }
},
queries: {
list_thread_notes: { version: "1.0.0", required_fields: ["tenant_id", "thread_id"] }
},
events: {
collaboration_note_posted: { version: "1.0.0", required_fields: ["tenant_id", "thread_id", "note_seq"] }
}
},
data_ownership: { namespaces: ["collaboration.threads", "collaboration.notes", "collaboration.groups"] },
authority: { decision_owner: "institution", policy_scope: "institution.collaboration", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "family_communication",
canonical_domain_id: "family_engagement_and_communication",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Family Engagement & Communication Runtime",
responsibility: "Delivers guardian notices, consent acknowledgments, and caregiver conference logs under safeguarding rules.",
dependencies: { domains: ["identity_and_access", "learner_records", "child_safeguarding"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_family_notice: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "guardian_ref", "learner_ref", "notice_ref", "topic"] }
},
queries: {
list_family_notices: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] }
},
events: {
family_notice_recorded: { version: "1.0.0", required_fields: ["tenant_id", "guardian_ref", "notice_ref"] }
}
},
data_ownership: { namespaces: ["family.notices", "family.consents", "family.conferences"] },
authority: { decision_owner: "institution", policy_scope: "institution.family", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "ai_learning_companion",
canonical_domain_id: "ai_learning_and_teaching_companion",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "AI Learning & Teaching Companion Contract Module",
responsibility: "Provides policy-bounded tutoring hints, rubric drafts, and study explanations with full safeguarding audit logs.",
dependencies: { domains: ["identity_and_access", "teaching_and_curriculum", "learning_progress", "child_safeguarding"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_ai_interaction: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "actor_ref", "session_id", "prompt_digest"] }
},
queries: {
get_ai_session_summary: { version: "1.0.0", required_fields: ["tenant_id", "session_id"] }
},
events: {
ai_interaction_logged: { version: "1.0.0", required_fields: ["tenant_id", "session_id", "actor_ref"] }
}
},
data_ownership: { namespaces: ["ai.sessions", "ai.recommendations", "ai.guardrail_logs"] },
authority: { decision_owner: "institution", policy_scope: "institution.ai", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "institutional_operations",
canonical_domain_id: "institutional_operations",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Institutional Operations & Facilities Runtime",
responsibility: "Tracks campus facilities, textbook/device inventory, maintenance tasks, and operational checklists.",
dependencies: { domains: ["identity_and_access", "institution_governance"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_operations_task: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "facility_ref", "task_code", "cycle_ref", "status_label"] }
},
queries: {
list_operations_tasks: { version: "1.0.0", required_fields: ["tenant_id", "facility_ref"] }
},
events: {
operations_task_recorded: { version: "1.0.0", required_fields: ["tenant_id", "facility_ref", "task_code"] }
}
},
data_ownership: { namespaces: ["operations.facilities", "operations.tasks", "operations.inventory"] },
authority: { decision_owner: "institution", policy_scope: "institution.operations", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "finance_and_bursary",
canonical_domain_id: "finance_and_bursary",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Finance & Bursary Contract Module",
responsibility: "Records fee assessments, bursary awards, and offline/online payment receipts.",
dependencies: { domains: ["identity_and_access", "learner_records", "institution_governance"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
record_fee_receipt: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "learner_ref", "receipt_ref", "amount_minor", "currency"] }
},
queries: {
get_learner_fee_balance: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref"] }
},
events: {
fee_receipt_recorded: { version: "1.0.0", required_fields: ["tenant_id", "learner_ref", "receipt_ref"] }
}
},
data_ownership: { namespaces: ["finance.tuition_ledgers", "finance.bursaries", "finance.receipts"] },
authority: { decision_owner: "institution", policy_scope: "institution.finance", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "analytics_and_reporting",
canonical_domain_id: "institution_governance",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Institutional Analytics & Regulatory Reporting Capability Module",
responsibility: "Produces privacy-scoped cohort indicators, attendance/mastery summaries, and ministry/district compliance reports.",
dependencies: { domains: ["learner_records", "classroom_attendance", "learning_progress", "assessment"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
generate_compliance_report: { version: "1.0.0", required_fields: ["tenant_id", "institution_id", "report_code", "period_ref"] }
},
queries: {
get_cohort_indicators: { version: "1.0.0", required_fields: ["tenant_id", "cohort_id"] }
},
events: {
compliance_report_generated: { version: "1.0.0", required_fields: ["tenant_id", "report_code", "period_ref"] }
}
},
data_ownership: { namespaces: ["analytics.aggregates", "analytics.exports", "analytics.compliance_reports"] },
authority: { decision_owner: "institution", policy_scope: "institution.analytics", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE, EXECUTION_MODES.OFFLINE],
critical: false
},
{
domain_id: "integration_and_marketplace",
canonical_domain_id: "integration_and_marketplace",
implementation_status: DOMAIN_IMPLEMENTATION_STATUS.CORE_IMPLEMENTED,
title: "Integration & Marketplace Contract Module",
responsibility: "Governs external SIS/LMS connectors and vetted third-party educational app integrations.",
dependencies: { domains: ["security_and_trust", "institution_governance"], platform_services: ["uep_trust", "local_journal", "offline_sync"] },
capabilities: {
commands: {
register_external_connector: { version: "2.0.0", required_fields: ["tenant_id", "institution_id", "connector_id", "vendor_ref", "scope_digest"] }
},
queries: {
get_external_connector: { version: "1.0.0", required_fields: ["tenant_id", "connector_id"] }
},
events: {
external_connector_registered: { version: "1.0.0", required_fields: ["tenant_id", "connector_id"] }
}
},
data_ownership: { namespaces: ["integrations.connectors", "integrations.marketplace_apps"] },
authority: { decision_owner: "institution", policy_scope: "institution.integrations", requires_uep_authorization: true, can_self_authorize: false },
execution_modes: [EXECUTION_MODES.ONLINE],
critical: false
}
];

return specs.map((spec) => {
const contract = validateDomainRegistrationContract({
domain_id: spec.domain_id,
contract_version: "1.0.0",
dependencies: spec.dependencies,
capabilities: spec.capabilities,
data_ownership: spec.data_ownership,
authority: spec.authority,
execution_modes: spec.execution_modes,
lifecycle: lifecycleOverrides[spec.domain_id] ?? createDefaultLifecycle(spec.domain_id),
health: healthOverrides[spec.domain_id] ?? createDefaultHealth(spec.critical)
});

return Object.freeze({
domain_id: spec.domain_id,
canonical_domain_id: spec.canonical_domain_id,
implementation_status: spec.implementation_status,
title: spec.title,
responsibility: spec.responsibility,
critical_for_platform_readiness: spec.critical,
contract
});
});
}

export function createOmniEdDomainCatalog(options = {}) {
const runtimeRegistrations = buildRuntimeDomainRegistrations(options);
const runtimeById = new Map(runtimeRegistrations.map((entry) => [entry.domain_id, entry]));
const canonicalById = new Map(OMNIED_CANONICAL_PRODUCT_DOMAINS.map((c) => [c.canonical_domain_id, c]));

function listCanonicalProductDomains() {
return OMNIED_CANONICAL_PRODUCT_DOMAINS;
}

function getCanonicalProductDomain(canonicalDomainId) {
return canonicalById.get(canonicalDomainId) ?? null;
}

function listDomains() {
return Object.freeze(runtimeRegistrations.slice());
}

function getDomain(domainId) {
    const mod = runtimeById.get(domainId);
    if (!mod) return null;
    return Object.freeze({
      ...mod,
      logical_domain_id: RUNTIME_TO_LOGICAL_DOMAIN_MAP[mod.domain_id] ?? "OM-D01",
    });
  }

function listRuntimeDomainsForCanonical(canonicalDomainId) {
return Object.freeze(
runtimeRegistrations.filter((entry) => entry.canonical_domain_id === canonicalDomainId)
);
}

function registerAllOnPlatform(platform) {
if (!platform || typeof platform.registerDomain !== "function") {
throw new TypeError("A valid OmniEd domain platform or registry is required.");
}
const registered = [];
for (const entry of runtimeRegistrations) {
registered.push(platform.registerDomain(entry.contract));
}
return Object.freeze(registered);
}

const logicalById = new Map(OMNIED_RECONCILED_LOGICAL_DOMAINS.map((l) => [l.logical_domain_id, l]));
  function listLogicalDomains() {
    return OMNIED_RECONCILED_LOGICAL_DOMAINS;
  }
  function getLogicalDomain(logicalDomainId) {
    return logicalById.get(logicalDomainId) ?? null;
  }
  function listRuntimeDomainsForLogicalDomain(logicalDomainId) {
    const entry = logicalById.get(logicalDomainId);
    if (!entry) return Object.freeze([]);
    return Object.freeze(entry.runtime_domain_ids.map((id) => getDomain(id)).filter(Boolean));
  }
  return Object.freeze({
    reconciled_logical_domain_ids: OMNIED_RECONCILED_LOGICAL_DOMAIN_IDS,
    listLogicalDomains,
    getLogicalDomain,
    listRuntimeDomainsForLogicalDomain,
canonical_product_domain_ids: OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS,
runtime_domain_ids: OMNIED_RUNTIME_DOMAIN_IDS,
offline_type_map: OMNIED_DOMAIN_TO_OFFLINE_TYPE_MAP,
listCanonicalProductDomains,
getCanonicalProductDomain,
listDomains,
getDomain,
listRuntimeDomainsForCanonical,
registerAllOnPlatform
});
}

