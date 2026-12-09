# UEP Architecture Dependency and Traceability Matrix

**Document ID:** UEP-ARCHITECTURE-TRACEABILITY
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Open — governance confirmation required
**Authority:** UEP architecture governance
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided

---

## 1. Purpose

This document defines the architecture dependency and requirements traceability framework for the Universal Education Protocol (UEP) and OmniEd.

It establishes how constitutional requirements, protocol specifications, architecture decision records, product-domain specifications and conformance tests relate to one another.

Its purpose is to ensure that:

- No mandatory requirement exists only as an informal discussion.
- Every normative requirement has an identifiable source.
- Every requirement has an accountable owner.
- Dependencies between documents and decisions are explicit.
- Every mandatory requirement has a verification method.
- Security, privacy and safeguarding invariants cannot disappear during implementation.
- Independent UEP implementations can demonstrate conformance without depending on OmniEd source code.

This document supplements the UEP Architecture Governance Baseline and UEP Conformance and Verification Specification. It does not replace them.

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

UEP requirements define protocol-level obligations.

OmniEd requirements define product-level behavior built upon UEP.

OmniEd MUST NOT redefine or weaken UEP requirements.

An implementation MAY provide additional controls, but MUST NOT silently remove mandatory protocol or safeguarding capabilities.

## 3. Requirement classification

Every tracked requirement MUST be classified.

| Classification | Meaning |
|---|---|
| Constitutional | Foundational rule that governs all applicable implementations |
| Protocol | Required behavior for interoperable UEP implementations |
| Security | Mandatory identity, authorization, integrity or trust control |
| Privacy | Mandatory personal-data protection requirement |
| Safeguarding | Mandatory learner-protection requirement |
| Domain | Requirement owned by a defined product or institutional domain |
| Deployment profile | Requirement applicable to a declared deployment or capability profile |
| Governance | Requirement concerning approval, accountability or change control |
| Advisory | Recommended behavior that is not universally mandatory |

A classification MUST NOT change the normative force of the source requirement.

## 4. Stable identifier namespaces

The following identifiers are proposed for traceability.

| Identifier | Purpose |
|---|---|
| `UEP-REQ-*` | UEP constitutional and protocol requirements |
| `UEP-TEST-*` | UEP verification test cases |
| `UEP-EVID-*` | UEP conformance evidence |
| `UEP-ADR-*` | UEP architecture decisions |
| `OMN-REQ-*` | OmniEd product requirements |
| `OMN-TEST-*` | OmniEd product verification tests |
| `OMN-EVID-*` | OmniEd implementation evidence |
| `OM-D01`–`OM-D13` | Existing canonical OmniEd domain identifiers |
| `OMN-ADR-*` | OmniEd product architecture decisions |

These proposed requirement and test namespaces MUST be confirmed by architecture governance before they are treated as established identifiers.

Existing ADR and domain identifiers MUST be preserved.

An identifier MUST NOT be reused for a different requirement after retirement.

## 5. Minimum requirement record

Every tracked normative requirement MUST have the following metadata:

| Field | Required meaning |
|---|---|
| Requirement ID | Stable unique identifier |
| Exact requirement text | Normative wording from the authoritative source |
| Source document | Authoritative document and section |
| Classification | Constitutional, protocol, security, privacy, safeguarding, domain, deployment or governance |
| Normative level | MUST, MUST NOT, SHOULD, SHOULD NOT or MAY |
| Scope | UEP universal, profile-specific or OmniEd-specific |
| Accountable owner | Authority responsible for the requirement |
| Dependencies | Related requirements, contracts and decisions |
| Verification method | Inspection, analysis, test, demonstration or audit |
| Test references | Stable test identifiers |
| Evidence references | Evidence required to demonstrate compliance |
| Status | Draft, reviewed, approved, implemented, verified, superseded or deferred |
| Exception authority | Authority permitted to approve an exception, if one is legally and constitutionally permitted |
| Change history | Version and supersession information |

A requirement MUST NOT be marked verified solely because its document exists.

## 6. Architecture document dependency matrix

The following table establishes the principal dependency relationships. It is an initial architecture-level map, not a claim that every detailed clause has already been extracted and verified.

