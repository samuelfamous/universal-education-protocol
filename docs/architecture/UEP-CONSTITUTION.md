# Universal Education Protocol (UEP)

## Constitutional Architecture Specification

**Document ID:** UEP-CONST-001
**Document status:** Revised Draft — ADR-001 incorporated; pending architecture review
**Version:** 0.2.0
**Architecture phase:** Phase 0 — Constitutional Architecture
**Project:** Universal Education Protocol
**Reference implementation:** OmniEd
**Revision date:** 2026-11-16

---

## 1. Purpose

The Universal Education Protocol (UEP) is a technology-independent
protocol for representing, governing, securing, and exchanging
institutional information and operations.

Its purpose is to establish a durable foundation upon which different
educational institutions, applications, service providers, and
independent implementations can interoperate.

UEP is not merely a school management application, learning management
system, database schema, or collection of APIs.

It defines the foundational contracts that allow institutional
systems to communicate and operate consistently.

The protocol must remain useful across changes in:

- Programming languages
- Databases
- Cloud providers
- Operating systems
- Devices
- Networks
- Application interfaces
- Artificial intelligence models
- Institutional structures
- Geographic jurisdictions

The protocol must not depend on one vendor's application or technology
stack.

## 2. Vision

Establish a globally adaptable institutional operating standard that
supports institutions ranging from small educational centers to large
universities and multi-campus organizations.

UEP must support different institutional structures without requiring
every institution to operate identically.

The protocol should enable:

- Consistent institutional identity
- Secure identity and relationship management
- Context-aware authorization
- Institutional event recording
- Financial and operational integrity
- Interoperability between applications
- Local and offline operation
- Reliable synchronization
- Institutional accountability
- Data portability
- Long-term protocol evolution

## 3. System Boundaries

UEP and its reference applications are separate architectural concerns.

### 3.1 Universal Education Protocol

UEP defines:

- Canonical domain concepts
- Institutional identity contracts
- Person and relationship contracts
- Tenant isolation requirements
- Authorization contracts
- Policy evaluation semantics
- Event envelopes and event semantics
- Ledger principles
- Audit and provenance requirements
- Device identity requirements
- Synchronization contracts
- Conflict resolution expectations
- Interoperability interfaces
- Versioning and compatibility rules
- Conformance requirements

UEP must be independently implementable.

An external developer must be able to implement a conforming
application without using OmniEd's source code.

### 3.2 OmniEd

OmniEd is the reference institutional operating platform built
using UEP.

It provides applications, workflows, user experiences, and
institutional capabilities.

Potential application domains include:

- Institutional administration
- People and workforce management
- Academic management
- Curriculum and learning
- Teaching and assessment
- Collaboration
- Communication
- Finance and commerce
- Resources and operations
- Analytics and intelligence
- Safeguarding and supervised movement

OmniEd may evolve independently, provided it continues to satisfy
the UEP contracts it implements.

### 3.3 Specialized applications

Specialized applications may own their own domain workflows while
using UEP contracts for shared institutional capabilities.

Examples include:

- Institutional safeguarding
- Physical access and visitor management
- Parking management
- Transportation operations
- Financial services integrations

A specialized application must not acquire authority over another
domain merely because it shares a user interface or institution.

For example:

- A visitor badge does not authorize the release of a child.
- Building access does not automatically grant classroom access.
- A parent relationship does not automatically authorize every
  collection action.
- A parking payment does not establish a safeguarding handover.

Domain ownership and authorization must remain explicit.

## 4. Foundational Kernel

UEP begins with six foundational domain primitives.

### 4.1 Identity

Represents an identifiable institutional actor or resource.

Examples include:

- Person
- Organization
- Institution
- Device
- Service identity

Identity alone does not grant authority.

### 4.2 Relationship

Represents a meaningful connection between identities and resources.

Examples include:

- Guardian to child
- Teacher to classroom
- Student to institution
- Employee to department
- Driver to assigned trip

Relationships must have defined scope and lifecycle.

### 4.3 Space

Represents a physical or logical location or environment.

Examples include:

- Institution
- Campus
- Building
- Classroom
- Laboratory
- Online learning environment
- Restricted operational zone

