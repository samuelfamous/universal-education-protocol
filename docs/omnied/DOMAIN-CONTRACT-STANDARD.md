# OmniEd Domain Contract Standard

**Status:** Proposed architecture standard
**Applies to:** All OmniEd domains, shared platform services, integrations, and independently implemented UEP-compatible systems
**Relationship:** Subordinate to the UEP protocol, Product Constitution, Domain Dependency Architecture, and Data Ownership and Authority Model

---

## 1. Purpose

This standard defines how OmniEd domains expose capabilities, exchange information, publish events, request decisions, preserve evidence, and operate across unreliable networks.

Its purpose is to ensure that all domains behave as parts of one coherent education operating platform rather than becoming isolated applications with incompatible interfaces, identities, permissions, data models, and synchronization rules.

Every domain must follow this standard unless an explicitly approved, documented exception exists.

This document defines contracts. It does not claim that every contract or domain has already been implemented.

## 2. Governing principles

1. UEP remains technology-independent and independently implementable.
2. OmniEd implements UEP; it must not redefine UEP authority rules.
3. A domain owns its authoritative business rules and data.
4. Tenant identity and institution identity are distinct.
5. Authentication establishes identity; authorization establishes permission.
6. Authorization must be independently evaluated for each protected operation.
7. Client-supplied claims cannot establish institutional or platform authority.
8. Events, messages, idempotency keys, and correlation identifiers are distinct.
9. No last-write-wins behavior for authoritative education records.
10. Every consequential action must have traceable evidence.
11. Offline operation must not bypass authorization or institutional authority.
12. AI recommendations cannot independently authorize consequential actions.
13. Domain contracts must be versioned, documented, testable, and backward-compatible where feasible.
14. Privacy, safeguarding, accessibility, and low-data operation apply across all domains.

## 3. Contract categories

Each domain must document the following contract categories:

| Contract | Responsibility |
|---|---|
| API contract | Synchronous requests and responses |
| Command contract | Requests to perform a business action |
| Event contract | Facts that have occurred or decisions that have been recorded |
| Query contract | Authorized access to domain-owned information |
| Authorization contract | Required principal, scope, policy, and relationship evidence |
| Data contract | Resource identifiers, ownership, schema, and lifecycle |
| Integration contract | External-system exchange and trust boundaries |
| Offline contract | Local operation, queued actions, synchronization, and conflict handling |
| Audit contract | Evidence required to reconstruct consequential actions |
| Error contract | Stable error classification and recovery behavior |

A domain may expose multiple interfaces, but each interface must implement the same underlying authority and data-ownership rules.

## 4. Resource identity and scope

### 4.1 Required identity distinctions

Implementations must not conflate:

- `tenant_id`: platform tenancy boundary.
- `institution_id`: independently governed educational institution.
- `principal_id`: authenticated human or service identity.
- `resource_id`: identifier owned by the domain responsible for the resource.
- `event_id`: identity of a particular event.
- `message_id`: identity of a transported message.
- `idempotency_key`: identity of a requested operation for duplicate protection.
- `correlation_id`: identifier connecting related operations.
- `causation_id`: identifier of the event or command that caused another event or action.
- `device_id`: identity of a registered device, not proof of human or institutional authority.

These identifiers have different meanings and lifecycles. One must never silently substitute for another.

### 4.2 Scope requirements

Every protected resource and operation must declare its applicable scope.

Supported architectural distinctions include:

- Tenant-scoped.
- Institution-scoped.
- Platform-system-scoped.
- Explicitly shared or federated resources governed by a documented agreement.

A tenant must not automatically inherit the authority of every institution within it.

An institution must not automatically inherit another institution's authority.

Platform-system authority must be independently established and must not be inferred from tenant membership.

### 4.3 Identifier rules

- Identifiers must be stable within their documented ownership boundary.
- Identifiers must not expose unnecessary personal information.
- Identifiers must not be treated as authorization evidence.
- Cross-domain references must identify the owning domain.
- External identifiers must retain their issuer and namespace context.
- Matching records must not rely solely on names or other weak personal attributes.
- Identifier collisions must be detected and handled explicitly.

