# OmniEd Assessment, Academic Records, Examinations and Qualifications Architecture

**Document ID:** OMNIED-ARCH-017
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Proposed architecture baseline; not formally approved
**Owner:** OmniEd academic domain architecture
**Approver:** OmniEd architecture governance authority; not yet assigned
**Authority scope:** OmniEd academic assessment and records domains operating under UEP

---

## 1. Purpose

This document defines the architecture for assessment, examinations, grading, moderation, academic records, qualifications and academic progression within OmniEd.

It establishes a globally adaptable model capable of supporting:

- Early childhood education.
- Primary and secondary education.
- Universities and colleges.
- Vocational and technical education.
- Professional training.
- Competency-based education.
- International examination systems.
- Independent and lifelong learning.
- Informal and non-formal learning recognition.

The architecture MUST preserve academic authority, assessment integrity, historical accuracy, learner privacy, institutional ownership and independent verification.

## 2. Scope

This document governs:

- Learning objectives and assessment criteria.
- Assessment instruments.
- Examination administration.
- Assessment attempts and submissions.
- Marking and scoring.
- Grade calculation.
- Moderation and approval.
- Academic result publication.
- Appeals and corrections.
- Transcripts and academic histories.
- Qualifications and credentials.
- Academic progression and completion evidence.
- External examination and awarding-body integration.

It does not prescribe a universal grading scale, national curriculum, qualification framework or examination authority.

Those requirements MUST be represented through approved jurisdictional, institutional and academic-framework profiles.

## 3. Foundational academic principles

### 3.1 Academic authority belongs to accountable institutions and awarding authorities

OmniEd provides tools and preserves evidence.

It MUST NOT independently manufacture academic authority.

An institution or legally recognized awarding authority determines whether an assessment result, academic decision or qualification is valid.

### 3.2 Assessment evidence is not automatically an approved result

A submitted answer, raw score, teacher mark, algorithmic calculation and approved academic result are distinct records.

The system MUST preserve the distinction between evidence, interpretation, review and authoritative decision.

### 3.3 Qualifications are not interchangeable with course completion

Completing a course, passing an assessment, receiving an institutional certificate and earning a formally recognized qualification are different outcomes.

The system MUST NOT claim equivalence without an authorized recognition decision.

### 3.4 Historical academic records must remain trustworthy

Approved academic results MUST preserve provenance and correction history.

Corrections MUST NOT silently erase previously issued results.

## 4. Canonical academic vocabulary

| Concept | Meaning |
|---|---|
| Learning objective | A defined learning outcome or competency |
| Assessment criteria | Rules used to evaluate evidence |
| Assessment instrument | A test, examination, rubric, task or other evaluation mechanism |
| Assessment attempt | A learner's participation in an assessment instance |
| Submission | Evidence submitted for evaluation |
| Response | A learner's answer or performance evidence |
| Score | A quantified assessment outcome |
| Mark | An assigned evaluation value under a marking scheme |
| Grade | An interpreted academic outcome under a grading framework |
| Moderation | Review of assessment consistency and fairness |
| Academic result | An institutionally or externally authorized result |
| Academic record | A governed record of academic activity or achievement |
| Transcript | A structured representation of academic history |
| Qualification | A recognized award or credential under an applicable authority |
| Credential | Verifiable evidence of an achievement, status or award |
| Recognition | A decision that another learning outcome or qualification is accepted for a defined purpose |
| Equivalency | A governed determination of comparability, not automatic identity |

## 5. Academic framework independence

OmniEd MUST support multiple academic frameworks without embedding one grading or education model into the universal data model.

Supported frameworks MAY include:

- National curricula.
- State or regional curricula.
- International curricula.
- University credit systems.
- Competency-based frameworks.
- Vocational standards.
- Professional certification frameworks.
- Institutional grading systems.
- Non-formal learning recognition.

Each framework MUST identify its authority, version, jurisdiction or scope, effective period and applicable rules.

A framework change MUST NOT silently reinterpret historical results.

## 6. Learning objectives and assessment alignment

