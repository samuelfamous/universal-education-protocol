# OmniEd Learning, Curriculum and Instructional Delivery Architecture

**Document ID:** OMNIED-ARCH-019
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Proposed architecture baseline; not formally approved
**Owner:** OmniEd learning and instructional architecture
**Approver:** OmniEd architecture governance authority; not yet assigned
**Authority scope:** OmniEd learning, curriculum and instructional delivery domains operating under UEP

---

## 1. Purpose

This document defines the architecture for learning management, curriculum, instructional design, learning activities, educational resources, learning pathways, learner progress and instructional delivery within OmniEd.

It establishes a flexible foundation for:

- Early childhood education.
- Primary and secondary education.
- Universities and colleges.
- Vocational and technical education.
- Professional training.
- Competency-based education.
- International education.
- Independent learning.
- Lifelong learning.
- Non-formal and community education.

The architecture MUST support different educational systems and pedagogical approaches without imposing a single curriculum, grading framework or teaching philosophy.

## 2. Scope and boundaries

This specification governs:

1. Curriculum representation.
2. Learning objectives and outcomes.
3. Courses, modules and lessons.
4. Instructional resources.
5. Learning activities.
6. Learning pathways.
7. Teaching and facilitation.
8. Learner participation.
9. Progress evidence.
10. Competency and mastery representation.
11. Collaborative learning.
12. Adaptive learning.
13. Offline learning delivery.
14. Learning analytics.
15. AI-assisted instruction.
16. Accessibility and instructional inclusion.

It does not replace the UEP protocol foundation or the separate OmniEd academic assessment, examination and qualification architecture.

Official academic decisions remain governed by the relevant academic authority.

## 3. Foundational learning principles

### 3.1 Learning is not content consumption

Opening a page, watching a video, downloading a document or spending time in an application does not independently prove that learning occurred.

The platform MUST distinguish activity telemetry from learning evidence and demonstrated achievement.

### 3.2 Institutions retain curricular authority

OmniEd provides tools for creating, delivering, adapting and evaluating learning experiences.

It MUST NOT independently impose a curriculum on an institution.

Curriculum selection, approval and adoption MUST follow the institution's authority and applicable educational framework.

### 3.3 Pedagogical diversity

The platform MUST support multiple pedagogical models.

No single instructional method MUST be mandatory across all institutions.

### 3.4 Learning pathways are not universally linear

Learners may progress through structured, competency-based, self-directed, collaborative, remedial or adaptive pathways.

The platform MUST support different progression models without assuming every learner follows the same sequence.

### 3.5 AI is optional instructional support

AI MAY support learning and teaching, but it MUST NOT become the authoritative owner of curriculum, academic outcomes or institutional decisions.

## 4. Canonical learning vocabulary

| Concept | Meaning |
|---|---|
| Curriculum | An approved framework describing intended educational content and outcomes |
| Learning objective | A defined intended outcome |
| Competency | An integrated capability demonstrated through evidence |
| Course | A governed unit of learning |
| Module | A component of a course or program |
| Lesson | An instructional unit |
| Learning resource | Material used to support learning |
| Learning activity | An action or experience intended to support learning |
| Learning pathway | A governed sequence or structure of learning opportunities |
| Prerequisite | A condition required before a learning activity or stage |
| Participation | Evidence of engagement in an activity |
| Progress | A representation of advancement against defined criteria |
| Mastery | An evidence-supported determination of achievement |
| Instructional delivery | The method by which learning is facilitated or provided |
| Facilitation | Support provided by an instructor, tutor or approved learning agent |

These concepts MUST remain distinct in data contracts and domain behavior.

## 5. Curriculum architecture

OmniEd MUST support multiple curriculum frameworks.

A curriculum record SHOULD identify:

- Curriculum ID.
- Issuing or approving authority.
- Jurisdiction or institutional scope.
- Framework identity.
- Version.
- Effective period.
- Intended learner population.
- Subject or discipline.
- Learning objectives.
- Competencies.
- Assessment alignment.
- Language.
- Approval status.
- Provenance.

