# OmniEd API and Integration Architecture

**Document ID:** OMNIED-ARCH-API-001
**Document title:** OmniEd API and Integration Architecture
**Version:** 0.1.0
**Document status:** Proposed for architecture review
**Decision status:** Proposed architecture; not formally approved
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided
**Owner:** OmniEd platform architecture
**Approver:** OmniEd architecture governance authority; not yet assigned
**Authority scope:** OmniEd application and platform architecture, subject to the Universal Education Protocol (UEP)

---

## 1. Purpose

This document establishes the architecture for APIs, service interfaces, messaging, event exchange, and external integrations across OmniEd.

OmniEd must communicate with internal domains, educational institutions, government services, payment providers, identity systems, learning platforms, devices, external vendors, and independent UEP-compatible implementations.

These integrations must remain interoperable without weakening security, privacy, institutional ownership, or domain authority.

The architecture defines:

- API design principles.
- Service-to-service communication.
- Command, event, and query interfaces.
- Authentication and authorization.
- Tenant and institutional isolation.
- API versioning and compatibility.
- Integration onboarding and lifecycle.
- External provider boundaries.
- Webhooks and asynchronous messaging.
- Data exchange and provenance.
- Idempotency and retry behavior.
- Rate limiting and abuse protection.
- Offline and unreliable network operation.
- API observability and audit.
- Extension and vendor interoperability.
- Conformance and verification.

## 2. Architectural position

APIs are controlled interfaces to capabilities and authoritative domains.

An API MUST NOT become an independent source of institutional authority.

Every integration MUST respect the ownership and decision-making boundaries of the domain it accesses.

The platform MUST distinguish:

- Authentication: who or what is making the request.
- Authorization: whether the actor may perform the requested operation.
- Validation: whether the request is structurally and semantically valid.
- Acceptance: whether the receiving domain accepts responsibility for processing.
- Execution: whether the requested operation was performed.
- Completion: whether the authoritative outcome has been established.

These stages MUST NOT be collapsed into a single successful HTTP response.

### 2.1 Foundational rules

1. Every protected API request MUST have an authenticated identity.
2. Every protected operation MUST be authorized.
3. Tenant and institutional scope MUST be established through trusted context.
4. Client-supplied identifiers MUST NOT independently establish authority.
5. APIs MUST preserve domain ownership.
6. External integrations MUST use documented contracts.
7. Transport success MUST NOT imply business completion.
8. API retries MUST NOT create duplicate material effects.
9. Integration failure MUST NOT corrupt authoritative records.
10. Every material operation MUST preserve required provenance and audit evidence.
11. APIs MUST enforce UEP constitutional and security requirements.
12. No integration may bypass safeguarding or privacy controls.

## 3. Scope

### 3.1 Included capabilities

This architecture covers:

- Public and private APIs.
- Internal domain APIs.
- Service-to-service interfaces.
- Command APIs.
- Query APIs.
- Event interfaces.
- Webhooks.
- External provider integrations.
- Device interfaces.
- Partner integrations.
- API gateways.
- Integration adapters.
- Schema and contract registries.
- API lifecycle management.
- API security and observability.

### 3.2 Excluded capabilities

This document does not independently define:

- UEP message envelope semantics.
- UEP identity and authorization semantics.
- Cryptographic key lifecycle.
- Event conflict resolution.
- Privacy classification.
- Data exchange legal authority.
- Domain-specific business rules.

Those remain governed by their respective UEP and OmniEd architecture documents.

## 4. API architectural principles

### 4.1 Domain-owned interfaces

Each authoritative domain MUST own its business API contracts.

The domain is responsible for:

- Supported operations.
- Request validation.
- Authorization requirements.
- Business invariants.
- Record ownership.
- Lifecycle semantics.
- Response semantics.
- Error behavior.
- Audit requirements.
- Compatibility.

### 4.2 API gateway boundary

OmniEd MAY use API gateways to provide common capabilities such as:

- Routing.
- Transport security.
- Rate limiting.
- Request size limits.
- Authentication integration.
- Protocol translation.
- Request correlation.
- Basic threat protection.
- Operational monitoring.

An API gateway MUST NOT replace domain-level authorization or business validation.

### 4.3 Technology neutrality

The architecture MUST NOT mandate one programming language, API framework, database, cloud provider, or transport protocol.

Implementations MAY use REST, RPC, messaging, streaming, or other approved technologies.

Regardless of transport, implementations MUST preserve UEP semantics.

