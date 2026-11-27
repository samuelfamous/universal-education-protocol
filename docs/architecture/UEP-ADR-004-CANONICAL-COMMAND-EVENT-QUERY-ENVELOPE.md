# UEP-ADR-004 — Canonical Command, Event and Query Envelope

**Document ID:** UEP-ADR-004
**Version:** 0.1.0
**Document status:** Proposed for architecture review
**Decision status:** Open
**Date proposed:** 2026-11-16
**Date decided:** Not yet decided
**Owner:** UEP protocol architecture
**Approver:** UEP governance authority; not yet assigned
**Authority scope:** Universal Education Protocol
**Related requirements:** UEP Constitution; BASE-001 through BASE-015
**Related specifications:** Event and Audit Architecture; Identity and Tenancy; Authorization and Policy; Offline and Synchronization; Integration and Interoperability; Reliability and Resilience
**Supersedes:** None
**Superseded by:** None

---

## 1. Purpose

This ADR defines a proposed common protocol envelope for commands, events and queries exchanged between UEP-conforming components.

Its purpose is to establish consistent message identification, classification, contract identification, version information, contextual metadata, provenance and response correlation without coupling UEP to a particular programming language, serialization format, transport, database, cloud provider or deployment model.

The envelope provides shared protocol structure. It does not replace domain-owned business contracts, event semantics, authorization policies or institutional ownership rules.

This ADR remains Open pending architecture and governance review.

## 2. Context

UEP already establishes that:

- Commands request authorized actions.
- Events represent facts or actions that occurred.
- Queries retrieve authorized information.
- Domain owners control their authoritative records.
- Events have defined identity, provenance, ownership and integrity requirements.
- Client-supplied identity and institutional context are not independently trusted.
- Offline messages require additional authorization, provenance and integrity validation.
- Integration contracts require explicit schemas, versioning, retry and conformance rules.

These requirements are distributed across several specifications. A common envelope is needed to make the shared protocol boundary consistent while preserving the authority of those specifications.

Without an explicit distinction between message classes, an implementation could incorrectly interpret a command as a completed event, treat a query as a mutation, or mistake message receipt for successful business execution.

## 3. Decision status and scope

No final implementation decision is approved by this document.

The following is the proposed architectural direction for review.

The envelope applies to protocol messages exchanged between UEP-conforming components, including:

- Application and platform components.
- Domain services and modules.
- Institutional systems.
- Registered integrations and adapters.
- Local and edge runtimes.
- Offline synchronization components.
- Authorized platform and infrastructure services.

An implementation may use different internal representations, provided that its externally observable protocol behavior satisfies the applicable UEP contracts.

## 4. Message classes

UEP MUST distinguish three primary message classes.

### 4.1 Command

A command requests that an authorized operation be performed.

Examples include:

- Submit an assessment.
- Record attendance.
- Enroll a learner.
- Approve a resource.
- Initiate an authorized responsibility transfer.

A command:

- MUST identify the requested operation.
- MUST identify the target resource or explain why no target resource applies.
- MUST be validated by the authoritative domain.
- MUST be subject to applicable authorization and policy evaluation.
- MUST NOT be treated as proof that the requested operation occurred.
- MUST NOT directly modify authoritative storage owned by another domain.

The owning domain determines whether the command is accepted, rejected, deferred or executed.

### 4.2 Event

An event records a fact or occurrence.

Examples include:

- Assessment submitted.
- Attendance recorded.
- Enrollment completed.
- Resource approval granted.
- Responsibility transfer completed.

An event:

- MUST identify the event occurrence.
- MUST preserve its provenance and ownership context.
- MUST carry applicable event-time and recording-time information.
- MUST satisfy the Event and Audit Architecture.
- MUST NOT independently grant authority to perform the action it describes.

An event may be emitted as a result of a successfully executed command or another valid domain process.

### 4.3 Query

A query requests information from an authorized source.

Examples include:

- Retrieve assessment status.
- Retrieve an attendance summary.
- Retrieve an authorized learner profile.
- Retrieve a resource availability view.

A query:

- MUST identify the requested information or view.
- MUST be subject to applicable authorization.
- MUST NOT mutate authoritative business state.
- MUST respect data classification, purpose limitation and disclosure rules.
- MUST identify whether the returned representation is authoritative or a projection where that distinction matters.

## 5. Shared envelope

The following is the proposed conceptual shared envelope.

