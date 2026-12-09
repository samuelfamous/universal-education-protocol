# UEP and OmniEd Architecture Closure and Reconciliation Register

**Document ID:** UEP-OMNIED-ARCHITECTURE-CLOSURE-REGISTER
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Open — governance confirmation required
**Authority:** UEP architecture governance and OmniEd product architecture governance
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided

---

## 1. Purpose

This register establishes the controlled process for completing, reconciling and reviewing the Universal Education Protocol (UEP) and OmniEd architecture documentation.

It is intended to prevent:

- Duplicate architecture documents.
- Conflicting normative requirements.
- Unresolved domain ownership.
- Untracked architecture decisions.
- False claims of approval.
- Requirements without verification.
- Specifications that exist only in working conversations.
- Implementation work based on incomplete or contradictory contracts.

This register is the architecture closure control document. It does not replace the authoritative Constitution, architecture specifications, ADRs, domain contracts or conformance requirements.

## 2. Architecture closure principles

Architecture closure MUST establish that:

1. Every required architecture area has an authoritative document or an explicitly recorded reason for deferral.
2. Every document has a defined owner, scope and authority.
3. Every normative requirement can be traced to its source.
4. Every architectural decision has a recorded status.
5. Every authoritative record type has a defined owner.
6. Every cross-domain boundary has an explicit contract.
7. Every constitutional invariant has an enforcement mechanism.
8. Every mandatory requirement has an appropriate verification method.
9. Every contradiction is resolved or recorded as a blocking issue.
10. No draft is represented as approved.
11. UEP remains independently implementable.
12. OmniEd remains a product implementation of UEP rather than the authority defining UEP.

## 3. Status vocabulary

The following statuses MUST remain distinct.

| Status | Meaning |
|---|---|
| Identified | Requirement or document area has been recognized |
| Existing | A source document exists in the repository |
| Drafted in conversation | Complete or partial proposed content has been authored in a conversation but not verified as saved |
| Drafted in repository | Proposed content exists as a local document |
| Reconciled | Content has been checked against relevant authoritative documents |
| Reviewed | Required technical review has been completed |
| Proposed for approval | Ready for the relevant governance authority |
| Approved | Formal approval evidence exists |
| Published | Approved version is available in the authoritative publication location |
| Implemented | Applicable behavior exists in an implementation |
| Verified | Appropriate evidence demonstrates the requirement |
| Superseded | Replaced by a later approved document or decision |
| Deferred | Explicitly postponed with owner and reason |
| Blocked | A dependency, contradiction or missing authority prevents closure |

A document MUST NOT move directly from drafted to approved without the required review and governance evidence.

## 4. Architecture layers

The architecture is organized into four principal layers.

### Layer 1 — UEP constitutional authority

Defines the foundational rules that all conforming implementations must preserve.

### Layer 2 — UEP protocol and architecture contracts

Defines technology-independent identity, tenancy, authorization, event, audit, synchronization, cryptographic, privacy, integration and conformance contracts.

### Layer 3 — OmniEd product and domain architecture

Defines education-specific responsibilities, workflows, authoritative records and product behavior.

### Layer 4 — Implementation and deployment

Defines the software, infrastructure, devices, integrations, operational controls and verification evidence that implement the approved contracts.

Lower layers MUST NOT redefine the authority of higher layers.

## 5. UEP foundational architecture inventory

The following documents are existing architecture areas that require final source-level reconciliation.