## 5. Standard request contract

Every authenticated protected API request must be evaluated against a documented request context.

The logical request context includes:

- Authenticated principal.
- Tenant context, where applicable.
- Institution context, where applicable.
- Requested action.
- Resource identity and resource scope.
- Relevant relationship and attribute evidence.
- Policy authority and applicable policy version.
- Request or operation identity.
- Correlation context.
- Request timestamp and validity constraints.
- Device or session evidence when required by the risk level.

The server must derive or independently verify trusted context. It must not accept client-provided tenant, institution, role, relationship, or policy claims as sufficient proof of authority.

A request context is not itself authorization. The applicable policy decision must still be evaluated.

## 6. Authorization contract

Every domain must integrate with the platform authorization architecture.

### 6.1 Required components

- **PEP:** Policy Enforcement Point. Intercepts and enforces protected operations.
- **PDP:** Policy Decision Point. Evaluates the applicable authorization policy.
- **PIP:** Policy Information Point. Supplies trusted identity, relationship, resource, and contextual attributes.

Authentication and authorization must remain separate.

### 6.2 Authorization requirements

- Default to deny.
- Enforce least privilege.
- Evaluate permissions for the specific action and resource.
- Enforce tenant and institution boundaries.
- Apply role-based, attribute-based, and relationship-based controls where appropriate.
- Verify policy authority and current policy status.
- Record sufficient decision evidence for consequential operations.
- Reject stale or revoked authority when the operation requires current authority.
- Prevent time-of-check/time-of-use gaps through appropriate revision fencing or equivalent controls.
- Never treat possession of a URL, token, QR code, device, or identifier as sufficient authority.

### 6.3 Sensitive operations

High-impact actions require explicit authorization requirements and, where appropriate, additional controls such as:

- Independent approval.
- Dual control.
- Step-up authentication.
- Short-lived authorization.
- Human review.
- Institutional confirmation.
- Explicit revocation and suspension checks.

Each domain must identify its own high-impact operations.

## 7. Event contract

Events represent facts or recorded decisions. They are not merely mutable notifications.

### 7.1 Required event properties

A domain event must define:

- Event type.
- Event identifier.
- Schema version.
- Owning domain.
- Tenant and institution scope, where applicable.
- Resource identity.
- Occurrence time.
- Recording time, where distinct.
- Producer identity and provenance.
- Correlation and causation context, where applicable.
- Relevant authority and policy evidence.
- Payload schema.
- Data classification.
- Integrity and validation requirements.

Exact field names and serialization formats must follow the applicable UEP contract. This document does not introduce a competing UEP event envelope.

### 7.2 Event behavior

- Events must not be silently rewritten after acceptance.
- Corrections must preserve the original evidence and establish a traceable relationship to the correction.
- Duplicate delivery must not create duplicate business effects.
- Changed content under an existing event identity must be treated as an integrity concern.
- Invalid or untrusted events must not become authoritative merely because they were received.
- Event ordering must not be assumed unless the contract explicitly guarantees it.
- Consumers must tolerate delayed, duplicated, and out-of-order delivery.
- Event consumers must validate scope, provenance, schema, and authority before consequential processing.

### 7.3 Event versus message

Transport messages can be retried, redelivered, or transformed without changing the identity of the underlying event.

A message identifier is not an event identifier.

A correlation identifier is not an idempotency key.

A successful transport acknowledgment is not proof that a business action was accepted or completed.

## 8. Command and idempotency contract

Commands request an action. They do not prove that the action occurred.

Every consequential command must document:

- Command type and version.
- Requested action.
- Target resource and scope.
- Requesting principal.
- Idempotency requirements.
- Authorization requirements.
- Preconditions.
- Expected outcomes.
- Possible failure and uncertainty states.
- Evidence produced by execution.

