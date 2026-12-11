# UEP-ADR-019 Implementation Evidence & Governance Checklist

**Document purpose:** Record implementation evidence and distinguish demonstrated controls from proposed, optional, or unverified distributed-consistency capabilities.

**Governance status:** ADR-019 remains Proposed / Decision Open. This document is an implementation evidence record, not an ADR approval or conformance declaration.

## 1. Executive assessment

The current implementation demonstrates commit-time authority-revision fencing for identified SQLite-backed write paths. It also contains distributed-consistency primitives and an injectable pre-commit adapter contract, with unit and integration coverage.

The available evidence does **not** establish universal distributed consistency across all protected writes, multiple runtime processes, independent databases, or production infrastructure.

Accordingly:

- Do not claim zero remaining unfenced write paths until the complete write-boundary audit is finished.
- Do not describe the in-process revision tracker or lease manager as a production distributed coordination service.
- Do not treat an optional `distributedConsistency` adapter as mandatory production enforcement.
- Do not claim ADR-019 conformance or acceptance while its requirements and open governance questions remain unresolved.

## 2. Demonstrated protected write paths

### 2.1 Event submission

Path:

`POST /api/v1/events` -> `event-submission-service.mjs` -> `appendFencedSubmission` -> SQLite event-ledger repository.

Evidence currently available:

- Trusted authorization evidence is checked against the resolved trusted context.
- The submission service invokes `distributedConsistency.evaluatePreCommit` immediately before ingestion when an adapter is configured.
- The SQLite repository independently validates the expected tenant authority revision inside its write transaction.
- The HTTP-to-SQLite integration test exercises the configured distributed pre-commit adapter through the runtime submission endpoint.

**Assessment:** SQLite commit-time authority fencing is demonstrated for this path. Distributed pre-commit evaluation is conditional on an adapter being supplied; it is not established as universally enabled in production.

### 2.2 Event disposition transitions

Path:

`event-disposition-lifecycle.mjs` -> `appendDispositionTransition` -> SQLite event-ledger repository.

Evidence currently available:

- Authorization enforcement receives trusted authority-revision evidence.
- The repository checks the expected revision inside its transaction before writing the disposition transition.

**Assessment:** The identified SQLite transaction-level fence is implemented. A complete distributed adapter integration for this path has not been demonstrated by the evidence reviewed here.

### 2.3 Signing-key lifecycle

Path:

`signing-key-lifecycle-service.mjs` -> `sqlite-key-lifecycle.mjs`.

Operations include registration, transition, bootstrap, and rotation.

Evidence currently available:

- The service resolves and checks the expected tenant authority revision.
- Repository mutations use a transaction and recheck the expected revision at the persistence boundary.
- Migration v16 protects signing-key identity and trust material from mutation and deletion.
- Signing-key insertion and relevant lifecycle changes advance the tenant authority revision.
- Rotation preserves the existing key owner and scope invariants.
- Tests cover adversarial owner substitution and transaction rollback on a failed lifecycle-event write.

**Assessment:** SQLite transaction-level authority fencing and the identified key lifecycle invariants are demonstrated by implementation and tests. This does not establish a cross-database or multi-node lease protocol.

### 2.4 Governance signed-envelope authoring

Path:

`governance-envelope-authoring-service.mjs` -> `verifySignedArtifact` -> `recordSignedGovernanceEnvelope` -> `sqlite-key-lifecycle.mjs`.

Evidence currently available:

- Authenticated identity, trusted context resolution, expected tenant authority revision, and policy enforcement are verified before cryptographic validation or persistence.
- `verifySignedArtifact` validates the detached JWS signature, algorithm, active signing-key status, validity window, authority ownership, role binding, and tenant/institution/platform scope before persistence.
- `recordSignedGovernanceEnvelope` re-checks `tenant_authority_revisions` and active key state inside `BEGIN IMMEDIATE` before inserting, and migration v17 atomically increments `tenant_authority_revisions` upon insertion.
- Adversarial tests cover unauthenticated callers, policy denials, tampered signatures, wrong role/scope, suspended/compromised keys, and mid-flight revocation races.

**Assessment:** The governance-envelope authoring boundary (`W-7`) is closed end-to-end from `POST /api/v1/authority/governance-envelopes` (`868a86b`) through OIDC authentication, trusted context, PDP/PEP, `distributedConsistency.evaluatePreCommit` (`b011b27`), detached-JWS verification, and SQLite `BEGIN IMMEDIATE` authority-revision fencing.

## 3. Distributed-consistency capabilities: evidence classification

