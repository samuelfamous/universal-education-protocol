# OmniEd Master Execution, Requirements and Acceptance Plan

- **Document ID:** OMNIED-MASTER-EXECUTION-001
- **Version:** 1.0.0 — Working Master Plan
- **Date:** 15 December 2026
- **Product:** OmniEd
- **Underlying Protocol:** Universal Education Protocol (UEP)
- **Scope:** Complete platform, protocol, architecture, implementation, verification, deployment and institutional adoption
- **Purpose:** Consolidated master TODO list, requirements baseline, engineering constraints and stage-completion framework.

> Source: provided by Samuel on 15 December 2026 and recorded here as written. Wording is unchanged; only Markdown headings and list markers were added. This document does not approve any ADR or set any numerical threshold.

## PART I — GOVERNING FOUNDATION

### 1. Mission and intended outcome

OmniEd is intended to become a comprehensive, configurable, globally interoperable education operating platform.

It must support the full operation of educational institutions and the educational journeys of learners, educators, administrators, families and other authorized participants.

It must not become merely:

- A student information system.
- A learning management system.
- A transcript or academic-record application.
- A collection of disconnected education applications.
- A collection of dashboards that do not operate on shared, authoritative workflows.

The intended outcome is a coherent platform in which institutional operations, learning, assessment, people, governance, finance, safeguarding, communication, information and supporting services work together while retaining clear ownership and authority.

UEP provides the universal protocol and interoperability foundation. OmniEd implements the education operating platform on top of those foundations.

### 2. Universal principles — mandatory throughout every stage

These principles apply to every domain, service, workflow, device, integration, deployment and future extension.

#### 2.1 Product and architecture principles

- [ ] Preserve the complete universal education operating platform vision.
- [ ] Maintain clear separation between UEP protocol responsibilities and OmniEd product responsibilities.
- [ ] Maintain explicit domain boundaries and accountable domain ownership.
- [ ] Build reusable shared capabilities rather than duplicating foundational services.
- [ ] Use modular architecture with independently understandable contracts.
- [ ] Avoid unnecessary coupling between domains.
- [ ] Support multiple institutions, jurisdictions, education systems and organizational models.
- [ ] Support institutional configuration without allowing configuration to override constitutional or security constraints.
- [ ] Design for long-term extensibility and interoperability.
- [ ] Preserve existing valid architecture and implementation decisions unless an authorized change is justified.
- [ ] Do not reduce the platform's intended scope to make an early implementation easier.

#### 2.2 Constitutional and governance principles

- [ ] The UEP Constitution remains the highest applicable protocol authority.
- [ ] Higher-level requirements cannot be overridden by ordinary application configuration.
- [ ] Distinguish mandatory requirements, accepted decisions, proposed decisions and deferred decisions.
- [ ] Do not represent a proposed ADR as approved.
- [ ] Do not infer approval from the existence of a document, implementation or passing test.
- [ ] Every material decision must have an owner, rationale, dependencies, consequences and approval status.
- [ ] Changes must be traceable and subject to impact analysis.
- [ ] Conflicts between specifications must be resolved explicitly.
- [ ] Preserve historical decision and requirement traceability.

#### 2.3 Identity and authority principles

- [ ] Person is distinct from account.
- [ ] Account is distinct from tenant.
- [ ] Tenant is distinct from institution.
- [ ] Institution is distinct from membership.
- [ ] Membership is distinct from relationship.
- [ ] Relationship is not automatic authority.
- [ ] Role is distinct from permission.
- [ ] Authentication is distinct from authorization.
- [ ] Policy information is distinct from a policy decision.
- [ ] A client-supplied identifier is not proof of authority.
- [ ] Resource ownership must be explicit.
- [ ] The server must derive authoritative identity and security context.
- [ ] Authorization must fail closed.

#### 2.4 Security and privacy principles

- [ ] Least privilege.
- [ ] Explicit authorization.
- [ ] Defense in depth.
- [ ] Secure defaults.
- [ ] Tenant and institutional isolation.
- [ ] Data minimization.
- [ ] Purpose limitation.
- [ ] Confidentiality, integrity and availability.
- [ ] Evidence provenance and auditability.
- [ ] Revocation and expiry enforcement.
- [ ] Protection of children and other vulnerable participants.
- [ ] No unauthorized secondary use or correlation of educational information.

#### 2.5 Offline-first and connectivity principles

- [ ] Offline-first is a foundational cross-cutting requirement, not an optional module.
- [ ] Low-data operation is mandatory across the platform.
- [ ] Intermittent connectivity must be an expected operating condition.
- [ ] A temporary network outage must not silently destroy valid locally captured work.
- [ ] Offline capture must not automatically become authoritative acceptance.
- [ ] Synchronization must preserve provenance, ordering, identity and authority.
- [ ] Conflicts must be detected and handled explicitly.
- [ ] Last-write-wins must not be used as a universal conflict-resolution strategy.
- [ ] Revocation and policy freshness must be considered during offline operation.
- [ ] No offline workflow may silently bypass security or safeguarding requirements.

#### 2.6 Engineering principles

- [ ] Evidence before assumptions.
- [ ] First-principles validation.
- [ ] Explicit acceptance criteria before implementation.
- [ ] Reproducible builds and deployments.
- [ ] Automated verification wherever practical.
- [ ] Deterministic behavior where the domain requires it.
- [ ] No synthetic evidence represented as real institutional evidence.
- [ ] No blind retries for uncertain operations.
- [ ] No false claims of completion or successful execution.
- [ ] No hidden security bypasses.
- [ ] No silent data loss.
- [ ] No uncontrolled schema or contract changes.
- [ ] No unnecessary rewrites of already validated components.

### 3. Global limits and non-negotiable constraints

- These are boundaries that every stage must respect.

#### 3.1 Authority limits

- The application cannot grant itself institutional authority.
- A user cannot obtain authority merely by supplying an institution or tenant identifier.
- A relationship does not create permissions by itself.

A tenant administrator must not automatically receive access to restricted institutional records.

An AI system cannot independently authorize, approve or perform actions that require accountable human or institutional authority.

A platform operator must not be assumed to own institutional records merely because it stores or processes them.

- Emergency access must remain bounded, attributable and reviewable.

#### 3.2 Data limits

- No cross-tenant access by default.
- No cross-institution access by default.
- No unrestricted bulk export.
- No unapproved use of sensitive educational or safeguarding data.
- No deletion that destroys records subject to lawful retention or legal hold.
- No alteration of authoritative records without a traceable correction process.
- No loss of record ownership or provenance during migration.

No unsupported inference that a record is authoritative simply because it exists in a local database.

#### 3.3 Operational limits

- No production-readiness claim based solely on unit tests.
- No independent-acceptance claim without independent evidence.
- No invented SLO, RPO or RTO values.
- No unreviewed deployment topology treated as approved.
- No unverified third-party integration treated as operational.

No automatic retry of an operation whose outcome is unknown unless its contract explicitly makes the retry safe.

- No production secrets or private credentials in source control.
- No privileged access without accountability and appropriate controls.

#### 3.4 Quantitative limits

Where the architecture has not yet established a numeric threshold, the threshold must be defined by its responsible specification or ADR before the relevant production approval.

This applies to:

- Availability and uptime.
- Recovery Point Objective (RPO).
- Recovery Time Objective (RTO).
- Latency.
- Throughput.
- Maximum payload size.
- Offline authorization lifetime.
- Cache and credential expiry.
- Retention periods.
- Data synchronization frequency.
- Device resource consumption.
- AI evaluation thresholds.
- Rate limits.
- Storage capacity.
- Performance under concurrent institutional workloads.
- This plan does not invent numeric thresholds to fill open governance decisions.

## PART II — MASTER EXECUTION STAGES

