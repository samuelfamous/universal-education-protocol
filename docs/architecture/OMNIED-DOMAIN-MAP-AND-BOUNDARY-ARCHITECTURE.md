# OMNIED DOMAIN MAP AND BOUNDARY ARCHITECTURE

**Document ID:** OMNIED-DOMAIN-001
**Version:** 0.3.0
**Status:** Proposed for Architecture Review
**Product:** OmniEd
**Underlying Protocol:** Universal Education Protocol (UEP)
**Parent Document:** OMNIED-PRODUCT-001
**Document Type:** Domain Map and Boundary Architecture
**Supersedes:** Version 0.2.0

---

# 1. Purpose and Scope

This document establishes the logical domain boundaries of OmniEd.

The OmniEd Product Constitution defines the product vision and capability catalogue. This document translates that vision into independently understandable business domains with explicit responsibilities, authoritative record ownership, dependencies and interaction rules.

Its purpose is to prevent:

- Overlapping domain responsibilities.
- Duplicate ownership of authoritative records.
- Uncontrolled dependencies between product capabilities.
- Product modules bypassing shared UEP contracts.
- Premature microservice decomposition.
- Inconsistent representations of educational facts.
- Uncontrolled sharing of learner and institutional information.
- Confusion between institutional governance and operational execution.
- Confusion between instructional activities, submitted evidence and academic decisions.
- Duplication of UEP foundational capabilities inside OmniEd.
- Confusion between a workflow interaction and the authoritative decision or record it references.
- Reporting projections or AI-derived information becoming competing institutional truth.
- Marketplace, content-rights and financial responsibilities becoming conflated.

This document defines logical architecture, not physical deployment.

It does not select programming languages, databases, frameworks, cloud providers, vendors or service topology.

# 2. Architectural Foundation

## 2.1 The relationship between UEP and OmniEd

UEP and OmniEd have different responsibilities.

**UEP provides shared protocol foundations**, including:

- Identity.
- Relationships.
- Spaces.
- Events.
- Ledgers.
- Policies.
- Tenancy and institutional scope.
- Authorization contracts.
- Audit and provenance.
- Synchronization and interoperability.
- Protocol governance and versioning.

**OmniEd provides education-specific capabilities**, including:

- Institutional academic structures and governance configuration.
- Curriculum and learning.
- Teaching and classroom delivery.
- Assessment and academic records.
- Collaboration and projects.
- Laboratories and practical education.
- AI and adaptive learning.
- Family-facing educational experiences.
- Communication and community.
- Institutional operations and safeguarding workflows.
- Financial and commercial operations.
- Educational content and resources.
- Integrations and extensions.

OmniEd MUST consume UEP contracts rather than independently redefine them.

## 2.2 The domain boundary rule

Each OmniEd domain MUST have:

1. A clearly defined business responsibility.
2. Explicit ownership of its authoritative records.
3. Defined inputs and outputs.
4. Documented dependencies.
5. Defined authorization requirements.
6. Event and audit responsibilities.
7. Clear rules for interacting with other domains.
8. A defined boundary between authoritative records and derived projections.
9. An accountable operational owner.

A domain may expose capabilities to other domains, but it must not surrender ownership of its authoritative business decisions merely because another domain needs the information.

## 2.3 Logical domains are not microservices

A domain represents a business responsibility, not necessarily a separate running application.

Multiple domains may initially operate inside one modular application or deployment.

Physical separation should occur only when justified by measurable requirements such as independent scaling, isolation, availability, deployment or operational ownership.

The logical boundaries MUST exist before any physical decomposition.

## 2.4 Authority is different from presentation

A product module, dashboard, portal, device or user interface presents capabilities and information.

It does not become the authoritative owner of the underlying business records merely because it creates or displays them.

A record's authority is determined by its owning domain and applicable UEP ownership contracts, not by:

- Which screen displays it.
- Which device created a local copy.
- Which application initiated a request.
- Which database happens to store it.
- Which AI model processed it.
- Which integration transmitted it.
- Which report or dashboard aggregates it.

## 2.5 Authoritative records and derived information

A domain may provide information to another domain through authorized contracts.

The consuming domain may maintain:

- Read models.
- Search indexes.
- Reporting projections.
- Caches.
- Analytics datasets.
- Offline copies.
- AI context representations.
- Learner-curated references and collections.

These are not automatically authoritative records.

Every projection MUST identify its source, purpose, synchronization behavior, freshness expectations and limitations. Where a projection combines multiple sources, it MUST preserve the lineage of each source and the applicable calculation or transformation.

A projection MUST NOT silently become a competing source of institutional truth.

## 2.6 Ownership vocabulary

Architecture and implementation specifications MUST distinguish:

- **Record owner:** the domain or UEP authority accountable for the authoritative record.
- **Data custodian or processor:** the party responsible for storing or processing data without thereby acquiring decision authority.
- **Source domain:** the domain that originated or maintains the authoritative source record.
- **Consuming domain:** a domain using authorized information from a source.
- **Participating institution:** an institution involved in a workflow without necessarily owning every record in it.
- **Accountable institution:** the institution responsible for a specified decision or record under the applicable UEP contracts.
- **Actor:** the person or machine identity performing an action.
- **Projection:** a derived representation maintained for a defined purpose.

These terms MUST NOT be treated as interchangeable. Institutional ownership and tenant context MUST follow the applicable UEP contracts, including canonical record-owner context.

# 3. OmniEd Domain Map

OmniEd is organized into thirteen logical product domains.

| ID | Domain | Primary responsibility |
|---|---|---|
| OM-D01 | Institutional Structure and Governance | Educational organization, academic structure and institutional configuration |
| OM-D02 | Learning and Curriculum | Learning structures, objectives, competencies and pathways |
| OM-D03 | Teaching and Delivery | Instruction, lesson preparation and classroom delivery |
| OM-D04 | Assessment and Academic Records | Assessment evidence, evaluation, grades and formal academic outcomes |
| OM-D05 | Collaboration and Projects | Shared learning, group work and contribution evidence |
| OM-D06 | Laboratories and Practical Learning | Experiments, practical activities and applied education |
| OM-D07 | Intelligence and Personalization | AI assistance, knowledge relationships and adaptive learning |
| OM-D08 | Family Experience | Family-facing educational experiences and authorized family workflows |
| OM-D09 | Communication and Community | Messages, announcements and institutional communication |
| OM-D10 | Institutional Operations and Safeguarding | Operational execution and education-specific safeguarding workflows |
| OM-D11 | Finance and Institutional Commerce | Billing, accounting, payments, reconciliation and commercial operations |
| OM-D12 | Educational Resources and Content | Learning materials, content and resource management |
| OM-D13 | Integration and Extension Ecosystem | External systems, marketplace and third-party capabilities |

These are logical business boundaries. They do not imply that every domain must be implemented or deployed independently.

No additional domain is created merely because a capability is exposed through a separate workspace, user experience, integration or deployment unit.

# 4. Domain Specifications

## 4.1 OM-D01 — Institutional Structure and Governance

**Purpose:** Maintain the education-specific organizational and academic context in which OmniEd operates.

### Responsibilities

- Educational institution profiles and institutional configuration.
- Campuses and institutional locations.
- Academic departments.
- Educational programs.
- Organizational academic structures.
- Academic organizational hierarchy.
- Institutional academic calendars and calendar configuration.
- Institutional academic policies and settings.
- Multi-campus academic organization.
- Curriculum adoption and institutional curriculum approval.
- Academic grading scheme configuration.
- Institution-specific academic operating rules.
- Approved institutional configuration history.
- Governance approval and effective-date records for institutional academic configuration.

### Authoritative records

This domain owns education-specific institutional structure and governance configuration.

Examples:

- Academic department definitions.
- Educational program definitions.
- Campus academic configuration.
- Institutional academic calendar definitions.
- Institutional grading scheme configuration.
- Institutional curriculum adoption and approval records.
- Approved institution-specific academic configuration.
- Governance approval history and applicable effective-time metadata.

### Boundaries

This domain does not independently own:

- Global person identity.
- Authentication credentials.
- Universal tenant membership.
- Protocol-level institutional relationships.
- Universal authorization policy evaluation.
- Day-to-day execution of operational workflows.
- Official individual academic results.
- The detailed curriculum definition itself where that definition is owned by OM-D02.

Those concerns belong to UEP or their respective OmniEd domains.

### Governance versus execution

OM-D01 defines and maintains approved institutional structures and configuration.

OM-D10 executes operational workflows within those structures.

For example:

- OM-D01 defines the institution's academic calendar.
- OM-D10 operates attendance and scheduling workflows against that calendar.
- OM-D01 approves or adopts an institutional curriculum.
- OM-D02 maintains the curriculum structure and learning definitions.
- OM-D03 publishes instructional experiences based on the applicable curriculum.
- OM-D01 defines the institution's approved grading configuration.
- OM-D04 records academic outcomes according to the applicable configuration.

Operational activity MUST NOT silently modify approved institutional governance.

Institutional configuration cannot override applicable legal requirements or mandatory UEP constitutional and domain-level requirements.

Approval, adoption, publication and operational activation are distinct lifecycle events. A lesson publication does not constitute institutional curriculum approval.

## 4.2 OM-D02 — Learning and Curriculum

**Purpose:** Define what is being learned, how learning is organized and how educational progression is represented.

### Responsibilities