| Field | Requirement | Meaning |
|---|---|---|
| message_id | MUST | Unique identifier for the protocol message |
| message_type | MUST | command, event or query |
| protocol_version | MUST | UEP protocol version governing interpretation |
| contract_id | MUST | Stable identifier of the applicable message contract |
| contract_version | MUST | Version of that message contract |
| producer_identity | MUST | Authenticated or verifiable producing component identity |
| created_at | MUST | Time the message was created |
| payload | MUST | Content defined by the applicable message contract |
| correlation_id | SHOULD | Identifier connecting messages within a workflow |
| causation_id | SHOULD | Identifier of the message that caused this message |
| trace_context | MAY | Distributed tracing context |
| context_references | SHOULD | References to applicable tenant, institution, actor and authorization context |

Implementations MAY use a different physical representation, field naming convention or serialization format. The logical meaning and required behavior MUST remain equivalent.

### 5.1 Message identity

message_id identifies one protocol message instance.

It MUST be unique within the identity guarantees of the implementation and MUST NOT be reused for a different message.

A message identifier is not automatically:

- A business record identifier.
- An event occurrence identifier.
- An idempotency key.
- A correlation identifier.
- An authorization decision identifier.

These identifiers serve different purposes and MUST NOT be silently substituted for one another.

### 5.2 Event identity distinction

The Event and Audit Architecture already defines event_id as the identity of an event occurrence.

The proposed shared message_id and existing event_id have different conceptual purposes:

- message_id identifies the protocol message instance.
- event_id identifies the event occurrence.

An implementation MUST preserve event_id semantics and MUST NOT redefine event identity through this ADR.

This ADR does not establish a universal mapping between message_id and event_id. Existing event producers MUST NOT be forced into an implicit identifier substitution or an ungoverned breaking change.

Before the shared message envelope becomes mandatory for an existing event integration, its owner MUST define and approve a versioned compatibility or migration profile. The profile MUST specify the relationship between the existing event envelope and shared message envelope, preserve event_id semantics, define retry and duplicate behavior, preserve provenance and audit history, and establish migration, rollback and conformance requirements.

A compatibility profile MUST NOT redefine event identity or silently change established event semantics. Any transitional mapping MUST explicitly document its scope and limitations.

Event duplicate detection, collision handling and replay behavior remain subject to the Event and Audit Architecture and UEP-ADR-006.

### 5.3 Context references

Context references identify information needed to resolve trusted execution context.

They MAY refer to:

- Tenant context.
- Institutional context.
- Actor context.
- Service or integration identity.
- Authorization evidence.
- Device identity.
- Resource ownership context.

A reference is not proof of authority.

The receiving authority MUST independently establish or validate the applicable context using trusted identity, tenancy, institutional, resource and authorization information.

## 6. Class-specific requirements

### 6.1 Command requirements

A command contract MUST define:

- Command type and stable contract identifier.
- Target resource or operation scope.
- Requested action.
- Applicable preconditions.
- Idempotency behavior where repeated execution is possible.
- Authorization requirements.
- Expected response and error outcomes.
- Owning domain.
- Audit and observability requirements.

A command MAY include an expected resource version or equivalent concurrency precondition.

A command retry MUST preserve the identity of the intended operation according to its idempotency contract.

### 6.2 Event requirements

An event contract MUST comply with the Event and Audit Architecture.

The existing event fields and their meanings remain authoritative, including:

- event_id.
- event_type.
- schema_version.
- record_scope.
- tenant_id.
- origin_institution_id.
- record_owner_institution_id.
- actor_ref.
- source_device_ref.
- occurred_at.
- recorded_at.
- payload.

Applicable additional metadata includes correlation_id, causation_id, received_at, authorization_context_ref, integrity_metadata, provenance_metadata and idempotency_key.

This ADR does not remove, weaken or redefine these existing requirements.

### 6.3 Query requirements

A query contract MUST define:

- Query type and contract identifier.
- Requested resource, collection or view.
- Applicable filters and selection criteria.
- Pagination and result-size limits where applicable.
- Authorization requirements.
- Data classification and disclosure constraints.
- Consistency expectations where relevant.
- Response representation and error outcomes.

A query MUST NOT cause an authoritative business-state transition.

A query that initiates a separate workflow or state change MUST be represented through an appropriate command.

## 7. Response envelope

Responses MUST be distinguishable from requests and MUST identify the message to which they relate.

A response contract SHOULD provide:

- response_id.
- in_reply_to_message_id.
- response_status.
- responded_at.
- result or result reference, where applicable.
- error information, where applicable.
- correlation_id.
- contract and protocol compatibility information.

Every response MUST have a response_id that uniquely identifies that response instance within the producer identity guarantees. A response MUST identify its request through in_reply_to_message_id and preserve applicable correlation and contract context.

