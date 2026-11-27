# OmniEd Assessment, Academic Records, Examinations and Qualifications Architecture

| Field | Value |
|---|---|
| Document ID | OMNIED-ARCH-ASSESSMENT-ACADEMIC-RECORDS-EXAMINATIONS-QUALIFICATIONS |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Proposed; not approved |
| Authority scope | OmniEd platform architecture, subject to UEP constitutional and protocol requirements |
| Owner | OmniEd architecture |
| Approver | OmniEd architecture governance authority; not yet assigned |
| Date proposed | 2026-11-18 |
| Related standard | Universal Education Protocol (UEP) |

## 1. Purpose

This document defines the architecture for assessment, examinations, marking, grading, moderation, academic decisions, academic records, credits, awards, certificates, qualifications, transcripts and related credentials within OmniEd.

Its purpose is to ensure that academic outcomes are:

- Traceable to their underlying evidence.
- Issued by an identifiable and authorized academic authority.
- Interpretable across institutions, education systems and jurisdictions.
- Protected against unauthorized alteration, fabrication and disclosure.
- Correctable without silently destroying historical evidence.
- Portable without automatically transferring ownership or authority.
- Reliable in online, offline and low-bandwidth environments.
- Accessible to learners with different needs and circumstances.
- Independent of any single grading system, examination provider or education framework.

The central architectural principle is:

**An assessment result becomes an official academic record only through an authorized institutional or external issuing process defined by the applicable academic authority.**

A score, submission, automated calculation, AI recommendation, examination-provider response or user-interface display does not independently establish an official academic result.

## 2. Scope

This architecture covers:

1. Assessment design and approval.
2. Assessment publication and availability.
3. Learner attempts and submissions.
4. Marking and scoring.
5. Grade calculation and interpretation.
6. Moderation and approval.
7. Examination administration and integrity.
8. Academic decisions and appeals.
9. Official academic records.
10. Credits and academic progression.
11. Awards, certificates and qualifications.
12. External examination and qualification providers.
13. Transcripts and academic statements.
14. Corrections, reversals and supersession.
15. Academic record portability and verification.
16. Privacy, retention and data rights.
17. Offline assessment and synchronization.
18. AI-assisted academic processes.
19. Academic reporting and analytics.
20. Interoperability and conformance.

This document does not establish one mandatory grading scale, curriculum, examination format, qualification framework or academic progression model.

## 3. Architectural boundaries

### 3.1 UEP responsibilities

UEP governs the technology-independent contracts and invariants for:

- Identity and institutional ownership.
- Authentication and authorization.
- Events and audit evidence.
- Record provenance and integrity.
- Offline authorization and synchronization.
- Policy evaluation.
- Data exchange and interoperability.
- Privacy and retention.
- Versioning and conformance.

UEP does not prescribe a universal grading scale or decide whether a particular learner has satisfied an institution's academic requirements.

### 3.2 OmniEd responsibilities

OmniEd implements the education-domain architecture for:

- Assessment workflows.
- Examination administration.
- Marking and moderation.
- Grade calculation.
- Academic approvals.
- Academic records and transcripts.
- Credits and progression.
- Awards and qualification records.
- Academic appeals and corrections.
- Academic interfaces and institutional workflows.

OmniEd must apply UEP authority, security, privacy, provenance and interoperability contracts.

### 3.3 External authority

An external examination board, university, professional body, awarding organization or other recognized issuer may retain authority over the qualifications and results it issues.

OmniEd may receive, store, verify, present or exchange such evidence. It must not represent itself as the issuing authority unless it has independently been granted that authority.

## 4. Foundational academic concepts

The following concepts must remain distinct.

