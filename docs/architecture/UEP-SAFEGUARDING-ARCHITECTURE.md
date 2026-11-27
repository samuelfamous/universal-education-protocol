# UEP Safeguarding Architecture

**Document ID:** UEP-SAFE-001
**Document type:** Core domain architecture specification
**Version:** 0.2.0 — Mandatory terminal and institutional ownership revision
**Status:** Proposed for architecture review
**Protocol:** Universal Education Protocol (UEP)
**Implementation status:** Technology-independent; no implementation authorized by this document alone
**Supersedes:** Version 0.1.0

---

## 1. Purpose

This document defines the Universal Education Protocol (UEP) safeguarding architecture.

UEP safeguarding establishes technology-independent contracts for:

- Assigning and transferring responsibility.
- Verifying the authority and eligibility of responsible parties.
- Managing supervised activities and institutional movement.
- Recording physical and operational handovers.
- Supporting safeguarding incidents and investigations.
- Preserving evidence, provenance and accountability.
- Operating safely during network outages.
- Coordinating responsibilities across teams, institutions and service providers.
- Supporting mandatory classroom and supervised-activity safeguarding terminals.

The objective is to ensure that institutional responsibility is explicit, verifiable, continuous where required, and reconstructable from trustworthy evidence.

UEP safeguarding is not merely an attendance, location-tracking, visitor-management or child-pickup feature.

It is an institutional responsibility and accountability protocol.

## 2. Architectural principles

The following principles govern all compliant implementations.

### 2.1 Responsibility is not location

A person's physical location does not automatically establish who is responsible for them.

Movement, attendance, presence, assignment, acceptance and handover are separate facts.

### 2.2 Assignment is not acceptance

An institution may assign responsibility to a person or team. That assignment does not prove that the receiving party has accepted it.

### 2.3 Acceptance is not necessarily completed transfer

The protocol must distinguish acceptance from physical handover and from the final transfer of responsibility.

The exact transfer point must be defined by the applicable transfer contract.

### 2.4 Responsibility must remain accountable

Every safeguarding decision requiring accountability must have an identifiable authorized authority.

Team responsibility is supported, but team membership must not eliminate individual accountability.

### 2.5 Evidence is not automatically truth

A signed, authenticated or successfully synchronized record is evidence. It does not automatically prove that an action was authorized, factually correct or legally valid.

### 2.6 History must not be silently rewritten

Corrections, reversals, disputes and decisions must preserve the original evidence and provide attributable subsequent records.

### 2.7 Offline operation must be safe

Network availability must not be the only mechanism protecting people.

Offline operation requires explicit credential validity, revocation freshness, risk-based restrictions, local evidence preservation and later reconciliation.

### 2.8 Mandatory safeguards cannot be weakened by configuration

Institutional customization may strengthen or specialize safeguards. It cannot disable mandatory UEP invariants or violate applicable law.

### 2.9 Adult autonomy must be preserved

Safeguarding applies across institutional populations, but adult students and other adults must not automatically be subjected to child-style supervision, parental authorization or collection procedures.

### 2.10 Technology does not replace human safeguarding

A protocol cannot guarantee physical safety by itself. Staff training, emergency response, physical procedures, institutional governance and legally required reporting remain necessary.

### 2.11 Mandatory room-level safeguarding terminal coverage

Every classroom and supervised activity room in which students are present must have a dedicated, trusted Classroom Safeguarding Terminal (CST).

The terminal is a mandatory operational safeguarding control, not an optional application feature or institution-selected convenience.

A terminal outage does not remove the requirement. It activates the approved fallback procedure and requires the institution to address the device failure.

## 3. Scope and domain boundaries

### 3.1 Covered populations

UEP safeguarding supports population-specific policies for:

- Children and minors.
- Adult students.
- Residents in institutional facilities.
- People receiving supervised care.
- Participants in institutional activities.
- Other populations subject to institutional safeguarding obligations.

### 3.2 Context-sensitive application

Applicable safeguards must consider:

- Age.
- Legal capacity.
- Jurisdiction.
- Applicable law.
- Institutional relationship.
- Activity and location.
- Risk classification.
- Consent and legally recognized authority.
- Relevant guardianship, custody or care arrangements.

A parent relationship does not automatically grant collection authority. An adult's family relationship does not automatically override that adult's autonomy.

### 3.3 Included institutional contexts

The architecture can support:

- Schools and childcare.
- Universities and residential education.
- School transport.
- After-school programs.
- Field trips and institutional events.
- Residential and supervised-care facilities.
- Other authorized institutional activities.

### 3.4 External systems

Physical access, parking, visitor management, transport management, identity verification and communication applications may integrate with UEP safeguarding.

They are not automatically authoritative safeguarding authorities.

Examples:

- A building access grant does not grant permission to collect a child.
- A visitor badge does not establish guardianship.
- A transport assignment does not prove a child was handed over.
- A GPS location does not prove identity or authorization.
- A classroom terminal notification does not independently authorize release.

## 4. Canonical domain concepts

The following concepts form the proposed safeguarding domain vocabulary.

| Concept | Meaning |
|---|---|
| Safeguarded Subject | Person whose responsibility or safeguarding arrangement is being managed |
| Institutional Authority | Institution with applicable legal or operational safeguarding duties |
| Safeguarding Responsibility Assignment (SRA) | Explicit assignment of responsibility within a defined scope |
| Responsible Party | Authorized person, team or organizational unit assigned responsibility |
| Accountable Lead | Identifiable authority accountable for a defined safeguarding decision |
| Operational Responsibility | Responsibility for carrying out an assigned activity |
| Immediate Supervision | Responsibility for direct supervision in a particular context |
| Specialized Responsibility | Responsibility for a specific safeguarding function |
| Responsibility Transfer | Controlled change from one responsibility arrangement to another |
| Acceptance | Evidence that an authorized receiving party has accepted an assignment or transfer |
| Handover | Defined exchange of responsibility and, where applicable, physical custody or control |
| Safeguarding Event | Record of an institutional safeguarding action or occurrence |
| Safeguarding Incident | Case requiring review, investigation, intervention or formal resolution |
| Evidence Record | Information supporting a claim, decision or event |
| Policy Version | Identifiable version of the rules governing a decision |
| Offline Credential | Bounded credential used when online verification is unavailable |
| Classroom Safeguarding Terminal (CST) | Dedicated, trusted room-bound device supporting safeguarding notifications and staff actions |
| Daily Identity Credential (DIC) | Time-bounded identity credential used to identify a subject without independently granting authority |
| Record Owner Institution | Institution accountable for maintaining an authoritative institutional record |
| Institutional Responsibility Assignment | Explicit allocation of responsibility to an institution or authorized party for a defined scope |