### STAGE 0 — PROJECT BASELINE, GOVERNANCE AND CHANGE CONTROL

**Objective:** Establish one consistent, authoritative baseline for all future work.

#### 0.1 Repository and implementation baseline

- [ ] Confirm the authoritative repository and active branch.
- [ ] Identify existing implementation, tests, migrations and documentation.
- [ ] Preserve existing uncommitted work.
- [ ] Identify completed, partial, proposed and unverified capabilities.
- [ ] Establish the current release-gate baseline.
- [ ] Identify the actual test and verification commands.
- [ ] Record existing known limitations.
- [ ] Ensure the project can be reproduced from its declared dependencies.

**Limits:** No resetting, stashing, overwriting or committing unrelated work without authorization. Do not infer that an implementation exists solely because a specification describes it.

#### 0.2 Architecture document control

- [ ] Maintain the UEP Architecture Decision Register.
- [ ] Maintain the OmniEd Master Architecture Document Register.
- [ ] Maintain the Architecture Closure and Reconciliation Register.
- [ ] Maintain the Architecture Dependency and Traceability Matrix.
- [ ] Maintain the Constitutional Enforcement and Verification specification.
- [ ] Maintain the Master Domain and Architecture Blueprint.
- [ ] Identify duplicate and superseded documents.
- [ ] Establish authoritative document locations.
- [ ] Preserve version history.
- [ ] Ensure every material document identifies its status and authority.

#### 0.3 Requirement traceability

Every requirement must be traceable through:

- Source requirement.
- Requirement identifier.
- Responsible specification.
- Responsible domain or shared capability.
- Architecture decision dependencies.
- Implementation component.
- Verification test or evidence.
- Acceptance result.
- Known limitation or exception.
- Approval status, where applicable.

#### 0.4 Decision management

- [ ] Reconcile all 19 UEP ADRs.
- [ ] Preserve the distinction between established requirements and formal ADR acceptance.
- [ ] Preserve the provisional status of OmniEd OMN-ADR identifiers until reconciled and approved.
- [ ] Assign accountable owners.
- [ ] Record open questions.
- [ ] Record dependencies and conflicts.
- [ ] Define implementation implications.
- [ ] Define verification implications.
- [ ] Record actual approval evidence.

#### 0.5 Change control

- [ ] Every material change must identify the requirement it affects.
- [ ] Every change must identify affected domains and contracts.
- [ ] Breaking changes must have migration and compatibility treatment.
- [ ] Security-sensitive changes require appropriate security review.
- [ ] Safeguarding-sensitive changes require appropriate safeguarding review.
- [ ] Data-model changes must consider ownership, retention, migration and historical integrity.
- [ ] No change may silently weaken an existing mandatory requirement.

**Stage 0 completion:** The authoritative baseline is identified, the document inventory is reconciled, requirements are traceable and governance status is accurate.

### STAGE 1 — UEP CONSTITUTION AND UNIVERSAL PROTOCOL FOUNDATIONS

**Objective:** Establish the protocol contracts that allow independent systems and institutions to communicate and operate safely.

#### 1.1 Constitutional authority

- [ ] Verify the constitutional authority hierarchy.
- [ ] Verify normative precedence.
- [ ] Define how conflicts are handled.
- [ ] Define how requirements are amended.
- [ ] Preserve institutional and jurisdictional authority boundaries.
- [ ] Define the relationship between protocol governance and product governance.
- [ ] Verify that lower-level policies cannot override constitutional requirements.

#### 1.2 Canonical command, event and query contracts

- [ ] Complete UEP-ADR-004 reconciliation.
- [ ] Define canonical command envelopes.
- [ ] Define canonical event envelopes.
- [ ] Define canonical query envelopes.
- [ ] Define identifiers and correlation semantics.
- [ ] Define actor and authority context.
- [ ] Define resource references and ownership context.
- [ ] Define timestamps and time semantics.
- [ ] Define schema versioning.
- [ ] Define validation and rejection behavior.
- [ ] Define error and failure semantics.
- [ ] Define idempotency behavior.
- [ ] Define compatibility and evolution rules.

#### 1.3 Event and audit architecture

- [ ] Define event identity.
- [ ] Define message identity.
- [ ] Preserve the distinction between event_id and message_id.
- [ ] Define ordering and sequence semantics.
- [ ] Define duplicate detection.
- [ ] Define replay protection.
- [ ] Define append-only evidence requirements.
- [ ] Define corrections and supersession.
- [ ] Define provenance.
- [ ] Define audit access and separation.
- [ ] Define retention and legal-hold behavior.
- [ ] Define event recovery and reconciliation.

#### 1.4 Interoperability contracts

- [ ] Define protocol compatibility.
- [ ] Define schema discovery and version negotiation.
- [ ] Define error translation.
- [ ] Define capability discovery.
- [ ] Define institution identity exchange.
- [ ] Define data exchange contracts.
- [ ] Define conformance requirements.
- [ ] Define deprecation and migration behavior.

#### 1.5 Independent implementation

- [ ] Ensure protocol contracts are technology-independent.
- [ ] Ensure independent implementers can understand the requirements.
- [ ] Provide testable contract definitions.
- [ ] Provide conformance scenarios.
- [ ] Provide error cases.
- [ ] Provide security requirements.
- [ ] Provide compatibility rules.
- [ ] Avoid dependence on private implementation details of OmniEd.

**Limits:** UEP must not become merely an internal OmniEd API. Protocol contracts must remain independently implementable.

**Stage 1 completion:** Core protocol contracts are internally consistent, versioned, traceable and testable.

### STAGE 2 — IDENTITY, TENANCY, AUTHORIZATION AND TRUST

**Objective:** Establish the identity and authority model that protects every platform operation.

#### 2.1 Identity architecture

- [ ] Canonical person identity.
- [ ] Account identity.
- [ ] External identity subjects.
- [ ] Identity issuer validation.
- [ ] Identity linking and unlinking.
- [ ] Identity lifecycle.
- [ ] Duplicate and collision handling.
- [ ] Identity recovery.
- [ ] Account compromise handling.
- [ ] Device identity.

#### 2.2 Tenant and institution model

- [ ] Separate tenants from institutions.
- [ ] Support multiple institutions under one tenant where authorized.
- [ ] Define institution ownership.
- [ ] Define record ownership.
- [ ] Define processor and custodian responsibilities.
- [ ] Define participating institution responsibilities.
- [ ] Define accountable institution responsibilities.
- [ ] Define platform-system scope.
- [ ] Prevent cross-tenant membership.
- [ ] Prevent unauthorized institutional reassignment.

#### 2.3 Membership and relationships

- [ ] Membership lifecycle: pending, active, suspended, revoked and expired.
- [ ] Institution-specific membership.
- [ ] Tenant-level membership where supported.
- [ ] Relationships between people and institutions.
- [ ] Relationships between people and learners.
- [ ] Guardian and family relationships.
- [ ] Staff and organizational relationships.
- [ ] Delegated authority.
- [ ] Relationship verification and provenance.
- [ ] Explicit authority evaluation.
- Limit: A relationship must never automatically grant access.

#### 2.4 Authorization architecture

- [ ] Authentication.
- [ ] Authorization.
- [ ] Policy Enforcement Point (PEP).
- [ ] Policy Decision Point (PDP).
- [ ] Policy Information Point (PIP).
- [ ] Role-based access control.
- [ ] Attribute-based access control.
- [ ] Relationship-based access control.
- [ ] Resource ownership.
- [ ] Action-level permissions.
- [ ] Purpose limitations.
- [ ] Restrictions.
- [ ] Obligations.
- [ ] Delegations.
- [ ] Decision evidence.
- [ ] Policy authority and revision.
- [ ] Revocation consistency.
- [ ] Commit-time authorization.