| Concept | Meaning |
|---|---|
| Learning objective | A defined educational outcome or capability |
| Assessment instrument | The method or material used to assess learning |
| Assessment instance | A specific assessment offered under defined conditions |
| Attempt | A learner's participation in an assessment instance |
| Submission | Evidence submitted for evaluation |
| Response | A learner's answer or contribution |
| Evidence | Material used to support an academic evaluation |
| Score | A measured result under a defined scoring method |
| Grade | An interpreted academic outcome under a defined grading scheme |
| Moderation | A controlled review of marking or grading consistency |
| Academic decision | An authorized determination about an academic matter |
| Academic record | An authoritative record of an academic event or outcome |
| Credit | A recognized unit of academic achievement or study |
| Award | A formal recognition granted by an authorized issuer |
| Certificate | A document or digital representation attesting to a stated outcome |
| Qualification | A recognized award or credential under a defined framework or authority |
| Credential | A verifiable representation of an asserted achievement, status or qualification |
| Transcript | An authorized statement of a learner's academic record |

These terms must not be treated as interchangeable database labels.

For example:

- A submission is not a score.
- A score is not necessarily a grade.
- A grade is not necessarily an approved academic decision.
- A course-completion certificate is not automatically a formal qualification.
- A transcript is a representation of academic records, not necessarily the underlying authoritative records themselves.

## 5. Education framework neutrality

OmniEd must support multiple academic systems without requiring institutions to adopt a single grading model.

Supported models may include:

- Percentages.
- Letter grades.
- Grade points.
- Pass/fail.
- Competency-based assessment.
- Rubric-based assessment.
- Standards-based grading.
- Practical and performance assessment.
- Oral examinations.
- Portfolios.
- Project assessment.
- External examinations.
- Vocational and professional assessment.
- Institution-defined assessment frameworks.

An institution may use more than one model across programs, subjects, courses or academic periods.

Every result must retain enough context to interpret its meaning.

A value such as `85` is insufficient without its scoring context. It might mean 85 out of 100, 85 points on a different scale, or a value under a framework-specific scheme.

## 6. Assessment design and governance

Every assessment instrument must have an identifiable owner and defined purpose.

Where applicable, its specification should include:

- Assessment identifier.
- Assessment title and description.
- Owning institution.
- Subject, course, program or learning objective.
- Assessment type.
- Intended learner population.
- Assessment framework and version.
- Instructions and submission requirements.
- Marking scheme or rubric.
- Maximum score and scoring units.
- Weighting rules.
- Time limits and availability.
- Permitted resources.
- Accessibility accommodations.
- Language requirements.
- Academic integrity requirements.
- Approval authority.
- Effective period.
- Version and change history.

Assessment publication must be governed by institutional policy.

A draft assessment must not be represented as an approved, published assessment.

Changes to an assessment after publication must preserve the version under which existing attempts were made.

## 7. Assessment lifecycle

OmniEd must support an explicit assessment lifecycle.

A typical lifecycle is:

1. Designed.
2. Submitted for approval.
3. Approved.
4. Published.
5. Available.
6. Attempted.
7. Submitted.
8. Receipt recorded.
9. Marked.
10. Moderated, where required.
11. Approved.
12. Released.
13. Appealed, where applicable.
14. Corrected or superseded, where authorized.
15. Archived under applicable retention rules.

Not every assessment requires every stage. The applicable academic policy determines which stages are mandatory.

The system must not infer that publication, submission, marking or receipt constitutes final academic approval.

## 8. Attempts and submissions

Every attempt and submission must have a distinct identity.

The architecture must support:

- First attempts.
- Multiple permitted attempts.
- Retakes.
- Resubmissions.
- Late submissions.
- Partial submissions.
- Interrupted attempts.
- Withdrawn attempts.
- Group submissions.
- Individual submissions.
- Oral and practical assessments.
- Portfolio-based evidence.
- Offline submissions.

The relationship between an attempt and its submissions must be explicit.

A resubmission must not silently replace the original submission.

Where group work is assessed, the system must distinguish group evidence from individual contribution and individual outcomes.

