
# UEP and OmniEd Architecture Governance Baseline

**Document ID:** UEP-OMNIED-GOVERNANCE-001
**Version:** 0.2.0
**Status:** Proposed — pending architecture review and approval
**Architecture phase:** Architecture governance and specification reconciliation
**Scope:** Universal Education Protocol (UEP) and OmniEd
**Authority:** Subordinate to the approved UEP Constitution and applicable law
**Supersedes:** Version 0.1.0
**Revision date:** 2026-11-16

---

## 1. Purpose

This document establishes a common governance framework for the UEP and OmniEd architecture.

It defines:

- Canonical architecture decision identifier namespaces.
- Document authority and precedence.
- Specification lifecycle and versioning.
- Product domain ownership principles.
- The proposed canonical OmniEd business-domain catalogue.
- Cross-cutting platform capabilities.
- Reconciliation between the Domain Map and Master Blueprint.
- Architecture traceability requirements.
- Reconciliation of existing decision references.
- Governance responsibilities and approval requirements.
- The architecture reconciliation backlog.

This document is a governance control specification. It does not replace the UEP Constitution, detailed UEP specifications, or OmniEd domain specifications.

Its purpose is to ensure that those documents describe one coherent architecture rather than independent collections of requirements.

This document is itself proposed. Its publication does not constitute approval of the decisions or requirements it identifies as proposed.

## 2. Foundational architectural separation

### 2.1 Universal Education Protocol

UEP is a technology-independent protocol and specification framework.

It defines the foundational contracts through which independently developed educational systems can establish identity, authority, ownership, exchange, synchronization, evidence, interoperability and conformance.

UEP must remain independently implementable. An organization must not need OmniEd source code to implement or conform to UEP.

UEP must remain independent of any particular:

- Programming language.
- Database or storage engine.
- Cloud provider.
- Operating system.
- Device platform.
- Network technology.
- User interface.
- AI model.
- Institutional organizational structure.
- OmniEd implementation.

### 2.2 OmniEd

OmniEd is an educational operating platform built on UEP.

It owns product experiences, educational workflows, domain-specific records, product capabilities and reference implementations.

OmniEd may define product-specific requirements, but it must not silently redefine foundational UEP semantics.

### 2.3 Separation rule

A product feature does not become a protocol primitive merely because OmniEd implements it.

A protocol contract does not become optional merely because an OmniEd application does not expose it directly.

Every architecture requirement must identify whether it belongs to:

1. UEP foundational protocol.
2. UEP normative domain specification.
3. OmniEd product architecture.
4. OmniEd domain specification.
5. Institutional configuration or policy.
6. Implementation-specific deployment or operational design.

### 2.4 Foundational UEP responsibilities

The UEP architecture establishes reusable foundational semantics for:

- Identity.
- Relationship.
- Space.
- Event.
- Ledger.
- Policy.
- Tenancy and institutional ownership.
- Authentication and authorization contracts.
- Audit and provenance.
- Versioning and compatibility.
- Offline operation and synchronization.
- Conflict detection and resolution.
- Cryptographic integrity.
- Integration and interoperability.
- Conformance and verification.

An OmniEd implementation may provide user experiences and operational workflows for these capabilities. It must not create competing canonical protocol authority.

## 3. Document authority and precedence

### 3.1 Authority hierarchy

Subject to applicable law and the lawful authority of the relevant institution, the architecture uses this precedence:

1. Applicable law and regulation.
2. UEP Constitution.
3. Applicable normative UEP specifications.
4. Approved OmniEd product and domain architecture.
5. Approved institutional policies within their lawful scope.
6. Application configuration and individual preferences.

An institutional policy may impose stricter requirements where lawful. It cannot authorize conduct prohibited by applicable law or weaken a mandatory UEP requirement that governs the relevant implementation.

### 3.2 Conflict rules

A lower-authority document MUST NOT weaken or contradict a higher-authority mandatory requirement.

When two specifications conflict:

- The conflict MUST be recorded.
- The affected requirements MUST be identified.
- The relevant owners MUST be notified.
- An authorized decision MUST resolve the conflict.
- Implementations MUST NOT turn unresolved ambiguity into permission.
- The resolution MUST preserve traceability to the previous requirement.