### 8.1 Idempotency

- Operations that may be retried must define their idempotency behavior.
- An idempotency key must be scoped to the relevant principal, tenant, operation, or other explicitly documented boundary.
- Reuse of a key with equivalent content must return or reference the original outcome where appropriate.
- Reuse with materially different content must be rejected as a conflict.
- Idempotency records must survive the retry period promised by the contract.
- A retry must not create a second consequential effect.

### 8.2 Unknown outcomes

A timeout or lost response does not establish that an operation failed.

Where the outcome is unknown:

- Do not blindly repeat a non-idempotent operation.
- Query or reconcile the original operation using its stable identity.
- Preserve uncertainty until sufficient evidence establishes the outcome.
- Do not report completion, acceptance, or settlement without the corresponding evidence.

## 9. Query contract

Each domain owns its query semantics and authoritative interpretation of its data.

Query interfaces must:

- Enforce authorization before returning protected data.
- Apply tenant and institution isolation.
- Support pagination for potentially large result sets.
- Define deterministic ordering where pagination requires it.
- Validate filters and sort fields.
- Avoid exposing internal database structures as public contracts.
- Support appropriate field-level privacy controls.
- Document freshness and consistency guarantees.
- Avoid implying that cached or replicated data is authoritative when it is not.

A domain must distinguish authoritative records from projections, indexes, caches, analytics, and derived information.

## 10. Data ownership and cross-domain references

The owning domain is responsible for:

- Its authoritative records.
- Business invariants.
- Validation rules.
- Lifecycle transitions.
- Correction procedures.
- Data classification.
- Retention and deletion requirements.
- Audit evidence.
- External disclosure rules.

Other domains must consume authorized contracts rather than directly modifying another domain's authoritative storage.

Cross-domain workflows must use documented APIs, commands, events, or other approved contracts.

A domain must not infer authority from another domain's successful response unless the contract explicitly defines what that response proves.

Derived data must retain provenance and must not silently replace source records.

## 11. Versioning and compatibility

Every public API, event schema, command, and integration contract must have an explicit versioning policy.

### 11.1 Compatibility

Changes must be classified as:

- **Compatible:** Existing valid consumers continue to function.
- **Conditionally compatible:** Consumers must adopt a documented change within a defined transition period.
- **Breaking:** Existing consumers may fail or interpret information differently.

Examples of potentially breaking changes include:

- Removing or renaming required fields.
- Changing identifier meaning.
- Changing authorization semantics.
- Changing scope interpretation.
- Changing event meaning.
- Weakening validation.
- Changing lifecycle transitions.
- Changing error semantics in a way that affects recovery.

### 11.2 Version rules

- Do not silently reinterpret old records under new semantics.
- Preserve the schema version associated with stored evidence.
- Document migration and compatibility behavior.
- Support explicit deprecation periods for external consumers where feasible.
- Validate compatibility in automated contract tests.
- Maintain a migration path for offline devices that may reconnect with older supported versions.

Versioning must not be used to bypass UEP governance or policy authority.

## 12. Error contract

Errors must be stable, machine-readable, and safe to expose.

Every domain must document:

- Error code.
- Error category.
- Human-readable explanation.
- Retryability.
- Whether the outcome is known or unknown.
- Whether human or institutional intervention is required.
- Correlation or operation reference.
- Safe recovery guidance.

Standard error categories should include:

| Category | Meaning |
|---|---|
| VALIDATION_ERROR | Request or payload is structurally invalid |
| AUTHENTICATION_REQUIRED | Identity has not been established |
| AUTHORIZATION_DENIED | Required authority is absent |
| SCOPE_VIOLATION | Operation crosses an unauthorized boundary |
| POLICY_STALE | Applicable policy authority is no longer current |
| RESOURCE_NOT_FOUND | Resource is unavailable within the authorized scope |
| CONFLICT | Requested change conflicts with existing state |
| DUPLICATE | Equivalent operation or event was already recorded |
| INTEGRITY_CONFLICT | Existing identity has conflicting content or evidence |
| QUARANTINED | Processing is blocked pending investigation or review |
| RATE_LIMITED | Request exceeds an applicable limit |
| TEMPORARILY_UNAVAILABLE | Service cannot currently process the request |
| OUTCOME_UNKNOWN | Consequential outcome cannot yet be established |
| UNSUPPORTED_VERSION | Contract version is not supported |