- Curricula.
- Courses.
- Subjects.
- Topics.
- Concepts.
- Learning objectives.
- Competencies.
- Prerequisite relationships.
- Learning pathways.
- Educational progression structures.
- Independent learning programs.
- Curriculum mapping.
- Prior learning recognition frameworks.
- Curriculum alignment with educational standards.
- Cross-curriculum mapping.
- Learning progression definitions.
- Learning-context organization.
- Learner learning goals and reflections where defined as learning records.
- Learner-curated portfolio organization and references to work held by authoritative source domains.
- Learning activity context and learning-plan organization.

### Authoritative records

- Curriculum definitions.
- Course and subject structures.
- Topic and concept definitions.
- Learning objectives.
- Competency definitions.
- Curriculum-to-competency mappings.
- Learning pathway definitions.
- Prerequisite relationships.
- Curriculum alignment records.
- Learning plans and learning-context records owned by this domain.
- Learner-curated portfolio collections, reflections and references where the domain owns those records.

### Boundaries

This domain defines learning structures and learning-context records but does not independently determine:

- Official grades.
- Examination outcomes.
- Institutional enrollment authority.
- Individual assessment decisions.
- Verified learner identity.
- Final institutional academic progression decisions.
- Ownership of original assessment, collaborative or practical evidence created by other domains.

Assessment outcomes belong to OM-D04.

Institutional academic configuration and curriculum adoption approval belong to OM-D01.

Learner identity and institutional relationships use UEP.

Learning progress projections may consume evidence from Assessment, Teaching, Collaboration and Laboratories, but MUST preserve the distinction between:

1. Observed evidence.
2. Learner reflection or self-report.
3. Inferred or estimated mastery.
4. Formally assessed outcomes.
5. Approved institutional academic decisions.

A learner portfolio may organize references to work without copying or acquiring authority over the original evidence. Where a copy is required for a legitimate purpose, its provenance, source ownership, permissions and retention rules MUST remain identifiable.

## 4.3 OM-D03 — Teaching and Delivery

**Purpose:** Enable educators to prepare, organize and deliver educational experiences.

### Responsibilities

- Teacher workspace.
- Lesson preparation.
- Teacher notes.
- Lesson plans.
- Classroom activities.
- Instructional materials.
- Teaching schedules and instructional planning.
- Assignment creation.
- Homework creation.
- Assignment publication and delivery.
- Classroom instruction.
- Lesson publication.
- Reusable teaching materials created or assembled for instructional use.
- Teacher collaboration workflows that produce instructional material.
- Instructional feedback workflows.
- Teacher preparation and planning tools.
- Lesson delivery history.
- Teaching activity coordination.
- Instructional use of licensed or institutionally available content assets.

### Authoritative records

- Lesson plans.
- Instructional activity definitions.
- Teaching material drafts.
- Published lesson records.
- Teacher-created assignment definitions.
- Assignment delivery records.
- Instructional delivery records.
- Teaching preparation records.
- Instructional compositions and lesson-to-content references.

### Boundaries

Teaching and Delivery owns instructional design, assignment definitions, instructional compositions and delivery.

It does not independently own:

- Official academic grades.
- Curriculum definitions or institutional curriculum approval.
- Student identity.
- Final institutional safeguarding authority.
- Financial transactions.
- Formal assessment decisions.
- Authoritative assessment attempt records.
- Original collaborative development artifacts owned by OM-D05.
- Content intellectual property, licensing authority or canonical content assets owned by OM-D12.

An assignment may be created and published here.

When the assignment is intended to produce an assessment, the assessment attempt and submitted assessment evidence are governed by OM-D04.

When the assignment produces collaborative artifacts, OM-D05 owns those artifacts and their contribution history.

When educators collaboratively develop a lesson, OM-D05 owns the collaboration workspace artifacts, versions and contribution history; OM-D03 owns the resulting instructional material and its instructional lifecycle when accepted into the teaching domain.

When a lesson uses a video, book or other content asset, OM-D12 owns the applicable content asset, metadata, rights and licensing records. OM-D03 owns the instructional composition, context and delivery.

Teaching MUST NOT silently convert instructional feedback into an official academic result or treat publication as institutional curriculum approval.

## 4.4 OM-D04 — Assessment and Academic Records

**Purpose:** Manage educational evaluation, assessment evidence and authoritative academic outcomes.

### Responsibilities

- Quizzes.
- Examinations.
- Assessment definitions.
- Question banks where maintained as assessment instruments.
- Rubrics.
- Grading criteria.
- Assessment attempts.
- Assessment submissions and evidence.
- Marking workflows.
- Feedback and corrections.
- Competency assessment.
- Academic results.
- Examination records.
- Academic transcripts.
- Approved academic progression decisions.
- Assessment appeals and review workflows.
- Assessment moderation.
- Grade approval and publication workflows.
- Academic record correction history.

### Authoritative records

- Assessment definitions.
- Assessment attempts.
- Submitted assessment evidence.
- Marking decisions.
- Approved grades.
- Academic results.
- Transcript records.
- Assessment correction and appeal history.
- Approved academic progression decisions.

### Boundaries

This domain owns formal assessment decisions and academic records.

It consumes:

- Learning objectives and competencies from OM-D02.
- Instructional activities and assignment definitions from OM-D03.
- Collaborative evidence from OM-D05.
- Practical evidence from OM-D06.
- AI-generated assistance from OM-D07 where authorized.

### Submission and evidence ownership

The domain that produces an artifact or evidence record owns that record.

Examples:

- An individual assessment attempt and its submitted assessment evidence belong to OM-D04.
- A collaborative project artifact and its contribution history belong to OM-D05.
- A practical experiment record and its practical evidence belong to OM-D06.
- A teaching assignment definition belongs to OM-D03.
- A content asset used in an assessment remains subject to OM-D12 content ownership and rights.

OM-D04 may reference evidence owned by other domains and evaluate it through an authorized assessment process.

It MUST NOT silently assume ownership of the original artifact merely because that artifact is used for grading.

### Academic authority

AI may assist assessment but must not silently establish or modify official academic outcomes.

Attendance, participation, group project completion and AI-generated predictions must not automatically become proof of individual mastery.

Official results must follow applicable institutional approval, correction and publication rules.

## 4.5 OM-D05 — Collaboration and Projects

**Purpose:** Support collective learning and preserve the history of collaborative work.

### Responsibilities

- Group projects.
- Team membership within project contexts.
- Shared workspaces.
- Collaborative documents.
- Group assignments.
- Peer teaching.
- Peer review.
- Shared research.
- Team roles.
- Role rotation.
- Contributions.
- Collaborative reasoning.
- Project artifacts.
- Project version history.
- Group outcomes.
- Individual contribution evidence.
- Collaborative activity history.
- Collaborative development of teaching and learning materials where explicitly initiated as a collaboration workflow.

### Authoritative records

- Project definitions.
- Project membership history.
- Team role assignments.
- Contribution records.
- Collaborative artifacts.
- Artifact version history.
- Peer review records.
- Project completion records.
- Group outcome records.
- Collaborative lesson-development artifacts and contribution history.

### Boundaries

This domain owns collaboration records and contribution evidence.

It does not independently determine official grades or individual mastery.

It must distinguish:

1. Group outcome.
2. Individual contribution.
3. Individual understanding.
4. Educator assessment.
5. Official academic outcome.

Communication services may support project discussions, but communication messages do not automatically become accepted project evidence.

Assessment may evaluate collaborative evidence, but OM-D05 remains authoritative for the original collaborative artifacts and contribution history.

Where collaboration produces a lesson or instructional material, OM-D05 owns the collaborative process and source artifacts; OM-D03 owns the resulting accepted instructional material and its teaching lifecycle. The handoff MUST preserve provenance, attribution, version references and applicable rights.

## 4.6 OM-D06 — Laboratories and Practical Learning

**Purpose:** Support physical, virtual and computational practical education.

### Responsibilities

- Physical laboratory activities.
- Virtual laboratory experiences.
- Experiments.
- Simulations.
- Coding laboratories.
- Mathematics exploration.
- Engineering projects.
- Robotics and electronics.
- Practical vocational training.
- Laboratory scheduling.
- Equipment allocation.
- Experiment instructions.
- Practical evidence.
- Laboratory safety workflows.
- Supervision requirements.
- Practical activity history.
- Equipment usage records.

### Authoritative records

- Laboratory activity definitions.
- Experiment records.
- Equipment allocation records.
- Practical activity evidence.
- Laboratory scheduling records.
- Laboratory operational records.
- Practical activity completion records.

### Boundaries

This domain owns practical learning workflows and their original evidence.

It must integrate with:

- OM-D02 for learning objectives.
- OM-D03 for teaching and instruction.
- OM-D04 for assessment.
- OM-D10 for institutional operations and safeguarding.
- OM-D12 for educational resources and content.

Physical safety, equipment authorization and supervised activities must follow applicable institutional and legal requirements.

Assessment may consume practical evidence, but must not silently rewrite the original laboratory record.

## 4.7 OM-D07 — Intelligence and Personalization

**Purpose:** Provide intelligent assistance and evidence-informed personalization across OmniEd.

### Responsibilities

- Socratic tutoring.
- Contextual learning assistance.
- Knowledge graph services.
- Concept relationship analysis.
- Learning recommendations.
- Adaptive learning pathways.
- Knowledge gap identification.
- Personalized practice.
- AI-assisted teaching.
- AI-assisted assessment.
- Educational content assistance.
- Research assistance.
- Multimodal educational interaction.
- Learning pattern analysis.
- Educator decision support.
- AI-assisted content discovery.

### Authoritative records

This domain owns its AI service configurations, model interaction records, recommendation outputs and knowledge relationship projections where applicable.

It does not become the authoritative owner of the underlying academic facts consumed from other domains.

### Boundaries

