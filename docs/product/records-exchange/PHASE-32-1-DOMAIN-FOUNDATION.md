# Phase 32.1 — Records Exchange Domain Foundation

Status: IMPLEMENTATION FOUNDATION — NOT PRODUCTION READY

## Product boundary

OmniEd coordinates institution-authorized exchange of academic record
references, provenance evidence, lifecycle events, and exceptions.

The source institution remains authoritative for issued records.
The receiving institution remains authoritative for student matching,
transfer-credit evaluation, admissions, and academic decisions.

OmniEd does not decide whether a student receives academic credit.

## Initial exchange contract

An exchange request contains:

- tenant identifier
- issuer institution identifier
- recipient institution identifier
- opaque record reference
- record type
- declared purpose
- idempotency key

The first prototype must not contain student names, dates of birth,
email addresses, government identifiers, transcript contents, or grades.

## Lifecycle

RECEIVED -> VALIDATING -> VERIFIED -> EVALUATION_PENDING -> COMPLETED

Permitted alternate outcomes:

- REJECTED from VALIDATING or EVALUATION_PENDING
- QUARANTINED from RECEIVED, VALIDATING, VERIFIED, or EVALUATION_PENDING

Terminal states cannot transition again.

A VERIFIED state means the exchange's issuer/source evidence passed the
applicable verification process. It does not mean the receiving institution
accepted academic credit or made an admissions decision.

## First implementation limitations

The in-memory repository is a reference implementation only.

It does not provide:

- durable storage
- authenticated principals
- policy decision point integration
- independently verified issuer authority
- cryptographic record signatures
- durable append-only audit
- cross-process idempotency
- production concurrency guarantees
- SIS or transcript-provider integrations

These must be implemented and tested before any institutional pilot.

## Acceptance criteria

1. Exchange requests are structurally validated.
2. Issuer and recipient must be distinct.
3. Record references are opaque and contain no email address.
4. Idempotency prevents duplicate exchange creation.
5. Reuse of an idempotency key with different content conflicts.
6. Lifecycle transitions are explicit and enforced.
7. Stale updates conflict.
8. Tenant boundaries are enforced by repository lookups.
9. Audit snapshots cannot be mutated by callers.
10. The implementation clearly identifies its non-production limitations.