### 4.4 Contract-first integration

Integrations MUST use documented, versioned contracts.

Undocumented access to internal databases or private implementation details MUST NOT be treated as a supported integration interface.

## 5. API categories

### 5.1 Public APIs

Public APIs expose approved capabilities to external developers, partners, and independent implementations.

They MUST have explicit scope, documentation, versioning, authorization, rate limits, and lifecycle policies.

Public availability MUST NOT imply public access to institutional records.

### 5.2 Institutional APIs

Institutional APIs support authorized institutional applications and integrations.

They MUST enforce the institution's authority and applicable data boundaries.

### 5.3 Internal domain APIs

Internal APIs enable controlled communication between OmniEd domains.

Internal network location MUST NOT be treated as proof of authorization.

### 5.4 Administrative APIs

Administrative APIs support configuration, provisioning, monitoring, and platform operations.

They MUST use separate permissions from ordinary institutional operations.

Infrastructure administration MUST NOT automatically grant access to institutional records.

### 5.5 Device and edge APIs

Device and edge interfaces support approved local runtimes, classroom safeguarding terminals, kiosks, and other institutional devices.

They MUST use device-specific identity and authorization.

Device identity MUST NOT be treated as proof of the identity or authority of a human operator.

## 6. API contract requirements

Every governed API operation MUST document:

- Stable operation identifier.
- Purpose.
- Owning domain.
- Contract version.
- Request schema.
- Response schema.
- Authentication requirements.
- Authorization requirements.
- Tenant and institutional scope.
- Record ownership behavior.
- Validation rules.
- Idempotency behavior.
- Error semantics.
- Lifecycle behavior.
- Rate limits.
- Audit requirements.
- Privacy classification.
- Compatibility policy.
- Deprecation policy.

Contracts MUST define semantics, not merely JSON structures or endpoint paths.

## 7. Command, query and event separation

### 7.1 Commands

A command requests that an authorized domain perform an action.

Examples include:

- Create an application.
- Submit an assessment.
- Approve a fee adjustment.
- Update an enrollment.
- Request a data export.
- Authorize a pickup.

A command MUST NOT be represented as a completed business event merely because it was submitted.

### 7.2 Queries

A query requests information from an authorized domain.

Queries MUST respect the current access policy and record ownership.

Query responses MUST identify freshness or consistency limitations where material.

### 7.3 Events

An event records a domain-established occurrence or fact according to the applicable UEP event contract.

Events MUST preserve identity, provenance, ordering evidence, and integrity requirements.

An API request MUST NOT automatically be interpreted as proof that the requested event occurred.

### 7.4 Separation

Command, query, and event contracts MUST remain semantically distinct even when an implementation uses the same transport or API gateway.

## 8. Authentication and authorization

### 8.1 Authentication

Protected API requests MUST authenticate the calling actor or service principal.

Authentication mechanisms MUST follow approved UEP security and credential requirements.

### 8.2 Authorization

Every protected operation MUST evaluate applicable authorization policy.

Authorization MUST account for:

- Actor identity.
- Service principal identity where applicable.
- Tenant context.
- Institution context.
- Resource ownership.
- Roles and relationships.
- Attributes.
- Purpose.
- Delegation.
- Policy version.
- Device and offline context where applicable.

### 8.3 Service-to-service identity

Services MUST use distinct service identities.

A service MUST NOT impersonate a human merely because it performs work on that person's behalf.

Where delegated authority is used, the delegation MUST be explicit, scoped, time-limited, and revocable.

### 8.4 Tenant context

The server MUST derive or validate tenant context from trusted identity and authorization information.

A request header or body field containing a tenant identifier MUST NOT independently establish tenant authority.

### 8.5 Cross-institution access

Cross-institution operations MUST use explicit authorization and data exchange rules.

Shared infrastructure or a shared integration credential MUST NOT establish cross-institution permission.

### 8.6 Indeterminate decisions

An indeterminate authorization result MUST NOT be converted into permission.

Protected operations MUST fail closed when required authority cannot be established.

## 9. Request and response semantics

### 9.1 Request identity

Requests SHOULD carry stable message identity and correlation information according to UEP canonical envelope requirements.

The implementation MUST preserve distinctions between:

- Message identifier.
- Command identifier.
- Event identifier.
- Response identifier.
- Correlation identifier.
- Causation identifier.

### 9.2 Response identity

Responses MUST be associated with the request or message to which they refer.

Asynchronous responses MUST preserve sufficient identity to support reconciliation.

