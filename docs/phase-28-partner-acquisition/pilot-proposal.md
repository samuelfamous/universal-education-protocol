# OmniEd Institutional Pilot — Controlled Pilot Proposal

**A trustworthy educational information-exchange infrastructure**

## Capabilities Demonstrated in the Pilot
- **Connect Existing Institutional Systems:** Integrate alongside your current SIS and OIDC identity provider without replacing core software.
- **Verify Institutional Identity & Authority:** Bind actions to cryptographically verified institutional principals and scoped authority revisions.
- **Exchange Authorized Educational Records:** Execute narrow, governed record issuance (Institution A) and cross-institution verification (Institution B).
- **Preserve Provenance & Auditable History:** Record every submission and disposition transition in an append-only, tamper-evident ledger.
- **Enforce Institutional & Tenant Boundaries:** Isolate tenant data, block cross-tenant spoofing, and fail closed on missing or expired authority.
- **Measure Administrative Efficiency & Reliability:** Compare baseline manual verification time and steps against actual pilot results.

## Pilot Scope & Data Boundary
- **Initial Data:** Synthetic or institution-approved test records only; real student records require explicit legal basis, privacy review, and data-owner authorization.
- **Architecture Boundary:** Single-authoritative-SQLite deployment controlled by the institution or its approved operator (`npm run pilot:25:intake` and `npm run pilot:25:verify`).