#### 2.5 Authorization enforcement

- [ ] Enforce at application entry points.
- [ ] Enforce at repositories.
- [ ] Enforce at database boundaries.
- [ ] Enforce at caches.
- [ ] Enforce at event consumers.
- [ ] Enforce at background jobs.
- [ ] Enforce at search.
- [ ] Enforce at file and document access.
- [ ] Enforce at exports.
- [ ] Enforce at synchronization boundaries.
- [ ] Enforce at integration boundaries.

#### 2.6 Cryptographic and device trust

- [ ] Key generation and registration.
- [ ] Key custody.
- [ ] Key rotation.
- [ ] Key expiry.
- [ ] Key revocation.
- [ ] Device enrollment.
- [ ] Device identity verification.
- [ ] Device credential lifecycle.
- [ ] Compromised-device response.
- [ ] Recovery and re-enrollment.
- [ ] Signing and verification.
- [ ] Trust-store governance.

#### 2.7 Authorization failure behavior

- [ ] Missing context fails closed.
- [ ] Unresolved identity fails closed.
- [ ] Unknown authority fails closed.
- [ ] Expired evidence fails closed.
- [ ] Revoked authority fails closed.
- [ ] Stale policy evidence fails closed.
- [ ] Unverified dependencies fail closed.
- [ ] Deny restrictions override ordinary permits.
- [ ] Obligations must be satisfied before protected execution.
- [ ] Authorization outages must not cause fail-open behavior.

**Limits:** No client-supplied authority, no implied permissions, no unrestricted tenant administrator access and no bypass through background processing.

**Stage 2 completion:** Every protected operation has an explicit, verifiable authority path.

### STAGE 3 — OFFLINE-FIRST, SYNCHRONIZATION AND DISTRIBUTED CONSISTENCY

**Objective:** Ensure the platform remains useful under unreliable connectivity without compromising authority, correctness or safety.

- This stage is foundational across all domains.

#### 3.1 Offline operating model

- [ ] Identify which workflows support offline operation.
- [ ] Define which operations are safe to capture offline.
- [ ] Define which operations require online authority.
- [ ] Distinguish local capture from authoritative acceptance.
- [ ] Define local data persistence.
- [ ] Define local encryption.
- [ ] Define device identity and trust.
- [ ] Define local storage limits.
- [ ] Define offline expiry.
- [ ] Define recovery after device loss.

#### 3.2 Offline authorization

- [ ] Define offline authorization grants.
- [ ] Bind grants to actor, tenant, institution, action and resource.
- [ ] Define permitted offline operations.
- [ ] Define freshness limits.
- [ ] Define expiry.
- [ ] Define revocation strategy.
- [ ] Define policy revision behavior.
- [ ] Define high-risk operation restrictions.
- [ ] Define synchronization-time reauthorization.
- [ ] Define what happens when authority cannot be verified.

#### 3.3 Synchronization engine

- [ ] Queue local operations.
- [ ] Preserve operation identity.
- [ ] Preserve original event identity.
- [ ] Preserve message identity.
- [ ] Preserve actor and device provenance.
- [ ] Preserve timestamps.
- [ ] Preserve ordering information.
- [ ] Detect duplicate submissions.
- [ ] Support safe retries.
- [ ] Distinguish unknown outcomes from failures.
- [ ] Support resumable synchronization.
- [ ] Recover from interrupted transfers.
- [ ] Provide synchronization status.

#### 3.4 Conflict resolution

- [ ] Detect concurrent updates.
- [ ] Identify authoritative ownership.
- [ ] Identify conflicting versions.
- [ ] Preserve both sides of a material conflict.
- [ ] Apply domain-specific resolution rules.
- [ ] Support human review where needed.
- [ ] Record the resolution decision.
- [ ] Preserve correction history.
- [ ] Prevent silent overwrites.
- [ ] Prevent unauthorized conflict resolution.

#### 3.5 Distributed consistency and revocation

- [ ] Verify authority revisions.
- [ ] Verify policy freshness.
- [ ] Verify dependency revisions.
- [ ] Verify revocation propagation.
- [ ] Verify commit-time authorization.
- [ ] Verify transactional race conditions.
- [ ] Verify distributed consistency.
- [ ] Verify offline reconciliation.
- [ ] Verify delayed messages and duplicate delivery.
- [ ] Verify stale devices and stale credentials.

#### 3.6 Low-data operation

- [ ] Minimize payload size.
- [ ] Support incremental synchronization.
- [ ] Avoid repeatedly transmitting unchanged data.
- [ ] Support compression where appropriate.
- [ ] Prioritize essential operations.
- [ ] Support resumable uploads and downloads.
- [ ] Avoid unnecessarily large background transfers.
- [ ] Provide data-conscious user experiences.
- [ ] Support low-bandwidth institutional environments.
- [ ] Measure actual data consumption.

#### 3.7 Recovery and manual fallback

- [ ] Recover from application termination.
- [ ] Recover from device restart.
- [ ] Recover from connectivity loss.
- [ ] Recover from server unavailability.
- [ ] Recover from partial synchronization.
- [ ] Provide safe manual fallback for critical workflows.
- [ ] Prevent duplicate authoritative actions.
- [ ] Provide reconciliation reports.

#### 3.8 Required verification

- [ ] Verify the established 32 offline and synchronization scenarios.
- [ ] Resolve the ten existing decision-closure evidence requirements.
- [ ] Preserve ADR-019 as Open until its actual governance approval is established.
- [ ] Verify event ordering, idempotency and conflict behavior.
- [ ] Verify authorization freshness and revocation.
- [ ] Verify offline data preservation.
- [ ] Verify low-data behavior.
- [ ] Verify recovery and reconciliation.

**Limits:** Offline capture does not equal authoritative acceptance. No blind last-write-wins. No stale authorization used for high-risk operations. No silent loss or duplicate execution.

**Stage 3 completion:** Offline and online operations preserve identity, authority, integrity, provenance and recoverability.

### STAGE 4 — OMNIED DOMAIN ARCHITECTURE AND DOMAIN OWNERSHIP

**Objective:** Establish the complete education operating model and its domain boundaries.

#### 4.1 Domain catalogue reconciliation

- [ ] Reconcile the Master Domain and Architecture Blueprint.
- [ ] Reconcile the Domain Map.
- [ ] Preserve established domain identifiers.
- [ ] Reconcile the historical 14 Blueprint entries with the established 13 canonical domain identifiers.
- [ ] Maintain the canonical OM-D01 through OM-D13 identifiers unless governance approves a change.
- [ ] Resolve duplicate capabilities.
- [ ] Resolve domain ownership conflicts.
- [ ] Identify missing domain responsibilities.
- [ ] Maintain the domain-to-capability matrix.

#### 4.2 Domain accountability

For every canonical domain:

- [ ] Define its purpose.
- [ ] Define its authoritative responsibilities.
- [ ] Define its capabilities.
- [ ] Define its records and data ownership.
- [ ] Define its commands and events.
- [ ] Define its query interfaces.
- [ ] Define its policies and permissions.
- [ ] Define its lifecycle workflows.
- [ ] Define its dependencies.
- [ ] Define its integration contracts.
- [ ] Define its offline behavior.
- [ ] Define its safeguarding and privacy responsibilities.
- [ ] Define its acceptance tests.

#### 4.3 Domain boundary requirements

- [ ] One domain must not silently assume another domain's authority.
- [ ] Shared capabilities must have explicit owners.
- [ ] Cross-domain workflows must use defined contracts.
- [ ] Cross-domain events must preserve provenance.
- [ ] Domain data must have clear ownership.
- [ ] Read models must not be mistaken for authoritative records.
- [ ] Domain changes must not bypass another domain's policy.
- [ ] Domain-specific rules must not contradict constitutional rules.