This domain consumes authorized information from other domains.

It must not:

- Establish official grades independently.
- Change institutional records without authorization.
- Assign institutional permissions.
- Make final safeguarding decisions.
- Convert uncertain predictions into verified facts.
- Treat inferred knowledge as confirmed mastery.
- Use educational records for unrelated commercial purposes without a lawful and transparent basis.
- Make consequential institutional decisions outside its explicitly authorized role.

AI outputs must retain appropriate provenance, confidence or uncertainty information, model context and relevant source references.

The platform must support replaceable AI providers and models.

AI recommendations must remain distinguishable from approved institutional decisions.

## 4.8 OM-D08 — Family Experience

**Purpose:** Provide appropriate family-facing educational experiences and support authorized participation in a learner's education.

### Responsibilities

- Parent and guardian portals.
- Multiple-child views.
- Family-facing academic summaries.
- Attendance visibility.
- Homework visibility.
- Family contact information used in education-specific workflows, subject to UEP identity and data ownership.
- Consent interactions.
- Approved family administrative workflows.
- Authorized pickup-related interactions.
- Family access preferences.
- Family-facing progress views.
- Family engagement experiences.
- Family access to approved school communications.
- Family workflow history.

### Authoritative records

This domain owns family-facing preferences, portal interaction records and domain-specific family workflow records.

Examples:

- Family portal preferences.
- Family-facing workflow requests.
- Consent interaction records where the domain owns the workflow.
- Family engagement records.
- Family portal access history.

The underlying person identity and relationship evidence remain governed by UEP.

Where a consent record or other institutional record has a different designated owner, OM-D08 maintains only the authorized interaction record or reference.

### Consent boundary

Consent is purpose-specific. A family-facing interaction, preference or acknowledgment is not automatically the authoritative consent decision for every institutional purpose.

OM-D08 may own the presentation, capture interaction and workflow history for a family-facing consent process. The authoritative consent decision or record MUST belong to the domain accountable for the relevant purpose, subject to the applicable UEP policy, authorization, privacy and audit contracts.

The system MUST preserve the purpose, scope, subject, actor, applicable authority, effective time, expiry or withdrawal where relevant, and the authoritative source reference. A consent interaction MUST NOT silently expand access or permissions beyond its defined purpose.

### Boundaries

A parent or guardian relationship does not automatically grant every permission.

Access must use UEP relationships, institutional context and authorization decisions.

This domain does not independently authorize:

- Child release.
- Institutional responsibility transfer.
- Safeguarding exceptions.
- Access to every academic or sensitive record.
- Changes to authoritative identity or relationship records.
- Consent decisions for purposes owned by other domains.

It presents authorized information and initiates approved workflows.

Family-facing visibility MUST respect the relevant institution's policies, applicable law, learner age and capacity, consent requirements and authorization decisions.

Family contact information used by OmniEd MUST NOT become a competing person identity or universal relationship record. Communication preferences and delivery behavior remain subject to OM-D09's communication responsibilities and applicable UEP contracts.

## 4.9 OM-D09 — Communication and Community

**Purpose:** Provide controlled communication between learners, educators, families and institutions.

### Responsibilities

- Direct messages.
- Institutional announcements.
- Class communications.
- Group discussions.
- Teacher-parent communication.
- Community spaces.
- Event communications.
- Notifications.
- External communication delivery integrations.
- Communication preferences.
- Communication moderation workflows.
- Communication history.
- Delivery status tracking.

### Authoritative records

- Messages.
- Announcements.
- Communication threads.
- Notification delivery attempts.
- Acknowledgment records.
- Communication preferences.
- Communication moderation records.

### Boundaries

This domain owns communication delivery and communication history.

It must distinguish:

- Created.
- Queued.
- Sent.
- Delivered.
- Acknowledged.
- Action completed.

A delivered notification does not prove that a recipient understood or completed the requested action.

Communication must not independently authorize financial, academic or safeguarding decisions.

A message may provide evidence that communication occurred, but it does not automatically establish that the underlying business action was completed.

Communication preferences govern communication behavior within their authorized scope. They do not override mandatory legal, institutional, safeguarding or UEP policy requirements.

## 4.10 OM-D10 — Institutional Operations and Safeguarding

**Purpose:** Support the operational responsibilities required to run educational institutions safely and accountably.

### Responsibilities

- Admissions workflow execution.
- Enrollment operations.
- Student administration.
- Staff administration.
- Class and cohort operations.
- Timetable execution.
- Attendance operations.
- Facilities coordination.
- Transport coordination.
- Resource allocation.
- Maintenance workflows.
- Operational incidents.
- Safeguarding workflows.
- Responsibility assignment and acceptance workflows.
- Pickup and release processes.
- Escalation and incident management.
- Classroom Safeguarding Terminal coordination.
- Operational continuity and outage workflows.
- Operational reporting.
- Institutional service coordination.

### Authoritative records

- Operational workflow records.
- Attendance records.
- Institutional operational assignments.
- Operational timetable execution records.
- Safeguarding workflow records.
- Safeguarding incident records.
- Pickup and release workflow records.
- Operational exception records.
- Terminal coordination and outage records where designated by the relevant UEP and domain contracts.
- Admissions and enrollment workflow records, subject to the UEP institutional relationship boundary.

### Boundaries

This domain owns OmniEd's education-specific operational and safeguarding workflows.

It must consume and conform to UEP identity, relationship, authorization, event, audit and safeguarding contracts.

It MUST NOT redefine:

- UEP identity.
- Tenant and institutional ownership semantics.
- Universal relationship semantics.
- Canonical authorization decisions.
- UEP event and audit semantics.
- Mandatory UEP safeguarding requirements.

### Governance versus execution

OM-D01 defines approved institutional structures and academic configuration.

OM-D10 executes institutional operations within that approved context.

For example, OM-D10 may execute enrollment workflows, but it cannot independently redefine institutional governance or override approved academic admission rules.

### Enrollment and institutional relationship boundary

OM-D10 owns the operational admissions and enrollment workflow, including application processing, workflow status, required operational tasks and the resulting institutional decision where that decision is assigned to the institution under applicable governance.

UEP remains authoritative for canonical person identity, tenancy and institutional relationship semantics. An OmniEd enrollment workflow MUST NOT manufacture a competing person identity, bypass required UEP relationship establishment, or silently grant unrelated institutional authority.

The workflow outcome and the corresponding UEP relationship operation are distinct but coordinated. Their command, event, authorization, failure and reconciliation semantics require explicit contracts. A successful application workflow is not by itself proof that the canonical institutional relationship has been established.

### Safeguarding authority

Safeguarding is a distinct, high-accountability business responsibility within this domain. It MUST NOT be treated as an ordinary notification or administrative subfeature.

Its workflows must conform to the UEP Safeguarding Architecture and the applicable UEP Authorization and Policy and Event and Audit specifications.

The mandatory Classroom Safeguarding Terminal requirements remain in force:

- Every classroom and supervised activity room in which students are present MUST have its own dedicated, trusted Classroom Safeguarding Terminal.
- Temporary rooms used for supervised student activity are not exempt.
- A general-purpose staff phone is not a substitute for the required dedicated terminal.
- Terminal identity, enrollment, institutional context and room binding must be controlled.
- Required notifications must use the specified screen and physical visible indicator capabilities.
- Color alone must not be the only indication of terminal state.
- Required alerts must remain persistent until the authorized workflow permits their resolution.
- Acknowledgment or dismissal must not be interpreted as authorization, physical handover or completed responsibility transfer.
- Terminal outage or failure must trigger the approved fallback, accountability, recording, escalation and restoration procedures.
- Restoration must include the required reconciliation of relevant offline and outage evidence.

A terminal is a trusted operational device within a defined scope. It is not an independent authority to make human safeguarding decisions.

OM-D10 MUST preserve the distinction between:

- Assignment of responsibility.
- Acceptance of responsibility.
- Authorization to act.
- Physical movement.
- Physical handover.
- Completion of a safeguarding workflow.

A notification or terminal acknowledgment must not be interpreted as proof of collector authorization, physical handover or completed responsibility transfer.

## 4.11 OM-D11 — Finance and Institutional Commerce

**Purpose:** Support institutional financial operations and approved commercial activities.

### Responsibilities

- School fees.
- Billing.
- Invoices.
- Payment initiation.
- Payment confirmation.
- Reconciliation.
- Receipts.
- Refunds.
- Budgets.
- Expenses.
- Vendor payments.
- Multi-campus financial reporting.
- Marketplace financial interactions.
- Financial service integrations.
- Financial approvals.
- Financial corrections and reversals.
- Institutional financial reporting.
- Extension-related charges, commissions, credits and refunds where applicable.

### Authoritative records

- Invoices.
- Payment instructions.
- Payment confirmations.
- Reconciliation records.
- Refund records.
- Financial transaction records.
- Institutional financial reports.
- Finance-owned accounting records.
- Financial approval and correction history.
- Marketplace financial obligations and settlement records where applicable.

### Boundaries

This domain owns OmniEd financial business workflows and associated institutional records.

It must not assume that payment initiation proves payment completion.

Payment provider confirmation and reconciliation must be distinct steps.

### UEP ledger boundary

UEP provides shared ledger contracts and protocol-level integrity foundations.

OM-D11 owns education-specific financial meaning and workflows, including:

- School fee obligations.
- Invoices.
- Institutional accounts and accounting classifications.
- Payment instructions.
- Financial transaction interpretation.
- Reconciliation.
- Refunds.
- Institutional financial reporting.
- Marketplace financial obligations and settlement workflows.