A later document does not automatically supersede an earlier document merely because its version number is higher.

### 3.3 Normative language

Normative language must be interpreted consistently:

- MUST / MUST NOT: mandatory requirement.
- SHOULD / SHOULD NOT: recommended requirement; deviations require documented justification.
- MAY: permitted option when applicable requirements are satisfied.

A document cannot change the meaning of these terms locally without explicitly declaring and justifying a different terminology system.

### 3.4 Approval and authority

A document's existence, completeness, version or status does not establish approval.

Approval requires:

- An identified approving authority.
- Evidence that the authority is permitted to approve the relevant scope.
- An approval decision.
- A recorded approval date.
- The approved version and scope.
- Any conditions or limitations.
- Traceability to applicable decisions and requirements.

A proposed specification may contain mandatory requirements intended for a future conforming implementation. Its Proposed status must nevertheless remain visible. Such requirements must not be represented as formally approved governance merely because they use MUST language.

## 4. Canonical architecture decision identifiers

### 4.1 Required namespaces

Architecture decisions MUST use globally unambiguous identifiers.

| Namespace | Scope |
|---|---|
| UEP-ADR-NNN | UEP protocol-wide architectural decisions |
| OMN-ADR-NNN | OmniEd product and domain architectural decisions |
| BASE-NNN | Established architectural positions that are not themselves formal ADRs |

An identifier MUST NOT be reused for a different decision, including after a decision is rejected, withdrawn or superseded.

### 4.2 Decision status

Every formal decision MUST have exactly one recorded lifecycle status:

- Proposed
- Accepted
- Rejected
- Deprecated
- Superseded
- Withdrawn

A Proposed decision is not binding architecture.

An Accepted decision requires an authorized approver, recorded decision date, rationale and verification implications.

A decision that has been superseded MUST remain available for historical traceability.

The status of a decision must not be inferred from:

- Its identifier.
- Its presence in a specification.
- Its inclusion in a decision catalogue.
- Its implementation.
- A document's version number.
- Informal agreement or discussion.

### 4.3 Legacy identifier rule

Unqualified references such as ADR-001, ADR-002 and ADR-003 are legacy references.

They MUST NOT be treated as globally unique identifiers.

Each legacy reference must be resolved using:

- Its source document.
- Its decision title or subject.
- Its decision context.
- Its status and approval evidence.

After reconciliation, references must use their qualified canonical identifiers.

No existing decision may be renumbered solely to make a sequence appear continuous.

The original reference must remain available in the crosswalk for historical traceability.

### 4.4 Provisional UEP decision crosswalk

The following crosswalk is a proposed identifier reconciliation. It does not assert that every decision is approved.

| Canonical identifier | Decision meaning | Existing reference or source |
|---|---|---|
| UEP-ADR-001 | UEP authority hierarchy | Constitution ADR-001 |
| UEP-ADR-002 | Tenant and institutional ownership semantics | Safeguarding ADR-002; Register ADR-002 |
| UEP-ADR-003 | Mandatory dedicated Classroom Safeguarding Terminal coverage | Safeguarding ADR-003 |
| UEP-ADR-004 | Canonical command, event and query envelope | Register ADR-001 |
| UEP-ADR-005 | Authorization policy evaluation and decision evidence | Register ADR-003 |
| UEP-ADR-006 | Event ordering, idempotency and conflict semantics | Register ADR-004 |
| UEP-ADR-007 | Offline authorization grant and freshness limits | Register ADR-005 |
| UEP-ADR-008 | Cryptographic key and device credential lifecycle | Register ADR-006 |
| UEP-ADR-009 | Privacy classification and retention schedules | Register ADR-007 |
| UEP-ADR-010 | Cross-institution data exchange authority | Register ADR-008 |
| UEP-ADR-011 | CST enrollment and health implementation contract | Register ADR-009 |
| UEP-ADR-012 | Local runtime and edge deployment profile | Register ADR-010 |
| UEP-ADR-013 | Integration versioning and conformance | Register ADR-011 |
| UEP-ADR-014 | Extension sandbox and permission model | Register ADR-012 |
| UEP-ADR-015 | Reliability, SLO, RPO and RTO profiles | Register ADR-013 |
| UEP-ADR-016 | Data portability and export format | Register ADR-014 |
| UEP-ADR-017 | AI model governance and evaluation profile | Register ADR-015 |
| UEP-ADR-018 | Production deployment topology | Register ADR-016 |

