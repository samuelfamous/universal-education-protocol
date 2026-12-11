# Phase 32.2 — Durable SQLite Records Exchange Repository

Status: DURABLE STORAGE LAYER — AUTHORIZATION INTEGRATION PENDING (PHASE 32.3)

## Overview

`createSqliteRecordsExchangeRepository` replaces the Phase 32.1 in-memory reference
store with a durable SQLite implementation backed by `node:sqlite` (`DatabaseSync`),
preserving identical domain semantics and error contracts (`ExchangeConflictError`,
`ExchangeNotFoundError`, `InvalidExchangeTransitionError`).

## Database Guarantees

1. **Schema Migrations (`applyRecordsExchangeMigrations`)**:
   - Tracks applied versions in `records_exchange_schema_migrations`.
   - Enforces `STRICT` SQLite typing, non-empty string checks, distinct issuer/recipient
     constraints, and `UNIQUE (tenant_id, idempotency_key)`.
2. **Append-Only Event History**:
   - SQLite `BEFORE UPDATE` and `BEFORE DELETE` triggers on `records_exchange_events`
     abort any attempt to mutate or delete historical lifecycle events.
   - `records_exchanges` blocks row deletion, forbids mutation of identity or request
     fields, and requires `version` to increment strictly by `1`.
3. **Transaction-Safe Idempotency & Concurrency**:
   - All mutations execute inside `BEGIN IMMEDIATE` transactions with `WAL` mode,
     `synchronous = FULL`, and configurable `busy_timeout`.
   - Concurrent `create` calls with identical `(tenantId, idempotencyKey)` and payload
     converge on the single persisted exchange; conflicting payloads fail with `409`.
   - Optimistic concurrency (`WHERE exchange_id = ? AND tenant_id = ? AND version = ?`)
     ensures at most one competing transition succeeds.

## Remaining Boundary Before HTTP Exposure

`getCapabilities()` explicitly reports `authorizationEnforced: false` and
`productionReady: false` until wired through UEP authentication, trusted-principal
resolution, Policy Decision Point (PDP), and Policy Enforcement Point (PEP) fences.