| Architecture area | Expected authoritative document | Closure action |
|---|---|---|
| Constitution | `UEP-CONSTITUTION.md` | Verify authority hierarchy and invariant traceability |
| Identity and tenancy | `UEP-IDENTITY-AND-TENANCY.md` | Verify ownership and institutional separation |
| Authorization and policy | `UEP-AUTHORIZATION-AND-POLICY.md` | Reconcile with ADR-005 and delegation contracts |
| Event and audit | `UEP-EVENT-AND-AUDIT-ARCHITECTURE.md` | Reconcile lifecycle, provenance and integrity |
| Offline and synchronization | `UEP-OFFLINE-AND-SYNCHRONIZATION-ARCHITECTURE.md` | Review v0.2.0 against ADR-006, ADR-007, ADR-008, ADR-009, ADR-012 and ADR-019; verify offline grant scope and freshness, cryptographic and device trust, event-time authorization evidence, ordering and idempotency, synchronization and reconciliation lifecycle, conflict handling, revocation and commit-time enforcement, institutional ownership, safeguarding, privacy and data rights, retention and disposition across authoritative stores, caches and replicas, and edge-runtime boundaries. Verify all 32 scenarios in section 17 against the ten open decisions and minimum closure evidence in section 19.1. Governance approval, decision closure and independent conformance evidence remain outstanding. |
| Integration and interoperability | `UEP-INTEGRATION-AND-INTEROPERABILITY-ARCHITECTURE.md` | Reconcile contract versioning and independent implementation |
| Deployment and infrastructure | `UEP-DEPLOYMENT-AND-INFRASTRUCTURE-ARCHITECTURE.md` | Reconcile trust boundaries and topology |
| Threat model | `UEP-THREAT-MODEL-AND-SECURITY-RISK-REGISTER.md` | Map risks to controls and verification |
| Conformance | `UEP-CONFORMANCE-AND-VERIFICATION-SPECIFICATION.md` | Populate requirement-to-test evidence |
| Privacy | `UEP-PRIVACY-AND-DATA-PROTECTION-ARCHITECTURE.md` | Reconcile retention, deletion and data rights |
| Reliability | `UEP-RELIABILITY-AND-RESILIENCE-ARCHITECTURE.md` | Reconcile recovery, continuity and operational profiles |
| Safeguarding | `UEP-SAFEGUARDING-ARCHITECTURE.md` | Verify dedicated CST and handover requirements |
| Governance baseline | `UEP-OMNIED-ARCHITECTURE-GOVERNANCE-BASELINE.md` | Align with this closure register |

The listed filenames are expected references based on the current working inventory. Exact filenames, versions and authoritative status MUST be confirmed against the repository before this register is finalized.

## 6. UEP architecture decision inventory

The UEP Architecture Decision Register identifies UEP-ADR-001 through UEP-ADR-021. Their individual decision statuses remain controlled by the canonical register.

| ADR | Subject | Closure action |
|---|---|---|
| UEP-ADR-001 | Constitutional authority hierarchy | Verify consistency with Constitution |
| UEP-ADR-002 | Tenant and institutional ownership semantics | Verify record-owner and custodian distinctions |
| UEP-ADR-003 | Mandatory dedicated CST coverage | Verify exact mandatory room-level requirement |
| UEP-ADR-004 | Canonical command, event and query envelope | Verify response lifecycle and offline semantics |
| UEP-ADR-005 | Authorization policy evaluation and decision evidence | Reconcile with authorization architecture |
| UEP-ADR-006 | Event ordering, idempotency and conflict semantics | Verify domain-owned conflict rules |
| UEP-ADR-007 | Offline authorization grant format and freshness limits | Verify grant scope, validity and revocation |
| UEP-ADR-008 | Cryptographic key and device credential lifecycle | Complete source-level review and traceability |
| UEP-ADR-009 | Privacy classification and retention schedules | Reconcile data rights and disposition |
| UEP-ADR-010 | Cross-institution data exchange authority | Verify recipient obligations and ownership |
| UEP-ADR-011 | CST enrollment and health contract | Resolve terminal-equivalence interpretation |
| UEP-ADR-012 | Local runtime and edge deployment profile | Reconcile with offline and cryptographic contracts |
| UEP-ADR-013 | Integration contract versioning and conformance | Verify compatibility and migration semantics |
| UEP-ADR-014 | Extension sandbox and permission model | Verify least privilege and supply-chain controls |
| UEP-ADR-015 | Reliability SLO, RPO and RTO profiles | Verify recovery and workflow correctness |
| UEP-ADR-016 | Data portability and export format | Verify completeness and ownership preservation |
| UEP-ADR-017 | AI model governance and evaluation profile | Verify authority and human accountability |
| UEP-ADR-018 | Production deployment topology and trust boundaries | Verify privilege separation and tenant isolation |
| UEP-ADR-019 | Authorization revocation consistency and commit-time enforcement | Verify authority-scoped dependency revisions, revision authenticity and freshness, commit-time obligation enforcement, distributed consistency, offline event-time evidence and reconciliation behavior, and all 15 conformance scenarios |
| UEP-ADR-020 | Explicit resource scope and independently authorized principals | Verify explicit resource ownership, independent person/service principal authority, institutional and platform/system scope separation, evidence compatibility and scope-isolation conformance. Status: Proposed. |
| UEP-ADR-021 | Production trust boundaries and runtime assurance | Verify controlled production composition, independent provider assurance, persistence lifecycle ownership, readiness boundaries, fail-closed behavior, recovery assurance and adversarial conformance. Status: Proposed. |

