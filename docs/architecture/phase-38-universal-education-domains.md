# Phase 38: Universal Education Domain Architecture (3-Layer Model)

## Overview

Phase 38 establishes the complete, governed operating architecture for **OmniEd** on top of the **Universal Education Protocol (UEP)** cryptographic trust, offline local action journaling, and domain runtime foundation (Phases 1–37).

To prevent conflating executable runtime modules with complete product boundaries or pretending contract-defined modules are production-ready, the architecture enforces an explicit **three-layer separation**:

1. **Canonical Product Domains (15 domains):** Define OmniEd's complete functional and institutional product scope.
2. **Runtime Domain Registrations (19 modules):** Executable modules registered on `OmniEdDomainPlatform` with disjoint owned data namespaces, topological lifecycle dependencies, offline runtime mappings, and explicit `implementation_status` (`PRODUCTION_READY`, `CORE_IMPLEMENTED`, `CONTRACT_DEFINED`).
3. **Product Capability Areas & Shared Services (12 capability areas + 6 shared services):** User- and institution-facing operational workflows and cross-cutting platform services governed by explicit domain interoperability contracts.

---

## Layer 1: The 15 Canonical Product Domains

| # | Canonical Domain ID | Title | Implementation Status | Assigned Runtime Modules | Core Responsibilities |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `identity_and_access` | Identity and Access | `CORE_IMPLEMENTED` | `identity_and_access` | Actor authentication bindings, institutional memberships, role assignments, device trust lifecycle |
| 2 | `institution_governance` | Institution Governance | `CORE_IMPLEMENTED` | `institution_governance`, `analytics_and_reporting` | Policy revision quorums, academic terms, authority revisions, regulatory compliance reporting |
| 3 | `learner_and_academic_records` | Learner and Academic Records | `CORE_IMPLEMENTED` | `learner_records`, `credentials_and_certification` | Student enrollment, cohort placements, verified transcripts, records exchange, verifiable credentials |
| 4 | `child_safeguarding_and_transportation` | Child Safeguarding and Transportation Protection | `CORE_IMPLEMENTED` | `child_safeguarding` | Guardian pickup custody verification, transit boarding/dropoff checkpoints, welfare holds, incident escalation |
| 5 | `teaching_learning_and_curriculum` | Teaching, Learning, and Curriculum | `CORE_IMPLEMENTED` | `teaching_and_curriculum`, `classroom_attendance`, `learning_progress` | Syllabi, lesson delivery, classroom attendance roll calls, self-paced offline/online mastery progression |
| 6 | `assessment_and_examination` | Assessment and Examination | `CORE_IMPLEMENTED` | `assessment` | Formative quizzes, proctored examinations, rubric grading, moderated score finalization |
| 7 | `laboratories_and_practical_learning` | Laboratories and Practical Learning | `CONTRACT_DEFINED` | `laboratories_and_practical_learning` | Lab session scheduling, safety clearance checklists, bench competency observations |
| 8 | `resources_and_content` | Resources and Content | `CONTRACT_DEFINED` | `resources_and_content` | Offline-first OER bundles, textbooks, syllabus media packages, content provenance manifests |
| 9 | `collaboration_and_community` | Collaboration and Community | `CORE_IMPLEMENTED` | `collaboration` | Moderated peer study groups, educator co-planning threads, institutional community workspaces |
| 10 | `family_engagement_and_communication` | Family Engagement and Communication | `CORE_IMPLEMENTED` | `family_communication` | Low-data guardian notices, parental consent tracking, caregiver conference logs |
| 11 | `ai_learning_and_teaching_companion` | AI Learning and Teaching Companion | `CONTRACT_DEFINED` | `ai_learning_companion` | Policy-bounded AI tutoring, rubric drafting, teacher assistance with child-safeguarding guardrails |
| 12 | `institutional_operations` | Institutional Operations | `CORE_IMPLEMENTED` | `institutional_operations` | Campus facilities, device/textbook asset tracking, operational readiness checklists |
| 13 | `finance_and_bursary` | Finance and Bursary | `CONTRACT_DEFINED` | `finance_and_bursary` | Tuition schedules, scholarship/bursary allocations, auditable fee payment receipts |
| 14 | `integration_and_marketplace` | Integration and Marketplace | `CONTRACT_DEFINED` | `integration_and_marketplace` | Contract-bound external SIS/LMS connectors, vetted institutional app integrations |
| 15 | `security_and_trust` | Security and Trust | `PRODUCTION_READY` | `security_and_trust` | UEP cryptographic authority enforcement, device key attestation, tamper-evident audit verification |