| Architecture area | Primary source | Principal dependencies | Verification focus |
|---|---|---|---|
| Constitutional authority | UEP Constitution | All UEP and OmniEd specifications | Authority hierarchy and non-overridable rules |
| Identity and tenancy | UEP Identity and Tenancy | Constitution, authorization, event and audit | Person/account separation, tenant isolation, institutional ownership |
| Authorization | UEP Authorization and Policy | Identity, relationships, policy, offline grants | Least privilege, scope, delegation and denial |
| Events and audit | UEP Event and Audit | Identity, authorization, integrity, lifecycle | Provenance, idempotency, audit completeness |
| Offline and synchronization | UEP Offline and Synchronization | Authorization, events, keys, conflict resolution, privacy, local runtime and safeguarding | Offline evidence, reconciliation, safe failure, all 32 verification scenarios in Offline Architecture v0.2.0 section 17, and closure evidence for all ten open decisions in section 19.1 |
| Integration and interoperability | UEP Integration and Interoperability | Envelopes, versioning, lifecycle, conformance | Independent interoperability |
| Deployment and infrastructure | UEP Deployment and Infrastructure | Identity, keys, security, reliability | Trust boundaries and deployment isolation |
| Threat model | UEP Threat Model and Risk Register | All security-sensitive architecture | Threat coverage and mitigations |
| Conformance | UEP Conformance and Verification | All normative specifications | Requirement-to-test coverage |
| Privacy | UEP Privacy and Data Protection | Identity, events, exchange, retention | Purpose limitation, rights and disposition |
| Reliability | UEP Reliability and Resilience | Events, synchronization, deployment | Durability, recovery and continuity |
| Safeguarding | UEP Safeguarding Architecture | Identity, authorization, CST, offline, audit | Mandatory room coverage and handover integrity |
| Lifecycle semantics | UEP Canonical Lifecycle Semantics | Commands, events, workflows, safeguarding, finance | Context-specific transitions and completion |
| OmniEd governance | OmniEd Governance Architecture | UEP authority, institutional organization | Decision authority and separation of duties |
| OmniEd data | OmniEd Data Architecture | UEP ownership, privacy, events | Record ownership and data lifecycle |
| OmniEd workflows | OmniEd Workflow Architecture | Domain lifecycle and authorization | Correct orchestration and completion |
| OmniEd integrations | OmniEd API and Integration Architecture | UEP interoperability and authorization | Contract compatibility and safe exchange |
| OmniEd finance | OmniEd Financial Architecture | UEP ledger, identity, authorization, audit | Accounting integrity and reconciliation |
| OmniEd learning | OmniEd Learning and Curriculum Architecture | Academic authority, accessibility, content | Learning evidence and curriculum integrity |
| OmniEd assessment | OmniEd Assessment Architecture | Academic authority, events, privacy | Grade integrity and correction history |
| OmniEd safeguarding | OmniEd Safeguarding Architecture | UEP safeguarding and CST requirements | Learner protection and physical room coverage |

## 7. UEP architecture decision dependencies

The following relationships are the initial dependency register for UEP-ADR-001 through UEP-ADR-021. Relationships remain subject to formal governance review.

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
| UEP-ADR-019 | Authorization revocation consistency and commit-time enforcement | ADR-002, ADR-005, ADR-006, ADR-007, ADR-008, ADR-009, ADR-010, ADR-013, ADR-016, ADR-018, Identity and Tenancy, Authorization and Policy, Event and Audit Architecture, Offline and Synchronization Architecture, Privacy and Data Protection Architecture, Safeguarding Architecture, Threat Model and Security Risk Register |
| UEP-ADR-020 | Explicit resource scope and independently authorized principals | ADR-002, ADR-005, ADR-019 |
| UEP-ADR-021 | Production trust boundaries and runtime assurance | ADR-019, ADR-020 |

A listed dependency means the decision must be reviewed for consistency with the referenced contract.

ADR-020 also identifies ADR-008 as a related decision. This does not add ADR-020 to ADR-008's declared dependency list.

A dependency or related-decision reference does not imply that an ADR is formally approved.

## 8. Mandatory requirement families

The following requirement families MUST be represented in the detailed traceability register.

### 8.1 Identity and institutional ownership

- Person identity is distinct from account identity.
- Tenant identity is distinct from institutional identity.
- Membership does not automatically grant authority.
- Every authoritative institutional record has identifiable ownership.
- Client-supplied tenant context is not proof of authorization.
- Cross-institution access requires explicit authority.

