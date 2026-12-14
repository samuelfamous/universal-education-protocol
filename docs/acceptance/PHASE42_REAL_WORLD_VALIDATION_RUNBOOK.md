# Phase 42 — OmniEd Independent Deployment and Real-World Validation Runbook

**Baseline Commit:** `ca3be12` (`1,123` passing unit/integration tests, `0` failures)  
**Validation Gate:** `node scripts/phase42-validation-gate.mjs`  
**Current Honest Posture:** `ENGINEERING_AND_SIMULATION_VERIFIED` (`7` external institutional evidence pillars pending real-world sign-off)

## 1. Seven Evidence Pillars Required for Real-World Validation

| Pillar | Validation Scope | Required External Evidence |
| :--- | :--- | :--- |
| **42.1 Deployment Reproducibility** | Clean install without dev shortcuts | Production `NODE_ENV=production`, `0700`/`0600` SQLite permissions, non-co-located `UEP_BACKUP_DIR`, and verified `/health/live` + `/health/ready` |
| **42.2 Complete Institutional Journey** | All 15 canonical domains (`OM-D01`..`OM-D15`) | Single-tenant execution across Onboarding, Identity, Teaching, Learning, Assessment, Family, Safeguarding, Operations, Finance, AI, and Reporting |
| **42.3 Real-Device Validation** | Physical Android & Desktop hardware | Native Android Keystore and macOS Secure Enclave / Linux TPM key wrapping, offline capture, and post-rotation recovery (`isEmulatorOrSimulated: false`) |
| **42.4 Institutional Integration** | Live IdP & SIS/UEP endpoints | Non-placeholder HTTPS OIDC issuer discovery + signed record exchange (`HTTP 202 PENDING` -> verified institutional disposition) |
| **42.5 Operational Resilience** | Backup, restore, upgrade & incident drills | Executed `npm run release:drill` on institutional host + schema migration & rollback verification |
| **42.6 Independent Acceptance** | External institutional steward sign-off | Signed SHA-256 attestation digest from an external institutional signatory (`scripts/phase25-verify-signoff.mjs`), blocking platform self-approval |
| **42.7 Low-Data Safeguarding** | Disconnected & metered-network trial | Offline queue priority preemption for child safeguarding, blocked offline custody release, and verified reconciliation upon reconnect |

## 2. Generating an External Partner Intake Kit

```fish
node scripts/phase25-partner-intake.mjs --non-interactive --institution-id <inst-id> --tenant-id <tenant-id> --out-dir /tmp/omnied-pilot-intake
```

## 3. Building & Executing the Phase 42 Deployment Evidence Package



```fish

node scripts/phase42-build-evidence-package.mjs --out-dir /tmp/omnied-phase42-evidence --institution-id <inst-id> --tenant-id <tenant-id>

and node scripts/phase42-clean-install-runner.mjs --package-dir /tmp/omnied-phase42-evidence --staging-dir /tmp/omnied-phase42-clean-install

and node scripts/phase42-validation-gate.mjs

```
