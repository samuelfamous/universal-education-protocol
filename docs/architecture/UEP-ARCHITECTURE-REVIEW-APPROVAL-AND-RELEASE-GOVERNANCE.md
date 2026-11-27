# UEP Governance Authority, Architecture Review, Approval and Release Charter

**Document ID:** UEP-ARCHITECTURE-REVIEW-GOVERNANCE
**Version:** 0.2.0
**Status:** Proposed for architecture review
**Decision status:** Proposed — founding governance model not yet constituted
**Authority:** No formally constituted UEP governance authority currently established by this document
**Date proposed:** 2026-11-19
**Date decided:** Not yet decided
**Supersedes:** Version 0.1.0 upon formal approval only

---

## 1. Purpose

This charter defines the proposed governance system for the Universal Education Protocol (UEP).

It establishes how UEP constitutional requirements, protocol specifications, architecture decisions, conformance requirements and releases are governed.

Its purpose is to ensure that UEP can become an independently governed, technology-neutral, interoperable protocol rather than a specification whose authority depends permanently on its original author, a single vendor or the commercial interests of OmniEd.

It establishes:

1. The proposed UEP governance structure.
2. The distinction between constitutional, protocol, technical, assurance and product authority.
3. Membership, appointment, removal and succession principles.
4. Decision-making, voting and approval requirements.
5. Constitutional amendment controls.
6. Security, privacy and safeguarding review requirements.
7. Independent implementation and conformance governance.
8. Dispute resolution and appeals.
9. Transparency, publication and accountability.
10. A controlled transition from founding stewardship to independent governance.

This document defines a proposed governance framework. It does not itself create a legal entity, appoint members, establish a certification organization or approve any UEP constitutional requirement.

## 2. Scope

This charter applies to:

- The UEP Constitution and constitutional amendments.
- Foundational UEP architecture specifications.
- UEP normative protocol specifications.
- UEP Architecture Decision Records.
- Cross-cutting protocol specifications.
- UEP conformance and verification specifications.
- Protocol versioning and compatibility decisions.
- UEP publication and release governance.
- Independent implementation and conformance claims.
- OmniEd architecture where it affects UEP obligations.

OmniEd product governance remains separate. This charter does not replace institutional governance, applicable law, corporate governance, educational oversight or operational management.

## 3. Foundational governance principles

### 3.1 Protocol independence

UEP MUST remain independently implementable and governable without requiring adoption of OmniEd.

No single product, vendor, institution, founder or implementation MUST have unilateral control over UEP constitutional meaning.

### 3.2 Constitutional supremacy

The UEP Constitution establishes the highest internal normative authority of the protocol.

Lower-level specifications, ADRs, product behavior, institutional configuration and implementation decisions MUST NOT weaken constitutional requirements.

Applicable law remains binding. A conflict with applicable law MUST be escalated through the jurisdictional conflict process rather than concealed through an undocumented deviation.

### 3.3 Separation of authority

Constitutional authority, protocol approval, technical review, conformance assessment and product management are distinct responsibilities.

One body MAY perform more than one function during an explicitly authorized founding transition, but such consolidation MUST be temporary, disclosed, conflict-controlled and subject to independent review.

### 3.4 Evidence-based decisions

An authority MUST record the basis, scope, rationale, participants, outcome and effective version of its decisions.

An assertion of authority without an identifiable appointment and decision record MUST NOT be treated as formal approval.

### 3.5 Stakeholder participation

Governance SHOULD include meaningful representation from institutions, educators, learners and families, implementers, security and privacy specialists, accessibility specialists and safeguarding practitioners.

No commercial implementer SHOULD be able to dominate protocol governance.

### 3.6 Transparency and accountability

Governance decisions MUST be traceable, reviewable and published subject to legitimate privacy, security and legal restrictions.

### 3.7 No retroactive authority

A later governance appointment MUST NOT automatically convert earlier proposals, drafts, implementations or informal decisions into formally approved decisions.

Earlier decisions MUST undergo the applicable review and ratification process.

## 4. Governance architecture

UEP SHOULD operate through the following distinct governance functions.

### 4.1 UEP Constitutional Council

The Constitutional Council is the proposed highest internal governance authority for constitutional interpretation and amendment.

Its responsibilities include:

- Protecting constitutional invariants.
- Approving constitutional amendments.
- Resolving conflicts concerning constitutional interpretation.
- Protecting the separation of UEP and individual products.
- Approving changes to the constitutional authority hierarchy.
- Ensuring that mandatory safeguarding, privacy and security protections are not weakened through ordinary protocol decisions.
- Reviewing exceptional constitutional disputes.
- Maintaining the constitutional decision register.

The Constitutional Council MUST NOT directly control individual vendors' commercial product roadmaps or use constitutional authority to favor OmniEd.

### 4.2 UEP Protocol Standards Council