This crosswalk requires verification against the complete source documents and decision evidence.

In particular:

- Constitution ADR-001 concerns authority hierarchy.
- The existing UEP decision register ADR-001 concerns the command, event and query envelope.
- Safeguarding ADR-002 and decision-register ADR-002 address the same tenant and institutional ownership subject.
- Safeguarding ADR-003 establishes mandatory dedicated CST coverage.
- Decision-register ADR-003 concerns authorization policy evaluation.

These source references MUST NOT be interpreted as identical decisions merely because their numeric suffixes match.

The register's existing decision subjects and lifecycle statuses must be preserved during migration.

An identifier migration MUST NOT change an Open decision into an Accepted decision.

### 4.5 OmniEd decision identifiers

The Master Blueprint's OMN-ADR-001 through OMN-ADR-020 are provisional OmniEd tracking identifiers.

They MUST remain separate from the UEP decision namespace.

They must not be represented as approved merely because they appear in the Master Blueprint.

Their subjects and intended outcomes must be retained during reconciliation:

1. Domain ownership.
2. Canonical learning model.
3. Curriculum graph.
4. Assessment authority.
5. Mastery model.
6. Collaboration model.
7. AI authority.
8. Authorization.
9. Institutional authority.
10. Safeguarding.
11. Classroom Safeguarding Terminal.
12. Finance.
13. Marketplace.
14. Content licensing.
15. Offline synchronization.
16. Global configuration.
17. Data classification.
18. Integration.
19. Runtime architecture.
20. Reliability.

Each OmniEd decision must identify its related UEP contracts where applicable.

The provisional tracking identifiers must be reconciled against the actual decision records before any is marked Accepted.

## 5. Architecture document classification

Every normative architecture document MUST declare:

- Document ID.
- Title.
- Version.
- Status.
- Scope.
- Authority level.
- Document owner.
- Approver or approving authority.
- Creation or revision date.
- Related documents.
- Supersedes or superseded-by references, where applicable.

### 5.1 Document lifecycle

The architecture document lifecycle is:

1. Draft — under active development.
2. Proposed — submitted for architecture review.
3. Reviewed — review evidence recorded; approval may still be pending.
4. Approved — formally authorized for its stated scope.
5. Deprecated — no longer recommended for new adoption.
6. Superseded — replaced by an identified successor.
7. Withdrawn — removed from the active specification set through an authorized decision.

A document's status must not be inferred from its filename, version number, completeness or presence in the repository.

### 5.2 Versioning

Use semantic document versions:

- MAJOR: incompatible changes to normative contracts, authority or required behavior.
- MINOR: backward-compatible additions or material clarifications.
- PATCH: editorial corrections that do not change normative meaning.

A change to mandatory behavior must not be classified as editorial.

Every approved revision must record its change rationale and affected dependencies.

### 5.3 Historical documents

Historical backups may be retained for traceability.

A historical backup MUST:

- Be clearly identified as non-authoritative.
- Preserve its original content.
- Identify the authoritative successor, where known.
- Not be included as an active normative specification.
- Not silently replace the current document.

### 5.4 Metadata normalization

The architecture repository should converge on one consistent metadata vocabulary.

The repository audit has identified differences in:

- Document ID presence.
- Status field naming.
- Lifecycle status values.
- Revision-date presence.
- Authority declarations.

These differences must be normalized through controlled document revisions.

An existing document must not be assigned an invented approval authority or approval date to satisfy metadata consistency.

## 6. OmniEd product domain governance

### 6.1 Canonical domain catalogue proposal

The OmniEd Domain Map v0.3.0 defines thirteen business domains.

For governance reconciliation, these thirteen domains are the proposed canonical business-domain catalogue.

The Master Blueprint's fourteen logical domains are not adopted as a competing business-domain numbering system.

The catalogue below preserves the Domain Map's existing identifiers and names.

