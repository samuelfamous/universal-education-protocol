# OmniEd People, Identity, Admissions, Enrollment and Attendance Architecture

**Document ID:** OMNIED-ARCH-018
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Proposed architecture baseline; not formally approved
**Owner:** OmniEd people and institutional lifecycle architecture
**Approver:** OmniEd architecture governance authority; not yet assigned
**Authority scope:** OmniEd people, admissions, enrollment and attendance domains operating under UEP

---

## 1. Purpose

This document defines the architecture for people, institutional identity, admissions, enrollment, attendance and institutional lifecycle management within OmniEd.

It establishes a globally adaptable model for managing:

- Learners.
- Parents and guardians.
- Teachers and academic staff.
- Administrative staff.
- Applicants.
- Alumni.
- Contractors.
- Volunteers.
- External examiners.
- Institutional representatives.
- Other authorized participants.

The architecture MUST support individuals participating in multiple institutions, organizations and roles without collapsing their identities, memberships, relationships or permissions into one global institutional record.

## 2. Scope and boundaries

This document governs:

1. Person and identity representation.
2. Account association.
3. Institutional identity.
4. Identity verification and resolution.
5. Relationships and guardianship.
6. Applications and admissions.
7. Offers and admission decisions.
8. Enrollment and registration.
9. Program and course membership.
10. Attendance evidence.
11. Transfers and institutional lifecycle changes.
12. Withdrawal, completion, graduation and alumni status.
13. Historical record preservation.
14. External identity and institutional integrations.

UEP remains authoritative for foundational identity, relationship, tenancy, authorization, event, audit, privacy and interoperability contracts.

This document defines OmniEd domain behavior under those contracts.

## 3. Foundational principles

### 3.1 Person is not an account

A person exists independently of whether they have an OmniEd account.

An individual MUST be representable without requiring:

- Email address.
- Smartphone.
- Internet access.
- Government identification number.
- Personal device.
- Active login credentials.

An account is a mechanism for accessing the platform. It is not the person.

### 3.2 Person is not institutional membership

A person may have several independent institutional relationships.

For example, one individual may be:

- A learner at Institution A.
- A parent at Institution B.
- A teacher at Institution C.
- An alumnus of Institution D.
- A contractor for Institution E.

These relationships MUST be independently governed.

### 3.3 Membership is not universal authority

Membership at one institution MUST NOT grant access to another institution's records.

Leaving an institution MUST NOT automatically revoke unrelated memberships or relationships.

### 3.4 Identity matching is not proof of identity

A matching name, telephone number, email address or other attribute MUST NOT automatically establish that two records represent the same person.

Identity linking and merging require controlled evidence and authorization.

### 3.5 Historical institutional truth must be preserved

Withdrawal, transfer, graduation or account closure MUST NOT silently erase legitimate historical academic, financial, safeguarding or audit records.

## 4. Canonical people and identity vocabulary

| Concept | Meaning |
|---|---|
| Person | A real-world individual represented by governed identity records |
| Identity attribute | A name, date, contact detail or other identity-related fact |
| Identity evidence | Information used to support identity verification |
| Account | A platform access identity |
| Credential | Authentication material associated with an account or principal |
| Institutional identity | A governed representation of a person within an institution |
| Membership | A person's authorized participation in an institution |
| Relationship | A governed connection between people or between a person and an entity |
| Applicant | A person participating in an admission process |
| Admission decision | An authorized institutional outcome on an application |
| Enrollment | Formal registration in an institution, program or academic context |
| Attendance evidence | Evidence about participation or presence in a defined activity |
| Withdrawal | An authorized ending or suspension of a defined institutional participation |
| Alumni status | A governed relationship following a qualifying completion or award |

## 5. Person representation

A person record SHOULD support:

- Stable internal person identifier.
- Legal name where applicable.
- Preferred name.
- Alternative names.
- Multilingual names.
- Date of birth where lawfully required.
- Contact attributes.
- Identity evidence references.
- Relevant accessibility or communication preferences.
- Record provenance.
- Verification status.
- Data classification.
- Record lifecycle status.

The platform MUST NOT assume that every individual has a government-issued identifier.

