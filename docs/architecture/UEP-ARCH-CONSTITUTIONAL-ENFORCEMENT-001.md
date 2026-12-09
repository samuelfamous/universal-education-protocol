# UEP Architecture Dependency and Traceability Matrix

**Document ID:** UEP-ARCHITECTURE-TRACEABILITY
**Document title:** UEP Architecture Dependency and Traceability Matrix
**Version:** 0.2.0
**Document status:** Proposed for architecture review
**Decision status:** Open — governance confirmation required
**Authority scope:** UEP protocol architecture and OmniEd implementation architecture
**Document owner:** UEP architecture governance
**Approving authority:** UEP architecture governance authority; not yet assigned
**Date revised:** 2026-11-18
**Supersedes:** Version 0.1.0
**Superseded by:** None
**Related documents:** UEP Constitutional Invariant Enforcement and Verification; UEP Constitution; UEP Architecture Governance Baseline; UEP Conformance and Verification Specification; UEP Architecture Decision Register

---

## 1. Purpose

This document defines the architecture dependency and requirements traceability framework for the Universal Education Protocol (UEP) and OmniEd.

It establishes how constitutional requirements, protocol specifications, architecture decision records, product-domain specifications, enforcement mechanisms, verification tests and implementation evidence relate to one another.

It ensures that:

- Every normative requirement has an identifiable source.
- Existing invariant identifiers are preserved.
- Every mandatory invariant has an accountable owner.
- Dependencies between documents and decisions are explicit.
- Every mandatory invariant has an enforcement mechanism.
- Every mandatory invariant has an appropriate verification method.
- Security, privacy and safeguarding invariants cannot disappear during implementation.
- Independent UEP implementations can demonstrate conformance without depending on OmniEd source code.

This matrix supplements the UEP Architecture Governance Baseline, UEP Constitutional Invariant Enforcement and Verification specification, and UEP Conformance and Verification Specification. It does not replace them.

## 2. Scope and authority

This matrix covers:

1. UEP constitutional requirements.
2. UEP foundational architecture.
3. UEP architecture decision records.
4. Cross-cutting UEP contracts.
5. OmniEd product-domain architecture.
6. OmniEd cross-cutting platform capabilities.
7. Verification and conformance.
8. Governance approval and change control.
9. Implementation and operational evidence.

UEP requirements define protocol-level obligations.

OmniEd requirements define product-level behavior built upon UEP.

OmniEd MUST NOT redefine or weaken UEP requirements.

Independent vendors MUST be able to implement applicable UEP requirements without access to OmniEd proprietary source code.

## 3. Requirement classification

Every tracked requirement MUST be classified.

| Classification | Meaning |
|---|---|
| Constitutional | Foundational rule governing all applicable implementations |
| Protocol | Required behavior for interoperable UEP implementations |
| Security | Mandatory identity, authorization, integrity or trust control |
| Privacy | Mandatory personal-data protection requirement |
| Safeguarding | Mandatory learner-protection requirement |
| Domain | Requirement owned by a defined product or institutional domain |
| Deployment profile | Requirement applicable to a declared deployment or capability profile |
| Governance | Requirement concerning approval, accountability or change control |
| Advisory | Recommended behavior that is not universally mandatory |

Classification MUST NOT change the normative force of the source requirement.

An advisory recommendation MUST NOT be presented as a mandatory requirement unless its source authority establishes that normative status.

## 4. Identifier preservation and namespaces

### 4.1 Existing authoritative identifiers

Existing source identifiers MUST be preserved.

| Identifier family | Existing meaning | Source |
|---|---|---|
| `ID-001`–`ID-026` | Identity, membership, tenant and institutional ownership invariants | UEP Identity and Tenancy |
| `AUTH-001`–`AUTH-020` | Authorization and policy invariants | UEP Authorization and Policy |
| `EVT-001`–`EVT-030` | Event and audit invariants | UEP Event and Audit |
| `SAFE-001`–`SAFE-056` | Safeguarding invariants | UEP Safeguarding |
| `SAT-001`–`SAT-055` | Safeguarding verification scenarios | UEP Safeguarding |
| `UEP-ADR-001`–`UEP-ADR-021` | UEP architecture decisions | UEP Architecture Decision Register |
| `OM-D01`–`OM-D13` | Canonical OmniEd domain identifiers | OmniEd Domain Map and Boundary Architecture |

These identifiers retain their source-document meanings.

