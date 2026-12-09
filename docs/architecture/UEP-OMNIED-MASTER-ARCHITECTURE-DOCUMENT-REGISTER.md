# UEP and OmniEd Master Architecture Document Completion Register

**Document ID:** UEP-OMNIED-MASTER-ARCHITECTURE-DOCUMENT-REGISTER
**Version:** 0.1.0
**Status:** Proposed — Architecture Documentation Control
**Date:** 2026-11-18
**Purpose:** Authoritative working inventory for completing, reconciling and verifying UEP and OmniEd architecture documentation.

---

# 1. Purpose and governing rules

This register tracks all required architecture documents, architecture decisions, specifications, dependencies and verification work for the Universal Education Protocol (UEP) and OmniEd.

The register exists to prevent:

- Architecture decisions remaining only in conversation history.
- Required specifications being overlooked.
- Duplicate documents being created.
- Conflicting architecture requirements.
- UEP and OmniEd responsibilities being mixed.
- Existing documents being unnecessarily rewritten.
- Proposed decisions being incorrectly marked approved.
- Documents being declared complete without verification.

## 1.1 Documentation principles

1. UEP defines technology-independent universal protocol contracts.
2. OmniEd defines the education operating platform and its domain-specific implementations.
3. OmniEd MUST implement UEP without redefining or weakening its universal requirements.
4. Independent vendors MUST be able to implement UEP without depending on OmniEd source code.
5. Existing document identifiers MUST NOT be casually changed or renumbered.
6. Existing architecture decisions MUST be preserved and reconciled.
7. Every normative requirement MUST be traceable to verification evidence.
8. Document completion and formal governance approval are separate states.
9. Every required architecture document MUST eventually exist as an actual Markdown file.
10. No document is considered verified solely because its title or outline exists.

# 2. Document status definitions

| Status | Meaning |
|---|---|
| Existing — Review Required | File exists, but full consistency and completeness review remains. |
| Drafted in Conversation | Full or substantial content has been authored here but not confirmed saved locally. |
| Authoring Required | Required specification has not yet been established as a complete file. |
| Reconciliation Required | Existing documents need cross-document alignment. |
| Verification Required | Content exists but acceptance and conformance evidence remain outstanding. |
| Complete — Verified | File exists, required content is present, dependencies are reconciled and checks pass. |
| Approved | Formal governance approval has been recorded with evidence. |
| Deferred | Explicitly postponed with an owner and reason. |

A document MUST NOT be marked Approved merely because it is Complete — Verified.

# 3. UEP foundational architecture documents

| ID | Document | Current known state | Required action |
|---|---|---|---|
| UEP-001 | UEP Constitution | Existing, v0.2.0 | Review authority hierarchy, normative language, constitutional invariants and jurisdictional adaptation. |
| UEP-002 | Identity and Tenancy Architecture | Existing, v0.2.0 | Reconcile identity, person/account separation, tenant boundaries, institutional ownership and membership semantics. |
| UEP-003 | Authorization and Policy Architecture | Existing | Reconcile with ADR-005, delegation, RBAC/ABAC/ReBAC and decision evidence. |
| UEP-004 | Event and Audit Architecture | Existing, v0.2.0 | Reconcile event identity, audit evidence, provenance, lifecycle, ordering and retention. |
| UEP-005 | Offline and Synchronization Architecture | Existing, v0.2.0; proposed for architecture review | Review the expanded offline contract against ADR-006, ADR-007, ADR-008, ADR-009, ADR-012 and ADR-019; verify grant scope and freshness, cryptographic and device trust, event-time evidence, synchronization and reconciliation lifecycle, revocation and commit-time enforcement, institutional ownership, safeguarding, privacy and data rights, retention and disposition, edge-runtime boundaries, all 32 verification scenarios in section 17, and decision-specific closure evidence for all ten open decisions in section 19.1. Governance approval and conformance evidence remain outstanding. |
| UEP-006 | Integration and Interoperability Architecture | Existing, short specification | Expand contract identity, compatibility, versioning and independent implementation requirements. |
| UEP-007 | Deployment and Infrastructure Architecture | Existing, short specification | Reconcile trust boundaries, deployment profiles, edge and production topology. |
| UEP-008 | Threat Model and Security Risk Register | Existing | Review risks against all UEP and OmniEd domains; add controls and verification references. |
| UEP-009 | Conformance and Verification Specification | Existing | Populate requirement-to-test traceability and independent vendor evidence requirements. |
| UEP-010 | OmniEd Architecture Governance Baseline | Existing | Complete document governance, domain reconciliation and architecture closure tracking. |
| UEP-011 | Safeguarding Architecture | Existing, substantial specification | Reconcile mandatory CST coverage, physical alerts, handover, offline operation and institutional accountability. |
| UEP-012 | Privacy and Data Protection Architecture | Existing, short specification | Expand lifecycle, rights, retention, deletion, processors, backups and AI data processing. |
| UEP-013 | Reliability and Resilience Architecture | Existing, short specification | Expand recovery, continuity, queue recovery, SLO/RPO/RTO and verification. |

