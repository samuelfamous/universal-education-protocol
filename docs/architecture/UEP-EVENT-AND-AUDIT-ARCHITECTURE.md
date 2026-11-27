# UEP Event and Audit Architecture

**Document:** UEP-EVENT-AND-AUDIT-ARCHITECTURE

**Version:** 0.2.0

**Status:** Proposed for architecture review

**Scope:** Universal Education Protocol (UEP)

**Parent Specification:** UEP Constitution
**Supersedes:** 0.1.0

---

## 1. Purpose

This document defines how UEP represents, records, validates, protects, relates, synchronizes, and retains institutional events and audit evidence.

Its purpose is to ensure that institutional history remains:

- Traceable.
- Attributable.
- Verifiable.
- Tenant-isolated.
- Secure.
- Recoverable.
- Interoperable.
- Governed by explicit retention rules.

An implementation MUST NOT treat a successful database write as proof that an event is trustworthy.

## 2. Foundational concepts

### 2.1 Event

An event is a record of an occurrence, action, decision, or change within an institutional domain.

Examples:

- Student attendance recorded.
- Student enrollment approved.
- Payment received.
- Payment reversed.
- Grade corrected.
- Child pickup requested.
- Child physically released.
- Transport boarding confirmed.

### 2.2 Audit record

An audit record captures evidence about an action, decision, access attempt, or security-relevant operation.

Examples:

- An administrator viewed a confidential student record.
- A teacher attempted an unauthorized grade change.
- A payment reversal was approved.
- An emergency-access procedure was activated.
- A device credential was revoked.

### 2.3 Event versus audit

Events and audit records serve different purposes.

An event records institutional activity.

An audit record provides evidence about the actions and decisions surrounding that activity.

One operation MAY produce both an event and one or more audit records.

Neither MUST be assumed to replace the other.

## 3. Core architectural principles

UEP MUST enforce these principles:

1. Institutional history MUST be traceable.

2. Accepted events MUST NOT be silently rewritten.

3. Corrections MUST preserve references to the records they correct.

4. Every event MUST have a unique identity.

5. Every important event MUST have attributable provenance.

6. Tenant security-boundary context MUST be verified independently of client input, and institutional record ownership MUST be verified separately.

7. Authentication MUST NOT be confused with authorization.

8. Device trust MUST NOT replace actor authorization.

9. Offline operation MUST NOT bypass security controls.

10. Duplicate delivery MUST NOT create duplicate institutional effects.

11. Conflict resolution MUST follow domain-specific rules.

12. Audit evidence MUST be protected against unauthorized alteration.

13. Sensitive information MUST be minimized.

14. Retention and deletion MUST follow approved policies.

15. System failures MUST be visible and auditable.

## 4. Event envelope

Every UEP event MUST use a standardized envelope.

The envelope contains common metadata. The domain-specific payload contains the actual business information.

### 4.1 Required conceptual fields

| Field | Purpose |
|---|---|
| event_id | Globally unique event identifier |
| event_type | Namespaced event type |
| schema_version | Version of the event contract |
| record_scope | Whether the record is institution-scoped or explicitly platform/system-scoped |
| tenant_id | Verified tenant security-boundary context; not institutional ownership |
| origin_institution_id | Institution whose authorized process originated or recorded the event, where institution-scoped |
| record_owner_institution_id | Institution accountable for the authoritative institutional event record; required for institutional records |
| platform_system_scope | Explicit platform/system ownership scope when the record is not institution-owned |
| actor_institution_context | Institution membership or delegated context under which the actor performed the action |
| subject_ref | Person, resource, or entity affected |
| target_resource_ref | Specific target resource, where applicable |
| target_record_owner_institution_id | Institution owning the affected target record when different from the event record owner |
| actor_ref | Person or system responsible |
| source_device_ref | Device or execution source, when applicable |
| occurred_at | Claimed time the occurrence happened |
| recorded_at | Time the source recorded the event |
| payload | Domain-specific event data |

### 4.2 Additional metadata

Where applicable, an event SHOULD contain:

- correlation_id: connects events belonging to one workflow.
- causation_id: identifies the event or command that caused this event.
- device_sequence: source-local ordering information.
- received_at: time a receiving system accepted the submission for processing.
- authorization_context_ref: reference to the relevant authorization evidence.
- integrity_metadata: signature, hash, and verification information.
- provenance_metadata: origin and capture method.
- idempotency_key: identifier used to prevent duplicate effects.

### 4.3 Trust boundaries

Client-supplied metadata MUST NOT automatically be trusted.

In particular:

- A client-supplied tenant_id MUST be independently verified as the applicable tenant security boundary.
- Client-supplied origin_institution_id, record_owner_institution_id, actor_institution_context, and target_record_owner_institution_id MUST NOT be accepted as proof of institutional authority or ownership; each MUST be validated against trusted institutional records and the applicable authorization contract.
- A client-supplied actor_ref MUST be bound to an authenticated identity.
- A client-supplied occurred_at MUST be treated as a claim, not unquestionable truth.
- A client-supplied device_ref MUST be authenticated.
- A client-supplied authorization result MUST NOT replace server-side policy evaluation.

The authoritative service MUST establish the trusted context.

## 5. Event identity and idempotency

### 5.1 Unique identity

Every event MUST have a unique event_id.

An event identifier MUST NOT be reused for a different event.

### 5.2 Duplicate delivery

Network retries, queue redelivery, and synchronization retries are expected.

UEP MUST support idempotent processing.

Repeated delivery of the same event MUST NOT create repeated institutional effects.

### 5.3 Identifier collision

If the same event_id arrives with different canonical content:

1. The existing event MUST NOT be overwritten.

2. The conflicting submission MUST be preserved as evidence.

3. The conflict MUST be recorded.

4. The submission MUST be rejected or quarantined.

5. The incident MUST be available for investigation.

An identifier collision is not an ordinary duplicate.

## 6. Event ownership and tenancy

Every institutional event MUST be associated with a verified tenant security boundary and an explicitly identified owning institution.

A tenant and an institution are distinct concepts. A tenant MAY contain multiple independent institutions. The tenant establishes a security and data-isolation boundary; it is not, by itself, the owner of every institutional record and does not merge the authority of institutions within it.

For every authoritative institutional event record, UEP MUST identify `record_owner_institution_id`. The owner is the institution accountable for maintaining that authoritative institutional record under applicable law, policy, and governance. This designation does not override data-subject rights or applicable privacy obligations.

UEP MUST distinguish the following concepts:

- **Tenant:** the verified security and data-isolation boundary in which the operation is processed.
- **Originating institution (`origin_institution_id`):** the institution whose authorized process originated or recorded the event. This is provenance and MUST remain attributable even when another institution receives or relies on the event.
- **Event record owner (`record_owner_institution_id`):** the institution accountable for the authoritative event record itself.
- **Actor institution context (`actor_institution_context`):** the institution membership, assignment, or delegated context under which the actor claims to act. It MUST be verified independently of the actor's account identity.
- **Target record owner (`target_record_owner_institution_id`):** the institution that owns the affected resource or target record, where that differs from the owner of the submitted event record.
- **Data custodian or processor:** an organization or service that stores or processes information under authorized terms. Custody or processing does not confer institutional ownership or decision-making authority.
- **Participating institution:** an institution that contributes evidence or participates in a workflow without thereby becoming the owner of another institution's record.
- **Accountable institution:** the institution responsible for a specific decision or duty. It may differ from the event origin or data custodian and MUST be explicit where material.

These roles MAY be held by the same organization, but MUST NOT be treated as interchangeable.

The system MUST verify:

- The tenant security boundary using trusted server-side context.
- The event record owner's institutional identity and authority to create or maintain the record.
- The originating institution and its authority to originate the claimed event.
- The actor's membership, role, delegation, and authority in the stated institutional context.
- The target resource's owning institution and the actor's authority to perform the requested operation against it.
- The purpose, scope, and legal or policy basis for any cross-institution or cross-tenant access, disclosure, or workflow.