All ADRs MUST retain their actual approval status.

The existence of an ADR file does not prove that its decision has been approved.

## 7. OmniEd domain catalogue reconciliation

### 7.1 Canonical domain identity

The current Domain Map defines thirteen canonical domain IDs:

- OM-D01 — Institutional Structure and Governance.
- OM-D02 — Learning and Curriculum.
- OM-D03 — Teaching and Delivery.
- OM-D04 — Assessment and Academic Records.
- OM-D05 — Collaboration and Projects.
- OM-D06 — Laboratories and Practical Learning.
- OM-D07 — Intelligence and Personalization.
- OM-D08 — Family Experience.
- OM-D09 — Communication and Community.
- OM-D10 — Institutional Operations and Safeguarding.
- OM-D11 — Finance and Institutional Commerce.
- OM-D12 — Educational Resources and Content.
- OM-D13 — Integration and Extension Ecosystem.

These IDs MUST remain stable unless formal product architecture governance approves a change.

### 7.2 Fourteen blueprint entries

The Master Domain and Architecture Blueprint describes fourteen logical product domains.

The existing reconciliation work maps those fourteen entries to thirteen canonical domains and cross-cutting capabilities.

The proposed mapping is:

| Blueprint responsibility | Canonical disposition |
|---|---|
| Identity and Institutions | OM-D01 for institutional product administration; foundational identity and tenancy remain UEP responsibilities |
| Learning and Curriculum | OM-D02 |
| Teaching | OM-D03 |
| Assessment and Academic Records | OM-D04 |
| Collaboration | OM-D05 |
| Laboratories and Practical Learning | OM-D06 |
| AI and Intelligence | OM-D07 |
| Family and Community | OM-D08 and OM-D09 according to ownership boundary |
| Institutional Operations | OM-D10 |
| Communication and Community | OM-D09 |
| Finance and Commerce | OM-D11 |
| Resources and Content | OM-D12 |
| Integration and Marketplace | OM-D13 |
| Security and Trust | Cross-cutting platform capability |

The mapping MUST be checked against the complete Blueprint and `OMNIED-DOMAIN-CATALOGUE-RECONCILIATION.md`.

The fourteen blueprint entries MUST NOT be interpreted as proof that a fourteenth canonical domain ID is required.

Security and Trust MUST NOT be assigned a new domain ID merely to make the counts equal.

### 7.3 Domain closure requirements

Every canonical domain MUST define:

- Purpose.
- Scope.
- Explicit exclusions.
- Authoritative record types.
- Record ownership.
- Commands.
- Events.
- Queries.
- Authorization responsibilities.
- Cross-domain dependencies.
- Offline behavior.
- Failure behavior.
- Privacy responsibilities.
- Conformance requirements.
- Operational ownership.

Cross-cutting platform capabilities MUST NOT become hidden authoritative owners of domain records.

## 8. OmniEd product architecture inventory

The following documents define major product capabilities. Their existence and repository status must be verified individually.