# 4. UEP Architecture Decision Records

The following ADRs already have identified files. Their decision status must remain distinct from their authoring status.

| ADR | Decision | Current decision status | Required action |
|---|---|---|---|
| UEP-ADR-001 | Constitutional authority hierarchy | Established constitutional requirement; formal ADR approval unverified | Verify formal governance approval evidence and decision date; canonical file existence does not establish approval. |
| UEP-ADR-002 | Tenant and institutional ownership semantics | Established architectural requirement; formal ADR approval unverified | Verify ownership, custody, controller and institutional boundaries, together with formal approval evidence. |
| UEP-ADR-003 | Mandatory dedicated Classroom Safeguarding Terminal coverage | Established mandatory safeguarding requirement; formal ADR approval unverified | Reconcile equivalent-device language and physical alert requirements; separately verify formal approval evidence. |
| UEP-ADR-004 | Canonical command, event and query envelope | Open | Verify complete contract and conformance tests. |
| UEP-ADR-005 | Authorization policy evaluation and decision evidence | Open | Reconcile with authorization architecture and ADR-002/007. |
| UEP-ADR-006 | Event ordering, idempotency and conflict semantics | Open | Verify ordering, duplicate, conflict and reconciliation contracts. |
| UEP-ADR-007 | Offline authorization grant format and freshness limits | Open | Verify grant format, risk profiles, revocation and clock uncertainty. |
| UEP-ADR-008 | Cryptographic key and device credential lifecycle | Open | Complete full source review and verify cryptographic lifecycle requirements. |
| UEP-ADR-009 | Privacy classification and retention schedules | Open | Reconcile retention, deletion, legal holds and data rights. |
| UEP-ADR-010 | Cross-institution data exchange authority | Open | Strengthen recipient accountability and ownership transfer semantics. |
| UEP-ADR-011 | CST enrollment and health contract | Open for implementation detail | Reconcile with ADR-003 and safeguarding architecture. |
| UEP-ADR-012 | Local runtime and edge deployment profile | Open | Verify offline authority, edge isolation and decommissioning. |
| UEP-ADR-013 | Integration contract versioning and conformance | Open | Verify semantic compatibility, migrations and independent conformance. |
| UEP-ADR-014 | Extension sandbox and permission model | Open | Strengthen sandbox assurance and software supply-chain controls. |
| UEP-ADR-015 | Reliability SLO, RPO and RTO profiles | Open | Verify recovery objectives, workflow criticality and operational evidence. |
| UEP-ADR-016 | Data portability and export format | Open | Verify completeness, integrity, ownership and import validation. |
| UEP-ADR-017 | AI model governance and evaluation profile | Open | Strengthen high-impact decision safeguards, evaluation and provider governance. |
| UEP-ADR-018 | Production deployment topology and trust boundaries | Open | Verify privileged access, isolation, key boundaries and recovery. |
| UEP-ADR-019 | Authorization revocation consistency and commit-time enforcement | Open | Verify authority-scoped dependency revisions, revision authenticity and freshness, decision-obligation enforcement, event-time versus reconciliation-time treatment, commit-time enforcement, distributed consistency, offline behavior and conformance evidence. |
| UEP-ADR-020 | Explicit resource scope and independently authorized principals | Proposed | Reconcile explicit resource ownership, independent person and service principal authority, tenant-bound institutional and platform/system scope, evidence compatibility and scope-isolation conformance. |
| UEP-ADR-021 | Production trust boundaries and runtime assurance | Proposed | Reconcile controlled production composition, explicit dependency contracts, independent provider assurance, persistence lifecycle ownership, four-plane readiness, fail-closed boundaries, recovery assurance and adversarial conformance. |