---

## Layer 2: Runtime Domain Registrations & Governance Invariants

Every runtime module in `src/domain/omnied-domain-catalog.mjs` is validated via `validateDomainRegistrationContract()` and registered on `OmniEdDomainPlatform`:

- **Zero Unilateral Authority:** Every module sets `authority.requires_uep_authorization = true` and `authority.can_self_authorize = false`.
- **Disjoint Data Ownership:** Each module owns exclusive data namespaces (e.g., `trust.*`, `identity.*`, `governance.*`, `records.*`, `safeguarding.*`, `teaching.*`, `attendance.*`, `learning.*`, `assessment.*`, `credentials.*`, `labs.*`, `resources.*`, `collaboration.*`, `family.*`, `ai.*`, `operations.*`, `finance.*`, `analytics.*`, `integrations.*`). Cross-domain writes fail closed with `CROSS_DOMAIN_WRITE_FORBIDDEN`.
- **Deterministic Topological Lifecycle:** `security_and_trust` initializes first, followed by `identity_and_access`, `institution_governance`, `learner_records`, `child_safeguarding`, and dependent academic/operational modules. Shutdown executes in strict reverse dependency order.
- **Offline Provisional Capture:** Offline-capable modules bridge through `executeOfflineDomainCommand()` to the SQLite local action journal with `authoritative_acceptance: false` until reconciled against UEP server dispositions.

---

## Layer 3: Product Capability Areas, Shared Services & Interoperability

### 12 Product-Facing Capability Areas (`src/domain/omnied-capability-map.mjs`)
1. `identity_and_institutional_access`
2. `institutional_governance_and_policy`
3. `learner_enrollment_and_records`
4. `child_safeguarding_and_custody`
5. `curriculum_and_lesson_delivery`
6. `classroom_attendance_and_presence`
7. `self_paced_learning_and_mastery`
8. `assessment_and_grading`
9. `credentials_and_verifiable_awards`
10. `laboratories_and_practical_sessions`
11. `family_and_ai_learning_support`
12. `operations_finance_and_ecosystem_integrations`

### 6 Standardized Shared Services (`src/domain/omnied-shared-services.mjs`)
- **`identity`:** Tenant- and institution-scoped actor verification.
- **`authorization`:** Fail-closed UEP policy evaluation with evidence reference tracking.
- **`notifications`:** Policy-authorized, low-data-capable outbound guardian/staff notices.
- **`search`:** Namespace-gated (`dataBoundary.guardRead`) tenant-scoped search queries.
- **`files`:** Owner-namespace write/read enforcement with SHA-256 content digests and strict tenant isolation.
- **`audit`:** Immutable, frozen cross-domain audit log entries across every shared service and interoperability invocation.

### Explicit Interoperability Bus (`src/domain/omnied-interoperability.mjs`)
- Rejects undeclared dependencies (`UNDECLARED_DOMAIN_DEPENDENCY`), self-contracts (`SELF_INTEROP_FORBIDDEN`), unowned namespaces, and consumer spoofing (`INTEROP_CONSUMER_MISMATCH`).
- Enforces field-level projection (`allowed_fields`) on cross-domain queries so sensitive internal attributes are stripped before crossing domain boundaries.

---

## Verification

- `tests/domain/phase38-1-2-omnied-domain-catalog.test.mjs`: Canonical product domain separation, runtime registrations, namespace disjointness, and topological startup/shutdown.
- `tests/domain/phase38-3-capability-mapping.test.mjs`: Full coverage of all 12 capability areas across all 15 canonical product domains and 19 runtime modules.
- `tests/domain/phase38-4-5-shared-services-and-interop.test.mjs`: Shared services isolation and interoperability contract enforcement.
- `tests/domain/phase38-6-domain-conformance.test.mjs`: End-to-end conformance across all 15 canonical product domains and 19 runtime modules (< 4 KB low-data payloads, UEP authorization, offline capture, and namespace isolation).

