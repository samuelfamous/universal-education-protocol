# Phase 32.3 — UEP Authorization & Authority Revision Fence

Status: AUTHORIZED APPLICATION SERVICE & COMMIT-TIME FENCE IMPLEMENTED

## Architectural Alignment

`createAuthorizedRecordsExchangeService` in `src/records/records-exchange-service.mjs`
connects `createSqliteRecordsExchangeRepository` to UEP's existing authorization
stack with zero parallel security mechanisms:

1. **Action Registration**: `"records.exchange.create"` and `"records.exchange.transition"`
   are registered in `AUTHORITY_REVISION_FENCED_ACTIONS` in both
   `src/authorization/trusted-context.mjs` and `src/authorization/policy-enforcement-point.mjs`.
2. **Stage-Scoped Institutional Ownership**:
   - Creation (`RECEIVED`) and issuer verification (`RECEIVED -> VALIDATING -> VERIFIED`)
     require verified institutional membership in `issuerInstitutionId`.
   - Recipient evaluation (`VERIFIED -> EVALUATION_PENDING -> COMPLETED`) requires
     verified institutional membership in `recipientInstitutionId`.
   - Audit inspection (`inspectExchange`) permits only verified members of the
     issuer or recipient institution.
3. **Commit-Time SQLite Authority Revision Fence**:
   - `createSqliteRecordsExchangeRepository` verifies `expectedAuthorityRevision`
     inside the `BEGIN IMMEDIATE` transaction before `INSERT` or `UPDATE`, preventing
     TOCTOU writes if tenant authority changes between PEP evaluation and commit.
