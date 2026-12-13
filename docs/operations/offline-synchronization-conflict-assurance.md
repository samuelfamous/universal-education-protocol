# Offline Synchronization & Conflict Resolution Assurance

This operational specification defines the reliability, conflict resolution, low-bandwidth efficiency, safeguarding, and observability controls governing OmniEd offline-to-cloud synchronization.

## 1. Resumable Synchronization & Retry Identity
- **Checkpoint Recovery (`createResumableSyncCoordinator`):** Batches are processed in bounded chunks with explicit per-scope acknowledgement checkpoints (`last_checkpoint_action_id`, `acknowledged_count`). Interrupted transfers halt cleanly at the failing item and resume strictly from unacknowledged actions without duplicating already committed uploads.
- **Deterministic Retry Identity & Backoff (`computeRetryBackoff`):** Transient failures preserve the original `action_id`, `event_id`, `idempotency_key`, and `payload_digest`, transitioning to `RETRY_REQUIRED` with deterministic exponential backoff and bounded jitter (`next_retry_at`, `backoff_ms`).
- **Submission Is Not Institutional Acceptance:** Synchronized actions enter server-backed `PENDING` state (`authoritative_acceptance: false`). Only independently verified, cryptographically bound server disposition proofs transition local records to `ACCEPTED`.

## 2. Explicit Conflict Intelligence & Human-Only Resolution
- **Closed Conflict Taxonomy (`OFFLINE_CONFLICT_CLASSIFICATION`):** Every synchronization or ledger conflict is classified deterministically into `DUPLICATE_IDENTITY`, `VERSION_DRIFT`, `AUTHORITY_REVOKED_OR_STALE`, `SCHEMA_OR_INVARIANT_VIOLATION`, or `SAFEGUARDING_HOLD`.
- **Immutable Evidence & No Silent Last-Write-Wins (`createOfflineConflictRegistry`):** Conflicts persist deeply frozen `local_snapshot` and `server_snapshot` evidence (`silent_lww_forbidden: true`). Automated overwrites are strictly prohibited.
- **Governed Human Resolution (`CONFLICT_RESOLUTION_DISPOSITION`):** Automated/service actors (`service:`, `system:`, `auto:`, `bot:`) are blocked from resolving conflicts. Human reviewers must supply `reviewer_actor_ref`, `reviewer_role`, `rationale`, and an explicit disposition (`ACCEPT_SERVER_CANONICAL`, `RESUBMIT_SUPERSEDING_ACTION`, or `REJECT_LOCAL_ACTION`).

## 3. Child Safeguarding Synchronization Rules
- **Fail-Closed Offline Pickup/Handover Gate (`evaluateSafeguardingSyncGuard`):** An offline device may capture an unverified safeguarding intake/hold record, but **cannot** convert an unverified pickup or handover into an authorized release without a verified online institutional authorization token (`live_authorization_token`). Unverified claims are quarantined immediately under `SAFEGUARDING_HOLD`.
- **Dual-Reviewer Signoff (`requires_dual_reviewer: true`):** All safeguarding conflicts require two distinct human reviewers (`OPEN` -> `PENDING_SECOND_REVIEWER` -> `RESOLVED`) before terminal closure.

## 4. Low-Bandwidth Incremental Sync & Bandwidth Budgets
- **Delta-Compressed Batch Transport (`buildIncrementalSyncBatch` / `decodeIncrementalSyncBatch`):** Deduplicates scope metadata once per `omnied-delta-gzip-v1` header, filters sequences strictly above `lastSyncedSequence`, compresses canonical delta payloads with gzip, and verifies end-to-end integrity via SHA-256 `batch_digest`.
- **Rolling Window & Per-Batch Byte Caps (`createBandwidthBudgetTracker`):** Enforces `maxBytesPerWindow` and `maxBytesPerBatch` in low-data mode. Safeguarding records are prioritized ahead of routine telemetry, and overflow items are cleanly deferred (`deferred_action_ids`) with `budget_reset_at`.

## 5. Queue Age Diagnostics & Privacy-Preserving Observability
- **Queue & Authority Staleness (`evaluateQueueAgeDiagnostics`):** Tracks `queued_count`, `retry_required_count`, `conflicted_or_quarantined_count`, `oldest_queued_age_ms`, `median_queued_age_ms`, `p95_queued_age_ms`, `expiring_authority_count`, and `expired_authority_count`.
- **PII-Redacted Sync Health Monitoring (`createSyncHealthMonitor`):** Classifies device sync posture (`HEALTHY`, `DEGRADED_BACKLOG`, `AUTHORITY_EXPIRING`, `OFFLINE_STALLED`) and strips sensitive fields (`learner_ref`, `student_id`, `actor_ref`, `email`, `name`, `payload`, `token`, `secret`) via `sanitizeSyncDiagnosticSnapshot()`.