OM-D11 MUST use the applicable UEP ledger contracts rather than inventing a competing protocol-level ledger.

A UEP ledger entry or event does not, by itself, define the complete education-specific meaning of an invoice, school fee, payment or reconciliation decision.

The domain must preserve the distinction between:

1. Financial obligation.
2. Invoice creation.
3. Payment instruction.
4. Payment initiation.
5. Provider confirmation.
6. Reconciliation.
7. Accounting recognition.
8. Refund or reversal.

Where accounting functionality is provided, appropriate accounting controls, including double-entry accounting where applicable, must be enforced.

Regulated payment processing, custody of funds, lending and other regulated activities require appropriately authorized entities.

Platform revenue must remain distinguishable from institutional financial records. A platform commission, subscription, marketplace fee or vendor settlement MUST NOT be silently recorded as an institution's own financial obligation or revenue.

### Marketplace boundary

OM-D11 owns the financial meaning and authoritative financial records of marketplace transactions, including applicable fees, commissions, invoices, payment instructions, settlement, refunds and reconciliation.

OM-D13 owns extension registration, listing lifecycle, installation and compatibility. OM-D12 owns content rights and licensing records where content is sold, licensed or distributed.

A marketplace listing or installation record is not itself proof of payment, license grant, settlement or refund. Those outcomes must be established by the domain accountable for the relevant decision and recorded through documented contracts.

## 4.12 OM-D12 — Educational Resources and Content

**Purpose:** Manage educational materials and physical or digital learning resources.

### Responsibilities

- Textbooks.
- Digital books.
- Educational videos.
- Learning resources.
- Publisher content.
- Question libraries and content assets where maintained as reusable resources.
- Interactive content.
- Reusable content assets and packages.
- Content licensing.
- Content attribution.
- Content provenance.
- Equipment catalogues.
- Facilities and resource catalogues.
- Resource reservations.
- Resource availability.
- Content version management.
- Educational content discovery.
- Content distribution and access-right metadata.

### Authoritative records

- Content asset metadata.
- Content versions.
- Licensing records.
- Resource catalogues.
- Resource availability records.
- Reservation records.
- Content attribution and provenance records.
- Content access and distribution rights records.

### Boundaries

This domain owns resource and content metadata, content lifecycle records and applicable resource workflows.

It does not automatically own intellectual property merely because content is hosted on OmniEd.

Access, reuse, distribution and licensing must respect the rights of content owners and providers.

Institutional ownership of physical facilities and assets must follow the applicable institutional ownership contracts. OM-D12 may maintain resource catalogue and availability records without silently taking ownership of the institution's underlying asset records.

### Content asset versus instructional instance

OM-D12 owns reusable content assets and their metadata, versions, rights, licenses, attribution and distribution conditions.

OM-D03 owns the instructional use of those assets, including lesson composition, teaching context, assignment or activity placement and delivery history.

OM-D02 owns curriculum and learning-objective relationships where those relationships are curriculum definitions.

OM-D04 owns formal assessment attempts and outcomes when interactive content is used as an assessment instrument.

The same underlying video or digital book may therefore be referenced by several domains for different purposes without creating competing ownership of the content asset. Each use MUST preserve the source asset identifier, version, rights and applicable access conditions.

## 4.13 OM-D13 — Integration and Extension Ecosystem

**Purpose:** Connect OmniEd with external systems and enable controlled third-party capabilities.

### Responsibilities

- External LMS integrations.
- Student information system integrations.
- Identity provider integrations.
- Payment provider integrations.
- Publisher integrations.
- Laboratory integrations.
- Coding environment integrations.
- Communication provider integrations.
- Device integrations.
- Reporting integrations.
- UEP-compatible applications.
- Marketplace registration and listing lifecycle.
- Extension capability declarations.
- Extension permissions and scope requests.
- Extension versioning.
- Compatibility validation.
- Installation and removal.
- Extension review and approval.
- Integration configuration.
- Synchronization orchestration.
- Integration health and execution monitoring.

### Authoritative records

- Integration configurations.
- Connection and synchronization state.
- Extension registrations.
- Extension manifests.
- Compatibility records.
- Installation records.
- Integration execution history.
- Integration error and recovery history.
- Extension listing and lifecycle records.

### Boundaries

This domain manages integration contracts and extension lifecycle.

It does not become the authoritative owner of external institutional records.

External integrations must not bypass the domain that owns the relevant OmniEd business capability.

Third-party extensions must receive only explicitly authorized capabilities and data scopes.

An integration may transport or transform information, but it must not silently change the authoritative meaning, ownership or approval status of a record.

Marketplace listing and extension installation do not independently establish content rights, financial settlement or institutional approval. Those responsibilities remain with the applicable owning domains and UEP contracts.

# 5. Shared UEP Responsibilities

The following capabilities are shared protocol foundations, not duplicated OmniEd business domains.

| Capability | Governing responsibility |
|---|---|
| Person and identity | UEP Identity |
| Authentication | UEP identity and authentication contracts |
| Relationships | UEP relationship contracts |
| Tenant and institutional scope | UEP tenancy and ownership contracts |
| Authorization | UEP Authorization and Policy |
| Events | UEP Event Architecture |
| Audit and provenance | UEP Event and Audit Architecture |
| Spaces | UEP Spaces contracts |
| Ledgers | UEP Ledger contracts |
| Policy governance | UEP Policy contracts |
| Synchronization | UEP synchronization contracts |
| Protocol interoperability | UEP interoperability and governance |

OmniEd domains must consume these shared capabilities.

They may maintain domain-specific projections or references, but those projections must not silently become competing authoritative records.

## 5.1 UEP identity versus OmniEd learner profiles

UEP owns person identity and the canonical identity relationships defined by the protocol.

OmniEd may maintain learner-specific educational profiles, preferences, progress views and institutional context.

An OmniEd learner profile is an education-specific representation of a person. It is not a competing identity record.

## 5.2 UEP relationships versus OmniEd family experience

UEP owns canonical relationship semantics and the applicable relationship evidence.

OM-D08 owns family-facing educational experiences and family workflow records.

A family portal must not independently create universal identity authority or grant access merely because a person is presented as a parent or guardian.

## 5.3 UEP ledgers versus OmniEd financial operations

UEP provides shared ledger contracts and integrity semantics.

OM-D11 owns education-specific financial workflows and financial business records.

Financial accounting, invoices, payment processing and reconciliation must use the applicable UEP contracts without redefining the protocol-level ledger.

## 5.4 UEP safeguarding versus OmniEd safeguarding workflows

UEP defines the foundational safeguarding, authorization, institutional responsibility and evidence requirements applicable to compliant implementations.

OM-D10 implements the education-specific institutional workflows that operate under those requirements.

OmniEd MUST NOT weaken, replace or reinterpret mandatory UEP safeguarding requirements through product configuration.

## 5.5 Consent authority versus consent interaction

UEP provides the applicable identity, relationship, authorization, policy, event and audit foundations relevant to consent-related operations.

The authoritative consent decision belongs to the domain accountable for the purpose for which consent is required, unless a governing UEP specification explicitly assigns that authority elsewhere.

OM-D08 may own a family-facing interaction or workflow. It does not thereby become the universal owner of consent decisions.

Every consent-related integration MUST identify the purpose, authoritative owner, permitted scope, applicable actor and subject, effective period, withdrawal or expiry behavior where relevant, and audit requirements. Consent MUST NOT be treated as a universal permission token.

# 6. Domain Ownership and Authoritative Records

Every authoritative record must have an identifiable owning domain.

## 6.1 Domain ownership rules

1. A record has one accountable domain owner, subject to UEP foundational ownership.
2. Other domains may consume authorized information.
3. A consuming domain must not silently modify another domain's authoritative record.
4. Cross-domain changes must use documented commands, events or workflows.
5. Corrections must preserve required history and provenance.
6. Institutional record ownership must remain consistent with UEP ownership contracts.
7. A shared user interface does not create shared record ownership.
8. A shared database does not remove logical domain boundaries.
9. A projection or cache must not silently become an authoritative source.
10. A domain must identify the authority responsible for approving consequential changes to its records.
11. A reference to another domain's record does not transfer ownership of that record.
12. A copy or derived representation MUST identify its source, purpose, permitted use, version and retention requirements.
13. A workflow may coordinate multiple authoritative records, but coordination does not merge their ownership.
14. A domain's operational responsibility does not grant it authority over UEP identity, tenancy, relationships, authorization or protocol-level ledger semantics.

## 6.2 Domain ownership matrix