### 9.3 Acceptance

A receiving domain's acceptance means it has accepted responsibility for processing the request.

Acceptance MUST NOT imply successful execution or completion.

### 9.4 Pending

A pending response means processing remains outstanding.

The caller MUST NOT infer success or failure from pending status.

### 9.5 Completed

Completed MUST mean the responsible domain has established the requested outcome under its business rules.

### 9.6 Rejected

Rejected means the receiving authority or domain refused the request under its validation, authorization, or business rules.

### 9.7 Indeterminate

Indeterminate means available evidence cannot establish success or failure.

Indeterminate outcomes MUST trigger reconciliation where required.

They MUST NOT be treated as confirmed failure or as permission for an unrestricted retry.

## 10. Idempotency and retry behavior

### 10.1 Idempotency

Material commands MUST define idempotency behavior.

Where idempotency keys are supported:

- A repeated key with the same request content MUST be handled as a duplicate.
- A repeated key with conflicting content MUST be treated as an integrity or contract conflict.
- Idempotency scope and retention MUST be documented.
- The original outcome MUST be recoverable where required.

### 10.2 Retry safety

Clients MUST distinguish retryable from non-retryable errors.

Retries MUST use bounded backoff and respect the operation's idempotency contract.

### 10.3 Timeout behavior

A timeout MUST NOT imply that the receiving domain did not execute the operation.

The caller MUST reconcile indeterminate operations before retrying potentially consequential commands.

### 10.4 Duplicate side effects

The integration MUST prevent duplicate material effects, including:

- Financial postings.
- Refunds.
- Enrollment actions.
- Academic decisions.
- Notifications that trigger actions.
- Safeguarding transitions.
- External account provisioning.

## 11. API versioning and compatibility

### 11.1 Contract versioning

Every governed API contract MUST have an explicit version.

Versioning MUST cover:

- Schema.
- Semantics.
- Authorization.
- Ownership.
- Lifecycle.
- Error behavior.
- Idempotency.
- Privacy.
- Security.

### 11.2 Compatibility

Syntactic compatibility MUST NOT be assumed to mean semantic or security compatibility.

A change that weakens authorization, changes ownership meaning, alters event ordering, or changes lifecycle outcomes MUST be treated as a significant compatibility change.

### 11.3 Breaking changes

Breaking changes MUST use an approved migration path.

The migration MUST define:

- Affected consumers.
- New contract version.
- Compatibility period.
- Data migration.
- Security impact.
- Test requirements.
- Rollback constraints.
- Retirement date.

### 11.4 Deprecation

Deprecated APIs MUST have a published status and migration guidance.

Retirement MUST follow a defined notice and support policy.

A deprecated API MUST NOT remain indefinitely as an undocumented security exception.

## 12. Synchronous and asynchronous communication

### 12.1 Synchronous APIs

Synchronous communication MAY be used where the caller requires an immediate response.

It MUST define:

- Timeout.
- Error behavior.
- Authorization.
- Response semantics.
- Retry safety.
- Dependency failure behavior.

### 12.2 Asynchronous messaging

Asynchronous messaging MAY be used for long-running or decoupled operations.

It MUST define:

- Message identity.
- Schema version.
- Delivery semantics.
- Idempotency.
- Ordering requirements.
- Acknowledgement semantics.
- Retry behavior.
- Dead-letter handling.
- Replay authorization.
- Retention.

### 12.3 Transport acknowledgement

A broker acknowledgement MUST NOT be confused with domain acceptance or business completion.

### 12.4 Ordering

Where ordering matters, the owning domain MUST define the ordering scope and rules.

Transport arrival order MUST NOT automatically establish business chronology.

## 13. Webhooks and outbound notifications

### 13.1 Webhook registration

Webhook subscriptions MUST be authorized and associated with a registered integration identity.

Subscriptions MUST define:

- Subscriber identity.
- Event categories.
- Permitted scope.
- Destination.
- Secret or verification mechanism.
- Expiration.
- Revocation.
- Retry policy.

### 13.2 Payload minimization

Webhook payloads MUST contain only the minimum information needed.

Sensitive records SHOULD use reference-based notification followed by authorized retrieval rather than unrestricted full-record payloads.

### 13.3 Verification

Receivers MUST be able to verify webhook authenticity and integrity using an approved mechanism.

A valid signature proves the relevant key signed the message. It does not independently establish that the receiving party is authorized to act on it.

### 13.4 Delivery lifecycle

Webhook delivery MUST distinguish:

- Queued.
- Attempted.
- Delivered.
- Acknowledged.
- Failed.
- Expired.
- Retried.

Delivery acknowledgement MUST NOT establish completion of the underlying institutional action.

### 13.5 Replay protection

Webhook receivers MUST detect duplicate and replayed messages according to the contract.

## 14. API gateway and traffic management

### 14.1 Gateway responsibilities

The gateway MAY enforce common transport and operational controls.

It MUST preserve request identity and security context across trusted service boundaries.

### 14.2 Rate limiting

Rate limits SHOULD be scoped according to:

- Actor.
- Service principal.
- Tenant.
- Institution.
- API operation.
- Resource risk.
- Integration.

Rate limiting MUST NOT be used as a substitute for authorization.

### 14.3 Abuse protection

APIs MUST protect against:

- Credential stuffing.
- Brute-force attempts.
- Resource exhaustion.
- Request flooding.
- Enumeration.
- Oversized payloads.
- Malformed inputs.
- Replay attacks.
- Injection attacks.
- Unauthorized bulk extraction.

### 14.4 Bulk operations

Bulk APIs MUST have explicit scope, authorization, rate limits, audit evidence, and failure semantics.

Partial completion MUST be represented clearly.

### 14.5 Gateway failure

Gateway failure MUST NOT cause downstream services to bypass required security controls.

## 15. Integration onboarding and lifecycle

### 15.1 Registration

Every external integration MUST be registered before receiving protected access.

Registration SHOULD identify:

- Integration owner.
- Provider.
- Purpose.
- Institutional sponsor.
- Required scopes.
- Data categories.
- Contract versions.
- Security profile.
- Retention obligations.
- Support contact.
- Expiration or review date.

### 15.2 Approval

Integration approval MUST be based on risk, data sensitivity, purpose, jurisdiction, and applicable policy.

### 15.3 Credential lifecycle

Integration credentials MUST be:

- Issued through approved mechanisms.
- Scoped.
- Protected.
- Rotated.
- Revocable.
- Monitored.
- Retired when no longer required.

Credential lifecycle requirements remain subject to UEP-ADR-008.

### 15.4 Suspension and revocation

An integration MUST be capable of suspension or revocation without requiring the entire OmniEd platform to be disabled.

Revocation MUST prevent new unauthorized access and trigger the required investigation and reconciliation.

### 15.5 Provider changes

Material provider or subprocessor changes MUST undergo appropriate security, privacy, and compatibility review.

## 16. External providers and institutional systems

### 16.1 Provider-neutral architecture

OmniEd SHOULD use provider-neutral domain contracts where practical.

Provider-specific behavior MUST remain behind approved adapters or integration boundaries.

### 16.2 Provider categories

Integrations MAY include:

- Identity providers.
- Government services.
- Payment providers.
- Banks.
- Learning management systems.
- Examination bodies.
- Messaging services.
- Email services.
- Cloud storage.
- Video conferencing.
- Library systems.
- Transport systems.
- Parent communication systems.
- Analytics providers.
- External education networks.

### 16.3 External authority

An external provider's response MUST NOT automatically become an authoritative OmniEd record.

The receiving domain MUST validate the response and determine whether it satisfies its own acceptance rules.

### 16.4 Provider outage

Provider unavailability MUST be represented explicitly.

A provider outage MUST NOT silently cause an operation to be treated as successful.

### 16.5 Data protection

External data transfers MUST comply with UEP-ADR-010, UEP privacy requirements, and applicable institutional agreements.

## 17. Offline and low-bandwidth integration

### 17.1 Low-bandwidth operation

API contracts SHOULD minimize unnecessary payload size and support efficient communication.

Implementations SHOULD consider:

- Pagination.
- Compression where appropriate.
- Incremental synchronization.
- Conditional retrieval.
- Efficient metadata.
- Bounded responses.
- Resumable transfer where supported.

### 17.2 Offline operation

Offline clients MAY queue approved commands and evidence.

Queued commands MUST remain distinguishable from executed domain operations.

### 17.3 Reconnection

Reconnection MUST preserve message identity, provenance, ordering evidence, idempotency, and conflict handling.

### 17.4 Offline authorization

Offline integration MUST follow UEP-ADR-007.

A cached API token or previous successful request MUST NOT independently authorize unrestricted offline actions.

### 17.5 Device security

Device credentials MUST be distinct from human identity credentials.

A device MUST NOT gain additional authority merely because it is registered or trusted.

## 18. Data validation and error architecture

