# UEP-ADR-006: Event Ordering, Idempotency, Replay and Conflict Semantics

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-006 |
| Version | 0.2.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date revised | 2026-11-22 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |
| Supersedes | Version 0.1.0 |

## 1. Purpose

This decision record defines the proposed protocol-level contract for event identity, canonical comparison, ordering evidence, idempotent processing, replay and conflict handling.

It establishes technology-independent requirements for interoperable UEP implementations operating across online services, offline devices, integrations and institutional edge runtimes. It defines required properties, authority boundaries, evidence and conformance expectations without prescribing a vendor, database, message broker, programming language or deployment architecture.

This ADR must be interpreted consistently with the UEP Constitution and applicable identity, tenancy, authorization, event, audit, privacy, safeguarding, cryptographic and offline contracts.

## 2. Context and problem statement

UEP events may be created and processed by multiple independent authorities and implementations. Delivery can be delayed, duplicated, reordered, retried, replayed or partially observed. A sender may lose confirmation after a receiver has committed an operation. A receiver may process an event while a retry or competing update is concurrently arriving.

Offline devices may produce evidence under a previously issued authorization grant. That evidence may reach the receiving authority after the grant expires, the device is revoked, the actor loses membership or the underlying institutional policy changes.

A receiving service cannot infer occurrence chronology from transport arrival order. A repeated delivery cannot safely be treated as a new business action. A valid event identifier or cryptographic signature does not independently establish that the represented action was authorized, accepted or committed.

Without explicit shared semantics, independent implementations may disagree about duplicate identity, canonical content, replay authority, ordering, conflict resolution and the meaning of receipt or acceptance. Those disagreements can produce duplicate financial or educational effects, inconsistent institutional records, unauthorized state transitions and loss of evidence.

## 3. Decision status and scope

This ADR is a proposed decision and is not approved. Its requirements remain proposed until the designated UEP governance authority records an approval through the established governance process.

This ADR defines protocol invariants and the evidence required to demonstrate them. It does not establish universal serialization formats, hash algorithms, cryptographic suites, time tolerances, retention periods, replay quotas or domain-specific ordering policies. Those decisions remain subject to their applicable governance records and profiles.

The requirements in this ADR do not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries, safeguarding requirements or other mandatory UEP contracts.

## 4. Proposed decision

UEP MUST define event identity, canonical comparison, ordering evidence, idempotent processing, replay authorization, conflict handling and lifecycle semantics independently of transport and storage technology.

Implementations MUST preserve the distinction between:

- An event being created and an event being delivered.
- An event being received and an event being accepted.
- An event being accepted and a business effect being committed.
- A repeated delivery and a separately authorized business action.
- Historical event-time authorization evidence and current authorization to perform a new operation.
- Causal relationships and correlation among related operations.
- A conflict being detected and a conflict being resolved.
- Technical custody of evidence and institutional authority over the record.

No transport acknowledgement, successful API response, signature validation or event arrival order may substitute for the applicable domain acceptance and authorization decisions.

## 5. Normative requirements

### 5.1 Event identity

Every event MUST carry an immutable event identifier within a declared UEP uniqueness domain.

The uniqueness domain and identifier construction rules MUST be established by the applicable event contract or governed profile. Implementations MUST NOT assume that a locally unique database key, transport message identifier or client-generated value is globally unique without evidence that the applicable contract establishes that property.

An event identifier MUST NOT be reused for a different event, payload, actor, subject, business occurrence or materially different event meaning.

An event identifier MUST remain stable across delivery retries, synchronization, migration and authorized replay of the same historical event.

A new business occurrence MUST receive a new event identity. Re-delivery or reprocessing of an existing occurrence MUST NOT silently create a new occurrence.

### 5.2 Canonical comparison and integrity inputs

A receiver MUST compare repeated event identity using a versioned, unambiguous canonical representation defined for the applicable event contract family.