Missing information MUST be represented explicitly rather than replaced with fabricated or shared identifiers.

Names MUST support multiple scripts, ordering conventions, transliteration and culturally appropriate representation.

A preferred name MUST NOT silently overwrite a legally authoritative name where the distinction is required.

## 6. Person, account and credential separation

A person MAY have:

- No platform account.
- One active account.
- Multiple authorized accounts under separate security arrangements.
- Different credentials over time.
- Institutional access through an approved delegated process.

The platform MUST maintain explicit associations between people and accounts.

An account MUST NOT automatically inherit every relationship held by the person.

Account recovery, credential rotation, suspension or deletion MUST NOT silently delete the underlying person or institutional records.

A shared device or shared family email address MUST NOT establish that multiple users are the same person.

## 7. Identity verification and assurance

Identity verification MUST be appropriate to the operation's risk and applicable legal requirements.

Possible evidence includes:

- Institution-issued identifiers.
- Government identity documents.
- Passport or travel document.
- Verified contact channels.
- In-person verification.
- Authorized guardian confirmation.
- External identity provider evidence.
- Other approved local methods.

The platform MUST record:

- Verification method.
- Verifying authority.
- Verification date.
- Evidence reference.
- Assurance level or outcome.
- Expiration or revalidation requirement.
- Applicable policy version.
- Responsible actor.

A verified email address MUST NOT automatically establish legal identity.

A successful document check MUST NOT automatically establish authorization for a particular institutional action.

## 8. Identity resolution, duplicate detection and record merging

OmniEd SHOULD support controlled identity resolution.

Potential duplicate signals MAY include:

- Name similarity.
- Date of birth.
- Contact information.
- Institution identifiers.
- Government identifiers where lawful.
- Existing verified relationships.
- Other approved evidence.

Automated matching MUST be treated as a candidate relationship, not proof of identity.

### 8.1 Merge controls

A merge MUST:

- Be authorized.
- Preserve original person identifiers.
- Preserve source records.
- Record the reason.
- Identify the approving actor.
- Preserve provenance.
- Preserve institutional ownership.
- Resolve conflicting attributes explicitly.
- Maintain an auditable merge relationship.

High-impact identity merges SHOULD require independent review.

### 8.2 Split and correction

Where two people were incorrectly merged, the platform MUST support controlled separation.

A split MUST preserve historical evidence and establish which records belong to each resulting identity.

The platform MUST NOT silently rewrite unrelated institutional records.

## 9. Institutional identity and membership

A person may have separate institutional identities or memberships.

Each membership MUST identify:

- Person.
- Institution.
- Membership type.
- Effective date.
- Expiry date where applicable.
- Status.
- Responsible authority.
- Relevant role or participation category.
- Authorization relationships.
- Provenance.
- Revocation or termination evidence.

Membership status SHOULD distinguish:

- Invited.
- Pending.
- Active.
- Suspended.
- Expired.
- Withdrawn.
- Terminated.
- Archived.

An institution MUST NOT modify another institution's membership records merely because both share a tenant.

## 10. Relationships and guardianship

OmniEd MUST support distinct relationship categories.

Examples include:

- Parent.
- Legal guardian.
- Temporary guardian.
- Emergency contact.
- Caregiver.
- Authorized pickup person.
- Financial sponsor.
- Household member.
- Institutional representative.
- Authorized delegate.

A relationship MUST identify its scope, source, effective period, verification state and responsible authority.

### 10.1 Relationship is not permission

A parent relationship MUST NOT automatically grant every permission relating to a learner.

The platform MUST distinguish:

- Relationship recognition.
- Access to academic information.
- Access to financial information.
- Consent authority.
- Medical or emergency authority.
- Safeguarding authority.
- Pickup authorization.
- Other delegated actions.

Each permission MUST be independently evaluated.

### 10.2 Guardian and pickup authority

Pickup authorization MUST be explicit, learner-specific, institution-specific, time-bounded where appropriate and revocable.

A parent or guardian relationship alone MUST NOT be treated as proof that a person is authorized to collect a learner in every circumstance.

Temporary authorization MUST preserve:

- Authorizing person.
- Authorized recipient.
- Learner.
- Institution.
- Applicable time period.
- Permitted action.
- Verification evidence.
- Revocation status.