#### 4.4 Cross-domain architecture

- [ ] Define domain dependencies.
- [ ] Define event relationships.
- [ ] Define workflow orchestration.
- [ ] Define shared services.
- [ ] Define integration boundaries.
- [ ] Define failure behavior.
- [ ] Define version compatibility.
- [ ] Define data ownership across workflows.
- [ ] Define cross-domain audit and tracing.

**Stage 4 completion:** Every canonical domain has a clear purpose, owner, boundary, contract and verification path.

### STAGE 5 — SHARED PLATFORM CAPABILITIES

**Objective:** Build the reusable services that allow all education domains to operate consistently.

#### 5.1 Universal identity and access service

- [ ] Canonical identity resolution.
- [ ] Institutional context.
- [ ] Membership.
- [ ] Relationships.
- [ ] Authorization.
- [ ] Delegation.
- [ ] Session lifecycle.
- [ ] Device trust.
- [ ] Revocation.

#### 5.2 Workflow and orchestration

- [ ] Workflow definitions.
- [ ] Workflow state.
- [ ] Human approvals.
- [ ] Delegated actions.
- [ ] Timeouts.
- [ ] Escalations.
- [ ] Cancellation.
- [ ] Recovery.
- [ ] Cross-domain orchestration.
- [ ] Workflow audit.

#### 5.3 Communication infrastructure

- [ ] Communication identity and ownership.
- [ ] Recipient resolution.
- [ ] Authorized audience selection.
- [ ] Message composition.
- [ ] Delivery channels.
- [ ] Delivery status.
- [ ] Read and acknowledgement semantics.
- [ ] Notification preferences.
- [ ] Quiet hours and communication rules where applicable.
- [ ] Retry and failure handling.
- [ ] Offline delivery queues.
- [ ] Communication retention.
- [ ] Safeguarding restrictions.
- [ ] Evidence of delivery where required.

#### 5.4 Document and content infrastructure

- [ ] Document ownership.
- [ ] Version history.
- [ ] Access control.
- [ ] Classification.
- [ ] Licensing.
- [ ] Retention.
- [ ] Secure sharing.
- [ ] Offline access.
- [ ] Provenance.
- [ ] Export.
- [ ] Integrity verification.

#### 5.5 Search and discovery

- [ ] Authorization-aware search.
- [ ] Tenant and institution isolation.
- [ ] Purpose-aware search.
- [ ] Search indexing and freshness.
- [ ] Deletion and revocation propagation.
- [ ] Safe filtering.
- [ ] Audit of sensitive searches.
- [ ] No search result may reveal inaccessible record content.

#### 5.6 Reporting and analytics infrastructure

- [ ] Defined metric ownership.
- [ ] Data provenance.
- [ ] Authorization-aware reporting.
- [ ] Privacy-aware aggregation.
- [ ] Institutional boundaries.
- [ ] Historical consistency.
- [ ] Export permissions.
- [ ] Data freshness.
- [ ] Auditability.

#### 5.7 Integration infrastructure

- [ ] API gateway or equivalent contract boundary.
- [ ] Institutional connectors.
- [ ] Event exchange.
- [ ] Schema validation.
- [ ] Version negotiation.
- [ ] Identity federation.
- [ ] Error handling.
- [ ] Idempotency.
- [ ] Rate and resource controls.
- [ ] Integration monitoring.

#### 5.8 Platform administration

- [ ] Platform configuration.
- [ ] Tenant administration.
- [ ] Institution administration.
- [ ] Feature configuration.
- [ ] Service health.
- [ ] Operational access.
- [ ] Audit and review.
- [ ] Separation of platform and institutional authority.

**Limits:** Shared services must not become uncontrolled central authorities. Each service must respect domain ownership, authorization, privacy and institutional governance.

**Stage 5 completion:** Shared capabilities are reusable, independently governed and integrated through explicit contracts.

### STAGE 6 — UNIVERSAL OMNIED PRODUCT EXPERIENCE

**Objective:** Deliver one coherent operating experience across the entire platform.

#### 6.1 Universal workspace

- [ ] Role-aware workspace.
- [ ] Institution-aware workspace.
- [ ] Context-aware navigation.
- [ ] Personalized but permission-bounded views.
- [ ] Domain entry points.
- [ ] Cross-domain tasks.
- [ ] Relevant notifications.
- [ ] Search and discovery.
- [ ] Accessibility.
- [ ] Offline-aware interface behavior.

#### 6.2 Universal navigation

- [ ] Domain navigation.
- [ ] Institutional navigation.
- [ ] Role-specific navigation.
- [ ] Context switching.
- [ ] Breadcrumbs and location awareness.
- [ ] Permission-aware menus.
- [ ] Safe handling of inaccessible destinations.
- [ ] No hidden bypass through direct URLs.
- [ ] No fail-open navigation when authorization is unavailable.

#### 6.3 Institutional Console

- [ ] Institutional overview.
- [ ] Organizational structure.
- [ ] People and membership management.
- [ ] Governance and policy administration.
- [ ] Domain configuration.
- [ ] Operational status.
- [ ] Reporting.
- [ ] Institutional integrations.
- [ ] Security and audit.
- [ ] Safeguarding visibility with strict access boundaries.

#### 6.4 Role-based experiences

- [ ] Learner experience.
- [ ] Educator experience.
- [ ] Guardian and family experience.
- [ ] Institutional administrator experience.
- [ ] Academic leadership experience.
- [ ] Finance and operations experience.
- [ ] Safeguarding professional experience.
- [ ] Platform operations experience.
- [ ] External partner experience.

#### 6.5 Universal design system

- [ ] Establish shared design foundations.
- [ ] Define typography.
- [ ] Define spacing.
- [ ] Define color and semantic tokens.
- [ ] Define surfaces and visual hierarchy.
- [ ] Define component behavior.
- [ ] Define interaction standards.
- [ ] Define motion standards.
- [ ] Define responsive behavior.
- [ ] Define accessibility requirements.
- [ ] Establish reusable design components.
- [ ] Allow individual product domains to express their identity without fragmenting the system.

#### 6.6 Accessibility and usability

- [ ] Keyboard accessibility.
- [ ] Screen-reader compatibility.
- [ ] Appropriate contrast.
- [ ] Scalable text.
- [ ] Clear focus indicators.
- [ ] Accessible forms.
- [ ] Accessible error messages.
- [ ] Reduced-motion support.
- [ ] Localization readiness.
- [ ] Usability under low-bandwidth conditions.
- [ ] Appropriate mobile and desktop layouts.

**Limits:** A user interface must never imply authority that the user does not possess. A hidden button is not a substitute for server-side authorization.

**Stage 6 completion:** Users can navigate and perform authorized work through a consistent, accessible universal experience.

### STAGE 7 — IMPLEMENTATION OF ALL EDUCATION DOMAINS

**Objective:** Implement the complete domain capability set while preserving the canonical domain catalogue.

The following are capability areas to reconcile with the authoritative OM-D01–OM-D13 catalogue. They are not permission to create new domain identifiers or alter existing ownership boundaries.

#### 7.1 Institutional structure and governance

- [ ] Institution profiles.
- [ ] Campuses and locations.
- [ ] Organizational units.
- [ ] Governance bodies.
- [ ] Leadership structures.
- [ ] Policies and institutional rules.
- [ ] Delegated authority.
- [ ] Governance decisions.
- [ ] Institutional lifecycle.
- [ ] Organizational history.

Requirements: Explicit ownership, authority, effective dates, approvals, audit and separation between institutional and platform governance.

#### 7.2 People, admissions, enrollment and attendance

- [ ] Applicant lifecycle.
- [ ] Admissions workflows.
- [ ] Identity resolution.
- [ ] Enrollment.
- [ ] Transfers.
- [ ] Withdrawals.
- [ ] Re-enrollment.
- [ ] Attendance.
- [ ] Person relationships.
- [ ] Staff and learner records.
- [ ] Institutional membership transitions.