An assessment policy must define the treatment of incomplete, late, interrupted and invalid attempts.

## 9. Marking and scoring

Marking must be traceable to:

- The assessment instance.
- The applicable assessment version.
- The attempt and submission.
- The marking scheme or rubric version.
- The assessor or marking service.
- The marking date and relevant timestamps.
- The resulting score or evaluation.
- Supporting evidence and comments, where permitted.

The system must preserve the distinction between:

- Raw score.
- Maximum available score.
- Calculated percentage.
- Weighted score.
- Grade.
- Competency outcome.
- Final approved result.

A score must never be interpreted without its scoring scheme.

Where multiple markers participate, the system must preserve individual marking evidence and the authorized resolution process.

## 10. Grade calculation and interpretation

Grade calculation must use explicit, versioned rules.

The calculation context should identify:

- Grading scheme.
- Scheme version.
- Assessment weights.
- Component scores.
- Missing-data treatment.
- Retake rules.
- Grade replacement rules.
- Minimum thresholds.
- Rounding method.
- Precision requirements.
- Effective academic period.
- Applicable policy.

Implementations must avoid floating-point arithmetic where it could produce incorrect financial-style precision or academic boundary outcomes.

Exact decimal or suitable rational representations should be used for calculations requiring deterministic results.

Changes to grading rules must not silently reinterpret historical results.

If an institution changes a grading scheme, OmniEd must preserve the original result and the scheme that governed it. Any authorized recalculation must create a separately traceable result with its own policy version, rationale and approval.

## 11. Moderation and quality assurance

Moderation is a controlled academic review, not an informal edit to a grade.

The system must support applicable moderation methods, including:

- Second marking.
- Blind marking.
- Sampling.
- External moderation.
- Rubric consistency review.
- Statistical review.
- Practical assessment review.
- Examination-board review.

Moderation evidence must identify:

- Original marking.
- Moderator.
- Scope of review.
- Applicable criteria.
- Findings.
- Recommended changes.
- Final decision authority.
- Decision timestamp.
- Relevant policy version.

A moderator's recommendation does not automatically become an official result.

The institution must define who may approve moderation outcomes and whether additional review is required.

## 12. Academic decision authority

Academic decisions must be attributable to an authorized person, body or external issuing authority.

Possible responsibilities include:

- Assessment author.
- Assessment approver.
- Examiner.
- Marker.
- Moderator.
- Course instructor.
- Department head.
- Examination board.
- Academic committee.
- Registrar.
- Qualification issuer.
- Appeals authority.

These roles must not automatically be treated as equivalent.

For example, a teacher may be authorized to mark an assessment without being authorized to approve a final qualification.

An institution must define its own decision-authority matrix within the boundaries of UEP authorization requirements.

### 12.1 Separation of duties

Where risk and institutional policy require it, the person who marks an assessment must not be the sole person approving the final outcome.

High-impact decisions should support independent review and appropriate separation of duties.

Platform administrators, infrastructure administrators and application support personnel must not gain academic decision authority merely because they can administer the technology.

### 12.2 External issuers

An external examination board or qualification issuer retains the authority assigned to it.

OmniEd must preserve the issuer's identity and the basis on which the external result was accepted or recorded.

## 13. Examination administration and integrity

OmniEd must support examination workflows appropriate to the institution and examination type.

These may include:

- Examination registration.
- Eligibility checks.
- Examination scheduling.
- Candidate identity verification.
- Secure examination materials.
- Examination-room assignment.
- Invigilation.
- Accommodations.
- Attendance and incident recording.
- Submission and collection.
- Marking and moderation.
- Results approval and release.
- Appeals and misconduct procedures.

Examination controls must be proportionate to the risk and applicable policy.

OmniEd must not assume that continuous biometric monitoring, invasive surveillance or unrestricted device monitoring is necessary for every examination.

Where identity verification is required, the method, purpose, evidence, retention and appeal process must be defined.

