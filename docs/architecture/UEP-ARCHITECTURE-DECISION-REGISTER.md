
# UEP Architecture Decision Register

**Document ID:** UEP-ADR-REGISTER-001
**Version:** 0.2.0
**Status:** Proposed; decisions require review and approval
**Scope:** Universal Education Protocol (UEP)
**Authority:** UEP Constitution and applicable governance
**Supersedes:** Version 0.1.0

## 1. Purpose

This register provides a canonical index of Universal Education Protocol architecture decisions, their status, ownership, rationale, consequences and unresolved questions.

It is a governance index, not a substitute for complete Architecture Decision Records (ADRs), normative specifications or the UEP Constitution.

The register establishes a single UEP decision identifier namespace so that decisions can be referenced consistently across specifications, implementations, conformance tests and governance records.

An identifier establishes traceability. It does not, by itself, establish approval or make a proposed decision binding.

## 2. Decision lifecycle

Every material architecture decision MUST have:

- A unique canonical identifier.
- A title and explicit status.
- A decision owner and authorized approver.
- A proposal date and, when applicable, decision date.
- Context and problem statement.
- Constraints and relevant requirements.
- Options considered, including retaining the current state where appropriate.
- A precise decision and rationale.
- Positive and negative consequences.
- Security, privacy, safeguarding and operational impact.
- Implementation and verification implications.
- Related requirements and architecture documents.
- Supersedes and superseded-by references, where applicable.

### 2.1 Formal statuses

The formal ADR statuses are:

| Status | Meaning |
|---|---|
| Proposed | Under consideration; not binding architecture |
| Accepted | Formally approved by the authorized decision authority |
| Rejected | Considered and explicitly not adopted |
| Deprecated | No longer recommended for new implementations |
| Superseded | Replaced by a later accepted decision |
| Withdrawn | Removed from consideration without adoption |

### 2.2 Established requirements versus accepted ADRs

The following concepts MUST remain distinct:

1. **Established requirement:** A normative or mandatory position already expressed in an architecture specification or constitution.
2. **Accepted decision:** A decision formally adopted through the applicable governance and approval process.
3. **Proposed decision:** A decision under consideration that has not received formal approval.
4. **Deferred decision:** A topic for which the architectural direction or requirement may be established, but detailed implementation contracts or approval remain outstanding.

A requirement MUST NOT be described as formally accepted merely because it appears in a specification or has an ADR identifier.

Where the source document establishes a mandatory requirement but its formal approval record is not available, the register MUST preserve the requirement and explicitly identify the approval status as requiring reconciliation.

### 2.3 Decision status integrity

A Proposed ADR MUST NOT be represented as binding architecture.

An established mandatory requirement MUST NOT be weakened merely because its detailed implementation ADR remains open.

A deferred implementation decision MUST NOT be interpreted as permission to ignore an established requirement.

## 3. Decision authority

Decision authority follows the UEP Constitution, applicable law and approved governance arrangements.

A technical team MUST NOT approve a decision that changes legal authority, institutional accountability, student rights, privacy obligations or mandatory safeguarding policy outside its delegated authority.

A lower-level ADR MUST NOT weaken a higher-level mandatory requirement.

Conflicts between specifications, institutional policies, implementation proposals and applicable law MUST be escalated to the appropriate authority and recorded.

Approval MUST identify the scope of authority exercised. Technical feasibility alone is not sufficient approval for decisions involving institutional or legal accountability.

## 4. Established architectural baseline

The following positions are established in the current architecture documents. They are baseline constraints subject to the authority and review status of their respective source documents.

They are not independently approved by their inclusion in this table.

| Reference | Established position | Primary source |
|---|---|---|
| BASE-001 | UEP is a technology-independent protocol; OmniEd is a product built on it | UEP Constitution; OmniEd Master Blueprint |
| BASE-002 | Identity, relationship, space, event, ledger and policy are foundational UEP concepts | UEP Constitution |
| BASE-003 | Authentication and authorization are distinct | Identity and Tenancy; Authorization and Policy |
| BASE-004 | A tenant is not synonymous with an institution | Identity and Tenancy |
| BASE-005 | A person is not the same thing as an account | Identity and Tenancy |
| BASE-006 | Record ownership is explicit and distinct from custody, processing and access | Identity and Tenancy; OmniEd Domain Map |
| BASE-007 | RBAC, ABAC and relationship-based authorization are combined | Authorization and Policy |
| BASE-008 | Events and audit records have distinct purposes | Event and Audit |
| BASE-009 | Event occurrence, recording and receipt times are distinct | Event and Audit |
| BASE-010 | Duplicate event delivery MUST NOT duplicate business effects | Event and Audit |
| BASE-011 | Offline authorization is bounded, risk-sensitive and reconciled under explicit authority and evidence rules | Authorization and Policy; Offline and Synchronization Architecture v0.2.0 sections 17 and 19.1; UEP-ADR-006, UEP-ADR-007, UEP-ADR-008, UEP-ADR-009, UEP-ADR-012 and UEP-ADR-019; 32 verification scenarios and ten open decision-closure evidence requirements |
| BASE-012 | Safeguarding responsibility transfer requires an explicit accountable workflow | Safeguarding Architecture |
| BASE-013 | Every supervised classroom or activity room with students requires its own dedicated trusted Classroom Safeguarding Terminal | Safeguarding Architecture |
| BASE-014 | AI cannot independently create institutional authority | UEP Constitution; OmniEd specifications |
| BASE-015 | Domain boundaries do not automatically require separate microservices | OmniEd Master Blueprint; Domain Map |

