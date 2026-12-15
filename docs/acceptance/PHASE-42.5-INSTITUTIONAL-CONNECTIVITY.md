# Phase 42.5 — Live Institutional Connectivity

**Status:** Framework Verified (`ENGINEERING_FOUNDATION_VERIFIED`) · Live External Endpoints: `PENDING_LIVE_INSTITUTIONAL_ENDPOINT`
**Baseline Commit:** `13184ab`
**CLI Runner:** `npm run verify:wave42-5 -- --input <connectivity-evidence.json>`
**Implementation:** `scripts/verify-phase42-live-connectivity.mjs` · `tests/governance/phase42-live-connectivity.test.mjs`

## Scope Implemented & Verified (42.5.1–42.5.6)

| Subphase | Capability | Verification Enforcement | Current Evidence Status |
| :--- | :--- | :--- | :--- |
| **42.5.1** | Live OIDC Provider Integration | HTTPS-only discovery, exact issuer match, JWKS retrieval, RS256/ES256 signature verification (runtime default; EdDSA accepted when `OIDC_ALGORITHMS` includes it, matching handoff manifests), `aud`/`exp`/`nonce`/`state` checks, key rotation & outage handling | Automated contract verified; live institutional IdP pending |
| **42.5.2** | Institutional Identity Federation | Deterministic external `sub` -> canonical OmniEd actor mapping, tenant/institution boundary checks, ambiguity rejection, suspension/revocation enforcement | Automated contract verified; live institutional IdP pending |
| **42.5.3** | Live SIS Integration | Authenticated HTTPS exchange, UEP schema conformance, provenance binding, idempotency replay protection, explicit human conflict escalation | Automated contract verified; live SIS endpoint pending |
| **42.5.4** | Integration Security | Secret/token/credential redaction in evidence records, least-privilege actor scoping, cross-institution isolation | Automated contract verified |
| **42.5.5** | Integration Resilience | Provider outage detection, interrupted transfer recovery checks, no blind retries or fabricated success | Automated contract verified |
| **42.5.6** | Independent Connectivity Evidence | Credential-free SHA-256 evidence envelope; fails closed to `PENDING_LIVE_INSTITUTIONAL_ENDPOINT` when real endpoints are absent | Automated contract verified |


Numbering note: this phase covers what the legacy wave scheme called 42.4 (`wave42_4_externalOidcAndSisReceipt`). See `PHASE-42-NUMBERING-AND-COMMANDS.md`.