### 8.2 Authorization and delegation

- Authorization evaluates identity, resource, action, purpose and applicable policy.
- Role membership alone does not grant unrestricted access.
- Delegation is bounded, revocable and traceable.
- Indeterminate authorization MUST NOT become allow.
- Service principals and AI agents require explicit authority.
- Emergency access is scoped, justified and reviewed.

### 8.3 Event and audit integrity

- Event identity is unique.
- Duplicate identity with different content is an integrity conflict.
- Corrections preserve historical provenance.
- Event occurrence time and recording time remain distinct.
- Audit records preserve attempted and completed actions.
- Rejected evidence is not silently discarded.

### 8.4 Offline operation

- Offline evidence retains identity and provenance.
- Cached roles do not independently authorize offline actions.
- Offline grants have explicit scope and finite validity.
- Reconnection triggers authorization and integrity validation.
- Conflicts are preserved and resolved under domain rules.
- Offline commands do not prove execution.

### 8.5 Privacy and information governance

- Collection and use are purpose-limited.
- Data is minimized.
- Ownership, control and custody are distinguished.
- Retention is defined by record class and lawful basis.
- Deletion and disposition cover applicable replicas, indexes, caches and processors.
- Legal holds are scoped and documented.
- Append-only audit does not mean unlimited personal-data retention.

### 8.6 Safeguarding

- Every in-scope classroom and supervised activity room has its own dedicated trusted CST.
- CST identity and room binding are verifiable.
- Screen alerts and physical LED or equivalent dedicated visible hardware indicators are supported.
- Critical alerts remain persistent until the applicable resolution conditions are met.
- Acknowledgement is not authorization or completed handover.
- Offline and outage procedures preserve safeguarding controls.
- Ordinary configuration cannot disable mandatory safeguarding coverage.

### 8.7 Interoperability

- Contracts have explicit identities and versions.
- Semantic compatibility is assessed, not merely schema compatibility.
- Unknown mandatory security semantics fail safely.
- Independent vendors can implement UEP without OmniEd source.
- Migration preserves event identity, ownership and provenance.

### 8.8 Reliability

- Accepted and completed operations are distinguishable.
- Indeterminate outcomes are reconciled.
- Retry behavior is idempotent.
- Recovery preserves data integrity and authorization.
- Backup restoration does not silently reintroduce data that should have been disposed of.
- Critical safeguarding behavior survives approved outage conditions.

## 9. Mandatory negative verification

Negative tests MUST demonstrate that prohibited actions are rejected.

The initial mandatory test catalogue includes:

| Proposed test ID | Scenario | Expected result |
|---|---|---|
| UEP-TEST-IDENTITY-001 | Client supplies another tenant's identifier | Server-derived authority prevails; unauthorized access denied |
| UEP-TEST-IDENTITY-002 | Teacher's membership in Institution A is revoked while membership in B remains active | A access revoked; B membership unaffected |
| UEP-TEST-AUTH-001 | Parent requests an unrelated learner record | Denied |
| UEP-TEST-AUTH-002 | Tenant administrator requests unrestricted learner access | Denied unless separately authorized |
| UEP-TEST-AUTH-003 | Valid signature is supplied by an unauthorized actor | Denied |
| UEP-TEST-AUTH-004 | Expired delegation is used | Denied |
| UEP-TEST-EVENT-001 | Same event ID is reused with different content | Integrity conflict |
| UEP-TEST-EVENT-002 | Late offline event conflicts with an accepted correction | Domain reconciliation; no silent overwrite |
| UEP-TEST-OFFLINE-001 | Revoked or expired offline grant is used | Rejected or quarantined according to policy |
| UEP-TEST-SAFEGUARD-001 | In-scope room has no dedicated CST | Coverage conformance failure |
| UEP-TEST-SAFEGUARD-002 | Staff phone is offered as a replacement for the dedicated room CST | Does not satisfy mandatory coverage |
| UEP-TEST-SAFEGUARD-003 | Notification is acknowledged without completed handover evidence | Transfer remains incomplete |
| UEP-TEST-SAFEGUARD-004 | Ordinary institution configuration disables mandatory CST coverage | Configuration rejected |
| UEP-TEST-PRIVACY-001 | Deleted data reappears after backup restoration | Disposition and recovery conformance failure |
| UEP-TEST-EXCHANGE-001 | Receiving institution claims ownership solely from data receipt | Ownership claim rejected |
| UEP-TEST-EXTENSION-001 | Extension attempts unauthorized network access | Sandbox policy blocks the operation |
| UEP-TEST-AI-001 | AI agent attempts an unauthorized authoritative action | Denied and audited |
| UEP-TEST-RELIABILITY-001 | Timed-out operation is blindly retried | Duplicate material effect prevented |
| UEP-TEST-LIFECYCLE-001 | Notification acknowledgement is treated as action completion | Conformance failure |
| UEP-TEST-LIFECYCLE-002 | Unknown mandatory state is mapped to completed | Conformance failure |