These categories are architectural guidance. Existing UEP disposition and error semantics remain authoritative where already defined.

Error messages must not expose credentials, secrets, sensitive personal information, internal policy details, or unnecessary infrastructure information.

## 13. Offline and low-data contract

Offline-first behavior is mandatory across all domains.

Every domain must document:

- Which functions operate locally.
- Which data may be cached or replicated.
- Which actions may be queued.
- Which actions require a live authority check.
- Which actions require local trusted evidence.
- How local data is protected.
- How queued operations are identified.
- How synchronization resumes.
- How conflicts are surfaced and resolved.
- How revocation and stale authority are handled.
- What happens when synchronization cannot complete.

### 13.1 Local operation

Local execution does not automatically establish central or institutional acceptance.

The system must distinguish:

- Locally created.
- Locally validated.
- Queued for submission.
- Submitted for processing.
- Accepted by the authoritative service.
- Rejected.
- Quarantined.
- Conflicted.
- Awaiting reconciliation.

These are conceptual contract states. Implementations must map them to existing UEP lifecycle semantics and must not create contradictory competing state machines.

### 13.2 Synchronization

- Synchronization must be resumable and safe to retry.
- Transfers should support incremental updates and bandwidth-aware prioritization.
- Large media must not be automatically downloaded on constrained connections.
- Interrupted transfers must not produce partially accepted authoritative records.
- Conflicts must be explicit and auditable.
- Last-write-wins must not resolve authoritative education records.
- Device clocks must not be treated as trusted ordering or authority evidence.
- Stale permissions and revoked authority must be handled before protected actions are accepted.

### 13.3 Low-data requirements

Domains should support:

- Text-first interfaces.
- Compressed and appropriately sized media.
- User-controlled downloads.
- Incremental synchronization.
- Efficient pagination.
- Reduced unnecessary polling.
- Clear synchronization and data-usage indicators.
- Resumable transfers.
- Affordable Android devices and constrained hardware.
- Battery-conscious background activity.

Offline operation must preserve privacy, authorization, safeguarding, and data integrity.

## 14. Privacy and security contract

Every domain must classify its data and define:

- Who may access it.
- For what purpose.
- Under what authority.
- For how long.
- Whether it may be replicated.
- Whether it may be exported.
- Whether it may be shared with another institution or external party.
- How access and disclosure are audited.
- How retention, correction, and deletion requests are handled.

Security requirements include:

- Encryption in transit.
- Appropriate encryption at rest.
- Secure credential and key management.
- Input validation.
- Output encoding.
- Rate limiting and abuse controls.
- Secure session and token handling.
- Secret redaction.
- Dependency and vulnerability management.
- Security logging without unnecessary sensitive data.
- Device registration, revocation, and lifecycle controls.

Sensitive child, guardian, safeguarding, health-related, financial, and identity information requires additional protection based on risk and applicable law.

## 15. Child safeguarding contract requirements

Any domain participating in attendance, transport, pickup, handover, classroom activity, or child safeguarding must follow the dedicated safeguarding architecture.

Contracts must distinguish:

- Guardian identity.
- Legal or institutionally recognized guardian authority.
- Authorized collector identity.
- Permission to collect a particular child.
- Permission validity and revocation.
- Staff identity and responsibility.
- Child identity.
- Pickup or handover event.
- Transport and journey responsibility.
- Emergency procedure and escalation.

A QR code, pickup token, device, location, notification, or successful scan is evidence only. None independently establishes authority.

High-risk handover must use the approved verification and acknowledgment procedure, including dual control where required.