| Record or business object | Authoritative owner | Other domain responsibilities |
|---|---|---|
| Person identity | UEP Identity | OmniEd consumes authorized identity information |
| Institutional membership and relationships | UEP | OmniEd consumes authorized institutional context |
| Institutional academic structure | OM-D01 | OM-D10 executes operations within the structure |
| Institutional academic configuration | OM-D01 | Other domains apply approved configuration |
| Institutional curriculum adoption and approval | OM-D01 | OM-D02 maintains curriculum definitions; OM-D03 uses approved context |
| Curriculum and learning objectives | OM-D02 | Teaching and Assessment consume them |
| Learning plans and learning-context records | OM-D02 | Other domains consume authorized context |
| Learner portfolio collections, reflections and references | OM-D02 | Original evidence remains owned by its source domain |
| Lesson plans and instructional activities | OM-D03 | Other domains consume authorized references |
| Instructional compositions and lesson delivery | OM-D03 | OM-D12 retains content asset authority |
| Assignment definition and delivery | OM-D03 | Assessment consumes the assignment context |
| Assessment attempt and submitted assessment evidence | OM-D04 | Teaching and other domains may reference it |
| Official grades and transcripts | OM-D04 | Learning and Family consume authorized views |
| Collaborative project and artifacts | OM-D05 | Assessment may evaluate referenced evidence |
| Individual contribution history | OM-D05 | Assessment consumes authorized evidence |
| Collaborative lesson-development artifacts | OM-D05 | OM-D03 owns the accepted resulting instructional material |
| Laboratory experiment and practical evidence | OM-D06 | Assessment may evaluate referenced evidence |
| AI recommendations and model interaction records | OM-D07 | Other domains consume recommendations within authorized scope |
| Family portal preferences and interaction records | OM-D08 | UEP governs underlying identity and relationships |
| Family-facing consent interaction records | OM-D08 where it owns the workflow | Purpose-owning domain retains authoritative consent decision |
| Purpose-specific authoritative consent decision | Domain accountable for that purpose, under applicable UEP contracts | OM-D08 may maintain authorized interaction references |
| Messages and notification delivery records | OM-D09 | Other domains consume communication status |
| Attendance and operational workflow records | OM-D10 | Other domains consume authorized operational information |
| Admissions and enrollment workflow records | OM-D10 | UEP governs canonical identity and institutional relationship authority |
| Safeguarding workflow and incident records | OM-D10 under UEP contracts | Other domains receive only authorized information |
| Financial invoices and reconciliation records | OM-D11 | Other domains consume authorized financial status |
| Marketplace financial obligations, commissions and refunds | OM-D11 | OM-D13 manages extension lifecycle |
| Content assets, metadata and licensing records | OM-D12 | Learning and Teaching consume authorized content |
| Resource catalogues and availability projections | OM-D12, subject to underlying asset ownership | Institutional asset owner retains authority over the asset itself |
| Integration and extension configuration | OM-D13 | Owning domains retain authority over business records |
| Extension registration, compatibility and installation | OM-D13 | OM-D11 owns financial consequences; OM-D12 owns content rights |
| Domain-specific operational reports | Source domain for the relevant operational facts | Other domains consume authorized projections |
| Cross-domain reports and analytics projections | No new authority is created by aggregation; source domains retain authority | Reporting process preserves source lineage, purpose and freshness |

This matrix identifies logical ownership. Detailed record schemas, institutional ownership metadata and lifecycle rules require subsequent domain specifications.

Where an object appears in more than one workflow, the authoritative owner is determined by the business meaning of the record, not by its display location or transport path.

## 6.3 Projections, reporting and caches

A domain may maintain a read model or cache for performance, but the following MUST remain identifiable:

- Authoritative source domain for each source record.
- Source record identifier.
- Institutional and tenant context.
- Data purpose and permitted use.
- Source version or event position.
- Last successful synchronization or ingestion time.
- Known freshness limitations.
- Conflict and reconciliation status.
- Transformation or calculation method and version, where applicable.
- Reporting period and applicable time basis, where applicable.
- Authorization context and access restrictions.
- Retention requirements.

A projection MUST NOT be used to bypass authorization or institutional ownership rules.

A cross-domain report MUST preserve sufficient lineage to identify which source records and versions contributed to a result. It MUST distinguish unavailable, stale, incomplete, estimated and reconciled information where those states affect interpretation.

A report is not authoritative merely because it is institution-wide, consolidated, exported, signed or displayed to an administrator. The source domain remains accountable for its underlying facts. A report may become an approved institutional decision artifact only through an explicitly authorized process owned by the responsible domain or institution.

# 7. Cross-Domain Interaction Rules

## 7.1 Commands and events

Cross-domain interactions must use documented contracts.

A command requests that an owning domain perform an authorized operation.

An event communicates that a domain has recorded a relevant business occurrence.

A domain must not treat an unverified message as proof that an authoritative operation succeeded.

Commands and events must preserve the required tenant, institutional, actor, resource ownership, correlation and provenance context.

## 7.2 Domain ownership

The domain responsible for a business decision must remain the authority for that decision.

For example:

- Teaching creates an assignment.
- Learning provides the relevant learning context.
- Assessment owns formal assessment attempts and grading decisions.
- Collaboration owns group contribution evidence.
- Laboratories owns practical activity evidence.
- Intelligence provides recommendations and AI assistance.
- Communication delivers notifications about relevant events.

No single domain should silently absorb all these responsibilities.

## 7.3 Authorization

Every cross-domain operation must be evaluated using the relevant UEP authorization contracts.

Authorization must consider the actor, tenant, institutional context, record owner, resource, action, relationship and applicable policy.

A valid user session is not sufficient authorization for every domain operation.

Sensitive operations must follow the applicable UEP requirements for authorization freshness and commit-time validation.

## 7.4 Failure handling

Cross-domain workflows must define:

- Retry behavior.
- Idempotency.
- Duplicate message handling.
- Timeout behavior.
- Partial completion.
- Compensation or reversal.
- Escalation.
- Recovery.
- Audit and provenance.
- Reconciliation of incomplete operations.

A failure in one domain must not silently corrupt another domain's authoritative records.

A command timeout must not be interpreted as proof that the requested operation failed or succeeded. The owning domain must expose a way to determine the authoritative outcome.

## 7.5 Offline operation

Offline interactions must preserve domain ownership.

Queued actions must retain their original context and provenance.

Synchronization must not silently convert an unverified local action into an authoritative institutional decision.

Domain-specific conflict resolution must be defined before implementation.

Sensitive operations must follow the applicable UEP authorization freshness, revocation and offline safety requirements.

## 7.6 Data minimization

A domain must consume only the information necessary for its documented business purpose.

Cross-domain access does not imply unrestricted access to all records held by the source domain.

Sensitive learner, family, academic, financial and safeguarding information must remain subject to the applicable UEP authorization, privacy, retention and audit requirements.

## 7.7 Approval, publication and effective time

Approval, adoption, publication, activation and execution are distinct business events unless a domain-specific contract explicitly defines otherwise.

A consuming domain MUST know which approved configuration version applies to an operation and the relevant effective time.

A later configuration change MUST NOT silently rewrite the context of historical records. Retroactive correction or migration requires an explicit authorized process with preserved history and provenance.

A published instructional resource does not become an approved curriculum, a formal assessment result or a safeguarding authorization merely because it is visible to users.

## 7.8 Cross-domain reporting

Reporting workflows MUST use authorized source-domain contracts or approved projections.

They MUST preserve source ownership, source versions or event positions, calculation method, reporting period, freshness, known exclusions and authorization context.

A report consumer MUST NOT treat missing or stale source data as a zero value, a negative finding or a completed reconciliation unless the reporting contract explicitly defines that interpretation.

# 8. Important Cross-Domain Workflows

## 8.1 Assignment and assessment lifecycle

1. Learning defines the relevant objectives and competencies.
2. Teaching creates and publishes an assignment.
3. The learner completes the work.
4. Assessment creates or manages the applicable assessment attempt and preserves submitted assessment evidence.
5. Where the work is collaborative, Collaboration retains ownership of the original project artifacts and contribution history.
6. Where the work is practical, Laboratories retains ownership of the original practical evidence.
7. Assessment evaluates the relevant evidence through an authorized process.
8. The authorized educator or assessment process records the outcome.
9. Learning receives authorized progress information.
10. Intelligence may recommend appropriate next learning activities.
11. Communication notifies relevant participants.

Each domain retains ownership of its own authoritative records.

The assignment definition, submitted evidence, original artifact and formal academic decision must remain distinguishable.

## 8.2 Collaborative project lifecycle

1. Learning provides objectives.
2. Teaching creates or assigns a collaborative activity.
3. Collaboration establishes the project and membership.
4. Learners contribute work and evidence.
5. Collaboration records project history, artifacts and contributions.
6. Assessment evaluates group and individual evidence as appropriate.
7. Learning receives authorized competency outcomes.
8. Communication delivers relevant notifications.

A group's successful submission must not automatically establish every participant's individual mastery.

## 8.3 Adaptive learning lifecycle

1. Learning provides curriculum and competency context.
2. Assessment provides authorized evidence.
3. Intelligence evaluates available evidence within its permissions.
4. Intelligence produces recommendations and identifies possible gaps.
5. Learning and Teaching determine how recommendations can be used.
6. Authorized educators or institutional workflows approve consequential actions where required.
7. The resulting learning activity is recorded by its owning domain.

An AI recommendation is not automatically an approved institutional decision.

## 8.4 Family and safeguarding workflow

1. UEP provides identity and relationship context.
2. Institutional Operations establishes the relevant safeguarding workflow.
3. UEP authorization evaluates the requested action.
4. Family Experience presents the authorized workflow to the relevant participant.
5. Communication delivers required notifications.
6. The responsible institutional process records verification, authorization, action and evidence.
7. Events and audit records preserve the relevant history.

Notification acknowledgment alone does not authorize child release or prove physical handover.

The applicable UEP safeguarding requirements govern responsibility assignment, acceptance, transfer, pickup, release, terminal operation, outage handling and evidence.

## 8.5 Financial payment lifecycle

1. Institutional Operations or another authorized domain establishes a chargeable institutional obligation.
2. Finance creates the invoice or payment instruction.
3. Finance initiates payment through an approved provider.
4. The provider returns payment status.
5. Finance verifies and reconciles the transaction.
6. The financial record is updated through an authorized operation.
7. The applicable UEP ledger contracts are used where required.
8. Communication delivers the appropriate receipt or notification.

Payment initiation, provider confirmation, reconciliation and accounting recognition must remain distinguishable.

## 8.6 Institutional enrollment lifecycle