The Protocol Standards Council is responsible for the normative protocol specification and its controlled evolution.

Responsibilities include:

- Approving normative protocol specifications.
- Approving UEP ADRs within delegated authority.
- Approving protocol versions and compatibility policies.
- Defining interoperability requirements.
- Approving conformance profiles.
- Reviewing proposed extensions to protocol capabilities.
- Maintaining the protocol specification register.
- Ensuring independent implementers can participate in standards development.

The Protocol Standards Council MUST operate within the Constitution and MUST NOT amend constitutional requirements through an ordinary protocol decision.

### 4.3 UEP Architecture Review Board

The Architecture Review Board provides independent technical evaluation.

Responsibilities include:

- Reviewing architectural completeness.
- Examining dependency and contract consistency.
- Evaluating interoperability and portability.
- Identifying competing sources of authority.
- Reviewing failure behavior and lifecycle semantics.
- Assessing technical feasibility and maintainability.
- Reviewing proposed architecture decisions.
- Recording findings and recommendations.

The Architecture Review Board recommends approval or revision. It MUST NOT assume constitutional amendment authority merely because it has completed a technical review.

### 4.4 Independent Security and Privacy Review Function

This function evaluates:

- Identity and authorization boundaries.
- Tenant and institutional isolation.
- Cryptographic trust and key lifecycle.
- Threat models and security controls.
- Data protection and privacy risks.
- Retention, deletion and legal holds.
- Offline authorization and replay risks.
- Supply-chain and third-party risks.
- Incident response and recovery.

Security and privacy findings MUST be recorded with their severity, affected requirements and resolution status.

A critical unresolved finding MUST block approval of the affected normative change unless a lawful, constitutionally permitted and explicitly authorized resolution is documented.

### 4.5 Independent Safeguarding Review Function

This function evaluates:

- Learner-protection requirements.
- Classroom Safeguarding Terminal (CST) requirements.
- Physical alert and visibility requirements.
- Authorized pickup and handover.
- Responsibility transfer and acceptance.
- Offline and power-loss fallback.
- Escalation and unresolved-state handling.
- Physical and operational verification evidence.

Safeguarding review MUST include appropriate domain expertise.

Software testing alone MUST NOT establish that a physical safeguarding control is effective.

An ordinary product owner MUST NOT waive mandatory constitutional safeguarding requirements.

### 4.6 UEP Conformance and Assurance Authority

This function governs conformance assessment requirements and independent assurance.

Responsibilities include:

- Maintaining conformance criteria.
- Defining assessor competence requirements.
- Establishing assessment procedures.
- Maintaining assessment evidence requirements.
- Reviewing assessor independence.
- Managing certification or recognition decisions where such a program is formally established.
- Maintaining conformance decision records.
- Handling appeals concerning assessment outcomes.

The authority MUST distinguish self-assessment, independent verification, formal certification and regulatory approval.

These are different claims and MUST NOT be represented as interchangeable.

### 4.7 UEP Secretariat and Publication Steward

The Secretariat maintains governance operations and authoritative records.

Responsibilities include:

- Maintaining document and decision registers.
- Recording meetings and votes.
- Publishing approved specifications.
- Maintaining change histories.
- Tracking review findings.
- Recording appointments and terms.
- Maintaining conflict-of-interest declarations.
- Publishing governance reports.
- Preserving historical records.

The Secretariat performs administrative functions and MUST NOT independently approve normative decisions.

### 4.8 OmniEd Product Governance

OmniEd retains responsibility for:

- Product strategy and priorities.
- Product architecture.
- Product implementation.
- Product operations and releases.
- Product-specific user experiences.
- Product integrations.
- Product commercial decisions.

OmniEd MUST identify the UEP version and approved profiles it claims to support.

OmniEd MUST NOT:

- Unilaterally amend the UEP Constitution.
- Declare an unapproved UEP proposal to be an approved protocol requirement.
- Certify its own implementation as independently certified.
- Use control of an implementation to control UEP standards.
- Override UEP governance decisions through product configuration.

## 5. Governance authority matrix

| Decision or responsibility | Primary authority | Required independent participation |
|---|---|---|
| Constitutional amendment | Constitutional Council | Security, safeguarding and affected stakeholder review |
| Constitutional interpretation | Constitutional Council | Architecture and relevant specialist review |
| Normative protocol approval | Protocol Standards Council | Architecture and applicable specialist review |
| Technical architecture assessment | Architecture Review Board | Relevant domain specialists |
| Security-sensitive change | Protocol Standards Council within constitutional limits | Independent security review |
| Privacy-sensitive change | Protocol Standards Council within constitutional limits | Independent privacy review |
| Safeguarding-sensitive change | Protocol Standards Council within constitutional limits | Independent safeguarding review |
| Conformance criteria | Conformance and Assurance Authority | Independent implementer participation |
| Conformance assessment | Authorized assessor or assessment body | Conflict-of-interest controls |
| UEP publication | Secretariat under delegated authority | Approval evidence verification |
| OmniEd product release | OmniEd Product Governance | UEP compatibility review where applicable |