Safeguarding requirements remain governed by UEP and the OmniEd Safeguarding Architecture.

## 11. Applicant representation

An applicant is a person participating in an institutional admission process.

An applicant record MUST remain distinct from an enrolled learner membership.

An applicant MAY exist without:

- A verified platform account.
- A national identifier.
- A personal email address.
- A smartphone.
- A completed document set.

Applications MUST preserve the source and authority of submitted information.

Application evidence MUST be scoped to the admission purpose.

## 12. Admissions architecture

Admissions MUST support institution-specific eligibility and decision processes.

A typical admission lifecycle MAY include:

1. Draft application.
2. Submitted.
3. Initial validation.
4. Under review.
5. Additional information requested.
6. Eligibility assessment.
7. Decision pending.
8. Offered.
9. Rejected.
10. Waitlisted.
11. Accepted by applicant.
12. Declined by applicant.
13. Admission conditions pending.
14. Eligible for enrollment.
15. Closed or withdrawn.

Institutions MAY define alternative workflows.

### 12.1 Admission decisions

An admission decision MUST identify:

- Application.
- Applicant.
- Institution.
- Program or intake.
- Decision.
- Decision authority.
- Decision date.
- Applicable policy version.
- Evidence.
- Conditions.
- Review or appeal options.
- Provenance.

A recommendation MUST NOT be presented as an official admission decision.

A fee payment MUST NOT automatically establish admission.

An offer MUST NOT automatically establish enrollment.

## 13. Application documents and evidence

Applications MAY include:

- Academic records.
- Identity documents.
- Previous qualifications.
- Recommendations.
- Portfolio evidence.
- Language proficiency.
- Eligibility declarations.
- Supporting statements.
- Other institutionally approved evidence.

Each document MUST have a declared purpose, source, verification status, retention requirement and access policy.

The platform MUST distinguish:

- Submitted.
- Received.
- Validated.
- Verified.
- Rejected.
- Expired.
- Superseded.

A document upload MUST NOT automatically mean the document is verified.

Sensitive identity documents MUST NOT be exposed to every admissions participant.

## 14. Enrollment architecture

Enrollment is a governed institutional registration process.

It MUST be separate from application, admission, fee payment and account creation.

An enrollment record SHOULD identify:

- Enrollment ID.
- Person.
- Institution.
- Program.
- Academic period.
- Enrollment category.
- Effective date.
- Applicable conditions.
- Status.
- Approving authority.
- Source admission decision.
- Provenance.

The platform SHOULD support enrollment at different levels:

- Institution.
- Campus.
- Program.
- Course.
- Subject.
- Section.
- Cohort.
- Academic period.
- Training or qualification pathway.

The institution MUST define which enrollment levels are authoritative.

## 15. Enrollment lifecycle

The enrollment lifecycle MAY include:

- Prepared.
- Pending conditions.
- Approved.
- Active.
- Deferred.
- Suspended.
- Transferred.
- Withdrawn.
- Completed.
- Graduated.
- Expired.

Not every institution must use every state.

A state transition MUST identify the responsible authority and preserve its effective date.

The system MUST distinguish enrollment approval from actual participation.

A payment transaction MUST NOT automatically create an active enrollment unless the institution's approved workflow explicitly establishes that relationship.

## 16. Program, course and class membership

A learner may be enrolled in an institution but not yet assigned to a particular course or section.

The platform MUST distinguish:

- Institutional enrollment.
- Program enrollment.
- Course registration.
- Subject registration.
- Class or section assignment.
- Cohort membership.
- Activity participation.

Each membership MUST have its own scope and lifecycle.

A change to one course registration MUST NOT silently modify the learner's other enrollments.

## 17. Attendance architecture

Attendance records represent evidence about participation or presence within a defined context.

OmniEd MUST distinguish:

- Scheduled activity.
- Expected participant.
- Attendance observation.
- Check-in.
- Check-out.
- Presence status.
- Absence status.
- Remote participation.
- Excused absence.
- Late arrival.
- Correction.
- Approval.
- Attendance summary.

An attendance record SHOULD identify:

- Attendance record ID.
- Person.
- Institution.
- Activity, course or session.
- Relevant date and time.
- Recording actor or device.
- Observation method.
- Source.
- Status.
- Authorization context.
- Provenance.
- Correction history.

### 17.1 Attendance is evidence, not unquestionable truth

A QR scan, biometric event, device location, manual entry or automated observation MUST NOT automatically be treated as conclusive proof of continuous presence or supervision.

The institution MUST define the reliability and limitations of each attendance method.

Attendance corrections MUST preserve the original evidence and correction authority.

### 17.2 Attendance and safeguarding are separate

Attendance recording MUST NOT replace safeguarding supervision or learner handover.

A learner marked present MUST NOT automatically be considered safely transferred to an authorized adult.

A check-out event MUST NOT be treated as completed pickup without the applicable safeguarding verification and handover evidence.

## 18. Attendance methods and device evidence

Attendance MAY be recorded through:

- Authorized staff entry.
- Learner check-in.
- Classroom device.
- Approved access-control system.
- Approved offline device.
- External institutional system.
- Other institutionally authorized mechanisms.

Device identity MUST be distinct from human identity.

A device-generated attendance event MUST preserve device provenance and applicable integrity evidence.

Device location or network presence MUST NOT independently establish attendance authority.

Biometric attendance MUST undergo specific legal, privacy, necessity and proportionality review before deployment.

## 19. Transfers between institutions

A transfer MUST preserve the distinction between:

- Ending one institutional membership.
- Creating another institutional membership.
- Sharing academic records.
- Transferring record ownership.
- Recognizing external qualifications.

A transfer MUST NOT automatically move every record or permission from the source institution to the destination institution.

The source institution remains responsible for records it owns unless a governed ownership transfer occurs.

The receiving institution MUST independently determine admission, enrollment and recognition decisions.

## 20. Withdrawal, suspension and termination

Withdrawal and suspension MUST be scoped to the relevant membership or enrollment.

A person who leaves Institution A MUST retain unrelated membership at Institution B.

The platform MUST define the effect of withdrawal on:

- Current access.
- Pending workflows.
- Course registrations.
- Attendance.
- Financial obligations.
- Academic records.
- Safeguarding responsibilities.
- Delegations.
- Credentials.
- Data retention.

Terminating a membership MUST revoke associated permissions and sessions according to the applicable security policy.

It MUST NOT automatically delete legitimate historical records.

## 21. Completion, graduation and alumni status

Completion and graduation MUST be distinct governed outcomes.

The platform MUST distinguish:

- Course completion.
- Program completion.
- Academic eligibility.
- Graduation approval.
- Qualification award.
- Alumni relationship.

Graduation MUST require the applicable academic authority and supporting evidence.

Alumni status SHOULD be represented as a separate relationship with its own permissions and lifecycle.

Alumni status MUST NOT automatically preserve access to restricted learner or staff records.

## 22. Multi-institution and multi-role participation

OmniEd MUST support individuals participating in multiple institutions simultaneously.

Examples include:

- A parent with children at different schools.
- A teacher employed by two institutions.
- A university student who also teaches part-time.
- A learner enrolled in multiple programs.
- An alumnus who becomes a staff member.
- A contractor serving several institutions.

Each relationship and membership MUST retain its own authority scope.

Revocation in one institution MUST NOT silently revoke unrelated memberships.

A single account may provide access to multiple approved contexts, but authorization MUST be evaluated separately for each context and resource.

## 23. International identity and enrollment

OmniEd MUST support international and jurisdictionally diverse identity conditions.

The platform MUST NOT require a universal government identifier.

It SHOULD support:

- Multiple name scripts.
- Transliteration.
- Alternative date representations.
- Different calendar systems where relevant.
- Multiple citizenship or residency evidence where lawful.
- Missing or unavailable documentation.
- Different guardian and consent arrangements.
- Cross-border educational history.
- International applicant pathways.

Jurisdiction-specific age thresholds, consent rules and identity requirements MUST be represented through approved profiles rather than universal assumptions.

## 24. Privacy and protection of minors

People, admissions, enrollment and attendance data MUST be protected according to UEP privacy and safeguarding requirements.

The platform MUST apply:

- Data minimization.
- Purpose limitation.
- Role and relationship-aware authorization.
- Sensitive data classification.
- Retention controls.
- Secure document handling.
- Audit evidence.
- Age-appropriate access.
- Jurisdiction-specific consent and guardian rules.

A guardian MUST NOT automatically gain unrestricted access to all information about a learner.

Sensitive safeguarding and counselling records MUST remain separately governed.

## 25. Offline and low-bandwidth operation

The architecture SHOULD support institutions with limited connectivity and shared or low-cost devices.

Offline capabilities MAY include:

- Local applicant data capture.
- Enrollment preparation.
- Attendance evidence capture.
- Locally available authorized rosters.
- Deferred document synchronization.
- Offline identity verification under an approved profile.

Offline operations MUST preserve:

- Unique record identity.
- Source and device provenance.
- Local timestamps and uncertainty.
- Authorization evidence.
- Synchronization state.
- Conflict evidence.

A locally recorded attendance event MUST NOT automatically become authoritative institutional truth.

On reconnection, the receiving domain MUST validate identity, authorization, ownership, integrity, duplicates and applicable domain rules.

## 26. Data quality and lifecycle governance

People and institutional lifecycle records MUST support:

- Data quality validation.
- Controlled corrections.
- Duplicate detection.
- Provenance.
- Versioning.
- Historical preservation.
- Retention.
- Deletion where lawful.
- Access review.
- Auditability.

Corrections MUST NOT silently rewrite historical institutional decisions.

The platform MUST distinguish inaccurate data from disputed data and from data that is no longer current.

## 27. Interoperability and external identity systems

OmniEd MAY integrate with:

- Government education systems.
- National student registries.
- Examination authorities.
- Identity providers.
- Learning platforms.
- Student information systems.
- External enrollment systems.
- Approved attendance systems.
- Qualification registries.

External identifiers MUST be stored with their issuing authority and scope.

An external identity match MUST NOT automatically merge two internal person records.

An external enrollment or attendance message MUST be validated before it becomes authoritative OmniEd evidence.

## 28. Reporting and analytics

People and institutional lifecycle analytics MAY include:

- Applicant conversion.
- Enrollment counts.
- Retention.
- Withdrawal.
- Attendance patterns.
- Completion rates.
- Graduation.
- Alumni engagement.

Reports MUST identify their definitions, time periods, data sources, freshness and limitations.

Predictive indicators MUST NOT silently become admission, enrollment, disciplinary or safeguarding decisions.

Small-group statistics and demographic breakdowns MUST be assessed for re-identification risk.

## 29. Security and institutional continuity

The implementation MUST protect against:

- Unauthorized person merging.
- Account takeover.
- Forged enrollment.
- Unauthorized guardian association.
- Membership privilege escalation.
- Cross-institution access.
- Attendance manipulation.
- Document substitution.
- Unauthorized record export.
- Uncontrolled credential retention.
- Unauthorized lifecycle transitions.

Institutional recovery MUST preserve membership and enrollment history.

Recovery MUST NOT reactivate revoked permissions or create duplicate enrollment records.

## 30. Verification and conformance

The implementation MUST demonstrate the following scenarios:

1. A person can exist without an account.
2. A person can participate in multiple institutions independently.
3. Revoking Institution A membership does not revoke Institution B membership.
4. A shared email address does not automatically merge two people.
5. Similar names do not establish identity equivalence.
6. An unauthorized actor cannot merge person records.
7. A controlled identity split preserves provenance.
8. A parent relationship does not automatically grant every learner permission.
9. Pickup authorization is separate from guardian relationship.
10. An application is not automatically an admission decision.
11. An offer is not automatically enrollment.
12. Fee payment does not automatically create enrollment without approved policy.
13. A course registration does not silently modify other enrollments.
14. Attendance scan does not establish continuous presence.
15. Attendance check-out does not establish completed safeguarding handover.
16. An offline attendance event is validated before acceptance.
17. A teacher's membership at one institution does not grant access to another.
18. A tenant administrator does not automatically read all institutional people records.
19. Withdrawal preserves legitimate academic and financial history.
20. Graduation requires authorized academic approval.
21. Alumni status does not automatically grant learner access.
22. External identity matches do not silently merge person records.
23. Missing government identification does not prevent all lawful registration.
24. Sensitive identity documents are not disclosed to unauthorized staff.
25. Restored backups do not reactivate revoked memberships.

