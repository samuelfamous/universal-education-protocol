# OmniEd Phase 41 — Institutional Acceptance Dossier

**Baseline Architecture:** UEP Foundation + 15 Canonical OmniEd Domains (`OM-D01`..`OM-D15`, 19 Runtime Modules)  
**Validation Gate:** `node scripts/phase41-institutional-validation.mjs`  
**Architectural Boundary:** OmniEd preserves full institutional sovereignty. Submission acceptance (`HTTP 202`, `disposition: PENDING`) and disconnected offline execution never fabricate institutional acceptance (`ACCEPTED`).

## 1. Six-Pillar Institutional Validation Matrix

| Pillar | Validation Requirement | Enforcing Repository Artifact | Verification Gate |
| :--- | :--- | :--- | :--- |
| **1. Platform Completeness** | All 15 canonical domains & 19 runtime modules verified at `WORKFLOW_VERIFIED` with zero unbacked `PILOT_READY` claims | `src/domain/omnied-implementation-maturity.mjs`, `docs/acceptance/MATURITY_CLASSIFICATION_LEDGER.md` | `node scripts/phase41-readiness-gate.mjs` |
| **2. Cross-Domain Workflows** | End-to-end coherence across Academic, Teaching, Safeguarding, Operations, Finance, AI, and UEP Interop | `src/domain/omnied-domain-platform.mjs` (`createWave5CrossDomainPlatformSuite`) | `node --test tests/phase41/phase41-wave2-institutional-coherence.test.mjs` |
| **3. Institutional Deployment** | Reproducible startup, `/health/live` & `/health/ready` `200`, partner intake bundle, encrypted backup & WAL restore | `scripts/deployment-smoke-test.mjs`, `scripts/recovery-exercise.mjs`, `scripts/release-gate.mjs` | `npm run smoke:test` & `npm run release:drill` |
| **4. Security & Safeguarding** | Unauthenticated `401` fail-closed, AI blocked from protected decisions, unverified pickup blocked in `PENDING_INSTITUTIONAL_VERIFICATION` | `src/security/*`, `src/domain/slices/safeguarding-and-transportation-slice.mjs` | `node --test tests/security/*.test.mjs tests/phase41/*.test.mjs` |
| **5. Offline-First Acceptance** | Disconnected SQLite journaling records provisional actions while blocking offline custody grants until reconciliation | `src/offline/*`, `src/domain/slices/universal-experience-orchestrator.mjs` | `node --test tests/phase41/phase41-wave2-institutional-coherence.test.mjs` |
| **6. Independent Acceptance** | External partner intake remains `PENDING_INDEPENDENT_EVIDENCE` until signed institutional evaluation is recorded | `scripts/phase25-partner-intake.mjs`, `scripts/release-gate.mjs` | `node scripts/phase41-institutional-validation.mjs` |

## 2. External Institution Sign-Off Criteria

To promote a canonical domain from `WORKFLOW_VERIFIED` to `INSTITUTION_PILOT_READY`, an adopting institution must complete:
1. Non-placeholder OIDC issuer and SIS/UEP endpoint verification (`scripts/phase25-partner-intake.mjs`).
2. Live backup, incident quarantine, and rollback-floor recovery drill (`npm run release:drill`).
3. Recorded `external_institution_signoff` evidence bound to the institution tenant in `createImplementationMaturityRegistry()`.
