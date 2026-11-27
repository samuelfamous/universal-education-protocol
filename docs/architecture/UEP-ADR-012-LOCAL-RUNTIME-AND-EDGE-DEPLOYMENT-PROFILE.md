# UEP-ADR-012: Local Runtime and Edge Deployment Profile

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-012 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for local runtime and edge deployment profile. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

Institutions may operate in environments with unreliable connectivity, constrained devices, local networks or data-residency requirements. Local execution can improve continuity but can also create independent stores of sensitive data and divergent policy state. Edge deployment must therefore be a governed runtime profile, not an unrestricted local copy of the platform.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

UEP MUST define a portable local-runtime profile for approved institutional workflows while preserving central authority boundaries, tenant isolation, policy enforcement, evidence integrity and eventual reconciliation.

## 5. Normative requirements

### 5.1 Profile separation

UEP MUST distinguish protocol semantics from deployment profiles. A local runtime MUST implement the same relevant UEP contracts and invariants as a centrally hosted implementation.

### 5.2 Approved workload

Each edge workload MUST be explicitly approved, versioned and scoped by workflow, institution, device class, data category and permitted offline behavior.

### 5.3 Authority boundary

An edge runtime MUST NOT claim authority over records or actions outside its delegated scope. Local persistence does not make an event institutionally accepted.

### 5.4 Data minimization

Only data required for approved local workflows MAY be cached or replicated. Each cache MUST have purpose, scope, access controls, retention and deletion rules.

### 5.5 Tenant isolation

Edge storage and execution MUST preserve tenant and institutional isolation. Shared hardware MUST not create shared authorization context.

### 5.6 Credential protection

Edge credentials and signing keys MUST follow UEP-ADR-008. Device identity MUST remain distinct from human identity and authorization.

### 5.7 Policy snapshot

A local runtime MUST identify the policy version and freshness evidence used for offline decisions. Expired or unverifiable policy state MUST trigger the declared safe behavior.

### 5.8 Local authorization

Offline actions MUST be limited by UEP-ADR-007 grants and risk profile. Sensitive operations MUST not become available merely because the central service is unreachable.

### 5.9 Synchronization

Edge-originated evidence MUST retain event identity, provenance, local sequence, causal references and authorization evidence for reconciliation under UEP-ADR-006.

### 5.10 Update integrity

Runtime, policy and configuration updates MUST be authenticated, integrity-checked, versioned and recoverable. Untrusted or partial updates MUST NOT activate.

### 5.11 Isolation

Untrusted integrations and extensions MUST be isolated from protected runtime data and credentials under UEP-ADR-014.

### 5.12 Observability

Edge runtimes MUST report health, policy freshness, queue depth, synchronization lag, credential status and security-relevant failures without unnecessary personal data.

### 5.13 Decommissioning

Decommissioning MUST revoke credentials, remove authorized cached data, preserve required audit evidence and record asset disposition.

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

1. An edge runtime continues approved attendance capture during an outage but cannot alter final grades without an approved grant.
2. A local cache contains records from two institutions; access controls prevent cross-institution disclosure.
3. A runtime update is interrupted; the previous known-good version remains active or the device enters a safe recovery state.
4. An edge device reconnects after policy expiry; it refreshes policy and reconciles queued evidence before resuming sensitive operations.
5. A device is decommissioned; credentials are revoked and cached personal data is disposed of under the applicable schedule.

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

1. Define supported edge deployment profiles and minimum platform capabilities.
2. Define local data cache limits, encryption-at-rest requirements and secure deletion evidence.
3. Define policy freshness thresholds and permitted degraded modes by risk tier.
4. Define update signing, rollback and fleet-management conformance requirements.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-005; UEP-ADR-007; UEP-ADR-008; UEP-ADR-009; UEP-ADR-014; UEP-ADR-015; UEP-ADR-018.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-012 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-012.*