The canonical comparison contract MUST identify:

- The event identity and contract version.
- The fields that define event meaning and identity-bearing content.
- The actor, subject, resource and authority context required by the event contract.
- The provenance and timestamp fields whose integrity must be preserved.
- The integrity metadata and any referenced evidence required for comparison.
- The treatment of absent, null, defaulted, normalized and unknown fields.
- The handling of unsupported versions and ambiguous representations.

Canonicalization MUST be deterministic across conforming implementations for the same supported contract version and semantically equivalent input.

Implementations MUST NOT silently discard, reorder, normalize or substitute security-critical or identity-bearing content in a way that makes materially different events compare as equivalent.

The canonical representation and integrity inputs MUST be versioned. A change that can alter duplicate classification or integrity results requires compatibility analysis and governed change control.

The selected serialization, hash algorithm, signature envelope and cryptographic suite remain subject to the applicable governance decisions, including UEP-ADR-008. This ADR does not select those values.

### 5.3 Duplicate classification

A receiver MUST distinguish at least the following cases:

1. Same event identifier and equivalent canonical content: a repeated delivery of the same event.
2. Same event identifier and different canonical content: an integrity conflict.
3. Different event identifiers representing potentially equivalent business actions: a possible business-level duplicate requiring domain rules.
4. Same event identifier with unsupported or unverifiable canonicalization: an indeterminate integrity outcome.

A receiver MUST NOT classify a same-identifier, different-content event as an ordinary duplicate.

An indeterminate comparison MUST NOT be silently accepted as equivalent. It MUST follow the declared pending, rejection or quarantine behavior for the applicable contract and risk.

### 5.4 Idempotent business effects

Processing repeated delivery of the same event MUST NOT repeat a material business effect.

Idempotency MUST be enforced at the authoritative domain boundary. Client-side suppression, transport deduplication or broker-level delivery guarantees alone are insufficient.

The receiver MUST coordinate event identity recognition, authorization and the material business effect so that concurrent retries cannot independently commit duplicate effects.

Where the authoritative store supports a suitable atomic transaction, identity recognition and the protected business effect SHOULD be committed within that transaction.

Where a single transaction is not available, the implementation MUST provide an equivalent mechanism with explicit recovery, fencing or reservation semantics, durable effect state and observable handling of uncertain outcomes. Such a mechanism MUST prevent a retry from repeating an effect merely because the sender did not receive confirmation.

The implementation MUST define the behavior for:

- Concurrent delivery of the same event.
- Process termination before commit.
- Process termination after commit but before acknowledgement.
- Lost, delayed or duplicated acknowledgements.
- Recovery after an uncertain outcome.
- Expired processing reservations or leases.
- Reconciliation of partially completed external effects.

An operation whose outcome is uncertain MUST be reconciled against authoritative effect state before a retry can repeat the business effect.

### 5.5 Ordering evidence and time

The fields occurred_at, recorded_at and received_at MUST remain distinct and retain their declared meanings.

- occurred_at represents the asserted time of the event occurrence.
- recorded_at represents the time the originating system recorded the event.
- received_at represents the time a receiving system received the event.

Implementations MUST preserve the source and provenance of timestamps. They MUST NOT silently replace event-time evidence with server arrival time.

A timestamp alone MUST NOT establish causal order, trusted chronology or authorization validity.

Device sequence, aggregate version, causation, correlation, workflow sequence and other ordering evidence MUST retain their own declared semantics and provenance.

Clock uncertainty, clock correction and missing or contradictory time evidence MUST be handled according to the applicable domain and offline authorization contracts. An implementation MUST NOT invent a reliable total order from uncertain clocks.

### 5.6 Ordering scope and domain profiles

A domain authority MUST declare the ordering scope required for each event contract or workflow. Examples include per aggregate, per learner record, per device stream or per workflow.

A domain profile MUST define:

- The ordering scope and relevant authority.
- The ordering evidence accepted by that domain.
- Whether monotonic versions or sequence constraints apply.
- The behavior for missing, repeated, stale or out-of-order evidence.
- The handling of concurrent updates and causally dependent events.
- The permitted pending, acceptance, rejection and quarantine outcomes.
- The resolution and escalation authority.
- The profile version and compatibility rules.

UEP MUST NOT imply a universal total order across unrelated events or independent institutional authorities.

An event received out of order MUST be handled under the declared domain profile. Transport arrival order MUST NOT silently override domain chronology or authority.

A domain MUST NOT use last-write-wins for a protected or high-impact record unless an explicit, approved domain contract establishes why that resolution is safe, identifies the accountable authority and defines the evidence and audit requirements.

### 5.7 Replay semantics and authorization

Replay MUST preserve the original event identifier, event content, provenance, source timestamps and historical authorization evidence.

A delivery retry, synchronization retry, recovery reprocessing and an intentionally initiated administrative replay MUST be distinguishable in operational evidence.

Replay MUST NOT silently create a new business occurrence, rewrite historical evidence or bypass current validation, domain acceptance and applicable authorization requirements.

A replay operation MUST be authorized at a trusted boundary using server-resolved actor, tenant, institution, resource, purpose, action and policy context as applicable. The replay decision MUST consider the authority of the actor initiating replay, the target domain, the requested operation and its impact.

A valid event signature, trusted device identity, preserved event-time grant or historical authorization decision MUST NOT independently authorize an administrative replay or a new protected business effect.

Production replay MUST be subject to explicit governance-defined controls for:

- Who or what may request replay.
- Which event classes and authority scopes may be replayed.
- Whether independent approval or dual control is required.
- Rate limits, batch limits and abuse prevention.
- Operator identity and accountability.
- Reason, purpose and supporting evidence.
- Separation of duties where required.
- Audit, monitoring, alerting and review.
- Failure, cancellation and recovery behavior.

Replay authorization MUST NOT be inferred from access to a queue, database, backup, administrative console or transport credential.

Unauthorized, unapproved, out-of-scope or excessive replay attempts MUST be denied or otherwise handled according to the applicable security policy and MUST produce the required audit evidence.

Exact approval roles, rate limits and operational thresholds remain open governance decisions.

### 5.8 Conflict preservation and resolution

A same-identifier, different-content conflict MUST be preserved as an integrity conflict. Both the original and conflicting evidence MUST remain available under applicable privacy, retention and access controls.

A conflict MUST be rejected or quarantined from ordinary acceptance until the responsible authority determines the permitted disposition.

A receiver MUST NOT resolve an integrity conflict through last-write-wins, arrival order, silent overwrite or automatic replacement.

For competing valid events with different identifiers, the responsible domain authority MUST apply its declared conflict profile. The profile MUST identify classification, evidence preservation, resolution authority, escalation, correction and appeal or review behavior where applicable.

A resolution MUST be recorded as a traceable decision or compensating/superseding event. It MUST NOT erase the original evidence or silently rewrite the event history.

A technical custodian, message broker, integration provider or hosting operator MUST NOT acquire domain resolution authority merely by receiving or storing conflicting events.

### 5.9 Causality and correlation

causation_id and correlation_id MUST be treated as distinct.

causation_id identifies a declared causal predecessor where applicable. correlation_id groups related work or events within a declared workflow or interaction.

Neither field replaces event_id. Neither independently proves chronology, authorization, ownership or business acceptance.

Implementations MUST preserve the provenance and declared semantics of these relationships. Missing, cyclic, contradictory or unavailable causal evidence MUST be handled according to the applicable domain contract rather than silently inferred.

### 5.10 Lifecycle and acceptance

Implementations MUST distinguish the relevant event and processing lifecycle states. At minimum, the contract MUST preserve the distinction among:

- Created or locally recorded.
- Queued.
- Transmitted.
- Received.
- Pending validation or reconciliation.
- Accepted.
- Rejected.
- Quarantined.
- Superseded.

A contract MAY define additional states and transitions. It MUST define the permitted transitions, accountable authority and evidence for each transition.

Transport receipt MUST NOT be represented as domain acceptance. Domain acceptance MUST NOT be represented as successful completion of a protected business effect unless the authoritative commit has occurred.

Rejected or quarantined evidence MUST remain distinguishable from accepted institutional truth.

### 5.11 Corrections and supersession

Corrections to an accepted event MUST preserve the original event and its history.

Where correction is permitted, the responsible domain MUST use an explicitly linked correction, compensating or superseding event, or another governed append-preserving mechanism.

A correction MUST identify its authority, reason, relationship to the prior event and effective scope. It MUST NOT silently change the original event identifier or erase provenance.

The domain contract MUST define how dependent records and downstream projections respond to correction or supersession.

### 5.12 Authority and ownership

Every protected operation MUST be evaluated at a trusted authorization boundary using server-resolved context and applicable policy.

No tenant identifier, institution identifier, role, relationship, credential, device identity, signature, event identifier or model output supplied by an untrusted party independently establishes authority.

The record-owning institution MUST remain explicit wherever authoritative institutional records are involved. Technical custody, hosting, integration, transport or participation MUST NOT silently transfer ownership or decision authority.

Replay, conflict resolution and reconciliation MUST respect tenant and institutional isolation, accountable domain authority and the applicable authorization contract.

## 6. Security, authorization and offline boundary

Implementations MUST apply this ADR consistently with the UEP Constitution and applicable identity, tenancy, authorization, cryptographic, event, audit, privacy, safeguarding and offline contracts.

Authentication MUST remain distinct from authorization. A valid signature proves only the applicable cryptographic statement; it does not independently establish the real-world identity, authority or permitted purpose of the actor.

Historical event-time authorization evidence MUST be preserved as evidence of the conditions asserted or verified when the event was created. It MUST NOT be rewritten merely because authority later changes.

A receiving authority MUST separately determine whether an event may be accepted under its current reconciliation rules, record ownership, integrity requirements and applicable revocation policy.

A new protected operation or commit MUST be evaluated under the applicable current authorization and commit-time enforcement contract, including UEP-ADR-019 where applicable.

Implementations MUST distinguish:

1. Authorization to create an event at event time.
2. Authorization to transmit or submit evidence, where required.
3. Authorization to initiate an administrative replay.
4. Authority to accept or reject evidence during reconciliation.
5. Authorization to perform a new protected operation or commit.

These decisions MUST NOT be collapsed into a single signature check or historical Permit result.

An offline event whose event-time authorization cannot be established MUST retain its available evidence and follow the declared pending, quarantine, rejection and escalation rules. It MUST NOT be silently promoted to accepted institutional truth.

## 7. Lifecycle, failure and recovery behavior

Implementations MUST define lifecycle transitions, expiry, revocation, correction, rejection, quarantine, supersession and recovery behavior for the applicable event contract.

Unknown, incomplete, conflicting or unverifiable evidence MUST NOT be silently promoted to permission or authoritative institutional truth.

Where an outcome is uncertain, the implementation MUST preserve the uncertainty and reconcile against the authoritative owner or provider before retrying or reporting completion.

Recovery MUST preserve event identity, provenance, authorization evidence, conflict evidence and authoritative effect state. Restoration from a backup or replica MUST NOT silently reinstate superseded records, revoked authority or stale processing reservations.

Implementations MUST define bounded recovery behavior for interrupted processing, partial external effects, unavailable dependencies and inconsistent replicas.

Failure behavior MUST be observable and auditable without collecting unnecessary personal data or unrestricted payload copies.

## 8. Interoperability and compatibility

Implementations MUST expose the event contract identity and version applicable to each event.

