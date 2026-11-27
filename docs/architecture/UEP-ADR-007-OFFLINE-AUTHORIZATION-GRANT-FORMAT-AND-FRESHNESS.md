# UEP-ADR-007: Offline Authorization Grant Format, Scope, Freshness and Revocation

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-007 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for offline authorization grant format, scope, freshness and revocation. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

Institutions must continue selected work during network interruption. Offline operation creates a period in which current policy, membership, delegation, device status and revocation information may be unavailable. A safe protocol must define what authority was deliberately delegated in advance, for how long, on which device, for which subject, institution, resource, action and purpose.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

Offline authorization MUST be based on a verifiable, bounded, explicit grant. Offline capability MUST NOT be inferred from a cached role, prior login, device possession or previously successful online request.

## 5. Normative requirements

### 5.1 Grant issuer

An offline grant MUST be issued by an authorized policy authority or an explicitly delegated grant issuer. The issuer's authority and signing credential MUST be verifiable.

### 5.2 Required scope

A grant MUST identify its subject or service principal, device or approved device class, tenant, institution, resource scope, permitted actions, purpose, issue time, expiry, policy version, grant identifier and issuer.

### 5.3 Bounded validity

Every grant MUST have a finite validity period and MUST NOT be renewable indefinitely without policy re-evaluation. Maximum lifetimes MUST be set by risk class and approved governance profile; UEP does not set an unsupported universal duration.

### 5.4 Least privilege

A grant MUST authorize only the minimum actions and resources required for the declared offline workflow. Wildcard institution, tenant, learner or action scope MUST be prohibited unless a separately approved protocol profile proves necessity and boundedness.

### 5.5 Device binding

Where device binding is required, the grant MUST be cryptographically bound to the approved device credential. Device binding does not prove device integrity or authorize the human operator.

### 5.6 Event-time evidence

An offline action MUST retain evidence of the grant and policy context under which it was performed, including grant identifier, policy version, relevant time evidence and device sequence where available.

### 5.7 Revocation and freshness

The grant MUST declare its revocation/freshness model. On reconnection, the receiver MUST validate the grant against applicable revocation evidence and policy rules, including the defined boundary for actions performed before or after revocation.

### 5.8 Clock uncertainty

A device clock MUST NOT be treated as inherently trustworthy. Profiles MUST define acceptable clock uncertainty, trusted time evidence and behavior when time validity cannot be established.

### 5.9 Risk restrictions

High-impact actions—including sensitive safeguarding, identity changes, financial settlement and irreversible institutional decisions—MUST require online authorization or a specifically approved high-assurance offline profile. Absence of connectivity does not lower the authorization standard.

### 5.10 Reconciliation

Offline evidence MUST be reconciled on reconnection. The receiving authority validates identity, grant scope, event-time authorization, current policy, ownership, integrity, schema and idempotency before accepting the resulting domain event.

### 5.11 No silent authority

A locally queued command is not proof of execution. A signed offline event is evidence for evaluation, not automatic institutional truth.

## 6. Authority, ownership and security boundary

Implementations MUST apply this ADR consistently with the UEP Constitution and the applicable identity, tenancy, authorization, event, audit, privacy and safeguarding contracts. No tenant identifier, institution identifier, role, relationship, credential, device identity, signature or model output supplied by an untrusted party independently establishes authority.

Every protected operation MUST be evaluated at a trusted authorization boundary using server-resolved context and applicable policy. The record-owning institution remains explicit wherever authoritative institutional records are involved. Technical custody, hosting, integration or participation does not silently transfer ownership or authority.

## 7. Lifecycle and failure behavior

Implementations MUST define the relevant lifecycle states, transitions, expiry, revocation, correction, rejection, quarantine and recovery behavior for this decision. Unknown, incomplete, conflicting or unverifiable evidence MUST NOT be silently promoted to permission or authoritative institutional truth.

Where an outcome is uncertain, implementations MUST preserve the uncertainty and reconcile against the authoritative owner or provider before retrying or reporting completion. Failure behavior MUST be bounded, observable and auditable.

## 8. Interoperability and compatibility

Implementations MUST expose the contract identity and version applicable to this decision. They MUST preserve required identifiers, semantics, provenance, authorization evidence and lifecycle meaning across integrations and migrations. Unsupported versions or unknown security-critical semantics MUST fail safely.

Vendor-specific extensions MAY add capabilities but MUST NOT redefine mandatory UEP semantics, bypass trusted authorization boundaries or weaken constitutional invariants.

## 9. Privacy and data protection

Implementations MUST apply purpose limitation, data minimization, classification, access restriction, retention and disposition requirements applicable to the data and jurisdiction. Operational logs and diagnostic telemetry MUST NOT collect unnecessary personal data, secrets or unrestricted payload copies.

## 10. Verification and conformance

Conformance MUST test observable behavior and security properties, not merely schema validity or successful API responses. A conforming implementation MUST demonstrate the following scenarios:

1. A grant for Institution A is presented to Institution B; the action is denied because institution scope does not match.
2. A grant expires while the device is offline; subsequent actions are not accepted under that expired grant.
3. A device is revoked while disconnected; reconnection applies the declared revocation boundary and quarantines evidence that falls outside permitted authority.
4. A valid grant permits a narrowly scoped attendance capture but does not permit grade alteration or learner-record export.
5. A device clock is materially uncertain; the system does not silently assume the action occurred within the grant validity window.

Additional conformance tests MUST cover unauthorized access, cross-tenant and cross-institution isolation, malformed or unsupported contracts, replay/retry behavior where relevant, audit evidence, privacy controls and failure recovery.

## 11. Alternatives considered

### 11.1 Leave behavior implementation-defined

Rejected. Unspecified behavior would permit incompatible interpretations across vendors and institutions, particularly at security, ownership, lifecycle and failure boundaries.

### 11.2 Delegate the decision entirely to OmniEd

Rejected. UEP must remain independently implementable. OmniEd may provide a reference implementation but cannot be the sole source of protocol authority.

### 11.3 Mandate one vendor or technology

Rejected unless a future, separately governed profile demonstrates a genuine interoperability or safety necessity. UEP defines required properties and evidence rather than binding the protocol to one stack.

## 12. Consequences

### Positive consequences

- Independent implementations have a common, testable contract.
- Security, ownership and lifecycle behavior is less dependent on vendor assumptions.
- Governance can evolve implementation profiles without silently changing foundational semantics.
- Conformance can identify semantic and operational failures that schema-only tests miss.

### Costs and trade-offs

- Implementers must maintain additional metadata, lifecycle handling and conformance tests.
- Governance must maintain profiles, version rules and evidence requirements.
- Some implementation choices remain intentionally open until threat, legal, operational or interoperability evidence is available.

## 13. Open questions requiring governance

1. Approve grant serialization, signature envelope and supported cryptographic suites in UEP-ADR-008.
2. Set risk-tiered maximum grant lifetimes and clock-skew tolerances using threat analysis.
3. Define authoritative revocation freshness requirements by action risk.
4. Define the treatment of actions whose event-time authorization cannot be established.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-004; UEP-ADR-005; UEP-ADR-006; UEP-ADR-008; UEP-ADR-009; UEP Offline and Synchronization Architecture; UEP Safeguarding Architecture.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-007 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-007.*
