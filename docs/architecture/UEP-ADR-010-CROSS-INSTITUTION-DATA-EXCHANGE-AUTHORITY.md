# UEP-ADR-010: Cross-Institution Data Exchange Authority and Ownership

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-010 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for cross-institution data exchange authority and ownership. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

A person may have relationships with multiple independent institutions. Institutions may exchange learner records, safeguarding information, enrollment evidence or other records for a legitimate workflow. Tenant membership, platform hosting, shared identity or technical connectivity does not itself establish authority to disclose or consume another institution's records.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

Cross-institution exchange MUST be explicitly authorized, purpose-bound, minimized, traceable and governed by the record-owning institution's authority. Participation in a shared tenant or network MUST NOT create implicit access or transfer record ownership.

## 5. Normative requirements

### 5.1 Ownership remains explicit

Every authoritative institutional record MUST identify its record_owner_institution_id. Exchange MUST NOT change ownership unless a separately authorized transfer workflow explicitly does so.

### 5.2 Authority source

A disclosure MUST be authorized by the record-owning institution or another legally recognized authority applicable to the record and purpose. A receiving institution cannot self-authorize access.

### 5.3 Purpose and scope

Every exchange MUST identify purpose, recipient, data categories, subject/resource scope, permitted actions, legal or policy basis, validity and applicable restrictions.

### 5.4 Data minimization

Only the minimum data required for the approved purpose MUST be disclosed. Bulk export MUST require explicit scope and elevated review.

### 5.5 Actor authorization

The initiating actor and receiving integration MUST each be authenticated and independently authorized for their respective actions.

### 5.6 Relationship is not permission

A parent, guardian, learner, staff member or institutional relationship MUST NOT independently authorize every disclosure. The applicable relationship, age/capacity rules, delegation, purpose and jurisdictional policy must be evaluated.

### 5.7 Tenant boundary

Shared tenant context MUST NOT collapse institutional boundaries. Server-side authorization MUST resolve record owner and institutional scope from trusted records.

### 5.8 Recipient obligations

The receiving institution MUST be bound to declared purpose, permitted use, onward disclosure, retention, security and incident-notification obligations.

### 5.9 Revocation and expiry

Exchange authorization MUST define expiry and revocation handling. Revocation MUST stop future access where applicable and trigger review of retained copies according to governing agreements and law.

### 5.10 Audit evidence

The exchange MUST record requesting actor, recipient, owning institution, subject/resource scope, purpose, policy/authorization evidence, data categories, decision, time and outcome.

### 5.11 Failure and uncertainty

A timeout or incomplete transfer MUST be treated as indeterminate until reconciled. Retrying MUST preserve idempotency and MUST NOT create uncontrolled duplicate disclosures.

### 5.12 No direct writes

A receiving institution or integration MUST NOT write directly into another institution's authoritative store. Changes MUST use the owning domain's authorized command or workflow.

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

1. Two schools share a tenant; School B requests a School A record without an approved exchange basis; access is denied.
2. A learner transfers institutions; the source institution authorizes a defined transfer package, while ownership transition is recorded through a separate explicit workflow.
3. A parent has a relationship with a learner but lacks authority for a restricted record or purpose; disclosure is denied.
4. A receiving institution requests a safeguarding record; access is evaluated under the specific safeguarding authority and minimum-necessary scope.
5. A transfer times out after partial delivery; the parties reconcile the outcome before retrying.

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

1. Define standard exchange authorization artifacts and recipient obligation declarations.
2. Define jurisdiction-specific legal bases and rules for minors, guardianship and sensitive categories.
3. Define transfer-of-record ownership workflow and its effects on source/target institutions.
4. Define onward-disclosure and retained-copy attestation requirements.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-002; UEP-ADR-005; UEP-ADR-009; UEP-ADR-013; UEP-ADR-016; UEP Identity and Tenancy; UEP Privacy Architecture.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-010 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-010.*
