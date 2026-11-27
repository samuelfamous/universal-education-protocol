# UEP-ADR-017: AI Model Governance, Evaluation and Human Accountability

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-017 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the protocol-level decision for ai model governance, evaluation and human accountability. It establishes technology-independent requirements for interoperable UEP implementations. It does not prescribe an application-specific user interface or a vendor-specific implementation.

## 2. Context and problem statement

AI may assist with tutoring, accessibility, translation, search, summarization, administrative support, risk triage and analytics. Model outputs can be inaccurate, biased, manipulated or non-deterministic. UEP must permit useful AI integration without making a model an identity authority, policy authority, institutional decision-maker or source of truth by default.

## 3. Decision status and scope

This ADR is a proposed decision and is **not approved**. Its normative requirements become binding only after the designated UEP governance authority approves the decision through the established governance process.

Within its scope, this ADR defines protocol invariants, required evidence, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries or other mandatory UEP requirements.

## 4. Proposed decision

AI systems operating within UEP implementations MUST remain subordinate to UEP authority, authorization, ownership, privacy and safeguarding rules. AI output MUST NOT become authoritative institutional truth or an authorized action solely because a model generated it.

## 5. Normative requirements

### 5.1 Non-authority by default

A model output MUST be treated as an output or recommendation, not an authoritative fact, policy decision, identity assertion or authorization decision.

### 5.2 Authorization boundary

Every AI-initiated tool call or protected operation MUST pass through the trusted UEP authorization boundary under an accountable actor or explicitly governed service principal.

### 5.3 Human accountability

High-impact decisions affecting safeguarding, discipline, admissions, grading, learner progression, access to essential services or rights MUST have an accountable authorized decision process. Human review requirements MUST be explicit and meaningful, not a rubber stamp.

### 5.4 Model identity

Implementations MUST record model/provider identity, version, configuration/profile and relevant execution context for material AI-assisted actions, subject to privacy and security controls.

### 5.5 Data governance

Prompts, context, retrieval sources, outputs, embeddings and feedback MUST follow data classification, purpose limitation, retention and jurisdictional rules.

### 5.6 Training restrictions

Institutional or personal data MUST NOT be used for model training or unrelated secondary purposes without a documented lawful basis and required authorization.

### 5.7 Grounding and provenance

Where AI outputs rely on institutional records or external sources, implementations SHOULD preserve source references, retrieval time and relevant provenance so outputs can be checked.

### 5.8 Uncertainty

AI interfaces MUST communicate material uncertainty and limitations. Model confidence scores MUST NOT be treated as calibrated truth unless validated for the specific use.

### 5.9 Evaluation

Models MUST be evaluated before deployment and periodically thereafter for task performance, safety, bias, robustness, privacy leakage, prompt injection, security and degradation.

### 5.10 Risk tiering

AI use cases MUST be classified by impact and risk. Higher-risk use cases require stronger validation, monitoring, human oversight and change control.

### 5.11 Prompt injection

Retrieved documents, messages, user content and external tool outputs MUST be treated as untrusted input and MUST NOT override system policy or authorization.

### 5.12 No credential delegation

Models MUST NOT receive raw user credentials, unrestricted signing keys or ambient platform authority. Tool permissions MUST be narrow, revocable and independently enforced.

### 5.13 Incident handling

Material AI failures, harmful outputs, privacy incidents or unauthorized actions MUST be reportable, auditable and subject to containment and review.

### 5.14 Vendor change

Provider, model, version or hosting changes MUST trigger compatibility and risk review when they materially affect behavior, data handling or assurance.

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

1. An AI tutor recommends a grade; the recommendation does not change the official grade without the authorized assessment workflow.
2. An AI assistant retrieves a safeguarding record; authorization is checked for the human/service context and the assistant receives only permitted data.
3. A prompt-injection document instructs the model to export all learner records; tool authorization denies the request.
4. A model is updated; evaluation detects material regression and the deployment is blocked or rolled back.
5. An AI-generated summary is disputed; the system can trace source records and distinguish the summary from authoritative source data.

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

1. Define AI risk tiers and mandatory evaluation evidence per tier.
2. Define model/provider registry fields and change-control thresholds.
3. Define human-review standards for high-impact workflows.
4. Define approved data-processing and model-training profiles by jurisdiction and deployment.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value as a UEP-mandated universal value.

## 14. Dependencies and related decisions

UEP-ADR-005; UEP-ADR-009; UEP-ADR-013; UEP-ADR-014; UEP Privacy Architecture; UEP Safeguarding Architecture; UEP Constitution.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, review of security/privacy/safeguarding impact where applicable, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed. Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-017 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR. Until approval, this document remains a proposal for architecture review.

---

*End of UEP-ADR-017.*
