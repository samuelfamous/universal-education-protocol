# OmniEd Data Ownership and Authority Model

Status: Proposed — foundational architecture specification

Governing documents:
- PRODUCT-CONSTITUTION.md
- IMPLEMENTATION-INVENTORY.md
- DOMAIN-DEPENDENCY-ARCHITECTURE.md
- LOCAL-FIRST-PLATFORM-ARCHITECTURE.md

## 1. Purpose

Establish authoritative data ownership, decision authority, access,
provenance, and lifecycle boundaries across OmniEd.

OmniEd connects learners, families, educators, institutions, service
providers, and external systems.

These participants must not acquire authority over information merely
because they can access an application, possess an account, or participate
in a workflow.

Every important record and decision must have an explicit authority model.

## 2. Foundational distinctions

### 2.1 Data ownership

Identifies the domain and responsible authority that maintains the
authoritative record.

Ownership does not necessarily mean legal ownership of personal data.
Applicable data protection law and institutional agreements determine
legal roles and responsibilities.

### 2.2 Decision authority

Identifies the principal, role, institution, or authorized external
provider permitted to make a specific decision.

Authority must be explicit, scoped, current, and independently verifiable.

### 2.3 Data access

Identifies who may read, create, modify, export, or disclose information.

Access must be purpose-bound and evaluated under current policy.

### 2.4 Evidence

Records what happened, who or what performed an action, under which
authority, and what outcome was established.

Evidence must preserve provenance and integrity.

### 2.5 Custody and responsibility

For safeguarding and child transportation, responsibility for a child
must be explicitly transferred and evidenced.

A guardian relationship, staff account, vehicle assignment, or location
signal alone does not prove that a handover was authorized or completed.

## 3. Non-negotiable rules

1. A user account does not establish institutional authority.
2. Authentication does not establish authorization.
3. Tenant membership does not automatically establish institutional membership.
4. Institutional membership does not grant access to every institutional record.
5. A guardian relationship does not automatically grant unrestricted access.
6. A teacher assignment does not grant unrestricted access to all learner data.
7. A device does not establish the authority of its current operator.
8. A QR code or token is not sufficient proof of identity or authority.
9. A notification is not proof that a person read or acknowledged it.
10. An integration does not inherit authority from the institution it connects to.
11. A local record is not automatically an authoritative institutional record.
12. Analytics and search projections are not authoritative sources.
13. AI-generated output is not an authoritative institutional decision.
14. Conflicting authoritative evidence must not be silently overwritten.
15. Corrections must preserve the history and provenance of the original record.
16. Access to sensitive safeguarding information must be separately controlled.

## 4. Authority hierarchy and scope

Authority is evaluated through explicit policy and relationship evidence.

Relevant dimensions include:

- Platform authority.
- Tenant scope.
- Institutional authority.
- Organizational unit or campus scope.
- Domain-specific responsibility.
- Individual learner relationship.
- Purpose of access.
- Record sensitivity.
- Delegated authority.
- Time validity.
- Revocation status.
- Device and session context where relevant.

This is not a simple global hierarchy in which a higher organizational
role can automatically access every lower-level record.

A platform operator, institution administrator, educator, guardian,
and service provider each have distinct responsibilities.

The policy decision must evaluate the requested operation and its exact scope.

## 5. Domain data ownership register

The following register defines proposed logical ownership.

It does not establish legal data-controller or processor roles.
Those roles must be determined for each deployment and jurisdiction.