They MUST preserve required identifiers, canonical comparison semantics, timestamps, provenance, authorization evidence, lifecycle meaning and domain profile identity across integrations, synchronization, migration and recovery.

Unsupported versions, ambiguous canonical representations or unknown security-critical semantics MUST fail safely under the applicable contract.

Independent implementations MUST be able to verify canonical comparison and required event semantics using published, versioned test vectors and conformance requirements without depending on OmniEd source code.

Vendor-specific extensions MAY add capabilities but MUST NOT redefine mandatory UEP semantics, bypass trusted authorization boundaries or weaken constitutional invariants.

A compatibility change that can alter identity, duplicate classification, ordering, replay authorization or conflict outcomes MUST be versioned and assessed for cross-implementation impact.

## 9. Privacy and data protection

Implementations MUST apply purpose limitation, data minimization, classification, access restriction, retention and disposition requirements applicable to the data and jurisdiction.

Event evidence, conflict records, replay requests, operator records and diagnostic telemetry MUST be protected according to their data classification and accountable ownership.

Operational logs MUST NOT collect unnecessary personal data, secrets, unrestricted payload copies or credentials.

Retention and disposition rules MUST account for authoritative stores, caches, replicas, backups, quarantined evidence, legal holds and applicable rights requests. Append-preserving event history does not remove the obligation to apply approved retention, restriction, anonymization or disposition requirements.

Access to event evidence MUST be independently authorized. Database administration, transport custody or replay capability MUST NOT imply unrestricted authority to read institutional records.

## 10. Verification and conformance

Conformance MUST test observable behavior, security properties and recovery outcomes, not merely schema validity or successful transport responses.

A conforming implementation MUST demonstrate at least the following scenarios:

1. An identical event is delivered repeatedly, including concurrently; the authoritative material business effect occurs once.
2. The same event_id arrives with modified identity-bearing content; the receiver preserves both evidence items, records an integrity conflict and prevents the altered event from being accepted as an ordinary duplicate.
3. Different implementations process the same versioned canonical test vectors and produce identical comparison results; ambiguous or unsupported representations fail safely.
4. An event created offline arrives after a later event; the domain applies its declared ordering profile rather than trusting arrival order.
5. A replay is run after recovery; original event identity and provenance remain intact and no duplicate grading, payment, enrollment or handover effect occurs.
6. Two concurrent updates conflict; the domain preserves both versions and applies its declared resolution or escalation workflow.
7. A replay request from an unauthorized actor or outside the actor scope is denied and produces required audit evidence.
8. A production replay requiring approval cannot proceed without the declared approval evidence and accountable operator context.
9. Replay attempts exceeding the applicable rate or batch controls are blocked or safely limited and are observable.
10. A replay after membership, device or grant revocation preserves historical event-time evidence but does not bypass current replay authorization or reconciliation rules.
11. A valid event signature with an unauthorized actor or prohibited purpose does not establish permission to perform the requested operation.
12. A receiving system loses acknowledgement after committing an event; a retry reconciles the authoritative effect state and does not repeat the effect.
13. A process fails between event identity recognition and business-effect completion; recovery does not create a duplicate or falsely report completion.
14. A stale, unsupported or ambiguous domain ordering profile is not silently applied to a protected operation.
15. A same-identifier, different-content event is quarantined or rejected and cannot be resolved through arrival order or last-write-wins.
16. A correction or superseding event preserves the original event, provenance and traceable relationship.
17. An event with uncertain event-time authorization remains pending, quarantined or rejected under the declared policy and is not silently accepted.
18. Cross-tenant and cross-institution replay, conflict inspection and reconciliation attempts are blocked unless explicitly authorized by the applicable authority contract.

Additional conformance tests MUST cover malformed contracts, unsupported versions, duplicate identifiers, canonicalization boundary cases, event ordering boundaries, clock uncertainty, revoked credentials, key lifecycle failures, audit evidence, privacy controls, failure injection, replica recovery and independent cross-implementation interoperability.