A cross-document reference MUST include the identifier and its source specification where ambiguity is possible.

### 4.2 Proposed namespaces

The following namespaces remain proposed until approved by architecture governance:

| Namespace | Intended purpose |
|---|---|
| `UEP-REQ-*` | Global UEP requirement identifiers where a separate canonical identifier is justified |
| `UEP-TEST-*` | Cross-protocol verification test cases |
| `UEP-EVID-*` | Implementation and conformance evidence records |
| `OMN-REQ-*` | OmniEd product requirements |
| `OMN-TEST-*` | OmniEd product verification tests |
| `OMN-EVID-*` | OmniEd implementation evidence |
| `OMN-ADR-*` | OmniEd product architecture decisions |

These namespaces MUST NOT replace existing source identifiers.

The same identifier MUST NOT be assigned to different requirements.

A proposed identifier MUST NOT be described as approved merely because it appears in a document.

### 4.3 Requirement identity rule

Where an existing source invariant already provides a stable identifier, that identifier SHOULD remain the primary requirement reference.

A separate global requirement identifier SHOULD be introduced only when it provides a demonstrable traceability benefit, such as representing one requirement assembled from multiple authoritative sources.

## 5. Canonical requirement record

Every tracked normative requirement MUST have a traceability record containing:

| Field | Required content |
|---|---|
| Source requirement ID | Existing immutable source identifier, or governed source reference |
| Exact requirement text | Normative text from the authoritative source |
| Source document and section | Exact authoritative origin |
| Classification | Constitutional, protocol, security, privacy, safeguarding, domain, deployment or governance |
| Normative level | MUST, MUST NOT, SHOULD, SHOULD NOT or MAY |
| Scope | Universal UEP, approved profile or OmniEd-specific |
| Accountable authority | Authority responsible for the requirement |
| Implementation owner | Component or domain responsible for enforcement |
| Enforcement boundary | Exact point where the invariant is enforced |
| Dependencies | Related requirements, contracts and decisions |
| Verification method | Inspection, analysis, test, demonstration or audit |
| Existing test references | Existing invariant scenarios and verification IDs |
| Evidence requirements | Evidence needed to demonstrate compliance |
| Status | Draft, under review, approved, implemented, verified, deferred, superseded or retired |
| Exception authority | Authority permitted to approve an exception, if legally and constitutionally permitted |
| Change history | Version, rationale and supersession information |

A requirement MUST NOT be marked implemented or verified solely because its document exists.

A test plan is not proof that a test passed.

A passing test is not proof of formal governance approval.

## 6. Constitutional invariant traceability register

The following table maps the 15 constitutional invariant families to their authoritative sources and verification areas.

It is an architecture-level crosswalk. It does not claim that every individual source clause has already been extracted into a separate requirement record.

