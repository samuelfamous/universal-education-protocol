# OmniEd Institutional Governance, Organization and Decision Authority Architecture

**Document ID:** OMNIED-INSTITUTIONAL-GOVERNANCE-AND-ORGANIZATION-ARCHITECTURE
**Version:** 0.1.0
**Status:** Proposed for Architecture Review
**Architecture scope:** OmniEd
**Underlying protocol:** Universal Education Protocol (UEP)
**Owner:** OmniEd Architecture
**Approver:** OmniEd Governance Authority — not yet assigned
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided

---

## 1. Purpose

This document defines how OmniEd represents institutional governance, organizational structures, leadership positions, staff responsibilities, delegated authority, institutional workflows and accountable decision-making.

The architecture MUST support different educational institution structures, including:

- Independent schools.
- Public schools.
- Private school networks.
- Universities and colleges.
- Vocational and technical institutions.
- Multi-campus institutions.
- Education groups and federations.
- Government-operated education systems.
- Nonprofit and community education organizations.
- Institutions operating across multiple jurisdictions.

OmniEd MUST NOT require every institution to adopt one organizational hierarchy or governance model.

The architecture MUST distinguish organizational membership, employment, institutional responsibility, delegated authority, authentication and authorization.

## 2. Architectural principles

The following principles are mandatory:

1. An organizational position does not automatically grant unrestricted system access.
2. A person's authority MUST be explicitly established and scoped.
3. Tenant administration MUST remain distinct from institutional governance.
4. Institutional governance MUST remain distinct from platform operation.
5. Authority MUST be traceable to an accountable source.
6. Delegated authority MUST NOT exceed the delegator's authority.
7. Organizational changes MUST preserve historical decisions and responsibilities.
8. Conflicts of interest and incompatible responsibilities MUST be controlled.
9. Sensitive decisions MUST support separation of duties and dual control where required.
10. No authenticated person is authorized by default.
11. No institution may weaken mandatory UEP constitutional requirements through local configuration.
12. All authoritative institutional decisions MUST preserve provenance and audit evidence.

## 3. Scope and boundaries

This architecture covers:

- Institutional organizational structures.
- Governance bodies.
- Leadership positions.
- Departments and administrative units.
- Staff and professional appointments.
- Organizational memberships.
- Roles and responsibilities.
- Delegation of authority.
- Decision-making workflows.
- Approval chains.
- Separation of duties.
- Organizational change.
- Institutional accountability.

It does not redefine:

- UEP person identity.
- UEP tenant and institutional ownership.
- UEP authentication.
- UEP authorization evaluation.
- UEP event and audit semantics.
- UEP safeguarding invariants.
- UEP financial ledger semantics.

OmniEd MUST implement these capabilities using the corresponding UEP contracts.

## 4. Organizational model

OmniEd MUST support an institution-defined organizational structure.

The structure MAY contain:

- Governing boards.
- Trustees.
- Owners or sponsors.
- Executive leadership.
- Principals and heads of institutions.
- Academic leadership.
- Administrative leadership.
- Faculties.
- Schools.
- Departments.
- Divisions.
- Campuses.
- Programs.
- Committees.
- Operational teams.
- Specialized safeguarding units.

An organization MAY contain multiple organizational units, and a person MAY hold multiple positions within the same or different institutions.

Organizational units MUST have stable identifiers and explicit institutional ownership.

The organizational hierarchy MUST NOT be treated as an authorization hierarchy by itself.

## 5. Organizational entities

OmniEd MUST distinguish the following entities.

### 5.1 Institution

An independently accountable educational organization or legally recognized institutional entity.

### 5.2 Organizational unit

A subdivision of an institution, such as a faculty, department, campus, school or administrative division.

### 5.3 Governance body

A body with formally established oversight, policy or decision responsibilities.

Examples include boards, councils, committees and trustees.

### 5.4 Position

A defined institutional responsibility or office.

Examples include principal, registrar, department head, finance officer and safeguarding lead.

### 5.5 Appointment

A time-bounded assignment of a person to a position or responsibility.

### 5.6 Organizational membership

A person's recognized relationship with an institution or organizational unit.

### 5.7 Authority grant

A formally issued, scoped authorization to perform one or more defined actions.

These entities MUST remain independently identifiable and versioned.

## 6. Governance structures