Examination integrity controls must not override safeguarding, accessibility, privacy or applicable legal requirements.

## 14. Examination materials and chain of custody

Restricted examination materials must have controlled ownership, access and lifecycle.

Where required, the system must record:

- Material identifier and version.
- Issuing authority.
- Authorized recipients.
- Distribution and access events.
- Secure storage requirements.
- Examination release conditions.
- Collection or return.
- Reported compromise.
- Destruction or retention outcome.

A digital access log alone does not prove that a physical examination paper remained secure.

Institutions must define appropriate physical and digital controls for their examination environments.

## 15. Academic integrity, misconduct and appeals

Academic integrity incidents must use controlled institutional workflows.

Possible incidents include:

- Suspected plagiarism.
- Unauthorized collaboration.
- Examination-material disclosure.
- Impersonation.
- Unauthorized assistance.
- Submission tampering.
- Examination disruption.
- Evidence of coercion or misconduct.

An allegation must not automatically become a finding of misconduct.

The system must distinguish:

1. Incident observation.
2. Allegation.
3. Investigation.
4. Evidence collection.
5. Response from the affected learner, where applicable.
6. Authorized determination.
7. Appeal.
8. Final resolution.

Evidence must be protected against unauthorized access and alteration.

Academic appeal processes must be independent enough to provide meaningful review under the applicable institutional policy.

A learner must not lose the ability to challenge a result merely because a result has been published.

## 16. Official academic records

An official academic record is an institutional or external authority record established through an authorized process.

Every authoritative record must preserve, as applicable:

- Record identifier.
- Subject person identifier.
- Record-owning institution identifier.
- Issuing authority.
- Academic period.
- Program, course or assessment context.
- Result or decision.
- Applicable framework and version.
- Applicable policy and version.
- Source evidence references.
- Authorizing actor or body.
- Relevant timestamps.
- Provenance.
- Integrity evidence.
- Current lifecycle status.
- Correction or supersession relationships.

Every authoritative institutional record must identify its `record_owner_institution_id`.

The organization hosting the platform, processing the record or providing the technology does not thereby become its academic owner or issuing authority.

A platform administrator must not be able to fabricate or alter an official academic record by virtue of technical privilege.

## 17. Academic record corrections and supersession

Academic corrections must preserve history.

A correction must not silently overwrite the original result.

A correction process should capture:

- Original record identifier.
- Corrected record or decision.
- Reason for correction.
- Supporting evidence.
- Requesting actor.
- Reviewing and approving authority.
- Applicable policy.
- Effective time.
- Recorded time.
- Supersession relationship.
- Notification or disclosure obligations.

The original record remains part of the historical evidence unless lawful retention or disposition rules require otherwise.

A correction is distinct from an appeal.

An appeal challenges an academic decision through an authorized review process. A correction addresses an established error or authorized change. The two processes may be related but must not be collapsed into one generic status.

## 18. Credits and academic progression

OmniEd must support multiple credit and progression models.

These may include:

- Course credits.
- Semester or term credits.
- Credit hours.
- Competency units.
- Vocational units.
- Professional development credits.
- Institution-defined units.
- Recognition of prior learning.

Credit must preserve its framework, level, issuer, amount, applicable period and relevant conditions.

Progression decisions must be made under authorized academic policy.

A learner's accumulated credits do not automatically establish eligibility for a qualification unless the relevant issuer's requirements have been satisfied.

## 19. Awards, certificates and qualifications

OmniEd must distinguish among:

- Course-completion statements.
- Participation certificates.
- Attendance certificates.
- Institution-issued awards.
- Academic degrees.
- Vocational qualifications.
- Professional qualifications.
- External examination credentials.
- Digital badges.
- Micro-credentials.
- Other jurisdiction-specific credentials.

A certificate is not automatically a recognized qualification.

A qualification record should preserve, where applicable:

- Credential identifier.
- Issuing authority.
- Learner identity.
- Qualification title.
- Framework and level.
- Award date.
- Applicable program or achievement.
- Accreditation or recognition information.
- Conditions and restrictions.
- Validity period, where applicable.
- Revocation or suspension status.
- Verification method.
- Supporting evidence.
- Provenance.

OmniEd must not independently claim that a qualification is legally recognized, accredited or equivalent to another qualification without an authoritative basis.

## 20. External examination boards and qualification providers

External results and credentials must be received through controlled integration boundaries.

The receiving process must validate:

- Issuer identity.
- Issuer authority and status.
- Contract and schema version.
- Subject identity mapping.
- Result or credential identity.
- Provenance.
- Integrity.
- Applicable academic context.
- Duplicate and replay conditions.
- Revocation or correction information, where supported.

A valid digital signature does not by itself establish that the issuer is recognized or authorized to issue the qualification.

The receiving institution remains responsible for decisions assigned to it, including whether external evidence satisfies its admission, credit-transfer or progression rules.

## 21. Credit transfer and recognition of prior learning

OmniEd must support recognition of learning and credit earned elsewhere.

The system must distinguish:

- Original external result.
- Evidence submitted for recognition.
- Recognition assessment.
- Equivalency recommendation.
- Authorized receiving-institution decision.
- Credit granted.
- Conditions or limitations.

Credit transfer does not automatically mean that two qualifications, courses or learning experiences are equivalent.

The receiving institution or competent authority determines recognition under its applicable rules.

The original issuer and record ownership must remain identifiable.

## 22. Transcripts and academic statements

OmniEd must support different transcript and statement types, including:

- Official transcript.
- Unofficial transcript.
- Provisional statement.
- Partial transcript.
- Completion statement.
- Credential verification statement.
- Redacted transcript.
- Period-specific academic statement.

A transcript must identify:

- Issuing authority.
- Subject learner.
- Academic periods covered.
- Included programs and courses.
- Grading frameworks and versions.
- Credit interpretation.
- Relevant qualifications and awards.
- Completeness status.
- Redactions or exclusions.
- Issue date.
- Purpose or recipient restrictions, where applicable.
- Integrity and verification information.

A partial transcript must not be presented as a complete academic history.

A transcript is a controlled representation of records. It does not automatically transfer ownership of the underlying records or authorize unrestricted recipient access.

## 23. Academic record portability and verification

Academic records should be portable across conformant systems.

Portability must preserve:

- Record identity.
- Issuer and owner.
- Learner identity references.
- Framework and grading context.
- Provenance.
- Relevant timestamps.
- Corrections and supersession.
- Integrity evidence.
- Completeness and exclusions.
- Applicable restrictions.

Importing a record must not automatically promote it to authoritative truth.

The receiving institution must validate its source, integrity, identity mapping, ownership, authorization and intended use.

Exporting a record does not transfer ownership or grant the recipient unrestricted disclosure rights.

This section must align with UEP-ADR-016, Data Portability and Export Format.

## 24. Offline and low-bandwidth assessment

Assessment workflows must support constrained connectivity without confusing local evidence with official acceptance.

Offline-capable workflows may include:

- Downloading approved learning or examination materials.
- Locally recording attempts.
- Saving draft responses.
- Recording completed submissions.
- Capturing authorized invigilation evidence.
- Recording submission receipts.
- Queuing evidence for synchronization.

Offline records must preserve unique identities, provenance, device and actor context, relevant timestamps and applicable authorization evidence.

A locally saved submission is not necessarily accepted by the authoritative institution.

A transport receipt is not necessarily a domain acceptance.

The receiving authority must validate offline evidence under UEP offline authorization, synchronization and conflict rules.

The system must distinguish:

- Locally saved.
- Queued for synchronization.
- Received by the platform.
- Accepted by the academic domain.
- Rejected.
- Quarantined.
- Under review.
- Officially recorded.

