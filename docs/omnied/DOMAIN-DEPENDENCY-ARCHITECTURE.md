# OmniEd Domain Dependency Architecture

Status: Proposed — architecture baseline
Governing documents:
- PRODUCT-CONSTITUTION.md
- IMPLEMENTATION-INVENTORY.md

## 1. Purpose

Define how the fifteen OmniEd domains depend on shared platform capabilities.

The objective is to:
- Avoid duplicated infrastructure.
- Preserve independent domain responsibilities.
- Establish authoritative ownership of data and decisions.
- Make offline-first operation a platform-wide capability.
- Reuse UEP security and interoperability foundations.
- Prevent circular dependencies.
- Support incremental implementation without reducing product scope.

This is a logical architecture. It does not require fifteen separate
deployments, microservices, databases, or applications.

## 2. Architecture model

OmniEd uses a layered, modular architecture.

### Layer A — UEP trust and protocol foundation

Responsibilities:
- Identity and principal representations.
- Institutional and tenant authority boundaries.
- Authentication and authorization evidence.
- Policy enforcement and authority validation.
- Event identity, provenance, and integrity.
- Interoperability contracts.
- Trust, revocation, and evidence conventions.

Rule:
OmniEd domain services consume UEP capabilities. They must not create
alternative authority systems or bypass policy enforcement.

### Layer B — Shared platform services

Responsibilities:
- Domain configuration and institutional tenancy.
- Application composition and API gateway boundaries.
- Notification and communication delivery.
- Workflow orchestration.
- Search and discovery infrastructure.
- File and content storage abstractions.
- Audit and operational observability.
- Localization and accessibility infrastructure.
- Feature configuration and extension lifecycle.
- Data classification and retention enforcement.

Shared services provide infrastructure. They do not own every domain's
business decisions.

### Layer C — Local-first and synchronization foundation

Responsibilities:
- Encrypted local persistence.
- Local application state.
- Offline operation and queued actions.
- Bandwidth-aware synchronization.
- Resumable transfer and incremental updates.
- Conflict detection and reconciliation.
- Local authorization validity and revocation handling.
- Device registration, health, and security posture.
- Explicit local-versus-authoritative state.

This layer is mandatory for all domains that operate on user or institutional
devices.

A local action must be distinguishable from an action accepted by an
authoritative service.

### Layer D — Education domain services

The fifteen domains implement education-specific capabilities using
the shared foundations.

Domains retain their own:
- Business rules.
- Data ownership.
- Authorization requirements.
- Lifecycle definitions.
- Domain events.
- Offline behavior.
- Acceptance criteria.

### Layer E — Experiences and access channels

Experiences may include:
- Learner applications.
- Educator and classroom applications.
- Guardian and family applications.
- Institutional administration.
- Safeguarding and reception interfaces.
- Transport staff applications.
- Developer and partner interfaces.
- Web, mobile, and supported classroom devices.

An experience may combine multiple domains. It does not become the
authoritative owner of their data or policies.

## 3. Shared capabilities and ownership

| Shared capability | Primary responsibility | Must not do |
|---|---|---|
| Identity | Establish authenticated principals and identity references | Grant institutional authority merely because an account exists |
| Authorization | Evaluate scoped permissions and policy | Trust client-supplied permission claims |
| Institution registry | Maintain institutional structures and relationships | Confuse tenant identity with institution identity |
| Policy service | Publish, evaluate, and verify policy authority | Silently accept stale or unverified policy |
| Event and evidence services | Preserve provenance, integrity, and lifecycle evidence | Treat delivery as acceptance |
| Offline data services | Protect local data and queued operations | Claim local actions are remotely accepted |
| Synchronization | Transfer changes and coordinate reconciliation | Apply last-write-wins to authoritative conflicts |
| Notification | Deliver permitted information through supported channels | Treat message delivery as proof of user acknowledgment |
| Workflow | Coordinate domain processes and approvals | Bypass domain authorization or human approval |
| Content storage | Store and distribute protected content | Override domain ownership or licensing |
| Audit | Record security-relevant actions and decisions | Allow ordinary users to rewrite audit history |
| Observability | Report service and operational health | Expose protected learner information unnecessarily |
| Localization | Support language, locale, and regional configuration | Hard-code one country's education system |
| Device management | Register and manage trusted application devices | Treat device possession as user or institutional authority |

## 4. Domain dependency map

The following relationships describe logical dependencies, not mandatory
implementation order or direct database access.

### 4.1 Identity and Institutions

Depends on:
- UEP identity and authority.
- Authorization and policy.
- Audit and evidence.
- Offline identity and synchronization foundations.

Provides:
- Institutional structures and memberships.
- Learner, educator, staff, guardian, and affiliation relationships.
- Institution-scoped configuration and authority references.

Other domains consume institutional and relationship information through
authorized contracts.

### 4.2 Learning and Curriculum

Depends on:
- Identity and Institutions.
- Resources and Content.
- Authorization and policy.
- Offline learning storage and synchronization.

Provides:
- Curriculum structures.
- Learning pathways and objectives.
- Course and learning activity definitions.