A body MUST exercise only the authority delegated to it.

A delegation MUST identify its scope, duration, conditions and revocation mechanism.

## 6. Membership and representation

### 6.1 Membership objectives

The permanent governance structure SHOULD represent the range of parties affected by UEP.

Relevant categories include:

1. Educational institutions and institutional operators.
2. Educators and education practitioners.
3. Learners and learner representatives.
4. Parents, guardians and family representatives.
5. Independent protocol implementers and vendors.
6. Security and cryptographic specialists.
7. Privacy and data-protection specialists.
8. Safeguarding and learner-protection specialists.
9. Accessibility and inclusion specialists.
10. Interoperability and technical standards specialists.
11. Jurisdictional and legal experts.
12. Independent conformance and assurance practitioners.

Representation MUST be meaningful rather than merely nominal.

### 6.2 Vendor neutrality

No single vendor MUST control the Protocol Standards Council or Constitutional Council.

OmniEd MAY participate as an implementer and stakeholder, but its participation MUST NOT confer unilateral authority.

Commercial sponsorship MUST NOT purchase voting rights or preferential standards approval.

### 6.3 Membership disclosure

The governance registry SHOULD disclose:

- Member name or authorized public identity.
- Represented stakeholder category.
- Appointment authority.
- Appointment date.
- Term start and end.
- Relevant organizational affiliation.
- Declared conflicts of interest.
- Committee assignments.
- Voting eligibility.

Personal information not necessary for public accountability MAY be protected.

### 6.4 Competence

Members MUST collectively possess the competence required for the decisions within their authority.

A member MUST disclose when a matter falls outside their expertise.

Specialist review MUST be obtained where the governing body lacks sufficient expertise.

## 7. Appointment, terms and removal

### 7.1 Founding appointments

The initial governance body MUST be established through a documented founding process.

The founding process MUST identify:

- The individuals or organizations proposing the initial structure.
- The proposed membership.
- The selection criteria.
- Stakeholder representation.
- Conflict-of-interest declarations.
- Appointment terms.
- The initial mandate.
- The process for independent review and ratification.

A document author MUST NOT become a permanent governance authority solely by virtue of authorship.

### 7.2 Appointment process

Permanent members SHOULD be selected through an open and documented nomination process.

Appointments MUST identify the appointing authority and the authority under which the appointment is made.

The process SHOULD include:

- Publicly defined eligibility criteria.
- Nominations or applications.
- Relevant expertise assessment.
- Stakeholder representation review.
- Conflict-of-interest assessment.
- Recorded appointment decisions.
- Published terms of service.

### 7.3 Terms

Permanent appointments SHOULD use fixed, staggered terms to preserve continuity and reduce concentration of power.

The final term length, renewal limits and initial transitional arrangements MUST be formally decided before permanent governance is declared operational.

### 7.4 Removal

A member MAY be removed for:

- Serious misconduct.
- Material undisclosed conflicts of interest.
- Repeated failure to perform assigned duties.
- Abuse of delegated authority.
- Breach of confidentiality or security obligations.
- Proven corruption or manipulation of governance processes.
- Loss of eligibility under published membership rules.

Removal MUST follow documented due process, including notice, an opportunity to respond and an independent review or appeal mechanism.

A member MUST NOT be removed merely for expressing a dissenting technical or governance opinion.

### 7.5 Vacancies and succession

The governance framework MUST provide for:

- Resignation.
- Expiry of term.
- Removal.
- Incapacity.
- Vacant stakeholder seats.
- Temporary acting appointments.
- Replacement and succession.

A vacancy MUST NOT automatically transfer authority to an unrelated member or commercial organization.

## 8. Quorum and decision-making

### 8.1 General requirements

Every formal governance decision MUST identify:

- The body exercising authority.
- The applicable mandate.
- Eligible voting members.
- Quorum.
- The motion or decision.
- Votes for, against and abstaining.
- Conflicts and recusals.
- Decision rationale.
- Conditions and effective date.

### 8.2 Proposed quorum model

The following thresholds are proposed for formal adoption:

| Body | Proposed quorum |
|---|---|
| Constitutional Council | Two-thirds of eligible voting members |
| Protocol Standards Council | More than half of eligible voting members |
| Architecture Review Board | More than half of eligible voting members |
| Specialist review function | Defined by its approved terms of reference |
| Conformance and Assurance Authority | Defined by its approved assessment governance rules |

A meeting without quorum MAY discuss matters but MUST NOT issue a binding approval.

### 8.3 Proposed voting model

For ordinary protocol decisions, approval SHOULD require a simple majority of eligible votes cast at a quorate meeting.