Learning objectives SHOULD identify the intended knowledge, skills, competencies or outcomes being assessed.

Assessment instruments SHOULD reference applicable objectives and criteria.

The platform SHOULD support:

- Knowledge assessment.
- Practical performance.
- Oral assessment.
- Written examination.
- Portfolio assessment.
- Project work.
- Laboratory work.
- Workplace assessment.
- Competency demonstration.
- Collaborative assessment.
- Continuous assessment.
- External standardized examinations.

An assessment result MUST preserve the context needed to understand what was evaluated.

Completion of an activity MUST NOT automatically establish mastery of its learning objective.

## 7. Assessment instrument architecture

An assessment instrument MUST identify:

- Assessment ID.
- Owning institution or awarding authority.
- Assessment title and purpose.
- Applicable course, program or framework.
- Learning objectives.
- Assessment criteria.
- Instrument version.
- Maximum score or evaluation method.
- Grading or rubric reference.
- Permitted attempt rules.
- Time and delivery constraints where applicable.
- Accessibility requirements.
- Academic integrity requirements.
- Effective period.
- Author and approval evidence.

Assessment instruments MUST be versioned.

A later edit MUST NOT silently alter the criteria used to evaluate an earlier attempt.

## 8. Assessment lifecycle

The platform SHOULD support the following lifecycle:

1. Draft.
2. Designed.
3. Reviewed.
4. Approved.
5. Published.
6. Available.
7. Attempted.
8. Submitted.
9. Under evaluation.
10. Marked.
11. Moderated where required.
12. Approved.
13. Released.
14. Appealed where permitted.
15. Corrected or superseded where authorized.
16. Archived under retention policy.

Not every assessment requires every state.

The owning institution MUST define valid transitions and responsible authorities.

A published assessment MUST NOT be changed in a way that silently alters an active learner's assessment conditions.

## 9. Assessment attempts and submissions

An assessment attempt MUST have a distinct identity from its assessment instrument.

It SHOULD preserve:

- Attempt ID.
- Learner identity.
- Assessment identity and version.
- Institution and program context.
- Start and submission timestamps.
- Applicable accommodations.
- Delivery method.
- Attempt number.
- Submission identity.
- Relevant device or source evidence.
- Authorization context.
- Status.
- Provenance.

The platform MUST distinguish an attempt that was started from one that was completed or submitted.

A missing submission MUST NOT automatically be interpreted as a failed assessment.

Incomplete, interrupted, disputed or technically compromised attempts MUST have explicit handling.

## 10. Examination architecture

Examination capabilities MAY include:

- Examination scheduling.
- Candidate registration.
- Examination centers.
- Room allocation.
- Invigilator assignment.
- Candidate identity verification.
- Examination material distribution.
- Question and paper version control.
- Time management.
- Accommodation handling.
- Submission collection.
- Examination incident reporting.
- Secure result processing.

Examination security MUST be risk-based and appropriate to the awarding authority.

An institution MUST define which roles may create, approve, distribute, administer and evaluate examination materials.

A technical administrator MUST NOT automatically acquire examination authority.

## 11. Examination integrity and incident handling

The platform MUST support evidence and controlled handling of:

- Suspected impersonation.
- Unauthorized assistance.
- Leaked examination materials.
- Compromised examination devices.
- Missing submissions.
- Interrupted examinations.
- Invigilation incidents.
- Unauthorized access.
- Tampering.
- Collusion.
- Other academic integrity concerns.

An automated detection result MUST be treated as an allegation or investigative signal, not proof of misconduct.

Academic misconduct decisions MUST follow applicable institutional policy and due process.

The platform MUST preserve relevant evidence, decision authority, review outcomes and appeal history.

## 12. Accessibility and reasonable accommodations

Assessment design MUST support applicable accessibility requirements and approved accommodations.

Accommodations MAY include:

- Additional time.
- Alternative formats.
- Assistive technology.
- Accessible examination environments.
- Approved rest breaks.
- Alternative response methods.
- Language support where permitted.
- Adjusted delivery arrangements.

Accommodation details MUST be protected as sensitive information.