Requirements: Duplicate identity controls, verified relationships, institutional authority, privacy, provenance and offline attendance capture with reconciliation.

#### 7.3 Learning, curriculum and instruction

- [ ] Curriculum structures.
- [ ] Learning objectives.
- [ ] Learning paths.
- [ ] Course and subject structures.
- [ ] Instructional delivery.
- [ ] Lesson planning.
- [ ] Learning activities.
- [ ] Learning materials.
- [ ] Learner progress.
- [ ] Learning evidence.
- [ ] Accessibility and differentiation.

Requirements: Curriculum provenance, jurisdictional configuration, learning-object ownership, accessibility and clear distinction between learning evidence and official academic decisions.

#### 7.4 Assessment, academic records and qualifications

- [ ] Assessment design.
- [ ] Examinations.
- [ ] Submissions.
- [ ] Grading.
- [ ] Moderation.
- [ ] Appeals.
- [ ] Academic records.
- [ ] Transcripts.
- [ ] Qualifications.
- [ ] Corrections.
- [ ] Verification and issuance.

Requirements: Academic authority, immutable history, attributable corrections, provenance, controlled publication and no AI-only authority over official outcomes.

#### 7.5 Finance

- [ ] Fees and charges.
- [ ] Financial obligations.
- [ ] Invoices.
- [ ] Payment orchestration.
- [ ] Receipts.
- [ ] Double-entry accounting.
- [ ] Scholarships.
- [ ] Financial assistance.
- [ ] Refunds.
- [ ] Reconciliation.
- [ ] Financial reporting.

Requirements: Exact monetary representation, explicit accounting ownership, auditable corrections, reconciliation, segregation of duties and compliance with applicable jurisdictional requirements.

No unapproved custody or payment authority is assumed merely because the platform supports financial workflows.

#### 7.6 Institutional operations and resources

- [ ] Facilities.
- [ ] Rooms.
- [ ] Equipment.
- [ ] Timetables.
- [ ] Scheduling.
- [ ] Resource allocation.
- [ ] Operational requests.
- [ ] Maintenance.
- [ ] Service workflows.
- [ ] Institutional capacity.

Requirements: Resource ownership, availability integrity, conflict detection, accountable changes and continuity.

#### 7.7 Safeguarding and learner protection

- [ ] Safeguarding policies.
- [ ] Concerns and reports.
- [ ] Incident lifecycle.
- [ ] Risk assessment.
- [ ] Case ownership.
- [ ] Referrals.
- [ ] Escalations.
- [ ] Investigations.
- [ ] Restricted records.
- [ ] Emergency authority.
- [ ] Independent review.
- [ ] Closure and follow-up.

Requirements: Restricted access, evidence integrity, purpose limitation, accountable human authority, safe escalation, non-retaliation and protection of vulnerable participants.

- Classroom Safeguarding Terminal requirements
- [ ] Mandatory dedicated Classroom Safeguarding Terminal coverage as established by the safeguarding requirement.
- [ ] Device enrollment.
- [ ] Room binding.
- [ ] Device identity and trust.
- [ ] Device health.
- [ ] Physical alert behavior.
- [ ] Outage behavior.
- [ ] Recovery.
- [ ] Incident evidence.
- [ ] Verification of operational readiness.

The device implementation contract must preserve the established mandatory coverage requirement.

#### 7.8 Communication and community

- [ ] Institutional announcements.
- [ ] Direct communication.
- [ ] Group communication.
- [ ] Community participation.
- [ ] Parent and guardian communication.
- [ ] Educator communication.
- [ ] Delivery and acknowledgement.
- [ ] Moderation.
- [ ] Abuse reporting.
- [ ] Privacy controls.

Requirements: Audience authorization, safeguarding, moderation, delivery provenance, consent or other applicable authority and communication lifecycle ownership.

#### 7.9 Content and learning resources

- [ ] Content creation.
- [ ] Content management.
- [ ] Resource libraries.
- [ ] Licensing.
- [ ] Attribution.
- [ ] Distribution.
- [ ] Versioning.
- [ ] Access control.
- [ ] Content discovery.
- [ ] Offline availability.

Requirements: Copyright and licensing compliance, ownership, source provenance, accessibility and distribution restrictions.

#### 7.10 Extensions and ecosystem

- [ ] Extension registration.
- [ ] Developer identity.
- [ ] Permission declaration.
- [ ] Review and approval.
- [ ] Sandboxing.
- [ ] Resource limits.
- [ ] Versioning.
- [ ] Installation.
- [ ] Updates.
- [ ] Revocation.
- [ ] Audit.

Requirements: Least privilege, isolation, software supply-chain security and no extension bypass of platform or institutional authority.

#### 7.11 Global configuration and localization

- [ ] Jurisdiction profiles.
- [ ] Languages.
- [ ] Localization.
- [ ] Calendar systems.
- [ ] Time zones.
- [ ] Curriculum configuration.
- [ ] Institutional configuration.
- [ ] Effective dates.
- [ ] Configuration precedence.
- [ ] Local legal requirements.

Requirements: Configuration must not override constitutional safeguards, security controls or mandatory institutional authority.

#### 7.12 Data governance and information management

- [ ] Classification.
- [ ] Ownership.
- [ ] Retention.
- [ ] Legal holds.
- [ ] Deletion.
- [ ] Archiving.
- [ ] Data portability.
- [ ] Export.
- [ ] Data quality.
- [ ] Provenance.
- [ ] Subject rights.
- [ ] Cross-border controls.

Requirements: Purpose limitation, data minimization, ownership preservation, lawful retention and verifiable deletion or restoration behavior.

#### 7.13 Integration and interoperability

- [ ] Institutional SIS integrations.
- [ ] Identity providers.
- [ ] Learning systems.
- [ ] Assessment systems.
- [ ] Finance systems.
- [ ] Government and regulatory interfaces where authorized.
- [ ] External content providers.
- [ ] Data exchange.
- [ ] API contracts.
- [ ] Event interoperability.
- [ ] Version compatibility.

Requirements: Explicit authority, contract versioning, secure credentials, data provenance, idempotency and failure reconciliation.

- Domain implementation rule

For every capability in every domain:

- Define the user and institutional problem.
- Define the domain owner.
- Define authoritative records.
- Define permitted actions.
- Define lifecycle states.
- Define commands and events.
- Define query and reporting contracts.
- Define validation rules.
- Define authorization and restrictions.
- Define privacy and safeguarding requirements.
- Define offline behavior.
- Define integrations.
- Define failure and recovery behavior.
- Define test scenarios.
- Demonstrate the working capability.

**Stage 7 completion:** All canonical domains have implemented, integrated and verified capabilities appropriate to their declared scope.

### STAGE 8 — AI, AUTOMATION AND INTELLIGENCE

**Objective:** Introduce intelligence without transferring institutional authority to automated systems.

#### 8.1 AI capability governance

- [ ] Define AI use cases.
- [ ] Define allowed and prohibited use.
- [ ] Identify high-impact decisions.
- [ ] Define human oversight.
- [ ] Define model evaluation.
- [ ] Define monitoring.
- [ ] Define provider governance.
- [ ] Define data-use restrictions.
- [ ] Define model updates.
- [ ] Define incident response.

#### 8.2 AI interaction with educational data

- [ ] Purpose-bound access.
- [ ] Privacy controls.
- [ ] Data minimization.
- [ ] Provenance of input data.
- [ ] Provenance of generated outputs.
- [ ] Accuracy limitations.
- [ ] Uncertainty representation.
- [ ] Appropriate retention.
- [ ] User awareness where required.

