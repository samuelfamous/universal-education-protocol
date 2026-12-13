# Phase 39.6 — Universal Experience Integration

## Overview
Phase 39.6 connects OmniEd’s domain slices (`identity_and_institutions`, `learning_and_teaching`, `assessment_and_records`, and `child_safeguarding`) into one coherent, identity-aware product experience in `src/domain/slices/universal-experience-orchestrator.mjs`.

## Architectural Invariant
**The experience layer coordinates and presents capabilities; it never becomes a second authorization system or bypasses domain ownership.** Every workspace navigation item, cross-domain action, notification view, and role-scoped projection delegates authority to UEP `sharedServices` and the underlying domain slices.

## Seven Integrated Workstreams
1. **Universal Navigation & Identity-Aware Experiences (`resolveUniversalExperienceWorkspace`)**: Resolves persona workspaces (`LEARNER`, `EDUCATOR`, `FAMILY`, `INSTITUTION_ADMIN`, `AUTHORIZED_PARTNER`) and strips navigation items denied by UEP.
2. **Cross-Domain Workflows**: Coordinates onboarding, educator daily teaching + learning pathways, offline learner progress/assessments, official grading + credentialing, single-use pickup pass handovers, and CST safeguarding alert workflows.
3. **Unified Notifications & Tasks (`getUnifiedNotificationsAndTasks`)**: Aggregates guardian notices, safeguarding alerts, and offline sync tasks while preserving `acknowledgment_is_completion: false`.
4. **Role- & Relationship-Aware Views (`getRoleScopedExperienceView`)**: Enforces learner self-scope, active guardian custody links for families, and redacted credential-only views for authorized partners.
5. **Offline-First Experience (`getOfflineExperienceStatus`)**: Surfaces queued action counts, provisional states (`PROVISIONAL_OFFLINE`, `PENDING_INSTITUTIONAL_VERIFICATION`), and explicit offline authority limitations.
6. **Responsive, Accessible Product Foundation (`createAccessibleProductFoundation`, `renderAccessibleExperienceShell`)**: Enforces WCAG 2.2 AA tokens, semantic landmarks, assertive safeguarding ARIA live regions, keyboard shortcuts, and low-bandwidth/high-contrast/reduced-motion attributes.
7. **End-to-End Assurance (`tests/domain/phase39-6-universal-experience-integration.test.mjs`)**: Verifies full cross-domain flows and proves negative boundary enforcement against UEP denials, cross-learner/cross-family access, and standalone token release attempts.