The following response outcomes MUST be distinguishable:

| Outcome | Meaning |
|---|---|
| accepted | The accountable receiving domain has accepted responsibility for processing; execution and completion are not established |
| pending | Processing remains outstanding without a final business outcome |
| completed | The owning domain has established successful completion |
| rejected | The authorized receiving authority or owning domain has refused the request or operation |
| indeterminate | Available evidence cannot establish whether the operation completed or failed |

A transport receipt or delivery acknowledgment MUST NOT be interpreted as domain acceptance. Accepted MUST NOT be interpreted as business completion.

Asynchronous contracts MUST define permitted state transitions, status-update identification and ordering, and how callers obtain the eventual outcome. Accepted MAY transition to pending, completed, rejected or indeterminate. Pending MAY transition to completed, rejected or indeterminate.

An indeterminate outcome MUST trigger reconciliation. It MUST NOT be treated as confirmed failure or permission to repeat a potentially non-idempotent operation.

Repeated delivery of the same response_id with identical canonical content MUST be treated as a duplicate. Reuse of that identifier with different canonical content MUST be treated as an integrity conflict and MUST NOT overwrite the earlier response.

Where multiple responses are permitted for one request, each MUST have a distinct response_id and the contract MUST define ordering and reconciliation behavior.

## 8. Error contract

A message contract MUST define machine-readable error classifications.

An error response SHOULD include:

- Stable error code.
- Safe human-readable explanation.
- Related message identifier.
- Correlation identifier.
- Retryability classification.
- Relevant validation failure references.
- Safe recovery guidance.

Error responses MUST NOT expose credentials, cryptographic secrets, private policy attributes or unnecessary personal information.

Implementations MUST distinguish at least:

- Malformed message.
- Unsupported message type.
- Unsupported required protocol version.
- Unsupported contract version.
- Authentication failure.
- Authorization denial.
- Invalid or untrusted context.
- Ownership violation.
- Idempotency conflict.
- Integrity conflict.
- Rate or size limit violation.
- Temporary dependency failure.
- Indeterminate execution outcome.

A timeout MUST be treated as an unknown outcome unless the receiving contract establishes otherwise.

A caller MUST reconcile an uncertain material operation before attempting a retry that could create a duplicate effect.

## 9. Trust and security requirements

The shared envelope MUST NOT become a mechanism for clients or integrations to assert their own authority.

The following rules apply:

1. Authentication MUST establish the identity of the submitting actor or service.
2. Authorization MUST be evaluated against the requested action, resource, purpose and applicable policy.
3. Tenant context MUST be established or verified by trusted server-side mechanisms.
4. Institutional ownership MUST be resolved against authoritative institutional records.
5. Client-supplied actor, tenant, institution and ownership fields MUST be treated as claims until validated.
6. A message signature MUST NOT independently establish authorization.
7. A trusted device identity MUST NOT independently establish the authority of its current user.
8. A valid message MUST NOT bypass domain ownership or institutional approval.
9. Protected query results MUST be authorized before disclosure.
10. Rejected and quarantined submissions MUST preserve required investigation evidence without becoming authoritative business records.

Implementations MUST apply data minimization to message metadata, error responses, logs and traces.

## 10. Idempotency and delivery

Commands and events have different idempotency concerns.

Command idempotency prevents repeated execution of the same intended operation.

Event idempotency prevents repeated application of the same event occurrence.

The applicable contract MUST define:

- Idempotency key scope.
- Key lifetime and retention.
- Canonical request or event comparison.
- Duplicate response behavior.
- Collision behavior.
- Reconciliation requirements.
- Recovery behavior after uncertain execution.

The same idempotency key with different canonical content MUST NOT silently execute as a new operation.

The event identifier collision rules remain those of the Event and Audit Architecture.

Detailed ordering, replay, conflict and recovery semantics remain subject to UEP-ADR-006.

## 11. Versioning and compatibility

Three version concepts MUST remain distinct:

1. protocol_version: the UEP protocol rules governing message interpretation;
2. contract_version: the version of the specific command, event or query contract;
3. schema_version: the version of a specific payload schema where the owning specification defines it.

Changing one version MUST NOT silently imply that the others have changed.

Contracts MUST define compatibility behavior.

Unknown optional information MAY be ignored when the contract permits it.

Unknown required fields, unsupported required semantics and incompatible versions MUST fail safely.

Breaking changes MUST use an explicitly governed major-version change or equivalent migration mechanism.

Detailed integration compatibility, deprecation and conformance policy remains subject to UEP-ADR-013 and the Integration and Interoperability Architecture.

## 12. Offline and low-bandwidth operation