1. Institutional Structure and Governance provides the approved institutional and academic context.
2. UEP provides identity and institutional relationship foundations.
3. Institutional Operations executes the admissions or enrollment workflow.
4. Authorization evaluates the relevant actor, institution, learner and requested operation.
5. The institution's authorized decision is recorded in the responsible workflow.
6. The corresponding canonical institutional relationship is established or changed through applicable UEP contracts.
7. Relevant learning, teaching, family and finance workflows receive authorized information.
8. Events and audit records preserve the relevant decisions and changes.

An enrollment workflow must not create a competing person identity or silently grant unrelated institutional authority.

The operational workflow outcome and canonical UEP relationship outcome MUST be separately observable and reconcilable.

## 8.7 Collaborative lesson-development lifecycle

1. An authorized educator or team initiates a collaborative lesson-development activity.
2. Collaboration creates the workspace and records participants, roles and contributions.
3. Contributors create and revise shared source artifacts.
4. Collaboration preserves artifact versions, attribution and contribution history.
5. An authorized handoff submits the resulting material to Teaching.
6. Teaching reviews and accepts, rejects or requests revision of the proposed instructional material.
7. Teaching owns the accepted instructional material and its lesson or delivery lifecycle.
8. The accepted material retains references to its collaborative source artifacts and applicable rights.
9. Communication may notify participants of workflow status.

Collaboration history does not become the instructional publication record. Teaching acceptance does not erase the original collaboration history.

## 8.8 Curriculum approval and lesson publication lifecycle

1. The institution establishes its governance requirements and approval authority.
2. OM-D02 defines or updates the curriculum structure, objectives and competencies.
3. OM-D01 evaluates and records institutional adoption or approval where required.
4. The approved curriculum version and effective context are made available through documented contracts.
5. OM-D03 prepares and publishes instructional lessons aligned with the applicable curriculum.
6. OM-D04 uses the applicable approved grading and assessment configuration for formal academic decisions.
7. Historical activities retain the curriculum and configuration versions applicable when they occurred.

A lesson publication does not approve or adopt a curriculum. A curriculum definition does not itself establish institutional approval.

## 8.9 Educational content asset and instructional delivery lifecycle

1. OM-D12 registers or references a content asset and records metadata, version, provenance, rights and licensing.
2. An authorized domain requests or discovers the asset for a defined purpose.
3. Access is evaluated against the asset's rights, license, institution context and applicable authorization.
4. OM-D03 incorporates the asset into an instructional composition or lesson.
5. OM-D03 records instructional delivery and context.
6. OM-D02 may reference the content in learning pathways or curriculum mappings.
7. OM-D04 may use an interactive content instance in a formal assessment under its own assessment contracts.
8. Updates to the source asset preserve version history and do not silently rewrite historical instructional or assessment records.

The content asset and its instructional or assessment use remain separate records with explicit references.

## 8.10 Consent interaction and authoritative decision lifecycle

1. The responsible domain identifies the purpose for which consent or another authorization-related decision is required.
2. The purpose-owning domain defines the required decision, scope and authoritative record.
3. UEP identity, relationship, authorization and policy contracts establish who may participate and under what conditions.
4. OM-D08 may present and capture a family-facing interaction when appropriate.
5. The interaction is submitted to the domain accountable for the purpose-specific decision.
6. The owning domain records the authoritative outcome, effective time and applicable scope.
7. Withdrawal, expiry, correction or replacement follows the owning domain's lifecycle.
8. OM-D08 may display an authorized status or reference without becoming the authoritative owner.

A captured response is not automatically a valid consent decision. A consent decision for one purpose does not grant unrelated permissions.

## 8.11 Cross-domain reporting lifecycle

1. A report request identifies its purpose, audience, reporting period and required measures.
2. The reporting process identifies the authoritative source domain for each measure.
3. Each source supplies only the authorized data or projection required.
4. The report records source identifiers, versions or event positions and freshness.
5. Transformations and calculations are versioned and documented.
6. Missing, delayed, stale or unreconciled data is represented explicitly.
7. Access is evaluated for the requesting actor, institution, purpose and report scope.
8. The report is generated and retained according to applicable policy.
9. Any consequential institutional decision based on the report is recorded by the domain or institution authorized to make that decision.

A consolidated report does not become the authoritative owner of the source facts.

## 8.12 Marketplace extension and content transaction lifecycle

1. OM-D13 registers an extension or marketplace offering and records its manifest, capabilities, compatibility and lifecycle state.
2. The relevant review and approval process evaluates the extension under applicable policy.
3. OM-D12 establishes content rights and licensing where the offering includes licensed content.
4. OM-D11 establishes applicable financial obligations, fees, commissions, payment and settlement workflows.
5. Installation or activation is performed through OM-D13 under explicit authorized scopes.
6. Extensions access domain capabilities only through documented contracts and granted permissions.
7. Refund, revocation, uninstall and termination workflows update the records owned by the responsible domains.
8. Each domain preserves its own history and emits the events needed for reconciliation.

Listing, approval, installation, license grant, payment and settlement are distinct outcomes. One must not be inferred from another.

# 9. Domain Dependencies

The following table describes important logical dependencies.

| Domain | Important dependencies |
|---|---|
| Institutional Structure and Governance | UEP identity, tenancy, policy and institutional scope |
| Learning and Curriculum | Institutional context, UEP identity and authorized learning evidence |
| Teaching and Delivery | Learning, institutional context, authorization and resources |
| Assessment and Academic Records | Learning, teaching, assessment submissions and evidence |
| Collaboration and Projects | UEP identity, relationships, spaces, events and learning |
| Laboratories and Practical Learning | Learning, teaching, resources, operations and safety |
| Intelligence and Personalization | Authorized learning, assessment, collaboration and content data |
| Family Experience | UEP identity, relationships, institutional context and authorization |
| Communication and Community | UEP identity, relationships, authorization and relevant domain events |
| Institutional Operations and Safeguarding | UEP identity, relationships, authorization, events, audit and safeguarding |
| Finance and Institutional Commerce | Institutional context, authorization, UEP ledger contracts and payment providers |
| Educational Resources and Content | Learning, teaching, laboratories, licensing and provenance |
| Integration and Extension Ecosystem | UEP interoperability, authorization, domain contracts and governance |

Dependencies must be explicit and justified.

A dependency must not automatically grant unrestricted access to another domain's records.

A domain may depend on another domain's published contract without sharing ownership of its records or internal implementation.

# 10. Domain Boundaries and Prohibited Responsibility Overlap

The following distinctions are mandatory architectural rules.

| Concern | Responsible owner | Must not be confused with |
|---|---|---|
| Person identity | UEP | OmniEd learner profile |
| Institutional relationships | UEP | Family portal preferences |
| Institutional academic structure | OM-D01 | Operational workflow execution |
| Institutional operational execution | OM-D10 | Institutional governance configuration |
| Curriculum definition | OM-D02 | Institutional curriculum approval or official academic result |
| Institutional curriculum approval and adoption | OM-D01 | Curriculum definition or lesson publication |
| Lesson preparation and instructional publication | OM-D03 | Approved curriculum ownership |
| Collaborative lesson-development artifacts | OM-D05 | Accepted instructional material owned by OM-D03 |
| Assignment definition and delivery | OM-D03 | Assessment attempt and formal grading |
| Assessment attempt and submitted assessment evidence | OM-D04 | Original collaborative or practical artifact |
| Official grade | OM-D04 | AI recommendation |
| Group project and contribution | OM-D05 | Individual mastery |
| Practical experiment evidence | OM-D06 | Official academic grade |
| AI recommendation | OM-D07 | Institutional decision |
| Learner portfolio organization and references | OM-D02 | Ownership of original source evidence |
| Family-facing experience | OM-D08 | Universal identity or relationship authority |
| Family consent interaction | OM-D08 where applicable | Purpose-specific authoritative consent decision |
| Communication delivery | OM-D09 | Completed institutional workflow |
| Safeguarding workflow | OM-D10 under UEP contracts | Notification acknowledgment |
| Enrollment workflow execution | OM-D10 | Canonical UEP identity or institutional relationship authority |
| UEP ledger contracts | UEP | Education-specific financial workflow |
| Education-specific financial records | OM-D11 | Payment initiation alone |
| Marketplace financial obligations and settlement | OM-D11 | Extension registration or installation |
| Content assets and licensing | OM-D12 | Instructional use or ownership of hosted content without rights |
| Instructional use of content | OM-D03 | Content asset ownership |
| Extension lifecycle | OM-D13 | Unrestricted platform access or content rights |
| Reporting projection | Source domains retain authority | New authoritative record created by aggregation |
| Authorization decision | UEP | Product module visibility |
| Audit and provenance | UEP contracts | Ordinary application logging |

# 11. Product Modules, Domains and Deployment Boundaries

OmniEd must distinguish three architectural concepts.

## 11.1 Product module

A product module is a user-facing capability or workspace.

Examples include:

- Learn.
- Teach.
- Collaborate.
- Explore.
- Intelligence.
- Family.
- Operate.
- Communicate.
- Manage.
- Resources.
- Integrations.
- Extensions.

A module may use capabilities from multiple domains.

A module may also expose different views and actions according to user role, institutional context, authorization and learner age.

## 11.2 Domain

A domain owns a defined business responsibility and its authoritative records.

A domain may provide capabilities to multiple product modules.

A domain may support multiple user experiences without duplicating its business rules or authoritative records.

## 11.3 Deployment unit

A deployment unit is a technical runtime or independently deployed application.

Multiple domains may initially share a deployment unit if their logical ownership boundaries remain enforced.