#### 8.3 AI-assisted workflows

- [ ] Learning assistance.
- [ ] Content support.
- [ ] Administrative assistance.
- [ ] Data analysis.
- [ ] Operational forecasting.
- [ ] Search assistance.
- [ ] Recommendations.
- [ ] Workflow assistance.

#### 8.4 Human authority boundaries

- [ ] AI cannot independently authorize restricted access.
- [ ] AI cannot independently issue official qualifications.
- [ ] AI cannot independently determine official grades without the defined institutional process.
- [ ] AI cannot independently close safeguarding incidents.
- [ ] AI cannot independently release quarantined records.
- [ ] AI cannot independently authorize financial or institutional decisions requiring human authority.
- [ ] AI recommendations must be distinguishable from authoritative decisions.
- [ ] Human overrides must be attributable and auditable.

**Limits:** No unreviewed high-impact automation, no hidden model authority and no use of sensitive data outside its permitted purpose.

**Stage 8 completion:** AI capabilities are governed, evaluated, monitored and subordinate to legitimate human and institutional authority.

### STAGE 9 — INTEGRATION, MIGRATION AND DATA PORTABILITY

**Objective:** Make OmniEd interoperable with existing institutional systems and support safe institutional transitions.

#### 9.1 External integration

- [ ] Institutional identity integration.
- [ ] SIS integration.
- [ ] Academic record exchange.
- [ ] Learning platform integration.
- [ ] Finance integration.
- [ ] Communication integration.
- [ ] Government or regulatory integration where applicable.
- [ ] External service integration.
- [ ] Secure connector lifecycle.

#### 9.2 Integration controls

- [ ] Explicit source and destination authority.
- [ ] Data ownership.
- [ ] Contract version.
- [ ] Schema validation.
- [ ] Authentication.
- [ ] Authorization.
- [ ] Idempotency.
- [ ] Replay handling.
- [ ] Rate limiting.
- [ ] Error handling.
- [ ] Audit.
- [ ] Monitoring.
- [ ] Revocation.

#### 9.3 Data migration

- [ ] Source assessment.
- [ ] Data classification.
- [ ] Ownership mapping.
- [ ] Identity matching.
- [ ] Data quality validation.
- [ ] Migration plans.
- [ ] Dry runs.
- [ ] Reconciliation.
- [ ] Exception handling.
- [ ] Provenance preservation.
- [ ] Rollback or recovery strategy.
- [ ] Final verification.

#### 9.4 Data portability

- [ ] Complete exports.
- [ ] Structured formats.
- [ ] Ownership preservation.
- [ ] Record relationships.
- [ ] Evidence and provenance.
- [ ] Attachments.
- [ ] Version information.
- [ ] Integrity verification.
- [ ] Import validation.
- [ ] Access and disclosure controls.

**Limits:** No silent migration loss, no false ownership reassignment, no uncontrolled bulk export and no assumption that successful transport means successful reconciliation.

**Stage 9 completion:** External exchanges and migrations preserve data meaning, authority, ownership, integrity and provenance.

### STAGE 10 — SECURITY, PRIVACY AND SAFEGUARDING ASSURANCE

**Objective:** Demonstrate that the complete platform protects people, institutions and information.

#### 10.1 Threat model

- [ ] Identify assets.
- [ ] Identify trust boundaries.
- [ ] Identify threat actors.
- [ ] Identify abuse cases.
- [ ] Identify attack paths.
- [ ] Assess risk.
- [ ] Assign owners.
- [ ] Define mitigations.
- [ ] Define residual risk.
- [ ] Reassess after material changes.

#### 10.2 Security assurance

- [ ] Authentication verification.
- [ ] Authorization verification.
- [ ] Tenant isolation.
- [ ] Institution isolation.
- [ ] Privileged access.
- [ ] Device trust.
- [ ] Cryptographic controls.
- [ ] Secrets management.
- [ ] Dependency security.
- [ ] Secure build pipeline.
- [ ] Software supply-chain controls.
- [ ] Vulnerability management.
- [ ] Penetration testing.
- [ ] Incident response.

#### 10.3 Privacy assurance

- [ ] Data inventory.
- [ ] Classification.
- [ ] Processing purposes.
- [ ] Lawful authority.
- [ ] Consent where applicable.
- [ ] Data minimization.
- [ ] Retention.
- [ ] Deletion.
- [ ] Legal holds.
- [ ] Data subject requests.
- [ ] Cross-border transfers.
- [ ] Processor accountability.
- [ ] Analytics and AI data use.

#### 10.4 Safeguarding assurance

- [ ] Restricted information access.
- [ ] Incident lifecycle.
- [ ] Emergency authority.
- [ ] Break-glass controls.
- [ ] Conflict-of-interest handling.
- [ ] Independent review.
- [ ] Evidence integrity.
- [ ] Multi-institution incidents.
- [ ] Physical safeguarding terminal coverage.
- [ ] Device and room readiness.
- [ ] Outage and fallback behavior.

#### 10.5 Adversarial verification

- [ ] Cross-tenant attempts.
- [ ] Cross-institution attempts.
- [ ] Privilege escalation.
- [ ] Forged identity.
- [ ] Stale authority.
- [ ] Revoked credentials.
- [ ] Replay attacks.
- [ ] Duplicate events.
- [ ] Malformed evidence.
- [ ] Unauthorized exports.
- [ ] Cache leakage.
- [ ] Search leakage.
- [ ] Background-job authorization bypass.
- [ ] Offline abuse.
- [ ] Compromised-device scenarios.

**Stage 10 completion:** Security, privacy and safeguarding controls are verified across all relevant platform boundaries, with residual risks documented and accountable.

### STAGE 11 — RELIABILITY, PERFORMANCE AND OPERATIONAL READINESS

**Objective:** Demonstrate that the platform can operate consistently and recover safely.

#### 11.1 Reliability architecture

- [ ] Service criticality classification.
- [ ] Availability objectives.
- [ ] Failure-domain analysis.
- [ ] Dependency failure behavior.
- [ ] Queue recovery.
- [ ] Event recovery.
- [ ] Data recovery.
- [ ] Service degradation.
- [ ] Graceful shutdown.
- [ ] Disaster recovery.

#### 11.2 SLO, RPO and RTO

- [ ] Define service-level objectives.
- [ ] Define service-level indicators.
- [ ] Define RPO by service criticality.
- [ ] Define RTO by service criticality.
- [ ] Define measurement.
- [ ] Define alert thresholds.
- [ ] Define escalation.
- [ ] Verify actual recovery against approved objectives.

Numerical values must be established and approved by the responsible reliability decision. They must not be guessed.

#### 11.3 Performance

- [ ] Load testing.
- [ ] Stress testing.
- [ ] Concurrency testing.
- [ ] Database performance.
- [ ] Search performance.
- [ ] Synchronization performance.
- [ ] Low-bandwidth performance.
- [ ] Device resource usage.
- [ ] Large institutional workload testing.
- [ ] Capacity planning.

#### 11.4 Operations

- [ ] Service monitoring.
- [ ] Logging.
- [ ] Tracing.
- [ ] Alerting.
- [ ] Incident management.
- [ ] Operational access control.
- [ ] Configuration management.
- [ ] Backup verification.
- [ ] Recovery drills.
- [ ] Change management.
- [ ] Support procedures.
- [ ] Service ownership.

#### 11.5 Deployment

- [ ] Reproducible packaging.
- [ ] Environment configuration.
- [ ] Secrets management.
- [ ] Database migration.
- [ ] Deployment validation.
- [ ] Health checks.
- [ ] Readiness checks.
- [ ] Rollback strategy.
- [ ] Version compatibility.
- [ ] Production topology review.
- [ ] Infrastructure security.

**Stage 11 completion:** Deployment, monitoring, recovery and operational procedures are demonstrably reliable against approved objectives.

