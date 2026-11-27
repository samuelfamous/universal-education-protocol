# UEP Canonical Lifecycle Semantics and State Transitions

**Document ID:** UEP-LIFECYCLE-SEMANTICS
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Open — governance confirmation required
**Authority:** Universal Education Protocol architecture, subject to UEP governance approval
**Scope:** Universal lifecycle terminology and cross-domain transition semantics
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided

---

## 1. Purpose

This specification establishes shared lifecycle terminology and transition principles for implementations of the Universal Education Protocol (UEP).

It prevents ambiguous state names from creating incompatible interpretations across independently developed systems, institutional workflows, integrations and domains.

It defines:

- Canonical lifecycle terms.
- The distinction between receipt, acceptance, execution and completion.
- Object-specific state ownership.
- Transition authority and evidence.
- Asynchronous and indeterminate outcomes.
- Cancellation, rejection, expiry, suspension and supersession.
- Offline and reconciliation behavior.
- Cross-domain lifecycle interoperability.
- Verification and conformance requirements.

This specification does not impose one universal state machine on all UEP objects.

Each domain remains responsible for defining its own authoritative lifecycle, valid transitions, transition authority and completion criteria.

## 2. Problem statement

The same lifecycle word may appear in multiple contexts while representing materially different facts.

For example:

- A command may be accepted for processing without being executed.
- An event may be accepted into an authoritative domain record.
- A receiving safeguarding party may accept responsibility without physical handover being complete.
- A receiving institution may accept a data exchange without acquiring record ownership.
- A notification may be acknowledged without the requested action being performed.

If implementations treat these states as interchangeable, they can manufacture institutional certainty that the underlying evidence does not support.

A shared lifecycle vocabulary is therefore necessary for interoperability, auditability and safe institutional operations.

## 3. Normative language

The terms MUST, MUST NOT, REQUIRED, SHOULD, SHOULD NOT and MAY are interpreted as normative requirements.

A requirement in this document applies within the scope of the lifecycle contract it governs.

A domain specification may impose stricter requirements but MUST NOT weaken applicable UEP constitutional or mandatory requirements.

## 4. Foundational lifecycle principles

### 4.1 Lifecycle belongs to an identified object

Every lifecycle state MUST refer to an identifiable object, workflow or process.

A state MUST NOT be interpreted without knowing:

- Object identity.
- Object type.
- Owning domain.
- Applicable lifecycle definition.
- Current state.
- Transition authority.
- Relevant evidence.
- Applicable policy and contract version.

### 4.2 One authoritative lifecycle owner

Every authoritative object lifecycle MUST have an identifiable accountable owner.

Other domains may maintain projections or workflow references, but MUST NOT independently change the authoritative lifecycle.

### 4.3 State changes require authorized transitions

A transition MUST be permitted by the object's lifecycle definition and applicable authorization policy.

A valid state name alone does not prove that a transition was authorized.

### 4.4 State does not replace evidence

A state is a governed representation of an outcome.

Where a transition requires evidence, the implementation MUST preserve the evidence and its provenance.

### 4.5 No inferred completion

Completion MUST NOT be inferred from:

- A request being created.
- A message being sent.
- A transport receipt.
- A notification being delivered.
- A recipient acknowledging a notification.
- A scheduled time arriving.
- A device reporting physical presence.
- A workflow timeout.
- A successful API response that does not establish the business outcome.

## 5. Canonical lifecycle terminology

The following terms have shared meanings. Their exact application remains subject to the relevant object lifecycle.

### 5.1 Created

An identifiable object or request has been recorded by its originating system.

Creation does not establish acceptance, authorization, execution or completion.

### 5.2 Submitted

An actor or system has presented an object or request to a receiving authority for evaluation or processing.

Submission does not prove that the receiver has received or accepted it.

### 5.3 Received

The receiving transport or system has evidence that the submitted content arrived.

Receipt does not establish domain validation, authorization or acceptance.

### 5.4 Acknowledged

An identified recipient or system has acknowledged a defined receipt, notification or interaction.

Acknowledgement MUST identify what was acknowledged.

Acknowledgement MUST NOT automatically mean approval, acceptance, authorization, execution or completion.

### 5.5 Validated

The responsible authority has evaluated the object against the applicable validation rules.

Validation may establish structural, semantic, integrity or policy compliance, depending on the contract.