A curriculum MUST be versioned.

A revised curriculum MUST NOT silently change the meaning of a learner's historical academic records.

Institutions MAY combine approved curriculum components where their governing rules permit.

## 6. Curriculum mapping and interoperability

OmniEd SHOULD support mappings between curricula, learning objectives and competency frameworks.

A mapping MUST identify:

- Source framework.
- Destination framework.
- Version of each framework.
- Mapping authority.
- Mapping purpose.
- Effective date.
- Confidence or limitations where relevant.
- Approval evidence.

A curriculum mapping MUST NOT automatically establish academic equivalency or qualification recognition.

The receiving institution retains authority over its academic decisions.

## 7. Learning objectives and competencies

Learning objectives SHOULD be measurable or otherwise assessable according to the relevant educational framework.

The platform SHOULD support:

- Knowledge objectives.
- Practical skills.
- Critical thinking.
- Communication.
- Collaboration.
- Creativity.
- Professional competencies.
- Vocational competencies.
- Personal development.
- Other institutionally approved outcomes.

A competency MAY require evidence from multiple activities or assessment methods.

Completion of one activity MUST NOT automatically establish mastery of an entire competency unless the applicable framework explicitly permits that conclusion.

## 8. Course, module and lesson architecture

OmniEd SHOULD support a flexible instructional hierarchy.

A typical structure MAY include:

1. Program.
2. Course.
3. Module.
4. Unit.
5. Lesson.
6. Learning activity.
7. Resource.
8. Evidence or submission.

Institutions MAY use different structures.

The hierarchy MUST NOT be hardcoded as a universal assumption.

Each object MUST have a stable identity, owner, version, lifecycle and applicable access policy.

A course may be reused across multiple programs, institutions or delivery contexts where licensing and governance permit.

## 9. Learning resource architecture

Learning resources MAY include:

- Text.
- Images.
- Audio.
- Video.
- Interactive exercises.
- Simulations.
- Presentations.
- Documents.
- Practical instructions.
- Datasets.
- Software.
- External learning materials.
- Physical resource references.

Each resource SHOULD preserve:

- Resource identity.
- Title and description.
- Author or source.
- Version.
- Language.
- License.
- Copyright or usage restrictions.
- Accessibility metadata.
- Format.
- Intended audience.
- Publication status.
- Expiry or review date where applicable.

The platform MUST NOT assume that a publicly accessible resource is free to redistribute.

Resource replacement MUST preserve the version used in historical learning activities where that version matters.

## 10. Instructional delivery models

OmniEd MUST support multiple delivery approaches, including:

- Instructor-led classroom learning.
- Synchronous online instruction.
- Asynchronous learning.
- Self-paced learning.
- Blended learning.
- Collaborative learning.
- Practical and experiential learning.
- Workplace learning.
- Project-based learning.
- Competency-based instruction.
- Community-based learning.
- Independent study.

An institution MUST be able to select appropriate models for its programs and learners.

The platform MUST NOT force all learning into a video-and-quiz workflow.

## 11. Pedagogical diversity and institutional autonomy

Institutions MUST retain control over approved teaching approaches.

The platform SHOULD support:

- Direct instruction.
- Inquiry-based learning.
- Project-based learning.
- Problem-based learning.
- Discussion and debate.
- Demonstration and practice.
- Peer learning.
- Mentoring.
- Apprenticeship.
- Experiential learning.
- Reflective learning.
- Other institutionally approved pedagogies.

These approaches MAY be combined.

The platform SHOULD provide configurable instructional templates without making any one template mandatory.

## 12. Learning activities

A learning activity MUST identify:

- Activity ID.
- Owning institution or authorized content owner.
- Intended objectives.
- Instructions.
- Required resources.
- Participation requirements.
- Submission requirements where applicable.
- Accessibility needs.
- Start and end conditions.
- Applicable assessment relationship.
- Version.
- Lifecycle status.

