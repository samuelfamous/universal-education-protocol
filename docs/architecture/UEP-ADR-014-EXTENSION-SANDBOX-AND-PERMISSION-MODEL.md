# UEP-ADR-014: Extension Sandbox, Permission Model and Lifecycle

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-014 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for extension sandbox, permission model and lifecycle. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

A universal protocol must permit innovation and vendor differentiation without allowing plugins, scripts, modules or AI agents to become privileged paths around authorization, data ownership, audit, privacy or safeguarding. Extension trust must be explicit and revocable.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

UEP extensions MUST execute within declared, least-privilege capability boundaries and MUST NOT weaken, bypass or redefine mandatory UEP constitutional or institutional authority rules.

## 5. Normative requirements

### 5.1 Registration

Every extension MUST have a stable identity, accountable publisher, version, purpose, declared capabilities, data categories, dependencies and support lifecycle.

### 5.2 Permission declaration

An extension MUST request explicit permissions for each protected capability, resource category, action, tenant/institution scope and purpose.

### 5.3 No ambient authority

Extensions MUST NOT inherit the installing user's full authority or receive unrestricted platform credentials. Authority MUST be explicitly delegated and bounded.

### 5.4 Sandboxing

Execution isolation MUST be proportionate to extension risk and MUST prevent unauthorized access to host memory, secrets, files, network destinations and other tenants' data.

### 5.5 Policy enforcement

Extension actions MUST pass through the same trusted authorization boundary as native operations. A sandbox is not a substitute for authorization.

### 5.6 Data access

Extensions MUST receive only the minimum data required and only through authorized contracts. Direct access to another domain's authoritative storage MUST be prohibited.

### 5.7 Resource limits

Execution MUST be subject to bounded CPU, memory, storage, network, concurrency and time limits appropriate to the runtime.

### 5.8 Network controls

Outbound network access MUST be declared and restricted to approved destinations or capabilities. Secret exfiltration and uncontrolled data transfer MUST be prevented.

### 5.9 Human accountability

An extension or AI agent MUST NOT become the accountable human decision-maker for safeguarding, discipline, grading exceptions or other protected decisions unless a separate lawful governance model explicitly authorizes the specific automation.

### 5.10 Review and provenance

Extensions MUST undergo security, privacy, compatibility and safeguarding review appropriate to risk. Material actions MUST retain extension identity, version and delegated actor context.

### 5.11 Revocation

Permissions and extension credentials MUST be revocable. Revocation MUST stop future protected operations and trigger defined containment for running instances.

### 5.12 Updates

Extension updates MUST be authenticated, versioned, reviewed and subject to compatibility and rollback controls.

### 5.13 Constitutional boundary

No extension may weaken UEP MUST/MUST NOT requirements, redefine authority hierarchy or silently override institutional ownership.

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

1. An extension requests access to all learner records but its approved purpose requires only one class; broad access is denied.
2. An extension is installed by an administrator; it does not inherit the administrator's unrestricted authority.
3. An extension attempts direct database access to another domain; the platform blocks the path and records the violation.
4. An extension is revoked while running; protected calls are denied and the instance is contained.
5. An AI extension recommends a grade adjustment; the recommendation is not recorded as an authoritative grade without the required authorized decision.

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

1. Define supported sandbox execution profiles and isolation guarantees.
2. Define extension risk tiers and mandatory review evidence.
3. Define permission vocabulary and capability registry governance.
4. Define extension signing, distribution, marketplace review and emergency kill-switch requirements.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-005; UEP-ADR-008; UEP-ADR-009; UEP-ADR-013; UEP-ADR-017; UEP Threat Model and Security Risk Register.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-014 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-014.*