All 21 identified ADRs require a final dependency, normative requirement and conformance review. ADR decision status and formal adoption evidence remain governed by the canonical UEP Architecture Decision Register.

# 5. OmniEd domain architecture documents

These are platform-level specifications. They MUST use UEP contracts rather than redefine universal protocol semantics.

## 5.1 Core institutional and education domains

| Proposed document | Status | Required scope |
|---|---|---|
| OMNIED-PEOPLE-ADMISSIONS-ENROLLMENT-AND-ATTENDANCE-ARCHITECTURE.md | Drafted in Conversation | Person lifecycle, admissions, enrollment, attendance, identity resolution, memberships and institutional transitions. |
| OMNIED-INSTITUTIONAL-GOVERNANCE-AND-ORGANIZATION-ARCHITECTURE.md | Drafted in Conversation | Institutional structures, governance bodies, staff appointments, delegation, decision authority and organizational workflows. |
| OMNIED-LEARNING-CURRICULUM-AND-INSTRUCTIONAL-DELIVERY-ARCHITECTURE.md | Drafted in Conversation | Curriculum, learning paths, pedagogy, instructional delivery, learning evidence and accessibility. |
| OMNIED-ASSESSMENT-ACADEMIC-RECORDS-AND-QUALIFICATIONS-ARCHITECTURE.md | Drafted in Conversation | Assessments, examinations, grading, moderation, appeals, academic records and qualifications. |
| OMNIED-FINANCIAL-ARCHITECTURE.md | Drafted in Conversation | Fees, obligations, payment orchestration, double-entry accounting, scholarships, refunds and reconciliation. |
| OMNIED-COMMUNICATIONS-NOTIFICATIONS-AND-ENGAGEMENT-ARCHITECTURE.md | Authoring Required | Institutional announcements, messaging, notification lifecycle, parent engagement, delivery evidence and escalation. |
| OMNIED-CLASSROOM-AND-SCHOOL-OPERATIONS-ARCHITECTURE.md | Reconciliation Required | Classroom operations, timetables, room allocation, school activities and integration with safeguarding. |
| OMNIED-STAFF-AND-HUMAN-RESOURCES-ARCHITECTURE.md | Authoring Required | Staff records, recruitment, qualifications, employment lifecycle, leave, performance and HR privacy. |
| OMNIED-LEARNER-SUPPORT-AND-STUDENT-WELLBEING-ARCHITECTURE.md | Authoring Required | Student support, counselling boundaries, accommodations, referrals, intervention and sensitive data controls. |
| OMNIED-RESOURCE-AND-ASSET-MANAGEMENT-ARCHITECTURE.md | Authoring Required | Educational resources, equipment, inventory, facilities and asset accountability. |
| OMNIED-EXAMINATIONS-AND-ACADEMIC-INTEGRITY-OPERATIONS-ARCHITECTURE.md | Reconciliation Required | Examination administration, secure materials, invigilation, misconduct and examination-board integration. |
| OMNIED-REPORTING-ANALYTICS-AND-INSTITUTIONAL-INTELLIGENCE-ARCHITECTURE.md | Authoring Required | Institutional reporting, indicators, data quality, analytics, aggregation and decision-support boundaries. |
| OMNIED-EXTENSION-AND-INTEGRATION-PLATFORM-ARCHITECTURE.md | Reconciliation Required | OmniEd extensions, integration catalogue, third-party applications and UEP compatibility. |
| OMNIED-PLATFORM-ADMINISTRATION-AND-OPERATIONS-ARCHITECTURE.md | Authoring Required | Tenant onboarding, configuration, operational support, platform administration and privileged access. |