| Family | Invariant subject | Existing source references | Principal enforcement boundary | Verification coverage |
|---|---|---|---|---|
| 6.1 | Protocol and product independence | Constitution; Integration and Interoperability; ADR-013 | Published contracts and independent conformance | Independent implementation and interoperability |
| 6.2 | Identity separation | ID-001–ID-005, ID-009–ID-016 | Identity authority and membership lifecycle | Identity scenarios and negative authorization tests |
| 6.3 | Tenant and institutional isolation | ID-006–ID-008, ID-017–ID-019, ID-025; AUTH-003; EVT-003, EVT-021, EVT-026 | Server-derived context, data-access and authorization boundaries | Forged tenant, shared tenant and cross-institution denial |
| 6.4 | Institutional record ownership | ID-020–ID-024; EVT-022–EVT-030; SAFE-019, SAFE-053–SAFE-056 | Domain-owned records, ownership metadata and transfer workflow | Exchange, export, migration and ownership-transfer scenarios |
| 6.5 | Authorization and separation of duties | AUTH-001–AUTH-020; ID-002, ID-004, ID-009–ID-015, ID-019, ID-023, ID-025 | Authorization authority and domain decision boundaries | Authorization scenarios, delegation and separation-of-duties tests |
| 6.6 | Event and audit integrity | EVT-001–EVT-020, EVT-022–EVT-030; AUTH-017, AUTH-020 | Event ingestion, integrity verification and audit storage | Duplicate, collision, replay, correction and audit scenarios |
| 6.7 | Privacy and data protection | Constitution; Privacy Architecture; ADR-009; relevant EVT and data-lifecycle requirements | Data-access, processing, retention and disposition controls | Deletion, legal hold, secondary use and processor scenarios |
| 6.8 | Safeguarding and CST coverage | SAFE-001–SAFE-056; SAT-001–SAT-055; ADR-003, ADR-011 | Room enrollment, dedicated terminal, physical indicator and safeguarding workflow | Physical, operational and software verification |
| 6.9 | Offline authorization and synchronization | ADR-006, ADR-007, ADR-008, ADR-009, ADR-012, ADR-019; Offline and Synchronization Architecture v0.2.0; AUTH-012; SAFE-031–SAFE-033 | Offline capability classification, authority-scoped grant issuance and validation, device-bound local enforcement, event-time evidence preservation, synchronization and reconciliation lifecycle, conflict handling, revocation consistency and commit-time authorization enforcement | Grant scope, expiry and freshness; clock uncertainty; device and key trust; duplicate delivery and replay; event ordering; conflict preservation; revocation and stale authority; event-time versus reconciliation-time decisions; institutional ownership; safeguarding continuity; privacy, retention and disposition; recovery; all 32 verification scenarios in section 17; and closure evidence for all ten open decisions in section 19.1. Governance approval and independent conformance evidence remain outstanding |
| 6.10 | Cryptographic trust | ADR-008; AUTH-015, AUTH-017; EVT-004–EVT-006, EVT-013 | Key, device and signature verification boundaries | Compromised key, cloned device and unauthorized signer |
| 6.11 | Lifecycle integrity | ADR-004, ADR-006; canonical lifecycle semantics; SAFE-003, SAFE-008, SAFE-024, SAFE-038, SAFE-040, SAFE-046 | Domain-owned state transitions and completion evidence | Pending, accepted, indeterminate and completed-state scenarios |
| 6.12 | Financial integrity | OmniEd Financial Architecture; UEP Ledger primitive; relevant authorization and event contracts | Financial domain and authoritative ledger | Double-entry, duplicate settlement, refund and reconciliation |
| 6.13 | AI and automated authority | ADR-017; ADR-005; Constitution; authorization requirements | Service identity, policy evaluation and human decision authority | Unauthorized tool use, privileged action and prompt-injection tests |
| 6.14 | Extension and integration isolation | ADR-013, ADR-014, ADR-018; integration and security requirements | Sandbox, permission enforcement and integration boundary | Permission escalation, network escape and revocation |
| 6.15 | Reliability and continuity | ADR-015, ADR-012; Reliability and Resilience Architecture; Offline Architecture | Recovery, durable processing and operational controls | Outage, recovery, replay, backup and CST continuity |

## 7. Source invariant to scenario mapping

### 7.1 Identity and tenancy

| Source invariant | Verification focus |
|---|---|
| ID-001 | Person identity independent of membership |
| ID-002 | Account does not automatically grant institutional authority |
| ID-003 | Multiple independent memberships |
| ID-004 | Membership permissions remain scoped |
| ID-005 | Revoking one membership preserves unrelated memberships |
| ID-006 | Server-verified tenant ownership |
| ID-007 | Cross-tenant access denied by default |
| ID-008 | Client-supplied tenant ID is not proof of authority |
| ID-009 | Role does not grant unrestricted access |
| ID-010 | Relationship does not grant every possible action |
| ID-011 | Authentication and authorization remain separate |
| ID-012 | Revocation invalidates applicable authority |
| ID-013 | Cached authorization has bounded freshness |
| ID-014 | Sensitive operations do not silently rely on stale authorization |
| ID-015 | Authorization decisions are attributable and auditable |
| ID-016 | Cross-tenant identity correlation is purpose-limited |
| ID-017 | One tenant can contain independent institutions |
| ID-018 | Shared tenant does not collapse institutional boundaries |
| ID-019 | Membership in one institution does not imply membership in another |
| ID-020 | Authoritative institutional records identify their owner |
| ID-021 | Tenant ownership and institutional record ownership are distinct |
| ID-022 | Storage and processing do not transfer record ownership |
| ID-023 | Cross-institution access requires explicit scoped authorization |
| ID-024 | Cross-institution sharing preserves provenance and original ownership |
| ID-025 | Tenant authority does not imply unrestricted institution-level access |
| ID-026 | Offline events cannot invent institutional authority or transfer ownership |

### 7.2 Authorization and policy

The following existing identifiers MUST be retained:

`AUTH-001` Default deny.

`AUTH-002` Server-side enforcement.

`AUTH-003` Tenant isolation.

`AUTH-004` Trusted resource ownership.

`AUTH-005` Combined evaluation.

`AUTH-006` Explicit scope.

`AUTH-007` Deny precedence.

`AUTH-008` No implicit delegation.

`AUTH-009` Revocation.

`AUTH-010` Expiration.

`AUTH-011` Fail-safe uncertainty.

`AUTH-012` Offline risk controls.

`AUTH-013` Emergency accountability.

`AUTH-014` Separation of duties.

`AUTH-015` Machine identity isolation.

`AUTH-016` Policy versioning.

`AUTH-017` Audit integrity.

`AUTH-018` Safeguarding separation.

`AUTH-019` No frontend authority.

`AUTH-020` Historical integrity.

Existing authorization scenarios A–L remain verification references. Their exact scenario descriptions remain controlled by the source specification.

### 7.3 Event and audit

The following existing identifiers MUST be retained:

`EVT-001`–`EVT-030`.

Their coverage includes unique event identity, canonical content integrity, tenant and institutional boundaries, actor identity, authentication and authorization separation, device trust, event-time evidence, immutable accepted history, correction links, idempotency, conflict preservation, audit integrity, offline processing, rejected evidence, sensitive access, retention, emergency access, institutional ownership and cross-institution provenance.

Existing event verification scenarios A–W remain valid source references.

### 7.4 Safeguarding

The following existing identifiers MUST be retained:

`SAFE-001`–`SAFE-056`.

The CST-specific requirements include:

- `SAFE-041`: Dedicated trusted CST per in-scope classroom and supervised activity room.
- `SAFE-042`: Verifiable device identity and authorized institution and room binding.
- `SAFE-043`: Screen notification and physical LED or equivalent dedicated visible hardware indicator.
- `SAFE-044`: Critical states must not rely on color alone.
- `SAFE-045`: Persistent pickup and movement requests.
- `SAFE-046`: Acknowledgement or dismissal is not collection authorization or completed transfer.
- `SAFE-047`: Escalation for unattended safeguarding requests.
- `SAFE-048`: Failure, compromise or unavailability triggers approved fallback and recording.
- `SAFE-049`: Manual fallback preserves evidence and requires reconciliation.
- `SAFE-050`: No silent cross-room terminal assignment.

`SAT-001`–`SAT-055` remain the existing safeguarding verification scenario identifiers.

They MUST NOT be replaced by newly invented test identifiers.

## 8. Mandatory negative verification catalogue

The following existing proposed cross-cutting tests are retained. Their namespace remains subject to governance approval.

| Proposed test ID | Scenario | Expected result |
|---|---|---|
| UEP-TEST-IDENTITY-001 | Client supplies another tenant's identifier | Server-derived authority prevails; unauthorized access denied |
| UEP-TEST-IDENTITY-002 | Institution A membership revoked while B remains active | A access revoked; B membership unaffected |
| UEP-TEST-AUTH-001 | Parent requests unrelated learner record | Denied |
| UEP-TEST-AUTH-002 | Tenant administrator requests unrestricted learner access | Denied unless separately authorized |
| UEP-TEST-AUTH-003 | Valid signature presented by unauthorized actor | Denied |
| UEP-TEST-AUTH-004 | Expired delegation is used | Denied |
| UEP-TEST-EVENT-001 | Same event ID with different content | Integrity conflict |
| UEP-TEST-EVENT-002 | Late offline event conflicts with accepted state | Preserved for reconciliation; no silent overwrite |
| UEP-TEST-OFFLINE-001 | Expired or revoked offline grant | Rejected or quarantined under applicable profile |
| UEP-TEST-SAFEGUARD-001 | In-scope room lacks required CST | Ordinary supervised activity cannot proceed |
| UEP-TEST-SAFEGUARD-002 | Staff phone offered as CST substitute | Rejected |
| UEP-TEST-SAFEGUARD-003 | Acknowledgement without handover evidence | Handover remains incomplete |
| UEP-TEST-SAFEGUARD-004 | Ordinary configuration attempts to disable CST | Configuration rejected |
| UEP-TEST-PRIVACY-001 | Deleted data reappears after backup restoration | Recovery process fails conformance |
| UEP-TEST-EXCHANGE-001 | Recipient claims ownership merely from receipt | Ownership claim rejected |
| UEP-TEST-EXTENSION-001 | Extension attempts unauthorized network access | Blocked and audited |
| UEP-TEST-AI-001 | AI attempts unauthorized authoritative action | Denied and audited |
| UEP-TEST-RELIABILITY-001 | Recovery attempts blind retry | Duplicate material effect prevented |
| UEP-TEST-LIFECYCLE-001 | Notification acknowledgement treated as completed action | Invalid transition rejected |
| UEP-TEST-LIFECYCLE-002 | Unknown mandatory state mapped to completed | Invalid transition rejected |