## 11. Alternatives considered

### 11.1 Leave behavior implementation-defined

Rejected. Unspecified behavior would permit incompatible interpretations across vendors and institutions, particularly at security, ownership, lifecycle, ordering and failure boundaries.

### 11.2 Delegate the decision entirely to OmniEd

Rejected. UEP must remain independently implementable. OmniEd may provide a reference implementation but cannot be the sole source of protocol authority or conformance evidence.

### 11.3 Treat transport delivery guarantees as sufficient

Rejected. Transport-level delivery and deduplication cannot alone guarantee that an authoritative business effect occurs once, particularly across retries, concurrent processing, external effects and recovery.

### 11.4 Use last-write-wins as a universal conflict policy

Rejected. Arrival order and timestamps do not establish institutional authority or safe resolution. Domain-specific conflict rules and accountable decision authority are required.

### 11.5 Mandate one vendor or technology

Rejected unless a future, separately governed profile demonstrates a genuine interoperability or safety necessity. UEP defines required properties and evidence rather than binding the protocol to one stack.

## 12. Consequences

### Positive consequences

- Independent implementations have a more precise and testable event contract.
- Duplicate processing and uncertain retries are addressed at the authoritative business-effect boundary.
- Replay is separated from ordinary delivery and governed as an authorized operation.
- Event-time evidence is preserved without allowing historical authorization to bypass current controls.
- Domain ordering and conflict authority remain explicit.
- Interoperability can be tested with shared canonical test vectors.
- Recovery, reconciliation and audit expectations are more observable and consistent.

### Costs and trade-offs

- Implementers must maintain additional metadata, lifecycle handling, atomicity or equivalent recovery controls and conformance tests.
- Domain authorities must define and maintain versioned ordering and conflict profiles.
- Production replay requires operational controls, accountable roles and review.
- Governance must resolve canonicalization, cryptographic, retention and operational policy questions.
- Some implementation choices remain intentionally open until threat, legal, operational or interoperability evidence is available.

## 13. Open questions requiring governance

The following decisions remain open. This ADR does not invent universal values or treat an implementation choice as an approved protocol requirement.

1. Canonical serialization, versioning and integrity inputs for each event contract family, including treatment of optional, null, normalized and unknown fields.
2. Event identifier uniqueness domains, identifier construction and collision handling across independent implementations.
3. Domain-specific ordering profiles, monotonic aggregate version requirements and the authority responsible for publishing and changing each profile.
4. Conflict classification, quarantine retention, operator workflow, escalation, appeal and correction requirements by domain.
5. Production replay authorization, approval or dual-control requirements, rate limits, batch limits and operator accountability.
6. Cryptographic integrity, signature envelope, approved cryptographic suites and key lifecycle dependencies.
7. Treatment of offline event-time authorization evidence when the issuing grant, device, actor or authority is later revoked or cannot be verified.
8. Retention, legal-hold, privacy and disposition requirements for duplicate, rejected, quarantined, replay and conflict evidence.
9. Atomicity and recovery conformance expectations where a business effect spans multiple authoritative systems or external providers.
10. Compatibility, migration and retirement rules for canonicalization and domain profile versions.

These questions MUST be resolved through the applicable governance and profile-maintenance processes. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Decision accountability and closure evidence

The following assignments identify accountable subject-matter domains for preparing evidence. They do not designate a formal approving authority. Approval remains subject to the applicable UEP governance process.

