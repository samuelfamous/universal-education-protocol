# Phase 39.4 — Assessment and Academic Records

## Overview
Workstream 39.4 extends `src/domain/slices/assessment-and-records-slice.mjs` to implement governed assessment design, rubric versioning, attempt provenance, institutional result moderation, append-only transcript corrections, verifiable credentials, and cross-institution records exchange packages while preserving strict separation from Learning & Curriculum (`39.3`).

## Implemented Capabilities (39.4.1 – 39.4.6)
1. **39.4.1 Assessment Design, Rubrics & Versioned Attempts (`defineAssessment`, `submitAssessmentAttempt`)**: Optimistically versioned assessment definitions (`ASSESSMENT_DEFINITION_CONFLICT`), rubric criteria, grading scale references, and attempts bound to the exact `assessment_version` active at submission.
2. **39.4.2 Educator Marking & Cross-Domain Evidence Intake (`recordAssessmentEvaluation`, `ingestLearningHandoffEnvelope`)**: Separates educator marking (`PROVISIONAL_MARKED`) from official academic results and ingests `learning_to_assessment_evidence_v1` envelopes under `PENDING_ASSESSMENT_MODERATION`.
3. **39.4.3 Institutional Moderation & Official Approval (`approveAssessmentResult`)**: Requires online institutional authority and human-accountable actors; locks approved results against silent overwrites (`APPROVED_RESULT_IMMUTABLE`).
4. **39.4.4 Coherent Learner Academic History & Append-Only Corrections (`appendTranscriptEntry`, `correctTranscriptEntry`, `getLearnerAcademicHistory`, `buildRecordsExchangePackage`)**: Supersedes corrected transcript entries without deleting history and builds PII-free, SHA-256-digested packages for cross-institution records exchange/reconciliation without granting automatic transfer credit.
5. **39.4.5 Offline Assessment & Conflict Handling**: Captures offline attempts and evaluations provisionally via `offlineBridge`, enforces `<= 4 KB` low-data bounds, rejects offline finalization, and blocks last-write-wins overwrites (`ASSESSMENT_REVISION_CONFLICT`).
6. **39.4.6 Integrity & Governance**: Prohibits AI/automated actors (`AI_ACADEMIC_DECISION_FORBIDDEN`) from approving grades, writing transcripts, or issuing/revoking credentials, and blocks prohibited student PII fields (`PROHIBITED_PII_FIELD`).