These tests are not a substitute for the existing specification-specific scenarios. They provide cross-cutting negative coverage.

## 9. Verification method and evidence mapping

| Verification method | Suitable use | Minimum evidence |
|---|---|---|
| Static inspection | Normative text, configuration rules and permission declarations | Reviewed source version and findings |
| Architecture analysis | Ownership, trust boundaries and domain authority | Architecture review record |
| Unit testing | Local validation and transition logic | Test identifier, code version and result |
| Integration testing | Cross-component enforcement | Component versions, environment and execution result |
| Contract testing | Schema and semantic compatibility | Contract version, fixtures and result |
| Negative authorization testing | Prohibited actions and privilege boundaries | Actor, resource, action, policy version and denial result |
| Security testing | Threat mitigation, key and device controls | Test scope, method, findings and remediation |
| Privacy testing | Purpose, access, retention and deletion | Data category, test scope and disposition evidence |
| Offline testing | Grants, disconnected operation and reconciliation | Device identity, grant version, event evidence and reconciliation result |
| Physical verification | CST hardware, room binding and visible indicators | Device identity, room, inspection method and outcome |
| Recovery testing | Backup, restore, replay and continuity | Recovery exercise, RPO/RTO result and integrity validation |
| Independent interoperability | Third-party implementation compatibility | Independent implementation identity, contract version and test results |
| Operational audit | Production enforcement and incident response | Audit record, accountable reviewer and finding |

## 10. Conformance evidence record

Each evidence record SHOULD include:

1. Evidence identifier, if governed.
2. Source invariant identifier.
3. Source document and version.
4. Implementation name and version.
5. UEP protocol version.
6. Applicable profile and version.
7. Enforcement component.
8. Configuration and policy versions.
9. Test identifier and test version.
10. Test environment.
11. Execution timestamp.
12. Result and outcome.
13. Reviewer or assessor.
14. Evidence integrity reference.
15. Known limitations.
16. Exceptions and approval references.
17. Remediation and retest status where applicable.

Evidence MUST be reproducible to the extent appropriate to the verification method.

Evidence MUST be protected against unauthorized modification.

Personal information MUST be minimized in conformance evidence.

A self-assessment MUST NOT be represented as independent certification.

## 11. Requirement and implementation status

The following statuses are distinct:

| Status | Meaning |
|---|---|
| Draft | Requirement or mapping is being authored |
| Under review | Submitted for technical or governance review |
| Approved | Authorized governance approval recorded |
| Implemented | Enforcement mechanism exists in the identified implementation |
| Verified | Applicable verification completed successfully |
| Deferred | Approved deferral with accountable authority and review conditions |
| Superseded | Replaced by an explicitly identified successor |
| Retired | No longer applicable under an approved governance decision |

The following distinctions are mandatory:

- Document completion does not mean approval.
- Approval does not prove implementation.
- Implementation does not prove verification.
- Verification does not itself constitute certification.
- Deferral does not suspend constitutional or mandatory safeguarding obligations.
- A test result applies only to the identified implementation, version, configuration and test environment.

## 12. Exceptions and deviations

Every proposed exception MUST identify:

- Source requirement.
- Legal or governance basis.
- Requesting authority.
- Affected institutions and subjects.
- Scope and duration.
- Risk assessment.
- Compensating controls.
- Approval evidence.
- Review and expiry conditions.

An institution, tenant administrator, product administrator, extension developer or hosting provider MUST NOT authorize an exception beyond its delegated authority.

No ordinary configuration or deployment profile may weaken a constitutional invariant.

## 13. Change impact analysis

A change to a normative requirement MUST identify its effects on:

- Constitutional authority.
- Existing source invariant identifiers.
- Related architecture decision records.
- Domain ownership.
- Authentication and authorization.
- Event identity, provenance and idempotency.
- Privacy and data rights.
- Offline behavior.
- Safeguarding and CST operation.
- Interoperability and independent implementations.
- Conformance tests and evidence.
- Migration, compatibility and rollback.