Assessment consumers MUST receive only the information required to implement an approved accommodation.

An accommodation MUST NOT silently alter the academic standard or qualification criteria unless an authorized framework explicitly permits that change.

## 13. Marking and scoring

Marking MUST follow the approved instrument version and applicable marking rules.

The system SHOULD support:

- Numerical scoring.
- Rubric-based evaluation.
- Competency judgments.
- Pass/fail decisions.
- Letter grades.
- Grade points.
- Practical evaluation.
- Oral examination.
- Portfolio review.
- External marks.

A score MUST preserve its maximum value, scale, assessment version and evaluation context.

A mark MUST identify its evaluator or authorized evaluation process.

Automated marking MUST be identifiable as automated and MUST preserve relevant model, rule or software version evidence.

## 14. Grading frameworks

OmniEd MUST NOT assume one universal grading scale.

Institutions MAY use:

- Percentages.
- Letter grades.
- Grade points.
- Pass/fail.
- Competency levels.
- Rubrics.
- Distinction categories.
- Descriptive evaluations.
- National or external examination grades.

Each grading framework MUST identify:

- Framework ID.
- Version.
- Issuing authority.
- Applicable program or assessment scope.
- Grade values or categories.
- Interpretation rules.
- Rounding rules.
- Pass thresholds where applicable.
- Effective period.
- Approval evidence.

A grade MUST retain its original framework and version.

Converting a grade into another framework MUST preserve the original value and document the conversion rule and authority.

## 15. Academic result calculation

Result calculation MUST be deterministic, versioned and reproducible where the applicable framework allows it.

The system MUST preserve:

- Input scores.
- Weighting rules.
- Calculation formula or rule identity.
- Framework version.
- Rounding method.
- Exemptions and adjustments.
- Calculation result.
- Calculation timestamp.
- Responsible process.
- Approval evidence where required.

A recalculation MUST NOT silently overwrite a previously approved result.

Where a framework requires human judgment, the platform MUST preserve the human decision and its authority.

## 16. Moderation and quality assurance

Moderation MAY include:

- Second marking.
- Sampling.
- Blind marking.
- External moderation.
- Statistical review.
- Rubric consistency checks.
- Examiner review.
- Assessment board approval.

The platform MUST distinguish the original mark from moderated and approved outcomes.

Moderation evidence SHOULD identify:

- Moderator.
- Authority.
- Review scope.
- Original evaluation.
- Proposed adjustment.
- Reason.
- Supporting evidence.
- Approval.
- Effective date.

A moderation adjustment MUST preserve the original evaluation.

## 17. Academic approval and publication

The institution MUST define which authority can approve and release academic results.

Marking authority MUST NOT automatically imply publication authority.

The system SHOULD support distinct states for:

- Marked.
- Moderation complete.
- Awaiting approval.
- Approved.
- Released.
- Withheld.
- Under appeal.
- Superseded.

A result MUST NOT be presented as officially approved when it remains a draft or pending decision.

Publication MUST preserve the issuing authority, effective date and applicable academic framework.

## 18. Academic records

An academic record MUST preserve the context necessary to interpret the recorded achievement.

It SHOULD include:

- Academic record ID.
- Learner identity.
- Record-owning institution.
- Issuing authority.
- Program and course references.
- Assessment or achievement reference.
- Result or status.
- Framework identity and version.
- Effective date.
- Recording timestamp.
- Provenance.
- Approval evidence.
- Correction and supersession history.

An institution MUST NOT alter another institution's authoritative academic record merely because both institutions share a tenant or network.

## 19. Academic record lifecycle and correction

Academic records MUST have explicit lifecycle semantics.

Corrections MUST preserve:

- Original record.
- Corrected record.
- Reason.
- Supporting evidence.
- Requesting actor.
- Approving authority.
- Effective date.
- Correction timestamp.
- Relationship to the superseded record.

A correction MUST NOT silently erase the history of a previously issued transcript or result.

A disputed result MUST be distinguishable from a confirmed correction.

Appeals MUST follow institutionally approved procedures and preserve the decision trail.

