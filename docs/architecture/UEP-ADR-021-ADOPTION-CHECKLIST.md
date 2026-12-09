# UEP-ADR-021 Governance Review & Adoption Sign-Off Checklist

**Document Scope:** Governance review and adoption checklist for **UEP-ADR-021** (*Production Trust Boundaries and Runtime Assurance*), including related operational recovery and assurance checks.

**Historical Engineering Evidence (2026-12-07):** This checklist records 836/836 unit/integration tests and 14/14 protocol contract tests. ADR-021 Section 11 records 827/827 unit/integration tests and 14/14 protocol tests for the same date. The unit/integration count discrepancy is unresolved; no immutable commit SHA is recorded here, and neither count establishes current test status.
**Governance Principle:** Passing automated contract tests proves deterministic enforcement in code; it **does not** substitute for external institutional authority delegation, identity provider (OIDC/JWKS) custody, or production operational sign-off.

---

## Gate 1: Automated Contract & Code Conformance (Engineering Verification)

This section records engineering verification claims and historical test evidence. Its entries do not independently establish current CI status or current repository conformance.

- [ ] **Historical End-to-End Automated Test Suite (`npm test`, recorded 2026-12-07; reconciliation pending):** This checklist records **836/836** unit, integration, concurrency, and adversarial tests. ADR-021 Section 11 records **827/827** for the same date. The discrepancy requires original run logs and commit identification before either count is treated as authoritative.
- [x] **Protocol Envelope & Schema Conformance (`npm run test:protocol`):** All **14/14** JSON Schema Draft 2020-12 envelope tests pass without conflating structural validity with institutional authorization.
- [x] **Deployment Reproducibility (`npm run verify:deployment`):** Verified Node.js `22.22.3`, lockfile v3 integrity, clean repository root, and bounded production dependency graph (`canonicalize`, `jose`).
- [x] **Isolated SQLite Backup & Restore Drill (`restoreSqliteBackup`):**
  - [x] Restores into a distinct target path and refuses to overwrite live or existing files.
  - [x] Leaves the live SQLite database file byte-for-byte untouched.
  - [x] Verifies `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = ok`, and latest schema migration (`v13`).
  - [x] Preserves canonical event identity (`uep-event-identity-jcs-v1`), submission/disposition history, and tenant authority revisions, and rejects stale post-restore writes.
- [x] **Prohibited-Secret & Diagnostic Sanitization Guards:**
  - [x] `parseProductionDeploymentConfig` fails closed when prohibited secret environment variables are present.
  - [x] `sanitizeDiagnosticMessage` and `redactSensitiveValue` strip bearer tokens, JWTs, URL credentials, and query strings from `/health/ready` diagnostics.
- [x] **Governed Authority Signing Key Lifecycle & Cryptographic Verification:**
  - [x] `createSigningKeyLifecycleService` enforces authenticated identity, trusted context resolution, tenant authority revision checks, PDP/PEP policy authorization, and single-use multi-approver trust-anchor bootstrap without self-elevation.
  - [x] `createSqliteKeyLifecycleRepository` executes key rotation inside a single `BEGIN IMMEDIATE` transaction, enforces optimistic expected-status predicates on transitions, computes RFC 7638 JWK thumbprints, and validates envelope key ownership, role, tenant, and target binding before persistence.
  - [x] `cryptographic-trust-verifier` binds publication events to expected publication/version/set/authority identity and enforces governing authority alignment across policy publication, reviewer approvals, and revocation assertions.
- [x] **Single-Database Provenance & Fail-Closed Composition:**
  - [x] `strictProvenance` rejects unverified or permissive zero-argument security callbacks.
  - [x] Composition rejects split-brain SQLite connections across event ledger, identity authority, and policy authority repositories.
  - [x] Unconfigured or degraded authorization/JWKS states fail closed (`503` / `401` / `403`) without writing to the ledger.

---

## Gate 2: External Production Authority & Credential Custody (Human & Infrastructure Sign-Off)

These controls **cannot** be satisfied by unit tests and must be attested by designated infrastructure, security, and institutional governance owners prior to promoting `UEP-ADR-021` from `Proposed` to `Accepted` in production.

- [ ] **Production OIDC / Identity Provider Custody:**
  - [ ] Dedicated production OIDC `issuer` (HTTPS) and `jwks_uri` endpoints provisioned and reachable only over TLS 1.2+.
  - [ ] Asymmetric signing keys (`RS256` / `ES256` / `EdDSA`) generated and stored in an external KMS/HSM; symmetric algorithms (`HS256`/`HS384`/`HS512`) explicitly disallowed.
  - [ ] Key rotation schedule, JWKS cache TTL, and emergency key revocation runbook tested against live IdP endpoints.
- [ ] **Institutional Tenant & Policy Authority Provisioning:**
  - [ ] Root tenant records, active institutional memberships, and platform/system authority grants provisioned via governed administrative workflows (never seeded from test fixtures).
  - [ ] Policy sets, policy versions, canonical content digests, reviewer approval quorums, and publication events signed off by accountable institutional owners.
  - [ ] Decision revocation and policy suspension propagation latency verified end-to-end.
- [ ] **Persistence Storage, Encryption & Off-Host Backup Custody:**
  - [ ] `DATABASE_PATH` mounted on persistent, access-controlled block storage with OS file permissions (`0600` / dedicated service UID) and volume encryption at rest.
  - [ ] Automated backup schedule configured to write snapshots to isolated, immutable off-host storage (`createSqliteBackup` + `verifySqliteBackup`).
  - [ ] Scheduled recovery drill (`restoreSqliteBackup`) executed on an isolated staging host with verified RPO/RTO metrics.
- [ ] **Network Perimeter, TLS Termination & Secret Management:**
  - [ ] Reverse proxy / ingress configured with TLS termination, rate limiting, and strict header/body size ceilings aligned with `parseRuntimeConfig`.
  - [ ] Process environment audited to confirm zero static signing secrets or raw credentials are injected into the Node.js runtime environment.
  - [ ] `/health/live` and `/health/ready` access scoped appropriately for orchestrator probes and observability scrapers.

---

## Gate 3: Formal ADR-021 Adoption Sign-Off Record

| Role | Scope of Attestation | Owner | Status | Date |
|---|---|---|---|---|
| **Protocol / Runtime Lead** | Historical Gate 1 sign-off recorded 2026-12-07; this checklist states 836/836 unit/integration tests, while ADR-021 Section 11 states 827/827 for that date; both record 14/14 protocol tests. Count discrepancy unresolved; current verification not established. | Samuel Famous | **Historical sign-off — not current verification** | 2026-12-07 |
| **Security & Identity Owner** | OIDC/JWKS custody, key rotation, secret boundary audit | *Pending* | Pending | — |
| **Platform / SRE Owner** | Persistent storage, TLS ingress, backup/restore drill | *Pending* | Pending | — |
| **Institutional Governance Owner** | Tenant/institution authority grants & policy quorum sign-off | *Pending* | Pending | — |