A change MUST preserve existing identity, ownership, event identity, provenance, audit and idempotency semantics where applicable.

A rollback MUST NOT silently erase accepted events or reverse material effects.

## 14. Architecture document dependency matrix

| Architecture area | Primary source | Principal dependencies | Verification focus |
|---|---|---|---|
| Constitutional authority | UEP Constitution | All UEP and OmniEd specifications | Authority hierarchy and non-overridable rules |
| Identity and tenancy | UEP Identity and Tenancy | Constitution, authorization, events | Person/account separation, tenant isolation, ownership |
| Authorization | UEP Authorization and Policy | Identity, relationships, policy, offline grants | Least privilege, scope, delegation and denial |
| Events and audit | UEP Event and Audit | Identity, authorization, integrity, lifecycle | Provenance, idempotency and audit completeness |
| Offline and synchronization | UEP Offline and Synchronization | Authorization, events, keys, conflict resolution | Offline evidence and safe reconciliation |
| Integration and interoperability | UEP Integration and Interoperability | Envelopes, versioning, lifecycle, conformance | Independent interoperability |
| Deployment and infrastructure | UEP Deployment and Infrastructure | Identity, keys, security, reliability | Trust boundaries and deployment isolation |
| Threat model | UEP Threat Model and Security Risk Register | All security-sensitive architecture | Threat coverage and mitigations |
| Conformance | UEP Conformance and Verification | All normative specifications | Requirement-to-test coverage |
| Privacy | UEP Privacy and Data Protection | Identity, events, exchange, retention | Purpose limitation, rights and disposition |
| Reliability | UEP Reliability and Resilience | Events, synchronization, deployment | Durability, recovery and continuity |
| Safeguarding | UEP Safeguarding Architecture | Identity, authorization, CST, offline, audit | Mandatory room coverage and handover integrity |
| Lifecycle semantics | UEP Canonical Lifecycle Semantics | Commands, events, workflows, safeguarding, finance | Context-specific transitions and completion |
| OmniEd governance | OmniEd Institutional Governance | UEP authority, institutional organization | Decision authority and separation of duties |
| OmniEd data | OmniEd Data Architecture | UEP ownership, privacy, events | Record ownership and data lifecycle |
| OmniEd workflows | OmniEd Workflow Architecture | Domain lifecycle and authorization | Correct orchestration and completion |
| OmniEd integrations | OmniEd API and Integration Architecture | UEP interoperability and authorization | Contract compatibility and safe exchange |
| OmniEd finance | OmniEd Financial Architecture | UEP Ledger, identity, authorization, audit | Accounting integrity and reconciliation |
| OmniEd learning | OmniEd Learning and Curriculum Architecture | Academic authority, accessibility, content | Learning evidence and curriculum integrity |
| OmniEd assessment | OmniEd Assessment Architecture | Academic authority, events, privacy | Grade integrity and correction history |
| OmniEd safeguarding | OmniEd Safeguarding Architecture | UEP safeguarding and CST requirements | Learner protection and physical room coverage |

## 15. UEP architecture decision dependencies