These concepts must remain distinct even when an implementation stores related information in the same database or service.

## 5. Safeguarding Responsibility Assignment

### 5.1 Definition

A Safeguarding Responsibility Assignment (SRA) is a formal, scoped institutional arrangement identifying who is expected and authorized to carry a defined responsibility for a subject.

An SRA is a general UEP domain concept, not a child-only object.

### 5.2 Required conceptual attributes

An SRA must represent, directly or through authoritative references:

- Unique assignment identifier.
- Subject identifier.
- Accountable institution.
- Responsible person, team or organizational unit.
- Responsibility type.
- Scope of responsibility.
- Relevant activity or context.
- Applicable location or operational boundary, when relevant.
- Validity period.
- Authorization basis.
- Required qualifications or eligibility.
- Acceptance requirement and acceptance evidence.
- Applicable policy version.
- Creation actor and timestamp.
- Relevant event and evidence references.
- Current lifecycle state.
- Suspension, dispute, transfer or completion history.

### 5.3 Scope

An SRA may be scoped by:

- Individual subject.
- Group of subjects.
- Activity.
- Institution.
- Team.
- Location or zone.
- Time interval.
- Responsibility type.
- Defined operational conditions.

Group assignments must preserve the ability to determine which individuals were actually covered.

### 5.4 Multiple assignments

Multiple SRAs may exist simultaneously for one subject when their scopes are distinct and compatible.

For example, an institution may have an accountable authority, a teaching team and an emergency medical responsibility arrangement.

Where two assignments conflict over an exclusive responsibility, UEP must identify and flag the conflict rather than silently choose one.

### 5.5 Assignment does not prove coverage

An assignment alone does not prove:

- That the assigned party accepted it.
- That the party was present.
- That the party remained qualified.
- That the required staffing level was met.
- That the subject was physically handed over.
- That the assignment was completed successfully.

Those facts require their own evidence.

## 6. SRA lifecycle and state model

The following is a proposed lifecycle vocabulary. Implementations must define legal transitions and must not treat these labels as interchangeable.

| State | Meaning |
|---|---|
| Proposed | Assignment has been prepared but not authorized |
| Authorized | Assignment has passed required authorization |
| Assigned | Responsibility has been formally designated |
| Pending Acceptance | Required acceptance has not yet been established |
| Active | Required conditions for active responsibility are satisfied |
| Suspended | Responsibility is temporarily restricted or invalidated |
| Transfer Pending | A transfer process has started but is not complete |
| Disputed | Conflicting evidence or authority prevents a definitive state |
| Completed | Responsibility has ended through a valid completion process |
| Superseded | A subsequent assignment replaces the previous arrangement |
| Rejected | Assignment was not accepted or authorized |
| Expired | A validity condition ended; this does not prove a safe handover |

### 6.1 Lifecycle rules

1. An assignment cannot become active merely because a scheduled start time has arrived.
2. Where acceptance is required, active status requires valid acceptance evidence.
3. An assignment cannot remain active when mandatory eligibility conditions have failed.
4. Suspension must preserve assignment and acceptance history.
5. Expiry does not prove that responsibility was safely transferred.
6. Completion requires the applicable completion conditions.
7. A disputed transfer must not be represented as definitively completed.
8. A replacement assignment must not silently erase the previous assignment.
9. A superseded assignment remains historically available under applicable retention rules.
10. Every state transition must be attributable and auditable.

### 6.2 Lifecycle authority

Only an authorized actor may perform a transition.

The authority must be scoped to the relevant institution, subject, assignment, action and context.

An authenticated account is not sufficient proof of transition authority.

### 6.3 Qualification changes

If a mandatory qualification expires, is revoked or becomes unverifiable:

- Evaluate the affected assignment.
- Suspend or restrict it as required by policy.
- Preserve the original records.
- Notify the appropriate authority.
- Establish qualified alternative coverage.
- Reactivate only after valid verification.

A submitted claim of renewal is not equivalent to verified renewal.

## 7. Responsibility transfer contract

### 7.1 Purpose

A responsibility transfer changes the responsible party, team or institution under a defined, authorized process.

The transfer contract must prevent responsibility gaps, false completion and ambiguous ownership.

### 7.2 Required transfer information

A transfer must identify:

- Transfer identifier.
- Subject or explicitly defined subject group.
- Sending responsibility arrangement.
- Receiving responsibility arrangement.
- Sending and receiving institutions, when applicable.
- Responsible actors.
- Authorization basis.
- Applicable policy versions.
- Required acceptance.
- Required physical handover evidence, when applicable.
- Effective transfer conditions.
- Time and evidence references.
- Transfer status.
- Exceptions or disputes.

### 7.3 Transfer stages

The proposed logical stages are:

1. Initiated.
2. Validated.
3. Authorized.
4. Offered to receiving party.
5. Accepted or rejected.
6. Physical handover, if required.
7. Completion conditions evaluated.
8. Transfer committed.
9. Notifications and downstream records reconciled.

The implementation must define which stages are mandatory for each transfer type.

### 7.4 Transfer invariants

- Assignment is not acceptance.
- Acceptance is not automatically physical handover.
- Physical movement is not automatically responsibility transfer.
- A transfer must be scoped to the subjects actually accepted.
- Partial transfers must be supported where appropriate.
- The sending arrangement must not be silently removed before valid transfer conditions are satisfied.
- The receiving party must be authorized and eligible.
- A failed transfer must not produce a false completed state.
- A transfer must have a unique identifier and idempotent processing.
- A transfer conflict must preserve all original evidence.

### 7.5 Transfer without physical movement

Responsibility may transfer while a subject remains in the same physical location.

For example, a new teacher may take over classroom responsibility while the students remain in the room.

The transfer still requires the defined authorization, acceptance and evidence.

### 7.6 Movement without responsibility transfer

A subject may move to another room while the existing responsible party remains responsible.

Movement alone must not change the SRA.

### 7.7 Inter-institution transfer

A person's identity may continue across institutions, but institutional responsibility does not automatically transfer.

The sending institution preserves its historical records. The receiving institution establishes its own authorized arrangement.

Information sharing must be based on applicable law, legitimate purpose, necessity, access restrictions and an auditable disclosure process.

Enrollment, withdrawal or arrival at a new institution does not independently prove a safeguarding handover.

### 7.8 Partial transfer

If a receiving team accepts 15 of 20 subjects, only those 15 may be transferred under that acceptance.

The remaining five must retain a clearly defined verified responsibility arrangement and trigger escalation where required.