## 11.4 Architectural distinction

These three concepts must not be treated as interchangeable.

A product module does not automatically become a domain, and a domain does not automatically become a microservice.

The user experience may combine multiple domains while preserving their independent ownership and authorization boundaries.

# 12. Architecture Invariants

The following invariants apply across all OmniEd domains.

- **DOM-001:** Every domain MUST have an explicit business responsibility.
- **DOM-002:** Every authoritative record MUST have an identifiable owning domain.
- **DOM-003:** Domain boundaries MUST remain logically enforceable regardless of deployment topology.
- **DOM-004:** OmniEd MUST consume canonical UEP identity and tenancy contracts.
- **DOM-005:** OmniEd MUST consume canonical UEP authorization contracts.
- **DOM-006:** No domain MAY silently modify another domain's authoritative records.
- **DOM-007:** Cross-domain operations MUST use documented contracts.
- **DOM-008:** Cross-domain events MUST preserve provenance and correlation.
- **DOM-009:** AI output MUST NOT become authoritative institutional truth without the required domain process and authorization.
- **DOM-010:** Individual mastery MUST remain distinguishable from group outcomes.
- **DOM-011:** Communication delivery MUST remain distinguishable from acknowledgment and workflow completion.
- **DOM-012:** Payment initiation MUST remain distinguishable from confirmation and reconciliation.
- **DOM-013:** Offline operations MUST preserve ownership, authorization and provenance requirements.
- **DOM-014:** Domain dependencies MUST NOT imply unrestricted data access.
- **DOM-015:** Third-party extensions MUST NOT inherit unrestricted access to institutional or learner data.
- **DOM-016:** Physical deployment boundaries MUST NOT be introduced without architectural justification.
- **DOM-017:** Institutional policies and configurations MUST NOT weaken mandatory UEP requirements.
- **DOM-018:** Domain-specific projections and caches MUST NOT silently become competing authoritative records.
- **DOM-019:** Institutional governance configuration MUST remain distinguishable from operational execution.
- **DOM-020:** UEP identity and relationship authority MUST NOT be duplicated by OmniEd family or learner experiences.
- **DOM-021:** UEP ledger contracts MUST remain distinguishable from OmniEd education-specific financial workflows.
- **DOM-022:** Assignment definitions, assessment attempts, submitted evidence, collaborative artifacts and practical evidence MUST retain their defined ownership boundaries.
- **DOM-023:** Safeguarding workflows MUST conform to mandatory UEP safeguarding, authorization, event and audit requirements.
- **DOM-024:** Classroom Safeguarding Terminal requirements MUST NOT be weakened by OmniEd product configuration or deployment choices.
- **DOM-025:** A domain consuming another domain's evidence MUST preserve its source ownership and provenance.
- **DOM-026:** A projection, recommendation or derived result MUST NOT be represented as an authoritative fact unless the owning domain's required process establishes it.
- **DOM-027:** Learner portfolios and learning-context collections MUST NOT silently acquire ownership of original assessment, collaboration, laboratory or other source-domain evidence.
- **DOM-028:** Institutional curriculum approval, curriculum definition and instructional publication MUST remain distinct responsibilities and lifecycle outcomes.
- **DOM-029:** Collaborative development artifacts and contribution history MUST remain distinguishable from the accepted instructional material produced from them.
- **DOM-030:** Content asset ownership, rights and licensing MUST remain distinguishable from instructional use, learning context and assessment use.
- **DOM-031:** A family-facing consent interaction MUST NOT be treated as a universal or purpose-independent authoritative consent decision.
- **DOM-032:** Enrollment workflow completion MUST NOT be treated as proof of canonical UEP institutional relationship establishment unless the required UEP operation has succeeded.
- **DOM-033:** Cross-domain reports and analytics MUST preserve source lineage, calculation method, reporting period, freshness and authorization context.
- **DOM-034:** Marketplace listing, review, approval, installation, content licensing, payment, settlement and refund MUST remain distinct outcomes owned by their accountable domains.
- **DOM-035:** A cross-domain workflow MUST preserve the separate ownership and lifecycle of every authoritative record it coordinates.
- **DOM-036:** Approval, publication, activation and operational execution MUST NOT be treated as interchangeable lifecycle states.
- **DOM-037:** A missing, stale, delayed or unreconciled projection MUST NOT silently be interpreted as a valid zero, a negative finding or a completed business operation.
- **DOM-038:** Consent, relationship, family preference and communication preference MUST NOT be treated as interchangeable sources of authorization.

# 13. Verification Scenarios

Architecture review must verify at least the following scenarios.

## Scenario A — Assignment and official grading

A teacher creates an assignment. A learner submits work. An authorized educator grades it.

Expected result:

- Teaching owns the assignment definition and delivery.
- Assessment owns the assessment attempt and submitted assessment evidence.
- Assessment owns the official grading decision.
- Learning receives the appropriate authorized progress information.
- The operation retains provenance and auditability.

## Scenario B — Group project with unequal contributions

A group submits a successful project, but participants contributed different work and demonstrate different levels of understanding.

Expected result:

- Collaboration preserves group outcome and individual contribution evidence.
- Assessment can evaluate individual evidence.
- Learning does not automatically assign identical mastery to all participants.
- Original collaborative artifacts remain owned by Collaboration.

## Scenario C — AI recommendation

AI identifies a possible knowledge gap and recommends additional learning.

Expected result:

- Intelligence records the recommendation and its provenance.
- The recommendation is not silently converted into an official academic result.
- The appropriate learning or teaching workflow determines whether to act on it.
- The recommendation remains distinguishable from verified mastery.

## Scenario D — Parent with multiple institutional relationships

A parent has relationships with learners in two independent institutions.

Expected result:

- UEP supplies the relevant identity and relationship context.
- Each institution's authorization and policy govern access.
- Membership or authority in one institution does not automatically grant access in the other.
- Family Experience does not create competing relationship authority.

## Scenario E — Safeguarding notification

A pickup notification reaches a Classroom Safeguarding Terminal and is acknowledged.

Expected result:

- Acknowledgment is preserved as evidence of acknowledgment only.
- It does not prove collector authorization.
- It does not prove physical handover.
- The authorized safeguarding workflow remains responsible for recording completion.
- The mandatory terminal and institutional safeguarding requirements remain enforced.

## Scenario F — Payment provider timeout

A payment request is initiated, but the provider response times out.

Expected result:

- Finance does not assume payment succeeded.
- The transaction remains in an appropriate unresolved state.
- Provider confirmation and reconciliation can be retried safely.
- Duplicate processing is controlled through idempotency.
- UEP ledger integrity requirements remain satisfied.

## Scenario G — Offline assignment submission

A learner submits work while disconnected.

Expected result:

- The local submission retains its identity and provenance.
- Synchronization preserves the original submission context.
- Duplicate retries do not create duplicate accepted submissions.
- Institutional acceptance follows the relevant domain rules.
- Offline submission does not bypass assessment authorization or academic integrity requirements.

## Scenario H — Third-party extension

An extension requests access to learner assessment records.

Expected result:

- The request is evaluated against explicit permissions and purpose.
- The extension receives only the authorized scope.
- The owning domain remains authoritative.
- Access and relevant actions are auditable.
- The extension cannot use integration access to bypass domain contracts.

## Scenario I — Institutional governance versus operations

An institution changes its approved academic calendar while operational teams are processing attendance and scheduling workflows.

Expected result:

- Institutional Structure and Governance owns the approved configuration change.
- Institutional Operations consumes the applicable version.
- Existing operational records retain their original context and provenance.
- The configuration change does not silently rewrite historical operational records.
- Conflicts or required operational adjustments follow documented workflows.

## Scenario J — Assessment of collaborative and practical evidence

A learner submits a group project and practical experiment as part of an assessment.

Expected result:

- Collaboration owns the original group project artifacts and contribution history.
- Laboratories owns the original practical experiment evidence.
- Assessment references and evaluates the relevant evidence.
- Assessment owns the formal academic decision.
- No domain silently takes ownership of another domain's original evidence.

## Scenario K — Family portal and identity authority

A family member changes their portal preferences and requests access to another learner's records.

Expected result:

- Family Experience owns the portal preference change.
- UEP remains authoritative for identity and relationship context.
- Access to the other learner's information requires the applicable authorization decision.
- Changing portal preferences does not create or expand institutional authority.

## Scenario L — Classroom Safeguarding Terminal outage

A dedicated terminal assigned to a classroom becomes unavailable while students are present.

Expected result:

- The outage is detected and recorded.
- The approved institutional fallback is activated.
- An accountable person or team is identified for continuity.
- The outage is escalated according to the applicable safeguarding requirements.
- Restoration and reconciliation preserve relevant evidence.
- The outage does not silently waive the mandatory terminal requirement.

## Scenario M — Learner portfolio references source evidence

A learner adds a group project, assessment submission and laboratory report to a personal learning portfolio.

Expected result:

- Learning owns the portfolio collection, learner-authored reflection and reference records where defined.
- Collaboration retains ownership of the original group project and contribution history.
- Assessment retains ownership of the assessment attempt and submitted assessment evidence.
- Laboratories retains ownership of the original practical evidence.
- Each reference is authorized for the learner and intended audience.
- Removing a portfolio reference does not delete or alter the original source record.
- Portfolio display does not convert an inferred learning claim into an official academic outcome.

## Scenario N — Collaborative lesson development

Several educators and learners collaboratively develop a reusable lesson.

Expected result:

- Collaboration records participants, roles, contributions, artifacts and version history.
- Teaching accepts or rejects the proposed instructional material through an explicit handoff.
- Teaching owns the accepted instructional material and publication lifecycle.
- The accepted material retains source references, attribution and applicable rights.
- Acceptance does not erase collaboration history.
- Publication does not constitute institutional curriculum approval.

## Scenario O — Curriculum approval versus lesson publication

An institution approves a curriculum version while an educator publishes a lesson aligned to it.

Expected result:

- Learning owns the curriculum definition and version.
- Institutional Structure and Governance owns institutional adoption or approval.
- Teaching owns the lesson and publication record.
- The lesson references the applicable curriculum version and approval context.
- Publishing the lesson does not approve the curriculum.
- Historical instructional records retain their original effective context.

## Scenario P — Content asset versus instructional use

An educator uses a licensed educational video in several lessons and an interactive assessment.

Expected result:

- Educational Resources and Content owns the video asset metadata, version, rights and licensing records.
- Teaching owns lesson compositions and delivery records.
- Assessment owns formal assessment attempts and outcomes.
- Each use references the relevant content asset version and permitted purpose.
- A content update does not silently rewrite historical lesson or assessment records.
- Hosting the asset does not transfer intellectual property ownership to OmniEd.

## Scenario Q — Consent interaction and purpose-specific authority

A guardian completes a consent interaction in the family portal for a defined educational activity.

Expected result:

- Family Experience records the interaction and its provenance.
- The responsible purpose-owning domain determines and records the authoritative consent outcome.
- UEP authorization and policy govern who may act and the permitted scope.
- The consent is limited to its stated purpose and applicable period.
- Withdrawal, expiry or correction follows the authoritative owner's lifecycle.
- The family portal interaction does not grant unrelated access or permissions.

## Scenario R — Enrollment workflow and canonical institutional relationship

An applicant completes an institution's enrollment process.

Expected result:

- Institutional Operations owns the admissions and enrollment workflow records.
- The institution's authorized decision is preserved with provenance.
- UEP remains authoritative for person identity and canonical institutional relationship semantics.
- The relationship operation is separately confirmed through the applicable UEP contract.
- A failed or timed-out relationship operation is reconciled rather than assumed successful.
- Enrollment does not grant unrelated roles or access.

## Scenario S — Cross-domain reporting with stale source data

An institution requests a consolidated report containing attendance, grades and financial status. One source is delayed.

Expected result:

- Each source domain remains authoritative for its own records.
- The report records source versions or event positions, reporting period and calculation method.
- Stale or unavailable information is explicitly identified.
- Missing information is not silently represented as zero or as a completed reconciliation.
- The requesting actor is authorized for each included data category.
- The report does not become a competing authoritative record.

## Scenario T — Marketplace extension and content transaction

An institution installs a paid extension that distributes licensed educational content.

Expected result:

- Integration and Extension Ecosystem owns extension registration, compatibility, review, installation and removal.
- Educational Resources and Content owns applicable content rights and licensing records.
- Finance and Institutional Commerce owns financial obligations, payment, commission, settlement and refund records.
- Installation does not prove payment or license grant.
- Payment does not automatically authorize extension data access.
- Extension permissions remain explicit, limited and revocable.
- Uninstall, license termination and refund are separately recorded and reconciled by their accountable domains.

# 14. Decisions Requiring Further Architecture

This domain map establishes logical responsibility and ownership boundaries. It does not replace detailed domain contracts or implementation specifications.

## 14.1 Decisions established by this document

The following boundaries are established here:

1. OmniEd retains thirteen logical business domains.
2. UEP remains authoritative for its shared protocol foundations.
3. Each authoritative business record has one accountable owner.
4. Institutional governance and operational execution are distinct.
5. Curriculum definition, institutional approval and instructional publication are distinct.
6. Assignment definitions, assessment attempts, original evidence and formal outcomes retain separate ownership.
7. Collaborative lesson-development artifacts and accepted instructional materials retain separate ownership.
8. Learner portfolios may reference source evidence without acquiring its ownership.
9. Content asset ownership and rights are distinct from instructional use.
10. Family-facing consent interaction is distinct from purpose-specific authoritative consent.
11. Enrollment workflow execution is distinct from canonical UEP institutional relationship authority.
12. Cross-domain reporting does not create new authority over source records.
13. Marketplace extension lifecycle, content rights and financial records have distinct owners.
14. Safeguarding workflows remain subject to mandatory UEP safeguarding, authorization, event and audit requirements.
15. Product modules, logical domains and deployment units remain distinct concepts.

## 14.2 Decisions requiring dedicated specifications

The following matters require dedicated design documents or domain-level decisions:

1. Canonical domain command and event contracts.
2. Domain-to-domain communication standards.
3. Canonical record ownership metadata.
4. Domain-specific lifecycle and state models.
5. Academic record correction and approval semantics.
6. Learning state and mastery computation.
7. Collaboration contribution and evidence semantics.
8. AI context and data access contracts.
9. Family experience and authorization workflows.
10. Consent-purpose catalogues, authoritative consent contracts and withdrawal semantics.
11. Safeguarding command and event catalogues.
12. Classroom Safeguarding Terminal integration contracts.
13. Financial accounting and reconciliation contracts.
14. UEP ledger integration and education-specific financial record semantics.
15. Content licensing, rights, attribution and distribution contracts.
16. Extension permission, compatibility, review and revocation contracts.
17. Offline synchronization and conflict resolution by domain.
18. Domain-level availability and performance requirements.
19. Data retention and portability across domain boundaries.
20. Domain-level operational ownership and accountability.
21. Enrollment and institutional membership workflow coordination.
22. Submission, evidence and assessment lifecycle contracts.
23. Cross-domain projection freshness, lineage and reconciliation requirements.
24. Institutional configuration versioning, approval and effective-time semantics.
25. Learner portfolio reference, export and deletion semantics.
26. Collaborative instructional-material handoff and attribution.
27. Reporting measure definitions, calculation versioning and source-data quality semantics.
28. Marketplace transaction, commission, refund and license coordination.

These decisions must be aligned with the relevant UEP specifications and the OmniEd Product Constitution.

This document does not claim to resolve those detailed contracts. It establishes the boundaries within which they must be designed.

# 15. Architecture Review Acceptance Criteria

This document is ready for architecture review when:

1. Every major capability in the OmniEd Product Constitution maps to an accountable domain.
2. UEP and OmniEd responsibilities are clearly separated.
3. Each domain has defined responsibilities and boundaries.
4. Authoritative record ownership is explicit.
5. Product modules are distinguished from domains and deployment units.
6. Cross-domain workflows preserve ownership and authorization.
7. Dependencies are identified and justified.
8. AI, assessment and academic authority are separated.
9. Collaboration and individual mastery remain distinct.
10. Safeguarding responsibilities remain explicit and conform to UEP requirements.
11. Mandatory Classroom Safeguarding Terminal requirements remain intact.
12. Finance and payment lifecycle responsibilities remain distinct from UEP ledger foundations.
13. Institutional governance is distinguished from operational execution.
14. Family Experience does not duplicate UEP identity or relationship authority.
15. Assignment, submission, evidence and academic outcome ownership are explicit.
16. Offline behavior respects domain boundaries.
17. Third-party extensions cannot bypass domain ownership.
18. Derived projections cannot silently become authoritative records.
19. No premature microservice requirement has been introduced.
20. Unresolved decisions are recorded for subsequent architecture work.
21. Learner portfolios preserve source evidence ownership and provenance.
22. Curriculum definition, institutional approval and lesson publication are distinct and testable.
23. Collaborative lesson development preserves contribution history and instructional handoff.
24. Content asset rights and licensing are distinct from instructional use and delivery.
25. Consent interactions are distinct from purpose-specific authoritative consent decisions.
26. Enrollment workflow outcomes are coordinated with, but do not replace, UEP institutional relationship authority.
27. Cross-domain reporting preserves lineage, calculation method, freshness, reporting period and authorization.
28. Marketplace extension, licensing and financial lifecycles have explicit ownership boundaries.
29. Approval, publication, activation and execution are not conflated.
30. Missing or stale source data cannot silently become a valid zero or completed business outcome.

# 16. Final Architectural Rule

OmniEd MUST operate as a coherent education platform composed of clearly bounded, interoperable business domains.

Every domain must own its responsibilities, preserve its authoritative records and interact with other domains through documented contracts.

UEP MUST provide the shared protocol foundations without absorbing OmniEd's education-specific business responsibilities.

OmniEd MUST use those foundations without creating competing versions of identity, tenancy, authorization, events, audit, institutional relationships or protocol-level ledger authority.

Institutional governance must remain distinct from operational execution.

Curriculum definition, institutional approval and instructional publication must retain their separate ownership and lifecycle boundaries.

Instructional activities, submitted evidence, collaborative artifacts, practical evidence and formal academic outcomes must retain their defined ownership boundaries.

Learner portfolios may organize learning context and reference evidence, but must not silently acquire ownership of source-domain records.

Family-facing interactions must not become universal identity, relationship, consent or authorization authority.

Enrollment workflows must not replace canonical UEP institutional relationship authority.

Content assets, rights and licensing must remain distinguishable from instructional use and assessment use.

Cross-domain reports and projections must preserve source lineage, purpose, freshness and authorization without becoming competing institutional truth.

Marketplace extension lifecycle, content rights and financial obligations must remain under their respective accountable domains.

Safeguarding workflows must remain subject to mandatory UEP safeguarding, authorization, event and audit requirements.

The architecture must allow the platform to grow in capability and scale without sacrificing domain ownership, educational integrity, institutional accountability, privacy, security, reliability or interoperability.