### 18.1 Input validation

Every API MUST validate inputs at the receiving boundary.

Validation MUST include structural, semantic, authorization, and domain-specific checks as applicable.

### 18.2 Error categories

APIs SHOULD distinguish:

- Authentication failure.
- Authorization denial.
- Invalid request.
- Contract version mismatch.
- Domain rejection.
- Conflict.
- Rate limit.
- Dependency unavailable.
- Timeout.
- Indeterminate outcome.
- Internal failure.

### 18.3 Error disclosure

Error messages MUST NOT reveal sensitive information, credentials, private record contents, or unauthorized record existence.

### 18.4 Partial failure

Batch and multi-step operations MUST identify successful, failed, pending, and indeterminate items without misrepresenting the overall outcome.

### 18.5 Recovery guidance

Where safe, errors SHOULD include actionable recovery guidance and correlation references.

## 19. Security and privacy requirements

### 19.1 Transport security

Protected API communication MUST use approved secure transport.

### 19.2 Secret management

API secrets MUST NOT be embedded in source code, client applications, public configuration, or logs.

### 19.3 Input and output protection

APIs MUST validate untrusted input and prevent unauthorized output disclosure.

### 19.4 Data minimization

API responses MUST disclose only information required by the authorized purpose.

### 19.5 Sensitive operations

Sensitive operations MUST use appropriate authorization freshness, stronger authentication, additional verification, or dual control where required.

### 19.6 Audit

Security-relevant API activity MUST generate appropriate audit evidence.

Audit requirements MUST distinguish requests, decisions, domain events, and transport activity.

## 20. API observability and operations

APIs SHOULD expose operational metrics covering:

- Request volume.
- Latency.
- Error rates.
- Authorization denials.
- Rate limiting.
- Dependency failures.
- Queue backlog.
- Retry counts.
- Idempotency conflicts.
- Contract-version distribution.
- Integration health.
- Webhook delivery.
- Reconciliation backlog.

Observability MUST preserve privacy and must not expose raw secrets or unnecessary personal information.

### 20.1 Correlation

Correlation identifiers SHOULD connect related requests, messages, events, and domain operations.

Correlation identifiers MUST NOT be treated as substitutes for individual event or message identity.

### 20.2 Incident response

Security and availability incidents MUST follow approved incident management procedures.

The system MUST preserve evidence required for investigation.

## 21. Extensibility and independent implementations

### 21.1 Extension interfaces

Extensions MUST use approved API and event contracts.

Extensions MUST NOT directly access unrelated authoritative storage.

### 21.2 Permission model

Every extension MUST declare required capabilities and receive only approved scopes.

### 21.3 Independent vendors

Independent vendors MUST be able to implement UEP-compatible interfaces without depending on OmniEd's internal source code or private database schema.

### 21.4 Conformance

Vendor claims of compatibility MUST identify:

- Contract versions.
- Supported operations.
- Supported profiles.
- Authorization behavior.
- Error semantics.
- Idempotency behavior.
- Security limitations.
- Conformance evidence.

## 22. Reliability and disaster recovery

### 22.1 API availability

APIs SHOULD have service-specific reliability objectives.

### 22.2 Dependency isolation

Failure of one external provider SHOULD NOT unnecessarily disable unrelated OmniEd domains.

### 22.3 Circuit breaking and backpressure

Implementations SHOULD use bounded retries, backpressure, timeouts, and dependency isolation where appropriate.

### 22.4 Durable operations

Material commands MUST preserve sufficient durable evidence to recover or reconcile their outcomes.

### 22.5 Recovery

API recovery MUST preserve request identity, idempotency state, event provenance, and domain outcomes.

A recovered API MUST NOT blindly replay commands that may already have executed.

## 23. Verification and conformance

Implementations MUST demonstrate the following behaviors.

### 23.1 Authentication and authorization

- Unauthenticated protected requests MUST be rejected.
- A valid identity MUST NOT automatically grant access to every operation.
- Forged tenant and institution identifiers MUST NOT expand scope.
- Service principals MUST NOT impersonate human actors.
- Cross-institution access MUST require explicit authority.
- Indeterminate authorization MUST NOT allow execution.

### 23.2 Contract integrity

- Unknown or unsupported contract versions MUST be handled safely.
- Breaking semantic changes MUST follow approved migration rules.
- API documentation MUST match actual operation semantics.
- Domain ownership MUST remain explicit.
- Internal database access MUST NOT be treated as a supported external contract.