| ID | Canonical domain | Primary ownership |
|---|---|---|
| OM-D01 | Institutional Structure and Governance | Education-specific institutional structures, academic governance and approved institutional configuration |
| OM-D02 | Learning and Curriculum | Curriculum structures, objectives, competencies and learning pathways |
| OM-D03 | Teaching and Delivery | Instructional preparation, teaching materials, teaching coordination and delivery workflows |
| OM-D04 | Assessment and Academic Records | Assessment definitions, attempts, evaluation and authoritative academic outcomes |
| OM-D05 | Collaboration and Projects | Collaborative workspaces, group activity, projects and contribution evidence |
| OM-D06 | Laboratories and Practical Learning | Practical activities, experiments and simulation workflows |
| OM-D07 | Intelligence and Personalization | AI application workflows, recommendations and derived intelligence artifacts |
| OM-D08 | Family Experience | Family-facing experiences, authorized engagement and family-specific workflow records |
| OM-D09 | Communication and Community | Messages, announcements, discussions, notifications and communication history |
| OM-D10 | Institutional Operations and Safeguarding | Operational execution, attendance, enrollment workflows, safeguarding workflows and operational accountability |
| OM-D11 | Finance and Institutional Commerce | Billing, accounting, payment workflows and reconciliation |
| OM-D12 | Educational Resources and Content | Resource catalogues, content distribution and licensing records |
| OM-D13 | Integration and Extension Ecosystem | Integration catalogue, extension lifecycle and marketplace workflows |

This catalogue is a governance proposal pending formal architecture approval.

It does not itself authorize changes to existing Domain Map identifiers, requirements or authoritative records.

### 6.2 Domain Map authority and identifier preservation

The current Domain Map is the source of the thirteen existing business-domain identifiers and their established responsibility boundaries.

The Master Blueprint provides broader product capability and architecture context.

During reconciliation:

- Existing OM-D01 through OM-D13 identifiers MUST be preserved.
- An identifier MUST NOT be reassigned to a different business responsibility.
- A domain MUST NOT silently absorb another domain's authoritative records.
- A proposed split or merger requires an explicit architecture decision.
- A change in domain numbering requires documented migration and traceability.
- Historical references must remain resolvable.

The Master Blueprint's fourteen-domain catalogue is a logical capability organization, not authority to silently renumber the Domain Map.

### 6.3 Master Blueprint to Domain Map reconciliation

The following table records the proposed mapping.

| Master Blueprint domain | Domain Map destination | Reconciliation |
|---|---|---|
| 1. Identity and Institutions | UEP foundations and OM-D01 | Canonical identity, tenancy, membership and relationship semantics remain UEP responsibilities. Education-specific institutional structures and governance belong to OM-D01. |
| 2. Learning and Curriculum | OM-D02 | Direct responsibility alignment. |
| 3. Teaching | OM-D03 | Direct responsibility alignment. |
| 4. Assessment and Academic Records | OM-D04 | Direct responsibility alignment. |
| 5. Collaboration | OM-D05 | Direct responsibility alignment, including project workflows. |
| 6. Laboratories and Practical Learning | OM-D06 | Direct responsibility alignment. |
| 7. AI and Intelligence | OM-D07 | Product intelligence and personalization workflows; AI does not become foundational UEP authority. |
| 8. Family and Community | OM-D08 and OM-D09 | Family-facing experiences remain separate from communication and community responsibilities. |
| 9. Institutional Operations | OM-D10 | Operational execution and operational records. |
| 10. Safeguarding | OM-D10 | Distinct, high-accountability safeguarding responsibility within OM-D10, governed by mandatory UEP safeguarding contracts. |
| 11. Finance and Commerce | OM-D11 | Direct responsibility alignment. |
| 12. Resources and Content | OM-D12 | Direct responsibility alignment. |
| 13. Integration and Marketplace | OM-D13 | Direct responsibility alignment. |
| 14. Security and Trust | Cross-cutting platform assurance | Not an independent business-record-owning domain. |

This mapping preserves existing Domain Map boundaries rather than forcing the thirteen-domain catalogue to adopt the Master Blueprint's provisional numbering.

### 6.4 OM-D01 — Institutional Structure and Governance

OM-D01 owns education-specific institutional structures and governance configuration.

Its responsibilities include:

- Educational institution profiles and institutional configuration.
- Campuses and institutional locations.
- Academic departments.
- Educational programs.
- Organizational academic structures.
- Academic organizational hierarchy.
- Institutional academic calendars and calendar configuration.
- Institutional academic policies and settings.
- Multi-campus academic organization.
- Curriculum adoption and institutional curriculum approval.
- Academic grading scheme configuration.
- Institution-specific academic operating rules.
- Approved institutional configuration history.
- Governance approval and effective-date records for institutional academic configuration.

OM-D01 does not independently own:

- Global person identity.
- Authentication credentials.
- Universal tenant membership.
- Protocol-level institutional relationships.
- Universal authorization policy evaluation.
- Day-to-day execution of operational workflows.
- Official individual academic results.
- Detailed curriculum definitions owned by OM-D02.

Canonical identity, tenancy, membership, relationship and authorization foundations remain governed by UEP contracts.

OM-D01 defines and maintains approved institutional structures and configuration.

OM-D10 executes operational workflows within those structures.

Operational activity MUST NOT silently modify approved institutional governance.

Approval, adoption, publication and operational activation are distinct lifecycle events.

### 6.5 OM-D08 and OM-D09 boundary

OM-D08 owns family-facing experiences, authorized family engagement and family-specific workflow records.

OM-D09 owns communication delivery, communication history, community interactions and communication-specific records.

A family-facing interaction may initiate or display a communication workflow, but it does not transfer ownership of the underlying communication record.

Family relationships do not automatically grant access to every learner record or authorize every action.

Communication delivery and acknowledgment do not establish completion of an underlying academic, financial or safeguarding action.

Consent interactions and family preferences must remain purpose-specific and subject to applicable UEP and institutional authority.

### 6.6 OM-D10 — Institutional Operations and Safeguarding

OM-D10 owns education-specific operational and safeguarding workflows.

Its responsibilities include:

- Admissions workflow execution.
- Enrollment operations.
- Student administration.
- Staff administration.
- Class and cohort operations.
- Timetable execution.
- Attendance operations.
- Facilities coordination.
- Transport coordination.
- Resource allocation.
- Maintenance workflows.
- Operational incidents.
- Safeguarding workflows.
- Responsibility assignment and acceptance workflows.
- Pickup and release processes.
- Escalation and incident management.
- Classroom Safeguarding Terminal coordination.
- Operational continuity and outage workflows.
- Operational reporting.
- Institutional service coordination.

OM-D10 owns operational and safeguarding workflow records within their designated authority.

UEP remains authoritative for canonical person identity, tenancy, institutional relationship semantics and foundational authorization, event and audit contracts.

Enrollment workflow completion is not itself proof that the corresponding canonical UEP institutional relationship has been established.

The operational and safeguarding responsibilities remain distinct within OM-D10. Safeguarding MUST NOT be treated as an ordinary notification or administrative subfeature.

OM-D10 must conform to mandatory UEP safeguarding and authorization requirements.

The dedicated Classroom Safeguarding Terminal requirements remain mandatory wherever applicable:

- Every classroom and supervised activity room in which students are present MUST have its own dedicated, trusted Classroom Safeguarding Terminal.
- Temporary rooms used for supervised student activity are not exempt.
- A general-purpose staff phone is not a substitute.
- Terminal identity, enrollment, institutional context and room binding must be controlled.
- Required notifications must use specified screen and physical visible indicator capabilities.
- Color alone must not be the only indication of terminal state.
- Required alerts must remain persistent until the authorized workflow permits resolution.
- Acknowledgment or dismissal must not be interpreted as authorization, physical handover or completed responsibility transfer.
- Terminal outage or failure must trigger approved fallback, accountability, recording, escalation and restoration procedures.
- Restoration must include reconciliation of relevant offline and outage evidence.

A terminal is a trusted operational device within a defined scope. It is not an independent authority to make human safeguarding decisions.

### 6.7 Security and Trust classification

The Master Blueprint describes Security and Trust as a fourteenth logical domain.

This governance baseline proposes classifying Security and Trust as a cross-cutting platform assurance capability rather than an independent business domain.

Its responsibilities include:

- Security architecture governance.
- Threat modelling.
- Security risk management.
- Authentication security.
- Credential protection.
- Session security.
- Device trust.
- Tenant isolation assurance.
- Authorization assurance.
- Data protection.
- Encryption and key-management governance.
- Application and API security.
- Infrastructure security.
- Dependency and supply-chain security.
- Vulnerability management.
- Security monitoring and threat detection.
- Security incident response.
- Security audit.
- Privacy engineering coordination.
- AI security.
- Extension security.
- Security testing and assurance.
- Backup and recovery assurance.
- Security policy governance.