Validation alone does not necessarily establish acceptance.

### 5.6 Accepted

An identified authority has accepted an object or responsibility for a specifically defined purpose.

Every use of accepted MUST identify:

- The object or responsibility accepted.
- The accepting authority.
- The scope of acceptance.
- The effective time.
- The applicable policy or contract.
- The resulting obligation.

Acceptance MUST NOT imply completion unless the governing lifecycle explicitly defines acceptance as its completion condition.

### 5.7 Authorized

The applicable policy authority has issued an authorization decision permitting a defined action under a defined scope and context.

Authorization does not prove that the action was executed.

### 5.8 Started

An authorized or otherwise permitted process has begun execution.

Started does not establish successful execution or completion.

### 5.9 Pending

A required decision, processing step or outcome remains outstanding.

Pending MUST identify the relevant unresolved responsibility or operation where that information is available.

### 5.10 Completed

The authoritative owner has established that all required completion conditions for the identified object or operation have been satisfied.

Completion MUST be supported by the evidence required by the governing lifecycle.

### 5.11 Rejected

The responsible authority has refused the submitted object, request or proposed transition.

Rejection MUST preserve the decision authority, reason or reason category, time and relevant evidence, subject to privacy requirements.

Rejection does not imply that the underlying event or submission never occurred.

### 5.12 Cancelled

An authorized lifecycle action has ended an object or process without completing its originally intended outcome.

Cancellation MUST preserve the prior state and cancellation evidence.

Cancellation MUST NOT erase already completed external effects.

### 5.13 Expired

A defined validity period has ended.

Expiry does not prove completion, cancellation, safe transfer or successful execution.

### 5.14 Suspended

An authorized action has temporarily restricted further progression or use of an object.

Suspension MUST identify its scope, authority, reason and applicable review or reactivation conditions.

### 5.15 Superseded

A newer authorized object, version or decision replaces an earlier one for the defined purpose.

Supersession MUST preserve the relationship to the earlier object and MUST NOT silently erase historical evidence.

### 5.16 Indeterminate

Available evidence cannot establish whether the relevant operation succeeded or failed.

Indeterminate MUST NOT be represented as successful completion or definitive failure.

The responsible domain MUST define reconciliation or investigation behavior.

## 6. Context-specific acceptance semantics

The word accepted MUST always be interpreted within its named lifecycle.

| Context | Meaning of accepted | What it does not prove |
|---|---|---|
| Command | Receiving domain accepts responsibility for processing | Execution or business completion |
| Event | Authoritative domain accepts the event under its validation and acceptance rules | That every downstream consumer processed it |
| Safeguarding responsibility | Authorized receiving party accepts the defined responsibility | Physical handover or completed transfer |
| Data exchange | Recipient accepts the defined exchange or receipt | Record ownership transfer or unrestricted future use |
| Institutional enrollment | The designated authority accepts the relevant enrollment decision or workflow stage | Establishment of every required UEP relationship unless separately confirmed |
| Notification | Acknowledgement by a recipient where the communication contract defines this state | Completion of the requested action |
| Financial payment | A payment provider or financial authority confirms a defined payment state | Settlement, allocation or satisfaction of every institutional obligation |

Implementations MUST preserve the context when exchanging or displaying an accepted state.

A generic accepted value MUST NOT be used to infer another lifecycle's acceptance semantics.

## 7. Lifecycle ownership and authority

Each authoritative lifecycle MUST define:

1. Owning domain.
2. Authoritative object identifier.
3. Permitted states.
4. Permitted transitions.
5. Authorized transition actors.
6. Required policy evaluation.
7. Required evidence.
8. Effective-time semantics.
9. Failure and indeterminate behavior.
10. Correction and supersession behavior.
11. Retention and audit requirements.
12. Interoperability representation.

A consuming domain MUST NOT manufacture a transition in another domain's authoritative lifecycle.

A workflow orchestrator may request or coordinate a transition but MUST NOT claim that the authoritative transition occurred without evidence from the owning domain.

## 8. State-transition contract

Every authoritative transition MUST define:

- Source state.
- Target state.
- Trigger.
- Authorized actor or service principal.
- Applicable authorization policy.
- Required preconditions.
- Required evidence.
- Effective time.
- Recorded time.
- Resulting obligations.
- Failure behavior.
- Idempotency behavior.
- Audit and provenance requirements.