Institutions MAY establish different governance arrangements.

OmniEd MUST support:

- Governing boards.
- Executive leadership.
- Academic councils.
- Faculty governance.
- Administrative committees.
- Financial oversight bodies.
- Safeguarding oversight bodies.
- Disciplinary panels.
- Appeals committees.
- Other institutionally recognized decision-making bodies.

Each governance body MUST identify:

- Its owning institution.
- Its purpose.
- Its membership rules.
- Its responsibilities.
- Its decision scope.
- Its appointment authority.
- Its quorum requirements where applicable.
- Its voting or approval rules where applicable.
- Its effective period.
- Its escalation and appeal arrangements.

Membership in a governance body MUST NOT automatically grant access to all institutional records.

A board member's oversight responsibility does not establish unrestricted access to learner, employee, financial, medical or safeguarding information.

Access MUST be evaluated according to the specific responsibility, purpose and applicable policy.

## 7. Positions and appointments

An institutional position MUST describe responsibilities rather than function as an unrestricted permission bundle.

An appointment MUST identify:

- Person identifier.
- Institution identifier.
- Organizational unit.
- Position identifier.
- Appointment authority.
- Effective start time.
- Effective end time, where applicable.
- Appointment status.
- Responsibility scope.
- Supporting evidence.
- Approval history.

Appointments MUST support:

- Proposed.
- Pending approval.
- Active.
- Suspended.
- Expired.
- Revoked.
- Completed.

An expired or revoked appointment MUST NOT continue granting authority merely because the person's account remains active.

Changes to appointments MUST preserve the historical period during which the person held the responsibility.

## 8. Staff and professional responsibilities

OmniEd MUST support different categories of institutional personnel, including:

- Teaching staff.
- Academic leadership.
- Administrative staff.
- Finance personnel.
- Human resources personnel.
- Student support personnel.
- Counsellors.
- Safeguarding personnel.
- Examination officers.
- Information technology personnel.
- Facilities personnel.
- Contractors.
- Temporary personnel.
- Volunteers.
- External specialists.

Employment status, professional qualifications, institutional appointment and system authorization MUST remain separate concepts.

A person's employment does not automatically establish every permission required by their job description.

A professional qualification does not automatically grant institutional authority.

A contractor MUST receive only explicitly approved access for the assigned engagement.

## 9. Roles and responsibilities

OmniEd MAY provide reusable role templates, but institutions MUST be able to define lawful local responsibilities.

Roles MUST have:

- Stable identifiers.
- Defined purpose.
- Scope.
- Applicable institution or organizational unit.
- Permitted actions.
- Prohibited actions where necessary.
- Effective period.
- Assignment authority.
- Review and revocation rules.

A role MUST NOT be interpreted as unrestricted authority.

Authorization MUST evaluate the actor, resource, action, institution, purpose, applicable relationships, attributes, policy and relevant contextual evidence.

Role-based access control MAY be combined with attribute-based and relationship-based authorization.

No role MUST automatically override ownership boundaries or constitutional requirements.

## 10. Delegation of authority

Delegation MUST be explicit.

Every delegation MUST identify:

- Delegating authority.
- Recipient.
- Institution.
- Organizational scope.
- Resource scope.
- Permitted actions.
- Purpose.
- Effective start and end times.
- Applicable restrictions.
- Revocation conditions.
- Supporting evidence.

A delegation MUST NOT exceed the authority of its issuer.

Delegated authority MUST NOT automatically be further delegated unless the governing policy explicitly permits it.

Delegation MUST be revocable.

Expired, revoked or invalid delegations MUST NOT authorize new operations.

The system MUST preserve the original delegator and delegation evidence when a recipient exercises delegated authority.

## 11. Decision authority and institutional workflows

OmniEd MUST support configurable institutional decision workflows.

Examples include:

- Admissions approval.
- Staff appointment approval.
- Academic result approval.
- Scholarship approval.
- Financial waiver approval.
- Procurement approval.
- Disciplinary decisions.
- Safeguarding escalation.
- Policy approval.
- Institutional record correction.
- Student transfer approval.

Each workflow MUST identify:

- Workflow definition and version.
- Owning institution.
- Initiating actor.
- Applicable resource.
- Required decision stages.
- Authorized decision-makers.
- Approval requirements.
- Rejection conditions.
- Escalation rules.
- Effective period.
- Decision evidence.
- Completion criteria.