**Important:** These are proposed document boundaries, not a declaration that the existing Master Blueprint already contains exactly these 14 documents. The canonical domain catalogue must be reconciled against the existing 14 Blueprint domains and 13 Domain Map identifiers before identifiers or boundaries are finalized.

# 6. OmniEd cross-cutting architecture documents

These specifications govern multiple domains and MUST NOT be duplicated independently in every domain document.

| Proposed document | Status | Required scope |
|---|---|---|
| OMNIED-GLOBAL-CONFIGURATION-JURISDICTION-AND-LOCALIZATION-ARCHITECTURE.md | Drafted in Conversation | Jurisdiction profiles, localization, configuration precedence, effective dates and constitutional safeguards. |
| OMNIED-ACCESSIBILITY-AND-INCLUSIVE-DESIGN-ARCHITECTURE.md | Authoring Required | WCAG-aligned accessibility strategy, assistive technologies, accommodations, multilingual and inclusive interaction. |
| OMNIED-MULTILINGUAL-AND-INTERNATIONAL-EDUCATION-ARCHITECTURE.md | Reconciliation Required | Language, scripts, calendars, educational frameworks, qualifications and cross-border educational contexts. |
| OMNIED-SEARCH-AND-DISCOVERY-ARCHITECTURE.md | Authoring Required | Search indexing, access-aware retrieval, discovery, ranking, privacy and stale-data behavior. |
| OMNIED-WORKFLOW-AND-CASE-MANAGEMENT-ARCHITECTURE.md | Authoring Required | Workflow orchestration, cases, approvals, state transitions, escalation and reconciliation. |
| OMNIED-AI-ASSISTANCE-AND-EDUCATION-INTELLIGENCE-ARCHITECTURE.md | Reconciliation Required | AI use cases, human oversight, model boundaries, educational assistance and UEP AI governance. |
| OMNIED-DATA-ARCHITECTURE-AND-INFORMATION-GOVERNANCE.md | Authoring Required | Domain data ownership, canonical records, data quality, lineage, classification and stewardship. |
| OMNIED-OBSERVABILITY-AND-OPERATIONAL-MONITORING-ARCHITECTURE.md | Authoring Required | Logs, metrics, traces, audit separation, operational monitoring, alerting and incident evidence. |
| OMNIED-SECURITY-AND-PRIVILEGED-OPERATIONS-ARCHITECTURE.md | Reconciliation Required | Platform security controls, privileged access, operational security and UEP security integration. |
| OMNIED-MOBILE-EDGE-AND-OFFLINE-EXPERIENCE-ARCHITECTURE.md | Reconciliation Required | Mobile applications, local storage, offline UX, edge devices and synchronization boundaries. |
| OMNIED-API-AND-DEVELOPER-PLATFORM-ARCHITECTURE.md | Authoring Required | API lifecycle, developer onboarding, versioning, documentation, credentials and independent integrations. |
| OMNIED-DESIGN-SYSTEM-AND-USER-EXPERIENCE-ARCHITECTURE.md | Authoring Required | Shared UI patterns, responsive experiences, accessibility, localization and interaction consistency. |

# 7. Safeguarding and critical operational specifications

The safeguarding architecture requires special attention because a failure may create direct physical risk.

| Specification | Status | Required scope |
|---|---|---|
| UEP Safeguarding Architecture | Existing — Reconciliation Required | Constitutional and protocol-level safeguarding rules. |
| UEP-ADR-003 | Existing — Reconciliation Required | Mandatory CST coverage. |
| UEP-ADR-011 | Existing — Reconciliation Required | CST enrollment, health and device lifecycle. |
| OmniEd Classroom Safeguarding Operations | Authoring or boundary review required | Operational implementation of room coverage, pickup alerts, authorization, handover and escalation. |
| CST Offline and Outage Operating Profile | Reconciliation Required | Offline authorization, power/network failures, physical fallback and recovery. |

Mandatory architectural conditions:

- Every in-scope classroom or supervised activity room requires the dedicated safeguarding function.
- A generic staff phone or ordinary notification is not automatically an equivalent.
- Persistent physical visual/LED alerts MUST be preserved where required.
- Scheduled pickup is not completed handover.
- Acknowledgement is not completed handover.
- The receiving party's acceptance and the actual transfer MUST be evidenced separately.
- Outages MUST NOT silently authorize release.
- Local configuration MUST NOT weaken constitutional safeguarding requirements.

