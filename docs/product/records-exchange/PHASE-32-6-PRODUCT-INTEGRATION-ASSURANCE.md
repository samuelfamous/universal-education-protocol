# Phase 32.6 — Product Integration Assurance

Status: VERIFIED & INTEGRATED ACROSS CONSOLE, AUTHORIZATION, AND OPERATIONS

## 1. Authorization & Protected-Write Inventory
- **HTTP Write Surface**: `/api/v1/records/reconciliation/cases` (and sub-routes `/:id/decisions`) is registered in the Phase 18.2 protected-write endpoint allowlist (`tests/security/protected-write-inventory.test.mjs`).
- **PEP / PDP & Trusted Context**: Every evaluation (`records:reconcile:evaluate`), read (`records:reconcile:read`), and human resolution (`records:reconcile:resolve`) resolves an external OIDC principal to a canonical `actor_ref`, verifies tenant authority revision, evaluates PDP policy, and executes inside PEP enforcement.
- **SQLite Write Fencing**: `src/records/sqlite-records-reconciliation-repository.mjs` executes all state mutations inside `BEGIN IMMEDIATE;` transactions guarded by `assertCurrentTenantAuthorityRevision()` and database-level append-only triggers on `records_reconciliation_evidence` and `records_reconciliation_decisions`.

## 2. Institutional Console Integration
- `src/product/institutional-console-server.mjs` exposes authenticated reconciliation endpoints under `/api/console/reconciliation/cases` (`POST` evaluate, `GET /:id` inspect, `GET /:id/history` audit chain, `POST /:id/decisions` human resolution) backed directly by `createAuthorizedRecordsReconciliationService` with zero authorization bypass.

## 3. Operational Assurance (Backup, Restore & Monitoring)
- `records_reconciliation_cases`, `records_reconciliation_evidence`, and `records_reconciliation_decisions` reside in the primary SQLite operational database and are covered by `createAssuredSqliteBackup`, `verifyAssuredSqliteBackup`, `preserveIncidentDatabase`, `restoreAssuredSqliteBackup`, `validateRestoredDatabaseState`, and `createOperationalMonitor`.
- Database-level append-only `BEFORE UPDATE` / `BEFORE DELETE` triggers and canonical-digest immutability constraints remain intact across full backup-and-restore drills.

## 4. HTTP API Contract & Lifecycle States
- **Case States**: `OPEN` -> `RESOLVED` -> `REOPENED` (monotonic optimistic `version` starting at `1`).
- **Outcomes**: `MATCHED_CANONICAL`, `DUPLICATE_CROSS_CHANNEL`, `VERSION_CONFLICT`, `MISSING_EVIDENCE`, `REVOKED_AUTHORITY`, `AMBIGUOUS_UNRESOLVED`.
- **Decision Actions**: `ACCEPT_CANONICAL`, `CONFIRM_DUPLICATE`, `QUARANTINE_CONFLICT`, `REJECT_CANDIDATE`, `REOPEN_FOR_CORRECTION` (requires `supersedesDecisionId`).
- **Status Codes**:
  - `201 Created`: Candidate evaluated and recorded (`POST /api/v1/records/reconciliation/cases`).
  - `200 OK`: Case/history inspected or human decision recorded (`GET /:id`, `GET /:id/history`, `POST /:id/decisions`).
  - `400 Bad Request`: Schema/input validation failure, prohibited student PII field, or missing `supersedesDecisionId`.
  - `401 Unauthorized`: Missing or unverified bearer token.
  - `403 Forbidden`: PDP denial, non-person (`service`) actor attempting resolution, or cross-institution boundary violation.
  - `404 Not Found`: Reconciliation case does not exist within tenant scope.
  - `409 Conflict`: Stale `expectedAuthorityRevision`, optimistic `expectedVersion` mismatch, or conflicting idempotency key reuse.
  - `503 Service Unavailable`: Runtime draining, concurrency cap reached, or identity/reconciliation dependency unavailable.

## 5. Explicit Institutional Boundaries
- **Human Decision Authority**: Only verified `person` actors may resolve or reopen reconciliation cases; automated or service actors fail closed.
- **Issuer Responsibility**: Authoritative record issuance and cryptographic attestation remain strictly with the issuing institution; OmniEd never fabricates or mutates canonical digests.
- **Exclusion of Academic Decisions**: Reconciliation establishes record provenance and version equivalence only; transfer credit equivalency, degree audit, and admissions decisions remain exclusively with the receiving institution.