### STAGE 12 — INSTITUTIONAL PILOT AND REAL-WORLD VALIDATION

**Objective:** Demonstrate that OmniEd works in real educational environments.

#### 12.1 Pilot preparation

- [ ] Identify participating institutions.
- [ ] Define institutional objectives.
- [ ] Define pilot scope.
- [ ] Define participating users.
- [ ] Define data authority.
- [ ] Define responsibilities.
- [ ] Define support arrangements.
- [ ] Define security and privacy requirements.
- [ ] Define safeguarding arrangements.
- [ ] Define success measures.
- [ ] Obtain required approvals.

#### 12.2 Institutional onboarding

- [ ] Institution identity verification.
- [ ] Tenant and institutional configuration.
- [ ] Organization setup.
- [ ] User onboarding.
- [ ] Identity federation.
- [ ] Role and permission configuration.
- [ ] Device onboarding.
- [ ] Data migration where applicable.
- [ ] Training.
- [ ] Operational readiness checks.

#### 12.3 Pilot execution

- [ ] Test actual institutional workflows.
- [ ] Test cross-domain operations.
- [ ] Test offline operation.
- [ ] Test low-data operation.
- [ ] Test integrations.
- [ ] Test safeguarding procedures.
- [ ] Test recovery.
- [ ] Collect genuine user feedback.
- [ ] Collect operational evidence.
- [ ] Record defects.
- [ ] Record limitations.
- [ ] Track agreed corrective actions.

#### 12.4 Pilot evaluation

- [ ] Compare actual results against predefined success criteria.
- [ ] Verify user and institutional outcomes.
- [ ] Verify reliability.
- [ ] Verify security.
- [ ] Verify privacy.
- [ ] Verify data integrity.
- [ ] Verify support readiness.
- [ ] Verify operational cost and sustainability.
- [ ] Obtain institutional acceptance evidence.

**Limits:** A demonstration is not a pilot. A pilot is not production approval. A successful engineering test is not independent institutional acceptance.

**Stage 12 completion:** Real institutional workflows have been evaluated against predefined criteria and supported by genuine evidence.

### STAGE 13 — INDEPENDENT CONFORMANCE AND PRODUCTION ADOPTION

**Objective:** Establish that the platform is ready for independent implementation, institutional reliance and appropriately governed production adoption.

#### 13.1 Independent conformance

- [ ] Verify protocol conformance.
- [ ] Verify constitutional invariants.
- [ ] Verify authorization.
- [ ] Verify tenant and institution isolation.
- [ ] Verify event integrity.
- [ ] Verify offline behavior.
- [ ] Verify interoperability.
- [ ] Verify privacy.
- [ ] Verify safeguarding.
- [ ] Verify reliability.
- [ ] Verify deployment.
- [ ] Verify traceability.

#### 13.2 Independent review

- [ ] Independent architecture review.
- [ ] Independent security review.
- [ ] Independent privacy review.
- [ ] Independent safeguarding review.
- [ ] Independent interoperability review.
- [ ] Independent operational review.
- [ ] Document findings.
- [ ] Assign corrective actions.
- [ ] Verify closure.
- [ ] Record accepted residual risks.

#### 13.3 Institutional adoption

- [ ] Complete institutional agreements.
- [ ] Complete governance approvals.
- [ ] Complete data-processing arrangements.
- [ ] Complete operational responsibilities.
- [ ] Complete support arrangements.
- [ ] Complete training.
- [ ] Complete onboarding.
- [ ] Complete production acceptance.
- [ ] Establish ongoing monitoring.
- [ ] Establish change and incident governance.

#### 13.4 Production declaration

Production readiness must be based on evidence that:

- [ ] Required engineering gates pass.
- [ ] Required security controls are verified.
- [ ] Privacy and safeguarding obligations are addressed.
- [ ] Recovery and operational objectives are demonstrated.
- [ ] Institutional integrations are verified.
- [ ] Data ownership and authority are explicit.
- [ ] Independent acceptance is available where required.
- [ ] Governance approvals are genuine and traceable.
- [ ] Open risks are documented and accepted by authorized parties.

**Stage 13 completion:** The product has the evidence, approvals and operational capability necessary for the specific production scope being declared.

## PART III — UEP ARCHITECTURE DECISION INVENTORY

- The UEP decision register currently identifies UEP-ADR-001 through UEP-ADR-019.

The following subjects must remain traceable through the implementation and verification stages.

**Decision status rule:** The existence of an ADR or a passing implementation test does not establish formal approval. The authoritative register and governance evidence determine status.

#### OmniEd decision tracking

The Master Blueprint contains provisional OMN-ADR-001 through OMN-ADR-020 subjects covering:

- Domain ownership.
- Canonical learning model.
- Curriculum graph.
- Assessment authority.
- Mastery model.
- Collaboration model.
- AI authority.
- Authorization.
- Institutional authority.
- Safeguarding.
- Classroom Safeguarding Terminal.
- Finance.
- Marketplace.
- Content licensing.
- Offline synchronization.
- Global configuration.
- Data classification.
- Integration.
- Runtime architecture.
- Reliability.

These identifiers remain provisional tracking references until their status and governance are reconciled.

## PART IV — UNIVERSAL REQUIREMENTS FOR EVERY DOMAIN AND SUBUNIT

- No domain is complete simply because its primary screen or database table exists.
- Every domain and every material subunit must satisfy the following requirements.

### 1. Domain definition

- [ ] Purpose.
- [ ] Scope.
- [ ] Accountable owner.
- [ ] Users and stakeholders.
- [ ] Domain boundaries.
- [ ] Authoritative responsibilities.
- [ ] Dependencies.
- [ ] Exclusions.

### 2. Data and records

- [ ] Data model.
- [ ] Record ownership.
- [ ] Institutional scope.
- [ ] Tenant scope.
- [ ] Data classification.
- [ ] Data provenance.
- [ ] Versioning.
- [ ] Retention.
- [ ] Deletion.
- [ ] Migration.
- [ ] Export.
- [ ] Audit.

### 3. Authority and security

- [ ] Actors.
- [ ] Roles.
- [ ] Permissions.
- [ ] Relationships.
- [ ] Policies.
- [ ] Restrictions.
- [ ] Obligations.
- [ ] Delegations.
- [ ] Revocation.
- [ ] Authorization enforcement.
- [ ] Failure behavior.

### 4. Workflows

- [ ] Workflow initiation.
- [ ] Preconditions.
- [ ] Validation.
- [ ] State transitions.
- [ ] Approvals.
- [ ] Rejections.
- [ ] Cancellation.
- [ ] Escalation.
- [ ] Exceptions.
- [ ] Recovery.
- [ ] Closure.

### 5. Events and integration

- [ ] Commands.
- [ ] Events.
- [ ] Queries.
- [ ] Correlation.
- [ ] Idempotency.
- [ ] Ordering.
- [ ] Version compatibility.
- [ ] Integration authority.
- [ ] Error handling.
- [ ] Reconciliation.

### 6. Offline operation

- [ ] Offline capability classification.
- [ ] Local capture.
- [ ] Local persistence.
- [ ] Offline authorization.
- [ ] Data synchronization.
- [ ] Conflict handling.
- [ ] Revocation.
- [ ] Recovery.
- [ ] Low-data behavior.

### 7. User experience

- [ ] Role-aware experience.
- [ ] Accessible design.
- [ ] Responsive behavior.
- [ ] Localization.
- [ ] Clear status.
- [ ] Clear error messages.
- [ ] Appropriate confirmation.
- [ ] Safe destructive actions.
- [ ] Offline awareness.

### 8. Verification

