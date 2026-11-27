# UEP and OmniEd Separation of Authority and Independent Implementation

**Document ID:** UEP-OMNIED-SEPARATION
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Open — governance confirmation required
**Authority:** UEP governance and OmniEd product architecture
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided

---

## 1. Purpose

This specification establishes the institutional, technical, governance and interoperability boundaries between the Universal Education Protocol (UEP) and OmniEd.

It ensures that UEP remains an independently implementable protocol and that OmniEd remains a reference education operating platform built upon UEP.

It defines:

- Protocol authority versus product authority.
- Independent implementation rights and obligations.
- Separation of governance and product decision-making.
- Protocol and product versioning.
- Conformance requirements.
- Domain and record ownership.
- Implementation independence.
- Reference implementation responsibilities.
- Extensions and proprietary capabilities.
- Compatibility, migration and portability.
- Governance safeguards against product lock-in.

## 2. Foundational architectural decision

UEP and OmniEd are separate architectural products with different responsibilities.

**UEP defines the interoperable contracts. OmniEd implements education experiences and workflows using those contracts.**

UEP MUST remain implementable without:

- OmniEd source code.
- OmniEd databases.
- OmniEd deployment infrastructure.
- OmniEd proprietary APIs.
- OmniEd user interfaces.
- OmniEd commercial services.
- OmniEd-specific identity providers.
- OmniEd-specific AI models.

OmniEd MUST implement applicable UEP requirements and MUST NOT redefine foundational UEP semantics.

## 3. Definitions

### 3.1 Universal Education Protocol

UEP is the technology-independent protocol and governance framework defining shared concepts, authority boundaries, security requirements, data semantics, interoperability contracts and conformance obligations.

### 3.2 OmniEd

OmniEd is an education operating platform providing education-specific domains, institutional workflows, user experiences, services, integrations and commercial capabilities.

### 3.3 Independent implementation

An independent implementation is a software or service implementation that satisfies applicable UEP contracts without requiring OmniEd software or proprietary implementation dependencies.

### 3.4 Reference implementation

A reference implementation demonstrates how UEP contracts may be implemented.

It is not automatically the only compliant implementation.

### 3.5 Protocol extension

A governed addition to UEP contracts that preserves compatibility and the authority of foundational protocol requirements.

### 3.6 Product extension

An OmniEd-specific capability that operates within UEP constraints and does not claim universal protocol authority.

## 4. Authority hierarchy

The following hierarchy governs architectural authority:

1. Applicable law.
2. UEP Constitution.
3. Applicable UEP protocol specifications and approved profiles.
4. Applicable domain specifications.
5. Approved institutional policies.
6. OmniEd product behavior and implementation configuration.
7. Individual preferences and interface presentation.

An OmniEd product decision MUST NOT override a higher-level UEP requirement.

A product feature MUST NOT redefine protocol-level identity, tenancy, authorization, event, audit, ownership, safeguarding or cryptographic semantics.

Where a conflict is identified, the implementation MUST follow the governing authority hierarchy and initiate documented resolution.

## 5. Separation of governance

UEP governance and OmniEd product governance MUST have distinct responsibilities.

### 5.1 UEP governance

UEP governance is responsible for:

- Constitutional authority.
- Protocol specifications.
- Normative requirement approval.
- Protocol versioning.
- ADR approval.
- Conformance requirements.
- Compatibility policy.
- Extension governance.
- Independent implementation requirements.
- Protocol deprecation and supersession.

### 5.2 OmniEd product governance

OmniEd product governance is responsible for:

- Product strategy.
- Education-domain capabilities.
- Product workflows.
- User experience.
- Product-specific data models.
- Product integrations.
- Commercial services.
- Product release management.
- Product implementation priorities.

### 5.3 No unilateral product authority over protocol

OmniEd MUST NOT unilaterally:

- Approve UEP constitutional changes.
- Change UEP mandatory semantics.
- Revoke independent implementation rights.
- Declare an incompatible implementation conformant.
- Weaken UEP safeguarding or privacy requirements.
- Change protocol authority to favor OmniEd services.
- Make proprietary OmniEd APIs mandatory for UEP conformance.

A person or organization may participate in both governance processes, but decisions MUST be made under the authority and procedures applicable to the relevant body.

## 6. Protocol and product specification boundaries

UEP specifications define technology-independent contracts.

OmniEd specifications define product-specific implementation and educational behavior.