For constitutional amendments, the higher threshold in Section 9 applies.

The final voting thresholds MUST be approved through the founding governance process and recorded in the governance register.

### 8.4 Abstentions and recusals

An abstention MUST be distinguished from a vote against.

A member with a material conflict MUST recuse themselves from the affected decision unless the governing rules explicitly permit limited participation for factual clarification.

Recused members MUST NOT count toward the decision's eligible voting denominator.

### 8.5 Consensus and dissent

The governing body SHOULD seek consensus where practicable.

Consensus MUST NOT be used to conceal disagreement or bypass formal voting requirements.

Material dissent SHOULD be recorded in the decision record.

## 9. Constitutional amendment controls

Constitutional amendments require stronger protection than ordinary architecture changes.

### 9.1 Amendment proposal

Every amendment proposal MUST include:

- The exact proposed change.
- The constitutional provision affected.
- The reason for the change.
- The alternatives considered.
- The affected invariants.
- Security and privacy impact.
- Safeguarding impact.
- Interoperability impact.
- Jurisdictional implications.
- Migration requirements.
- Independent implementation impact.
- Verification requirements.

### 9.2 Consultation

A proposed amendment MUST undergo documented consultation with affected stakeholder groups.

The consultation period and response process MUST be defined by the formally established governance rules.

### 9.3 Constitutional approval

A constitutional amendment SHOULD require:

- At least two-thirds of all eligible Constitutional Council votes in favor.
- A quorate decision.
- Completion of required specialist reviews.
- Recorded consideration of objections.
- A published amendment rationale.
- An effective version and date.

The final threshold MUST be formally adopted by the founding governance process.

### 9.4 Protected invariants

No ordinary governance decision, product configuration, commercial agreement or technical implementation MAY weaken a constitutional invariant.

An amendment that affects fundamental learner protection, institutional authority, identity separation, privacy or security MUST receive explicit impact assessment and enhanced review.

A proposed amendment MUST NOT be treated as approved until the constitutional approval record exists.

## 10. Protocol change lifecycle

Every normative protocol change MUST follow a controlled lifecycle.

### Stage 1 — Proposal

A proposal receives a unique identifier and identifies its author, scope and motivation.

### Stage 2 — Initial classification

The Secretariat identifies affected documents, authority levels, domains and required reviewers.

### Stage 3 — Impact assessment

The proposal is assessed for constitutional, technical, security, privacy, safeguarding, interoperability, operational and migration impacts.

### Stage 4 — Specialist review

Required specialist bodies examine the proposal and record findings.

### Stage 5 — Public or stakeholder consultation

Changes with material interoperability or institutional impact SHOULD receive an appropriate consultation period.

### Stage 6 — Revision

The proposal owner addresses findings and records unresolved objections.

### Stage 7 — Technical recommendation

The Architecture Review Board records its recommendation.

### Stage 8 — Governance decision

The appropriate governing body votes or otherwise decides under its approved decision rules.

### Stage 9 — Publication

The Secretariat publishes the approved version and decision record.

### Stage 10 — Implementation and conformance

Implementers adopt the change according to its migration and compatibility requirements.

Verification evidence is collected separately from approval evidence.

### Stage 11 — Post-release review

Material changes SHOULD receive a post-release review to identify unintended consequences and implementation divergence.

## 11. Mandatory architecture review gates

A normative change MUST pass all applicable review gates.

### Gate 1 — Authority and scope

Confirm:

- Document classification.
- Accountable owner.
- Decision authority.
- Normative scope.
- Jurisdiction and profile assumptions.
- UEP and OmniEd separation.

### Gate 2 — Constitutional consistency

Confirm:

- No lower-level document weakens constitutional requirements.
- Authority hierarchy remains intact.
- Institutional ownership is preserved.
- Mandatory safeguarding is preserved.
- Privacy and security requirements are not weakened.

### Gate 3 — Domain and contract consistency

Confirm:

- Domain responsibilities are explicit.
- Record ownership is defined.
- Cross-domain interfaces are documented.
- Lifecycle semantics are consistent.
- Dependencies are identified.

### Gate 4 — Security and privacy

Confirm:

- Threat analysis is appropriate to the change.
- Authentication and authorization are separated.
- Tenant and institution isolation are enforced.
- Cryptographic assumptions are documented.
- Personal-data processing is justified.
- Retention and disposition are addressed.

### Gate 5 — Safeguarding

Where applicable, confirm:

- Room-level CST coverage.
- Dedicated room-bound terminal requirements.
- Physical visible alert behavior.
- Handover and release authorization.
- Offline and outage behavior.
- Escalation and fallback.
- Evidence and accountability.

### Gate 6 — Reliability and operations

Confirm:

- Failure behavior.
- Indeterminate outcomes.
- Retry and idempotency.
- Recovery requirements.
- Observability.
- Incident response.
- Operational responsibilities.

