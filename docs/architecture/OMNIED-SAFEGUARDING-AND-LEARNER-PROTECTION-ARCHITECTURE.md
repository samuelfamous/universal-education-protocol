# OmniEd Safeguarding and Learner Protection Architecture

**Document ID:** OMNIED-ARCH-020
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Proposed architecture baseline; not formally approved
**Owner:** OmniEd safeguarding and learner protection architecture
**Approver:** OmniEd safeguarding governance authority; not yet assigned
**Authority scope:** OmniEd safeguarding and learner protection domains operating under UEP

---

## 1. Purpose

This document defines the safeguarding and learner protection architecture for OmniEd.

It establishes the technical and operational requirements for protecting learners, particularly children and other individuals requiring additional protection, across:

- Physical classrooms.
- School premises.
- Supervised activities.
- School transportation.
- Field trips.
- Extracurricular activities.
- Remote learning.
- Digital communications.
- Learner collection and release.
- Emergency situations.
- Institutional safeguarding workflows.

Safeguarding MUST be treated as a foundational operational responsibility.

It MUST NOT be reduced to a notification feature, attendance record, incident form or optional software module.

## 2. Scope

This architecture governs:

1. Safeguarding authority and accountability.
2. Classroom Safeguarding Terminal requirements.
3. Room-level safeguarding coverage.
4. Learner supervision.
5. Pickup and handover.
6. Authorized collection.
7. Persistent visual alerts.
8. Device enrollment and health.
9. Offline safeguarding.
10. Outage and degraded operation.
11. Safeguarding incident reporting.
12. Escalation and emergency response.
13. Staff and visitor accountability.
14. Remote and digital safeguarding.
15. Evidence, audit and privacy.
16. Safeguarding monitoring and verification.

It operates under the UEP Constitution, UEP Safeguarding Architecture and the applicable safeguarding decisions.

## 3. Foundational safeguarding principles

### 3.1 Learner safety takes precedence

When safeguarding requirements conflict with convenience, throughput, ordinary workflow automation or institutional configuration, the applicable safeguarding requirement MUST prevail.

### 3.2 Safeguarding is continuous

Safeguarding applies throughout the learner's institutional journey, not only at arrival and dismissal.

### 3.3 Physical and digital safeguards complement one another

Digital notifications MUST NOT replace required physical safeguards, supervision or human accountability.

### 3.4 Responsibility must be explicit

Every safeguarding-sensitive operation MUST identify the responsible institution, authorized actors, applicable authority and evidence of completion.

### 3.5 Acknowledgement is not completion

A notification being sent, delivered, opened or acknowledged MUST NOT be interpreted as proof that the required physical safeguarding action occurred.

### 3.6 Automation must not invent safety

An automated workflow MUST NOT infer that a learner is safe merely because a timer expired, a device reconnected, a staff member acknowledged an alert or an external system returned success.

## 4. Safeguarding authority and governance

Each institution MUST identify its accountable safeguarding authority.

The institution MUST define:

- Safeguarding leadership.
- Designated safeguarding personnel.
- Emergency escalation authority.
- Authorized classroom and activity supervisors.
- Authorized pickup and release authorities.
- Incident investigation responsibility.
- Device and room coverage responsibility.
- Required external reporting authority where applicable.

Technical administrators MUST NOT automatically receive safeguarding decision authority.

A tenant administrator MUST NOT automatically gain access to all safeguarding case records.

A platform operator MUST NOT become the accountable safeguarding authority merely by hosting the system.

## 5. Safeguarding domain boundaries

Safeguarding MUST integrate with other OmniEd domains without surrendering its authority.

| Domain | Safeguarding relationship |
|---|---|
| People and identity | Identifies learners, guardians and authorized participants |
| Institutional governance | Establishes institutional authority and accountability |
| Attendance | Supplies attendance evidence, not proof of safe handover |
| Notification | Communicates alerts, not proof of physical completion |
| Workflow | Coordinates safeguarding processes without owning safeguarding decisions |
| Finance | Must not override safeguarding restrictions |
| Learning | Provides instructional context, not automatic supervision proof |
| Security operations | Supports technical incident detection and response |
| Data governance | Protects safeguarding records and retention |
| Reporting | Provides controlled safeguarding oversight and metrics |

