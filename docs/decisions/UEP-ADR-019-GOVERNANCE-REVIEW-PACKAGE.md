# UEP-ADR-019 Governance Review Package & Open-Question Proposals

| Field | Value |
|---|---|
| Target ADR | `UEP-ADR-019` (`Proposed for architecture review` / `Decision status: Open`) |
| Related Charter | `UECGC-001` (`Draft / Proposed` — unchanged until formal governance adoption) |
| Reference Baseline | `src/authorization/distributed-consistency.mjs`, `src/persistence/migrations.mjs` (v16) |
| Governance Status | **Draft submission for UEP governance review (Not yet approved)** |

## 1. Proposed Resolutions to UEP-ADR-019 §13 Open Questions

1. **Canonical authorization dependency categories (§13 Q1)**: Standardize eight normative categories: `membership`, `role_assignment`, `permission`, `relationship`, `restriction`, `delegation`, `policy`, and `credential`.
2. **Revision representation (§13 Q2)**: Require strictly monotonic positive 64-bit integers (`revision >= 1`, incrementing by `+1` per mutation) scoped by `(tenant_id, authority_scope)` so independent authorities interoperate without global actor epochs.
3. **Issuer authenticity, ordering & rollback resistance (§13 Q3)**: Require revisions to originate from the authoritative persistence boundary (`tenant_authority_revisions` / signed revision envelope) with monotonic high-water enforcement rejecting any `candidate_revision < known_revision`.
4. **Minimized decision evidence binding (§13 Q4)**: Bind `(evidence_kind, evidence_ref, source_ref, revision, observed_at, valid_until)` under decision authenticity signatures without copying sensitive personal attributes into decision records.
5. **Risk profiles & maximum permitted staleness (§13 Q5)**: Define four normative risk classes in `DEFAULT_MAX_STALENESS_MS`: `CRITICAL = 0 ms` (live commit-time fence required), `HIGH = 5,000 ms`, `MEDIUM = 30,000 ms`, and `LOW = 300,000 ms`.
6. **Minimum local transactional consistency (§13 Q6)**: Require atomic validation of expected dependency revisions and protected writes inside the same serializable/write-locked transaction (`BEGIN IMMEDIATE` in SQLite).
7. **Distributed lease / fencing mechanisms (§13 Q7)**: Require single-issuer, scope-bound, bounded-TTL, revocable, single-commit leases (`createDistributedLeaseManager`) carrying `fencing_revision`.
8. **In-flight revocation behavior (§13 Q8)**: Require commit-boundary re-verification (`evaluateInFlightCommitConsistency`); any revocation timestamp `<= commitAt` or revision drift aborts commit without partial writes.
9. **Offline grant reconciliation & UEP-ADR-007 relationship (§13 Q9)**: Preserve immutable event-time evidence (`captured_with_valid_grant`) while requiring independent online reconciliation (`evaluateOfflineGrantReconciliation`) that quarantines or rejects operations when grants expire or authority is revoked prior to sync.
10. **Conformance evidence (§13 Q10)**: Require automated tests covering all 15 scenarios in `UEP-ADR-019` §10 (`tests/authorization/authority-revision-adversarial.test.mjs`, `tests/authorization/distributed-consistency.test.mjs`, `tests/security/key-lifecycle-adversarial.test.mjs`).
11. **Universal guarantees (§13 Q11)**: Mandate `CRITICAL` (`0 ms`) freshness for key-lifecycle mutations, disposition transitions, and cross-institution authority grants.

## 2. Governance Guardrail

Per `UEP-ADR-019` §§ 3, 15, and 16, neither this review package nor the reference implementation alters the formal governance status of `UEP-ADR-019` (`Proposed for architecture review` / `Open`) or `UECGC-001` (`Draft / Proposed`) until formal review and approval by the designated UEP governance authority.