| Capability | Current implementation | Evidence classification |
|---|---|---|
| Monotonic revision observation | In-process high-water `Map`, scoped by tenant and authority scope | Primitive implemented and unit-tested |
| Risk-class freshness bounds | Configurable maximum staleness and fail-closed freshness evaluation | Primitive implemented and unit-tested |
| Lease validation | Local issuer allow-list, scope, validity-window, revocation, and replay checks | Primitive implemented and unit-tested |
| Lease replay state | Process-local consumed/revoked `Set` objects | Not durable or shared across processes |
| Fencing revision | Returned from lease verification | Monotonicity and enforcement at the protected database boundary not established by this primitive |
| Permit cache | Scope-aware cache with dependency revision comparison and critical-risk bypass | Primitive implemented and unit-tested |
| In-flight commit evaluation | Compares evaluated and current revisions and checks revocation time | Evaluator implemented and unit-tested; authoritative integration depends on its caller |
| Offline grant reconciliation | Preserves event-time evidence and distinguishes rejection, quarantine, and pending review | Logic implemented and unit-tested; complete production workflow integration not established |
| Runtime pre-commit adapter | Optional injected `evaluatePreCommit` contract | Runtime wiring and event-submission integration tested |
| Multi-process coordination | No shared durable coordinator demonstrated in the reviewed implementation | Not demonstrated |
| Independent-database consistency | No cross-database atomic protocol demonstrated | Not demonstrated |
| Production adapter configuration | Runtime accepts an adapter but defaults to `null` | Not mandatory by current configuration |

### Important implementation boundary

`createDistributedRevisionTracker()` stores state in process memory. It can detect rollback relative to revisions already observed by that instance; it does not, by itself, authenticate the revision issuer or coordinate high-water state across instances.

`createDistributedLeaseManager()` also stores consumed and revoked lease state in process memory. Its issuer allow-list is not a substitute for cryptographic lease verification. Its returned fencing revision is not, by itself, proof that the protected persistence layer enforces monotonic fencing.

These components are useful building blocks and testable policy logic. They must not be represented as a complete distributed coordination system.

## 4. Runtime enforcement coverage and known limitations

### 4.1 Optional adapter configuration

`createServerRuntime` and `createApplicationComposition` accept `distributedConsistency`, but default it to `null`.

The event-submission service calls `evaluatePreCommit` only when the adapter is present. The current runtime wiring therefore proves that the adapter can be passed through and exercised; it does not prove that every production deployment supplies one.

**Required follow-up:** Decide whether distributed pre-commit enforcement is mandatory for production event submission. If mandatory, enforce configuration at production startup and expose its health/readiness state. Define the trusted adapter contract and its provenance requirements.

### 4.2 Generic PEP execution

The PEP invokes its supplied `executeOperation` callback after its authorization checks. The generic PEP execution mechanism does not itself open a transaction with the protected resource or guarantee an atomic authority-revision check at that resource's write boundary.

The application-composition execution path reviewed here invokes the PEP and then its supplied execution callback. The signing-key lifecycle has a separate repository-level transaction fence. Other protected write operations must be individually traced to their persistence boundary.

**Required follow-up:** Complete the operation-by-operation write-boundary audit. Do not infer commit-time fencing merely because an operation passed through the PEP.

### 4.3 Distributed deployment

The reviewed evidence does not demonstrate:

- A durable, authenticated, shared revision high-water service.
- A cryptographically authenticated lease issuance and verification protocol.
- Durable, atomic lease consumption across runtime instances.
- Resource-side enforcement of monotonic fencing tokens.
- Defined propagation and maximum-staleness guarantees between independent authorities.
- Multi-node failure, partition, failover, and recovery tests.
- Production readiness behavior when the distributed authority service is unavailable.

These remain implementation and verification requirements where the selected ADR-019 consistency model requires them.

## 5. Authority dependency revision coverage

Earlier implementation work identified revision triggers across tenant, membership, resource ownership, service-principal, identity, authorization, policy, signing-key, and governance signed-envelope authority tables (through migration v17).

However, this document does not certify that every mutable authorization dependency is covered for every mutation type. That conclusion requires a reproducible migration-by-migration inventory, including:

1. Every authoritative table and its scope.
2. Every insert, update, and delete path that can change authorization meaning.
3. The exact revision trigger or equivalent transactional mutation control.
4. Whether the revision update is atomic with the authority mutation.
5. Whether the relevant resolver reads the same authoritative state and revision.
6. Whether a mutation can bypass the revision mechanism through another repository or administrative path.
7. The distinction between immutable evidence records (such as `governance_signed_envelopes`, where migration v15 blocks mutation/deletion and migration v17 advances `tenant_authority_revisions` upon insertion because the verifier reads them as authority-relevant evidence) and mutable authority state (such as memberships, grants, and key status).

**Required follow-up:** Finish and retain this inventory before making a universal dependency-coverage claim.

## 6. Test evidence recorded

The latest user-provided validation output reports:

- `npm test`: 862 passed, 0 failed.
- `npm run test:protocol`: 14 passed, 0 failed.
- Combined reported total: 876 passed, 0 failed.

Relevant distributed-consistency coverage includes:

- Risk-class staleness bounds, monotonic revision observation, and fail-closed outage behavior.
- Lease scope, expiry, replay, and revocation checks.
- Permit-cache scope isolation, dependency revision invalidation, and critical-risk bypass.
- In-flight revision change and revocation evaluation.
- Offline grant expiry and revocation reconciliation behavior.
- Event-submission service pre-commit adapter enforcement.
- HTTP-to-SQLite event-submission integration with the configured adapter.