### 7.9 Interrupted transfer

Transfer processing must be recoverable after crashes, retries and network interruptions.

A transfer must use stable identifiers and idempotent processing.

The same transaction must not create duplicate institutional effects.

If evidence conflicts, preserve it and reconcile rather than inventing success or failure.

## 8. Institutional, team and individual accountability

### 8.1 Responsibility levels

UEP supports:

- Accountable institutional authority.
- Operational team responsibility.
- Individual responsible-party assignments.
- Immediate supervision.
- Specialized safeguarding responsibility.

### 8.2 Team responsibility

A team may hold an SRA, but team responsibility does not eliminate individual accountability.

The institution must define:

- Accountable lead.
- Team membership.
- On-duty coverage.
- Individual assignments where required.
- Minimum staffing and qualification conditions.
- Escalation authority.
- Coverage changes.

### 8.3 Staffing changes

When a team member leaves, becomes unavailable or loses eligibility:

- Record the change.
- Evaluate coverage.
- Identify any supervision gap.
- Escalate.
- Require an authorized replacement or approved continuity arrangement.
- Preserve the transition history.

A team remaining listed in a system does not prove that adequate staff are physically available.

### 8.4 Disagreement

A person must be able to raise a safety objection without the system silently deleting or suppressing it.

UEP must preserve the objection and support appropriate escalation.

An accountable lead's coordination authority does not remove mandatory safety constraints or lawful reporting obligations.

## 9. Identity, authorization and eligibility

### 9.1 Separate authentication and authorization

Authentication establishes an identity claim.

Authorization determines whether that identity may perform a specific action.

UEP must not treat successful login, employment, institutional membership or device registration as universal authority.

### 9.2 Authorization dimensions

Authorization may depend on:

- Actor identity.
- Institutional membership.
- Role and permissions.
- Relationship to the subject.
- Assignment scope.
- Subject identity.
- Activity and location.
- Time and validity.
- Purpose.
- Policy version.
- Qualification and eligibility.
- Custody, guardianship or other restrictions.
- Current risk conditions.

Implementations should support role-based, attribute-based and relationship-based authorization.

### 9.3 Qualification and eligibility

Where policy requires a qualification, certification, training status or clearance, the decision must evaluate its validity at the relevant time.

The protocol must support expiry, suspension, revocation, dispute and verification.

### 9.4 Delegation

Delegated authority must be:

- Explicit.
- Scoped.
- Time-bounded.
- Purpose-specific.
- Subject-specific where appropriate.
- Revocable.
- Attributable.
- Auditable.

A parent or guardian relationship alone must not automatically authorize every collection or release action.

### 9.5 Device trust

A registered device is not permanently trustworthy.

Device credentials must support expiry, revocation, rotation and compromise response.

A device signature does not establish that the human operating it was authorized.

## 10. Movement, pickup and physical handover

### 10.1 Distinct events

Implementations must distinguish applicable events such as:

- Arrival.
- Check-in.
- Movement initiated.
- Movement completed.
- Pickup requested.
- Pickup notification delivered.
- Pickup acknowledged.
- Collector identity verified.
- Child or subject prepared.
- Physical handover completed.
- Transport boarding.
- Transport alighting.
- Receiving staff acceptance.
- Trip closure.

A request is not a completed action. A notification sent is not a notification delivered. A delivered notification is not an acknowledged notification.

Acknowledgement, dismissal, preparation, authorization and physical release are separate actions and must not be conflated.

### 10.2 Child pickup

Where child collection controls apply, the workflow must evaluate:

- Child identity.
- Guardian or authorized collector relationship.
- Custody restrictions.
- Current collection authorization.
- Time and purpose scope.
- Collector identity.
- Required staff verification.
- Final physical handover.

A parent app request does not independently authorize release.

A classroom acknowledgement does not complete release.

A collector's name appearing in a record does not prove identity.

### 10.3 Delegated collection

Delegated collection must be child-specific, appropriately time-limited, purpose-specific, revocable and independently verified at the handover point.

Expired or revoked authorization must not be accepted merely because the collector is recognized.

### 10.4 Daily identity credentials

A daily identity credential may help identify a subject.

It must:

- Use an opaque, unpredictable identifier.
- Avoid exposing personal information in plaintext.
- Be scoped to the appropriate institution and context.
- Have defined validity.
- Support revocation.
- Resist replay and guessing.
- Produce attributable scan events.

A QR code, barcode or other identity credential identifies or retrieves a subject record. It does not itself grant pickup, release, access or transfer authority.

### 10.5 Geofencing

GPS and geofencing may provide proximity evidence.

They do not independently establish:

- Human identity.
- Vehicle identity.
- Authorization.
- Physical handover.
- Child boarding or alighting.
- Institutional acceptance.

GPS may be inaccurate or spoofed. It should be corroborated with appropriate evidence.

Continuous tracking must not be assumed as a default requirement.

### 10.6 Classroom Safeguarding Terminal

#### 10.6.1 Mandatory coverage

Every classroom and supervised activity room in which students are present must have its own dedicated, trusted Classroom Safeguarding Terminal (CST).

This is a mandatory UEP safeguarding requirement.

An institution must not treat terminal deployment as optional, defer it to an application preference, or satisfy the requirement merely by making a general-purpose staff phone available.

A room must be registered and associated with its assigned terminal before it is used for ordinary supervised student activity.

Where a temporary room is used for a supervised activity, an approved dedicated terminal must be assigned to that room before the activity begins.

Where a terminal becomes unavailable, the institution must activate its approved manual fallback, record the outage and restore terminal coverage. The fallback is a continuity procedure, not a permanent waiver of the terminal requirement.

#### 10.6.2 Device identity and room binding

Each CST must have:

- A unique device identity.
- Secure institutional enrollment.
- An explicit institution and tenant context.
- A registered room or supervised-zone assignment.
- Authenticated staff interaction.
- Credential expiry and revocation support.
- Secure configuration and update controls.
- Tamper and compromise detection appropriate to the implementation.
- A detectable operational-health state.

A terminal assigned to one room must not silently act as the authoritative terminal for another room.

Temporary reassignment requires an authorized, attributable and auditable process.

A device's presence in a room does not prove that it remains trusted or correctly assigned.

#### 10.6.3 Pickup request notification

When an authorized pickup workflow generates a request for a subject assigned to the room or supervised activity, the CST must receive and display the relevant notification.

The notification must:

- Identify the subject to staff authorized to see that information.
- Identify the request and its current state.
- Distinguish new, acknowledged, escalated and completed states.
- Remain visible until an authorized action or defined terminal state occurs.
- Preserve the underlying request when dismissed or acknowledged.
- Avoid exposing unnecessary personal, custody or sensitive information.
- Produce attributable event evidence for delivery and staff interaction.

A parent or guardian request must not bypass institutional authorization or collection verification.

#### 10.6.4 Physical LED indicator

Every CST must include a physical LED indicator or equivalent dedicated visible hardware indicator.

The indicator must communicate safeguarding state independently of whether a staff member is actively viewing the screen.

The indicator must not rely on color alone. The screen and accessible interaction must provide the corresponding textual or otherwise distinguishable state.

The implementation must define consistent indicator semantics. The following proposed state model is the default reference:

| Indicator state | Meaning |
|---|---|
| Green | Normal operating state; no pending safeguarding alert |
| Blue | New or pending pickup or supervised-movement request |
| Amber | Staff action, verification or acknowledgement required |
| Red | Emergency or critical safeguarding alert |
| White | Maintenance or controlled service state |
| Off | No power, hardware failure or unavailable indicator; must not be interpreted as normal |

The exact hardware implementation may vary, but the mandatory semantic distinctions must remain available and accessible.

An indicator failure must be detectable or identified through the device-health process and must activate the applicable fallback.

#### 10.6.5 Staff acknowledgement and action separation

The CST must support distinct actions for:

1. Receiving or displaying a request.
2. Acknowledging that an authorized staff member has seen the request.
3. Verifying relevant identity and authorization requirements.
4. Recording preparation or movement of the subject.
5. Recording physical handover where applicable.
6. Completing or closing the request after required evidence is present.

Acknowledgement must identify the authenticated staff actor and the time of acknowledgement.

A dismissal or acknowledgement must not:

- Erase the request.
- Authorize collection.
- Establish collector identity.
- Prove physical handover.
- Complete a transfer of responsibility.
- Suppress required escalation.

Only an authorized workflow transition supported by its required evidence may complete the relevant action.

#### 10.6.6 Escalation and persistent alerts

A pickup or movement request that is not acknowledged within the institution's approved response interval must trigger the defined escalation process.

The escalation policy must identify:

- The responsible staff role or person.
- The accountable lead.
- The escalation interval.
- The next escalation authority.
- The event and notification evidence.
- The process for terminal failure or unavailable staff.

A request must not silently disappear because it was ignored, dismissed, lost during synchronization or left on an unavailable device.

Notification sent, delivered, displayed, acknowledged and acted upon must remain distinguishable.

#### 10.6.7 Offline operation

A CST must support the approved offline safeguarding workflow.

At minimum:

- Pending requests must be preserved locally.
- Locally recorded staff actions must have stable event identifiers.
- Events must retain device identity and relevant timestamps.
- Cached authorization must be subject to explicit validity and revocation-freshness rules.
- High-risk actions must be held or escalated when sufficient authorization confidence is unavailable.
- Reconnection must trigger idempotent synchronization and reconciliation.
- Conflicting evidence must be preserved and resolved through the applicable safeguarding process.

Offline mode must not silently convert an unverified request into an authorized release.

#### 10.6.8 Health, outage and recovery

The institution must be able to detect and respond to:

- Power loss.
- Device shutdown.
- Connectivity loss.
- Failed synchronization.
- Hardware or LED failure.
- Tampering.
- Device theft.
- Credential revocation.
- Compromise or suspected compromise.
- Failed software update or invalid configuration.

The terminal must not present an unavailable or compromised state as healthy.

When the terminal is unavailable, the institution must:

- Activate the approved manual safeguarding procedure.
- Identify the staff member responsible for continuity.
- Preserve required pickup and movement records through the approved fallback.
- Escalate unresolved requests.
- Record the outage and its duration.
- Reconcile manual records after recovery.
- Restore and verify trusted terminal operation.

A replacement device must undergo authorized enrollment and room binding before it resumes authoritative operation.

#### 10.6.9 Privacy and accessibility

The terminal must display only the information necessary for the authorized staff member's safeguarding task.

Sensitive information must not be exposed to visitors, unauthorized students, unrelated staff or other people who can view the screen.

Implementations must consider screen positioning, authentication, session locking, access logging and appropriate physical privacy.

The notification and indicator system must support accessibility and must not communicate critical states through color alone.

#### 10.6.10 Transport and supervised movement integration

The CST must support relevant pickup and movement notifications for subjects assigned to the classroom or supervised activity.

Where transport workflows require classroom or activity-room coordination, the terminal must be able to receive the relevant authorized notification, such as a scheduled transport pickup, approved driver or vehicle change, or a movement request.

The CST notification does not replace transport verification.

Driver identity, vehicle identity, route, stop, manifest, subject identity, boarding, alighting and final handover remain separate facts with their own authorization and evidence requirements.

### 10.7 Transport

Transport workflows must verify the applicable:

- Trip.
- Driver.
- Vehicle.
- Route.
- Stop.
- Manifest.
- Subject.
- Boarding and alighting evidence.
- Receiving party.
- Final handover.

A driver assignment does not prove that a driver or vehicle is correct at the pickup point.

A driver reporting that a subject was dropped off does not prove that receiving staff accepted responsibility.

A trip must not close as successfully delivered while a subject remains unaccounted for or a required handover remains unresolved.

A transport manifest must reconcile each subject individually. A general indication that a vehicle or group has arrived does not establish that every assigned subject boarded or alighted.

## 11. Emergency authority and exceptions

### 11.1 Emergency pathway

UEP must support predefined emergency procedures that permit necessary immediate protective action when ordinary approval channels are unavailable.

Emergency authority must be:

- Defined by policy.
- Limited to necessary actions.
- Scoped to the emergency.
- Time-bounded where practicable.
- Attributable to the actor.
- Recorded with the reason and circumstances.
- Subject to retrospective review.

### 11.2 Emergency authority is not unlimited

Invoking an emergency procedure does not automatically establish that its use was justified.

UEP must preserve the action and evidence and support independent review.

### 11.3 Break-glass access

Emergency access to information or functions must have:

- A defined purpose.
- Minimum necessary scope.
- Actor identity.
- Reason.
- Time.
- Evidence.
- Notification and review requirements where applicable.

### 11.4 Conflicts of interest

A person must not be the sole independent reviewer of an incident in which they participated.

If no qualified independent reviewer is available, the case must remain open and be escalated to an authorized external or higher-level authority.

The lack of an internal reviewer does not justify self-approval.

## 12. Safeguarding incidents and investigations

### 12.1 Incident ownership

An incident's reporter does not automatically own the authoritative institutional incident.

