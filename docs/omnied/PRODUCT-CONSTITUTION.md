# OmniEd Product Constitution

Status: Proposed — governing architecture baseline
Scope: Complete OmniEd education operating platform
Relationship: OmniEd implements the Universal Education Protocol (UEP)

## 1. Product identity

OmniEd is a comprehensive, configurable, globally interoperable education
operating platform designed to support the complete education ecosystem.

OmniEd is not defined by one feature, workflow, customer type, or education
record format. It is not merely an LMS, SIS, virtual classroom, transcript
service, credential marketplace, or school administration application.

It provides a connected operating environment for learners, educators,
families, institutions, education providers, and authorized ecosystem partners.

Its architecture must support different educational systems, institutional
structures, age groups, learning models, geographies, languages, connectivity
conditions, and economic environments.

## 2. UEP and OmniEd responsibilities

### Universal Education Protocol (UEP)

UEP is the technology-independent protocol and trust foundation.

It defines and supports:
- Universal contracts and interoperability conventions.
- Identity and institutional authority boundaries.
- Authentication and authorization evidence.
- Policy and governance boundaries.
- Event identity, provenance, integrity, and lifecycle conventions.
- Secure exchange between independently operated systems.
- Explicit handling of conflicts, revocation, and stale authority.

UEP must remain independently implementable by third parties.
It must not become a private protocol that requires OmniEd.

### OmniEd

OmniEd is a comprehensive platform that implements UEP.

It provides:
- Education-specific applications and workflows.
- Institutional and learner experiences.
- Domain services and operational interfaces.
- Local-first applications and synchronization.
- Safeguarding workflows and operational controls.
- Integration and extension capabilities.

UEP supplies shared trust and interoperability foundations.
OmniEd supplies the complete education operating environment.

## 3. Architecture domains

The following domains define the complete capability scope.

### 3.1 Identity and Institutions
- Institution profiles, registration, and institutional structures.
- Schools, colleges, universities, training providers, and campuses.
- Departments, faculties, programs, and organizational hierarchy.
- Learner, educator, parent, guardian, and staff identities.
- Admissions, enrollment, memberships, and affiliations.
- Identity federation and institutional relationships.
- Roles, responsibilities, and delegated authority.

### 3.2 Learning and Curriculum
- Curriculum, subjects, courses, modules, lessons, and learning materials.
- Learning objectives, outcomes, and competency frameworks.
- Personalized, adaptive, self-paced, and lifelong learning.
- Learning pathways, programs, prerequisites, and progression.
- Cross-institution and multidisciplinary learning.
- Learning plans and outcomes tracking.

### 3.3 Teaching and Delivery
- Classroom and course management.
- Lesson planning, timetables, and schedules.
- In-person, virtual, and hybrid delivery.
- Assignments, instructional materials, and assessments.
- Teacher dashboards and instructional insights.
- Teaching collaboration and professional development.
- Classroom resource and activity management.

### 3.4 Assessment and Academic Records
- Exams, quizzes, tests, assignments, and projects.
- Formative, summative, and competency-based assessment.
- Rubrics, grading, gradebooks, and progress tracking.
- Academic records, qualifications, and credentials.
- Achievement histories and progression evidence.
- Records exchange, verification, reconciliation, and correction.
- Assessment and academic performance analytics.

Academic records are one capability within OmniEd, not the identity
or commercial definition of the platform.

### 3.5 Collaboration and Projects
- Group learning, teams, and discussions.
- Peer learning, shared workspaces, and collaborative projects.
- Peer assessment and knowledge sharing.
- Academic communities and cross-institution collaboration.
- Research and project collaboration.

### 3.6 Laboratories and Practical Learning
- Virtual laboratories and simulations.
- Practical exercises, experiments, and technical training.
- Skills practice and practical assessment.
- Lab resources, equipment, and facility scheduling.
- Research environments and project-based learning.
- Practical competency development.

### 3.7 AI and Intelligence
- Learning assistants and tutoring support.
- Personalized recommendations and learning insights.
- Early identification of learning difficulties.
- Curriculum and teaching recommendations.
- Institutional analytics and operational intelligence.
- Administrative assistance and workflow automation.
- Natural-language interaction, intelligent search, and content assistance.

