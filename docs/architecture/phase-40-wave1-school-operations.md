# Phase 40 Wave 1 — School Operations, Offline Content Bundles & Family Engagement

## Overview
Phase 40 Wave 1 promotes three foundational school-operations areas into a SQLite-backed execution slice (`src/domain/slices/wave1-school-operations-slice.mjs`) wired to UEP authorization and offline provisional capture:

1. **Resources & Content (`resources_and_content`)**: Registers offline-ready syllabus/OER content bundles (`registerContentBundle`, `getContentBundle`) with SHA-256 manifest digests.
2. **Institutional Operations (`institutional_operations`)**: Records campus facility, power/connectivity, and checklist tasks (`recordOperationsTask`, `listOperationsTasks`).
3. **Family Engagement & Communication (`family_engagement_and_communication`)**: Records guardian notices (`recordFamilyNotice`, `listFamilyNotices`), tracks parental consent states (`recordParentalConsent`, `listParentalConsents`), and logs caregiver conferences (`logCaregiverConference`, `listCaregiverConferences`).
