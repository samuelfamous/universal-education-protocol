# Phase 39.3 — Learning and Teaching Execution

## Overview
Workstream 39.3 establishes durable, offline-capable Learning & Curriculum Foundation and Teaching Execution inside OmniEd (`src/domain/slices/learning-and-teaching-slice.mjs`) without bypassing UEP authority, domain data boundaries, or assessment governance.

## Implemented Capabilities (39.3.1 – 39.3.6)
1. **39.3.1 Learning & Curriculum Foundation (`defineCurriculumUnit`)**: Durable syllabi, grade bands, and learning outcomes persisted in SQLite (`curriculum_units`) with optimistic revision checks (`CURRICULUM_REVISION_CONFLICT`).
2. **39.3.2 Teaching Execution (`publishLessonPlan`, `scheduleInstructionalSession`, `publishAssignment`, `recordAttendanceMark`)**: Lesson preparation linked to curriculum units/OER resources, cohort instructional sessions, offline-ready assignments, and attendance roll calls.
3. **39.3.3 Learner Activity, Drafts & Formative Feedback (`submitLearnerActivity`, `recordEducatorFeedback`, `recordMasteryCheckpoint`)**: Versioned `DRAFT` / `SUBMITTED` learner artifacts, formative educator feedback, and mastery checkpoints with `official_grade_created: false`.
4. **39.3.4 Universal Offline Integration**: Integrates with `learningProgressWorkflow`, `classroomAttendanceWorkflow`, and `offlineBridge`, marking offline records `PROVISIONAL_OFFLINE` (`authoritative_acceptance: false`) and enforcing `<= 4 KB` low-data payload limits.
5. **39.3.5 Cross-Domain Governed Handoffs**: Exposes `buildAssessmentHandoffEnvelope` (requiring `assessment` domain moderation before official grades) and `buildFamilyProgressDigest` (low-data caregiver digest).
6. **39.3.6 Assurance**: Verified via `tests/domain/phase39-3-learning-teaching-execution.test.mjs`, `npm test`, `npm run release:gate`, and `npm run smoke:test`.