| Area | Proposed authoritative document | Closure action |
|---|---|---|
| Institutional governance | `OMNIED-INSTITUTIONAL-GOVERNANCE-AND-ORGANIZATION-ARCHITECTURE.md` | Verify authority and organizational boundaries |
| Global configuration | `OMNIED-GLOBAL-CONFIGURATION-JURISDICTION-AND-LOCALIZATION-ARCHITECTURE.md` | Verify configuration hierarchy and jurisdiction |
| Accessibility | `OMNIED-ACCESSIBILITY-AND-INCLUSIVE-DESIGN-ARCHITECTURE.md` | Verify accessibility and accommodations |
| International education | `OMNIED-MULTILINGUAL-AND-INTERNATIONAL-EDUCATION-ARCHITECTURE.md` | Verify localization and framework mapping |
| Notifications | `OMNIED-NOTIFICATION-AND-COMMUNICATION-ARCHITECTURE.md` | Verify notification and action lifecycle |
| Workflow and cases | `OMNIED-WORKFLOW-AND-CASE-MANAGEMENT-ARCHITECTURE.md` | Verify domain authority and indeterminate outcomes |
| Analytics | `OMNIED-REPORTING-ANALYTICS-AND-INSTITUTIONAL-INTELLIGENCE-ARCHITECTURE.md` | Verify source lineage and decision boundaries |
| Search | `OMNIED-SEARCH-AND-DISCOVERY-ARCHITECTURE.md` | Verify authorization-aware discovery |
| Security operations | `OMNIED-SECURITY-OPERATIONS-AND-INCIDENT-RESPONSE-ARCHITECTURE.md` | Verify incident authority and evidence |
| Extension ecosystem | `OMNIED-EXTENSION-MARKETPLACE-AND-PLATFORM-ECOSYSTEM-ARCHITECTURE.md` | Verify sandbox and permission controls |
| Data governance | `OMNIED-DATA-ARCHITECTURE-AND-INFORMATION-GOVERNANCE.md` | Verify domain ownership and data lifecycle |
| Learning and curriculum | `OMNIED-LEARNING-CURRICULUM-AND-INSTRUCTIONAL-DELIVERY-ARCHITECTURE.md` | Verify learning evidence and pedagogical flexibility |
| Safeguarding | `OMNIED-SAFEGUARDING-AND-LEARNER-PROTECTION-ARCHITECTURE.md` | Verify UEP safeguarding compliance |
| Assessment | `OMNIED-ASSESSMENT-ACADEMIC-RECORDS-EXAMINATIONS-AND-QUALIFICATIONS-ARCHITECTURE.md` | Verify academic authority and record integrity |
| Finance | `OMNIED-FINANCIAL-ARCHITECTURE.md` | Verify ledger and financial controls |
| APIs and integration | `OMNIED-API-AND-INTEGRATION-ARCHITECTURE.md` | Verify protocol and domain contracts |
| People and enrollment | `OMNIED-PEOPLE-ADMISSIONS-ENROLLMENT-AND-ATTENDANCE-ARCHITECTURE.md` | Verify identity and lifecycle separation |

This list is an architecture inventory, not proof that each proposed document exists in the repository.

## 9. Cross-cutting closure requirements

The following concerns MUST be represented in authoritative documents and linked through traceability.

### 9.1 Identity and authority

- Person is not account.
- Account is not institutional membership.
- Membership is not universal authority.
- Relationship is not automatic permission.
- Device identity is not human identity.
- Tenant is not institution.
- Hosting is not ownership.

### 9.2 Security

- Authentication and authorization remain distinct.
- Authorization is contextual.
- Service identities have explicit scope.
- Administrative privilege is separated from institutional authority.
- Cryptographic signatures do not establish authorization.
- Extensions have no ambient authority.
- Security changes remain auditable.

### 9.3 Privacy

- Purpose limitation.
- Data minimization.
- Classification.
- Retention and disposition.
- Legal holds.
- Data rights.
- Processor and recipient obligations.
- Backup and replica deletion propagation.
- AI processing governance.

### 9.4 Offline operation

- Explicit offline authorization.
- Bounded validity.
- Event provenance.
- Conflict preservation.
- Domain-owned conflict resolution.
- Safe failure behavior.
- Reconnection reconciliation.

### 9.5 Safeguarding

- Dedicated trusted CST for every in-scope room.
- Physical visible alert capability.
- Room binding.
- Enrollment and health monitoring.
- Persistent alerts.
- Authorized handover.
- Offline fallback.
- Escalation.
- Evidence preservation.
- No configuration-based weakening.

### 9.6 Lifecycle

- Receipt is not acceptance.
- Acceptance is not execution.
- Execution is not necessarily completion.
- Notification delivery is not acknowledgement.
- Acknowledgement is not safeguarding transfer.
- Payment confirmation is not settlement.
- Export is not ownership transfer.
- Correction is not silent historical mutation.

### 9.7 Global operation

- Explicit jurisdiction.
- Language and locale independence.
- Multiple calendars and time zones.
- Education framework flexibility.
- Accessible and inclusive design.
- Low-bandwidth and offline support.
- No country-specific fork of the universal protocol.

### 9.8 AI

- AI is not an authoritative institutional actor by default.
- Human accountability is preserved.
- AI output has provenance.
- AI cannot bypass authorization.
- High-impact decisions require approved governance and appropriate human control.
- Model changes trigger evaluation and impact review.

## 10. Mandatory reconciliation backlog

The following closure items are proposed. Their status must be verified before this register is finalized.