The envelope MUST be usable by online and offline-capable implementations.

An offline message MUST preserve the required source, actor, device, tenant, institutional, domain ownership, timestamp, authorization and integrity evidence required by the applicable offline contract.

An offline command is a locally recorded request for an operation. It MUST NOT be represented as proof that the operation was executed or converted into an authoritative event merely because it was queued, signed, transmitted or received.

An offline event may represent evidence that an occurrence took place while disconnected. It MUST retain its event identity and provenance and remain subject to the owning domain acceptance, rejection and quarantine rules. Local recording does not establish authoritative acceptance.

The receiving authority MUST validate applicable identity, authorization at event time, current policy constraints, ownership, version, idempotency and integrity before accepting an event as authoritative or executing a synchronized command.

Where an offline command is accepted and subsequently executed, the owning domain MUST establish the business outcome and emit the corresponding event under the applicable event contract. The command and resulting event MUST retain distinct identities and their causal relationship where applicable.

The envelope MUST NOT require a continuously available central service merely to represent or locally persist an otherwise permitted offline message.

Offline authorization grant semantics remain outside this ADR and are governed by UEP-ADR-007 and the Offline and Synchronization Architecture.

## 13. Cross-institution and cross-domain operation

A shared correlation identifier MAY connect messages across domains or institutions.

Correlation MUST NOT merge institutional ownership or create cross-institution authority.

Messages crossing institutional boundaries MUST preserve the participating institution references, record ownership and applicable authorization evidence.

A receiving domain MUST use its supported contract and MUST NOT directly write into authoritative storage owned by another domain.

Shared workflows MUST preserve separate authoritative records where the applicable ownership rules require them.

## 14. Alternatives considered

### Option A — Independent envelope for every message class

Each domain defines unrelated command, event and query metadata.

Advantages:
- Maximum local flexibility.
- Minimal shared protocol design.

Disadvantages:
- Inconsistent interoperability.
- Repeated implementation and validation logic.
- Inconsistent correlation, versioning and observability.

### Option B — One universal message with no class distinction

Commands, events and queries use one undifferentiated message model.

Advantages:
- Superficially simple transport model.

Disadvantages:
- Confuses requests with facts.
- Risks accidental mutation through queries.
- Makes authorization and lifecycle semantics ambiguous.
- Weakens event provenance and domain ownership.

### Option C — Shared envelope with distinct message-class contracts

A common protocol envelope carries message identity and shared metadata. Commands, events and queries retain separate schemas, semantics and lifecycle rules.

Advantages:
- Consistent interoperability.
- Clear separation of intent, occurrence and retrieval.
- Shared security, correlation and versioning foundations.
- Preserves domain ownership and existing event contracts.

Disadvantages:
- Requires governance of shared envelope evolution.
- Requires explicit mapping between shared metadata and existing domain contracts.

## 15. Proposed decision

Option C is the proposed architectural direction.

The final decision remains Open.

If accepted, UEP will require a common logical envelope with distinct command, event and query contracts. Existing event identity, ownership, provenance, authorization and synchronization semantics will remain governed by their owning specifications.

No implementation language, transport, serialization format or infrastructure product is mandated by this ADR.

## 16. Consequences

### 16.1 Positive consequences

- Consistent protocol boundaries across independent implementations.
- Clear separation between requested actions, recorded occurrences and information retrieval.
- More reliable correlation and observability.
- Explicit trust and context validation.
- Better interoperability across online, offline and edge environments.
- Reduced risk of domain ownership violations.

### 16.2 Costs and trade-offs

- Shared envelope governance and version maintenance are required.
- Existing specifications need a controlled cross-reference and conformance mapping.
- Implementations must maintain separate message-class validation.
- Additional validation and compatibility testing are required.

## 17. Conformance requirements

A conforming implementation MUST demonstrate that:

1. Commands, events and queries are distinguishable.
2. Every message identifies its message class and applicable contract version.
3. Message identity is not confused with event identity or idempotency.
4. A command cannot be interpreted as a completed event merely because it was received.
5. A query cannot mutate authoritative business state.
6. Protected commands and queries undergo applicable authorization.
7. Untrusted tenant and institutional context cannot establish authority.
8. Event messages preserve existing event envelope requirements.
9. Responses distinguish acceptance, pending execution, completion, rejection and indeterminate outcomes.
10. Unsupported required versions fail safely.
11. Duplicate operations cannot silently create repeated business effects.
12. Error and observability metadata do not expose unnecessary sensitive information.
13. Offline messages preserve required provenance and authorization evidence.
14. Cross-institution correlation does not merge ownership or authority.
15. Independent implementations can validate equivalent logical messages and outcomes.