Independent implementations MUST demonstrate the applicable people and lifecycle contracts without depending on OmniEd private internals.

## 31. Alternatives considered

### 31.1 One global user record per person

Rejected because a single global account or user record cannot safely represent independent institutional relationships, identities and authority.

### 31.2 Treat account creation as enrollment

Rejected because account access and institutional registration are separate processes.

### 31.3 Treat parent relationship as universal guardian permission

Rejected because legal authority, consent, access and pickup permissions have different scopes and requirements.

### 31.4 Treat attendance scans as definitive presence

Rejected because different methods have different assurance levels and limitations.

### 31.5 Delete records when a learner leaves

Rejected because legitimate academic, financial, safeguarding and audit records may require continued preservation.

## 32. Consequences

### Positive consequences

- Accurate person and account separation.
- Support for multiple institutional relationships.
- Stronger admissions integrity.
- Clear enrollment lifecycle.
- More reliable attendance evidence.
- Safer guardian and pickup authority.
- Better international compatibility.
- Stronger privacy and safeguarding.
- Historical academic and institutional continuity.

### Costs and trade-offs

- More complex identity resolution.
- Separate membership and enrollment lifecycle management.
- More detailed authorization rules.
- Additional verification and review workflows.
- More complex institutional transfers.
- Additional privacy and retention governance.

These costs are necessary to support real-world institutional complexity without collapsing authority boundaries.

## 33. Open questions requiring governance

1. Which identity assurance levels should be defined for different institutional operations?
2. Which identity verification providers and methods should be supported?
3. What minimum evidence is required for person-record merging?
4. Which age and guardian profiles should be supported first?
5. What attendance evidence profiles should be available?
6. Which biometric attendance use cases, if any, are permissible under applicable jurisdictions?
7. Which application and enrollment lifecycle templates should be supplied?
8. Which external student registries should be integrated first?
9. What data retention profiles apply to withdrawn, graduated and rejected applicants?
10. Which offline identity and attendance capabilities may be enabled for each risk class?
11. What transfer evidence is required for different institutional relationships?
12. Which membership and enrollment records require additional independent approval?

These questions remain open and MUST NOT be represented as approved policy.

## 34. Dependencies and related architecture

### UEP dependencies

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Safeguarding Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-002 — Tenant and Institutional Ownership Semantics.
- UEP-ADR-003 — Mandatory Classroom Safeguarding Terminal Coverage.
- UEP-ADR-004 — Canonical Command, Event and Query Envelope.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-010 — Cross-Institution Data Exchange Authority.
- UEP-ADR-016 — Data Portability and Export Format.

### OmniEd dependencies

- OmniEd Institutional Governance and Organization Architecture.
- OmniEd Data Architecture and Information Governance.
- OmniEd Learning, Curriculum and Instructional Delivery Architecture.
- OmniEd Assessment, Academic Records, Examinations and Qualifications Architecture.
- OmniEd Financial Architecture.
- OmniEd Workflow and Case Management Architecture.
- OmniEd API and Integration Architecture.
- OmniEd Notification and Communication Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Multilingual and International Education Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.

## 35. Approval and change control

This document is proposed for architecture review.

It is not formally approved.

Approval requires:

- UEP consistency review.
- People and identity domain review.
- Admissions and enrollment review.
- Attendance and safeguarding review.
- Privacy and security review.
- Jurisdictional review.
- Conformance review.
- Governance approval by the designated authority.
- Recorded approval evidence.
- Version and change history.

No implementation may claim formal conformance solely because it follows this draft.

## 36. Final architectural rule

**OmniEd manages people as individuals with independently governed identities, relationships and institutional memberships—not as single global accounts.**

A person is not an account. An account is not a membership. A relationship is not permission. An application is not admission. Admission is not enrollment. Attendance evidence is not proof of safeguarding handover. Withdrawal is not deletion of legitimate institutional history.

Every lifecycle transition MUST preserve authority, ownership, provenance, privacy, authorization and historical integrity.