Every classroom and activity room must have a dedicated device capable of receiving relevant alerts and requiring staff acknowledgment.

Offline procedures must define what staff may safely verify locally, what requires escalation, and what must not proceed without adequate authority.

## 16. AI and derived-information contract

AI-generated or algorithmically derived information must be identified as derived information.

Contracts must preserve:

- Source references.
- Model or method identity where applicable.
- Generation time.
- Relevant input provenance.
- Confidence or uncertainty where meaningful.
- Human review status.
- Applicable use restrictions.

AI must not independently:

- Establish identity.
- Establish institutional authority.
- Grant permissions.
- Change authoritative academic outcomes.
- Resolve safeguarding handovers.
- Approve consequential financial actions.
- Release quarantined evidence.
- Override institutional policy.

Human and institutional accountability must remain explicit.

## 17. Integration and external-system contract

External systems are independent trust boundaries.

Every integration must document:

- External organization and system identity.
- Issuer and namespace.
- Authentication mechanism.
- Authorization scope.
- Data ownership.
- Permitted operations.
- Data classification.
- Schema and version.
- Provenance and evidence.
- Retry and idempotency behavior.
- Unknown-outcome handling.
- Revocation and suspension.
- Rate limits.
- Failure and reconciliation procedures.

An integration must not inherit authority merely because it is connected or technically authenticated.

External data must be validated before it becomes eligible for institutional use.

The receiving institution retains its own decision authority.

## 18. Observability and audit contract

Domains must produce operational telemetry and security evidence appropriate to their risk.

The system should distinguish:

- Technical logs.
- Security events.
- Authorization decisions.
- Domain business events.
- Audit evidence.
- Operational metrics.
- User-facing activity history.

Audit evidence must support reconstruction of consequential actions without becoming an uncontrolled repository of sensitive personal information.

Telemetry must not be treated as proof of institutional approval or business completion.

Every domain must define measurable operational expectations, including availability, processing latency, synchronization delay, failure rates, and recovery behavior where relevant.

## 19. Contract testing requirements

Each domain must have automated tests for:

1. Valid request and response behavior.
2. Invalid payload rejection.
3. Unknown-field and schema-version behavior.
4. Tenant isolation.
5. Institution isolation.
6. Authentication and authorization separation.
7. Role, attribute, and relationship enforcement.
8. Revoked and stale authority.
9. Service-principal authority.
10. Event identity and message identity separation.
11. Duplicate delivery.
12. Idempotency-key reuse.
13. Changed-content integrity conflicts.
14. Retry and unknown outcomes.
15. Version compatibility.
16. Privacy and data disclosure restrictions.
17. Offline queue and synchronization behavior.
18. Explicit conflict handling.
19. Audit evidence completeness.
20. Failure and recovery behavior.

High-risk domains require additional adversarial tests based on their threat models.

Contract tests must run independently of implementation-specific unit tests where practical, so that alternative implementations can demonstrate conformance.

## 20. Domain-specific contract obligations

Every domain must publish a contract specification covering:

- Purpose and boundaries.
- Domain owner.
- Authoritative data.
- Resource identifiers.
- Tenant and institution scope.
- Public APIs and operations.
- Commands and events.
- Authorization requirements.
- Business invariants.
- State transitions.
- Error semantics.
- Versioning policy.
- Offline behavior.
- Privacy classification.
- Audit requirements.
- External dependencies.
- Failure and recovery behavior.
- Contract tests.
- Operational expectations.

At minimum, this obligation applies to all fifteen OmniEd domains:

1. Identity and Institutions.
2. Learning and Curriculum.
3. Teaching and Delivery.
4. Assessment and Academic Records.
5. Collaboration and Projects.
6. Laboratories and Practical Learning.
7. AI and Intelligence.
8. Family and Community.
9. Institutional Operations.
10. Safeguarding.
11. Finance and Commerce.
12. Resources and Content.
13. Integration and Marketplace.
14. Security and Trust.
15. Child Safeguarding and Transportation Protection.