A workflow's technical completion MUST NOT independently establish the legitimacy of a decision.

Every decision MUST be authorized under the applicable institutional policy.

## 12. Approval and decision states

Workflow implementations MUST define their own valid state transitions.

The platform SHOULD support common states such as:

- Draft.
- Submitted.
- Under review.
- Pending approval.
- Approved.
- Rejected.
- Returned for revision.
- Escalated.
- Withdrawn.
- Expired.
- Cancelled.
- Completed.

These states MUST NOT be assigned universal meanings without reference to the relevant workflow contract.

In particular:

- Submitted does not mean approved.
- Reviewed does not mean approved.
- Acknowledged does not mean accepted.
- Approved does not necessarily mean executed.
- Completed does not mean every downstream obligation has been fulfilled.

Indeterminate outcomes MUST trigger reconciliation rather than being interpreted as successful approval or confirmed rejection.

## 13. Separation of duties and conflicts of interest

OmniEd MUST support separation of duties.

The same person MUST NOT perform incompatible actions where the applicable institutional policy requires independent control.

Examples include:

- Requesting and approving the same high-value payment.
- Creating and independently approving a financial waiver.
- Submitting and finally approving an academic result where independent approval is required.
- Administering an investigation while controlling its independent review.
- Changing authorization policy and approving the resulting privileged access without independent oversight.

The architecture MUST support:

- Dual approval.
- Independent review.
- Conflict-of-interest declarations.
- Recusal.
- Temporary replacement.
- Approval delegation.
- Escalation.
- Evidence of policy exceptions.

A local administrator MUST NOT bypass mandatory separation-of-duties requirements through ordinary configuration.

## 14. Organizational changes and continuity

Organizational structures change over time.

OmniEd MUST support:

- Department creation.
- Department closure.
- Organizational restructuring.
- Leadership changes.
- Staff transfers.
- Position reassignment.
- Campus creation and closure.
- Institutional mergers.
- Institutional separation.
- Institutional succession.
- Governance body changes.

Organizational changes MUST be effective-dated.

Historical records MUST preserve the organization, authority and responsibility applicable when the original event occurred.

Changing the current department hierarchy MUST NOT silently rewrite historical record ownership, authorization decisions or approval evidence.

Institutional mergers and ownership transfers MUST follow applicable UEP ownership and data-exchange contracts.

## 15. Tenant, platform and institutional administration

OmniEd MUST maintain strict separation between:

1. Tenant administration.
2. Platform administration.
3. Institutional governance.
4. Organizational management.
5. Domain-specific operational authority.

A tenant administrator MAY manage approved tenant-level configuration but MUST NOT automatically gain access to every institution's authoritative records.

A platform administrator MAY maintain platform infrastructure but MUST NOT automatically gain institutional decision authority.

An institution administrator MAY manage approved organizational responsibilities but MUST NOT automatically acquire unrestricted access to all sensitive institutional data.

Privileged access MUST be separately authorized, monitored and audited.

## 16. External authorities and institutional relationships

Institutions MAY participate in external governance and regulatory arrangements.

Examples include:

- Education ministries.
- Examination boards.
- Accreditation bodies.
- Professional regulators.
- Local education authorities.
- Funding organizations.
- Institutional networks.
- Parent or umbrella organizations.

External participation MUST NOT automatically transfer record ownership or institutional authority.

External authorities MUST be represented through explicit, verifiable relationships, authority scope and applicable legal or policy basis.

Information exchange MUST follow UEP cross-institution data-exchange requirements.

## 17. Security, privacy and auditability

All governance and organizational operations MUST follow UEP security and privacy requirements.

OmniEd MUST:

- Apply least privilege.
- Enforce institutional boundaries.
- Protect staff and governance information.
- Limit access to sensitive records.
- Record appointment and authority changes.
- Preserve approval evidence.
- Audit privileged operations.
- Support revocation.
- Support access reviews.
- Preserve historical accountability.
- Prevent unauthorized privilege escalation.

Organizational information MUST NOT be treated as public merely because it describes an institutional structure.

Sensitive personnel and governance records require explicit classification and access controls.

## 18. Offline operation and synchronization

Offline operation MUST NOT create unrestricted governance authority.

An offline-capable workflow MUST identify:

- Permitted offline actions.
- Authorized actors.
- Applicable institution and organizational scope.
- Relevant authority evidence.
- Policy version.
- Validity period.
- Reconciliation requirements.

High-impact governance decisions MUST require online authorization or an explicitly approved high-assurance offline profile.

Offline decisions MUST retain provenance and remain subject to validation.

Conflicting or indeterminate decisions MUST be preserved for reconciliation.

## 19. Interoperability and portability

Institutional governance structures MUST be exportable and interoperable through versioned contracts.

Exports SHOULD preserve:

- Institution identifiers.
- Organizational unit identifiers.
- Governance body definitions.
- Position definitions.
- Appointment history.
- Membership history.
- Delegation records.
- Authority scope.
- Effective periods.
- Approval evidence.
- Provenance.
- Applicable contract versions.

An importing institution MUST NOT automatically inherit the source institution's authority assignments.

Imported organizational structures MUST be validated and explicitly accepted by the receiving institution.

## 20. Verification and conformance

Implementations MUST demonstrate the following scenarios:

1. A principal cannot access another institution's records merely because the principal holds a leadership position.
2. A tenant administrator cannot automatically access learner records.
3. A platform administrator cannot approve institutional academic or financial decisions by virtue of infrastructure access.
4. An expired appointment cannot authorize new operations.
5. A revoked delegation cannot authorize new operations.
6. A delegated actor cannot exceed the delegator's authority.
7. A department transfer preserves historical accountability.
8. A board member cannot access restricted records without explicit authorization.
9. A contractor cannot retain access after the approved engagement ends.
10. A person cannot approve an incompatible transaction where separation of duties applies.
11. An organizational restructure does not silently change historical record ownership.
12. An institution cannot use configuration to weaken UEP constitutional requirements.
13. An external authority cannot acquire ownership through ordinary data exchange.
14. An offline approval cannot be accepted without valid authority evidence.
15. An indeterminate workflow outcome cannot be silently represented as approval.
16. A revoked staff membership does not revoke unrelated memberships at other institutions.
17. All privileged governance changes produce accountable audit evidence.

Conformance evidence MUST include requirement mappings, test results, applicable policy versions and implementation limitations.

## 21. Dependencies and related architecture

This architecture depends on:

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Safeguarding Architecture.
- UEP-ADR-001 — Constitutional authority hierarchy.
- UEP-ADR-002 — Tenant and institutional ownership semantics.
- UEP-ADR-005 — Authorization policy evaluation and decision evidence.
- UEP-ADR-006 — Event ordering, idempotency and conflict semantics.
- UEP-ADR-007 — Offline authorization grants.
- UEP-ADR-009 — Privacy classification and retention.
- UEP-ADR-010 — Cross-institution data exchange authority.
- UEP-ADR-013 — Integration versioning and conformance.
- UEP-ADR-014 — Extension sandbox and permission model.

This document defines OmniEd's institutional governance implementation. It MUST NOT redefine or weaken UEP's universal contracts.

## 22. Open governance questions

The following require explicit governance resolution:

1. Which institutional governance templates should OmniEd provide initially?
2. Which decisions require mandatory independent approval?
3. Which appointment types require professional qualification verification?
4. What evidence is required for institutional leadership authority?
5. How should institutional succession be verified?
6. Which organizational changes require external regulatory notification?
7. Which governance records require restricted retention?
8. What is the minimum evidence required for delegated authority?
9. Which approval workflows require immutable quorum and voting evidence?
10. Which organizational templates may be published as interoperable profiles?

Unresolved questions MUST NOT be resolved through undocumented implementation assumptions.

## 23. Approval and change control

This document is proposed for architecture review.

Approval requires:

- Review by OmniEd architecture ownership.
- Review against UEP constitutional requirements.
- Cross-document consistency verification.
- Security and privacy review.
- Institutional governance review.
- Conformance test coverage.
- Formal approval by the designated governance authority.

Changes affecting UEP universal contracts MUST follow UEP governance and decision-control procedures.

Changes affecting OmniEd implementation MUST preserve compatibility with the applicable UEP version and conformance profile.

## 24. Final architectural rule

**Institutional structure establishes organizational responsibility, but authority to perform an action must always be explicitly granted, scoped, validated and accountable. No position, title, employment relationship, tenant role or technical privilege independently creates unrestricted institutional authority.**