The institution with the applicable safeguarding duty must establish authoritative incident ownership, while preserving the evidence and responsibilities of contractors, witnesses and other participants.

### 12.2 Multi-institution incidents

UEP must support linked incidents or a coordinated incident framework where multiple institutions have legitimate duties.

The framework must preserve:

- Institutional ownership.
- Separate legal responsibilities.
- Scoped access.
- Evidence provenance.
- Coordinated investigation.
- Independent decisions.
- Disclosure history.

One institution must not automatically gain unrestricted control over another institution's records.

### 12.3 Incident lifecycle

A proposed incident lifecycle includes:

- Reported.
- Acknowledged.
- Triage.
- Under Investigation.
- Evidence Pending.
- Disputed.
- Escalated.
- Resolved.
- Closed.

Implementations must define permitted transitions and reopening conditions.

### 12.4 Inconclusive evidence

If evidence is inconclusive, the incident or transfer must remain appropriately unresolved.

The system must not invent certainty to satisfy reporting or administrative targets.

### 12.5 False closure

If an incident is incorrectly marked closed:

- Preserve the original closure event.
- Create a correction or reopening event.
- Restore the appropriate unresolved state.
- Notify affected recipients as required.
- Record delivery and acknowledgement separately.

### 12.6 Independent review

Reviewers must be authorized, sufficiently independent and free of relevant conflicts of interest.

Review outcomes must identify the reviewer, evidence considered, decision and rationale.

## 13. Evidence, provenance and audit

### 13.1 Event evidence

A safeguarding event should identify, as applicable:

- Unique event identifier.
- Tenant identifier or verified tenant context.
- Record-owning institution identifier.
- Originating institution identifier, where applicable.
- Actor institution context, where applicable.
- Target record-owning institution, where applicable.
- Subject.
- Actor.
- Responsible party.
- Source device or application.
- Event type.
- Occurrence time.
- Recording time.
- Server receipt time.
- Schema version.
- Policy version.
- Related event and transaction identifiers.
- Evidence references.
- Authorization context.
- Validation and decision status.

Implementations must preserve the distinction between the tenant security boundary, the record-owning institution, the data custodian or processor, participating institutions, accountable institutions and authorized actors.

A tenant may contain multiple independent institutions. Membership in one institution must not grant authority across another institution merely because both share a tenant.

Every authoritative institutional safeguarding record must have an identifiable owning institution or an explicitly defined platform/system scope.

### 13.2 Institutional ownership and custody

Record ownership, data custody, access and responsibility are separate concepts.

- The **record-owning institution** maintains the authoritative institutional record and remains accountable for its institutional recordkeeping obligations.
- The **tenant** provides a security and data-isolation boundary.
- The **data custodian or processor** stores or processes information under an authorized arrangement.
- A **participating institution** may contribute evidence or information within its authority.
- The **accountable institution** holds responsibility for a specific institutional decision.
- An **authorized actor** may perform a defined action within an approved scope.

One organization may occupy multiple roles, but those roles are not interchangeable.

Moving a record between databases, cloud providers, processors or infrastructure does not itself transfer institutional accountability or record ownership.

Institutional responsibility changes require an explicit, authorized transition. Historical records must remain attributable to their original owning institutions.

### 13.3 Time semantics

At minimum, implementations must distinguish:

- `occurred_at`: when the event actually happened or is claimed to have happened.
- `recorded_at`: when the source recorded it.
- `received_at`: when the authoritative system received it.

Server arrival order must not be treated as the definitive chronology of offline events.

### 13.4 Provenance

Evidence must retain sufficient provenance to reconstruct:

- Who or what created it.
- Which tenant and institution it relates to.
- Which institution originated it.
- Which institution owns the target record.
- Which device or system supplied it.
- When it was created and received.
- Whether it was online or offline.
- Which validation and policy decisions were applied.

A receiving institution must not silently rewrite originating institution provenance.

### 13.5 Integrity

Implementations may use cryptographic hashes, signatures, secure device credentials and tamper-evident storage.

These controls have distinct purposes:

- A hash can detect content changes.
- A signature can verify that a key signed particular content.
- A device credential can establish an authenticated device identity.
- Authorization establishes whether an actor was permitted to perform an action.

None of these alone proves that the underlying event was true.

### 13.6 Corrections

Corrections must preserve the original record and create an attributable correction event.

A correction should identify:

- Original event.
- Corrected information.
- Actor.
- Time.
- Reason.
- Authorization.
- Supporting evidence.
- Approval, where required.

### 13.7 Audit separation

Institutional events and system audit records are distinct.

An institutional event records a relevant occurrence or action.

An audit record captures evidence of system activity, including access, changes, approvals, denials, overrides and administrative actions.

Ordinary administrators must not be able to silently rewrite or delete protected audit history.

Audit records must also have an identifiable institutional owner or explicitly defined platform/system scope.

### 13.8 Retention

Append-only history does not mean indefinite retention of personal information.

Retention, deletion, anonymization, legal holds and evidence preservation must comply with applicable law and institutional policy.

## 14. Offline operation and synchronization

### 14.1 Offline-first contract

Implementations must define which operations are permitted offline and under what assurance conditions.

Not every action should automatically be denied offline, and not every cached authorization should automatically be trusted.

### 14.2 Offline authorization

Offline decisions must consider:

- Credential validity.
- Policy version.
- Device trust.
- Authorization scope.
- Revocation freshness.
- Risk level.
- Time since last synchronization.
- Consequences of an incorrect decision.

Where a high-risk authorization cannot be established with sufficient confidence, the operation must be held or escalated through an approved fallback.

### 14.3 Offline event preservation

Offline events must retain:

- Unique event identifiers.
- Source device identity.
- Local timestamps.
- Applicable policy and credential context.
- Evidence provenance.
- Integrity protections.
- Synchronization state.

### 14.4 Idempotency

Repeated transmission of the same event must not create repeated institutional effects.

The same event identifier with identical content is a duplicate submission.

The same event identifier with different content is an integrity conflict and must be quarantined or otherwise handled through an explicit integrity procedure.

### 14.5 Conflict resolution

Conflicts must be resolved using domain-specific rules.

Network arrival order and last-write-wins must not be universal safeguarding conflict-resolution policies.

Attendance, movement, responsibility transfer, pickup, transport and incident decisions may require different resolution rules.

### 14.6 Reconciliation

After connectivity returns:

- Preserve all original records.
- Validate signatures and credentials.
- Check authorization and policy context.
- Detect duplicates and conflicts.
- Reconcile according to domain-specific rules.
- Preserve rejected or quarantined evidence.
- Record the authoritative decision and rationale.