These are proposed test identifiers. They MUST be reconciled with the existing conformance specification and any established test namespace before formal adoption.

## 10. Evidence requirements

A conformance claim MUST identify its evidence.

Evidence may include:

- Architecture review records.
- Protocol contract definitions.
- Test plans and test results.
- Negative security test results.
- Authorization decision evidence.
- Cryptographic verification records.
- Offline reconciliation results.
- Privacy and retention verification.
- CST room coverage and health evidence.
- Disaster recovery test records.
- Migration and portability verification.
- Independent implementation interoperability results.

Evidence MUST identify the implementation version, applicable contract version, test environment and test result.

A passing test from an obsolete version MUST NOT automatically establish conformance for a changed implementation.

## 11. Requirement status lifecycle

Every tracked requirement MUST use a controlled status.

| Status | Meaning |
|---|---|
| Draft | Requirement proposed but not reviewed |
| Under review | Requirement undergoing architecture or governance review |
| Approved | Authorized governance body has approved it |
| Implemented | Implementation claims the requirement is present |
| Verified | Required evidence demonstrates conformance |
| Deferred | Governance has explicitly deferred implementation or resolution |
| Superseded | A newer approved requirement replaces it |
| Retired | Requirement is no longer applicable under an approved change |

Implemented MUST NOT imply verified.

Verified MUST NOT imply formally approved if approval is a separate requirement.

Deferred MUST NOT be used to silently suspend constitutional or mandatory safeguarding obligations.

## 12. Exceptions and deviations

A deviation MUST identify:

- Requirement ID.
- Requesting authority.
- Affected institution, tenant or deployment.
- Legal or operational justification.
- Risk assessment.
- Compensating controls.
- Start and expiry.
- Approval authority.
- Review and revocation conditions.

No exception may weaken a UEP constitutional requirement or mandatory safeguarding invariant unless the governing UEP constitutional process explicitly permits the change.

An institution MUST NOT approve its own exception to a requirement reserved to UEP governance.

A deployment profile MUST NOT silently redefine universal protocol semantics.

## 13. Change impact analysis

Every architecture change MUST identify its impact on:

1. Constitutional requirements.
2. Existing ADRs.
3. Domain ownership.
4. Authorization boundaries.
5. Event and audit semantics.
6. Privacy and retention.
7. Offline operation.
8. Safeguarding.
9. Interoperability.
10. Conformance tests.
11. Existing independent implementations.
12. Migration and rollback.

A change that modifies a normative requirement MUST update the requirement register and affected test references.

A change MUST NOT be considered complete while its required traceability updates remain unresolved.

## 14. Governance responsibilities

UEP governance is responsible for:

- Approval of constitutional and protocol requirements.
- ADR decision records.
- Requirement namespace approval.
- Conformance framework approval.
- Exception authority.
- Version and supersession governance.

UEP protocol architecture is responsible for:

- Maintaining technical dependency relationships.
- Identifying conflicting specifications.
- Proposing requirement-to-test mappings.
- Reviewing interoperability consequences.

OmniEd product architecture is responsible for:

- Mapping product requirements to UEP contracts.
- Maintaining domain ownership boundaries.
- Providing product implementation evidence.
- Ensuring product changes do not weaken UEP requirements.

Independent implementers are responsible for:

- Declaring supported contract versions and profiles.
- Producing implementation evidence.
- Running applicable conformance tests.
- Documenting limitations and deviations.

## 15. Acceptance criteria

The architecture traceability framework is complete when:

1. Every normative requirement has a stable identifier.
2. Every requirement points to an authoritative source.
3. Every requirement has an accountable owner.
4. Every requirement has its dependencies recorded.
5. Every MUST and MUST NOT has a verification method.
6. Every mandatory requirement has applicable test coverage.
7. Mandatory negative tests are defined.
8. Every ADR has verified dependency relationships.
9. UEP and OmniEd requirements remain distinguishable.
10. Domain ownership is traceable to authoritative specifications.
11. Safeguarding requirements have physical and operational verification.
12. Privacy disposition and recovery requirements are tested.
13. Independent implementation evidence is supported.
14. Approval and verification statuses are not conflated.
15. Superseded requirements remain historically traceable.

## 16. Open governance questions

1. Does governance approve the proposed requirement and test identifier namespaces?
2. Which authority maintains the authoritative requirement register?
3. What evidence format is required for independent implementation conformance?
4. Which conformance results require independent review?
5. What are the formal approval and exception authorities?
6. How are requirement changes communicated to implementers?
7. What is the minimum required regression suite for each protocol version?
8. How are conflicting or superseded requirements resolved and recorded?

## 17. Dependencies

This document depends on:

- UEP Constitution.
- UEP Architecture Governance Baseline.
- UEP Architecture Decision Register.
- UEP Conformance and Verification Specification.
- UEP Threat Model and Security Risk Register.
- UEP Safeguarding Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Reliability and Resilience Architecture.
- OmniEd Master Domain and Architecture Blueprint.
- OmniEd Domain Map and Boundary Architecture.
- OmniEd Domain Catalogue Reconciliation.

## 18. Decision status

This document is a proposed supporting traceability artifact.

It does not formally approve any UEP ADR, requirement, domain boundary or conformance profile.

The existing governance baseline and conformance specification remain authoritative for their respective responsibilities.

## 19. Constitutional invariant family crosswalk

This initial architecture-level crosswalk connects the 15 `CINV-FAM-*` family identifiers to existing source invariants, architecture decisions, and proposed verification references. It does not establish implementation, verification, or approval.

**Identifier governance:** `CINV-FAM-*` identifiers group families; they do not replace source invariant IDs. Existing `ID-*`, `AUTH-*`, `EVT-*`, `SAFE-*`, and `SAT-*` identifiers retain their meaning. `UEP-TEST-*` references are proposed, not approved. A cross-reference is not proof of test coverage. Where no source invariant ID exists, this table maps governing documents without inventing individual requirement IDs.