Duplicate submissions, conflicting attempts, clock uncertainty and expired authorization must be handled explicitly.

An indeterminate submission outcome must trigger reconciliation rather than blind retry or false confirmation.

## 25. Accessibility and accommodations

Assessment and examination experiences must support applicable accessibility requirements and approved accommodations.

These may include:

- Additional time.
- Accessible formats.
- Screen-reader compatibility.
- Keyboard navigation.
- Assistive technology.
- Captions and transcripts.
- Alternative response formats.
- Accessible examination environments.
- Language accommodations.
- Approved support arrangements.

An accommodation must be authorized under the applicable institutional process and scoped to the relevant learner and assessment.

The system must protect accommodation information from unnecessary disclosure.

Accessibility accommodations must not be treated as evidence of academic misconduct or reduced achievement.

## 26. Privacy and learner data protection

Academic records may contain sensitive information about learners, minors and their educational histories.

OmniEd must apply:

- Purpose limitation.
- Data minimization.
- Role- and relationship-scoped access.
- Institutional ownership.
- Controlled disclosure.
- Retention schedules.
- Legal holds.
- Secure export.
- Access and correction rights.
- Lawful deletion or disposition.
- Auditability.

A parent or guardian relationship does not automatically authorize access to every academic record.

Guardian access must be evaluated under the applicable jurisdiction, learner status, institutional policy and authorized relationship scope.

Academic records must not be disclosed merely because a recipient shares a tenant or platform account.

Retention must be defined by record class and applicable law. Append-only event history does not justify indefinite retention of all underlying personal information.

## 27. AI-assisted assessment and academic processes

AI may assist with:

- Draft feedback.
- Rubric suggestions.
- Practice questions.
- Marking assistance.
- Language support.
- Similarity analysis.
- Anomaly detection.
- Assessment design support.
- Academic trend analysis.

AI output must remain distinguishable from human or institutionally authorized decisions.

Unless an explicitly governed and legally permitted profile establishes otherwise, AI must not independently:

- Issue an official grade.
- Approve a qualification.
- Determine a learner's final academic standing.
- Reject an appeal.
- Establish misconduct.
- Revoke an academic credential.
- Change an authoritative academic record.

High-impact academic decisions require accountable human or legally authorized institutional oversight and an appropriate review or appeal mechanism.

AI-generated feedback must identify its status and must not be represented as an official academic decision.

Institutions must be able to disable AI features without losing access to core academic workflows.

AI processing must comply with applicable privacy, data-use, retention, model-governance and security requirements.

## 28. Academic analytics and official records

Analytics and official academic records must remain separate.

Analytical outputs may include:

- Grade distributions.
- Completion rates.
- Progress indicators.
- Assessment difficulty estimates.
- Learning outcome trends.
- Cohort comparisons.
- Risk indicators.
- Forecasts.

An analytical projection is not an official academic record.

Predictions must not automatically determine a learner's grade, qualification, admission, progression, disciplinary status or access to educational opportunities.

Analytical data must preserve its source, calculation method, freshness, scope and limitations.

## 29. Interoperability and contract versioning

Academic data exchange must use explicit, versioned contracts.

Contracts must define:

- Assessment and record identifiers.
- Schema and semantic versions.
- Grading framework references.
- Issuer and ownership semantics.
- Academic lifecycle states.
- Provenance and integrity.
- Authorization requirements.
- Error and reconciliation behavior.
- Compatibility requirements.
- Deprecation and migration rules.

A syntactically compatible record is not necessarily semantically compatible.

A percentage, grade point or credit value must not be mapped into another framework without an explicit, governed interpretation.

Third-party implementations must be able to exchange academic records without depending on OmniEd's internal source code.

## 30. Security and audit requirements

Academic operations must apply UEP authentication, authorization, tenant isolation, institutional ownership and audit requirements.