These results demonstrate the tested behaviors in the exercised environments. They do not establish production multi-node or independent-database conformance.

## 7. Remaining engineering work

- [ ] Complete the authority dependency inventory across all migrations and mutation paths.
- [x] Complete the protected write-boundary inventory across application services, runtime entry points, and repositories (recorded in `docs/decisions/UEP-ADR-019-PROTECTED-WRITE-INVENTORY.md` and verified by `tests/security/protected-write-inventory.test.mjs`).
- [ ] Identify every write path whose authorization dependencies can change after decision evaluation.
- [ ] Decide which operations require distributed pre-commit evaluation and define their risk classes.
- [ ] Decide whether production startup must reject a missing distributed-consistency adapter.
- [ ] Define authenticated revision-source and lease-issuer contracts.
- [ ] Define durable lease consumption and resource-side fencing semantics if leases are part of the selected architecture.
- [ ] Define outage, partition, propagation, retry, and recovery behavior.
- [ ] Add multi-process and multi-node tests for the selected distributed architecture.
- [ ] Verify offline grant issuance, storage, device binding, revocation, and reconciliation as an end-to-end workflow.
- [x] Produce the ADR-019 conformance scenario traceability matrix (`docs/decisions/UEP-ADR-019-CONFORMANCE-TRACEABILITY.md`, 15/15 scenarios mapped) and Phase 18 sign-off record (`docs/decisions/UEP-PHASE-18-COMPLETION-AND-SIGN-OFF.md`).

## 8. Governance and production sign-off

- [ ] Designated UEP governance authority reviews `UEP-ADR-019-GOVERNANCE-REVIEW-PACKAGE.md`.
- [ ] Resolve ADR-019 §13 open questions 1–11 and record the decisions and rationale.
- [ ] Approve the dependency taxonomy, revision authority, freshness bounds, lease model, offline semantics, and distributed failure behavior.
- [ ] Update ADR-019 from Proposed / Open only after formal governance approval.
- [ ] Keep UECGC-001 in Draft / Proposed until formally adopted.
- [ ] Complete independent security review and penetration testing before production promotion.
- [ ] Complete operational readiness, incident response, monitoring, recovery, and deployment verification.

## 9. Commit lineage

Relevant prior implementation milestones recorded in the repository history include:

- `d61e076`: Signing-key lifecycle transaction fencing, v16 immutability triggers, and rotation ownership invariance.
- `2f77a08`: Authority-revision adversarial tests and trigger/fencing test expansion.
- `2574beb`: Single-node consistency boundaries, key-ceremony attestation, and incident-response documentation.
- `670e3aa`: Non-normative implementation evidence snapshot in ADR-019.
- `44b57b7`: Distributed-consistency primitives and governance review package.
- `6a5ec23`: Runtime wiring of `distributedConsistency` and HTTP-to-SQLite pre-commit fencing integration test.
- `6defcda`: Migration v17 (`fence_governance_signed_envelopes_revision`) advancing `tenant_authority_revisions` atomically after insertion into `governance_signed_envelopes` while preserving v15 append-only immutability.
- `0639083`: Phase 18.1 (`governance-envelope-authoring-service.mjs`) trusted governance-envelope authoring service enforcing authentication, policy authorization, detached-JWS cryptographic verification, and commit-time authority-revision fencing.
- Phase 18.2 (`UEP-ADR-019-PROTECTED-WRITE-INVENTORY.md`): Complete operation-by-operation protected-write boundary inventory and automated codebase invariant verification (`tests/security/protected-write-inventory.test.mjs`).
- `b011b27`: Phase 18.4 — extended `distributedConsistency.evaluatePreCommit` fencing across `signingKeyLifecycleService` and `governanceEnvelopeAuthoringService` (`tests/runtime/distributed-consistency-composition.test.mjs`).
- Phase 18.5 & 18.6 (`UEP-ADR-019-CONFORMANCE-TRACEABILITY.md`, `UEP-PHASE-18-COMPLETION-AND-SIGN-OFF.md`): Complete 15/15 ADR-019 scenario traceability matrix and Phase 18 engineering sign-off record.

This lineage records implementation milestones, not formal ADR acceptance.

## 10. Current verdict

**Local SQLite authority fencing:** Demonstrated for the identified event-submission, event-disposition, and signing-key lifecycle repository paths.

**Distributed-consistency primitives:** Implemented and tested in the exercised unit and integration scenarios.

**Universal protected-write coverage:** Not yet demonstrated.

**Production multi-node consistency:** Not yet demonstrated.

**ADR-019 governance acceptance:** Pending.

The accurate project position is therefore: substantial implementation and test evidence exists, but ADR-019 remains open pending completion of the dependency and write-boundary audits, resolution of its governance questions, and evidence for the selected distributed deployment model.