| Concern | UEP responsibility | OmniEd responsibility |
|---|---|---|
| Person identity | Canonical identity semantics and trust boundaries | User experiences and education-specific profiles |
| Tenancy | Tenant and institutional isolation contracts | Product tenant administration |
| Authorization | Policy and decision semantics | Product permission workflows and interfaces |
| Events | Event identity, integrity and lifecycle contracts | Education-specific event producers and consumers |
| Audit | Audit and provenance requirements | Product audit interfaces and operational reporting |
| Safeguarding | Mandatory safeguarding and CST protocol requirements | Classroom and institutional safeguarding experiences |
| Learning | Shared protocol primitives where applicable | Curriculum, courses, learning paths and delivery |
| Assessment | Integrity and evidence contracts where applicable | Grades, examinations, academic records and qualifications |
| Finance | Ledger and integrity primitives | Fees, scholarships, payments and institutional accounting |
| AI | Security, authority, provenance and governance boundaries | Educational AI features and model orchestration |
| Integrations | Interoperability and conformance contracts | Product connectors and integration experiences |

UEP MUST NOT absorb every education-specific product feature into its foundational protocol.

OmniEd MUST NOT create competing foundational UEP semantics.

## 7. Independent implementation requirements

An independent UEP implementation MUST be able to obtain the normative specifications, required schemas, state semantics, protocol requirements and conformance tests necessary to implement its declared scope.

A conforming implementation MUST NOT require:

- An OmniEd account.
- An OmniEd license.
- An OmniEd-hosted service.
- An OmniEd-controlled database.
- An OmniEd-specific SDK as the only implementation route.
- An OmniEd-controlled authorization decision for every operation.
- An OmniEd proprietary message broker.
- An OmniEd-specific cloud or hosting provider.

Where optional tooling or reference libraries are provided by OmniEd, independent implementers MUST retain an alternative implementation path.

## 8. Reference implementation obligations

OmniEd MAY serve as a reference implementation of UEP.

Its implementation SHOULD:

- Demonstrate normative protocol behavior.
- Expose implementation limitations.
- Publish applicable protocol versions and profiles.
- Provide testable interoperability interfaces.
- Preserve protocol-level identifiers and semantics.
- Document product-specific extensions.
- Support independent conformance testing.
- Avoid proprietary behavior where protocol conformance is expected.

OmniEd's implementation MUST NOT be treated as the normative specification merely because it is the first or most widely deployed implementation.

Where reference behavior conflicts with an approved UEP specification, the approved UEP specification prevails.

## 9. Protocol versioning and product versioning

UEP and OmniEd MUST maintain separate version identities.

A UEP protocol version MUST identify the applicable normative contracts and compatibility expectations.

An OmniEd release MUST declare:

- Supported UEP protocol versions.
- Supported UEP profiles.
- Implemented protocol capabilities.
- Product-specific extensions.
- Known interoperability limitations.
- Deprecated or unavailable product features.

An OmniEd release number MUST NOT be treated as a UEP protocol version.

A product release MUST NOT silently change UEP semantics.

## 10. Conformance and certification independence

UEP conformance MUST be assessable independently of OmniEd.

Conformance evidence MUST be based on:

- Published UEP requirements.
- Approved protocol specifications.
- Declared capability profiles.
- Normative test cases.
- Interoperability test results.
- Security and privacy evidence.
- Applicable safeguarding evidence.
- Versioned implementation declarations.

OmniEd MAY provide conformance tooling, but MUST NOT be the sole authority capable of determining UEP conformance.

Where a certification authority is established, its authority and independence MUST be governed separately.

## 11. Data ownership and portability

UEP defines foundational ownership and provenance requirements.

OmniEd MUST preserve those requirements across its product domains.

An institution MUST NOT lose lawful control of its records solely because it uses OmniEd.

A product subscription ending MUST NOT automatically destroy institutional records that remain subject to retention, legal hold, safeguarding, academic or financial obligations.

Independent implementations MUST be able to exchange applicable records using governed UEP contracts and portable formats.

Export MUST preserve required:

- Record identities.
- Record ownership.
- Source and provenance.
- Institutional context.
- Event history.
- Corrections and supersession.
- Integrity evidence.
- Applicable restrictions.
- Completeness and exclusion information.

Portability MUST NOT silently transfer record ownership or authorize new purposes.

## 12. Identity and authorization independence

UEP identity and authorization semantics MUST not depend on OmniEd-specific identity infrastructure.

An independent implementation MAY use its own identity provider or federated identity infrastructure where it satisfies UEP requirements.

OmniEd MUST NOT assume that a user authenticated through OmniEd has universal authority across independent UEP implementations.

Authentication, authorization and institutional membership remain separate concepts.

A valid OmniEd session MUST NOT automatically authorize access to records controlled by another independent institution or implementation.

## 13. Interoperability between implementations

Independent implementations SHOULD be able to exchange governed objects through documented UEP contracts.

Interoperability MUST address:

- Identity references.
- Institutional ownership.
- Authorization evidence.
- Event identity.
- Schema and semantic versions.
- Provenance.
- Lifecycle states.
- Error behavior.
- Idempotency.
- Privacy restrictions.
- Conflict resolution.
- Migration and supersession.

A shared tenant, network, vendor or marketplace MUST NOT imply shared authority.

An implementation MUST NOT write directly into another implementation's authoritative records without an explicit authorized contract.

## 14. Extensions and proprietary product capabilities

OmniEd MAY offer proprietary or product-specific capabilities.

Such capabilities MUST be clearly distinguished from mandatory UEP requirements.

A product extension MUST:

- Declare its owner.
- Declare its purpose.
- Identify its UEP dependencies.
- Declare its required permissions.
- Respect authorization and privacy boundaries.
- Preserve institutional record ownership.
- Avoid modifying foundational protocol semantics.
- Document portability limitations.
- Avoid representing proprietary functionality as mandatory UEP conformance.

An institution MUST be able to distinguish a UEP requirement from an optional OmniEd feature.

## 15. Safeguarding and non-negotiable requirements

OmniEd MUST implement the applicable UEP safeguarding requirements.

OmniEd product configuration, subscription level, extension, deployment profile or commercial agreement MUST NOT remove mandatory safeguarding capabilities.

Every in-scope classroom and supervised activity room MUST have its own dedicated trusted CST under the governing UEP safeguarding contract.

Different compliant hardware and software designs MAY be used where the controlling UEP requirements permit them.

A generic staff phone, optional application, cloud-only notification or ordinary display MUST NOT be treated as a replacement for the mandatory dedicated room-level terminal.

A product implementation MUST preserve:

- Room binding.
- Device identity.
- Persistent alerts.
- Physical LED or equivalent dedicated visible hardware indicator.
- Authenticated staff interaction.
- Offline evidence preservation.
- Health monitoring.
- Escalation.
- Controlled manual fallback.
- Handover evidence and reconciliation.

## 16. Security and trust independence

UEP security requirements MUST be implementable using documented and governed cryptographic and trust contracts.

OmniEd MUST NOT make its proprietary security service the only possible source of UEP trust.

An independent implementation MUST be able to establish its own governed trust infrastructure while meeting applicable UEP requirements.

Security responsibilities remain distributed among protocol governance, implementation operators, institutions, service providers and authorized actors.

Neither UEP nor OmniEd may assume that protocol conformance eliminates implementation-specific security risks.

## 17. Deployment independence

UEP MUST remain neutral regarding:

- Cloud provider.
- Hosting organization.
- Programming language.
- Database technology.
- Operating system.
- Messaging infrastructure.
- Physical device vendor.
- Network topology.
- Deployment model.

OmniEd MAY select particular technologies for its implementation.

Technology choices MUST NOT be misrepresented as protocol requirements unless formally adopted through UEP governance.

An independent implementation MAY use centralized, distributed, edge, hybrid or institution-managed deployment architectures where applicable UEP requirements are satisfied.

## 18. AI and automation boundaries

UEP defines the authority, security, evidence and accountability requirements governing AI and automated actors.

OmniEd MAY provide educational AI capabilities.

OmniEd AI services MUST NOT gain authority merely because they are integrated into the product.

AI and automated services MUST use explicit identities and scoped authorization.

Human accountability, review and appeal requirements MUST remain applicable to high-impact decisions.

An independent implementation MAY use different AI models or no AI at all.

UEP conformance MUST NOT require a particular proprietary model.

## 19. Commercial independence and vendor neutrality

UEP conformance MUST NOT be conditional on purchasing OmniEd commercial services.

OmniEd MAY commercialize hosting, support, integrations, education services, marketplace capabilities and other product offerings.

Such offerings MUST be distinguishable from protocol conformance.

A commercial agreement MUST NOT grant a vendor authority to override institutional ownership, UEP security requirements or safeguarding protections.

Institutions SHOULD be able to change providers without losing lawful access to their records or required evidence.

## 20. Governance of protocol changes

Protocol changes MUST follow UEP governance procedures.

A proposed change MUST include:

- Architectural rationale.
- Affected requirements.
- Compatibility analysis.
- Security and privacy impact.
- Safeguarding impact.
- Independent implementation impact.
- Migration strategy.
- Verification changes.
- Approval authority.
- Effective version.

OmniEd MAY propose protocol changes but cannot approve them solely through product governance.

A product requirement MUST NOT be used as sufficient justification to weaken a universal UEP contract.

## 21. Governance of product changes

OmniEd product changes MUST be evaluated for their impact on:

- UEP conformance.
- Institutional authority.
- Data ownership.
- Privacy.
- Safeguarding.
- Interoperability.
- Accessibility.
- Offline behavior.
- Portability.
- Auditability.

A product change that violates a UEP requirement MUST be rejected or redesigned.