### Gate 7 — Interoperability and portability

Confirm:

- Contract identity and version.
- Semantic compatibility.
- Independent implementability.
- Migration and rollback.
- Export and import.
- Ownership and provenance preservation.

### Gate 8 — Conformance readiness

Confirm:

- Normative requirements have identifiers.
- Tests are defined.
- Negative tests are included.
- Evidence requirements are explicit.
- Acceptance criteria are measurable.

### Gate 9 — Governance approval

Confirm:

- Required reviews are complete.
- Unresolved issues are disclosed.
- Decision authority is correct.
- Approval evidence is recorded.
- Effective version is assigned.

Not every document requires identical reviewers. Review gates MUST be applied according to risk, authority and scope.

## 12. Specialist review independence

Specialist reviewers MUST disclose relevant organizational, financial, personal and technical conflicts.

A reviewer MUST NOT be the sole authority validating a control that they personally designed, implemented or commercially benefit from where independent assessment is required.

For high-risk changes, the governing body SHOULD obtain review from an independent specialist who is not responsible for the affected implementation.

Safeguarding, privacy and security objections MUST be recorded and resolved through the appropriate authority. They MUST NOT disappear into general meeting notes.

## 13. Review findings and blockers

Review findings MUST be classified.

| Finding | Meaning |
|---|---|
| Critical | Violates a constitutional or mandatory safety/security requirement |
| Major | Material architectural contradiction or missing mandatory contract |
| Moderate | Significant ambiguity, incomplete dependency or verification gap |
| Minor | Non-substantive editorial or clarity issue |
| Observation | Improvement recommendation without a blocking defect |

Critical findings MUST block approval until resolved through the appropriate authority.

Major findings SHOULD block approval unless governance explicitly accepts a documented, lawful and constitutionally permitted resolution plan.

Minor editorial issues SHOULD NOT unnecessarily delay resolution of substantive architecture questions.

No authority MAY waive a constitutional invariant through ordinary approval.

## 14. Contradiction management

A contradiction between documents MUST be recorded.

The record MUST identify:

- Conflicting documents and sections.
- Conflicting requirements.
- Authority level of each source.
- Affected implementations.
- Risk.
- Responsible resolution authority.
- Resolution decision.
- Required document updates.
- Required tests.

The higher-authority rule prevails while the contradiction is being resolved, subject to applicable law and formal governance.

A contradiction MUST NOT be resolved by silently editing one document without recording the impact.

## 15. Approval evidence

An approval record MUST include:

- Document or ADR identifier.
- Approved version.
- Approval authority.
- Authority mandate or delegation reference.
- Decision identifier.
- Decision date.
- Effective date.
- Review participants or accountable reviewing bodies.
- Recorded outcome.
- Conditions or limitations.
- Recorded dissent where applicable.
- Supersession information where applicable.

Approval evidence MUST be protected against unauthorized alteration.

Where multiple authorities must approve a decision, every required approval MUST be recorded.

An author, reviewer or implementer MUST NOT be represented as the approving authority unless formally authorized to exercise that specific authority.

## 16. Emergency architecture changes

Emergency changes MAY use an accelerated review process where necessary to address an active security, privacy, reliability or safeguarding risk.

An emergency process MUST NOT eliminate accountability.

It MUST record:

- Incident or risk reference.
- Change justification.
- Affected requirements.
- Authorized decision-maker.
- Temporary scope.
- Immediate safeguards.
- Verification performed.
- Expiry or review deadline.
- Required retrospective review.

Emergency measures MUST be narrowly scoped and time-limited.

An emergency decision MUST NOT silently amend the UEP Constitution or permanently weaken a constitutional invariant.

The appropriate governing body MUST review the decision within the period defined by its approved emergency procedure.

Temporary measures MUST be formally approved, replaced or withdrawn.

## 17. Dispute resolution and appeals

### 17.1 Grounds for dispute

A stakeholder MAY challenge a governance decision on grounds including:

- Decision made by an unauthorized body.
- Failure to follow required procedure.
- Undisclosed material conflict of interest.
- Material factual error.
- Failure to consider mandatory security, privacy or safeguarding evidence.
- Inconsistency with the Constitution.
- Unreasonable exclusion of affected stakeholders.
- Inadequate or misleading approval evidence.

### 17.2 Appeal process

The appeal process MUST provide:

1. A recorded appeal submission.
2. Identification of the challenged decision.
3. Grounds and supporting evidence.
4. Acknowledgement and review deadline.
5. An independent reviewer or appeal panel.
6. An opportunity for affected parties to respond.
7. A reasoned outcome.
8. A record of corrective action.
9. A further escalation route where constitutional authority is disputed.

### 17.3 Independence

An individual MUST NOT determine an appeal against a decision in which they were the principal decision-maker or materially conflicted participant.

### 17.4 Effect of appeal