## 20. Academic appeals and disputes

The platform SHOULD support:

- Result queries.
- Marking reviews.
- Formal appeals.
- Examination incident appeals.
- Procedural complaints.
- Academic misconduct challenges.
- Correction requests.

Each appeal MUST have:

- Appeal identity.
- Related academic record or assessment.
- Requesting person.
- Submission date.
- Grounds.
- Evidence.
- Responsible review authority.
- Review outcome.
- Decision rationale.
- Effective date.
- Further review rights where applicable.

An appeal MUST NOT automatically change an academic result.

Access to appeal evidence MUST be scoped to authorized participants.

## 21. Transcripts and academic histories

A transcript is a governed representation of academic records.

It MUST identify:

- Issuing institution or authority.
- Learner identity.
- Transcript identity.
- Issue date.
- Applicable programs and periods.
- Included academic records.
- Framework context.
- Completion or award status.
- Verification mechanism.
- Revision or supersession information.

A transcript MUST NOT silently omit material limitations, corrections or qualifications required to interpret the record.

Different transcript views MAY be generated for different lawful purposes, but each view MUST preserve its scope and issuing authority.

A transcript export MUST NOT transfer ownership of the underlying academic records.

## 22. Qualifications and credentials

The platform MUST distinguish:

- Course completion.
- Program completion.
- Institutional certificate.
- Diploma.
- Degree.
- Professional certification.
- National qualification.
- External examination award.
- Digital credential.
- Micro-credential.
- Competency recognition.

A qualification record SHOULD identify:

- Qualification ID.
- Issuing authority.
- Awarded person.
- Qualification framework.
- Level or category where applicable.
- Award date.
- Requirements satisfied.
- Verification reference.
- Status.
- Revocation or correction evidence.
- Provenance.

OmniEd MUST NOT claim that an institution-issued certificate is a nationally recognized qualification unless the relevant authority and recognition basis support that claim.

## 23. Qualification recognition and equivalency

Recognition and equivalency MUST be treated as governed decisions.

The platform MAY support mapping between:

- Different national frameworks.
- University credit systems.
- Vocational standards.
- Professional qualifications.
- International curricula.
- Prior learning.
- External examination systems.

A mapping MUST identify its authority, purpose, framework versions, scope and limitations.

A mapped qualification MUST retain its original issuing authority and original representation.

Similarity of names, duration, credits or grades MUST NOT automatically establish equivalence.

## 24. Academic progression and completion

Academic progression MAY include:

- Promotion.
- Course progression.
- Prerequisite satisfaction.
- Credit accumulation.
- Program completion.
- Graduation eligibility.
- Graduation approval.
- Withdrawal.
- Deferral.
- Repeat or remediation.

Progression decisions MUST use the applicable framework and institutional authority.

A learner MUST NOT be automatically declared graduated merely because all visible tasks appear complete.

The platform MUST distinguish calculated eligibility from authorized academic approval.

## 25. External examination and awarding-body integration

External examination boards and awarding authorities MUST be treated as independent authorities.

Integrations MUST preserve:

- External authority identity.
- Candidate identifier.
- Examination identity.
- Source result.
- Result version.
- Issue date.
- Verification evidence.
- Import status.
- Mapping rules.
- Discrepancy handling.

Imported external results MUST NOT automatically be treated as institutionally verified without the required validation.

A failed or incomplete external integration MUST NOT silently create a false academic result.

## 26. Academic integrity and AI

AI MAY assist with:

- Formative feedback.
- Rubric suggestions.
- Draft marking support.
- Learning analytics.
- Similarity or anomaly detection.
- Administrative processing.
- Translation and accessibility support.

AI MUST NOT independently acquire academic authority.

High-impact decisions involving grades, progression, admissions, misconduct, qualifications or learner status MUST remain under the required human or institutionally approved authority.

AI-generated evaluations MUST identify the model or service, applicable version, evidence, uncertainty and human review where required.

The system MUST protect examination content, learner submissions, unpublished results and institutional assessment materials from unauthorized model access or secondary use.