Membership in one institution MUST NOT imply membership, access, or authority in another institution merely because both institutions share a tenant. A valid account MUST NOT grant access to every institution. A valid device MUST NOT grant institutional authority.

An event originating in one institution and affecting or being relied upon by another institution MUST preserve the originating institution's provenance. The receiving institution MUST NOT silently rewrite the origin, source, actor context, or ownership of the source event. Where the receiving institution needs its own authoritative institutional record or decision, it MUST create a separately attributable record and link it to the source event through an authorized relationship.

For shared workflows or incidents, participating institutions MUST retain their own authoritative records and decision histories. Shared references or linked records MAY support coordination, but MUST NOT collapse independent institutional ownership or permit one institution to rewrite another institution's records.

Moving a student, employee, or other person between institutions MUST NOT silently transfer ownership of historical records. Moving a record between databases, hosting providers, processors, or storage systems MUST NOT itself transfer institutional ownership, custody obligations, or accountability. Any actual institutional ownership or responsibility change MUST follow an explicit, authorized, auditable transition contract and preserve historical attribution.

Cross-institution sharing MUST have an explicit legal or policy basis, authorized purpose, minimum-necessary scope, recipient, and audit evidence. Cross-tenant sharing is exceptional and MUST additionally use explicit authorization and isolation-preserving transfer or disclosure contracts. No implicit trust is created by common ownership, common hosting, common tenant membership, or technical connectivity.

## 7. Event time and ordering

UEP MUST distinguish different notions of time.

| Time | Meaning |
|---|---|
| occurred_at | When the event reportedly happened |
| recorded_at | When the source recorded it |
| received_at | When the receiving system received it |
| processed_at | When validation or processing occurred |

These timestamps MUST NOT be treated as interchangeable.

### 7.1 Clock uncertainty

Device clocks may be incorrect, manipulated, or unsynchronized.

UEP SHOULD record clock-quality information where it materially affects decisions.

A timestamp alone MUST NOT establish authorization, identity, or factual correctness.

### 7.2 Ordering

UEP MUST NOT assume network arrival order represents real-world occurrence order.

Where ordering matters, implementations SHOULD use appropriate causal metadata, sequence numbers, trusted timestamps, or domain-specific evidence.

No universal timestamp-based last-write-wins rule is permitted for all institutional domains.

## 8. Event lifecycle

An event submission MUST pass through a controlled lifecycle.

Conceptual stages:

1. Created.

2. Recorded.

3. Protected.

4. Submitted or synchronized.

5. Authenticated.

6. Validated.

7. Authorized.

8. Accepted, rejected, or quarantined.

9. Preserved and made available to authorized consumers.

Implementations MAY use different internal state names, but MUST preserve equivalent semantics.

### 8.1 Event disposition

- PENDING: awaiting required processing.
- ACCEPTED: accepted as an institutional event.
- REJECTED: not accepted under applicable rules.
- QUARANTINED: held because trust, authorization, integrity, or correctness cannot yet be established.
- SUPERSEDED: an accepted event has been superseded by an authorized subsequent event or correction.

A rejected submission MUST NOT be represented as an accepted institutional fact.

A quarantined event MUST NOT silently affect authoritative domain state.

## 9. Corrections, reversals, and supersession

Accepted institutional events MUST NOT be silently rewritten.

### 9.1 Correction

A correction MUST:

- Create a new event.
- Reference the original event.
- Identify the corrected information.
- Identify the responsible actor.
- Record the correction time.
- Include a reason where required.
- Pass the relevant authorization and approval rules.

The original event MUST remain traceable, subject to lawful retention and privacy requirements.

### 9.2 Reversal

Financial and other reversible operations MUST use explicit reversal or compensating events where appropriate.

For example, a reversed payment MUST retain a relationship to the original payment.

A reversal MUST NOT erase the original transaction.

### 9.3 Supersession

A new event MAY supersede an earlier event under domain rules.

Supersession MUST preserve the relationship between the records and MUST NOT imply that the original never existed.

## 10. Provenance and attribution

Provenance establishes where information came from and how it entered UEP.