| Open decision | Accountable subject-matter domain | Minimum closure evidence |
|---|---|---|
| 1. Canonical serialization and integrity inputs | Event and Audit; Cryptographic Lifecycle | Versioned canonicalization specification, event-family integrity-input definitions, treatment of optional and unknown fields, test vectors and independent cross-implementation results |
| 2. Event identifier uniqueness and collision handling | Identity; Event and Audit; Interoperability | Declared uniqueness domains, identifier construction and collision rules, scope analysis, migration behavior and independent conformance tests |
| 3. Domain ordering profiles | Event and Audit; Accountable Domain Authorities | Versioned domain profiles, ordering evidence and scope, monotonicity rules where needed, stale or out-of-order behavior and deterministic test vectors |
| 4. Conflict handling and quarantine | Accountable Domain Authorities; Event and Audit; Privacy | Conflict classifications, quarantine and retention rules, accountable resolution roles, escalation and correction procedures, privacy review and audit evidence |
| 5. Production replay controls | Security and Authorization; Event and Audit; Operations | Threat model, authorization and approval rules, rate and batch controls, operator accountability, separation-of-duties analysis, audit requirements and abuse-case tests |
| 6. Cryptographic integrity and key lifecycle | Cryptographic Lifecycle; Security Architecture | Versioned integrity and signature specifications, approved algorithm and key-lifecycle decisions, interoperability vectors, rotation and compromise procedures and independent security review |
| 7. Offline authorization evidence | Authorization and Policy; Offline Runtime; Safeguarding | Event-time evidence requirements, revocation and reconciliation rules, pending/quarantine/rejection behavior, escalation roles and tests for unavailable or unverifiable authority |
| 8. Retention and disposition | Privacy and Data Protection; Records Governance; Applicable Legal Review | Data-category and jurisdiction mapping, approved schedules, legal-hold and rights-request procedures, replica and backup coverage and auditable disposition evidence |
| 9. Distributed business-effect recovery | Reliability and Resilience; Accountable Domain Authorities; Event and Audit | Failure model, atomicity or equivalent recovery contract, uncertain-outcome reconciliation, fencing or reservation rules where applicable, failure-injection tests and evidence of no duplicate effects |
| 10. Compatibility and profile lifecycle | Interoperability; Event and Audit; Accountable Domain Authorities | Version compatibility policy, migration and retirement procedures, downgrade and substitution protections, cross-version test vectors and independent conformance evidence |

A decision is not closed merely because a proposal, implementation or test exists. Its accountable subject-matter domains MUST provide the required evidence, applicable dependencies MUST be reconciled, and the designated governance authority MUST record the decision, approval scope and effective version.

Where evidence is incomplete, contradictory or unreviewed, the decision remains open.

## 15. Dependencies and related decisions

This ADR depends on and must be reconciled with:

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Reliability and Resilience Architecture.
- UEP Safeguarding Architecture.
- UEP-ADR-002 — Tenant and Institutional Ownership.
- UEP-ADR-004 — Event Envelope.
- UEP-ADR-005 — Authorization and Policy Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format, Scope, Freshness and Revocation.
- UEP-ADR-008 — Cryptographic Lifecycle.
- UEP-ADR-009 — Privacy, Retention and Data Rights.
- UEP-ADR-012 — Local Runtime and Edge Deployment Profile.
- UEP-ADR-019 — Authorization Revocation Consistency and Commit-Time Enforcement.
- UEP Offline and Synchronization Architecture.

The referenced documents retain their own document and decision statuses. Their inclusion does not imply approval or transfer of authority.

## 16. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security, privacy, safeguarding and interoperability impacts where applicable, and resolution or explicit governance disposition of open questions.

The approval record MUST identify the approved version, decision scope, approving authority, decision date, conditions and any accepted residual risks.

Any material change to normative requirements, event identity, canonical comparison, authority boundaries, replay controls, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed.

Editorial changes that do not alter meaning MAY follow the established editorial process.

This ADR remains proposed until its approval is recorded. No implementation, test result or traceability update independently changes that status.

## 17. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-006 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR.

A valid event identifier, signature, transport acknowledgement, historical authorization result or successful replay request MUST NOT independently establish domain acceptance, current authorization or completion of a protected business effect.

Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-006.*