AI-generated allegations MUST NOT be treated as established misconduct.

## 27. Academic privacy and data protection

Academic records MUST be protected according to UEP privacy requirements and applicable jurisdictional rules.

Access MUST be purpose-limited.

The platform MUST distinguish the rights and authority of:

- Learners.
- Parents and guardians.
- Teachers.
- Assessors.
- Registrars.
- Academic boards.
- External examiners.
- Awarding bodies.
- Regulators.
- Authorized auditors.

A parent relationship MUST NOT automatically grant access to every academic record.

Access to sensitive counselling, disability, safeguarding or health information MUST NOT be inferred from academic record access.

Academic records MUST follow approved retention, correction, portability and deletion requirements.

## 28. Offline assessment and examination behavior

Offline assessment MAY be supported where the relevant institution and assessment rules permit it.

Offline activity MUST preserve:

- Assessment version.
- Attempt identity.
- Learner identity evidence.
- Device identity.
- Local timestamps and uncertainty.
- Submission identity.
- Integrity evidence.
- Applicable authorization.
- Provenance.
- Synchronization status.

A locally saved answer MUST NOT be represented as successfully submitted to the authoritative institution until the receiving domain confirms the relevant outcome.

Offline examination profiles MUST define permitted materials, identity checks, timing, device restrictions, submission evidence and reconciliation.

High-stakes examinations MAY require online or specifically approved high-assurance delivery.

Conflicting or delayed submissions MUST be preserved and handled under explicit academic policy.

## 29. Interoperability and data portability

Academic data exchange MUST preserve:

- Original institution.
- Issuing authority.
- Learner identity.
- Academic framework.
- Framework version.
- Course and program references.
- Original score or grade.
- Interpretation.
- Award status.
- Provenance.
- Correction history.
- Verification evidence.

Portability MUST NOT imply automatic acceptance or equivalency.

A receiving institution MUST independently determine whether imported records satisfy its admission, credit or recognition requirements.

## 30. Academic analytics

Academic analytics MAY include:

- Progress summaries.
- Assessment performance.
- Learning outcome attainment.
- Course completion.
- Credit accumulation.
- Retention indicators.
- Intervention recommendations.
- Assessment quality measures.

Analytics MUST distinguish observed evidence from derived interpretation and prediction.

Predictive indicators MUST NOT silently become authoritative academic decisions.

The platform MUST consider bias, data quality, uncertainty, context and the consequences of inaccurate predictions.

Learner-level analytics MUST be authorized and purpose-limited.

## 31. Reliability and institutional continuity

Academic records require durable preservation and reliable recovery.

The system MUST support:

- Durable result storage.
- Versioned assessment instruments.
- Secure submission preservation.
- Controlled result publication.
- Audit evidence.
- Backup and recovery.
- Reconciliation after outages.
- Duplicate submission prevention.
- Recovery of external examination references.

A recovery process MUST NOT publish unapproved results or duplicate an academic award.

Indeterminate assessment submissions MUST be reconciled before an unsafe retry or replacement.

## 32. Verification and conformance

The implementation MUST demonstrate the following scenarios:

1. An assessment instrument version remains identifiable after modification.
2. A learner attempt references the correct instrument version.
3. A started assessment is not automatically treated as submitted.
4. A raw score is not automatically represented as an approved grade.
5. An automated mark is identifiable as automated.
6. An unauthorized evaluator cannot publish official results.
7. Moderation preserves original marks and adjustment evidence.
8. An approved result cannot be silently overwritten.
9. A correction preserves prior result history.
10. An appeal does not automatically change a result.
11. A transcript identifies its issuing authority and source records.
12. An exported transcript does not transfer ownership.
13. A course completion certificate is not automatically classified as a recognized qualification.
14. Qualification equivalency requires an authorized recognition decision.
15. A tenant administrator cannot access all institutions' academic records by default.
16. A parent cannot access unrelated learner records merely through a relationship.
17. An external result import preserves issuing authority and provenance.
18. An AI recommendation cannot independently approve a grade or qualification.
19. An AI misconduct signal is not treated as proof of misconduct.
20. An offline submission is not represented as centrally accepted before confirmation.
21. Duplicate submission delivery does not create duplicate academic attempts or results.
22. A framework change does not silently reinterpret historical results.
23. An unauthorized academic export is denied.
24. A restored backup does not duplicate published academic awards.
25. Accessibility accommodations are applied without unauthorized disclosure of sensitive details.

