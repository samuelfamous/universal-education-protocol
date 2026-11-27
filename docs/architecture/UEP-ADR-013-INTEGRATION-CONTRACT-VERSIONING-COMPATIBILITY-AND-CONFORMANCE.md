# UEP-ADR-013: Integration Contract Versioning, Compatibility, Migration and Conformance

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-013 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for integration contract versioning, compatibility, migration and conformance. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

Independent vendors must implement UEP without relying on OmniEd internals. Long-lived education records and workflows cannot tolerate silent semantic drift. Integrations require stable contracts, controlled evolution, safe deprecation and evidence that implementations preserve authorization, ownership and event semantics.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

Every interoperable UEP contract MUST have an explicit identity, version, compatibility policy, lifecycle and conformance requirements. Syntax compatibility alone MUST NOT be treated as semantic or security compatibility.

## 5. Normative requirements

### 5.1 Contract identity

Every published contract MUST define a stable contract identifier, version, owner, purpose, scope, schemas, semantics, errors, authorization requirements and conformance profile.

### 5.2 Version expression

A contract MUST expose an unambiguous version and compatibility rules. Implementations MUST NOT infer compatibility from field similarity alone.

### 5.3 Compatible evolution

Additive optional fields SHOULD be preferred where semantics remain compatible. A field MUST NOT become required without an explicit breaking-change path.

### 5.4 Breaking changes

Breaking schema, behavior, authorization or meaning changes MUST use a new major contract version or an explicitly governed migration mechanism.

### 5.5 Semantic compatibility

Compatibility MUST consider meaning, ownership, authorization, lifecycle, ordering, idempotency, privacy and error behavior—not merely whether payloads parse.

### 5.6 Unknown fields

Unknown optional fields MAY be ignored only where the contract explicitly permits it. Unknown required fields, unsupported versions or unrecognized security-critical semantics MUST fail safely.

### 5.7 Deprecation

Deprecation MUST include notice, affected versions, migration guidance, support overlap, objective retirement criteria and a published timeline appropriate to risk.

### 5.8 Migration

Migration MUST preserve identifiers, ownership, provenance, audit history, idempotency and material lifecycle semantics. Data conversion MUST be testable and reversible where feasible.

### 5.9 Rollback

Rollback MUST not erase accepted events, duplicate effects or downgrade security controls. If full rollback is unsafe, the migration plan MUST define forward recovery.

### 5.10 Conformance

Conformance MUST test schema, semantic behavior, authorization, tenant/institution boundaries, event identity, privacy, errors, offline behavior where applicable and interoperability.

### 5.11 Independent implementation

A conforming implementation MUST be testable without access to OmniEd source code or private OmniEd services.

### 5.12 Capability declaration

Implementations MUST declare supported contract versions, profiles, optional capabilities and known limitations. Capability claims MUST be verifiable.

### 5.13 Extension separation

Vendor-specific extensions MUST be namespaced and MUST NOT alter mandatory UEP semantics or weaken constitutional invariants.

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

1. A vendor sends a payload with an unsupported major version; the receiver rejects it safely with a defined error.
2. A new optional field is introduced; older conforming implementations continue to process the contract according to its compatibility rules.
3. A field's meaning changes; the change is treated as breaking even if its JSON type is unchanged.
4. A vendor passes schema tests but bypasses tenant authorization; conformance fails.
5. A migration is rolled back; original event identities and audit evidence remain intact.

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

1. Define the canonical version syntax and compatibility matrix.
2. Define conformance suite governance, test vectors and independent certification process.
3. Define support windows and deprecation minimums by contract risk class.
4. Define a public registry and publication process for contract schemas and profiles.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-004; UEP-ADR-006; UEP-ADR-008; UEP-ADR-014; UEP Integration and Interoperability Architecture; UEP Conformance and Verification Specification.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-013 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-013.*
