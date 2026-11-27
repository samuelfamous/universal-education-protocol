# UEP-ADR-015: Reliability, Service Objectives, Recovery Point and Recovery Time Profiles

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-015 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for reliability, service objectives, recovery point and recovery time profiles. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

Education operations include routine information access and high-impact workflows such as attendance, safeguarding handover, enrollment, assessment, payments and institutional reporting. One universal uptime target would conceal material differences in risk and operating conditions. Reliability contracts must be measurable and must never turn an unknown outcome into a success claim.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

UEP implementations MUST declare measurable reliability objectives and recovery behavior by service and risk class. UEP MUST distinguish service availability from correctness, integrity, safety and successful completion of a business workflow.

## 5. Normative requirements

### 5.1 Service profile

Each production service MUST declare its criticality, service boundary, dependencies, operating window, SLI definitions, SLO targets and measurement method.

### 5.2 SLO governance

Numerical SLO targets MUST be selected from workload evidence, user impact, risk analysis, operational capability and cost. This ADR does not invent universal percentages.

### 5.3 Correctness

Availability MUST NOT be measured as success if the service returns incorrect, unauthorized, stale or integrity-compromised results.

### 5.4 Workflow outcome

A request accepted for processing MUST remain distinct from a completed business outcome. Timeouts and interrupted responses MUST be treated as indeterminate unless authoritative evidence proves success or failure.

### 5.5 RPO/RTO

Each service and data class MUST define approved recovery point objective (RPO) and recovery time objective (RTO), including the method by which compliance is measured.

### 5.6 Durability

Accepted authoritative records and events MUST meet the declared durability profile. Acknowledgement MUST NOT be issued before the required durability boundary is satisfied.

### 5.7 Retry safety

Retries MUST be bounded and use idempotency. Uncertain material outcomes MUST be reconciled before a new attempt.

### 5.8 Dependency failure

Services MUST define bounded timeout, backoff, circuit breaking, queueing, fallback and recovery behavior for critical dependencies.

### 5.9 Queue operations

Queues MUST define durability, ordering scope, retention, retry policy, dead-letter handling, replay authorization and backlog alerting.

### 5.10 Disaster recovery

Recovery plans MUST cover backup integrity, restore testing, dependency restoration, key recovery, identity and policy services, reconciliation and audit continuity.

### 5.11 Degraded operation

Degraded modes MUST be explicitly approved by workflow and risk. Safeguarding and authorization requirements MUST NOT be silently weakened to preserve availability.

### 5.12 Observability

Services MUST expose health, latency, error, saturation, queue lag, reconciliation backlog and security-relevant signals with privacy-safe telemetry.

### 5.13 Incident learning

Material incidents MUST produce accountable review, corrective actions, evidence preservation and updates to risk and recovery plans.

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

1. A payment request times out after submission; the platform reports indeterminate and reconciles provider status before retry.
2. A service is reachable but returns stale or unauthorized data; the SLI does not count this as a successful operation.
3. A regional outage occurs; recovery meets the declared RTO/RPO and preserves event identity and audit continuity.
4. A queue backlog exceeds its approved threshold; alerts fire and replay does not duplicate business effects.
5. A CST is disconnected; local safeguarding fallback and escalation remain active rather than silently treating the room as covered.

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

1. Define service criticality tiers and approved SLO/RPO/RTO profiles.
2. Define measurement windows, error-budget policy and reporting requirements.
3. Define disaster-recovery exercise frequency and evidence requirements.
4. Define minimum observability and incident-severity taxonomy.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-006; UEP-ADR-007; UEP-ADR-011; UEP-ADR-012; UEP-ADR-018; UEP Reliability and Resilience Architecture.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-015 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-015.*