| Family | Source invariant IDs | Primary architecture sources / decisions | Related verification references |
|---|---|---|---|
| `CINV-FAM-001` Protocol/product independence | No dedicated source ID | UEP Constitution; Integration and Interoperability; Conformance; ADR-013 | Independent implementation/conformance without OmniEd; detailed tests to be defined |
| `CINV-FAM-002` Identity separation | `ID-001`–`ID-005` | Identity and Tenancy; Authorization and Policy; ADR-008 for credential/device distinctions | `UEP-TEST-IDENTITY-002` (proposed; verifies membership revocation only); person/account, account/credential, human/device identity, and membership/authorization separation require additional verification |
| `CINV-FAM-003` Tenant/institution isolation | `ID-006`–`ID-019`; `EVT-003`, `EVT-021`, `EVT-026`; `AUTH-003` | Identity and Tenancy; Authorization and Policy; Event and Audit | `UEP-TEST-IDENTITY-001`; `UEP-TEST-AUTH-002` (proposed) |
| `CINV-FAM-004` Institutional record ownership | `ID-020`–`ID-026`; `EVT-022`–`EVT-030`; `SAFE-053`–`SAFE-056` | Identity and Tenancy; Event and Audit; Safeguarding; ADR-002, ADR-009, ADR-010, ADR-016 | `UEP-TEST-EXCHANGE-001` (proposed) |
| `CINV-FAM-005` Authorization/separation of duties | `AUTH-001`–`AUTH-020`; `ID-009`–`ID-015`; `SAFE-004`, `SAFE-005`, `SAFE-025`, `SAFE-026` | Authorization and Policy; Identity and Tenancy; ADR-005 | `UEP-TEST-AUTH-001`–`004` (proposed; see existing catalogue for exact cases) |
| `CINV-FAM-006` Event/audit integrity | `EVT-001`–`EVT-020`; `SAFE-027`–`SAFE-030` | Event and Audit; Canonical Lifecycle Semantics; ADR-004, ADR-006 | `UEP-TEST-EVENT-001`, `UEP-TEST-EVENT-002` (proposed) |
| `CINV-FAM-007` Privacy/data protection | No consolidated source ID range | Privacy and Data Protection; ADR-009, ADR-010, ADR-016 | `UEP-TEST-PRIVACY-001` (proposed); retention/deletion/restore verification |
| `CINV-FAM-008` Safeguarding/CST | `SAFE-018`; `SAFE-037`–`SAFE-050`; `SAT-037`–`SAT-050` | Safeguarding; ADR-003, ADR-011 | `UEP-TEST-SAFEGUARD-001`–`004` (proposed); physical CST evidence required |
| `CINV-FAM-009` Offline authorization | `AUTH-012`; `SAFE-031`–`SAFE-033` | Offline and Synchronization; Authorization and Policy; ADR-007 | `UEP-TEST-OFFLINE-001` (proposed) |
| `CINV-FAM-010` Cryptographic trust | No dedicated cryptographic source invariant ID range; `AUTH-015`, `EVT-013`, and `EVT-015` are related supporting rules, not a complete cryptographic mapping | Constitutional Invariant Enforcement; ADR-008 (primary); Threat Model; Identity and Tenancy; Authorization and Policy; Event and Audit | ADR-008 verification scenarios 1–5; `UEP-TEST-AUTH-003` (proposed; covers unauthorized actor only); scenario-specific executable tests and retained evidence required |
| `CINV-FAM-011` Lifecycle integrity | `SAFE-003`; `SAFE-008`–`SAFE-014`; `SAFE-024`, `SAFE-038`, `SAFE-040`; `SAT-001`–`SAT-011`; `SAT-042`–`SAT-044` | Canonical Lifecycle Semantics; Event and Audit; Safeguarding; ADR-004, ADR-006 | `UEP-TEST-LIFECYCLE-001`, `UEP-TEST-LIFECYCLE-002` (proposed) |
| `CINV-FAM-012` Financial integrity | No dedicated financial source ID range | OmniEd Financial Architecture; UEP Ledger; authorization, event/audit, idempotency contracts | Financial-specific negative tests/evidence still to be defined |
| `CINV-FAM-013` AI/automated authority | No dedicated AI source ID range | AI governance; ADR-005, ADR-014, ADR-017; Conformance | `UEP-TEST-AI-001` (proposed) |
| `CINV-FAM-014` Extension/integration isolation | No consolidated source ID range | Integration and Interoperability; Deployment and Infrastructure; ADR-013, ADR-014 | `UEP-TEST-EXTENSION-001` (proposed) |
| `CINV-FAM-015` Reliability/continuity | No dedicated consolidated reliability source invariant ID range; `SAFE-048` and `SAT-040`–`SAT-041` cover CST fallback scenarios only | Constitutional Invariant Enforcement; Reliability and Resilience (primary); ADR-015; Offline and Synchronization; Event and Audit; Deployment and Infrastructure; Safeguarding | ADR-015 verification scenarios and `UEP-TEST-RELIABILITY-001` (proposed; blind retry only); outage, indeterminate outcome, recovery, backup integrity, RPO/RTO and queue/replay verification evidence required |

### 19.1 Crosswalk completion criteria

A family is fully traced only when every applicable source invariant is enumerated, mapped to implementation controls, assigned an appropriate verification method, and supported by retained evidence identifying versions, procedure, result, date, and assessor. Negative cases must demonstrate prohibited behavior is denied or safely contained. Gaps, exclusions, and exceptions must be recorded and governed. Physical safeguarding requirements require physical/operational evidence; software tests alone cannot establish physical compliance.

### 19.2 Identifier governance

Family IDs are stable cross-document references and MUST NOT be reused for another family. Changes to family scope, source mappings, or verification coverage require review of this matrix and the constitutional invariant enforcement document. Proposed `UEP-TEST-*` IDs remain provisional until approved by the applicable governance authority; they do not confer certification status.

## 20. Final architectural rule

**No normative architecture requirement is complete until its authority, owner, dependencies, implementation responsibility and verification evidence are traceable.**

A document is not proof of implementation.

An implementation is not proof of conformance.

A passing test is not a substitute for required governance approval.

UEP MUST preserve the full chain from constitutional authority to protocol requirement, implementation, verification evidence and approved change history.