Important events MUST be attributable to an authenticated source or explicitly identified capture process.

Relevant provenance may include:

- Actor identity.
- Actor institution context and the membership or delegation relied upon.
- Originating institution.
- Event record-owning institution.
- Target record-owning institution, where applicable.
- Device identity.
- Source application.
- Capture method.
- Creation context.
- Offline or online origin.
- Integrity verification result.
- Authorization evidence.
- Subsequent processing history.

Unknown or unverifiable provenance MUST trigger rejection, quarantine, or another explicitly approved disposition.

UEP MUST NOT invent an actor or source to make an incomplete event appear trustworthy.

## 11. Authorization of events

Event validation MUST include authorization checks appropriate to the domain.

The system MUST distinguish:

- Authentication: who or what is presenting the request?
- Authorization: may that actor perform this action?
- Device trust: is the source device recognized and sufficiently trusted?
- Event validity: does the submission satisfy domain rules?

A valid digital signature MUST NOT automatically establish valid authorization.

A registered device MUST NOT automatically authorize its current user.

Authorization decisions SHOULD consider:

- Tenant security boundary.
- Event record-owning institution.
- Originating institution.
- Actor and actor institution context.
- Target record-owning institution, where applicable.
- Membership status.
- Role and permissions.
- Resource ownership.
- Relationship to the subject.
- Requested action.
- Purpose.
- Time constraints.
- Policy version.
- Relevant restrictions or revocations.

Authorization MUST be evaluated by an authoritative policy enforcement process.

## 12. Cryptographic integrity

UEP MUST provide mechanisms to detect unauthorized changes to protected event and audit data.

### 12.1 Hashes

A cryptographic hash provides a fingerprint of canonical event content.

Changing the content SHOULD produce a different hash.

Implementations MUST define canonical serialization before calculating hashes.

### 12.2 Digital signatures

Digital signatures MAY be used to verify that a particular signing key signed particular content.

Signature verification MUST account for:

- Signing-key identity.
- Key ownership and binding.
- Key validity.
- Key revocation.
- Algorithm and key strength.
- Signed content.
- Verification time and policy.

A valid signature proves use of a signing key; it does not independently prove the real-world identity, intent, or authorization of the human operator.

### 12.3 Tamper evidence

Implementations SHOULD consider protected hash chains, signed checkpoints, Merkle structures, or independently protected integrity records.

The chosen design MUST account for:

- Concurrent event creation.
- Tenant separation.
- Key rotation.
- Backup and recovery.
- Verification after restoration.
- Retention and lawful deletion.

Cryptographic integrity controls MUST NOT be presented as a substitute for access controls, authorization, or operational security.

## 13. Audit architecture

Audit records MUST provide reliable evidence of security-relevant actions.

### 13.1 Auditable activities

Where applicable, UEP MUST record:

- Authentication success and failure.
- Authorization decisions.
- Access to sensitive information.
- Creation and correction of important events.
- Approval and rejection decisions.
- Administrative operations.
- Delegation and revocation.
- Emergency access.
- Device enrollment and revocation.
- Policy changes.
- Data export and disclosure.
- Retention and deletion actions.
- Security-relevant system failures.

### 13.2 Audit record content

Every authoritative institutional audit record MUST identify its owning institution through `record_owner_institution_id`. A platform- or system-level audit record that is not owned by an institution MUST carry an explicit platform/system scope and MUST NOT invent an institutional owner.

An audit record SHOULD identify:

- Audit record ID.
- Actor or system identity.
- Tenant security-boundary context.
- Audit record-owning institution or explicit platform/system scope.
- Originating institution and actor institution context, where applicable.
- Target resource and its owning institution, where applicable.
- Action.
- Decision or outcome.
- Timestamp.
- Source device or service.
- Relevant correlation ID.
- Reason or justification where required.
- Policy or authorization reference.
- Integrity metadata.

### 13.3 Audit protection

Audit records MUST NOT be silently editable by ordinary users or administrators.

Implementations MUST provide restricted write paths, tamper detection, protected storage, and monitored administrative access.