Product delivery schedules MUST NOT silently remove a capability established as mandatory by an applicable UEP requirement or OmniEd Product Constitution.

## 22. Independent implementation conformance scenarios

| Scenario | Expected result |
|---|---|
| Vendor builds an implementation without OmniEd source | UEP conformance remains possible |
| Institution uses another identity provider | Valid if applicable UEP identity and trust requirements are satisfied |
| Vendor uses another database or cloud provider | No protocol conformance penalty solely for technology choice |
| OmniEd changes a product feature | No automatic change to UEP semantics |
| OmniEd proprietary service becomes unavailable | Independent UEP implementations remain operable within their declared capabilities |
| Institution migrates away from OmniEd | Applicable record portability and ownership requirements remain enforceable |
| Independent implementation exchanges records with OmniEd | Governed UEP contracts and authorization apply |
| OmniEd product team proposes weakening a mandatory UEP requirement | UEP governance authority is required; product decision alone is insufficient |
| Independent implementation fails a mandatory UEP test | It cannot claim conformance to the affected requirement |
| OmniEd feature uses AI | AI authority and accountability restrictions remain enforced |
| OmniEd extension requests unrestricted institutional access | Denied under UEP authorization and extension rules |
| OmniEd subscription expires | Applicable institutional records and safeguarding obligations are preserved |

## 23. Threats to architectural independence

The following conditions represent architectural risks:

1. Protocol semantics are available only through OmniEd source.
2. Conformance tests require an OmniEd service.
3. OmniEd database schemas become the undocumented protocol.
4. OmniEd authentication becomes mandatory for independent implementations.
5. Product-specific APIs are treated as universal UEP contracts.
6. Commercial agreements can override protocol requirements.
7. UEP governance is subordinated to OmniEd product management.
8. Proprietary extensions are misrepresented as mandatory protocol capabilities.
9. Independent vendors cannot export or exchange required institutional records.
10. Product release schedules determine whether constitutional requirements are implemented.

These risks MUST be reviewed during architecture and governance assessment.

## 24. Acceptance criteria

This architecture is complete when:

1. UEP and OmniEd have distinct governance responsibilities.
2. UEP normative specifications are independently implementable.
3. OmniEd product behavior cannot override UEP requirements.
4. Protocol and product versions are independently identifiable.
5. Conformance can be evaluated without OmniEd services.
6. Independent implementations can use alternative technology stacks.
7. Record ownership and portability remain enforceable.
8. Proprietary product features are clearly distinguished.
9. Mandatory safeguarding requirements remain intact.
10. Identity and authorization remain implementation-independent.
11. Extensions cannot acquire ambient authority.
12. Commercial services do not become protocol prerequisites.
13. Protocol changes follow UEP governance.
14. Product changes undergo UEP impact review.
15. Independent interoperability can be demonstrated through published contracts and tests.

## 25. Open governance questions

1. Which body has final authority to approve UEP protocol changes?
2. What organizational independence is required between UEP governance and OmniEd product governance?
3. Who maintains the normative UEP specification and its official publication?
4. What conformance evidence must independent vendors publish?
5. Will UEP certification be administered by an independent body?
6. Which UEP specifications and test suites must be publicly accessible?
7. What licensing model governs normative documents, reference code and conformance tests?
8. What portability obligations apply when an OmniEd commercial service ends?
9. How are conflicts of interest handled when OmniEd proposes a UEP change?
10. How are independent implementers represented in UEP governance?

## 26. Dependencies

This specification depends on:

- UEP Constitution.
- UEP Architecture Governance Baseline.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Conformance and Verification Specification.
- UEP Privacy and Data Protection Architecture.
- UEP Safeguarding Architecture.
- UEP Architecture Decision Register.
- OmniEd Master Domain and Architecture Blueprint.
- OmniEd Domain Map and Boundary Architecture.
- OmniEd Domain Catalogue Reconciliation.
- UEP Architecture Dependency and Traceability Matrix.

## 27. Approval and change control

This document remains proposed for architecture review.

It does not establish formal governance independence or approve any UEP ADR.

Approval requires:

- UEP constitutional review.
- Protocol architecture review.
- OmniEd product architecture review.
- Independent implementation review.
- Interoperability review.
- Security and privacy review.
- Governance approval.

Changes MUST preserve the separation between protocol authority and product implementation.

## 28. Final architectural rule

**UEP MUST be capable of existing, evolving and being implemented independently of OmniEd. OmniEd MUST remain a product built upon UEP, not the authority that determines what UEP means.**

An implementation that satisfies UEP requirements must not need OmniEd to be valid.

A product feature must not become a universal protocol requirement merely because OmniEd provides it.

The protocol governs interoperability and foundational authority. The product implements education experiences within those boundaries.