## 18. Verification scenarios

### Scenario A — Command is not completion

A command is received and accepted for processing. The implementation MUST NOT record the requested business action as completed until the owning domain establishes that outcome.

### Scenario B — Query cannot mutate

A query requests an authorized view. The implementation MUST return information without changing authoritative business state.

### Scenario C — Untrusted tenant context

A client submits a message containing another tenant identifier. The receiving authority MUST derive or validate tenant context independently and MUST deny unauthorized access.

### Scenario D — Event identity collision

Two submissions use the same event_id with different canonical content. The second submission MUST be preserved as conflict evidence and MUST NOT overwrite the first event.

### Scenario E — Command retry

A caller retries a command after a timeout using the same idempotency key and canonical request. The implementation MUST prevent duplicate business effects and provide a contract-defined outcome.

### Scenario F — Uncertain completion

A command times out after possible execution. The caller MUST reconcile the outcome before issuing a potentially duplicating operation.

### Scenario G — Unsupported contract version

A receiver encounters an unsupported required contract version. It MUST fail safely and MUST NOT reinterpret the message using an incompatible schema.

### Scenario H — Offline event

An offline event is synchronized after connectivity returns. The receiver MUST validate provenance, identity, authorization, ownership, schema, idempotency and integrity before accepting it as authoritative.

### Scenario I — Cross-institution correlation

Messages from two institutions share a workflow correlation identifier. Their authoritative records and ownership MUST remain separate.

### Scenario J — Unauthorized query

An authenticated actor requests information outside the actor authorized scope. The implementation MUST deny disclosure even when the message is structurally valid.

### Scenario K — Response ambiguity

A caller receives accepted for an asynchronous command. It MUST NOT treat the operation as completed without the contract-defined completion evidence.

### Scenario L — Sensitive error content

A failed request contains sensitive personal information. The error response and telemetry MUST avoid unnecessary disclosure.

## 19. Dependencies and related decisions

| Decision or specification | Relationship |
|---|---|
| UEP-ADR-002 | Tenant and institutional ownership semantics |
| UEP-ADR-005 | Authorization policy evaluation and decision evidence |
| UEP-ADR-006 | Event ordering, idempotency and conflict semantics |
| UEP-ADR-007 | Offline authorization grant format and freshness limits |
| UEP-ADR-008 | Cryptographic key and device credential lifecycle |
| UEP-ADR-013 | Integration contract versioning and conformance |
| Event and Audit Architecture | Existing event envelope and event lifecycle |
| Identity and Tenancy | Identity, tenant and institutional context |
| Authorization and Policy | Authorization decision and enforcement |
| Offline and Synchronization | Offline provenance and synchronization |
| Integration and Interoperability | Contract, delivery and compatibility requirements |

These dependencies do not imply that the related Open ADRs have been accepted.

## 20. Open questions for governance

The following questions require explicit resolution before acceptance:

1. What protocol version identifier format and compatibility policy will UEP standardize?
2. What canonical message representation will conformance testing use without mandating a transport serialization?
3. Which shared metadata fields are mandatory for every message class versus conditional by context?
4. How should message identity be mapped to existing event and command identifiers in deployed implementations?
5. What canonicalization rules will govern idempotency content comparison?
6. Which response outcomes require synchronous versus asynchronous contract support?
7. What minimum error taxonomy is mandatory across all implementations?
8. What message size and resource limits belong in the universal contract versus deployment profiles?
9. Which tracing fields are standardized, and which remain implementation-specific?
10. What compatibility evidence is required before a protocol version is declared conformant?

## 21. Approval and change control

This ADR MUST remain Open until:

- The proposed contract has been reviewed against all related UEP specifications.
- The open governance questions have been resolved or explicitly deferred.
- Security, privacy, safeguarding, offline and interoperability implications have been reviewed.
- Conformance requirements have been validated as testable.
- The authorized governance body records its decision, approver and decision date.

A change to this ADR MUST preserve the authority of the UEP Constitution and applicable domain specifications.

An accepted version MUST identify its decision date, approver, rationale and any superseded decision.

## 22. Final rule

UEP MUST distinguish a request to act, a record that something occurred and a request to retrieve information.

A shared envelope MUST improve interoperability without weakening identity, authorization, institutional ownership, event integrity, privacy, offline safety or domain accountability.

A message is not authoritative merely because it is well-formed, authenticated, signed, delivered or correlated.

The authority to accept a command, establish an event or disclose query results remains with the appropriate accountable domain and applicable UEP governance contracts.