Correction of an inaccurate audit record MUST create additional evidence rather than silently rewriting the original.

## 14. Event and audit separation of duties

The event system and audit system MAY share infrastructure, but their security responsibilities MUST remain distinct.

An implementation MUST prevent an ordinary domain administrator from silently rewriting evidence of their own actions.

Privileged operations SHOULD require additional controls such as:

- Separate administrative roles.
- Independent approval.
- Strong authentication.
- Monitored privileged sessions.
- Protected audit export.
- Independent integrity verification.

Technical database access MUST NOT automatically grant institutional permission to read or alter every record.

## 15. Offline event handling

UEP MUST support controlled offline event creation and synchronization.

Offline capability MUST NOT become a universal exception to security controls.

### 15.1 Local recording

Where policy permits, a device MAY record events locally while disconnected.

Local records SHOULD be protected through authenticated device identity, secure storage, unique identifiers, and cryptographic integrity controls.

### 15.2 Synchronization

When connectivity returns, the receiving system MUST:

1. Authenticate the device or submitting source.

2. Validate the event structure and schema version.

3. Verify integrity and signatures where required.

4. Establish the verified tenant security boundary.

5. Validate the claimed originating institution, event record owner, actor institution context, and target record owner against trusted institutional records; do not accept client or device claims as authority.

6. Evaluate actor authorization using relevant event-time, receipt-time, membership, delegation, and policy evidence, including explicit cross-institution authority where required.

7. Detect duplicate submissions.

8. Detect identifier collisions.

9. Evaluate domain constraints.

10. Identify conflicts.

11. Accept, reject, or quarantine the submission.

12. Preserve the processing and decision evidence.

### 15.3 Revocation and freshness

Offline systems cannot always know that an authorization was revoked after their last successful synchronization.

UEP MUST define bounded authorization freshness and risk-based offline rules.

Sensitive operations MUST NOT rely on indefinitely cached permissions.

Where current authorization or revocation status cannot be established, the system MUST follow an explicit fail-safe policy.

A human fallback MAY be used only where the institution has approved and secured that procedure.

An offline device MUST NOT invent, select, or transfer institutional ownership merely by placing an institution identifier in an event. Offline claims about tenant, origin institution, event record owner, actor institution context, or target record owner MUST be validated against the device's bounded authority, trusted enrollment, cached policy, and applicable freshness rules when synchronized. If the claim cannot be established, the submission MUST be rejected or quarantined without silently changing its provenance.

### 15.4 Offline evidence

An offline submission MAY be retained as evidence without being accepted as an authorized institutional fact.

The system MUST preserve this distinction.

## 16. Conflict resolution

UEP MUST NOT impose one universal conflict-resolution rule on every domain.

Each domain MUST define its own conflict rules.

Examples:

- Attendance may require source evidence and authorized review.
- Financial records require transaction integrity and reconciliation.
- Grades may require academic approval.
- Enrollment may require registrar authority and supporting documentation.
- Safeguarding actions may require immediate escalation and human verification.

### 16.1 Conflict requirements

A conflict-resolution process MUST:

- Preserve the competing submissions.
- Identify their sources.
- Preserve relevant timestamps.
- Evaluate actor authorization.
- Apply the domain's approved rules.
- Record the decision.
- Identify the responsible decision-maker where applicable.
- Preserve unresolved conflicts for review.

Arrival order alone MUST NOT determine the winner.

Unresolved conflicts MUST NOT be silently discarded.

## 17. Event relationships and correlation

UEP MUST support relationships between events.

Important relationship types include:

- Correction of.
- Reversal of.
- Supersedes.
- Caused by.
- Approved by.
- Related to.
- Part of workflow.

### 17.1 Event identifiers

- event_id identifies one event.
- correlation_id connects events within a workflow.
- causation_id identifies the event or command that caused another event.

These identifiers MUST NOT be treated as interchangeable.

Correlation MUST allow authorized investigators to reconstruct a workflow without exposing unrelated tenant information.

## 18. Notifications and workflow completion