These baseline references are not ADR identifiers. They MUST NOT be used as substitutes for canonical UEP-ADR identifiers.

## 5. Canonical UEP decision register

All UEP architecture decisions MUST use the `UEP-ADR-NNN` namespace.

### 5.1 Constitutional and established architectural decisions

| Canonical ID | Decision topic | Current disposition | Primary source |
|---|---|---|---|
| UEP-ADR-001 | Constitutional authority hierarchy | Established constitutional requirement; formal ADR approval unverified | UEP-ADR-001-CONSTITUTIONAL-AUTHORITY-HIERARCHY.md; UEP-CONSTITUTION.md, Sections 12 and 16.1–16.6 |
| UEP-ADR-002 | Tenant and institutional ownership semantics | Established architectural requirement; formal ADR approval unverified | UEP-ADR-002-TENANT-AND-INSTITUTIONAL-OWNERSHIP-SEMANTICS.md; UEP-SAFEGUARDING-ARCHITECTURE.md, Section 20.4; UEP-IDENTITY-AND-TENANCY.md, ID-001–ID-005 |
| UEP-ADR-003 | Mandatory dedicated Classroom Safeguarding Terminal coverage | Established mandatory safeguarding requirement; formal ADR approval unverified | UEP-ADR-003-MANDATORY-CLASSROOM-SAFEGUARDING-TERMINAL-COVERAGE.md; UEP-SAFEGUARDING-ARCHITECTURE.md, Section 20.4 |

These records MUST retain their established source requirements during register reconciliation.

Their inclusion does not independently complete the formal approval process.

### 5.2 Open and deferred architectural decisions

| Canonical ID | Decision topic | Status | Required owner/evidence |
|---|---|---|---|
| UEP-ADR-004 | Canonical command, event and query envelope | Open | Protocol governance; canonical schema, compatibility and conformance review |
| UEP-ADR-005 | Authorization policy evaluation and decision evidence | Open | Authorization owner; threat model, policy semantics and conformance tests |
| UEP-ADR-006 | Event ordering, idempotency and conflict semantics | Open for detailed implementation contract | Event architecture owner; ordering, replay, conflict and recovery tests |
| UEP-ADR-007 | Offline authorization grant format and freshness limits | Open | Security and domain owners; threat analysis and offline authorization tests |
| UEP-ADR-008 | Cryptographic key and device credential lifecycle | Open | Security operations owner; enrollment, rotation, revocation and recovery evidence |
| UEP-ADR-009 | Privacy classification and retention schedules | Open | Privacy/legal and institutional governance; classification, retention and deletion requirements |
| UEP-ADR-010 | Cross-institution data exchange authority | Open | Institutional governance and privacy owners; authority, purpose, consent and accountability rules |
| UEP-ADR-011 | Classroom Safeguarding Terminal enrollment and health contract | Open for implementation detail; mandatory coverage requirement established | Safeguarding and device owners; enrollment, room binding, health, outage and recovery verification |
| UEP-ADR-012 | Local runtime and edge deployment profile | Open | Runtime and operations owners; resource, trust, update and recovery requirements |
| UEP-ADR-013 | Integration contract versioning and conformance | Open | Interoperability owner; compatibility, version negotiation and conformance evidence |
| UEP-ADR-014 | Extension sandbox and permission model | Open | Security and ecosystem owners; isolation, permissions, resource limits and abuse testing |
| UEP-ADR-015 | Reliability SLO, RPO and RTO profiles | Open | Service owners and operators; service criticality, recovery objectives and operational evidence |
| UEP-ADR-016 | Data portability and export format | Open | Data governance and interoperability owners; completeness, integrity, provenance and portability tests |
| UEP-ADR-017 | AI model governance and evaluation profile | Open | AI governance and institutional owners; evaluation, monitoring, limitations and human oversight |
| UEP-ADR-018 | Production deployment topology | Open | Platform operations owner; security, availability, disaster recovery and operational review |
| UEP-ADR-019 | Authorization revocation consistency and commit-time enforcement | Open | Authorization and platform architecture owners; authority-scoped dependency revisions, revision authenticity and freshness, decision-obligation enforcement, commit-time race tests, distributed consistency, offline reconciliation and conformance evidence |
| UEP-ADR-020 | Explicit resource scope and independently authorized principals | Proposed | UEP protocol architecture and security owners; discriminated resource scope, independent person/service principal verification, tenant-bound institutional and platform/system authority, evidence compatibility, enforcement and scope-isolation conformance tests |
| UEP-ADR-021 | Production trust boundaries and runtime assurance | Proposed | UEP runtime, security, and platform architecture owners; controlled production composition, test-fixture rejection, explicit persistence lifecycle ownership, provider assurance, four-plane runtime readiness gating, fail-closed HTTP boundaries, and adversarial conformance tests (historical evidence recorded in ADR-021 Section 11 on 2026-12-07: 827/827 unit/integration tests and 14/14 protocol tests; current verification not established; formal governance approval and external production authority verification pending) |