The platform SHOULD support individual, group, classroom and supervised activities.

Activity completion MUST be distinguishable from assessment approval or demonstrated mastery.

## 13. Learning pathways

OmniEd MUST support multiple pathway models.

These MAY include:

- Linear sequences.
- Prerequisite-based pathways.
- Competency-based pathways.
- Optional branching pathways.
- Remedial pathways.
- Accelerated pathways.
- Teacher-directed pathways.
- Learner-selected pathways.
- Approved adaptive pathways.
- Program-specific pathways.

A pathway SHOULD identify its objective, prerequisites, stages, completion conditions, applicable authority and version.

A pathway recommendation MUST NOT automatically become a mandatory academic decision.

## 14. Prerequisites and progression

Prerequisites MUST be explicit.

They MAY include:

- Prior course completion.
- Demonstrated competency.
- Approved academic result.
- Required participation.
- Institutional approval.
- Other governed conditions.

The platform MUST distinguish:

- Prerequisite evaluation.
- Eligibility.
- Recommendation.
- Approval.
- Enrollment.
- Actual participation.

A learner MUST NOT be blocked or advanced solely because of an unverified analytical prediction.

Institutions MUST define exception and appeal processes where required.

## 15. Learner participation and progress

The platform SHOULD record relevant participation evidence.

Examples include:

- Activity started.
- Resource accessed.
- Discussion contribution.
- Practical exercise completed.
- Assignment submitted.
- Collaborative contribution.
- Instructor observation.
- Competency demonstration.

Progress indicators MUST clearly identify the evidence and rules used to derive them.

The platform MUST distinguish:

- Activity completion.
- Participation.
- Submission.
- Assessment.
- Achievement.
- Mastery.
- Academic credit.
- Qualification.

Time spent in a system MUST NOT independently establish learning achievement.

## 16. Mastery and competency evidence

Mastery MUST be based on evidence and the applicable educational framework.

The platform SHOULD support:

- Multiple evidence sources.
- Repeated demonstrations.
- Rubric-based evaluation.
- Instructor judgment.
- Practical observation.
- Portfolio evidence.
- External verification.
- Approved automated assessment.

A mastery determination MUST identify the applicable criteria, evaluator or evaluation process, evidence and framework version.

A learner MUST be able to demonstrate a competency through alternative approved methods where the framework permits.

## 17. Collaboration and group learning

OmniEd SHOULD support:

- Group projects.
- Peer review.
- Discussion.
- Shared documents.
- Collaborative problem-solving.
- Team assignments.
- Peer instruction.
- Group reflection.

The platform MUST distinguish individual contribution from group outcome where the assessment or learning framework requires that distinction.

Group membership MUST be scoped to the relevant activity and institution.

A group participant MUST NOT automatically gain access to unrelated learner records or private communications.

## 18. Teacher, tutor and facilitator workflows

Teachers and facilitators MAY:

- Create learning activities.
- Publish resources.
- Assign work.
- Facilitate discussions.
- Monitor participation.
- Provide feedback.
- Review submissions.
- Recommend interventions.
- Record approved learning observations.

Their permissions MUST follow institutional authorization.

A teaching assignment MUST NOT automatically grant unrestricted access to every learner record within the institution.

The platform MUST preserve the distinction between instructional feedback, assessment marking and official academic approval.

## 19. Feedback and learner support

OmniEd SHOULD support:

- Formative feedback.
- Summative feedback.
- Peer feedback.
- Instructor feedback.
- Automated feedback.
- Learning guidance.
- Remediation recommendations.

Feedback MUST identify its source where relevant.

Automated feedback MUST be distinguishable from human-approved academic decisions.

Sensitive feedback MUST be protected according to its classification.

The platform SHOULD support constructive, accessible and age-appropriate feedback.

## 20. Accessibility and inclusive instructional design

Learning experiences MUST comply with applicable accessibility requirements and approved institutional accommodations.

The platform SHOULD support:

- Screen readers.
- Keyboard navigation.
- Captions.
- Transcripts.
- Audio alternatives.
- Adjustable presentation.
- Accessible documents.
- Multiple languages.
- Right-to-left interfaces.
- Alternative response methods.
- Assistive technologies.
- Flexible participation methods.

Accessibility MUST be considered during content creation, not added only after publication.

The platform SHOULD identify inaccessible resources before they are adopted into required learning pathways.

## 21. Multilingual learning and cultural context

OmniEd MUST support multilingual instructional content and culturally adaptable delivery.

The platform SHOULD distinguish:

- Original instructional language.
- Translation.
- Adaptation.
- Localized terminology.
- Regional examples.
- Cultural context.
- Language proficiency expectations.

A translation MUST NOT silently replace the authoritative original content.

Translated resources SHOULD preserve source version and translation provenance.

Language preferences MUST NOT be treated as evidence of citizenship, nationality or legal jurisdiction.

## 22. Offline and low-bandwidth learning

Offline and low-bandwidth operation MUST be treated as a core delivery requirement.

The platform SHOULD support:

- Downloadable learning packages.
- Compressed resources.
- Text-first delivery.
- Audio-only alternatives.
- Local progress capture.
- Deferred submissions.
- Local resource indexes.
- Synchronization after reconnection.
- Shared-device workflows.
- Interrupted download recovery.

Offline packages MUST preserve:

- Package identity.
- Content version.
- Issuing authority.
- Integrity evidence.
- Expiration or revocation rules where applicable.
- License restrictions.
- Applicable learner or institution scope.

Offline progress MUST retain provenance and synchronization status.

A locally completed activity MUST NOT automatically become an accepted academic result.

## 23. Learning package and content distribution

Learning packages SHOULD be portable across approved devices and environments.

A package MUST identify:

- Package ID.
- Content version.
- Required runtime capabilities.
- Resource manifest.
- Language.
- Accessibility characteristics.
- License.
- Integrity evidence.
- Dependencies.
- Compatibility requirements.

The architecture SHOULD avoid binding learning content to one device, operating system or cloud provider.

Updates MUST NOT silently invalidate learner work or alter the content used in an already completed assessment.

## 24. Adaptive and personalized learning

OmniEd MAY support adaptive learning where institutionally approved.

Adaptation MAY use:

- Demonstrated competencies.
- Learning progress.
- Approved learner preferences.
- Assessment evidence.
- Accessibility requirements.
- Instructor guidance.

Adaptive systems MUST explain the basis and limitations of significant recommendations.

Learners and authorized educators SHOULD be able to review relevant recommendations.

Adaptive pathways MUST NOT silently restrict educational opportunities based on unverified predictions.

Institutions MUST be able to disable adaptive features.

## 25. AI-assisted instruction

AI MAY support:

- Explanations.
- Practice questions.
- Study guidance.
- Translation.
- Resource discovery.
- Formative feedback.
- Lesson preparation.
- Accessibility support.
- Instructor assistance.
- Approved learning recommendations.

AI systems MUST NOT become the authoritative source of institutional curriculum or academic decisions.

AI-generated content MUST be appropriately identified and reviewable.

AI services MUST respect:

- Learner privacy.
- Age-appropriate safeguards.
- Institutional policy.
- Content licensing.
- Data minimization.
- Approved model access.
- Human accountability.
- Uncertainty disclosure.

AI-generated educational content MUST NOT be presented as verified factual material without appropriate validation.

Learner submissions and institutional content MUST NOT be used for model training or unrelated secondary purposes without an approved lawful basis and appropriate authorization.

## 26. Learning analytics and instructional intelligence

Learning analytics MAY help educators understand:

- Participation.
- Progress.
- Learning resource effectiveness.
- Completion.
- Engagement.
- Competency evidence.
- Support needs.

The platform MUST distinguish observed data from inferred or predicted outcomes.

Analytics MUST NOT automatically establish:

- Academic misconduct.
- Learner motivation.
- Ability.
- Disability.
- Disciplinary risk.
- Future academic failure.
- Qualification eligibility.