## 21. Exceptions and governance

Exceptions must not be introduced informally.

Every proposed exception must document:

- The requirement being varied.
- The reason for the exception.
- Affected domains and consumers.
- Security, privacy, interoperability, and operational risks.
- Offline and low-data implications.
- Migration or expiry plan.
- Responsible approving authority.
- Evidence required to close the exception.

No exception may silently weaken UEP's foundational trust, authority, integrity, or isolation requirements.

## 22. Implementation sequence

The recommended sequence is:

1. Establish common contract schemas and terminology.
2. Map existing UEP contracts to this standard.
3. Identify existing implementation gaps without rebuilding validated capabilities.
4. Define shared identity, authorization, event, and synchronization interfaces.
5. Select domain contracts according to dependency order and risk.
6. Implement contract tests before or alongside domain implementation.
7. Add domains incrementally while preserving cross-domain compatibility.
8. Validate low-data and offline behavior throughout development.
9. Verify independent implementation and interoperability claims with evidence.

The academic records subsystem may be an early implementation example, but it does not define the scope or architecture of OmniEd.

## 23. Acceptance criteria

This standard is ready for implementation when:

- Its terminology is consistent with the UEP protocol.
- Existing event and authorization contracts have been mapped.
- No contradictory lifecycle or authority model has been introduced.
- Domain ownership and scope rules are explicit.
- Offline and low-data obligations are testable.
- Child safeguarding requirements are represented.
- Versioning and compatibility rules are documented.
- Contract testing requirements are defined.
- Governance and exception handling are established.

A domain is not compliant merely because it has an API or passes basic unit tests. Compliance requires evidence against the applicable contract requirements.

---

**Final architectural rule:** Every OmniEd domain may evolve independently, but no domain may independently redefine identity, authority, trust, data ownership, interoperability, or the platform's offline safety guarantees.
## 24. Grounded UEP Schemas and Modules

OmniEd domain contracts must align with the live UEP schemas, services, and ADRs in this repository:

- **Protocol & Event Schemas:** `schemas/protocol/v0.1.0/message-envelope.schema.json`, `schemas/events/v0.1.0/event-envelope.schema.json`, `schemas/events/v0.1.0/event-disposition-transition.schema.json`, and `schemas/authorization/v0.5.0/authorization-decision-evidence.schema.json`.
- **Submission & Ingestion Services:** `src/application/event-submission-service.mjs`, `src/events/event-ingestion.mjs`, `src/events/event-ledger-ingestion.mjs`, and `src/security/governance-envelope-authoring-service.mjs` (keeping `authoritative_acceptance: false` on ingestion and enforcing `0.5.0` `PERMIT` evidence + fenced repository writes).
- **Identity, Provenance, Ownership & Dispositions:** `src/events/event-identity.mjs`, `src/events/event-identity-canonicalization.mjs`, `src/events/event-ownership.mjs`, `src/events/event-provenance.mjs`, `src/events/event-disposition.mjs` (`PENDING`, `ACCEPTED`, `REJECTED`, `QUARANTINED`, `SUPERSEDED`), and `src/events/event-disposition-lifecycle.mjs`.
- **Repository & Architecture ADRs:** `src/events/event-ledger-repository.mjs`, `src/events/sqlite-event-ledger-repository.mjs`, `docs/architecture/UEP-ADR-004-CANONICAL-COMMAND-EVENT-QUERY-ENVELOPE.md`, `docs/architecture/UEP-ADR-006-EVENT-ORDERING-IDEMPOTENCY-REPLAY-AND-CONFLICT-SEMANTICS.md`, `docs/architecture/UEP-ADR-011-CLASSROOM-SAFEGUARDING-TERMINAL-ENROLLMENT-AND-HEALTH-CONTRACT.md`, and `docs/architecture/UEP-ADR-013-INTEGRATION-CONTRACT-VERSIONING-COMPATIBILITY-AND-CONFORMANCE.md`.