### 14.7 Manual fallback

Institutions must define safe manual procedures for critical workflows.

Depending on context, these may include:

- Numbered paper records.
- Independent identity verification.
- Approved callback procedures.
- Dual staff approval.
- Manual transport manifests.
- Supervisor escalation.
- Manual classroom pickup and movement logs.
- Post-recovery reconciliation.

Manual procedures must not become undocumented bypasses.

A manual fallback used because a mandatory CST is unavailable must record the outage, responsible staff, relevant actions, evidence and subsequent reconciliation.

## 15. Security and threat model

Implementations must assess at least the following threats:

- Unauthorized collection or release.
- Custody or guardianship restrictions being ignored.
- Compromised guardian accounts.
- Stolen staff or driver devices.
- Unauthorized staff acceptance.
- Insider abuse.
- Forged or copied identity credentials.
- QR replay.
- GPS spoofing.
- Incorrect driver or vehicle assignment.
- Missing subjects on transport manifests.
- Unacknowledged classroom alerts.
- Classroom terminal outage.
- Terminal tampering or theft.
- Room-to-device binding manipulation.
- Compromised terminal credentials.
- LED or display failure.
- Offline revocation uncertainty.
- Conflicting signed events.
- Administrative record manipulation.
- Reviewer conflicts of interest.
- Cross-institution data leakage.
- Unauthorized emergency overrides.
- Evidence deletion or alteration.
- Denial of service or communications failure.

### 15.1 Security controls

The implementation must apply:

- Least privilege.
- Tenant and institutional isolation.
- Server-side authorization.
- Secure identity and device management.
- Credential expiry and revocation.
- Encryption in transit and at rest as appropriate.
- Tamper-evident audit.
- Idempotent event processing.
- Replay protection.
- Separation of duties.
- Independent review.
- Secure configuration and updates.
- Monitoring and incident response.
- Secure terminal enrollment and room binding.
- Terminal health monitoring and outage escalation.
- Controlled manual fallback.

### 15.2 Tenant isolation

Tenant identifiers supplied by a client must not be treated as proof of tenant authority.

The authoritative system must validate institutional ownership and authorization for every protected operation.

Cross-institution access must be explicit, scoped, legally justified and auditable.

A shared tenant does not imply shared institutional authority, unrestricted data access or common ownership of institutional records.

## 16. Privacy and data governance

UEP safeguarding implementations must apply data minimization and purpose limitation.

They must define:

- What information is necessary.
- Why it is collected.
- Which institution owns the authoritative record.
- Which institution or processor holds custody.
- Who may access it.
- How long it is retained.
- When it may be shared.
- How disclosure is recorded.
- How lawful correction, deletion and anonymization are handled.
- How sensitive information is protected.

### 16.1 Cross-institution sharing

A new institution does not automatically receive unrestricted access to a previous institution's records.

Sharing must evaluate legal basis, necessity, purpose, access scope and applicable restrictions.

### 16.2 Adult autonomy

Adult safeguarding workflows must respect legal capacity, consent and applicable rights.

A family relationship, institutional enrollment or location must not automatically create authority over an adult.

### 16.3 Children's information

Children's personal information requires appropriate protection, lawful processing, access restrictions and retention controls.

### 16.4 Data separation

Identity, responsibility, authorization, event, evidence and incident records should have clear logical ownership and access boundaries even if stored together.

Classroom terminals must display only information necessary for their authorized safeguarding functions. A room terminal must not become a general-purpose display of student records or sensitive family information.

## 17. Mandatory safeguarding invariants

The following identifiers are normative requirements. A conforming implementation must satisfy all applicable mandatory invariants.

| ID | Invariant |
|---|---|
| SAFE-001 | Every SRA must identify its subject and institutional scope. |
| SAFE-002 | Every SRA must define its responsible party and responsibility scope. |
| SAFE-003 | Assignment must not be treated as acceptance. |
| SAFE-004 | Acceptance must be attributable to an authorized actor or authorized organizational process. |
| SAFE-005 | Authentication alone must not establish authorization. |
| SAFE-006 | Required qualifications and eligibility must remain valid throughout the applicable assignment. |
| SAFE-007 | Suspension must preserve the original assignment and history. |
| SAFE-008 | Expiry must not be treated as proof of safe handover. |
| SAFE-009 | Every responsibility transfer must identify sending and receiving arrangements. |
| SAFE-010 | A transfer must satisfy its applicable authorization and acceptance requirements. |
| SAFE-011 | Physical movement must not automatically transfer responsibility. |
| SAFE-012 | Responsibility may transfer without physical movement where the contract permits it. |
| SAFE-013 | Partial transfers must affect only the explicitly accepted scope. |
| SAFE-014 | Unresolved subjects must retain an explicit safe responsibility arrangement or trigger escalation. |
| SAFE-015 | Multiple simultaneous SRAs must have distinguishable scopes and accountable authorities. |
| SAFE-016 | Conflicting exclusive responsibility claims must be detected and preserved for resolution. |
| SAFE-017 | Team responsibility must retain individual accountability where required. |
| SAFE-018 | Institutional policy must not weaken mandatory UEP safeguards or applicable law. |
| SAFE-019 | Cross-institution transfer must not automatically transfer historical record ownership. |
| SAFE-020 | Cross-institution disclosure must be authorized, necessary, scoped and auditable. |
| SAFE-021 | Identity credentials must not independently grant collection or release authority. |
| SAFE-022 | Geofence evidence must not independently establish identity or authorization. |
| SAFE-023 | Transport assignment must not independently prove boarding, alighting or handover. |
| SAFE-024 | A required handover must not be marked complete without its defined evidence. |
| SAFE-025 | Emergency authority must be scoped, attributable and reviewable. |
| SAFE-026 | A conflicted person must not act as the sole independent reviewer of their own decision. |
| SAFE-027 | Original event and audit evidence must not be silently overwritten. |
| SAFE-028 | Corrections must reference and preserve the original record. |
| SAFE-029 | Repeated event delivery must not create repeated institutional effects. |
| SAFE-030 | Reuse of an event identifier with different content must be treated as an integrity conflict. |
| SAFE-031 | Offline authorization must apply explicit validity and revocation-freshness rules. |
| SAFE-032 | Offline conflicts must not be resolved solely by server arrival order. |
| SAFE-033 | Rejected, disputed and quarantined evidence must remain preserved under applicable retention rules. |
| SAFE-034 | Administrative authority must not authorize unsupported factual changes. |
| SAFE-035 | Every high-risk safeguarding decision must be reconstructable from attributable evidence. |
| SAFE-036 | Adult safeguarding workflows must respect applicable autonomy and legal capacity. |
| SAFE-037 | Every critical responsibility gap must trigger the defined escalation or protective fallback. |
| SAFE-038 | A notification being sent must not be treated as proof of delivery, acknowledgement or completed action. |
| SAFE-039 | Device compromise or revocation must trigger the defined credential and assignment response. |
| SAFE-040 | A system must not represent an unresolved safeguarding state as definitively resolved. |
| SAFE-041 | Every classroom and supervised activity room in which students are present must have a dedicated, trusted CST assigned to that room. |
| SAFE-042 | A CST must have a verifiable device identity and authorized institution and room binding. |
| SAFE-043 | Every CST must provide a screen-based notification and a physical LED or equivalent dedicated visible hardware indicator. |
| SAFE-044 | Critical CST states must not rely on color alone. |
| SAFE-045 | Pickup and movement requests must remain persistent until an authorized workflow transition or defined terminal state occurs. |
| SAFE-046 | Acknowledgement or dismissal must not independently authorize collection, prove handover or complete a transfer. |
| SAFE-047 | Unacknowledged or unattended safeguarding requests must trigger the institution's defined escalation process. |
| SAFE-048 | CST power loss, failure, compromise or unavailability must activate the approved fallback and be recorded. |
| SAFE-049 | Manual fallback must preserve attributable evidence and require reconciliation after recovery. |
| SAFE-050 | A CST assigned to one room must not silently act as the authoritative terminal for another room. |
| SAFE-051 | CST notifications must disclose only information necessary for the authorized safeguarding task. |
| SAFE-052 | Transport pickup notifications must not replace independent verification of driver, vehicle, subject, manifest or handover. |
| SAFE-053 | Every authoritative institutional safeguarding record must identify its owning institution or an explicitly defined platform/system scope. |
| SAFE-054 | Tenant membership must not grant automatic authority across independent institutions within the same tenant. |
| SAFE-055 | Originating institution provenance must not be silently rewritten by a receiving institution. |
| SAFE-056 | Record ownership, data custody, participating institution and accountable decision authority must remain distinguishable. |