AI must not independently establish institutional authority, make
unreviewed high-impact decisions, or override authorized human responsibility.

### 3.8 Family and Community
- Parent and guardian experiences.
- Authorized learner progress and attendance information.
- Family communications and parent-teacher interaction.
- School and education communities.
- Learner support and community education.
- Permission-controlled access to learner information.

### 3.9 Institutional Operations
- Institutional administration and staff operations.
- Calendars, timetables, facilities, and resource management.
- Enrollment and attendance workflows.
- Case management, approvals, and operational reporting.
- Institutional performance and resource allocation.
- Policy-driven operational automation.

### 3.10 Safeguarding
- Learner welfare and safeguarding processes.
- Incident reporting and case management.
- Restricted access to sensitive information.
- Escalation, duty of care, and referral workflows.
- Safeguarding policies, audit, and risk identification.

### 3.11 Finance and Commerce
- Tuition, fees, billing, and invoicing.
- Payment-provider integrations.
- Scholarships and financial aid.
- Budgets, financial reporting, and reconciliation.
- Procurement, vendors, and resource purchasing.
- Commercial education offerings.

Regulated financial activity must remain within properly authorized
and licensed providers. OmniEd must not assume custody or settlement authority.

### 3.12 Resources and Content
- Digital libraries and learning repositories.
- Content management and educational resources.
- Videos, interactive materials, documents, and publications.
- Open educational resources and discovery.
- Sharing, licensing, recommendations, and version management.

### 3.13 Integration and Marketplace
- APIs and external system integrations.
- Third-party applications and extensions.
- Integration marketplace and developer capabilities.
- Interoperability and data exchange.
- External learning platforms and credential providers.
- Institutional and ecosystem partnerships.

### 3.14 Security and Trust
- Authentication and authorization.
- Identity and access management.
- RBAC, ABAC, and ReBAC.
- Institutional trust and policy enforcement.
- Privacy, data protection, and auditability.
- Monitoring and incident response.
- Data provenance, integrity, and secure interoperability.
- Governance and compliance support.

Security and trust are cross-cutting foundations as well as a logical domain.

### 3.15 Child Safeguarding and Transportation Protection
- Secure child pickup and drop-off.
- Authorized guardian and collector verification.
- Custody restrictions and child-specific permissions.
- Short-lived, single-use pickup authorization.
- Independent staff verification and controlled handover.
- Classroom alerts and staff acknowledgment.
- Dedicated devices in every classroom and activity room.
- Child boarding and disembarking verification.
- Authorized transport staff, vehicles, routes, and manifests.
- Guardian notifications and journey monitoring.
- Unexpected events, missing-child escalation, and emergency procedures.
- Offline safeguarding procedures and later evidence reconciliation.

A token, QR code, device, location signal, or proximity event is evidence.
None independently establishes authority to release or transfer a child.

High-risk handovers require approved verification procedures, including
controlled offline procedures when connectivity is unavailable.

## 4. Product-facing capability areas

The platform experience may be organized around these capability areas:

1. Learn
2. Teach
3. Collaborate
4. Explore
5. Intelligence
6. Family
7. Operate
8. Communicate
9. Manage
10. Resources and Content
11. Integrate
12. Extend

These are product-facing groupings. They do not replace the architecture
domains or require fifteen separate applications.

## 5. Mandatory cross-cutting principles

### 5.1 Offline-first

Offline-first is a foundational architecture requirement, not a later
optimization or optional feature.

Every domain must define which operations can be performed locally,
which require connectivity, and how local actions are reconciled.

The platform must support:
- Local application operation.
- Protected local data storage.
- Queued and resumable synchronization.
- Explicit conflict detection and resolution.
- Bandwidth-aware synchronization.
- Clear distinction between locally recorded and authoritatively accepted actions.
- Safe behavior during prolonged disconnection.

### 5.2 Low-data and affordability

The platform must work in environments where mobile data is expensive,
connectivity is intermittent, devices are modest, and power is unreliable.