High-impact decisions MUST follow the appropriate academic and institutional authority.

Analytics access MUST be purpose-limited and privacy-preserving.

## 27. Learning and safeguarding boundaries

Learning delivery MUST integrate with safeguarding requirements without replacing them.

Classroom activities, supervised learning, remote instruction and group activities MUST follow applicable safeguarding policy.

The platform MUST NOT treat:

- A learner being online as proof of supervision.
- A teacher being assigned as proof of continuous presence.
- Attendance as proof of safe handover.
- A notification as proof that a responsible adult received it.
- Activity completion as proof of safeguarding compliance.

CST requirements remain governed by the UEP Safeguarding Architecture.

## 28. Content licensing and intellectual property

Learning content MUST preserve applicable licensing and intellectual property restrictions.

The platform SHOULD record:

- Content owner.
- Author.
- License.
- Usage rights.
- Redistribution rights.
- Modification permissions.
- Attribution requirements.
- Expiration or withdrawal conditions.

A resource available to one institution MUST NOT automatically be redistributed to another institution.

Extensions and third-party content providers MUST declare applicable licensing and data use conditions.

## 29. Learning system interoperability

OmniEd MAY integrate with external:

- Learning management systems.
- Content repositories.
- Digital libraries.
- Virtual classroom providers.
- Assessment systems.
- Curriculum registries.
- Simulation environments.
- Learning tools.
- Institutional student systems.

Integration MUST preserve identity, enrollment, content ownership, version, provenance and authorization.

An external activity completion signal MUST NOT automatically establish an official academic outcome.

The receiving domain MUST validate the applicable contract and authority.

## 30. Reliability and learning continuity

Learning delivery SHOULD remain usable during network interruption and service degradation.

The platform MUST protect:

- Learner submissions.
- Content versions.
- Instructor feedback.
- Learning progress.
- Activity assignments.
- Course enrollment references.
- Synchronization evidence.

Recovery MUST NOT silently duplicate submissions, overwrite progress or change assessment conditions.

Indeterminate submissions MUST be reconciled before an unsafe retry.

## 31. Learning data governance

Learning records MUST have defined ownership and lifecycle rules.

The platform MUST distinguish:

- Authoritative learning records.
- Instructor observations.
- Learner-generated content.
- Participation telemetry.
- Derived progress indicators.
- Analytics projections.
- AI-generated recommendations.

Each category MUST have appropriate access, retention, correction and deletion policies.

Learning analytics and derived profiles MUST NOT silently become authoritative institutional records.

## 32. Verification and conformance

The implementation MUST demonstrate the following scenarios:

1. An institution can select different pedagogical models.
2. Curriculum versions remain identifiable over time.
3. Historical learning records retain their original curriculum context.
4. A resource view does not automatically establish mastery.
5. An activity completion does not automatically establish an approved academic result.
6. A pathway can support both linear and branching progression.
7. An unverified prediction cannot automatically block learner progression.
8. A competency can reference multiple evidence sources.
9. Automated feedback is distinguishable from human-approved decisions.
10. Group participation does not disclose unrelated learner records.
11. A teacher's assignment does not grant unrestricted institutional access.
12. Inaccessible content can be identified before required adoption.
13. A translation preserves the original content version and provenance.
14. Offline progress is distinguishable from centrally accepted progress.
15. Duplicate offline submissions do not create duplicate academic outcomes.
16. An external learning completion signal is validated before acceptance.
17. An AI-generated explanation is not automatically represented as verified institutional content.
18. AI recommendations do not silently become mandatory academic decisions.
19. A learner can access approved low-bandwidth alternatives.
20. A learning package preserves licensing and integrity evidence.
21. A restored backup does not duplicate learner submissions.
22. Analytics do not silently establish disciplinary or academic decisions.
23. Learning activity does not replace safeguarding handover requirements.
24. A content update does not silently alter the resource version used in historical assessment.

Independent implementations MUST demonstrate applicable learning contracts without depending on OmniEd private implementation details.