A space may have policies, ownership, access rules, and relationships.

### 4.4 Event

Represents an occurrence that has operational significance.

Examples include:

- Attendance recorded
- Assessment submitted
- Payment posted
- Child received by staff
- Authorized handover completed
- Access denied

Events must support traceability, provenance, and reliable processing.

### 4.5 Ledger

Represents a controlled record of accountable transactions,
balances, obligations, or other state changes requiring
financial or operational integrity.

Financial ledgers must support appropriate accounting controls,
including double-entry accounting where applicable.

### 4.6 Policy

Represents rules governing what actions are permitted, denied,
restricted, or subject to additional conditions.

Policies must be evaluated in context.

A role alone must not be treated as universal authorization.

## 5. Foundational System Contracts

The six primitives are not sufficient on their own.

Every conforming implementation must address the following
cross-cutting contracts:

1. Institutional and tenant boundaries
2. Identity lifecycle
3. Relationship lifecycle
4. Authentication
5. Authorization
6. Policy evaluation
7. Audit and provenance
8. Event integrity
9. Versioning and compatibility
10. Synchronization
11. Conflict resolution
12. Device identity and trust
13. Data protection
14. Interoperability
15. Error and failure semantics
16. Normative requirement classification and authority
17. Governance and conflict resolution

These contracts must be defined before their implementation
is considered production-ready.

## 6. Non-Negotiable Principles

### 6.1 Security by design

Security must be part of the architecture, not a feature added
after implementation.

Every sensitive operation must have an explicit authorization
decision.

### 6.2 Tenant isolation

Institutional data and operations must be isolated according to
their ownership and authorization boundaries.

No user, device, service, or institution may access another
tenant's resources merely by changing an identifier in a request.

### 6.3 Least privilege

Actors receive only the authority necessary for their assigned
responsibilities.

Permissions must be scoped by relevant context, including
institution, resource, action, time, and relationship.

### 6.4 Privacy by design

Collect only information necessary for a legitimate purpose.

Sensitive personal information must not be exposed through
unnecessary interfaces, credentials, logs, or integrations.

### 6.5 Offline-first resilience

Critical institutional workflows must be designed for unreliable
connectivity.

Offline operation must have explicit authorization limits,
data freshness rules, synchronization semantics, and recovery
procedures.

Offline mode must not become an unrestricted security bypass.

### 6.6 Reliability

Operations must account for retries, duplicate messages,
partial failures, unavailable services, device outages,
and interrupted workflows.

### 6.7 Auditability

Sensitive actions must be attributable to an authenticated
actor or system identity.

Records must preserve sufficient evidence to reconstruct
important operational decisions.

### 6.8 Interoperability

Implementations must exchange information through documented,
versioned contracts rather than relying on private assumptions.

### 6.9 Maintainability

The architecture must favor explicit boundaries, clear ownership,
testable contracts, and understandable domain rules.

### 6.10 Human accountability

Automation may assist decisions, but sensitive institutional
operations must preserve appropriate human oversight.

An application must not claim that software alone guarantees
physical safety or institutional compliance.

## 7. Authorization Model

UEP must support authorization using multiple dimensions.

These include:

- Actor identity
- Institutional membership
- Role
- Permission
- Resource
- Relationship
- Action
- Time
- Location or operational context
- Applicable policy
- Additional verification evidence

The architecture must support role-based access control (RBAC)
and attribute-based access control (ABAC), with relationship
and contextual authorization where required.

Authentication proves an identity claim.

Authorization evaluates whether an action is permitted.

These are separate decisions.

A successful login must never imply unrestricted access.

## 8. Event and Audit Principles

Important institutional operations must be represented through
well-defined events.

Events must support:

- Unique identity
- Event type
- Tenant and institutional context
- Actor or system identity
- Resource identity
- Occurrence time
- Recording time
- Schema version
- Correlation and causation references where applicable
- Integrity and provenance information

Implementations must define idempotency and duplicate-processing
behavior.

Where historical accountability is required, corrections should
preserve the original record and create an attributable correction
or superseding record.

Audit history must not be treated as ordinary mutable application
state.

## 9. Offline and Synchronization Principles

UEP must support institutions operating with:

- Unreliable internet
- Expensive mobile data
- Intermittent power
- Local networks
- On-premises infrastructure
- Edge devices
- Multiple disconnected endpoints

Implementations must define:

- Local data ownership
- Event persistence
- Synchronization boundaries
- Retry behavior
- Idempotency
- Conflict resolution
- Authorization freshness
- Revocation handling
- Recovery after device failure

Not every operation is safe to perform offline.

Sensitive operations must have explicit offline policies.

A stale authorization record must not silently override a
known or potentially newer restriction.

## 10. Domain Ownership

Each domain must have an identifiable owner responsible for
its authoritative state and business rules.

Shared infrastructure does not mean shared unrestricted authority.

For example:

- Identity owns identity lifecycle.
- Finance owns financial transaction rules.
- Academic management owns academic records.
- Safeguarding owns supervised-person protection workflows.
- Physical access owns visitor and facility access workflows.

Applications may exchange evidence and commands through
documented contracts.

They must not silently modify another domain's authoritative
records.

## 11. Artificial Intelligence Boundary

Artificial intelligence is an optional capability above
the foundational protocol.

AI may assist with:

- Recommendations
- Search
- Summarization
- Learning support
- Analytics
- Workflow assistance
- Administrative automation

AI must not become the authoritative source of institutional
identity, financial truth, authorization, or safeguarding decisions.

Sensitive actions must remain subject to deterministic,
auditable policy enforcement and appropriate human oversight.

The protocol must remain functional if every AI service is
unavailable.

## 12. Global Adaptability and Jurisdictional Requirements

UEP must distinguish universal technical contracts from
jurisdiction-specific institutional rules.

Implementations must be able to identify and configure applicable:

- Legal requirements
- Privacy requirements
- Educational structures
- Academic calendars
- Curriculum frameworks
- Financial rules
- Language and accessibility requirements
- Child protection requirements
- Records retention requirements

A local configuration must not weaken mandatory UEP security
and integrity invariants.

The protocol must not assume that every country or institution
has identical laws, governance, or operational structures.

Each implementation must identify the jurisdictions applicable
to the people, institutions, data, operations, and services within
its scope. A legal requirement in one jurisdiction must not be
assumed to apply universally to every UEP implementation.

Where an applicable legal obligation conflicts with a UEP
requirement, the implementation must not silently ignore either
requirement or invent an informal exception. It must:

1. Identify the affected jurisdiction and the legal obligation.
2. Identify the specific UEP requirement and affected scope.
3. Preserve all UEP protections that can lawfully remain in force.
4. Apply the legally required treatment only to the extent and
   scope necessary to address the conflict.
5. Record the rationale, authority, approver, affected capabilities,
   duration or review condition, and resulting safeguards.
6. Escalate unresolved material conflicts through the designated
   legal and UEP governance processes before claiming conformance
   for the affected capability.

An implementation must not use jurisdictional configuration as a
general mechanism for weakening unrelated UEP requirements.

## 13. Evolution and Compatibility

UEP must be versioned.

Protocol evolution must address:

- Semantic versioning or an explicitly defined equivalent
- Backward compatibility
- Deprecation
- Schema migration
- Capability negotiation
- Independent implementation compatibility
- Conformance testing
- Security updates
- Governance and change approval

Breaking changes must be deliberate, documented, and accompanied
by migration guidance.

No implementation should depend on undocumented behavior.

Normative changes must identify affected specifications,
compatibility implications, migration requirements, and the
conformance tests needed to verify the change.

## 14. Conformance and Verification

A UEP implementation must be verifiable against documented
contracts.

Conformance requirements should include:

- Tenant isolation tests
- Authorization tests
- Event integrity tests
- Audit completeness tests
- Synchronization tests
- Idempotency tests
- Conflict resolution tests
- Version compatibility tests
- Data portability tests
- Failure and recovery tests
- Normative authority and policy-weakening tests
- Jurisdictional conflict-handling tests where applicable

Passing ordinary application tests alone does not establish
protocol conformance.

An implementation must not claim conformance to a requirement
that it has intentionally disabled, weakened, or left unresolved
through local configuration.

## 15. Normative Language and Requirement Classification