A transition MUST be rejected or held when required authorization or evidence cannot be established.

The implementation MUST preserve the reason a transition was rejected, held or found indeterminate, subject to applicable privacy restrictions.

## 9. Asynchronous operations

An asynchronous operation MUST distinguish transport-level receipt from domain-level acceptance and final outcome.

The following is a conceptual example, not a universal state machine:

`submitted → received → accepted → pending → completed`

A receiving domain MAY instead reject a request, determine that it is invalid, or return an indeterminate result.

An accepted asynchronous operation MUST provide a means to identify its current status or obtain its eventual outcome.

A timeout MUST NOT be interpreted as proof of failure or completion.

## 10. Indeterminate outcomes and reconciliation

When an operation is indeterminate:

1. Preserve the original operation identity.
2. Preserve all available request and response evidence.
3. Record the uncertainty.
4. Prevent an unsafe assumption of success or failure.
5. Initiate the domain-defined reconciliation process.
6. Evaluate whether a retry is safe.
7. Preserve the final reconciliation decision and its authority.

A retry MUST use the original idempotency identity where the governing contract requires it.

An implementation MUST NOT create a second material business effect merely because the first response was lost.

## 11. Cancellation and reversal

Cancellation and reversal are different operations.

Cancellation ends an eligible process before its intended completion, subject to the applicable lifecycle.

Reversal compensates for or counteracts a previously recorded effect.

Where a business effect has already occurred, the implementation MUST use the appropriate domain-defined reversal, correction or compensating operation.

A completed financial posting, accepted institutional event or completed responsibility transfer MUST NOT be silently erased by changing its status to cancelled.

## 12. Correction and supersession

Corrections MUST preserve the original evidence where the applicable retention and legal rules require it.

A correction MUST identify:

- Original object or decision.
- Correcting object or event.
- Authorized correcting actor.
- Reason or reason category.
- Relevant evidence.
- Effective time.
- Recorded time.
- Resulting authoritative state.

Supersession MUST retain traceability to the superseded object.

A correction MUST NOT silently rewrite the historical actor, originating institution, original event identity or provenance.

## 13. Time semantics

Lifecycle implementations MUST distinguish, where applicable:

- `occurred_at`: when the represented real-world occurrence happened.
- `submitted_at`: when the originating actor or system submitted the object.
- `received_at`: when the receiving system received it.
- `recorded_at`: when the authoritative record was persisted.
- `effective_at`: when the authorized state or decision takes effect.
- `completed_at`: when the governing completion conditions were established.

These timestamps MUST NOT be treated as interchangeable.

A device clock or client-supplied timestamp MUST NOT automatically be treated as trusted time evidence.

Where time uncertainty affects authorization, validity or ordering, the implementation MUST apply the relevant UEP time and risk rules.

## 14. Offline lifecycle behavior

Offline operation MUST preserve the distinction between locally recorded evidence and authoritative domain acceptance.

A locally recorded operation MUST NOT automatically be represented as centrally accepted or completed.

When connectivity returns, the receiving authority MUST evaluate:

- Original object identity.
- Actor and device provenance.
- Institutional ownership.
- Event-time authorization.
- Applicable policy and grant validity.
- Integrity.
- Idempotency.
- Domain-specific lifecycle preconditions.
- Conflicts and ordering requirements.

The reconciliation result MUST preserve rejected, quarantined, accepted, superseded and unresolved evidence according to the relevant domain contract.

Offline submission MUST NOT silently bypass an authoritative transition requirement.

## 15. Cross-domain workflow coordination

A workflow may require several independently owned transitions.

For example, enrollment may involve:

1. Application submission.
2. Institutional review.
3. Admission decision.
4. Enrollment acceptance.
5. Establishment of a canonical institutional relationship under UEP.
6. Course or program registration.
7. Notification to the learner or authorized family recipient.

These steps MUST retain their separate authority and evidence.

A workflow orchestrator MUST NOT report overall completion while a required authoritative operation remains pending, rejected or indeterminate.

Where partial completion is permitted, the workflow MUST expose that fact accurately.

## 16. Safeguarding lifecycle requirements

Safeguarding lifecycle semantics require especially strict separation of states.

At minimum, implementations MUST distinguish:

- Scheduled pickup.
- Collector presence.
- Identity verification.
- Authorization verification.
- Receiving-party acceptance.
- Physical handover.
- Completed responsibility transfer.

A scheduled pickup is not physical presence.

Physical presence is not pickup authorization.

Notification delivery is not acknowledgement.

Acknowledgement is not authorization.

Authorization is not physical handover.

A physical handover is not necessarily a completed institutional responsibility transfer unless all required evidence and transition conditions are satisfied.

A CST alert MUST remain subject to the mandatory room-level safeguarding and persistent physical alert requirements.

An outage or offline state MUST NOT silently authorize release or mark an unresolved handover as completed.

## 17. Financial lifecycle requirements

Financial domains MUST distinguish:

- Assessment of an obligation.
- Invoice or charge creation.
- Payment instruction.
- Provider receipt.
- Payment confirmation.
- Settlement.
- Allocation.
- Ledger posting.
- Reconciliation.
- Refund or reversal.

Payment confirmation MUST NOT automatically mean settlement.

Settlement MUST NOT automatically mean allocation.

A financial obligation MUST NOT be marked satisfied unless the authoritative financial rules establish that outcome.

Corrections to posted financial entries MUST preserve the required accounting history and use authorized compensating entries or reversals.

## 18. Notification lifecycle requirements

Communication systems MUST distinguish:

- Created.
- Queued.
- Dispatched or sent.
- Transport received.
- Delivered.
- Displayed, where measurable.
- Acknowledged.
- Action completed, where independently established.

Delivery evidence MUST NOT be presented as proof that the recipient understood or acted.

An acknowledgement MUST identify the recipient or authorized actor and the object acknowledged.

A notification service MUST NOT claim completion of an authoritative business operation merely because it successfully delivered a message.

## 19. Data exchange and ownership lifecycle

Data exchange MUST distinguish:

- Exchange requested.
- Source authorization established.
- Exchange prepared.
- Transfer initiated.
- Recipient received.
- Recipient validated.
- Recipient accepted or rejected.
- Reconciliation completed.
- Record ownership transferred, where separately authorized.

A successful data transfer MUST NOT automatically transfer institutional record ownership.

A recipient's acceptance MUST NOT independently authorize onward disclosure or unrestricted use.

Ownership transfer MUST use its own authorized lifecycle and preserve historical ownership and provenance.

## 20. Audit and evidence requirements

Every authoritative lifecycle transition MUST produce evidence appropriate to its risk and domain.

Evidence SHOULD include:

- Object identity.
- Prior state.
- New state.
- Actor or service principal.
- Institutional context.
- Authorization decision reference.
- Policy or contract version.
- Required evidence references.
- Relevant timestamps.
- Source and device provenance where applicable.
- Outcome and failure details.
- Correlation and causation references where applicable.

Audit evidence MUST distinguish attempted transitions from accepted transitions.

A rejected or unauthorized attempt MUST NOT be represented as a successful state change.

## 21. Interoperability and versioning

A lifecycle contract MUST identify its version and the semantics of its states and transitions.

Implementations MUST NOT assume that identical state labels have identical meanings across unrelated object types.

A contract change that changes state meaning, completion criteria, authorization, ownership or transition behavior MUST receive explicit compatibility analysis and version governance.

Unknown mandatory states or security-relevant transitions MUST fail safely.

An implementation MUST NOT silently map an unknown state to completed, accepted or authorized.

## 22. Conformance requirements

A conforming implementation MUST demonstrate:

1. Command acceptance does not imply command completion.
2. Transport receipt does not imply domain acceptance.
3. Notification acknowledgement does not imply business completion.
4. A safeguarding receiving-party acceptance does not imply physical handover.
5. Data exchange acceptance does not transfer record ownership.
6. Payment confirmation does not automatically imply settlement.
7. Timeout produces an indeterminate outcome where the result cannot be established.
8. Duplicate retries do not create duplicate business effects.
9. Corrections preserve required historical evidence.
10. Unauthorized transitions are rejected and audited.
11. Expired authorization does not permit an otherwise unauthorized transition.
12. Offline evidence is not silently promoted to authoritative truth.
13. Unknown mandatory states are not mapped to successful completion.
14. A workflow does not report completion while required authoritative transitions remain unresolved.
15. Superseded objects retain traceability to their predecessors.
16. Lifecycle timestamps preserve their distinct meanings.
17. Cross-domain projections do not silently modify authoritative state.
18. A safeguarding outage does not remove mandatory coverage or authorize release.
19. A financial reversal preserves the required original posting history.
20. A data recipient cannot claim ownership solely from receipt or acceptance.