Independent implementations MUST demonstrate the applicable academic contract behavior without relying on OmniEd internal implementation details.

## 33. Alternatives considered

### 33.1 Use one universal grading system

Rejected because education systems and awarding authorities use different frameworks, scales and assessment methods.

### 33.2 Treat every assessment score as an official result

Rejected because evaluation, moderation, approval and publication may be separate governed stages.

### 33.3 Treat course completion as qualification

Rejected because course completion does not automatically establish recognition by an awarding authority.

### 33.4 Let AI independently grade and award qualifications

Rejected because AI output does not establish institutional academic authority and may create unfair or unaccountable outcomes.

### 33.5 Overwrite corrected academic results

Rejected because it destroys historical provenance and makes prior decisions difficult to audit.

## 34. Consequences

### Positive consequences

- Global education-framework adaptability.
- Stronger academic integrity.
- Reliable historical records.
- Transparent assessment and moderation.
- Better transcript portability.
- Clear distinction between completion and qualification.
- Safer external examination integration.
- Stronger privacy and authority controls.
- Improved independent verification.

### Costs and trade-offs

- More complex academic data models.
- Framework and grading-rule version management.
- Moderation and approval workflows.
- More detailed provenance.
- External recognition integration.
- Increased verification and governance work.

These costs are necessary to preserve trustworthy academic outcomes across different education systems.

## 35. Open questions requiring governance

1. Which academic framework mappings should be supported first?
2. Which transcript and credential formats should be supported?
3. Which digital credential verification standards should be adopted?
4. Which academic record categories require permanent or extended retention under applicable jurisdictions?
5. Which assessment types require mandatory moderation?
6. Which examination integrity controls are required for different risk categories?
7. Which AI-assisted assessment activities are permitted under different institutional profiles?
8. What minimum evidence is required to import external examination results?
9. Which qualification recognition authorities and registries should be integrated?
10. What academic conformance profiles should be published?
11. Which offline assessment profiles are permitted for high-stakes examinations?
12. How should disputed or unverified historical academic records be represented?

These questions remain open and MUST NOT be represented as approved policy.

## 36. Dependencies and related architecture

### UEP dependencies

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-004 — Canonical Command, Event and Query Envelope.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-010 — Cross-Institution Data Exchange Authority.
- UEP-ADR-013 — Integration Contract Versioning, Compatibility and Conformance.
- UEP-ADR-016 — Data Portability and Export Format.
- UEP-ADR-017 — AI Model Governance and Evaluation Profile.

### OmniEd dependencies

- OmniEd Data Architecture and Information Governance.
- OmniEd People, Admissions, Enrollment and Attendance Architecture.
- OmniEd Learning, Curriculum and Instructional Delivery Architecture.
- OmniEd API and Integration Architecture.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Reporting, Analytics and Institutional Intelligence Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Multilingual and International Education Architecture.
- OmniEd Security Operations and Incident Response Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.

## 37. Approval and change control

This document is proposed for architecture review.

It is not formally approved.

Approval requires:

- UEP consistency review.
- Academic domain review.
- Assessment and examination integrity review.
- Privacy and safeguarding review.
- Interoperability review.
- Conformance review.
- Governance approval by the designated authority.
- Recorded approval evidence.
- Version and change history.

No implementation may claim formal conformance solely because it follows this draft.

## 38. Final architectural rule

**OmniEd preserves academic evidence and supports accountable academic decisions; it does not manufacture academic authority.**

A submission is not a score. A score is not automatically a grade. A grade is not automatically an approved result. A course completion is not automatically a recognized qualification.

Every academic outcome MUST preserve its issuing authority, framework, version, provenance, approval, correction history and applicable institutional ownership.