### 23.3 Idempotency and lifecycle

- Duplicate commands MUST NOT create duplicate effects.
- Conflicting idempotency keys MUST be detected.
- A timeout MUST NOT be treated as confirmed failure.
- Transport acknowledgement MUST NOT be represented as business completion.
- Indeterminate operations MUST be reconcilable.
- Partial batch outcomes MUST be accurately reported.

### 23.4 Webhooks and messaging

- Invalid webhook signatures MUST be rejected.
- Replayed messages MUST be detected.
- Duplicate delivery MUST NOT create duplicate effects.
- Delivery acknowledgement MUST NOT establish business completion.
- Revoked subscriptions MUST no longer receive protected events.

### 23.5 Security and privacy

- Sensitive information MUST NOT appear in unauthorized API responses.
- Secrets MUST NOT appear in logs.
- Rate limits MUST constrain abuse.
- Bulk extraction MUST require appropriate authorization.
- Administrative APIs MUST enforce separate privileges.
- Provider integrations MUST respect recipient obligations.

### 23.6 Offline and recovery

- Offline commands MUST remain distinct from executed operations.
- Expired authorization MUST be rejected or quarantined according to policy.
- Reconnection MUST preserve idempotency and provenance.
- Recovery MUST not duplicate material effects.
- External provider outage MUST not imply success.

### 23.7 Independent implementation

- A third-party implementation MUST be able to use documented contracts without OmniEd source access.
- Conformance tests MUST verify semantic and security compatibility, not only schema compatibility.
- Unsupported capabilities MUST be declared rather than silently approximated.

## 24. Alternatives considered

### 24.1 Direct database integration

Rejected as the standard integration model.

Direct database access bypasses domain ownership, validation, authorization, lifecycle, and audit boundaries.

### 24.2 One centralized API service owning all business logic

Rejected.

A central gateway or integration layer may provide shared infrastructure, but domain authority and business invariants must remain with their responsible domains.

### 24.3 Internal services trusted by network location

Rejected.

Internal network placement does not establish identity or authorization.

### 24.4 Synchronous communication for every operation

Rejected.

Long-running, distributed, and unreliable-network operations require asynchronous contracts and reconciliation.

### 24.5 One technology mandated for all integrations

Rejected.

The architecture defines semantic and security contracts while permitting suitable transport and implementation choices.

## 25. Consequences

### Positive consequences

- Domain authority remains explicit.
- Internal and external integrations use consistent security rules.
- Independent vendors can implement compatible interfaces.
- Duplicate effects and ambiguous outcomes are reduced.
- Integration failures become observable and recoverable.
- External providers remain replaceable.
- Offline and low-bandwidth operation can be supported.
- Privacy and institutional boundaries remain enforceable.

### Costs and trade-offs

- Contract governance requires ongoing ownership.
- Fine-grained authorization adds implementation complexity.
- Version compatibility requires migration planning.
- Asynchronous operations require reconciliation.
- Provider adapters create maintenance responsibilities.
- Audit and observability require storage and operational investment.

These costs are accepted to preserve security, interoperability, and institutional control.

## 26. Open questions requiring governance

1. Which API styles and transports will be recommended for different integration profiles?
2. What API contract description and schema registry standards will be adopted?
3. What authentication profiles are mandatory for external integrations?
4. What default rate limits apply to public and institutional APIs?
5. What compatibility and deprecation periods should be required?
6. What webhook verification profile will be standardized?
7. Which APIs may support offline commands?
8. What evidence is required for third-party integration certification?
9. What external provider security assurance is mandatory?
10. What bulk data exchange profiles will be approved?
11. What API operations require stronger authentication or dual control?
12. What public developer onboarding and integration lifecycle will be supported?

No open question authorizes weakening UEP constitutional, authorization, privacy, or safeguarding requirements.

## 27. Approval and change control

This document is proposed for architecture review.

It MUST NOT be represented as formally approved until the designated governance authority records:

- Approval decision.
- Approving authority.
- Approval date.
- Approved version.
- Conditions or exceptions.
- Related UEP dependencies.
- Required conformance changes.

Changes affecting UEP contracts, institutional authority, authorization, privacy, cryptographic trust, or safeguarding MUST receive the appropriate governance review.

## 28. Final architectural rule

**OmniEd APIs and integrations are controlled interfaces to authorized capabilities, not shortcuts around institutional authority. Every request, message, event, response, and external exchange must preserve identity, authorization, ownership, provenance, lifecycle semantics, and accountability.**