### 4.3 Teaching and Delivery

Depends on:
- Identity and Institutions.
- Learning and Curriculum.
- Resources and Content.
- Communication and workflow.
- Classroom device and offline foundations.

Provides:
- Instructional delivery and classroom activity state.
- Lesson and teaching workflows.
- Teaching participation and operational evidence.

### 4.4 Assessment and Academic Records

Depends on:
- Identity and Institutions.
- Learning and Curriculum.
- Teaching and Delivery.
- UEP evidence and authorization.
- Offline assessment capture and synchronization.

Provides:
- Assessment outcomes.
- Grading and progression evidence.
- Academic records and qualification information.
- Controlled records exchange and reconciliation.

### 4.5 Collaboration and Projects

Depends on:
- Identity and Institutions.
- Learning and Curriculum.
- Teaching and Delivery.
- Resources and Content.
- Communication and offline synchronization.

Provides:
- Collaborative workspaces.
- Project and group-learning state.
- Peer contribution and assessment evidence.

### 4.6 Laboratories and Practical Learning

Depends on:
- Identity and Institutions.
- Learning and Curriculum.
- Teaching and Delivery.
- Assessment and Academic Records.
- Device, content, and offline foundations.

Provides:
- Practical activity and simulation state.
- Laboratory resource and equipment coordination.
- Practical assessment evidence.

### 4.7 AI and Intelligence

Depends on:
- Authorized domain data access.
- Identity and Institutions.
- Security, privacy, and policy.
- Audit and provenance.
- Data quality and observability.

Provides:
- Recommendations and assistance.
- Analytics and insights.
- Decision-support information.

AI must consume only data authorized for its purpose. It must not become
an authority source for institutional decisions, safeguarding releases,
grades, financial settlement, or policy approval.

### 4.8 Family and Community

Depends on:
- Identity and Institutions.
- Authorization and relationship data.
- Learning and Curriculum.
- Assessment and Academic Records.
- Teaching and Delivery.
- Safeguarding.
- Communication and notification.

Provides:
- Permission-controlled family experiences.
- Authorized progress and attendance information.
- Family engagement workflows.

### 4.9 Institutional Operations

Depends on:
- Identity and Institutions.
- Authorization and workflow.
- Teaching and Delivery.
- Safeguarding.
- Finance and Commerce.
- Audit and observability.

Provides:
- Institutional operational coordination.
- Staff, calendar, facility, and workflow management.
- Operational reporting.

### 4.10 Safeguarding

Depends on:
- Identity and Institutions.
- Authorization and policy.
- Family and Community relationships.
- Institutional Operations.
- Audit, notification, and secure case management.

Provides:
- Safeguarding policies and case workflows.
- Restricted incident and welfare information.
- Escalation and duty-of-care evidence.

Safeguarding information requires stricter access and disclosure rules
than ordinary operational information.

### 4.11 Finance and Commerce

Depends on:
- Identity and Institutions.
- Authorization and policy.
- Institutional Operations.
- Audit and reconciliation.
- Authorized external financial providers.

Provides:
- Education-related financial workflows.
- Billing, fee, aid, procurement, and financial reporting information.

Payment-provider confirmation must be distinguished from local requests,
pending transactions, and authoritative settlement evidence.

### 4.12 Resources and Content

Depends on:
- Identity and Institutions.
- Authorization and licensing policy.
- Storage and distribution.
- Search and discovery.
- Offline download and synchronization.

Provides:
- Learning resources and content.
- Content metadata, version, licensing, and distribution information.

### 4.13 Integration and Marketplace

Depends on:
- UEP interoperability contracts.
- Identity and service-principal authority.
- Authorization and policy.
- Audit and evidence.
- Developer and extension lifecycle controls.

Provides:
- External integrations.
- APIs, extensions, and partner capabilities.
- Controlled interoperability and marketplace services.

An integration must not inherit authority beyond its explicitly granted scope.

### 4.14 Security and Trust

This domain is cross-cutting and depends on no single education domain.

It consumes platform and domain evidence to provide:
- Security operations.
- Privacy controls.
- Trust and compliance workflows.
- Audit, monitoring, and incident response.
- Security governance.

UEP remains the protocol and authority foundation. OmniEd implements
application-level security and operational controls on top of it.

### 4.15 Child Safeguarding and Transportation Protection

Depends on:
- Identity and Institutions.
- Guardian and custody relationships.
- Safeguarding policy.
- Institutional Operations.
- Classroom and device management.
- Notification and audit.
- Local-first authorization and synchronization.

Provides:
- Pickup and drop-off workflows.
- Authorized collector verification.
- Staff acknowledgment and handover evidence.
- Transport manifests and journey coordination.
- Boarding and disembarking evidence.
- Emergency and exception workflows.

A pickup or transport workflow must never rely on a QR code, location,
device, notification, or token as its sole authorization mechanism.

Every classroom and activity room must have a dedicated device capable
of receiving and acknowledging relevant safeguarding alerts.

## 5. Cross-domain dependency rules