An appeal MUST NOT automatically invalidate a decision.

The appeal authority MAY suspend an affected decision where there is a credible risk of constitutional violation, serious safeguarding harm, material security exposure or irreversible damage.

The suspension and its scope MUST be recorded.

## 18. Jurisdictional and legal conflicts

UEP is intended to support multiple jurisdictions and educational systems.

A jurisdiction-specific legal requirement MUST be assessed within its actual legal scope.

Where a jurisdictional requirement conflicts with a UEP requirement:

- The conflict MUST be documented.
- The affected jurisdiction and legal basis MUST be identified.
- Qualified legal review MUST be obtained where necessary.
- The minimum necessary adaptation MUST be defined.
- The impact on interoperability MUST be disclosed.
- Other jurisdictions MUST NOT automatically inherit the exception.
- The protocol MUST preserve the distinction between legal compliance and UEP conformance.

No organization MAY use a jurisdictional profile to silently remove a constitutional protection from unrelated implementations.

UEP governance MUST NOT claim that this charter creates legal authority, regulatory approval or legal compliance.

## 19. Independent implementation and conformance governance

### 19.1 Independent implementability

An independent implementation MUST be able to determine required protocol behavior from approved UEP specifications without depending on OmniEd source code, private APIs or undocumented commercial services.

### 19.2 Conformance separation

The following states MUST remain distinct:

- Self-declared implementation.
- Internally tested implementation.
- Independently verified implementation.
- Formally certified implementation, if a certification program exists.
- Legally or regulatorily approved implementation, where applicable.

A claim MUST identify the exact state being asserted.

### 19.3 Assessor independence

Assessors MUST disclose conflicts of interest.

An organization MUST NOT describe its own internal testing as independent certification.

Where certification is offered, the assessment authority MUST define:

- Assessor qualification.
- Assessment scope.
- Evidence requirements.
- Sampling rules.
- Test reproducibility.
- Decision independence.
- Appeals.
- Renewal and expiry.
- Suspension and withdrawal.
- Public claim and registry rules.

### 19.4 Physical safeguarding verification

Physical safeguarding requirements MUST receive suitable physical and operational verification.

A software-only conformance report MUST NOT be represented as proof of physical room coverage, alert visibility, reliable power behavior or safe handover operation.

## 20. Transparency, records and publication

The Secretariat SHOULD maintain public or appropriately accessible registers for:

- Approved specifications.
- Current protocol versions.
- Constitutional amendments.
- ADR decisions.
- Governance membership.
- Appointment and term records.
- Meeting decisions.
- Voting outcomes.
- Recorded dissent.
- Conflicts of interest.
- Review findings and resolutions.
- Conformance decisions.
- Deprecations and retirements.
- Emergency decisions.

Security-sensitive information, personal data and legally protected information MAY be restricted.

Restrictions MUST be justified, scoped and recorded.

A filename, repository location, meeting discussion or informal message MUST NOT constitute approval evidence.

## 21. Funding and protection against governance capture

Governance funding MUST be disclosed under the applicable governance transparency rules.

Funding MUST NOT purchase:

- Constitutional voting rights.
- Guaranteed standards approval.
- Preferential conformance outcomes.
- Control over independent assessors.
- Unilateral control of protocol publication.

The governance model SHOULD diversify funding sources and disclose material financial dependencies.

No single vendor SHOULD be able to withdraw funding and thereby obtain control over protocol authority or prevent legitimate governance continuity.

Members MUST disclose material financial interests relevant to decisions.

## 22. Governance continuity and succession

The governance framework MUST provide continuity if:

- A founding member leaves.
- A council loses quorum.
- A stakeholder category becomes unrepresented.
- The Secretariat becomes unavailable.
- A funding source ends.
- A governing organization dissolves.
- A material governance conflict prevents a decision.

Continuity arrangements MUST preserve:

- Historical approval records.
- Constitutional documents.
- Publication integrity.
- Decision traceability.
- Access to authoritative records.
- Independent implementation rights.
- Applicable security and privacy protections.

No individual MUST be the sole custodian of authoritative governance records.

Transfer of stewardship MUST follow a documented and verifiable process.

## 23. Founding and transition model

UEP governance MUST distinguish the creation of a proposed framework from the actual constitution of an authorized governance body.

The following transition model is proposed.

### Stage 0 — Founding architecture

Current state.

Activities:

- Draft the governance charter.
- Define the authority hierarchy.
- Identify open governance decisions.
- Establish proposed appointment and decision rules.
- Record all existing approvals as they actually stand.
- Identify documents requiring later ratification.

At this stage, no proposed body acquires formal authority merely through the existence of this charter.

### Stage 1 — Founding stewardship

A documented founding process establishes temporary stewardship.

It MUST identify:

- Founding participants.
- Their limited mandates.
- Appointment or authorization evidence.
- Conflicts of interest.
- Scope and expiry of temporary authority.
- The transition obligations.

