# Phase 39 (Workstreams 39.3–39.5) — Learning & Teaching, Assessment & Records, and Safeguarding & Transportation Vertical Slices

## Implemented Vertical Slices
1. **Workstream 39.3 — Learning & Teaching (`src/domain/slices/learning-and-teaching-slice.mjs`)**
   - Domains: `teaching_and_curriculum` (`teaching.lesson_plans`), `classroom_attendance` (`attendance.sessions`), `learning_progress` (`learning.mastery`)
   - SQLite persistence across restarts, UEP authorization, immutable audit trail, offline provisional capture (`PROVISIONAL_OFFLINE`), and `< 4 KB` low-data bounds.
2. **Workstream 39.4 — Assessment, Academic Records & Credentials (`src/domain/slices/assessment-and-records-slice.mjs`)**
   - Domains: `assessment` (`assessment.scores`), `learner_records` (`records.transcripts`), `credentials_and_certification` (`credentials.awards`)
   - Blocks offline transcript finalization and offline credential issuance; enforces SHA-256 credential claim verification and explicit revocation.
3. **Workstream 39.5 — Child Safeguarding & Transportation (`src/domain/slices/safeguarding-and-transportation-slice.mjs`)**
   - Domain: `child_safeguarding` (`safeguarding.custody`)
   - Enforces fail-closed guardian custody verification, active welfare holds blocking release, dual-human-reviewer welfare hold clearance, and offline provisional handovers (`PENDING_INSTITUTIONAL_VERIFICATION`).

## Validation
- `tests/domain/phase39-slices-39-3-to-39-5.test.mjs`
- `npm test` (1,099 passing tests), `npm run release:gate`, and `npm run smoke:test`