# 8. Architecture governance and traceability documents

| Document | Current state | Required action |
|---|---|---|
| UEP Architecture Decision Register | Existing | Verify ADR identifiers, status, ownership and dependencies. |
| OmniEd Master Domain and Architecture Blueprint | Existing | Reconcile all 14 domain definitions and 20 provisional OmniEd ADRs. |
| OmniEd Domain Map and Boundary Architecture | Existing | Reconcile 13 identifiers with the 14 Blueprint domains. |
| UEP-OmniEd Architecture Governance Baseline | Existing | Maintain authority boundaries, reconciliation backlog and acceptance criteria. |
| UEP Conformance and Verification Specification | Existing | Populate normative requirements and conformance evidence. |
| Master Architecture Document Completion Register | Drafted in Conversation | Save as the central documentation inventory and maintain it. |
| UEP Normative Requirement Traceability Matrix | Authoring Required | Map every MUST/MUST NOT/SHOULD/MAY to source, implementation, tests and evidence. |
| OmniEd Domain Dependency Matrix | Authoring Required | Map domain ownership, interfaces, dependencies and shared capabilities. |
| Architecture Contradiction and Reconciliation Register | Authoring Required | Track contradictions, decisions, owners, resolution evidence and closure. |
| Architecture Change and Versioning Policy | Reconciliation Required | Define document versioning, supersession, compatibility and approval. |
| Architecture Review and Approval Record | Authoring Required | Record reviewers, decisions, conditions, approval evidence and effective versions. |

# 9. Cross-document reconciliation backlog

The following items MUST be closed before declaring the architecture documentation complete.

| ID | Required closure | Acceptance condition |
|---|---|---|
| C-001 | CST equivalence | ADR-003, ADR-011 and safeguarding architecture agree on mandatory capabilities. |
| C-002 | Domain catalogue | Fourteen Blueprint domains reconcile with thirteen established Domain Map identifiers. |
| C-003 | Lifecycle terminology | Context-specific meanings of accepted, completed, acknowledged, transferred and committed are explicit. |
| C-004 | ADR dependencies | Every ADR dependency exists, is correctly identified and is consistent. |
| C-005 | Constitutional traceability | Every constitutional invariant maps to relevant architecture and verification. |
| C-006 | Normative traceability | Every normative requirement has a stable identifier and verification method. |
| C-007 | Version and supersession | Document and contract version relationships are unambiguous. |
| C-008 | UEP/OmniEd boundary | No OmniEd requirement silently changes universal UEP semantics. |
| C-009 | Approval evidence | Proposed, established, approved and superseded decisions are distinguishable. |
| C-010 | Configuration safeguards | Local configuration and extensions cannot weaken constitutional invariants. |
| C-011 | Ownership and custody | Record owner, controller, processor, custodian and participating institution remain distinct. |
| C-012 | Offline authority | Offline permissions, freshness, revocation and reconciliation are consistent. |
| C-013 | Data lifecycle | Retention, deletion, legal holds, backup restoration and audit evidence are consistent. |
| C-014 | Cryptographic trust | Device identity, key identity, integrity and authorization are not conflated. |
| C-015 | Recovery and continuity | Reliability, edge and offline recovery behavior is consistent. |
| C-016 | Financial authority | Payment evidence and institutional accounting authority remain separate. |
| C-017 | AI authority | AI cannot independently establish institutional authority or make prohibited high-impact decisions. |
| C-018 | Independent interoperability | A third-party vendor can implement UEP without OmniEd dependencies. |

# 10. Requirement-to-test traceability

A canonical traceability record MUST contain:

- Requirement identifier.
- Exact normative requirement.
- Source document and section.
- Requirement authority.
- Scope: UEP universal, UEP profile or OmniEd-specific.
- Responsible architecture owner.
- Dependencies.
- Verification method.
- Test identifier.
- Evidence reference.
- Current status.
- Applicable exceptions, if formally permitted.