| Information or record | Authoritative domain | Authority boundary |
|---|---|---|
| Platform principal identity | UEP identity foundation | Verified identity and principal lifecycle |
| Institutional profile | Identity and Institutions | Authorized institutional governance |
| Institutional structure | Identity and Institutions | Authorized institution administrators |
| Institutional membership | Identity and Institutions | Verified membership and delegated authority |
| Learner institutional enrollment | Identity and Institutions | Authorized enrollment workflow |
| Guardian relationship | Identity and Institutions | Verified relationship and applicable legal authority |
| Curriculum definitions | Learning and Curriculum | Authorized curriculum governance |
| Course and lesson definitions | Learning and Curriculum | Authorized course and instructional governance |
| Learning activity progress | Learning and Curriculum | Learner activity and authorized instructional access |
| Lesson delivery state | Teaching and Delivery | Authorized instructional staff |
| Classroom participation | Teaching and Delivery | Approved classroom and institutional procedures |
| Assessment definitions | Assessment and Academic Records | Authorized assessment governance |
| Assessment submissions | Assessment and Academic Records | Learner submission and authorized assessment workflow |
| Grades and results | Assessment and Academic Records | Authorized assessment and grading authority |
| Academic record | Assessment and Academic Records | Issuing institution or explicitly authorized issuer |
| Credential issuance | Assessment and Academic Records | Authorized issuing organization |
| Credential verification evidence | Assessment and Academic Records | Issuer evidence and verification policy |
| Group and project membership | Collaboration and Projects | Authorized project ownership and membership |
| Laboratory activity | Laboratories and Practical Learning | Authorized lab and instructional governance |
| Practical competency evidence | Assessment and Academic Records | Authorized assessment authority, with practical evidence from the lab domain |
| AI recommendation | AI and Intelligence | Advisory output; never independent institutional authority |
| Guardian communication preferences | Family and Community | Verified account and applicable communication permissions |
| Safeguarding case | Safeguarding | Restricted safeguarding authority |
| Attendance record | Institutional Operations or designated attendance domain | Explicit institutional attendance policy and correction authority |
| Staff employment and assignment records | Institutional Operations | Authorized institutional HR or administration |
| Timetable and facility allocation | Institutional Operations | Authorized operational management |
| Fee and invoice records | Finance and Commerce | Authorized institutional financial processes |
| Payment-provider transaction evidence | Finance and Commerce, sourced from provider | Provider-confirmed evidence and reconciliation |
| Learning resource metadata | Resources and Content | Authorized content publisher or rights holder |
| Content licensing | Resources and Content | Verified licensing and rights evidence |
| Integration registration | Integration and Marketplace | Authorized platform and institutional integration governance |
| Service-principal authority | UEP trust foundation | Independently verified and scoped authority |
| Security and access audit | UEP and Security and Trust | Protected audit and governance processes |
| Device registration | Shared device trust foundation | Authorized enrollment and device lifecycle |
| Pickup authorization request | Child Safeguarding and Transportation Protection | Verified guardian or other legally authorized initiator |
| Authorized collector permissions | Child Safeguarding and Transportation Protection, based on verified relationship and legal evidence | Child-specific, time-bounded authority and restrictions |
| Pickup handover evidence | Child Safeguarding and Transportation Protection | Authorized staff and approved handover procedure |
| Transport manifest | Child Safeguarding and Transportation Protection | Authorized transport and institutional operations |
| Boarding and disembarking evidence | Child Safeguarding and Transportation Protection | Verified responsible personnel and transport workflow |
| Journey and location observations | Child Safeguarding and Transportation Protection | Evidence only; not independent release authority |
| Responsibility transfer evidence | Child Safeguarding and Transportation Protection | Explicit authorized receiving and releasing parties |

A deployment may assign some responsibilities differently, but any change
must be explicit, documented, and supported by authority and audit controls.

## 6. Learner identity and educational history

A learner may interact with multiple institutions over time.

The architecture must distinguish:

- Global or federated identity references.
- Institution-specific learner identifiers.
- Enrollment and membership periods.
- Institution-issued academic records.
- Learning activity across providers.
- Credentials issued by separate authorities.
- Guardian and family relationships.
- Corrections and disputes.

No institution should silently overwrite another institution's authoritative
academic record.

A learner's identity must not be inferred solely from a name, email address,
or matching demographic attributes.

Record linking must use appropriately verified identifiers and evidence.
Ambiguous matches must be handled through controlled review.

## 7. Guardian and family authority

Guardian access must be relationship-based, purpose-bound, and policy-driven.

