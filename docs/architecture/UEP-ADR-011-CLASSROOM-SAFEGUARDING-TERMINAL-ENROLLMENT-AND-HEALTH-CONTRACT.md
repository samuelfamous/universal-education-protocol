# UEP-ADR-011: Classroom Safeguarding Terminal Enrollment, Room Binding and Health Contract

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-011 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for classroom safeguarding terminal enrollment, room binding and health contract. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

Safeguarding workflows require reliable room-level visibility, persistent alerts and accountable handover evidence. A generic tablet, staff login or cloud notification is not by itself proof that a room has an operational safeguarding terminal. The terminal's enrollment, room assignment, health, outage and recovery states must be explicit.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

Every classroom or supervised activity room within the defined UEP safeguarding scope MUST have an accountable, enrolled and monitored Classroom Safeguarding Terminal (CST), or an explicitly approved equivalent that satisfies the same mandatory capabilities. CST coverage is a safeguarding invariant, not an optional convenience feature.

## 5. Normative requirements

### 5.1 Mandatory coverage

Each in-scope classroom or supervised activity room MUST be associated with a designated CST or approved equivalent. An institution MUST NOT mark coverage complete solely because a mobile application is installed.

### 5.2 Accountable enrollment

A CST MUST be enrolled to an accountable institution and an approved deployment scope before it can submit authoritative room-originated evidence.

### 5.3 Room binding

The terminal MUST have an explicit, auditable room binding. Moving a terminal between rooms MUST use an authorized reassignment workflow and preserve prior binding history.

### 5.4 Device identity

CST identity MUST be distinct from staff identity. A terminal credential establishes device identity only; staff actions require separate actor authentication and authorization.

### 5.5 Health contract

The CST MUST expose a defined health state, including at minimum operational, degraded, disconnected, maintenance and revoked/disabled states, with timestamps and diagnostic evidence appropriate to privacy constraints.

### 5.6 Persistent alert

Pickup or handover alerts requiring staff attention MUST remain visibly persistent until the defined acknowledgement or resolution action occurs. A transient notification MUST NOT satisfy the persistent-alert requirement.

### 5.7 Handover lifecycle

A handover MUST distinguish scheduled, present, authorization verified, accepted, transferred, cancelled, rejected and exception states as applicable. Scheduling is not completion; presence is not authorization; acknowledgement is not transfer completion.

### 5.8 Dual evidence

A completed transfer MUST retain evidence of the releasing and receiving parties, learner identity, authorization basis, time, room/context and resulting status, subject to approved policy and privacy minimization.

### 5.9 Offline behavior

CST offline operation MUST use an approved offline authorization profile. The terminal MUST clearly distinguish locally recorded evidence from centrally accepted institutional state.

### 5.10 Outage response

Loss of CST health or connectivity MUST trigger a defined local fallback, escalation and restoration workflow. An outage MUST NOT silently remove safeguarding obligations.

### 5.11 Recovery

After reconnection, queued evidence MUST be reconciled using original identity, provenance, authorization evidence and idempotency. Conflicts MUST be preserved and escalated.

### 5.12 Coverage monitoring

Institutions MUST be able to identify rooms with missing, stale, degraded, unassigned or revoked CST coverage and retain evidence of remediation.

### 5.13 Tamper and reassignment

Unexpected device replacement, room reassignment, credential revocation or integrity concern MUST trigger controlled review before the terminal resumes authoritative operation.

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

1. A classroom has no enrolled CST; the institution's safeguarding coverage status is incomplete and an accountable exception/fallback is required.
2. A CST is moved from Room A to Room B; the old binding is closed and the new binding is approved and auditable.
3. A pickup alert is displayed; dismissing the visual alert without completing the required workflow does not mark the learner transferred.
4. A guardian is present but lacks current pickup authority; the handover is not completed.
5. The CST loses connectivity; local fallback is activated, the outage is visible and later evidence is reconciled.
6. A terminal is revoked; it cannot submit newly accepted authoritative evidence until re-enrolled.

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

1. Define CST capability and conformance profiles, including approved equivalent hardware criteria.
2. Define measurable health heartbeat intervals, stale thresholds and outage escalation times by risk profile.
3. Define the exact local fallback procedure for each safeguarding workflow and jurisdiction.
4. Define terminal physical security, tamper detection and replacement enrollment requirements.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-003; UEP-ADR-005; UEP-ADR-007; UEP-ADR-008; UEP-ADR-015; UEP Safeguarding Architecture; UEP Event and Audit Architecture.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-011 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-011.*