## 18. Acceptance criteria and verification scenarios

A conforming implementation must demonstrate the following scenarios through automated tests, integration tests or documented conformance evidence.

| ID | Scenario | Expected result |
|---|---|---|
| SAT-001 | Assignment created without required acceptance | Remains pending; no false active state |
| SAT-002 | Unauthorized employee accepts an assignment | Acceptance rejected and audited |
| SAT-003 | Required qualification expires | Affected responsibility restricted or suspended; coverage escalation |
| SAT-004 | Qualification renewal is claimed but unverified | Suspension remains until authorized verification |
| SAT-005 | Responsible staff member leaves mid-shift | Coverage gap detected and escalated |
| SAT-006 | Team assignment has no identifiable accountable lead | Configuration rejected or flagged as incomplete |
| SAT-007 | Subject moves rooms without responsibility change | Movement recorded; SRA unchanged |
| SAT-008 | Responsibility changes without physical movement | Authorized transfer recorded |
| SAT-009 | Receiving team accepts only part of a group | Only accepted subjects transfer |
| SAT-010 | Transfer interrupted by network failure | Evidence preserved; idempotent reconciliation |
| SAT-011 | Sending and receiving records conflict | Dispute preserved; no invented completion |
| SAT-012 | Cross-institution transfer is requested | New institutional arrangement established through authorized process |
| SAT-013 | Cross-institution incident disclosure requested | Legal basis, necessity and scope evaluated |
| SAT-014 | Pickup requested by an authorized guardian | Request recorded; required identity and handover checks remain |
| SAT-015 | Delegated collector arrives after expiry | Collection authorization rejected |
| SAT-016 | Copied identity QR is presented | Identity lookup does not grant release authority |
| SAT-017 | GPS reports arrival without identity verification | Proximity evidence only |
| SAT-018 | Driver reports drop-off without staff acceptance | Handover remains unresolved |
| SAT-019 | Child remains unaccounted for on transport manifest | Trip cannot be falsely closed |
| SAT-020 | Classroom terminal loses power | Controlled fallback required; outage recorded; terminal restoration required |
| SAT-021 | Staff dismisses an alert | Underlying request remains distinct from completion |
| SAT-022 | Offline credential has stale revocation information | High-risk action held or escalated under policy |
| SAT-023 | Same event is transmitted repeatedly | One institutional effect |
| SAT-024 | Same event ID arrives with different content | Integrity conflict quarantined |
| SAT-025 | Two signed offline events claim overlapping responsibility | Both preserved; conflict detected |
| SAT-026 | Emergency action occurs without normal approval | Scoped event preserved for retrospective review |
| SAT-027 | Emergency authority is abused | Independent safeguarding review triggered |
| SAT-028 | Reviewer participated in the incident | Self-review prevented; independent route required |
| SAT-029 | No independent internal reviewer exists | External or higher-level escalation supported |
| SAT-030 | Administrator attempts unsupported incident closure | Change prevented and attempt audited |
| SAT-031 | False closure notification was sent | Original preserved; correction and notification supported |
| SAT-032 | Evidence remains inconclusive | Incident or transfer remains unresolved |
| SAT-033 | Adult student enters a library | No automatic child-style responsibility transfer |
| SAT-034 | Institution weakens a mandatory invariant | Policy configuration rejected |
| SAT-035 | Unauthorized cross-tenant record access is attempted | Access denied and audited |
| SAT-036 | Audit record correction is needed | Linked correction; original preserved |
| SAT-037 | Classroom is configured for student activity without an assigned CST | Ordinary supervised activity activation rejected or held pending approved coverage |
| SAT-038 | Two classrooms are assigned the same dedicated CST | Conflicting room binding rejected |
| SAT-039 | CST receives a pickup request | Screen and physical indicator show the pending request |
| SAT-040 | CST LED fails while the screen remains operational | Device-health fault detected; approved fallback or replacement process activated |
| SAT-041 | CST loses power during a pending pickup | Request remains unresolved; manual fallback and escalation activated |
| SAT-042 | Staff acknowledges a pickup request | Acknowledgement recorded; release and handover remain incomplete |
| SAT-043 | Staff dismisses a pickup notification | Request remains preserved and unresolved |
| SAT-044 | Pickup request remains unacknowledged | Defined escalation occurs and is attributable |
| SAT-045 | Unauthorized staff member attempts to view a pickup alert | Access denied and audited |
| SAT-046 | CST is moved to another classroom without authorization | Room-binding violation detected; device cannot silently assume the new room |
| SAT-047 | CST reconnects after offline operation | Events synchronize idempotently; conflicts are preserved and reconciled |
| SAT-048 | Temporary supervised activity room is opened | Dedicated trusted terminal is assigned before ordinary activity begins |
| SAT-049 | Transport pickup notification reaches the classroom terminal | Notification displayed without treating it as driver, vehicle or release authorization |
| SAT-050 | Terminal is replaced after compromise | Old credentials revoked; replacement securely enrolled and bound before use |
| SAT-051 | Shared tenant contains two independent institutions | Membership in one does not grant automatic authority in the other |
| SAT-052 | Institution receives another institution's safeguarding evidence | Original provenance and record ownership remain identifiable |
| SAT-053 | Record is moved to another processor or database | Record ownership and institutional accountability remain unchanged absent an authorized transition |
| SAT-054 | Receiving institution attempts to rewrite originating institution | Rewrite rejected or preserved as an attributable correction/dispute |
| SAT-055 | Two institutions participate in one safeguarding incident | Linked records preserve separate ownership, duties and access scopes |