1. Domains access another domain's capabilities through documented contracts.
2. Domains do not directly modify another domain's authoritative database tables.
3. Domain ownership of records and decisions must be explicit.
4. Shared infrastructure must not absorb domain-specific business logic.
5. Domain events must preserve source identity and provenance.
6. Notifications are not authorization evidence.
7. Search indexes and analytics projections are not authoritative records.
8. AI output is advisory unless an explicitly authorized workflow establishes
   an appropriate human-reviewed decision.
9. High-risk workflows require explicit approval, audit, and recovery rules.
10. Domain dependencies must not create circular ownership or authorization.

## 6. Offline-first dependency rules

Offline behavior is a contract for every applicable domain.

Each domain must define:

- What can be read offline.
- What can be created or changed offline.
- What must remain online-only.
- Which local authority evidence is required.
- How long offline authority remains valid.
- How revocation information is prioritized.
- What happens when local authority becomes stale.
- How local actions are queued and protected.
- How conflicts are detected and resolved.
- What the user sees while synchronization is pending.
- How recovery and reconciliation are audited.

### Offline state vocabulary

At minimum, implementations must distinguish:

- LOCAL_ONLY: information exists only on the local device.
- QUEUED: an action is waiting for synchronization.
- SUBMITTED: the action has been transmitted for evaluation.
- ACCEPTED: an authoritative service has accepted the action.
- REJECTED: an authoritative service has rejected the action.
- QUARANTINED: the action requires investigation or resolution.
- CONFLICTED: incompatible evidence or state has been detected.

These are conceptual states. They must be mapped to existing UEP lifecycle
contracts where applicable rather than introducing contradictory states.

### High-risk offline operations

A domain must not assume that an operation safe online is automatically
safe offline.

For child handover, sensitive safeguarding, financial authorization,
and other high-impact operations:
- Define approved offline procedures.
- Verify the responsible people independently.
- Apply explicit validity and scope restrictions.
- Record all actions and evidence.
- Escalate uncertainty.
- Reconcile when connectivity returns.
- Never silently convert an exception into normal approval.

## 7. Data ownership and authority

Every domain must publish a data ownership specification before implementation.

It must identify:
- Authoritative record owner.
- Responsible institution or platform authority.
- Data controller and permitted processors where applicable.
- Read and write permissions.
- Purpose and lawful access boundaries.
- Retention and deletion rules.
- Event and evidence requirements.
- Offline copies and synchronization behavior.
- Correction, revocation, and dispute processes.

No global shared database table should become an implicit authority
for every domain.

A modular monolith may use one database initially, but logical ownership,
access boundaries, migrations, and contracts must remain explicit.

## 8. Implementation dependency sequence

This is the proposed engineering dependency order. It is not a reduction
of product scope.

### Foundation 1 — Preserve and verify UEP

- Identity and authority.
- Policy and authorization.
- Event and evidence lifecycle.
- Audit and provenance.
- Runtime and operational foundations.

### Foundation 2 — Establish local-first infrastructure

- Device identity and trust.
- Encrypted local storage.
- Offline session and authorization rules.
- Synchronization protocol.
- Conflict and reconciliation engine.
- Bandwidth and data-consumption controls.

### Foundation 3 — Establish shared institutional platform services

- Institutional configuration.
- Domain contract and event conventions.
- Notification and communication.
- Workflow and audit integration.
- Localization and accessibility foundations.
- Observability and operational controls.

### Foundation 4 — Build institutional and education workflows

- Identity and Institutions.
- Institutional Operations.
- Learning and Curriculum.
- Teaching and Delivery.
- Assessment and Academic Records.

### Foundation 5 — Build safety and ecosystem workflows

- Safeguarding.
- Child Safeguarding and Transportation Protection.
- Family and Community.
- Resources and Content.
- Collaboration and Projects.
- Laboratories and Practical Learning.
- Finance and Commerce.

### Foundation 6 — Build intelligence and extensibility

- AI and Intelligence.
- Integration and Marketplace.
- Advanced institutional intelligence.
- Controlled ecosystem extensions.

The sequence must be revisited when actual dependencies, implementation
evidence, or safety requirements justify a change.

## 9. Architecture acceptance criteria

The architecture is acceptable only when:

- Every domain has a documented owner and boundary.
- Shared services have explicit responsibilities.
- No domain bypasses UEP authorization.
- Cross-domain access is contract-based and authorized.
- Offline behavior is defined for every applicable workflow.
- Local actions cannot impersonate authoritative acceptance.
- Conflicts cannot silently overwrite authoritative state.
- Sensitive safeguarding information has restricted access.
- Child handover includes independent verification and staff acknowledgment.
- Dedicated classroom/activity-room devices are included in the design.
- Data ownership, retention, and provenance are explicit.
- The architecture supports incremental implementation.
- The complete product scope remains intact.

## 10. Change control

Changes to domain boundaries, dependencies, authority, or shared services
must be documented with rationale and impact analysis.

This document does not establish that planned capabilities have been built.
Implementation status remains governed by IMPLEMENTATION-INVENTORY.md.

PRODUCT-CONSTITUTION.md remains the authority for product scope.
