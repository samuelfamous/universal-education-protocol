# UEP-ADR-009: Privacy Classification, Retention and Data Lifecycle

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-009 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for privacy classification, retention and data lifecycle. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

Education records can include identity, learner progress, safeguarding, health-related information, family relationships, financial records, communications and operational telemetry. A single universal retention period or access rule would be unsafe and legally inaccurate across jurisdictions and institutional purposes.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

UEP MUST provide a technology-independent data classification and lifecycle framework that governs collection, use, disclosure, retention, correction, deletion, anonymization, legal holds and evidence preservation.

## 5. Normative requirements

### 5.1 Purpose limitation

Personal data MUST be collected and processed for a defined, legitimate and documented purpose. A technically possible use is not automatically an authorized use.

### 5.2 Minimization

Contracts and implementations MUST collect and expose only data necessary for the declared purpose and authorized operation.

### 5.3 Classification

Each data category MUST be assigned a documented classification based on sensitivity, impact, legal obligations and disclosure risk. Classification MUST drive access, handling, storage, transfer, logging and retention controls.

### 5.4 Ownership and custody

Data ownership/accountability, record-owning institution, data controller or equivalent accountable party, processor/custodian and participating institution MUST remain distinguishable. Technical hosting does not transfer institutional ownership.

### 5.5 Retention schedule

Each record class MUST have an accountable retention rule, trigger, duration or criteria, disposition method and legal basis. UEP MUST NOT invent one global retention period.

### 5.6 Deletion and erasure

Where deletion is legally and operationally required, implementations MUST provide controlled deletion or effective de-identification, including applicable replicas, indexes, caches and downstream processors, subject to lawful exceptions.

### 5.7 Append-only evidence

Append-only audit and ledger principles do not create unlimited retention authority. Where records cannot be physically removed, access restriction, cryptographic erasure, redaction or irreversible anonymization MUST be evaluated under applicable law and governance.

### 5.8 Legal hold

A legal hold MUST suspend ordinary disposition only for identified records and scope, be authorized and time-bounded or periodically reviewed, and preserve the reason, issuer and release evidence.

### 5.9 Correction

Corrections MUST preserve required provenance and audit history. The system MUST distinguish correction of inaccurate personal data from silent alteration of historical evidence.

### 5.10 Anonymization

Anonymization MUST be assessed against realistic re-identification risk and auxiliary data. Pseudonymization MUST NOT be represented as anonymization.

### 5.11 Data subject rights

Implementations MUST support applicable rights workflows, including access, correction, portability, restriction, objection or deletion where required by jurisdiction and context.

### 5.12 Secondary use

Research, analytics, model training, advertising or unrelated secondary use MUST require a documented lawful basis, purpose review and required consent/authorization; access for one educational purpose does not imply permission for another.

### 5.13 Logs and telemetry

Logs MUST avoid unnecessary personal data and secrets. Diagnostic convenience MUST NOT justify copying full learner records into operational telemetry.

### 5.14 Cross-border processing

Cross-border transfers MUST be evaluated against applicable jurisdictional requirements, transfer mechanisms, institutional agreements and data classification.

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

1. A learner record reaches its approved retention trigger; disposition is performed and evidenced unless a valid legal hold applies.
2. A legal hold is issued for a defined case; unrelated records continue through normal retention schedules.
3. A learner requests correction; the authoritative record is corrected through the approved process while required provenance remains available.
4. A system exports analytics; direct identifiers and unnecessary sensitive attributes are excluded or appropriately protected.
5. A backup expires after the approved retention period; the implementation demonstrates how deletion propagates through recovery copies.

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

1. Define a jurisdiction-aware classification taxonomy and mapping profile.
2. Define record-class schedules through institutional and legal governance, not this protocol ADR.
3. Define deletion propagation and backup expiry evidence requirements.
4. Define standard privacy impact assessment and cross-border transfer artifacts.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-005; UEP-ADR-010; UEP-ADR-016; UEP Privacy and Data Protection Architecture; UEP Event and Audit Architecture; UEP Constitution.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-009 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-009.*