| ID | Reconciliation item | Acceptance condition |
|---|---|---|
| C-001 | CST equivalence | Alternative terminal designs cannot weaken dedicated per-room trusted terminal coverage |
| C-002 | Domain catalogue | Fourteen Blueprint entries mapped to thirteen canonical domains and cross-cutting capabilities |
| C-003 | Lifecycle semantics | Object-specific acceptance and completion meanings are consistent |
| C-004 | ADR dependencies | All ADR references resolve to existing, correctly scoped documents |
| C-005 | Constitutional traceability | Every constitutional invariant maps to an enforceable requirement |
| C-006 | Verification traceability | Every applicable MUST and MUST NOT has a verification method |
| C-007 | Document metadata | Identifiers, versions, statuses, owners and approval fields are consistent |
| C-008 | UEP and OmniEd separation | No product dependency becomes a protocol requirement |
| C-009 | Approval evidence | No ADR or specification is presented as approved without evidence |
| C-010 | Configuration authority | Lower-authority configuration cannot weaken mandatory rules |
| C-011 | Institutional ownership | Authoritative record ownership and custody are distinguished |
| C-012 | Cross-institution exchange | Recipient authority and obligations are explicit |
| C-013 | Offline authorization | Grant scope, validity, revocation and time uncertainty are defined |
| C-014 | Cryptographic lifecycle | Key and device lifecycle contracts are complete |
| C-015 | Privacy disposition | Deletion, backups, legal holds and processor propagation are addressed |
| C-016 | Recovery integrity | Restore and replay preserve business and audit integrity |
| C-017 | Financial consistency | Payment, settlement, allocation and ledger posting are distinct |
| C-018 | Academic integrity | Assessment, grades, decisions and qualifications remain distinct |
| C-019 | AI authority | AI permissions and human accountability are explicit |
| C-020 | Extension isolation | Extensions cannot acquire ambient or cross-tenant authority |
| C-021 | API compatibility | Contract versioning and semantic compatibility are verifiable |
| C-022 | Accessibility | Accessibility obligations have measurable verification |
| C-023 | Jurisdiction and localization | Localized display cannot alter canonical institutional truth |
| C-024 | Security operations | Incident response preserves authority and evidence |
| C-025 | Domain ownership | Every domain has explicit authoritative record boundaries |
| C-026 | Independent conformance | Independent vendors can verify implementation without OmniEd services |

## 11. Requirement traceability model

The proposed identifier families are:

- `UEP-REQ-*` — UEP normative requirements.
- `UEP-TEST-*` — UEP verification cases.
- `UEP-EVID-*` — UEP verification evidence.
- `OMN-REQ-*` — OmniEd product requirements.
- `OMN-TEST-*` — OmniEd verification cases.
- `OMN-EVID-*` — OmniEd verification evidence.

These identifiers remain proposed until formally adopted.

Each requirement record SHOULD include:

| Field | Description |
|---|---|
| Requirement ID | Stable identifier |
| Requirement text | Exact normative wording |
| Source document | Authoritative source |
| Source section | Exact location |
| Authority | Constitution, protocol, domain or product |
| Normative level | MUST, MUST NOT, SHOULD or MAY |
| Scope | Universal, profile, institution or product |
| Owner | Accountable domain or authority |
| Dependencies | Related requirements and decisions |
| Enforcement | Runtime, physical, governance or operational control |
| Test IDs | Verification references |
| Evidence | Required evidence |
| Status | Draft, reviewed, approved, implemented or verified |

A requirement MUST NOT be considered verified merely because its source document exists.

## 12. Mandatory negative verification suite

The closure process MUST ensure the following failure cases are covered.

| Test | Expected outcome |
|---|---|
| Forged tenant identifier | Denied |
| Unauthorized cross-institution access | Denied |
| Parent relationship without applicable authority | Denied |
| Teacher's former membership used after revocation | Denied |
| Tenant administrator requests unrestricted learner data | Denied |
| Valid signature from unauthorized actor | Denied |
| Revoked offline grant | Rejected or quarantined according to contract |
| Same event ID with different content | Integrity conflict |
| Late offline event | Reconciled without silent overwrite |
| AI requests unauthorized tool action | Denied |
| Extension attempts network escape | Blocked |
| In-scope room has no enrolled CST | Conformance failure |
| CST physical indicator failure | Fault detected and fallback activated |
| Acknowledgement presented as completed handover | Rejected |
| Deleted information reappears after backup restore | Disposition control failure |
| Unauthorized recipient requests export | Denied |
| Infrastructure administrator bypasses policy | Denied and audited |
| Configuration attempts to weaken safeguarding | Rejected |
| Unbalanced financial ledger posting | Rejected |
| Duplicate payment settlement | Idempotent handling and reconciliation |
| AI-generated academic result presented as approved | Rejected |
| Unauthorized extension update adds permissions | Blocked pending authorized review |