### 5.3 Status interpretation

The register intentionally distinguishes:

- An established requirement from a formally accepted ADR.
- A mandatory requirement from its implementation contract.
- A proposed decision from an approved architectural constraint.
- A governance identifier from evidence that approval occurred.

The detailed ADR MUST record the authorized approver and decision date before its status can be changed to Accepted.

## 6. Legacy identifier reconciliation

Older specifications contain unqualified `ADR-NNN` references. These identifiers are not globally unique and MUST NOT be assumed to refer to the same decision across documents.

The following crosswalk establishes the canonical UEP references.

| Legacy reference | Original meaning | Canonical reference |
|---|---|---|
| UEP Constitution ADR-001 | Constitutional authority hierarchy | UEP-ADR-001 |
| UEP Safeguarding ADR-002 | Tenant and institutional ownership semantics | UEP-ADR-002 |
| UEP Safeguarding ADR-003 | Mandatory dedicated CST coverage | UEP-ADR-003 |
| Previous UEP register ADR-001 | Canonical command, event and query envelope | UEP-ADR-004 |
| Previous UEP register ADR-002 | Tenant and institution isolation semantics | UEP-ADR-002 |
| Previous UEP register ADR-003 | Authorization policy evaluation and decision evidence | UEP-ADR-005 |
| Previous UEP register ADR-004 | Event ordering, idempotency and conflict semantics | UEP-ADR-006 |
| Previous UEP register ADR-005 | Offline authorization grant format and freshness limits | UEP-ADR-007 |
| Previous UEP register ADR-006 | Cryptographic key and device credential lifecycle | UEP-ADR-008 |
| Previous UEP register ADR-007 | Privacy classification and retention schedules | UEP-ADR-009 |
| Previous UEP register ADR-008 | Cross-institution data exchange authority | UEP-ADR-010 |
| Previous UEP register ADR-009 | CST enrollment and health contract | UEP-ADR-011 |
| Previous UEP register ADR-010 | Local runtime and edge deployment profile | UEP-ADR-012 |
| Previous UEP register ADR-011 | Integration contract versioning and conformance | UEP-ADR-013 |
| Previous UEP register ADR-012 | Extension sandbox and permission model | UEP-ADR-014 |
| Previous UEP register ADR-013 | Reliability SLO, RPO and RTO profiles | UEP-ADR-015 |
| Previous UEP register ADR-014 | Data portability and export format | UEP-ADR-016 |
| Previous UEP register ADR-015 | AI model governance and evaluation profile | UEP-ADR-017 |
| Previous UEP register ADR-016 | Production deployment topology | UEP-ADR-018 |

### 6.1 Legacy reference handling

The crosswalk is the authoritative interpretation of the previous UEP register's identifiers.

Existing source documents SHOULD be updated to use canonical identifiers when those documents are next revised.

Until that work is complete:

- A legacy reference MUST be interpreted using its document context and this crosswalk.
- A bare `ADR-NNN` MUST NOT be assumed globally unique.
- Historical source references MUST remain traceable.
- No existing requirement is withdrawn merely because its identifier changes.
- A renumbering operation MUST NOT change a decision's substantive meaning or approval status.

### 6.2 OmniEd decision namespace

OmniEd uses a separate provisional decision-tracking namespace:

`OMN-ADR-NNN`

The `OMN-ADR-001` through `OMN-ADR-020` references in the OmniEd Master Blueprint are provisional tracking identifiers.

They do not represent formally approved UEP decisions and MUST NOT be merged into the UEP decision register.

OmniEd decisions MUST remain subordinate to the UEP Constitution and applicable UEP contracts.

An OmniEd decision may specify product behavior within its authority, but MUST NOT redefine UEP protocol semantics or weaken mandatory UEP requirements.