Proposed identifier families:

- `UEP-REQ-*`
- `UEP-TEST-*`
- `UEP-EVID-*`
- `OMN-REQ-*`
- `OMN-TEST-*`
- `OMN-EVID-*`

These identifiers are provisional until the existing naming conventions are verified.

## 10.1 Mandatory negative tests

The conformance suite MUST include tests proving that:

1. Forged tenant identifiers do not grant access.
2. Parent relationships do not grant unrelated learner access.
3. Former institutional memberships do not remain authorized.
4. Tenant administrators do not automatically receive learner-data access.
5. Valid signatures do not authorize prohibited actors.
6. Revoked offline grants cannot authorize new operations.
7. Identical event IDs with different content produce integrity conflicts.
8. Late offline events do not silently overwrite authoritative records.
9. AI agents cannot invoke unauthorized tools.
10. Extensions cannot escape their permitted sandbox.
11. Missing mandatory CST coverage is detected.
12. Acknowledgement cannot be mistaken for completed handover.
13. Deleted data does not silently reappear after backup restoration.
14. Unauthorized recipients cannot export institutional records.
15. Infrastructure administrators cannot bypass institutional authorization.
16. Local configuration cannot weaken safeguarding requirements.
17. Expired appointments cannot retain authority.
18. Delegated authority cannot exceed the delegator's authority.
19. Conflicting financial approvals are rejected where separation of duties applies.
20. Organizational restructuring does not rewrite historical ownership or accountability.

# 11. Authoring and verification sequence

The architecture documentation work MUST follow this order.

### Phase A — Preserve and inventory existing architecture

- Confirm all existing filenames.
- Preserve established identifiers.
- Record document versions and statuses.
- Identify incomplete and overlapping specifications.
- Identify missing source documents.

### Phase B — Complete UEP foundational architecture

- Complete foundational specification reviews.
- Complete all 18 ADR reconciliation reviews.
- Expand short specifications where required.
- Resolve constitutional and cross-document contradictions.

### Phase C — Author OmniEd domain specifications

- Finalize canonical domain boundaries.
- Author every required domain Markdown file.
- Preserve UEP/OmniEd separation.
- Define ownership, dependencies and interfaces.

### Phase D — Author cross-cutting OmniEd architecture

- Global configuration.
- Localization and jurisdiction.
- Accessibility.
- Data governance.
- Workflow and case management.
- Search and discovery.
- AI.
- Offline and mobile.
- Security and operations.
- API and developer platform.
- Design system and user experience.

### Phase E — Complete architecture governance

- Reconcile the Master Blueprint.
- Reconcile the Domain Map.
- Verify OmniEd provisional ADRs.
- Complete dependency matrices.
- Complete contradiction register.
- Complete normative requirement traceability.

### Phase F — Verification and closure

- Check every document exists.
- Check every required section exists.
- Check all dependencies resolve.
- Check identifiers and versions.
- Check normative requirements have verification coverage.
- Check cross-document consistency.
- Run mandatory negative tests or record implementation-stage verification obligations.
- Record outstanding governance approvals.

# 12. Completion criteria

The architecture documentation is complete only when:

1. Every required document exists as a Markdown file.
2. Every document has an identifier, version, owner and status.
3. Every required architecture area has an authoritative home.
4. No critical architectural decision exists only in conversation history.
5. Existing decisions and requirements have been preserved.
6. UEP and OmniEd boundaries are explicit.
7. The domain catalogue and domain map agree.
8. ADR dependencies are reconciled.
9. Normative requirements are traceable.
10. Mandatory conformance tests are defined.
11. Security, privacy, safeguarding, reliability and offline requirements are covered.
12. Independent implementation by third parties remains possible.
13. Open governance decisions remain visible and have accountable owners.
14. No proposed decision is falsely represented as formally approved.

# 13. Final architectural documentation rule

**No architecture decision is complete merely because it has been discussed. Every required decision MUST be captured in its authoritative Markdown specification, registered, versioned, linked to its dependencies and connected to verification evidence.**

The register is the control document for completing the UEP and OmniEd architecture. It MUST be updated whenever a specification is created, revised, verified, approved, superseded or deferred.