The model must support:
- Verified parent and guardian relationships.
- Different legal guardianship arrangements.
- Child-specific permissions.
- Custody and court-related restrictions where applicable.
- Temporary authorized collectors.
- Permission expiration.
- Immediate or priority revocation workflows.
- Disputed or unverified relationships.
- Age-appropriate learner privacy.
- Jurisdiction-specific legal requirements.

A guardian must not automatically receive unrestricted access to every
learner record or communication.

Where legal authority is disputed or unclear, the system must apply the
approved institutional safeguarding procedure rather than infer authority.

## 8. Educator and staff authority

Educator and staff access must be tied to verified institutional assignments
and responsibilities.

Examples:
- A teacher may access assigned classes and learners for approved purposes.
- A substitute teacher may receive limited, time-bounded access.
- A registrar may manage specified academic records.
- A safeguarding officer may access restricted cases within their scope.
- A transport staff member may access only information necessary for an
  authorized journey and handover.

Employment or institutional membership alone must not grant universal access.

Temporary assignments must expire or be revoked when their authority ends.

## 9. Academic authority

Academic records must preserve:
- Issuing institution.
- Issuing authority.
- Learner reference.
- Record type and version.
- Creation and issuance evidence.
- Applicable policy or academic framework.
- Corrections and supersession history.
- Verification and revocation status.

A receiving institution may evaluate an academic record for its own purposes.
It must not silently alter the issuing institution's record.

Transfer decisions, credit recognition, admissions, and progression remain
with the institution legally or operationally authorized to make them.

OmniEd can coordinate evidence and workflows without assuming those decisions.

## 10. Safeguarding and child handover authority

Child handover is a high-risk transfer of responsibility.

The system must establish:
- The child's identity.
- The current responsible institution or authorized care provider.
- Verified guardian and custody relationships.
- Child-specific collector authorization.
- Relevant restrictions and exceptions.
- Collector identity through an approved independent procedure.
- Staff authority to release the child.
- Staff authority to receive and acknowledge the child.
- The actual handover event.
- The evidence and time associated with the transfer.

### Dual-control principle

The system should require appropriate independent verification by
designated staff according to institutional policy.

The person initiating a pickup request must not automatically be the
person who approves and records the physical handover.

### Classroom responsibility

Every classroom and activity room must have a dedicated device for
safeguarding alerts and acknowledgment.

The classroom device:
- Receives authorized alerts.
- Displays information only to permitted staff.
- Requires acknowledgment.
- Records the responsible staff member.
- Escalates unacknowledged alerts.
- Supports approved offline procedures.

The device does not independently authorize release.

### Offline handover

If connectivity is unavailable, staff must follow the approved local
safeguarding procedure.

The system must not treat stale permissions as permanently valid.
Uncertainty or conflicting restrictions must trigger escalation.

All offline actions must be recorded and reconciled when connectivity returns.

## 11. Financial authority

Financial workflows must distinguish:

- Fee definition.
- Invoice creation.
- Payment initiation.
- Payment-provider processing.
- Provider acknowledgment.
- Payment confirmation.
- Settlement evidence.
- Reconciliation.
- Refund or reversal.

These are different states and responsibilities.

OmniEd must not claim that money has settled based only on a local request,
a screenshot, a notification, or an unverified provider response.

Custody of funds and regulated financial operations remain with properly
authorized providers unless a separate legally authorized arrangement
is established.

## 12. AI and derived information

AI-generated information must be classified by purpose and reliability.

Examples:
- Learning recommendations.
- Predicted learning difficulties.
- Suggested lesson plans.
- Institutional analytics.
- Generated summaries.
- Administrative assistance.

Each output must identify its source context and limitations where
appropriate.

AI must not independently:
- Establish identity.
- Grant institutional authority.
- Change custody or guardian permissions.
- Release a child.
- Issue an academic qualification.
- Change an official grade.
- Approve a financial settlement.
- Resolve an authoritative evidence conflict.
- Override safeguarding restrictions.

High-impact recommendations must follow approved human review and
institutional decision processes.

## 13. Data access and disclosure model

Every access request must evaluate:

1. Authenticated principal.
2. Tenant and institution scope.
3. Resource identity and ownership.
4. Requested action.
5. Role and relationship evidence.
6. Purpose of access.
7. Data sensitivity.
8. Current policy and authority.
9. Delegation and time limits.
10. Revocation and restriction state.

Possible actions include:
- Read.
- Create.
- Update.
- Correct.
- Approve.
- Issue.
- Revoke.
- Export.
- Share.
- Delete where legally and operationally permitted.

Read access must not imply write access.
Write access must not imply approval authority.
Approval authority must not imply unrestricted disclosure.

## 14. Data lifecycle and correction

Every domain must define:
- Creation and validation.
- Authoritative acceptance.
- Versioning.
- Correction.
- Supersession.
- Revocation.
- Retention.
- Archival.
- Deletion where permitted.
- Dispute and appeal.
- Audit and evidence preservation.

Corrections must not erase the history needed to understand prior decisions.

Retention and deletion must respect applicable law, institutional obligations,
safeguarding requirements, and valid legal holds.

Immutable audit evidence must not become a reason to retain unnecessary
personal data indefinitely. Audit design must minimize sensitive content
and apply appropriate retention controls.

## 15. Offline data authority

Offline copies are controlled replicas or working data, not independent
sources of institutional authority.

Each offline data class must specify:
- Permitted local copy.
- Authorized device and user.
- Purpose and scope.
- Encryption and access controls.
- Maximum staleness.
- Revocation behavior.
- Local modification rules.
- Synchronization requirements.
- Conflict handling.
- Retention and deletion.
- Recovery after device loss.

Offline authorization must be limited by operation risk.

When a device cannot establish required current authority, the operation
must follow its explicit fail-safe policy.

## 16. Cross-domain contracts

Domains must exchange information through documented contracts.

Contracts must define:
- Resource identifiers.
- Source and owner.
- Tenant and institutional scope.
- Version and lifecycle.
- Read and write permissions.
- Evidence and provenance.
- Policy requirements.
- Event semantics.
- Offline behavior.
- Conflict behavior.
- Error and rejection semantics.

A domain must not directly mutate another domain's authoritative records.

A domain may request an action from another domain through an authorized
contract and receive a verifiable outcome.

## 17. Audit and accountability

Security-relevant actions must record sufficient evidence to establish:
- Actor or service principal.
- Requested operation.
- Target resource.
- Scope.
- Relevant authority and policy references.
- Decision outcome.
- Time and event identity.
- Source system or device where appropriate.
- Correlation to related workflow actions.

Audit records must be protected from unauthorized modification.

Sensitive values should not be copied into logs when references or
minimal evidence are sufficient.

## 18. Acceptance criteria

The model is acceptable only when:

1. Every domain has a defined authoritative data owner.
2. Decision authority is distinct from data ownership.
3. Access is scoped by identity, institution, purpose, and policy.
4. Guardian and custody relationships are explicit and verifiable.
5. Academic records preserve issuer authority.
6. Child handover requires independent verification and auditable evidence.
7. Finance distinguishes initiation, confirmation, and settlement.
8. AI output cannot independently establish authority.
9. Offline replicas cannot impersonate authoritative records.
10. Cross-domain writes use documented authorized contracts.
11. Corrections preserve required provenance and history.
12. Sensitive safeguarding data has stricter access controls.
13. Revocation and stale authority are handled explicitly.
14. Legal data responsibilities are configurable by deployment and jurisdiction.
15. Every authority decision can be explained through its evidence and policy.

## 19. Implementation status

This document establishes a proposed target model.

It does not prove that all domain data models, access policies, guardian
workflows, custody controls, or data lifecycle mechanisms have been
implemented.

Each domain must translate this model into concrete schemas, contracts,
policies, tests, and operational procedures.

## 20. Change control

Changes to authoritative ownership, institutional decision authority,
guardian relationships, safeguarding, financial authority, or cross-domain
data disclosure require documented architecture and security review.

PRODUCT-CONSTITUTION.md remains the authority for the complete OmniEd scope.