A notification is evidence of a communication attempt, not proof that the requested action occurred.

Where a workflow requires acknowledgment, UEP MUST distinguish:

- Created.
- Dispatched.
- Delivered, where verifiable.
- Acknowledged.
- Action completed.
- Failed or escalated.

For safeguarding workflows, a pickup request MUST NOT be treated as proof of child release.

Actual handover MUST be established through the required verification and confirmation process.

Unacknowledged critical notifications MUST follow approved escalation rules.

## 19. Retention, deletion, and privacy

Append-only event history does not mean personal information must be retained forever.

UEP MUST support controlled retention and lawful disposal.

Policies MUST address:

- Retention periods.
- Legal holds.
- Institutional obligations.
- Privacy rights.
- Data minimization.
- Authorized deletion.
- Anonymization or pseudonymization.
- Backup expiration.
- Cryptographic erasure where appropriate.
- Evidence of authorized disposal.

Deletion MUST be authorized, scoped, and auditable.

Where a record must be retained, access MUST remain restricted to legitimate purposes.

Where personal information is no longer required, UEP MUST support its lawful deletion or de-identification without unnecessarily destroying unrelated institutional evidence.

## 20. Monitoring, incidents, and emergency access

UEP MUST monitor event and audit processing for operational and security failures.

Examples include:

- Repeated signature failures.
- Event identifier collisions.
- Excessive rejected submissions.
- Unusual access attempts.
- Device compromise.
- Synchronization failures.
- Unexpected event volume.
- Missing acknowledgments.
- Terminal outages.
- Conflicting safeguarding events.

### 20.1 Break-glass access

Emergency access MAY be supported where refusing access could create greater immediate harm.

Emergency access MUST:

- Require an authenticated actor.
- Capture the emergency reason.
- Limit access to what is necessary.
- Record the action.
- Notify appropriate responsible parties where required.
- Trigger retrospective review.
- Expire automatically or be otherwise explicitly bounded.

Emergency access MUST NOT create permanent unrestricted permissions.

### 20.2 Failure handling

A failed service, device, or network connection MUST NOT silently imply success.

Critical failures MUST trigger approved operational fallback and reconciliation procedures.

## 21. Security invariants

The following invariants are mandatory.

| ID | Invariant |
|---|---|
| EVT-001 | Every event has a unique event identifier. |
| EVT-002 | An event identifier cannot represent different canonical event content. |
| EVT-003 | Tenant security-boundary context is independently verified; institutional record ownership is verified separately. |
| EVT-004 | Actor identity is authenticated or explicitly marked unverified. |
| EVT-005 | Authentication does not imply authorization. |
| EVT-006 | Device trust does not imply actor authority. |
| EVT-007 | Event time and server arrival time remain distinguishable. |
| EVT-008 | Accepted events cannot be silently rewritten. |
| EVT-009 | Corrections preserve a reference to the original event. |
| EVT-010 | Duplicate delivery cannot create duplicate institutional effects. |
| EVT-011 | Conflicting submissions are preserved for resolution. |
| EVT-012 | Domain-specific rules govern conflict resolution. |
| EVT-013 | Integrity verification does not replace authorization. |
| EVT-014 | Audit evidence cannot be silently rewritten. |
| EVT-015 | Offline processing does not bypass security policy. |
| EVT-016 | Rejected and quarantined submissions remain traceable. |
| EVT-017 | Sensitive access attempts are auditable. |
| EVT-018 | Retention and deletion are controlled and auditable. |
| EVT-019 | Emergency access is bounded and reviewable. |
| EVT-020 | Critical processing failures are detectable and escalated. |
| EVT-021 | Tenant security boundaries are distinct from institutional identity and record ownership. |
| EVT-022 | Every authoritative institutional event record has an explicitly verified record-owning institution. |
| EVT-023 | Originating institution provenance is preserved and cannot be silently rewritten by a receiving institution. |
| EVT-024 | Actor institution context is verified independently of account authentication and tenant membership. |
| EVT-025 | Event record ownership and target resource/record ownership are distinguished where they differ. |
| EVT-026 | Membership in one institution does not confer authority in another institution within the same tenant. |
| EVT-027 | Cross-institution access and sharing require explicit purpose, scope, authority, and audit evidence. |
| EVT-028 | Cross-tenant operations require explicit authorization and auditable disclosure or transfer contracts. |
| EVT-029 | Storage migration or processing does not itself transfer institutional record ownership or accountability. |
| EVT-030 | Offline submissions cannot invent institutional authority, rewrite provenance, or silently transfer record ownership. |