## 13. Closure severity

Closure findings MUST be classified.

### Critical blocker

Examples:

- Constitutional contradiction.
- Missing mandatory CST coverage.
- Cross-tenant data exposure.
- Unauthorized institutional authority.
- Unverifiable financial integrity.
- Uncontrolled exposure of sensitive learner information.

A critical blocker prevents approval of the affected architecture scope.

### Major blocker

Examples:

- Missing authoritative record owner.
- Unresolved authorization semantics.
- Missing offline grant lifecycle.
- Undefined migration integrity.
- Unverified cross-domain authority.

A major blocker normally prevents approval until resolved or formally handled by the appropriate governance authority.

### Moderate issue

Examples:

- Incomplete dependency documentation.
- Missing non-critical verification cases.
- Ambiguous error handling.
- Incomplete operational evidence.

Moderate issues require an owner and resolution plan.

### Minor issue

Examples:

- Editorial inconsistencies.
- Non-substantive formatting.
- Documentation clarity improvements.

Minor issues MUST NOT distract from unresolved critical architecture requirements.

## 14. Architecture closure acceptance criteria

The architecture may be declared technically ready for governance approval only when:

1. The authoritative document inventory has been verified.
2. Duplicate documents and conflicting versions are identified.
3. The Constitution is consistent with foundational specifications.
4. All UEP ADRs have accurate decision statuses.
5. The thirteen-domain catalogue is reconciled with the fourteen Blueprint entries.
6. All domain boundaries and record owners are explicit.
7. UEP and OmniEd remain independent architectural layers.
8. Mandatory safeguarding requirements are consistently represented.
9. Offline authorization and event reconciliation are defined.
10. Privacy and retention controls cover the data lifecycle.
11. Cryptographic trust and authorization remain separate.
12. API and interoperability contracts support independent implementations.
13. Financial and academic records have explicit domain authority.
14. AI and extensions remain within governed authority.
15. Constitutional invariants have enforcement mechanisms.
16. Normative requirements are traceable to verification cases.
17. Mandatory negative tests are defined.
18. Critical and major contradictions are resolved.
19. Governance decisions requiring formal approval are clearly listed.
20. All document statuses accurately reflect their actual repository and approval state.

Technical readiness MUST NOT be represented as formal governance approval.

## 15. Implementation readiness

Architecture closure does not require every future product feature to be implemented.

Before implementation begins for a specific capability, its applicable contracts MUST be sufficiently defined to establish:

- Authoritative domain owner.
- Data ownership.
- Identity and authorization requirements.
- Commands and events.
- Lifecycle and error semantics.
- Offline behavior where applicable.
- Security and privacy controls.
- Acceptance criteria.
- Verification requirements.

A capability with unresolved critical authority or safety questions MUST NOT proceed into production implementation.

Implementation may proceed in controlled stages where dependencies and risk permit.

## 16. Deferred decisions

Every deferred decision MUST record:

- Decision identifier.
- Description.
- Reason for deferral.
- Affected architecture.
- Risk of proceeding without it.
- Responsible owner.
- Required decision authority.
- Target review milestone.
- Interim restrictions.

A deferred decision MUST NOT be silently interpreted as permission.

## 17. Final closure report

The final architecture closure report SHOULD summarize:

- Total authoritative documents.
- Existing documents reconciled.
- New documents accepted into the repository.
- Documents awaiting review.
- ADRs approved and still open.
- Constitutional invariants traced.
- Requirements mapped to tests.
- Critical findings.
- Major findings.
- Deferred decisions.
- Governance approvals required.
- Implementation readiness by domain.
- Independent conformance readiness.

Counts MUST be calculated from the verified repository inventory, not estimated from conversation history.

## 18. Governance and approval

This register is proposed for architecture review.

Approval requires:

- UEP architecture governance.
- UEP constitutional governance where constitutional matters are affected.
- Security and privacy review where relevant.
- Safeguarding review where relevant.
- OmniEd product architecture governance for product-domain matters.

Approval of this register does not automatically approve every document it lists.

## 19. Final architectural rule

**Architecture is closed only when its authoritative documents, decisions, ownership boundaries, normative requirements, enforcement mechanisms and verification evidence are traceable and internally consistent.**

A large collection of documents is not proof of a complete architecture.

A complete architecture is a coherent, enforceable and independently verifiable set of contracts, decisions and responsibilities.