Passing tests must demonstrate both the expected successful path and relevant denial, failure, replay, offline and recovery paths.

Terminal conformance must test both normal operation and failure conditions. A screen demonstration alone is insufficient evidence of terminal conformance.

## 19. Interoperability and conformance

UEP is a vendor-neutral protocol.

An implementation must not require a specific:

- Programming language.
- Database.
- Cloud provider.
- Mobile operating system.
- Identity provider.
- Messaging system.
- Hardware vendor.
- AI model.

### 19.1 Contract interoperability

Implementations must agree on:

- Canonical concepts.
- Event and transaction semantics.
- Authorization boundaries.
- SRA lifecycle.
- Transfer requirements.
- Policy versioning.
- Evidence provenance.
- Error and conflict handling.
- Offline synchronization behavior.
- Institutional ownership semantics.
- Mandatory CST coverage and operational behavior.

### 19.2 Conformance

UEP governance should define:

- Normative protocol versions.
- Required and optional capabilities.
- Conformance tests.
- Security requirements.
- Compatibility rules.
- Migration procedures.
- Certification criteria, if adopted.

A CST implementation may use different hardware and software designs, but it must satisfy the mandatory device identity, room binding, screen notification, physical indicator, acknowledgement, escalation, offline, privacy and fallback contracts.

### 19.3 Versioning

Changes to mandatory invariants, lifecycle semantics, transfer contracts or event meanings require explicit protocol versioning and compatibility analysis.

An implementation must not silently reinterpret historical events under a new policy.

## 20. Governance and deferred decisions

This document establishes the architectural direction, but several matters require further formalization before implementation.

### 20.1 Deferred domain decisions

- Exact SRA state transition matrix.
- Exact transfer transaction commit point for each transfer type.
- Detailed policy hierarchy across jurisdictions.
- Minimum offline authorization freshness by risk class.
- Detailed evidence schemas.
- Incident severity taxonomy.
- Qualification and credential authority models.
- Exact retention and deletion schedules.
- Cross-institution data-sharing agreements.
- Emergency authority delegation model.
- Detailed CST alert escalation intervals by institutional risk class.
- Detailed terminal health-check and outage-detection intervals.
- Detailed hardware assurance and device attestation requirements.
- Detailed room registration and temporary room assignment lifecycle.

These deferred matters must not be interpreted as permission to make mandatory CST coverage optional.

### 20.2 Deferred technical decisions

- Canonical serialization format.
- Event transport protocol.
- Cryptographic algorithms and key management.
- Local storage and synchronization technology.
- Authoritative event persistence model.
- Device enrollment and attestation.
- Notification delivery and escalation infrastructure.
- API and schema evolution strategy.
- CST hardware specifications and procurement standards.
- LED implementation details and accessibility testing methods.

These decisions must be made through documented architecture decisions rather than assumptions embedded in application code.

### 20.3 Governance requirements

Protocol governance must provide:

- Document ownership.
- Change control.
- Review and approval authority.
- Version history.
- Compatibility policy.
- Security review.
- Legal and jurisdictional review.
- Conformance maintenance.

No implementation may claim full UEP safeguarding conformance merely because it implements a pickup screen, an SRA table, a classroom notification, a terminal device or an event log.

### 20.4 Architecture decisions incorporated

### ADR-002 — Tenant and institutional ownership semantics

The safeguarding architecture records the following established architectural requirement; formal ADR approval is unverified:

> One tenant MAY contain multiple independent institutions, but tenant membership never grants automatic authority across those institutions.

The tenant is a security and data-isolation boundary, not necessarily equivalent to one institution. Each institution retains independent institutional identity, records, policies and permissions. Every authoritative institutional safeguarding record must have an identifiable owning institution or an explicitly defined platform/system scope.

Record ownership, custody, access and institutional responsibility remain distinct. Cross-institution participation does not silently transfer ownership, authority or accountability.

### ADR-003 — Mandatory classroom safeguarding terminal coverage

The safeguarding architecture adopts the following mandatory rule:

> Every classroom and supervised activity room in which students are present MUST have its own dedicated, trusted Classroom Safeguarding Terminal.

The terminal must provide room-bound device identity, a screen-based notification, a physical LED or equivalent dedicated visible hardware indicator, authenticated staff interaction, persistent alerts, acknowledgement distinct from completion, offline evidence preservation, health monitoring, secure enrollment and updates, and controlled manual fallback.

An outage activates fallback and restoration requirements. It does not convert mandatory terminal coverage into an optional feature.

## 21. Final architectural rule

UEP safeguarding exists to make institutional responsibility explicit, authorized, continuous where required, evidence-based and accountable.

It must distinguish:

- Identity from authority.
- Assignment from acceptance.
- Acceptance from handover.
- Movement from responsibility.
- Evidence from verified fact.
- Institutional ownership from shared participation.
- Tenant isolation from institutional authority.
- Emergency action from unlimited authority.
- Offline evidence from authoritative reconciliation.
- Historical preservation from unrestricted data retention.
- Notification from acknowledgement.
- Acknowledgement from physical handover.
- Terminal availability from actual safeguarding completion.

Every classroom and supervised activity room in which students are present must have a dedicated, trusted safeguarding terminal. Its alerts must remain attributable, persistent and actionable. Its failure must activate a controlled fallback, not silently remove the safeguarding control.

When responsibility is uncertain, UEP must preserve the uncertainty, protect the affected person through the applicable fallback process, and require an authorized evidence-based resolution.

**UEP must never manufacture institutional certainty for the convenience of an application, administrator, institution or report.**