UEP specifications must use consistent normative terminology.
The terms below have specific meanings when written in uppercase
as requirement keywords.

### 15.1 MUST and MUST NOT

**MUST** identifies an absolute requirement for conformance within
the stated scope.

**MUST NOT** identifies an absolute prohibition for conformance
within the stated scope.

A requirement using MUST or MUST NOT is mandatory unless an
applicable legal conflict is handled through the jurisdictional
process in Section 12 and the normative governance process in
Section 16.

### 15.2 SHOULD and SHOULD NOT

**SHOULD** identifies a recommended requirement. An implementation
may depart from it only when it has a documented, technically and
operationally justified reason and the departure does not violate
a MUST or MUST NOT requirement, applicable law, or another
mandatory constraint.

**SHOULD NOT** identifies a practice that is normally discouraged.
A departure requires documented justification and must remain
consistent with all mandatory requirements.

A SHOULD requirement is not an informal permission to bypass a
mandatory safeguard.

### 15.3 MAY

**MAY** identifies an optional capability or permitted choice.
An implementation may omit or select it, provided that doing so
does not violate another requirement or misrepresent conformance.

### 15.4 Requirement scope and classification

Every normative requirement must be understandable in context.
Specifications should identify:

- A stable requirement identifier.
- The requirement statement and normative keyword.
- The applicable domain, actors, resources, and operational scope.
- Whether the requirement is universal, jurisdiction-dependent,
  institution-configurable, or implementation-specific.
- Its dependencies and related requirements.
- Its verification or conformance method.

A requirement's classification must not be inferred solely from
its location in a document, an implementation's behavior, or an
administrator's interpretation.

## 16. Normative Authority, Conflict Resolution, and Architecture Governance

UEP specifications must have an explicit authority model so that
independent implementations can determine which requirements govern
when documents, policies, and configurations interact.

### 16.1 Authority model

The following authority levels govern UEP implementation and
conformance. They are not a claim that every legal obligation has
global territorial effect; jurisdiction and scope must be established
as described in Section 12.

1. **Applicable law and legally binding obligations.** Applicable
   statutes, regulations, binding court orders, and other legally
   enforceable obligations govern within their lawful jurisdiction
   and scope. A legal obligation must not be generalized beyond
   that scope.
2. **UEP Constitution.** The Constitution establishes foundational
   protocol invariants, boundaries, governance rules, and the
   normative authority model. Domain specifications must conform
   to it.
3. **UEP domain specifications.** Domain specifications define
   specialized mandatory and optional contracts. They may add
   domain-specific requirements and strengthen constitutional
   protections, but must not silently weaken or contradict a
   constitutional invariant.
4. **Approved institutional policies.** Institutional policies
   may select permitted options and impose stricter requirements
   where law and UEP allow. They must not weaken applicable law
   or mandatory UEP requirements.
5. **Application and deployment configuration.** Configuration
   may select supported capabilities and operational settings
   within the authority granted by higher-level requirements.
   It must not create authority or disable mandatory controls.
6. **User preferences.** Preferences may affect personal experience
   and optional behavior only. They must not change institutional
   truth, access authority, legal obligations, or mandatory controls.

### 16.2 Rules for interpreting authority

The authority model must be applied with the following rules:

- A lower authority level must not override a higher-level
  mandatory requirement.
- A domain specification may strengthen a constitutional
  requirement when the additional restriction is within its
  domain and does not conflict with applicable law.
- Institutional policies may strengthen requirements where
  permitted, but cannot grant an exception to a mandatory UEP
  invariant by themselves.
- Application configuration must not grant permissions prohibited
  by applicable policy or protocol requirements.
- User preferences must never be interpreted as authorization.
- A more specific requirement may refine a general requirement
  only when it remains consistent with the higher-level authority.
- If two requirements at the same authority level conflict, the
  implementation must not resolve the conflict merely by choosing
  the newest, easiest, or least restrictive interpretation.
  The conflict must be referred to the responsible governance
  authority and documented.

### 16.3 Conflict-resolution process

When a potential conflict is identified, the responsible
implementation or governance authority must:

1. Preserve the exact text, identifiers, versions, and sources
   of the conflicting requirements.