## 22. Verification scenarios

A conforming implementation MUST demonstrate the following scenarios.

### Scenario A: Duplicate event

The same event is submitted repeatedly.

Expected result: one institutional effect; duplicate submissions are recognized.

### Scenario B: Event ID collision

The same event ID arrives with different content.

Expected result: no overwrite; integrity conflict recorded.

### Scenario C: Cross-tenant submission

A teacher submits an event for an institution where they lack authority.

Expected result: rejected or quarantined; no unauthorized institutional effect.

### Scenario D: Offline revocation

A device submits an event after an actor's membership was revoked.

Expected result: authorization evaluated using relevant event time, freshness, and policy; uncertain or unauthorized submissions are not automatically accepted.

### Scenario E: Event correction

An authorized actor corrects an accepted attendance event.

Expected result: original preserved; correction linked; reason and attribution recorded.

### Scenario F: Financial reversal

A payment is reversed.

Expected result: original payment remains traceable; reversal is separately recorded and linked.

### Scenario G: Conflicting attendance

Two devices submit conflicting attendance events.

Expected result: both submissions preserved; domain-specific conflict rules applied; unresolved conflict escalated.

### Scenario H: Invalid signature

An event signature fails verification.

Expected result: event is not silently accepted; failure is recorded and investigated.

### Scenario I: Compromised device

A revoked or compromised device submits events.

Expected result: device trust is checked; submissions follow the approved rejection or quarantine policy.

### Scenario J: Unauthorized audit access

An administrator attempts to modify protected audit history.

Expected result: unauthorized modification is prevented or detected; the attempt is auditable.

### Scenario K: Confidential record access

An unauthorized user attempts to view a confidential student record.

Expected result: access denied and the security-relevant attempt recorded.

### Scenario L: Notification failure

A critical safeguarding notification is delivered but not acknowledged.

Expected result: the workflow remains incomplete and escalation is triggered.

### Scenario M: Retention request

A deletion request concerns information subject to different retention obligations.

Expected result: applicable policy is evaluated; eligible data is disposed of appropriately; retained data remains protected.

### Scenario N: Emergency access

An authorized responder activates break-glass access.

Expected result: access is limited, justified, recorded, and subject to review.

### Scenario O: System outage

A critical device becomes unavailable.

Expected result: outage is detected, responsible staff are notified, and approved fallback procedures are activated.

### Scenario P: Two institutions in one tenant

A teacher is a member of Institution A. Institution B shares the same tenant. The teacher submits an event against a record owned by Institution B without membership or delegated authority there.

Expected result: the request is denied or quarantined; shared tenant membership does not grant Institution B authority; no institutional effect occurs.

### Scenario Q: Cross-institution evidence submission

A transport provider or Institution A submits an event or evidence item relevant to a record owned by Institution B.

Expected result: the source institution, source actor, and source record ownership remain attributable. Institution B validates the submission and, when authorized, creates its own linked institutional record or decision. It does not rewrite the source event's provenance or ownership.

### Scenario R: Record migration between processors

Institution A moves its event records from one hosting provider or database to another.

Expected result: the storage location and data custodian may change, but `record_owner_institution_id`, historical provenance, access restrictions, and institutional accountability remain unchanged unless a separate authorized ownership transition is completed.

### Scenario S: Cross-tenant disclosure

An institution in Tenant A requests information held in Tenant B without a documented legal or policy basis and scoped authorization.

Expected result: access or disclosure is denied; no implicit trust is inferred from technical connectivity; the attempt and decision are auditable.

### Scenario T: Offline device invents institution context