No ordinary domain configuration may weaken mandatory safeguarding requirements.

## 6. Classroom Safeguarding Terminal requirement

A dedicated Classroom Safeguarding Terminal (CST) MUST be provided for every classroom or supervised activity room within the mandatory safeguarding scope defined by UEP.

The CST is a dedicated room-level safeguarding function.

It is not merely:

- A teacher's personal mobile phone.
- An optional application.
- A generic classroom display.
- A cloud notification service.
- An ordinary attendance scanner.
- A remote dashboard without room-level operation.

The implementation MUST provide the mandatory safeguarding capabilities defined by the UEP Safeguarding Architecture and UEP-ADR-003.

Any alternative implementation MUST be assessed against the exact mandatory dedicated-room coverage and capability requirements. An institution MUST NOT unilaterally declare an ordinary device or application an equivalent.

## 7. CST responsibilities

The CST MUST support the applicable room-level safeguarding functions, including:

- Room identification.
- Institutional binding.
- Device identity.
- Enrollment and authorization.
- Health monitoring.
- Persistent visual alerting.
- Pickup and handover workflow visibility.
- Offline operation under an approved profile.
- Local evidence capture.
- Escalation.
- Recovery and synchronization.

The CST MUST have an identifiable institutional owner and an accountable operational maintainer.

The platform MUST be able to determine which rooms are covered, which terminals are active and which rooms have degraded or missing safeguarding coverage.

## 8. Room and terminal enrollment

Every CST MUST be enrolled through an authorized institutional process.

Enrollment MUST establish:

- Terminal identity.
- Institution identity.
- Tenant context.
- Room identity.
- Device credential.
- Enrollment authority.
- Enrollment time.
- Approved software and configuration profile.
- Current lifecycle status.
- Applicable safeguarding policy version.

A terminal MUST NOT become an authorized safeguarding device merely because it connects to a network or receives a configuration file.

Room reassignment MUST require authorized action and preserve historical evidence.

A device MUST NOT silently move between institutions or rooms.

## 9. CST lifecycle and health states

The architecture SHOULD support the following device states:

- Pending enrollment.
- Operational.
- Degraded.
- Disconnected.
- Maintenance.
- Restricted.
- Suspended.
- Revoked.
- Retired.
- Compromised.

State transitions MUST be authorized and auditable.

The platform MUST distinguish:

- Last known healthy state.
- Current observed state.
- Last successful communication.
- Policy freshness.
- Credential validity.
- Local alert capability.
- Synchronization status.

Absence of a failure message MUST NOT be interpreted as proof of operational health.

## 10. Persistent visual safeguarding alerts

The CST MUST support persistent physical visual alerting for applicable safeguarding events.

The alert MUST remain visible until the required authorized acknowledgement and resolution conditions have been met.

Where the approved CST profile specifies LED indication, the required LED behavior MUST be implemented.

The alert MUST NOT disappear solely because:

- A notification was dispatched.
- A notification provider accepted the message.
- A staff member opened a dashboard.
- A timer expired.
- The device restarted.
- Network connectivity was restored.
- A background process completed.
- A user dismissed an unrelated message.

Alert presentation MUST distinguish severity and operational meaning.

The physical alert MUST remain meaningful when central connectivity is unavailable.

## 11. Alert lifecycle

Safeguarding alerts SHOULD support explicit states such as:

1. Created.
2. Locally displayed.
3. Dispatched to responsible parties.
4. Delivered where delivery evidence exists.
5. Acknowledged by an authorized actor.
6. Action in progress.
7. Resolved by an authorized process.
8. Escalated.
9. Closed with recorded evidence.

The system MUST preserve the difference between these states.

Acknowledgement MUST NOT automatically resolve an alert.

An alert MUST NOT be closed merely because the person responsible for responding has viewed it.

Resolution MUST identify the responsible actor, action, time and applicable evidence.

## 12. Learner pickup and handover architecture

Learner pickup and release MUST be represented as a governed safeguarding process.

The platform MUST distinguish the following states:

- Scheduled.
- Present.
- Identity verification in progress.
- Authorization verification in progress.
- Authorized.
- Accepted.
- Transfer in progress.
- Transferred.
- Cancelled.
- Rejected.
- Exception.
- Escalated.

Not every implementation must expose every state in its user interface, but the underlying lifecycle MUST preserve the necessary distinctions.

### 12.1 Scheduled is not present

A scheduled collection MUST NOT be treated as evidence that the collecting person has arrived.

### 12.2 Present is not authorized

A person physically present MUST NOT automatically be considered authorized to collect a learner.

### 12.3 Accepted is not transferred

An authorized receiving person accepting responsibility MUST remain distinct from the final confirmed transfer.

### 12.4 Acknowledgement is not handover

An alert acknowledgement, parent notification or staff confirmation MUST NOT independently establish that the learner has been physically transferred.

## 13. Handover evidence

A completed handover MUST preserve evidence appropriate to the approved safeguarding profile.

Evidence SHOULD include:

- Learner identity.
- Institution and room.
- Releasing authorized person.
- Receiving authorized person.
- Identity verification evidence.
- Pickup authorization evidence.
- Applicable policy version.
- Relevant timestamps.
- Device or terminal identity.
- Handover outcome.
- Exception or escalation evidence where applicable.

The system MUST identify the actor responsible for confirming the transfer.

A handover MUST NOT be marked transferred merely because the workflow reached a time limit.

## 14. Unauthorized pickup and exceptions

Where pickup authority cannot be established, the system MUST NOT automatically release the learner.

The workflow MUST provide an institutionally approved exception process.

The process SHOULD identify:

- Reason for exception.
- Responsible safeguarding authority.
- Verification performed.
- Decision authority.
- Additional required approvals.
- Evidence.
- Outcome.
- Review requirements.

An emergency exception MUST NOT become a general-purpose bypass.

The institution MUST define the applicable legal and safeguarding requirements for exceptional release.

## 15. Offline safeguarding operation

Safeguarding MUST remain operational during network interruption.

The CST MUST support its approved local safeguarding capabilities without requiring continuous cloud connectivity.

An offline profile MUST define:

- Permitted actions.
- Prohibited actions.
- Authorized actors.
- Learner and room scope.
- Local authorization evidence.
- Credential requirements.
- Grant validity.
- Time uncertainty limits.
- Revocation handling.
- Local evidence retention.
- Reconnection reconciliation.
- Escalation behavior.

A previously authenticated user MUST NOT automatically retain unrestricted offline authority.

A device credential MUST NOT independently establish human authorization.

An offline action MUST retain its provenance and must be validated when authoritative reconciliation becomes possible.

High-impact release decisions MUST follow the applicable approved high-assurance offline profile or the institution's authorized physical fallback procedure.

## 16. Network, power and infrastructure outages

An outage MUST NOT silently disable safeguarding responsibilities.

The institution MUST define operational fallback procedures for:

- Internet outage.
- Central platform outage.
- Identity provider outage.
- Device failure.
- Power interruption.
- Terminal compromise.
- Network segmentation.
- Data synchronization failure.

The CST MUST expose its relevant degraded state locally.

The institution MUST provide an alternative safeguarding procedure that preserves:

- Learner identification.
- Authorized releasing and receiving persons.
- Responsibility transfer evidence.
- Alert visibility.
- Escalation.
- Subsequent reconciliation.

A fallback procedure MUST NOT become an uncontrolled release mechanism.

## 17. Room coverage and monitoring

OmniEd MUST maintain a room-level safeguarding coverage inventory.

The inventory MUST identify:

- Institution.
- Campus.
- Room.
- Room type.
- Safeguarding applicability.
- Assigned CST.
- Terminal enrollment state.
- Health state.
- Last verified status.
- Approved exceptions, if any.
- Responsible institutional owner.

The platform MUST detect:

- Missing terminal coverage.
- Duplicate room assignment.
- Unauthorized reassignment.
- Stale device health.
- Revoked device credentials.
- Unsupported software versions.
- Missing safeguarding configuration.
- Unresolved critical alerts.

An institution MUST NOT report full safeguarding coverage when an in-scope room has no operational approved terminal or authorized equivalent.

## 18. Staff and visitor safeguarding

The architecture SHOULD support controlled evidence for:

- Staff assignment.
- Substitute staff.
- Temporary supervisors.
- Contractors.
- Volunteers.
- Visitors.
- External service providers.
- Authorized activity leaders.

A staff account MUST NOT automatically establish current authorization to supervise every learner or room.

Temporary assignments MUST have explicit scope and effective periods.

Visitor presence MUST be distinguishable from authorized learner supervision.

## 19. Safeguarding incidents and concerns

OmniEd SHOULD provide secure workflows for recording safeguarding concerns and incidents.

A record SHOULD identify:

- Incident or concern ID.
- Reporting actor.
- Affected learner or participants.
- Institution.
- Relevant event time.
- Reporting time.
- Description.
- Evidence references.
- Classification.
- Assigned safeguarding authority.
- Current status.
- Escalation history.
- Resolution or referral evidence.

The platform MUST distinguish a reported concern from a verified finding.

A report MUST NOT automatically establish guilt, misconduct or a final institutional conclusion.

## 20. Incident lifecycle and escalation

Safeguarding case workflows SHOULD support:

- Reported.
- Received.
- Triage.
- Assigned.
- Under review.
- Immediate action required.
- Referred.
- Escalated.
- Resolved.
- Closed.
- Reopened.

Institutions MUST define escalation conditions and responsible authorities.

Critical incidents MUST support immediate escalation through the approved channels.

The platform MUST preserve unresolved incidents and failed escalation attempts.

An automated workflow MUST NOT close an incident merely because an escalation message was sent.

## 21. Digital and remote safeguarding

Safeguarding applies to digital learning and communication.

OmniEd SHOULD support controls for:

- Learner-to-staff communication.
- Learner-to-learner communication.
- Group collaboration.
- Remote instruction.
- Digital content.
- External learning services.
- Online activities.
- Reporting and blocking.
- Authorized supervision.

Controls MUST be age-appropriate and jurisdiction-aware.

The platform MUST NOT assume that a video session, online status or virtual classroom presence proves effective supervision.

Private communication and sensitive safeguarding reports MUST have distinct authorization and audit controls.

## 22. Safeguarding notifications and communication

Notifications MUST be treated as supporting evidence and communication channels, not the safeguarding authority itself.

The platform SHOULD support multiple approved channels, including:

- CST visual alerts.
- Authorized staff dashboards.
- Institutional messaging.
- Parent or guardian communication.
- Approved emergency escalation channels.

A notification provider response MUST NOT establish that a human received or acted on the message.

Critical unacknowledged alerts MUST follow defined escalation procedures.

The physical room-level alert requirement MUST NOT be replaced by a mobile push notification.

## 23. Authorization and separation of duties

Safeguarding actions MUST be authorized using applicable UEP policy evaluation.

Authorization SHOULD consider:

- Actor identity.
- Institutional membership.
- Role.
- Learner relationship.
- Room assignment.
- Delegated authority.
- Action.
- Purpose.
- Time.
- Policy version.
- Device and context evidence.

No single role MUST automatically grant every safeguarding permission.

Where the applicable policy requires independent approval, the initiating actor MUST NOT approve their own action.

Break-glass access MUST be narrowly scoped, justified, time-limited and reviewed.

## 24. Privacy and safeguarding information protection

Safeguarding records MUST receive strong privacy protection.

The platform MUST apply:

- Data minimization.
- Sensitive classification.
- Purpose limitation.
- Need-to-know access.
- Restricted search and discovery.
- Controlled export.
- Retention schedules.
- Legal holds.
- Secure evidence handling.
- Auditable access.

Safeguarding information MUST NOT automatically be visible to every teacher, parent, administrator or tenant operator.

A person requesting access to their own information MUST be subject to applicable safeguarding restrictions and legal requirements.

## 25. Evidence integrity and audit

Safeguarding evidence MUST preserve:

- Event identity.
- Actor identity.
- Device identity.
- Institution and room.
- Relevant timestamps.
- Source.
- Authorization evidence.
- Policy version.
- Outcome.
- Corrections and supersession.
- Synchronization status.

The system MUST distinguish event occurrence time from recording and receiving time.

A cryptographic signature MUST NOT independently prove that an action was authorized or that a physical handover occurred.