## 7. Complete ADR template

### UEP-ADR-NNN — Decision title

**Status:** Proposed
**Date proposed:** YYYY-MM-DD
**Date decided:** Not yet decided
**Owner:**
**Approver:**
**Authority scope:**
**Related requirements:**
**Related specifications:**
**Supersedes:**
**Superseded by:**

#### 7.1 Context

Describe the problem, relevant forces, constraints, assumptions and why a decision is necessary.

Identify the affected UEP primitives, contracts, institutions, actors, systems and trust boundaries.

#### 7.2 Requirements and constraints

Identify:

- Mandatory constitutional and protocol requirements.
- Applicable legal and institutional constraints.
- Security and privacy requirements.
- Safeguarding implications.
- Offline and low-bandwidth requirements.
- Interoperability and compatibility requirements.
- Reliability and operational requirements.

#### 7.3 Options considered

List realistic alternatives, including retaining the current state.

Explain the principal trade-offs and why apparently viable options may be unsuitable.

#### 7.4 Decision

State the selected option in precise, testable language.

If no decision has been made, explicitly state that the ADR remains Proposed or Deferred.

#### 7.5 Rationale

Explain why the selected option best satisfies the requirements and constraints.

#### 7.6 Consequences

Record:

- Positive consequences.
- Negative consequences.
- Implementation and migration costs.
- Compatibility effects.
- Operational burden.
- Risks and accepted limitations.
- Long-term maintenance implications.

#### 7.7 Security, privacy and safeguarding impact

Describe:

- Trust boundaries and threat assumptions.
- Identity and authorization implications.
- Tenant and institutional isolation.
- Data exposure and privacy impact.
- Safeguarding and abuse implications.
- Offline operation and recovery risks.
- Auditability and accountability requirements.

#### 7.8 Implementation implications

Identify affected protocol contracts, specifications, implementations, integrations and migration work.

Do not prescribe a technology-specific implementation when the decision concerns technology-independent protocol semantics.

#### 7.9 Verification

Specify tests and evidence demonstrating correct implementation.

Where applicable, include:

- Positive and negative conformance tests.
- Authorization and isolation tests.
- Cross-institution boundary tests.
- Replay and idempotency tests.
- Offline and synchronization tests.
- Failure and recovery tests.
- Security and safeguarding tests.
- Interoperability tests.

#### 7.10 Approval record

**Decision authority:**
**Approver:**
**Approval date:**
**Approval evidence/reference:**
**Effective date:**
**Review date:**

An ADR MUST NOT be marked Accepted without a valid approval record.

## 8. Governance and change control

Decisions MUST be reviewed when:

- Material assumptions change.
- A new threat or vulnerability is discovered.
- Applicable law or regulatory obligations change.
- A contract becomes incompatible.
- Operational evidence invalidates the rationale.
- A new requirement creates a conflict.
- A decision creates unacceptable privacy or safeguarding consequences.
- An implementation reveals that the decision cannot be verified or reliably enforced.

Superseded decisions MUST remain available for historical traceability.

A decision change MUST identify affected specifications, implementations, conformance tests, integrations and migration obligations.

Changes to this register MUST preserve decision history and canonical identifiers.

## 9. Register maintenance requirements

The register owner MUST ensure:

1. Every canonical UEP ADR identifier is unique.
2. Every material decision has a traceable record.
3. Every status accurately reflects its approval state.
4. Every accepted decision identifies its authorized approver.
5. Every established mandatory requirement remains visible while detailed implementation work is pending.
6. Legacy references are mapped without changing substantive requirements.
7. UEP and OmniEd decision namespaces remain separate.
8. Supersession and withdrawal preserve historical records.
9. Conflicts are escalated rather than silently resolved.
10. Decision records remain consistent with the UEP Constitution.

## 10. Acceptance criteria

The register is ready for governance review when:

1. Material architecture decisions have traceable canonical records.
2. UEP decision identifiers are globally unambiguous within the UEP architecture.
3. Proposed decisions are not represented as accepted.
4. Established requirements are not confused with formal ADR approval.
5. Approvers have authority for the decision scope.
6. Conflicts with higher-level requirements are escalated.
7. Security, privacy, safeguarding and operational consequences are recorded.
8. Decisions have verifiable implementation and conformance implications.
9. Legacy identifiers can be resolved through the crosswalk.
10. UEP and OmniEd decision namespaces remain distinct.
11. Supersession preserves historical context and traceability.

## 11. Final rule

Architecture decisions are explicit, reviewable governance artifacts, not undocumented preferences embedded in code.

A decision identifier is not approval.

A proposed implementation is not an established requirement.

An established requirement is not optional merely because its implementation details remain open.

The UEP architecture MUST preserve traceability, authority, accountability, interoperability and the integrity of its decision history.