The system must protect against:

- Unauthorized grade changes.
- Fabricated credentials.
- Examination-material disclosure.
- Unauthorized transcript access.
- Cross-institution record access.
- Replay of external examination results.
- Duplicate result issuance.
- Unauthorized credential revocation.
- Privileged administrator abuse.
- Manipulation of grading rules.
- Unapproved AI-generated decisions.
- Unauthorized changes to historical academic evidence.

Security events and academic decision events must remain distinguishable.

Audit evidence must identify the actor, authority, institution, affected record, action, relevant policy and outcome.

## 31. Reliability and recovery

Academic workflows must remain reliable during service, network, identity-provider and integration failures.

The system must preserve locally recorded evidence where offline operation is authorized.

Recovery must reconcile:

- Pending submissions.
- Indeterminate examination receipts.
- Duplicate external results.
- Conflicting grades.
- Interrupted moderation.
- Incomplete transcript generation.
- Credential issuance failures.
- Revocation and correction updates.

A recovery process must not create duplicate official results or silently discard valid competing evidence.

Backups and recovery procedures must preserve academic record integrity, ownership, authorization evidence and applicable retention or deletion requirements.

## 32. Verification and conformance requirements

A conformant implementation must demonstrate that:

1. Assessment instruments have stable identities and versions.
2. Attempts and submissions remain separately identifiable.
3. A submission is not automatically an approved academic result.
4. Scores retain their grading context.
5. Historical results preserve their original grading scheme.
6. Marking and moderation evidence is attributable.
7. Unauthorized actors cannot approve academic results.
8. Platform administrators cannot manufacture academic authority.
9. Official records preserve institutional ownership.
10. Corrections preserve original evidence and supersession history.
11. External credentials preserve issuer identity and provenance.
12. A signature alone does not establish issuer recognition or authorization.
13. Imported records are not automatically authoritative.
14. Partial transcripts cannot be presented as complete.
15. Parent or guardian access is independently authorized.
16. Offline submissions preserve evidence and authorization context.
17. Duplicate submissions do not create duplicate official outcomes.
18. Indeterminate submissions trigger reconciliation.
19. AI output cannot silently become an official academic decision.
20. Analytics cannot silently change official academic records.
21. Retention and deletion rules apply to academic data and derived copies.
22. Cross-institution exchanges preserve ownership and authorization boundaries.
23. Accessibility accommodations are supported without unnecessary disclosure.
24. Version changes preserve the interpretation of historical records.

### 32.1 Mandatory negative tests

At minimum, testing must demonstrate that:

- A teacher without result-approval authority cannot approve a final grade.
- A tenant administrator cannot alter a learner's official academic record.
- A parent cannot access an unrelated learner's transcript.
- An institution cannot overwrite another institution's authoritative result.
- A validly signed but unauthorized result is rejected or quarantined.
- An imported qualification is not automatically treated as recognized.
- A changed grading scheme does not silently rewrite historical results.
- A duplicate external result does not create a second award.
- A late offline submission cannot silently replace an accepted result.
- An AI-generated grade cannot bypass required human approval.
- A partial transcript is not labeled complete.
- A revoked credential cannot remain represented as currently valid without appropriate status evidence.
- A correction does not erase the original academic decision.
- An unauthorized recipient cannot obtain a transcript through search, analytics or export.

## 33. Alternatives considered

### 33.1 One universal grading model

Rejected because education systems, institutions and qualification authorities use materially different assessment and grading models.

### 33.2 Treat every score as an official result

Rejected because assessment evidence and institutional academic decisions are different things.

### 33.3 Allow platform administrators to correct academic records directly

Rejected because technical administration does not confer academic decision authority.

### 33.4 Treat imported qualifications as automatically equivalent

Rejected because recognition and equivalency require an authorized decision under the receiving authority's rules.

### 33.5 Let AI independently determine final academic outcomes