Corrections MUST preserve historical evidence.

## 26. Reliability and recovery

Safeguarding services MUST have risk-appropriate reliability and recovery objectives.

Recovery MUST preserve:

- Room coverage assignments.
- CST enrollment and credentials.
- Unresolved alerts.
- Handover state.
- Offline evidence.
- Incident history.
- Escalation history.
- Authorization and policy evidence.

Recovery MUST NOT silently close alerts or complete handovers.

An indeterminate handover MUST require reconciliation.

The institution MUST validate safeguarding operation after restoration before declaring normal service.

## 27. Device security and supply-chain integrity

CST devices MUST be protected against:

- Unauthorized enrollment.
- Credential cloning.
- Tampering.
- Unapproved software.
- Malicious configuration.
- Unauthorized reassignment.
- Physical removal.
- Credential compromise.
- Replay attacks.
- Unauthorized remote access.

The platform SHOULD require approved software and configuration integrity evidence.

Device replacement MUST include revocation of the old device credential and controlled enrollment of the replacement.

A compromised terminal MUST be restricted or revoked according to the approved safeguarding response.

## 28. Safeguarding monitoring and institutional oversight

OmniEd SHOULD provide authorized safeguarding oversight reports for:

- Room coverage.
- Device health.
- Outstanding alerts.
- Handover exceptions.
- Failed authorization attempts.
- Unresolved incidents.
- Escalation delays.
- Offline operation.
- Recovery and reconciliation.
- Policy compliance.

Reports MUST distinguish observed facts from derived indicators.

Monitoring MUST NOT expose sensitive case details to users who lack the required authority.

## 29. AI and automated safeguarding assistance

AI MAY assist with:

- Categorizing reports.
- Routing concerns.
- Detecting operational anomalies.
- Identifying missing evidence.
- Summarizing authorized case material.
- Highlighting overdue actions.

AI MUST NOT independently:

- Determine that a learner is safe.
- Authorize learner release.
- Close a safeguarding incident.
- Establish guilt.
- Replace a designated safeguarding authority.
- Override a mandatory CST alert.
- Weaken institutional safeguarding policy.

High-impact safeguarding decisions MUST remain with appropriately authorized human decision-makers.

AI processing MUST comply with UEP-ADR-017 and applicable privacy requirements.

## 30. Verification and conformance

The implementation MUST demonstrate at least the following scenarios:

1. Every in-scope classroom has an enrolled approved CST or an explicitly governed equivalent permitted by the controlling UEP requirement.
2. A generic staff mobile phone cannot silently replace mandatory room-level safeguarding coverage.
3. A CST cannot be assigned to another room without authorized evidence.
4. A revoked CST credential is rejected.
5. A degraded CST is visibly distinguishable from an operational CST.
6. A critical visual alert remains visible until authorized resolution.
7. A network outage does not automatically clear a physical alert.
8. A notification acknowledgement does not complete a handover.
9. A scheduled pickup does not establish physical presence.
10. Physical presence does not establish pickup authorization.
11. An unauthorized adult cannot collect a learner through the ordinary workflow.
12. An expired authorization grant cannot be used indefinitely offline.
13. Offline safeguarding evidence retains device and actor provenance.
14. Reconnection does not silently overwrite conflicting handover evidence.
15. An indeterminate handover is not treated as completed.
16. A missing terminal creates a coverage exception.
17. An institution cannot disable mandatory safeguarding through ordinary configuration.
18. A tenant administrator cannot automatically read all safeguarding cases.
19. A teacher cannot access unrelated sensitive safeguarding records without authority.
20. A safeguarding concern is distinguishable from a verified finding.
21. An automated escalation does not automatically close an incident.
22. AI cannot independently authorize learner release.
23. Backup restoration does not erase unresolved alerts.
24. Device replacement preserves the old device's revocation history.
25. Recovery procedures verify room-level operation before normal status is restored.

Conformance MUST include physical operational testing, not only API or database tests.

## 31. Alternatives considered

### 31.1 Treat safeguarding as an optional application module

Rejected because safeguarding is a foundational operational responsibility.

### 31.2 Replace dedicated room terminals with staff mobile phones

