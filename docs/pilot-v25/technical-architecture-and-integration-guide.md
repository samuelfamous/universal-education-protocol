# Technical Architecture & External Integration Guide (Phase 25.2)

## 1. Single-Authoritative-SQLite Deployment Boundary
- Each OmniEd pilot instance runs against a single authoritative SQLite database with WAL mode, foreign keys enabled, and append-only audit triggers.
- Do not introduce unverified multi-writer split-brain topologies or parallel duplicate authorization stores.

## 2. External SIS Integration Contract (`uep.sis.educational-record.v1`)
- External SIS adapters translate institutional record events into canonical payloads containing:
  - `contractVersion`: `uep.sis.educational-record.v1`
  - `tenantId` and `institutionId` (verified against active OmniEd bindings—never self-asserted)
  - `recordId`, `learnerPseudonym`, `credentialType`, `issuedAt`
  - `lawfulBasisRef` and `provenance` (`sisSystemId`, `extractionId`)
  - `claims` object (canonicalized with deterministic SHA-256 digest; conflicting payloads under an existing `recordId` are rejected with `INTEGRITY_CONFLICT`).

## 3. Identity Provider & Connectivity Checks
- Confirm OIDC issuer uses `https://`, subject claims map to bound institutional administrators, and network/TLS connectivity to the SIS endpoint and OmniEd API is verified prior to live pilot traffic.