Temporary stewardship MUST NOT claim permanent constitutional legitimacy.

### Stage 2 — Independent provisional governance

A provisional multi-stakeholder body is constituted under the approved founding process.

It begins:

- Formal review of existing UEP architecture.
- Ratification or rejection of proposed decisions.
- Public consultation.
- Stakeholder representation development.
- Establishment of independent specialist review.
- Publication of governance decisions.

### Stage 3 — Independent permanent governance

Permanent governance begins only after:

- The appointment process is formally established.
- Required representation is achieved.
- Terms and voting rules are approved.
- Independence safeguards are operational.
- Appeal and succession mechanisms exist.
- Authoritative records and publication processes are established.
- The transition is formally recorded.

### Stage 4 — Mature standards stewardship

A mature governance organization MAY establish a separate legal entity, foundation, standards association or other suitable structure.

The legal form MUST be selected through a documented decision considering jurisdiction, independence, financial sustainability, liability, intellectual property, public accountability and long-term continuity.

No legal entity is assumed to exist by virtue of this charter.

## 24. Document authority classification

Every architecture document MUST declare one of the following classifications.

| Classification | Meaning |
|---|---|
| Constitution | Foundational authority and non-overridable rules |
| Normative protocol specification | Defines mandatory interoperable behavior |
| Architecture standard | Defines approved structural and technical constraints |
| Architecture decision record | Records a specific architectural decision |
| Domain specification | Defines domain-owned behavior and responsibilities |
| Product architecture | Defines product-specific implementation behavior |
| Governance specification | Defines decision, approval and accountability processes |
| Informative guidance | Explains recommended approaches without independently imposing mandatory protocol behavior |
| Verification specification | Defines conformance and test obligations |

A document MUST identify whether its normative language creates requirements or merely describes a proposed approach.

## 25. Document lifecycle

Architecture documents MUST follow a controlled lifecycle.

### 25.1 Draft

The document is being authored. It has no approval authority.

### 25.2 Proposed for architecture review

The document is sufficiently complete for technical review. Its decisions remain proposals unless already established by an authoritative source.

### 25.3 Under architecture review

Reviewers examine consistency, completeness, dependencies, technical feasibility and risks.

### 25.4 Reviewed

Required technical reviews have been completed and findings recorded. Reviewed does not mean approved.

### 25.5 Proposed for governance approval

Technical review is complete, outstanding issues are identified and the decision is ready for the authorized governance body.

### 25.6 Approved

The appropriate authority has formally approved the document or decision. Approval MUST include evidence, scope and effective version.

### 25.7 Published

The approved specification is available through the authoritative publication process.

### 25.8 Superseded

A newer approved document or version replaces the previous one. The superseded version remains traceable.

### 25.9 Retired

The document is no longer applicable. Retirement MUST preserve the historical decision and identify its replacement or reason for retirement.

## 26. Architecture decision record lifecycle

Every UEP ADR MUST distinguish:

- Document status.
- Decision status.
- Review status.
- Approval authority.
- Approval evidence.
- Effective date.
- Superseding decision, where applicable.

An ADR MUST NOT be marked decided merely because its proposed text is complete.

A decision record MUST identify:

1. Problem and context.
2. Decision scope.
3. Alternatives considered.
4. Proposed or approved decision.
5. Normative consequences.
6. Security and privacy impact.
7. Safeguarding impact where applicable.
8. Interoperability impact.
9. Dependencies.
10. Verification requirements.
11. Approval evidence.
12. Effective version.

A rejected or superseded ADR MUST retain its historical record.

## 27. Versioning, compatibility and deprecation

Every published specification MUST have a version.

Version changes MUST identify whether they are:

- Editorial.
- Clarifying.
- Additive.
- Behavior-changing.
- Security-sensitive.
- Breaking.
- Superseding.

A version change that alters normative meaning MUST receive impact analysis and the appropriate approval.

A security or safeguarding correction MUST NOT be treated as a harmless editorial change merely because its document formatting is unchanged.

A protocol change MUST define:

- Affected versions.
- Compatibility impact.
- Migration requirements.
- Deprecation notice.
- Support expectations.
- Retirement criteria.
- Conformance test changes.

Migration MUST preserve applicable identity, ownership, event identity, provenance, audit history and idempotency.

Rollback MUST NOT erase accepted authoritative events or reverse completed material effects without an authorized compensating operation.

## 28. Architecture release requirements

A UEP protocol release MUST identify:

1. Protocol version.
2. Approved specification set.
3. Normative requirement set.
4. Applicable conformance profiles.
5. Known compatibility constraints.
6. Deprecations and removals.
7. Security and privacy impact.
8. Safeguarding impact.
9. Required implementation changes.
10. Migration guidance.
11. Verification evidence.
12. Governance approval.