Rejected as the default because high-impact academic decisions require accountable authority, explainability appropriate to the decision and review mechanisms.

### 33.6 Use one universal examination-integrity method

Rejected because examination risks, institutional requirements, accessibility needs and jurisdictional rules differ.

## 34. Consequences

### 34.1 Positive consequences

- Academic records become traceable and verifiable.
- Institutions retain control over academic decisions.
- Multiple grading systems can coexist.
- External qualifications can be represented without falsely claiming issuing authority.
- Historical academic evidence remains auditable.
- Offline assessment becomes possible without weakening authority.
- Learners gain better portability and transparency.
- Third-party UEP implementations can exchange academic evidence.

### 34.2 Costs and trade-offs

- More explicit lifecycle states and metadata.
- Additional governance for grading schemes and academic approvals.
- More complex reconciliation of external and offline results.
- Additional moderation and appeal workflows.
- Stronger privacy and retention controls.
- Greater conformance-testing requirements.
- Institutions must define decision authority and academic policy clearly.

## 35. Open questions requiring governance

The following matters require explicit governance decisions before implementation profiles can claim full conformance:

1. Which academic record formats should be mandatory in the initial interoperability profile?
2. Which grading-framework identifiers and registries should be supported?
3. What evidence is required for external issuer recognition?
4. Which credential verification formats should be supported initially?
5. Which academic decisions require mandatory dual control?
6. What retention profiles apply to each academic record class across jurisdictions?
7. What minimum offline examination capabilities are permitted by risk category?
8. What AI-assisted marking profiles, if any, may be approved?
9. What minimum appeal and correction evidence must every implementation support?
10. What transcript completeness and verification rules are mandatory?
11. Which qualification and credit frameworks require formal mappings?
12. Which academic records must be available through standard UEP export contracts?

These questions must remain open until the appropriate governance authority decides them.

## 36. Dependencies and related architecture

### 36.1 UEP dependencies

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Safeguarding Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-004: Canonical Command, Event and Query Envelope.
- UEP-ADR-005: Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006: Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-007: Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-008: Cryptographic Key and Device Credential Lifecycle.
- UEP-ADR-009: Privacy Classification and Retention Schedules.
- UEP-ADR-010: Cross-Institution Data Exchange Authority.
- UEP-ADR-013: Integration Contract Versioning, Compatibility and Conformance.
- UEP-ADR-016: Data Portability and Export Format.
- UEP-ADR-017: AI Model Governance and Evaluation Profile.

### 36.2 OmniEd dependencies

- OmniEd Learning, Curriculum and Instructional Delivery Architecture.
- OmniEd People, Admissions, Enrollment and Attendance Architecture.
- OmniEd Data Architecture and Information Governance.
- OmniEd API Architecture.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Security Operations and Incident Response Architecture.
- OmniEd Reporting, Analytics and Institutional Intelligence Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Multilingual and International Education Architecture.
- OmniEd Safeguarding and Learner Protection Architecture.

## 37. Approval and change control

This document is proposed for architecture review.

It does not become an approved architectural decision merely because it has been drafted or reviewed.

Approval requires:

- Identified accountable owner.
- Review by affected academic and technical stakeholders.
- Resolution or explicit acceptance of open governance questions.
- Consistency review against UEP constitutional requirements.
- Traceability to applicable normative requirements.
- Defined conformance tests.
- Recorded approval authority and decision date.
- Versioned publication.

Changes must preserve historical decisions, academic record provenance and compatibility requirements.

## 38. Final architectural rule

**OmniEd must preserve the distinction between learning evidence, assessment results, academic decisions, official records and recognized qualifications. Only an authorized academic or external issuing authority may establish the authoritative outcome within its scope. Every result must retain its grading context, ownership, provenance, authorization and correction history. Portability, automation, AI assistance, platform administration and offline synchronization must never silently create, transfer or rewrite academic authority.**