- [ ] Unit tests.
- [ ] Integration tests.
- [ ] Contract tests.
- [ ] Authorization tests.
- [ ] Adversarial tests.
- [ ] Migration tests.
- [ ] Offline tests.
- [ ] Recovery tests.
- [ ] Performance tests where applicable.
- [ ] Evidence and acceptance.

## PART V — VERIFICATION AND RELEASE RULES

### 1. Engineering verification

Use the actual repository-defined verification commands. The established project workflow includes:

- node --check for changed JavaScript modules.
- npm test.
- npm run test:protocol.
- npm run release:gate.
- git diff --check.
- git status --short.
- Do not assume a script exists simply because a similar command is common in another project.

### 2. Verification evidence

Every claimed result must identify:

- What was tested.
- Which implementation version was tested.
- Which contract version was tested.
- Which test or evidence produced the result.
- The actual result.
- Any skipped or excluded coverage.
- Remaining limitations.

### 3. Release classification

Keep these states distinct:

- Implementation exists.
- Engineering validation passes.
- Evidence is signed and verifiable.
- Independent acceptance is complete.
- Institutional pilot is complete.
- Production adoption is approved.
- Passing one state does not automatically establish the next.

### 4. Fixed-scope completion rule

- Every stage must have its acceptance criteria defined before implementation begins.

Once the agreed criteria are satisfied:

- Record the stage as complete against that scope.
- Record the actual test and verification evidence.
- Record separately any independent approval or external evidence still outstanding.
- Do not reopen the stage merely to introduce unrelated requirements.
- Move genuinely separate issues into their own tracked work items.
- Do not continually add requirements after the user has satisfied the agreed scope.
- This is a mandatory project execution discipline.

## PART VI — CURRENT PROJECT POSITION AND NEXT WORK

### 1. Completed engineering work

- The current authorization restriction-enforcement work has passed its agreed tested scope.

Verified in the latest supplied run:

- [ ] Resource-type binding in authorization.
- [ ] Persisted restriction enforcement in the PDP.
- [ ] Deny restrictions override evaluator permits.
- [ ] Obligations propagate into decision evidence.
- [ ] PEP verifies obligations before execution.
- [ ] Missing restriction evidence fails closed.
- [ ] Cross-institution and cross-tenant restriction isolation.
- [ ] Service-principal authorization regression resolved.
- [ ] Focused authorization suite: 113/113 passing.
- [ ] Release gate: PASS.

The release gate classified the result as:

- ENGINEERING_VALIDATION_PASSED_PENDING_SIGNED_EVIDENCE

The trust store was not configured and independent acceptance remained pending. These are evidence conditions, not failed tests.

### 2. Phase 42

- [ ] Engineering release gate passed.
- [ ] Six release gates passed in the supplied run.
- [ ] Configure and verify the trusted evidence store.
- [ ] Obtain genuine signed institutional acceptance evidence.
- [ ] Complete independent acceptance.
- [ ] Complete outstanding external institutional sign-off.

The engineering baseline is frozen. Do not reopen completed engineering scope merely to address separate acceptance dependencies.

### 3. Immediate next engineering work

- Universal workspace authorization boundary
- [ ] Inspect the existing universal workspace navigation and authorization path.
- [ ] Ensure authorization-service unavailability does not expose protected navigation or operations.
- [ ] Ensure direct navigation cannot bypass server-side authorization.
- [ ] Ensure unresolved institutional context fails closed.
- [ ] Ensure role and permission visibility are consistent with actual server authority.
- [ ] Add or use focused regression tests for the agreed failure cases.
- [ ] Run the relevant focused tests.
- [ ] Run the full release gate.
- [ ] Record the result and close this work item.

This is a bounded correction, not a reason to reopen the completed restriction-enforcement audit.

### 4. Following product-development sequence

- Universal workspace and navigation.
- Institutional Console.
- Universal identity and context integration.
- Canonical domain registry and capability map reconciliation.
- Shared platform capabilities.
- Cross-domain workflow orchestration.
- Domain-by-domain implementation and integration.
- Offline-first integration across all domains.
- Security, privacy and safeguarding verification.
- Operational readiness.
- Institutional pilot.
- Independent conformance and adoption.

## PART VII — FINAL DEFINITION OF DONE

OmniEd must not be declared complete simply because every domain has a user interface or because the main test suite passes.

- The full platform must demonstrate all of the following.

#### A. Product completeness

- [ ] All canonical domains are accounted for.
- [ ] All required domain capabilities are implemented or explicitly classified as deferred.
- [ ] Users can perform real workflows.
- [ ] Cross-domain operations work through defined contracts.
- [ ] Institutional configuration is supported.
- [ ] The platform remains a universal operating platform.

#### B. Protocol completeness

- [ ] Constitutional requirements are traceable.
- [ ] Protocol contracts are defined.
- [ ] Events and commands are consistent.
- [ ] Interoperability is testable.
- [ ] Independent implementations are possible.
- [ ] Conformance evidence exists.

#### C. Authority and trust

- [ ] Identity is canonical.
- [ ] Tenant and institution are distinct.
- [ ] Resource ownership is explicit.
- [ ] Authorization is enforced.
- [ ] Revocation is effective.
- [ ] Privileged operations are accountable.
- [ ] No unauthorized authority escalation is possible.

#### D. Safety and privacy

- [ ] Security controls are verified.
- [ ] Privacy controls are implemented.
- [ ] Safeguarding requirements are met.
- [ ] Restricted information remains protected.
- [ ] Audit and provenance are preserved.
- [ ] Emergency access is controlled.

#### E. Offline and reliability

- [ ] Offline workflows are supported where required.
- [ ] Low-data operation is verified.
- [ ] Synchronization preserves integrity.
- [ ] Conflicts are handled explicitly.
- [ ] Recovery is demonstrated.
- [ ] Approved reliability objectives are met.

#### F. Operational readiness

- [ ] Deployment is reproducible.
- [ ] Monitoring is operational.
- [ ] Recovery is tested.
- [ ] Support processes exist.
- [ ] Institutional onboarding is documented.
- [ ] Operational responsibilities are assigned.

#### G. Independent and institutional evidence

- [ ] Independent verification is complete where required.
- [ ] Institutional acceptance is genuine and traceable.
- [ ] Open risks are documented.
- [ ] Required governance approvals are recorded.
- [ ] Production scope is explicitly approved.

## FINAL PROJECT RULE

OmniEd is one universal education operating platform, supported by a universal protocol, with independently accountable domains and shared capabilities.

Every component must respect the same foundational principles:

- Authority must be explicit.
- Ownership must be explicit.
- Security must be enforced.
- Privacy must be protected.
- Safeguarding must be built into the architecture.
- Offline operation must be foundational.
- Interoperability must be deliberate.
- Evidence must support claims.
- Governance must remain honest.
- The platform must serve real educational institutions and the people within them.

No domain, feature, integration, AI capability, administrator role, device, workflow or future extension is exempt from these requirements.

The objective is not to finish a collection of features. It is to build a complete, reliable, secure, interoperable and institutionally usable universal education operating platform.

## Appendix — How this plan should be used

This is the master execution baseline. It is intentionally broader than the immediate development queue.

Three distinctions matter:

- [ ] Master requirements: what the finished platform must satisfy.
- [ ] Stage acceptance criteria: what must be demonstrated before a stage is closed.
- [ ] Immediate TODOs: the specific work currently ready to execute.

We should not try to implement every checkbox simultaneously. We work in sequence, preserve cross-cutting requirements, and close each stage against its agreed acceptance criteria.

One important limitation: this is a consolidated master plan based on the established project context and retrieved architecture records. It is not yet a line-by-line reconciliation against every current repository specification. In particular, the canonical 13-domain catalogue, all detailed domain subunits and the ten outstanding decision-closure evidence requirements must retain their authoritative source definitions rather than be replaced by this summary.
