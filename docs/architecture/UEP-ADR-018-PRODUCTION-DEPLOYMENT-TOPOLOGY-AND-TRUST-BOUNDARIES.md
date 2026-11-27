# UEP-ADR-018: Production Deployment Topology, Trust Boundaries and Operational Separation

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-018 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for production deployment topology, trust boundaries and operational separation. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

UEP must be deployable by independent vendors and institutions with different legal, operational, connectivity and scale requirements. A single mandatory cloud topology would undermine portability; unconstrained deployment would weaken trust boundaries, isolation, key management and recovery.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

UEP MUST define technology-independent production topology requirements and trust boundaries while allowing conforming implementations to choose cloud, on-premises, hybrid and edge deployment models.

## 5. Normative requirements

### 5.1 Topology neutrality

UEP MUST specify security and operational properties rather than require one cloud provider, database, operating system, network architecture or service decomposition.

### 5.2 Trust zones

Implementations MUST document trust zones and boundaries for clients, institutional networks, edge runtimes, public ingress, application services, policy enforcement, data stores, key services, integration gateways, observability and administrative control planes as applicable.

### 5.3 Separation of duties

Administrative, operational, security, data access and key-management duties MUST be separated according to risk. A database administrator MUST NOT gain unrestricted authority to read or alter learner records merely through infrastructure privileges.

### 5.4 Tenant isolation

Isolation MUST be enforced at trusted service and data boundaries. Network segmentation alone is insufficient. Tenant and institution context MUST be resolved and enforced server-side.

### 5.5 Policy enforcement

Protected operations MUST pass through a trusted policy enforcement boundary. Frontend checks, network location or private API reachability MUST NOT be treated as authorization.

### 5.6 Data plane/control plane

Where a deployment separates control-plane and data-plane responsibilities, the separation, authority, failure behavior and data flows MUST be documented. Control-plane compromise MUST not silently grant unrestricted data-plane access.

### 5.7 Key isolation

Signing and encryption key services MUST be protected from ordinary application and database administration. Key use MUST be authorized, logged and revocable.

### 5.8 Environment separation

Development, test, staging and production environments MUST be separated. Production personal data MUST NOT be copied into lower environments without approved minimization and protection.

### 5.9 Network security

External and internal communications MUST use authenticated, integrity-protected channels appropriate to the threat model. Internal network location MUST NOT replace identity or authorization.

### 5.10 Resilience

Topology MUST support declared availability, backup, restore, disaster recovery, queue durability and reconciliation objectives under UEP-ADR-015.

### 5.11 Edge integration

Edge and local runtimes MUST use approved profiles under UEP-ADR-012 and MUST NOT create uncontrolled alternate authority paths.

### 5.12 Observability

Logs, metrics and traces MUST be protected against unauthorized access and tampering, and MUST minimize sensitive data.

### 5.13 Deployment evidence

Production deployments MUST maintain architecture diagrams, asset inventory, trust-boundary analysis, threat model, data-flow map, recovery plan, key inventory and conformance evidence.

### 5.14 Change control

Material topology changes MUST trigger security, privacy, reliability and conformance review before production rollout.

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

1. A database administrator attempts to query learner data directly; privileged access controls, approval and audit requirements prevent unrestricted access.
2. A private API is reachable from an institutional network; the request still undergoes authentication and authorization.
3. A cloud provider outage occurs; the deployment follows its approved recovery profile without losing accepted authoritative events.
4. A vendor deploys UEP on-premises rather than in public cloud; conformance is based on required properties and evidence, not provider identity.
5. A control-plane credential is compromised; blast-radius controls prevent automatic unrestricted access to all institutional data.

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

1. Define reference topology patterns for cloud, on-premises, hybrid and edge without making any one mandatory.
2. Define minimum privileged-access management and separation-of-duties evidence.
3. Define baseline network, key-service and administrative trust-boundary controls.
4. Define deployment conformance evidence and independent assessment expectations.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-005; UEP-ADR-008; UEP-ADR-012; UEP-ADR-014; UEP-ADR-015; UEP Threat Model and Security Risk Register; UEP Deployment and Infrastructure Architecture.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-018 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-018.*