## 23. Verification scenarios

| Scenario | Expected result |
|---|---|
| Command receives HTTP success but domain rejects it | Domain rejection remains authoritative |
| Response is lost after a financial operation | Result remains indeterminate until reconciled |
| Same command is retried | No duplicate business effect |
| Notification is delivered but not acknowledged | Delivery and acknowledgement remain distinct |
| Parent acknowledges a pickup notification | No automatic learner release |
| Receiving staff accepts responsibility but handover evidence is missing | Transfer remains incomplete |
| Institution accepts an export | Record ownership remains unchanged |
| Payment provider confirms payment but settlement is pending | Obligation follows the applicable financial rules; settlement is not falsely asserted |
| Offline event arrives after a correction | Domain conflict and supersession rules apply |
| Unknown mandatory state is received | Safe failure or quarantine; never assumed complete |
| Unauthorized actor attempts a transition | Transition rejected and audited |
| Workflow orchestrator reports completion too early | Conformance failure |
| Expired delegation is used | Transition denied |
| Clock uncertainty affects authorization | Risk-based safe behavior is applied |

## 24. Alternatives considered

### 24.1 One universal state machine

Rejected because commands, events, notifications, safeguarding transfers, financial operations and data exchanges have different authorities and completion criteria.

### 24.2 Let every implementation define all lifecycle words independently

Rejected because it creates semantic incompatibility and unsafe cross-system assumptions.

### 24.3 Treat accepted as equivalent to completed

Rejected because acceptance frequently establishes responsibility or processing, not the final business outcome.

### 24.4 Use transport status as business status

Rejected because transport delivery does not establish domain authorization, execution or completion.

## 25. Dependencies and related specifications

This specification depends on and must remain consistent with:

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Safeguarding Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Reliability and Resilience Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-004 — Canonical Command, Event and Query Envelope.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-010 — Cross-Institution Data Exchange Authority.
- UEP-ADR-011 — Classroom Safeguarding Terminal Enrollment, Room Binding and Health Contract.
- UEP-ADR-015 — Reliability SLO, RPO and RTO Profiles.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Notification and Communication Architecture.
- OmniEd Financial Architecture.
- OmniEd Safeguarding and Learner Protection Architecture.
- OmniEd People, Admissions, Enrollment and Attendance Architecture.

## 26. Open questions requiring governance

1. Should UEP maintain a machine-readable registry of canonical lifecycle terms?
2. What is the minimum required state-transition metadata for every protocol-level contract?
3. Which lifecycle changes require major contract version changes?
4. What minimum evidence must accompany a completed transition for each risk class?
5. Which lifecycle terms should be reserved for protocol use versus domain-specific use?
6. What conformance test vectors should be mandatory for independent implementations?
7. Which state mappings are permitted when integrating legacy systems?

These questions MUST be resolved through documented governance decisions.

## 27. Proposed decision

UEP SHOULD adopt a shared lifecycle terminology and transition framework while retaining domain-owned state machines.

Every authoritative lifecycle MUST identify its owner, permitted states, transition authority, preconditions, evidence, time semantics, failure behavior and completion criteria.

The word accepted MUST always retain its object-specific meaning.

No implementation may infer authorization, completion, ownership transfer or physical handover from a generic lifecycle label.

## 28. Approval and change control

This document remains proposed and is not an approved UEP protocol decision.

Approval requires:

- UEP constitutional consistency review.
- Domain architecture review.
- Safeguarding review.
- Financial lifecycle review.
- Integration and interoperability review.
- Privacy and audit review.
- Conformance test review.
- Governance approval and effective-version recording.

Changes to canonical lifecycle semantics MUST preserve backward compatibility where possible and MUST define migration and conformance requirements where semantics change.

## 29. Final architectural rule

**UEP MUST preserve the difference between a request, its receipt, its acceptance, its authorization, its execution and its completion.**

Every lifecycle state MUST belong to an identifiable object and an authoritative lifecycle owner.

No acknowledgement, timeout, transport response, workflow projection, device signal or generic state label may manufacture a business outcome that the responsible authority has not established through the required evidence.