A release MUST NOT claim conformance for requirements that have not been approved or verified as applicable.

OmniEd product releases MUST separately declare their supported UEP protocol versions and implemented profiles.

## 29. Implementation approval is not protocol approval

A software release may be accepted by its product owner without changing the status of UEP protocol decisions.

Similarly:

- A passing test does not approve an ADR.
- A completed implementation does not amend the Constitution.
- A product release does not publish a new UEP protocol version.
- A reference implementation does not define normative semantics by itself.
- A deployment acceptance does not certify every UEP requirement.

Each approval MUST remain within its authority.

## 30. Architecture review record template

Every formal architecture review SHOULD record:

| Field | Required information |
|---|---|
| Review ID | Unique review reference |
| Document ID | Specification or ADR under review |
| Version | Exact version reviewed |
| Scope | Requirements and sections assessed |
| Review authority | Accountable review body |
| Reviewers | Participants and relevant expertise |
| Findings | Classified review findings |
| Dependencies | Documents and ADRs affected |
| Security impact | Findings and decisions |
| Privacy impact | Findings and decisions |
| Safeguarding impact | Findings and decisions |
| Conformance impact | Required test changes |
| Outcome | Pass, conditional pass or return for revision |
| Conditions | Required remediation |
| Approval reference | Governance decision, if approved |
| Review date | Date completed |

## 31. Mandatory governance records

The governance system MUST maintain the following records:

| Record | Purpose |
|---|---|
| Governance Charter Register | Current charter and amendment history |
| Authority Register | Bodies, mandates and delegated powers |
| Appointment Register | Members, terms and appointment evidence |
| Conflict Register | Declared interests and recusals |
| Decision Register | Formal decisions and voting evidence |
| Constitutional Amendment Register | Constitutional change history |
| ADR Register | Protocol decisions and status |
| Review Register | Technical and specialist review findings |
| Conformance Register | Assessment and certification claims |
| Publication Register | Authoritative released documents |
| Appeal Register | Challenges and outcomes |
| Emergency Decision Register | Temporary emergency measures |

Each record MUST have a unique identifier, responsible custodian, status, timestamp and applicable retention rule.

## 32. Open decisions requiring founding ratification

The following are governance decisions, not assumed facts:

1. The legal or organizational form of permanent UEP stewardship.
2. The initial founding participants and their mandates.
3. The permanent council composition and seat allocation.
4. Appointment authority and nomination procedure.
5. Permanent member term lengths and renewal limits.
6. Final quorum and voting thresholds.
7. The consultation period for constitutional amendments.
8. The final appeal structure and escalation route.
9. The legal jurisdiction for any future governance entity.
10. The official publication registry and records custodian.
11. The funding model and disclosure requirements.
12. Whether formal certification will be offered and by which independent body.
13. The process for ratifying or rejecting existing proposed ADRs.
14. The process for transitioning from founding stewardship to permanent governance.

Each decision MUST receive an identifier, accountable owner, decision deadline or review date, and recorded outcome.

Until formally resolved, these items MUST remain visibly open.

## 33. Dependencies

This charter depends on:

- UEP Constitution.
- UEP Architecture Governance Baseline.
- UEP Architecture Decision Register.
- UEP Conformance and Verification Specification.
- UEP Architecture Dependency and Traceability Matrix.
- UEP Constitutional Invariant Enforcement and Verification.
- UEP and OmniEd Separation of Authority.
- UEP Privacy and Data Protection Architecture.
- UEP Safeguarding Architecture.
- UEP Threat Model and Security Risk Register.
- UEP Reliability and Resilience Architecture.
- OmniEd Domain Catalogue Reconciliation.

A dependency reference does not itself establish approval of the referenced document.

## 34. Approval and adoption requirements

This charter is proposed for architecture review.

It MUST NOT be represented as formally approved until the designated founding or established governance process records:

- Approval decision.
- Approving authority and its mandate.
- Approval date.
- Approved version.
- Voting or adoption evidence.
- Conditions or exceptions.
- Effective date.
- Required appointments or delegations.

The charter's existence does not establish the authority that it describes.

Until the founding governance process is completed, all proposed bodies, memberships, thresholds and procedures remain proposed.

## 35. Final architectural rules

**No architecture document becomes authoritative merely because it has been written.**

**No individual becomes a permanent governance authority merely because they created the protocol.**

**No product company acquires control over an independent protocol merely because it builds an implementation.**

**No technical review automatically becomes governance approval.**

**No implementation becomes conformant merely because it has been built.**

**No constitutional safeguard may be weakened through ordinary product configuration or undocumented governance action.**

Authority MUST be established through a legitimate and traceable process.

Technical correctness MUST be established through review.

Implementation MUST be demonstrated through evidence.

Conformance MUST be verified against approved requirements.

Every governance decision and protocol change MUST remain traceable throughout the life of UEP.