Rejected because personal devices do not guarantee persistent room-level availability, enrollment, alert visibility or operational accountability.

### 31.3 Use cloud notifications as the only alert mechanism

Rejected because cloud notifications cannot guarantee room-level physical visibility during network or infrastructure failure.

### 31.4 Treat acknowledgement as completed handover

Rejected because acknowledgement does not prove physical transfer of responsibility.

### 31.5 Allow institutions to disable mandatory safeguards

Rejected because local configuration cannot weaken constitutional and mandatory safeguarding requirements.

## 32. Consequences

### Positive consequences

- Explicit room-level safeguarding accountability.
- Better pickup and handover integrity.
- Persistent physical alerting.
- Defined offline operation.
- Clear escalation.
- Better device accountability.
- Stronger evidence integrity.
- Reduced ambiguity between notifications and completed actions.
- Better institutional oversight.

### Costs and trade-offs

- Dedicated hardware and deployment costs.
- Device enrollment and maintenance.
- Operational training.
- Physical coverage verification.
- Offline policy complexity.
- Incident governance.
- Additional security and privacy controls.
- Regular resilience and recovery testing.

These costs reflect the operational seriousness of learner protection.

## 33. Open questions requiring governance

1. What exact CST hardware and capability profile is required?
2. Which physical visual and LED behaviors are mandatory?
3. What device heartbeat and stale-health thresholds should apply?
4. Which room categories are within mandatory safeguarding scope?
5. Which alternative terminal designs, if any, may satisfy the UEP mandatory dedicated-room requirement?
6. What offline release and handover profiles are permissible?
7. What are the approved physical fallback procedures for power and device failures?
8. Which escalation time profiles apply to different alert classes?
9. What device tamper and replacement procedures are required?
10. Which safeguarding incident categories and retention schedules apply across jurisdictions?
11. What external reporting integrations are required?
12. What physical testing evidence is necessary for CST conformance?

These questions MUST be resolved through the designated governance authority. They MUST NOT be answered through ordinary tenant configuration.

## 34. Dependencies and related architecture

### UEP dependencies

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Reliability and Resilience Architecture.
- UEP Safeguarding Architecture.
- UEP Threat Model and Security Risk Register.
- UEP Conformance and Verification Specification.
- UEP-ADR-003 — Mandatory Classroom Safeguarding Terminal Coverage.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-008 — Cryptographic Key and Device Credential Lifecycle.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-011 — Classroom Safeguarding Terminal Enrollment and Health Contract.
- UEP-ADR-015 — Reliability SLO, RPO and RTO Profiles.
- UEP-ADR-017 — AI Model Governance and Evaluation Profile.
- UEP-ADR-018 — Production Deployment Topology and Trust Boundaries.

### OmniEd dependencies

- OmniEd Institutional Governance and Organization Architecture.
- OmniEd People, Admissions, Enrollment and Attendance Architecture.
- OmniEd Data Architecture and Information Governance.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Notification and Communication Architecture.
- OmniEd API and Integration Architecture.
- OmniEd Security Operations and Incident Response Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Reporting, Analytics and Institutional Intelligence Architecture.

## 35. Approval and change control

This document is proposed for architecture review.

It is not formally approved.

Approval requires:

- UEP constitutional consistency review.
- Safeguarding authority review.
- Physical CST capability review.
- Offline safeguarding review.
- Device security review.
- Privacy and data protection review.
- Jurisdictional review.
- Reliability and recovery review.
- Conformance and physical verification review.
- Formal approval by the designated governance authority.
- Recorded approval evidence.
- Version and change history.

No implementation may claim formal safeguarding conformance solely because it follows this draft.

## 36. Final architectural rule

**OmniEd MUST treat safeguarding as a continuous, accountable and independently verifiable operational responsibility.**

Every in-scope room MUST have the required dedicated room-level safeguarding capability. Critical physical alerts MUST remain visible until properly resolved. Pickup authorization MUST be independently verified. Acknowledgement MUST NOT be mistaken for transfer. Offline operation MUST preserve safeguards, authority and evidence.

No ordinary application setting, institutional preference, infrastructure outage, AI recommendation or convenience-driven workflow may weaken mandatory learner protection.