2. Identify affected jurisdictions, institutions, domains,
   actors, resources, and operations.
3. Determine whether the conflict is real, or whether the
   requirements address different scopes or conditions.
4. Identify the authority level of each requirement.
5. Obtain legal review when an applicable legal obligation is
   involved or reasonably uncertain.
6. Apply the governing requirement only within its proper scope.
7. Record the decision, rationale, evidence, approver, affected
   implementations, safeguards, and review conditions.
8. Update affected specifications and conformance tests through
   controlled change management when the protocol itself must
   change.

An unresolved conflict affecting a sensitive or safety-critical
operation must not be silently interpreted as permission. The
implementation must use the applicable safe fallback, restrict
the affected operation when required, and escalate the conflict
for authorized resolution.

### 16.4 Exceptions and jurisdictional deviations

An exception is not an informal configuration override.

Any permitted exception or jurisdictional deviation must identify:

- The legal or governance authority supporting it.
- The exact requirement and scope affected.
- The affected jurisdiction, institution, capability, and data.
- The reason the exception is necessary.
- The controls and protections that remain in force.
- The approving authority and accountable owner.
- The effective date, expiry or review condition.
- The evidence and audit records required.

An exception must be no broader or longer than necessary.
It must not be used to waive unrelated requirements or to
conceal a nonconforming implementation.

### 16.5 Architecture governance

Architectural decisions must be documented.

Every significant decision should record:

- Problem statement
- Context
- Options considered
- Decision
- Rationale
- Security implications
- Operational implications
- Affected specifications and requirements
- Conformance and migration implications
- Consequences
- Approving authority
- Revisit conditions

Normative changes must be versioned and reviewed for their
impact on independent implementations.

No implementation convenience should silently override a
constitutional security or domain boundary.

### 16.6 Establishment and limits of governance authority

UEP governance authority must be established through a legitimate,
documented and traceable founding or appointment process.

The existence of a governance charter, architecture document,
repository, proposed council or published membership list does not,
by itself, establish an authorized governance body.

No document author, founder, implementer, commercial organization
or proposed governance member acquires permanent constitutional
or protocol approval authority solely through authorship,
participation, ownership of infrastructure or publication.

A governance framework may define proposed bodies, mandates,
appointment procedures, voting rules, review responsibilities
and appeal mechanisms. Those arrangements remain proposals
until adopted through a documented process authorized to
establish them.

Any temporary founding stewardship must identify:

- The source and evidence of its authority.
- The individuals or organizations exercising that authority.
- Its exact mandate and permitted decisions.
- Its scope, limitations and conflicts of interest.
- Its effective date and expiry or transition condition.
- The process for independent review and succession.

Temporary stewardship must not claim permanent constitutional
legitimacy or approve matters outside its documented mandate.

UEP protocol governance is limited to the authority established
for the UEP protocol, its specifications, normative contracts,
protocol versions and associated conformance governance.

UEP protocol governance does not, merely by virtue of that role,
acquire authority over an institution legal decision, learner
record, employment decision, institutional policy or other
institution-owned matter.

OmniEd product and architecture governance remains distinct
from UEP protocol governance. OmniEd must comply with applicable
UEP requirements but does not acquire authority to amend UEP.

Constitutional amendments and normative protocol approvals must
identify the actual approving authority, its mandate, the
applicable decision procedure and the approval evidence.

A proposed governance charter does not approve itself.
A proposed appointment does not establish itself.
A technical review does not constitute governance approval.

Until an authorized founding or established governance process
has been completed and recorded, proposed governance bodies,
appointments, voting thresholds and approval procedures must
not be represented as formally constituted or operational.

Existing documents and ADRs retain their actual recorded status.
Their presence in a repository, implementation or architecture
baseline must not be interpreted as retrospective approval.

## 17. Foundational Architectural Rule

UEP must not couple institutional truth to:

- A particular user interface
- A particular application
- A particular device
- A particular database
- A particular network
- A particular cloud provider
- A particular programming language
- A particular AI model

The protocol defines durable institutional contracts.

Implementations may change.

The contracts and their guarantees must remain understandable,
testable, and governable.

---

**End of UEP Constitutional Architecture Specification — Draft 0.2.0**