## 6. Domain Workflow Hardening & Child Safeguarding Invariants
- **Capture-Time Authority & Device Trust Preconditions (`createContractOfflineWorkflow`):** When `requireFreshAuthority: true` or `getDeviceTrustState` is configured, offline domain workflows validate that `deviceTrustState === "ACTIVE"`, `authority_revision` is a positive integer, and `authority_expires_at` has not expired before writing to the local journal.
- **Idempotent Offline Replay (`recordIdempotentOfflineAction`):** Repeated offline submissions with identical deterministic `action_id` and `payload_digest` return the existing queued/synced journal record (`deduplicated: true`) without duplicating events, while mismatched payload digests for an existing `action_id` fail closed with an integrity conflict.
- **Dedicated Child Safeguarding Workflow (`createChildSafeguardingWorkflow`):** Enforces `SAFEGUARDING_EVENT_TYPES` (`pickup_request_intake`, `handover_request_intake`, `welfare_check`, `custody_alert_note`), defaults offline records to `authorization_status: "PENDING_INSTITUTIONAL_VERIFICATION"`, blocks unverified offline pickup/handover authorizations (`pickup_authorized: true`, `handover_authorized: true`, `authorization_status: "AUTHORIZED"`, or `release_decision: "APPROVED"`) without a verified `live_authorization_token`, and records blocked attempts as `SAFEGUARDING_HOLD` conflicts requiring dual human reviewer resolution.
- **Domain Workflow Verification Reference:** `src/offline/domain-action-contract.mjs`, `src/offline/child-safeguarding-workflow.mjs`, & `tests/offline/child-safeguarding-workflow.test.mjs`

## 7. Phase 34 Operational Assurance & Persistence Invariants
- **Canonical Payload Digest Verification (`local-action-journal.mjs`, `sqlite-local-action-journal-repository.mjs`):** Both the journal service and SQLite repository always recompute the canonical SHA-256 `payload_digest` from the captured payload and fail closed if a caller-supplied `payload_digest` does not match.
- **Permanent Denial vs. Retryable Failure Classification (`classifySyncSubmissionError`):** Distinguishes transient transport interruptions (`TRANSIENT_RETRYABLE` -> `RETRY_REQUIRED`) from non-retryable authorization denials (`PERMANENT_AUTHORIZATION_DENIAL`), revoked devices (`PERMANENT_DEVICE_REVOKED`), and permanent validation failures (`PERMANENT_VALIDATION_FAILURE`), routing permanent denials to `QUARANTINED` without retry loops.
- **Durable Disposition-Proof Replay Protection (`createSqliteDispositionReplayStore`):** Persists SHA-256 fingerprints of verified Ed25519 disposition proofs in SQLite (`offline_consumed_disposition_proofs`) so replay rejection survives process restarts and repository reopenings.
- **Persisted Authority Snapshot High-Water Marks (`createSqliteAuthorityHighWaterMarkStore`):** Persists monotonic device clock high-water marks and minimum authority revision floors in SQLite (`offline_authority_high_water_marks`) so clock rollback and revision downgrade protections survive device restarts.
- **Metered-Network Policy & Persistent Bandwidth Budgets (`createMeteredSyncPolicyController`, `createSqliteBandwidthBudgetStore`):** Enforces `NETWORK_CONNECTION_PROFILE` (`UNMETERED`, `METERED_STANDARD`, `METERED_CONSTRAINED`, `OFFLINE`), restricts `METERED_CONSTRAINED` transfers to `child_safeguarding` priority records, blocks transfers under `OFFLINE`, and persists rolling byte usage in SQLite (`offline_bandwidth_transmissions`).
- **Platform Hardware Evidence Separation (`HARDWARE_BRIDGE_EVIDENCE_MODE`):** Separates simulated contract-test bridges (`SIMULATED_CONTRACT_TEST`, `hardware_evidence_verified: false`) from verified native OS security subsystems (`NATIVE_OS_SUBSYSTEM` with vendor and subsystem binding metadata).
- **Phase 34 Verification Reference:** `tests/offline/phase34-operational-assurance.test.mjs`

## Verification References
- **Synchronization Reliability & Conflict Resolution:** `src/offline/synchronization-conflict-assurance.mjs` & `tests/offline/synchronization-conflict-assurance.test.mjs`
- **Low-Bandwidth Efficiency & Observability:** `src/offline/sync-efficiency-observability.mjs` & `tests/offline/sync-efficiency-observability.test.mjs`