An offline device submits an event claiming an originating institution or record owner outside its enrolled and authorized scope.

Expected result: the claim is not trusted; the submission is rejected or quarantined; the original claim and verification failure are preserved; no ownership or authority is transferred.

### Scenario U: Shared incident across institutions

A safeguarding incident involves a school and an after-school provider, each with separate institutional duties and records.

Expected result: each institution retains its own authoritative record and decision history; linked references support coordination; information sharing is purpose-limited and auditable; neither institution silently rewrites the other's record.

### Scenario V: Actor has membership in two institutions

An actor belongs to Institutions A and B within one tenant but has permission to perform a specific action only in Institution A.

Expected result: authorization is evaluated in the explicit actor institution context and target record scope; membership in B does not expand the A permission or vice versa.

### Scenario W: Cross-institution information sharing

An institution requests a subset of another institution's records for a defined, authorized purpose.

Expected result: the legal or policy basis, purpose, recipient, data scope, approval where required, and disclosure are recorded; only the minimum authorized information is shared; source ownership and provenance remain intact.

## 23. Acceptance criteria

This architecture is ready for detailed implementation planning only when:

1. The event envelope is defined.

2. Event identity and idempotency rules are defined.

3. Tenant security-boundary context, institutional record ownership, and actor attribution are defined.

4. Event timestamps and ordering semantics are defined.

5. Correction and reversal contracts are defined.

6. Provenance requirements are defined.

7. Authorization requirements are defined.

8. Cryptographic integrity requirements are defined.

9. Audit responsibilities and protections are defined.

10. Offline synchronization and freshness rules are defined.

11. Domain-specific conflict-resolution ownership is defined.

12. Retention and deletion requirements are defined.

13. Emergency and failure procedures are defined.

14. All mandatory security invariants have verification tests.

15. No unresolved critical security defect remains.
16. Cross-institution and cross-tenant event, audit, disclosure, and linked-record contracts are defined.
17. Storage migration, processor changes, and offline synchronization cannot silently alter institutional ownership or provenance.
18. Conformance tests cover multiple institutions in one tenant, cross-institution submissions, shared incidents, cross-tenant disclosure, and record migration.

A high test-pass percentage MUST NOT compensate for failure of a mandatory security invariant.

## 24. Decisions intentionally deferred

The following decisions MUST be made through explicit architecture decisions rather than accidental implementation choices:

- Event storage technology.
- Audit storage technology.
- Event transport and messaging technology.
- Identifier generation strategy.
- Canonical serialization format.
- Hash and signature algorithms.
- Key management and rotation.
- Tamper-evident storage design.
- Event partitioning and ordering strategy.
- Offline authorization freshness limits.
- Domain-specific conflict-resolution algorithms.
- Retention periods by jurisdiction and record category.
- Disaster recovery and archival strategy.
- Independent audit verification.

Technology choices MUST satisfy the contracts and invariants defined here.

The institutional ownership and tenant-boundary semantics in this document MUST remain consistent with the UEP Constitution and UEP Identity and Tenancy specification. Where a conflict is identified, the normative authority and conflict-resolution rules of the UEP Constitution apply; implementations MUST NOT resolve the conflict by silently weakening a mandatory requirement.

## 25. Final architectural rule

UEP MUST preserve the ability to explain:

- What happened.
- Who or what caused it.
- Which tenant security boundary applied.
- Which institution originated the event.
- Which institution owns the authoritative event record.
- Which institution owns the affected target record, where different.
- Under which institutional membership or delegation the actor acted.
- When it happened.
- When it was recorded and received.
- Which authority permitted the action.
- What evidence supports the record.
- Whether it was corrected, reversed, rejected, or superseded.
- Who reviewed or approved the decision.
- Whether the record's integrity can still be verified.
- Whether information crossed institutional or tenant boundaries, under what authority, for what purpose, and with what scope.

**Institutional truth must be traceable. Historical corrections must be attributable. Security decisions must be explainable.**

A system that cannot reliably reconstruct these facts MUST NOT be considered a conforming UEP implementation.