The classification preserves three separate responsibilities:

1. UEP defines shared protocol-level security, identity, authorization, privacy, audit and integrity contracts.
2. Security assurance establishes and evaluates platform-wide security standards and processes.
3. Each OmniEd business domain remains accountable for its own records, business rules, authorization enforcement and domain-specific risk.

Security and Trust MUST NOT become the owner of every domain's business decisions or authoritative records.

It does not independently determine academic grades, safeguarding responsibility, payment approval or institutional policy.

A dedicated security team, service, implementation or organizational owner MAY exist without creating an additional business domain.

No OM-D14 is created by this proposal.

### 6.8 Domain ownership requirements

Every domain MUST define:

- Purpose and scope.
- Authoritative record categories.
- Record owner.
- Data custodian and processor relationships.
- Authorized producers and consumers.
- Public and internal interfaces.
- Lifecycle and correction semantics.
- Dependencies.
- Prohibited responsibility overlap.
- Security and privacy requirements.
- Failure and recovery behavior.
- Acceptance criteria and verification evidence.

A domain MUST NOT silently assume ownership of another domain's authoritative records.

A read model, cache, search index, analytics projection or user interface does not become the authoritative record owner merely because it stores or displays a representation.

## 7. Cross-cutting platform capabilities

The following capabilities operate across domains and must not be confused with independent business domains:

1. Identity and tenancy foundations.
2. Authentication and authorization.
3. Security and trust assurance.
4. Privacy and data protection.
5. Event and audit infrastructure.
6. Provenance and evidence integrity.
7. Offline runtime and synchronization.
8. Reliability and resilience.
9. Interoperability and integration contracts.
10. Versioning and conformance.
11. Observability and operational assurance.
12. Accessibility and localization.
13. Global configuration.
14. Safeguarding assurance.
15. Device identity and trust.
16. Cryptographic integrity and key management.

A cross-cutting capability may have a dedicated implementation, service or operational owner.

That does not grant it ownership of every domain's business decisions or authoritative records.

### 7.1 Shared capability accountability

Every cross-cutting capability must identify:

- Its normative source or specification.
- Its accountable governance owner.
- Its consuming domains.
- Its interfaces and contracts.
- Its operational responsibilities.
- Its security and privacy implications.
- Its failure and recovery behavior.
- Its conformance and verification requirements.

A domain cannot opt out of an applicable mandatory cross-cutting contract because the capability is implemented elsewhere.

### 7.2 Communication lifecycle boundary

Communication is an OmniEd business responsibility owned by OM-D09.

The architecture must distinguish:

- Created.
- Queued.
- Sent.
- Delivered.
- Acknowledged.
- Action completed.

A delivered notification does not prove that a recipient understood or completed the requested action.

A message may provide evidence that communication occurred, but it does not automatically establish that the underlying business action was completed.

Communication must not independently authorize financial, academic or safeguarding decisions.

Communication preferences govern communication behavior within their authorized scope. They do not override mandatory legal, institutional, safeguarding or UEP policy requirements.

## 8. UEP and OmniEd specification boundaries

### 8.1 UEP specifications

UEP specifications define reusable, technology-independent contracts.

They must define the semantics that independent implementations need to interoperate safely.

### 8.2 OmniEd specifications

OmniEd specifications define product-level behavior and domain ownership while referencing applicable UEP contracts.

They may introduce product-specific capabilities, but cannot weaken applicable UEP requirements.

### 8.3 Implementation specifications

Implementation specifications define technology choices, deployment topology, databases, queues, device platforms and operational procedures.

They must not redefine protocol semantics through implementation convenience.

### 8.4 Independent implementation

A conforming UEP implementation must not require OmniEd-specific software, source code, services or proprietary data structures.

OmniEd may provide a reference implementation and product-specific extensions, but those extensions must not become prerequisites for independent UEP conformance.

## 9. Traceability requirements

Every material requirement must be traceable through the following chain:

Requirement → Authority → Owning specification → Domain or protocol owner → Interface or contract → Verification method → Evidence.