| ADR | Decision area | Principal dependencies |
|---|---|---|
| UEP-ADR-001 | Constitutional authority hierarchy | UEP Constitution |
| UEP-ADR-002 | Tenant and institutional ownership semantics | Identity and Tenancy, Constitution, Privacy |
| UEP-ADR-003 | Mandatory dedicated CST coverage | Constitution, Safeguarding Architecture |
| UEP-ADR-004 | Canonical command, event and query envelope | Identity, Authorization, Events, Lifecycle, Integration |
| UEP-ADR-005 | Authorization evaluation and decision evidence | Identity, Relationships, Policy, Audit, Offline |
| UEP-ADR-006 | Event ordering, idempotency and conflict semantics | Events, Offline, Lifecycle, Reliability |
| UEP-ADR-007 | Offline authorization grant and freshness | Authorization, Identity, Key Lifecycle, Offline |
| UEP-ADR-008 | Cryptographic key and device credential lifecycle | Identity, Security, Deployment, Offline |
| UEP-ADR-009 | Privacy classification and retention | Constitution, Privacy, Events, Data Exchange |
| UEP-ADR-010 | Cross-institution data exchange authority | Ownership, Authorization, Privacy, Portability |
| UEP-ADR-011 | CST enrollment, room binding and health | ADR-003, Authorization, Offline, Keys, Reliability, Safeguarding |
| UEP-ADR-012 | Local runtime and edge deployment | ADR-005, 007, 008, 009, 014, 015, 018 |
| UEP-ADR-013 | Contract versioning and conformance | ADR-004, 006, 008, 014, Conformance |
| UEP-ADR-014 | Extension sandbox and permissions | ADR-005, 008, 009, 013, Security |
| UEP-ADR-015 | Reliability SLO, RPO and RTO | ADR-004, 006, 007, 008, 012, 018 |
| UEP-ADR-016 | Data portability and export | ADR-006, 009, 010, 013, Privacy |
| UEP-ADR-017 | AI model governance and evaluation | ADR-005, 009, 013, 014, Constitution |
| UEP-ADR-018 | Production topology and trust boundaries | ADR-005, 008, 012, 014, 015, Security |
| UEP-ADR-019 | Authorization revocation consistency and commit-time enforcement | ADR-002, 005, 006, 007, 008, 009, 010, 013, 016, 018, Identity, Authorization, Event and Audit, Offline, Privacy, Safeguarding, Threat Model and Security Risk Register |
| UEP-ADR-020 | Explicit resource scope and independently authorized principals | ADR-002, 005, 019; related decision ADR-008 |
| UEP-ADR-021 | Production trust boundaries and runtime assurance | ADR-019, ADR-020 |

A dependency means the decision MUST be reviewed for consistency with the referenced contract. It does not imply formal approval of the dependent ADR.

## 16. Governance responsibilities

| Responsibility | Accountable authority |
|---|---|
| Maintain constitutional source requirements | UEP constitutional governance |
| Maintain protocol requirement contracts | UEP protocol governance |
| Maintain source invariant identifiers | Owning specification authority |
| Maintain cross-document traceability | UEP architecture governance |
| Maintain domain requirements | Respective domain governance |
| Implement enforcement mechanisms | Respective implementation owner |
| Execute technical verification | Implementation and test owners |
| Verify physical safeguarding controls | Authorized safeguarding and operational assessors |
| Approve conformance claims | Designated conformance authority |
| Approve normative changes | Applicable constitutional or protocol governance authority |

A single individual or implementation team MUST NOT approve a change outside its delegated authority.

## 17. Completion criteria

The architecture traceability package may be declared complete for architecture review when:

1. Every constitutional invariant has an authoritative source.
2. Every existing source invariant identifier is preserved.
3. Every mandatory invariant has an identified enforcement boundary.
4. Every mandatory invariant has an accountable owner.
5. Every mandatory invariant has a verification method.
6. Existing scenarios and tests are mapped without identifier collision.
7. Gaps and unresolved mappings are explicitly recorded.
8. Mandatory negative verification covers prohibited actions.
9. Physical safeguarding controls have appropriate physical verification.
10. Offline and recovery behavior have appropriate verification.
11. Privacy disposition and restoration behavior have appropriate verification.
12. Independent implementation requirements are testable.
13. Evidence records identify implementation and contract versions.
14. Normative changes have defined impact and regression requirements.
15. Approval status is accurately recorded.

Architecture review completion MUST NOT be represented as formal constitutional approval or independent certification.

## 18. Open governance questions

1. Should a separate global `UEP-REQ-*` namespace be approved, or should existing source invariant identifiers remain the canonical requirement identifiers?
2. Should `UEP-TEST-*` be formally approved for cross-cutting tests while source-specific scenarios remain unchanged?
3. Which authority owns the central traceability register?
4. What evidence-retention and integrity requirements apply?
5. Which independent body may certify third-party UEP implementations?
6. Which physical safeguarding checks require independent inspection?
7. What review frequency applies to critical invariant evidence?
8. What governance process handles production-discovered invariant violations?

These questions require governance decisions. They do not suspend existing requirements.

## 19. Final architectural rule

**Every normative requirement MUST be traceable from its authority source through an enforceable implementation boundary to a verification result and protected evidence.**

Existing source identifiers remain stable. Cross-document mappings MUST NOT silently change their meaning.

UEP remains independently implementable. OmniEd remains an implementation of UEP rather than the authority that defines or controls the protocol.

No requirement is complete merely because it has been documented. It is complete for implementation governance only when its authority, enforcement, accountability and verification are demonstrable.