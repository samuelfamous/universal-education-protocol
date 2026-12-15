# Phase 42 numbering, commands and environment names

Two numbering schemes exist in the repository. This page is the single crosswalk between them. Where a document and this page disagree, this page and the code win.

## Canonical scheme

Use the **phase** scheme (42.5 connectivity, 42.6 resilience, 42.7 sign-off) in all new documents and partner-facing material. The older **wave** scheme (42.1 to 42.5) survives only where it is part of a signed data format: the `wave42VerificationReceipts` keys in `04-external-institutional-signoff-attestation.json`, which `scripts/verify-phase42-partner-handoff.mjs` checks by name. Do not rename those keys without a schema version bump.

## Crosswalk

| Legacy wave (receipt key) | What it proves | Canonical phase | Evidence stage (trust store / workspace) | Command |
| :--- | :--- | :--- | :--- | :--- |
| 42.1 `wave42_1_cleanConfigVerified` | Clean install and production config | Deployment (evidence level 2) | `DEPLOYMENT` → `clean-install-evidence.json` | `npm run verify:deployment`, `node scripts/phase42-1-clean-env-verify.mjs` |
| 42.2 `wave42_2_sqliteRehearsalVerified` | SQLite clean-room rehearsal | Deployment (evidence level 2) | `DEPLOYMENT` → `clean-install-evidence.json` | `node scripts/wave42-2-clean-room-rehearsal.mjs` |
| 42.3 `wave42_3_realDeviceAttestationReceipt` | Real-device hardware keystore | Deployment (evidence level 2) | `DEPLOYMENT` → `device-hardware-evidence.json` | `npm run verify:wave42-3 -- --require-real-device` |
| 42.4 `wave42_4_externalOidcAndSisReceipt` | Live OIDC and SIS exchange | **Phase 42.5** Live institutional connectivity | `EXTERNAL_CONNECTIVITY` → `live-integration-evidence.json` | `npm run verify:wave42-4`, then `npm run verify:wave42-5 -- --input <file>` |
| 42.5 `wave42_5_restoreDrillReceipt` | Backup and restore drill | **Phase 42.6** Operational resilience | `OPERATIONAL_RESILIENCE` → `resilience-and-signoff-evidence.json` | `npm run release:drill`, then `npm run verify:wave42-6 -- --input <file>` |
| (none) | Independent institutional sign-off | **Phase 42.7** Independent acceptance | All stages plus `INSTITUTIONAL_JOURNEY` | `npm run verify:wave42-7 -- --input <file>` |

**Watch out:** `npm run verify:wave42-5` runs the **Phase 42.5 connectivity** verifier, not the legacy wave 42.5 restore drill. The restore drill is `npm run release:drill`.

The real-device keystore step (legacy 42.3) is required evidence under `DEPLOYMENT`. Checklists that jump straight to Phase 42.5 must still include it.

## Command names

| Use | Do not use | Notes |
| :--- | :--- | :--- |
| `npm run release:drill` | `npm run recovery:exercise` | `recovery:exercise` is not defined in `package.json`. `release:drill` runs `scripts/recovery-exercise.mjs`. |
| `npm run handoff:verify -- --dir <dir>` | | Diagnostic only. It cannot establish institution authority, live OIDC trust or replay protection by itself. |

## Environment variable names (from `src/runtime/production-config.mjs`)

| Variable | Required in production | Notes |
| :--- | :--- | :--- |
| `NODE_ENV=production` | yes | |
| `HOST`, `PORT` | yes | |
| `DATABASE_PATH` | yes | Inside a `0700` directory, file mode `0600`. Not `UEP_DATABASE_PATH`. |
| `UEP_BACKUP_DIR` | yes for backups | Must not share the database directory. |
| `OIDC_ISSUER` | for OIDC | Not `OIDC_ISSUER_URL`. |
| `OIDC_AUDIENCE` | for OIDC | Handoff packets use `omnied-institutional-api`. |
| `OIDC_JWKS_URI` | for OIDC | |
| `OIDC_ALGORITHMS` | optional | Defaults to `RS256,ES256`. Set `RS256,ES256,EdDSA` to match the algorithms advertised in handoff manifests. Symmetric algorithms are rejected. |
| `PHASE42_EVIDENCE_TRUST_STORE` | for signed evidence | Path to, or inline JSON of, the evidence trust store. See `PHASE42-TRUST-STORE-SETUP.md`. |
| `UEP_LIVE_OIDC_ISSUER_URL`, `UEP_LIVE_OIDC_AUDIENCE`, `UEP_LIVE_SIS_ENDPOINT_URL` | connectivity verifier only | Read by the Phase 42.5 live connectivity verifier, not by the server. |

## JWT algorithms

The Phase 42.5 spec names RS256 and ES256 because those are the runtime defaults. The wave 42.4 OIDC verifier (`src/integration/wave42-4-institutional-oidc-verifier.mjs`) and the handoff manifests also accept EdDSA (Ed25519, `kty: OKP`). A partner IdP that signs with EdDSA needs `OIDC_ALGORITHMS` to include `EdDSA` on the server.