Every material architecture decision must link to:

- The problem or requirement that caused it.
- Affected documents.
- Affected domains.
- Security, privacy and safeguarding implications.
- Implementation consequences.
- Verification evidence.
- Approval and lifecycle status.

### 9.1 Requirement identifiers

Existing requirement identifiers must be preserved unless an authorized migration explicitly establishes replacements.

Identifiers must be unique within their declared namespace.

A requirement must not be deleted merely because it is inconvenient to implement. It must be revised, superseded or withdrawn through documented governance.

### 9.2 Dependency matrix

The architecture repository must maintain a document dependency matrix identifying:

- Documents that define foundational contracts.
- Documents that consume those contracts.
- Documents that depend on other specifications.
- Decisions that remain unresolved.
- Conflicts and supersession relationships.
- Verification artifacts required for conformance.

### 9.3 Ownership traceability

Every authoritative record category must identify:

- The domain or protocol that owns it.
- The institution accountable for it, where applicable.
- The system or organization acting as custodian or processor.
- The authorized actors and access conditions.
- The authoritative lifecycle and correction semantics.
- The audit and provenance requirements.

A tenant, institution, custodian, processor, participant and authorized actor are distinct concepts. Their responsibilities must not be collapsed into one ownership field.

## 10. Architecture governance responsibilities

### 10.1 Protocol governance

Protocol governance is responsible for UEP-wide consistency, compatibility, decision control, conformance and changes to foundational contracts.

### 10.2 Domain ownership

Each domain owner is responsible for the accuracy, completeness and lifecycle of the domain's authoritative records and interfaces.

### 10.3 Security and privacy review

Security and privacy reviews must be included when decisions affect trust boundaries, sensitive data, authorization, retention, cryptographic controls, external integrations or operational risk.

### 10.4 Safeguarding review

Safeguarding review is mandatory for decisions that affect student safety, responsibility transfer, pickup authority, incidents, supervised activity, classroom coverage or safeguarding evidence.

### 10.5 Approval

A reviewer is not automatically an approver.

A technical owner cannot approve changes outside their delegated authority.

An architecture decision must not be marked Accepted until the approval authority and evidence are recorded.

### 10.6 Change governance

A material architecture change must identify:

- The existing requirement or decision being changed.
- The reason for the change.
- The affected domains and specifications.
- Compatibility and migration implications.
- Security, privacy and safeguarding impact.
- Required verification.
- Approval authority.
- Supersession or withdrawal treatment.

Changes to foundational UEP contracts require UEP governance.

Changes to OmniEd business-domain boundaries require OmniEd architecture governance and must remain consistent with UEP.

### 10.7 Governance establishment and authority boundary

The UEP Architecture Review, Approval and Release Governance
Charter defines the proposed governance structure, responsibilities,
appointment process, decision procedures, review controls,
appeals and founding transition model.

The charter remains proposed until formally adopted through an
authorized founding or established governance process. Its
publication does not establish the bodies, appointments,
delegations or approval powers described within it.

The governance baseline MUST distinguish:

- Proposed governance structure.
- Formally established governance authority.
- Temporary founding stewardship with documented limits.
- Technical review and recommendation.
- Formal approval within an established mandate.
- Implementation acceptance and conformance verification.

Changes to foundational UEP contracts require approval by an
authorized UEP protocol governance body acting within its
documented mandate. Until such authority is formally established,
proposed changes MUST remain proposed and MUST NOT be represented
as approved UEP protocol decisions.

Existing specifications, ADRs and architecture decisions retain
their actual recorded status. This baseline, the governance charter,
a completed implementation or a passing test MUST NOT be treated
as retrospective approval.

UEP protocol governance and OmniEd product or architecture
governance MUST remain separate. OmniEd governance may approve
product architecture within its mandate but MUST NOT amend UEP
constitutional requirements or independently approve changes to
foundational UEP protocol contracts.

Institutional authorities retain decisions assigned to institutions
under the applicable UEP contracts. UEP protocol governance MUST
NOT acquire institutional decision-making authority merely because
an institutional workflow is implemented through a UEP-based
product.

Every formal approval MUST identify the approving body, its
documented mandate, the applicable decision procedure, the
approved scope and version, and the retained approval evidence.

