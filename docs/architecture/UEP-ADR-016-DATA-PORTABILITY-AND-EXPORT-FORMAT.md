# UEP-ADR-016: Data Portability, Export and Institutional Migration

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-016 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for data portability, export and institutional migration. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

Institutions and individuals may need to move records between vendors, institutions or jurisdictions. A proprietary database backup is not meaningful portability if another conforming implementation cannot interpret the data, verify its provenance or preserve its authorization constraints.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

UEP MUST support interoperable, verifiable and purpose-authorized data export and migration that preserve record ownership, identity references, provenance, integrity, lifecycle meaning and applicable privacy restrictions.

## 5. Normative requirements

### 5.1 Export authority

Every export MUST be authorized for a defined requester, purpose, subject/resource scope, recipient and data category. Export capability MUST NOT imply unrestricted access.

### 5.2 Ownership

Exports MUST preserve record_owner_institution_id and other relevant ownership/accountability references. Export does not itself transfer ownership.

### 5.3 Portable representation

UEP MUST define versioned, machine-readable export profiles for relevant record classes, with schema, semantics, code lists, identifiers and relationship references.

### 5.4 Provenance

Exports MUST preserve source, actor, institution, timestamps, event identity, correction/supersession history and available integrity evidence where required by the profile.

### 5.5 Integrity manifest

An export SHOULD include a manifest describing included files/records, contract versions, counts, integrity digests, creation time, issuer and applicable scope. The manifest MUST NOT be treated as proof of authorization by itself.

### 5.6 Completeness

Export profiles MUST define inclusion rules, exclusions, unresolved references, redactions, rejected/quarantined evidence and known limitations. A partial export MUST be labeled partial.

### 5.7 Privacy

Export MUST minimize personal data, apply classification and retention rules, and prevent disclosure of records outside the authorized scope.

### 5.8 Secure delivery

Export packages MUST be protected in transit and at rest according to classification, with recipient authentication, expiry and access logging.

### 5.9 Import validation

A receiving implementation MUST validate schema, integrity, provenance, ownership, authorization, references and duplicate identities before accepting imported records.

### 5.10 No silent truth promotion

Imported data MUST retain its source and validation status. Unverified or conflicting data MUST NOT become authoritative institutional truth solely because it was imported.

### 5.11 Migration reconciliation

Migration MUST reconcile record counts, identifiers, relationships, ownership, lifecycle state and integrity results. Differences MUST be reported and resolved.

### 5.12 Portability vs erasure

Portability requests and deletion requests MUST be evaluated as distinct rights and workflows under applicable law and policy.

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

1. An institution exports a learner's authorized record package; the package identifies the owning institution and applicable contract versions.
2. A recipient imports a record with an invalid integrity manifest; the record is quarantined rather than silently accepted.
3. A migration omits restricted safeguarding data under an applicable rule; the export declares the exclusion and its basis without leaking the restricted content.
4. Two exports contain the same event ID and content; import is idempotent. Same ID with different content creates an integrity conflict.
5. A vendor leaves the market; an institution can retrieve records in a documented interoperable format without access to the vendor's proprietary runtime.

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

1. Define canonical export container and serialization profiles.
2. Define record-class export schemas and standard code-list governance.
3. Define integrity manifest format and verification profile.
4. Define migration certification, reconciliation tolerances and dispute process.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-006; UEP-ADR-009; UEP-ADR-010; UEP-ADR-013; UEP Event and Audit Architecture; UEP Identity and Tenancy Architecture.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-016 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-016.*