Requirements include:
- Text-first experiences where appropriate.
- Optional compressed and downloadable media.
- User and institutional control of automatic downloads.
- Incremental and resumable synchronization.
- Compressed images and efficient payloads.
- Lightweight notifications.
- Configurable local retention.
- Battery-conscious operation.
- Affordable Android and modest-hardware support.
- Visibility into data consumption.

Nigeria and similar operating environments must be considered from the
beginning, alongside underserved communities globally.

### 5.3 Offline security

Offline operation must never silently weaken security or institutional authority.

Requirements include:
- Explicit offline authorization rules and validity limits.
- Protected local credentials and data.
- Priority synchronization of revocation information.
- Defined behavior when authority information becomes stale.
- Auditable local actions.
- Explicit reconciliation of queued actions.
- No false claim that a remote operation succeeded.
- Approved fallback procedures for high-risk safeguarding workflows.

### 5.4 Privacy and data minimization
- Collect only information needed for an authorized purpose.
- Apply purpose limitation and retention rules.
- Protect sensitive learner and safeguarding information.
- Enforce institutional and tenant boundaries.
- Record access to protected information.
- Do not use learner data for unrelated purposes without proper authority.

### 5.5 Accessibility and inclusion
- Support different abilities and assistive technologies.
- Design for varied literacy and digital literacy levels.
- Support localization and multiple languages.
- Accommodate different educational systems and institutional models.
- Avoid assuming expensive hardware or continuous broadband.

### 5.6 Interoperability
- Use documented, versioned, and testable contracts.
- Avoid unnecessary vendor lock-in.
- Preserve source provenance and institutional authority.
- Support independently operated systems.
- Do not treat successful message delivery as proof of authoritative acceptance.

### 5.7 Human and institutional responsibility
- Authentication is not authorization.
- A user account does not establish institutional authority.
- AI recommendations do not constitute institutional decisions.
- High-impact decisions require appropriate human and institutional control.
- Conflicts and uncertainty must be visible and handled explicitly.

## 6. Non-negotiable engineering boundaries

The existing UEP security and trust principles remain in force:

- Tenant is not institution.
- Authentication is not authorization.
- RBAC, ABAC, and ReBAC are complementary.
- Policy enforcement must fail closed.
- Client-supplied claims do not establish authority.
- Event identity is distinct from message identity and idempotency.
- No last-write-wins resolution for authoritative conflicts.
- Conflicting or untrusted evidence must not silently become eligible.
- Revocation and authority changes must be respected.
- AI cannot authorize, settle, or release quarantined operations.
- A queued local action is not automatically an accepted authoritative action.

Existing validated UEP capabilities must be preserved and reused where appropriate.

## 7. Architecture implementation discipline

The complete product vision does not mean implementing every domain at once.

Implementation must be incremental and dependency-aware.

For every domain:
1. Define its purpose and users.
2. Define capabilities and explicit exclusions.
3. Identify dependencies on UEP and other domains.
4. Define authoritative data ownership.
5. Define authorization and privacy boundaries.
6. Define online and offline behavior.
7. Define low-data and modest-device behavior.
8. Define events, evidence, and audit requirements.
9. Define failure, recovery, and conflict behavior.
10. Define measurable acceptance criteria.
11. Implement automated tests.
12. Record what has actually been validated.

Do not label planned functionality as implemented.
Do not label automated test success as independent institutional adoption.
Do not claim production readiness beyond the evidence available.

## 8. Current implementation interpretation

The existing UEP security, trust, event, authorization, runtime,
deployment-assurance, and academic-record reconciliation work is part
of the foundation.

It does not mean all fifteen OmniEd domains have been implemented.

Academic records exchange and reconciliation remain a subsystem within
Assessment and Academic Records.

Other domains must be assessed against repository evidence before their
implementation status is classified.

## 9. Governing decision

All future OmniEd architecture, implementation, testing, and documentation
must preserve this constitution.

A narrower implementation milestone may be selected for engineering
sequencing, but it must never redefine or remove the complete product vision.

Changes to this constitution require explicit architectural review and
documented rationale.
