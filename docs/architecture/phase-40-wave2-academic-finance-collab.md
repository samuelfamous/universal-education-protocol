# Phase 40 Wave 2 — Laboratories, Finance & Bursary, Collaboration, and Analytics/Reporting

## Overview
Phase 40 Wave 2 implements a SQLite-backed execution slice (`src/domain/slices/wave2-academic-finance-collab-slice.mjs`) across four domains:

1. **Laboratories & Practical Learning (`laboratories_and_practical_learning`)**: Captures practical lab safety clearance and observations (`recordLabObservation`, `getLabSession`).
2. **Finance & Bursary (`finance_and_bursary`)**: Configures learner fee/bursary schedules (`configureLearnerFeeSchedule`), records receipts (`recordFeeReceipt`), and computes balances (`getLearnerFeeBalance`).
3. **Collaboration & Community (`collaboration`)**: Captures ordered collaboration notes (`postCollaborationNote`, `listThreadNotes`).
4. **Analytics & Regulatory Reporting (`analytics_and_reporting`)**: Generates digested compliance reports (`generateComplianceReport`) and privacy-scoped cohort indicators (`getCohortIndicators`).