The controlling references are:

- UEP Constitution, Section 16.6.
- UEP Architecture Review, Approval and Release Governance Charter.
- UEP and OmniEd separation-of-authority specification.

These references establish a required alignment. They do not
constitute approval of the proposed charter or establish a
governance body that has not yet been formally constituted.

## 11. Mandatory reconciliation backlog

The following work is required before the architecture is treated as a coherent implementation baseline.

| ID | Work item | Required outcome | Priority |
|---|---|---|---|
| GOV-001 | ADR namespace reconciliation | No ambiguous unqualified ADR references; canonical crosswalk verified | Critical |
| GOV-002 | OmniEd domain catalogue reconciliation | Thirteen-domain catalogue and explicit Master Blueprint mapping reviewed and approved | Critical |
| GOV-003 | Document metadata baseline | All normative documents have consistent identity, version, status and authority metadata | High |
| GOV-004 | Historical document classification | Backups and superseded documents clearly marked non-authoritative | High |
| GOV-005 | Authority and dependency matrix | Document precedence and dependencies are explicit | Critical |
| GOV-006 | Requirement traceability | Material requirements map to owners, contracts and verification evidence | High |
| GOV-007 | Contradiction review | Cross-document conflicts are identified and dispositioned | Critical |
| GOV-008 | Approval and decision evidence | Accepted decisions have authorized approval and complete records | High |
| GOV-009 | Conformance alignment | Architecture requirements map to conformance profiles and tests | High |
| GOV-010 | Change control | Versioning, compatibility and supersession are consistently governed | High |
| GOV-011 | Domain ownership verification | All thirteen domains have verified authoritative record boundaries | Critical |
| GOV-012 | Cross-cutting capability ownership | Shared capabilities have accountable owners and explicit consuming-domain contracts | High |
| GOV-013 | Security and Trust classification | Cross-cutting assurance classification is reviewed and formally decided | High |
| GOV-014 | Master Blueprint reconciliation | Master Blueprint and Domain Map describe compatible responsibilities without competing identifiers | Critical |

No backlog item is considered complete solely because a document mentions it.

Completion requires evidence and verification.

## 12. Reconciliation acceptance criteria

The governance baseline is ready for approval when:

1. Every architecture decision has a globally unambiguous identifier.
2. Legacy ADR references have been reconciled without loss of decision meaning.
3. Proposed and accepted decisions are clearly distinguished.
4. UEP and OmniEd decision namespaces are separate.
5. The proposed OmniEd domain catalogue has been reviewed and approved.
6. All thirteen business domains have explicit authoritative record ownership boundaries.
7. The Master Blueprint maps to the Domain Map without silently renumbering existing domains.
8. Security and Trust has an explicitly approved classification.
9. Cross-cutting capabilities are distinguished from business domains.
10. All normative documents have identifiable authority and lifecycle metadata.
11. Document precedence and dependencies are traceable.
12. Material cross-document contradictions have recorded resolutions or explicit owners.
13. Requirements map to verification methods and evidence.
14. Historical specifications cannot be mistaken for active authority.
15. Approval authority is recorded for material architectural decisions.
16. The communication lifecycle distinguishes delivery, acknowledgment and action completion.
17. UEP remains independently implementable without OmniEd dependencies.

## 13. Deferred decisions

This baseline does not itself approve:

- The final OmniEd domain catalogue.
- The final classification of Security and Trust.
- The final status of existing ADRs.
- Detailed authorization evaluation contracts.
- Detailed event and synchronization schemas.
- Cryptographic algorithms or key lifecycle implementation.
- CST device enrollment implementation.
- Deployment topology.
- Production service-level objectives.
- Specific database, messaging or infrastructure products.
- AI model selection or automated decision authority.
- Final institutional and domain governance approval assignments.

These remain subject to their respective specifications and authorized decisions.

The existence of an established requirement in a proposed specification does not, by itself, mean that every related implementation decision has been approved.

## 14. Final architectural rule

The architecture must allow UEP to remain independently implementable and OmniEd to grow in capability and scale without sacrificing domain ownership, educational integrity, institutional accountability, privacy, security, safeguarding, reliability or interoperability.

Governance exists to preserve those properties as the system evolves—not merely to keep its documents consistent.