## 33. Alternatives considered

### 33.1 One mandatory pedagogical model

Rejected because educational institutions have different instructional philosophies, regulatory requirements and learner populations.

### 33.2 Treat every course as a fixed sequence of videos and quizzes

Rejected because learning may involve practical work, collaboration, mentoring, projects, research, demonstrations and other experiences.

### 33.3 Use time-on-platform as proof of learning

Rejected because system activity does not establish understanding or competency.

### 33.4 Let adaptive AI control all learner progression

Rejected because automated predictions do not establish academic authority and can create unfair restrictions.

### 33.5 Require continuous connectivity

Rejected because many learners and institutions operate under constrained or unreliable network conditions.

## 34. Consequences

### Positive consequences

- Support for diverse educational models.
- International curriculum flexibility.
- Better alignment between objectives and evidence.
- Improved instructional adaptability.
- Stronger learner autonomy.
- Better accessibility.
- Low-bandwidth learning support.
- Clear separation between progress and achievement.
- Safer AI-assisted learning.
- Improved institutional ownership and governance.

### Costs and trade-offs

- More flexible data and workflow models.
- Curriculum version management.
- Additional content governance.
- More complex learning progress evaluation.
- Accessibility testing.
- Offline synchronization.
- Additional AI oversight.
- Integration and conformance effort.

These costs are necessary to support different education systems without imposing an inflexible global model.

## 35. Open questions requiring governance

1. Which learning content package formats should be supported first?
2. Which curriculum interoperability standards should be adopted?
3. What accessibility baseline should apply to mandatory learning resources?
4. Which offline learning capabilities should be included in the initial implementation?
5. Which pedagogical templates should be supplied by default?
6. Which learning analytics may be enabled for different age groups?
7. Which AI instructional features should be disabled by default?
8. What evidence is required for competency mastery under different frameworks?
9. Which third-party learning content licenses may be supported?
10. Which external learning platform integrations should be prioritized?
11. What learner data retention profiles apply to different learning activity categories?
12. Which adaptive learning features require formal institutional approval?

These questions remain open and MUST NOT be represented as approved policy.

## 36. Dependencies and related architecture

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
- UEP-ADR-004 — Canonical Command, Event and Query Envelope.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-013 — Integration Contract Versioning, Compatibility and Conformance.
- UEP-ADR-014 — Extension Sandbox and Permission Model.
- UEP-ADR-016 — Data Portability and Export Format.
- UEP-ADR-017 — AI Model Governance and Evaluation Profile.

### OmniEd dependencies

- OmniEd Data Architecture and Information Governance.
- OmniEd People, Admissions, Enrollment and Attendance Architecture.
- OmniEd Assessment, Academic Records, Examinations and Qualifications Architecture.
- OmniEd Institutional Governance and Organization Architecture.
- OmniEd API and Integration Architecture.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Notification and Communication Architecture.
- OmniEd Search and Discovery Architecture.
- OmniEd Reporting, Analytics and Institutional Intelligence Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Multilingual and International Education Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Security Operations and Incident Response Architecture.

## 37. Approval and change control

This document is proposed for architecture review.

It is not formally approved.

Approval requires:

- UEP consistency review.
- Learning domain review.
- Curriculum and instructional review.
- Academic assessment review.
- Accessibility review.
- Privacy and safeguarding review.
- AI governance review.
- Conformance review.
- Governance approval by the designated authority.
- Recorded approval evidence.
- Version and change history.

No implementation may claim formal conformance solely because it follows this draft.

## 38. Final architectural rule

**OmniEd supports learning; it does not define one universal way to teach or claim that system activity proves learning.**

Curricula remain governed by their authorities. Learning objectives, activities, participation, progress, mastery and academic outcomes remain distinct. Offline evidence retains its provenance. AI remains subordinate to accountable educators and institutions.

Every learning experience MUST preserve educational context, accessibility, learner privacy, institutional authority, content integrity and the evidence needed to understand what was actually learned.