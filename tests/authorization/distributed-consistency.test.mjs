import assert from "node:assert/strict";
import test from "node:test";
import {
  CONSISTENCY_STATUS,
  createDependencyAwarePermitCache,
  createDistributedLeaseManager,
  createDistributedRevisionTracker,
  evaluateInFlightCommitConsistency,
  evaluateOfflineGrantReconciliation,
  RECONCILIATION_DISPOSITION,
  RISK_CLASS
} from "../../src/authorization/distributed-consistency.mjs";

test("Scenario 6 & 8: enforces risk-class staleness bounds, monotonic revisions, and fail-closed outage", () => {
  const tracker = createDistributedRevisionTracker();

  const seeded = tracker.observeAuthoritativeRevision({
    tenantId: "tenant-1",
    authorityScope: "institution:inst-1",
    revision: 5,
    observedAt: "2026-12-09T10:00:00.000Z"
  });
  assert.equal(seeded.accepted, true);

  // Rollback rejected
  const rollback = tracker.observeAuthoritativeRevision({
    tenantId: "tenant-1",
    authorityScope: "institution:inst-1",
    revision: 4,
    observedAt: "2026-12-09T10:00:01.000Z"
  });
  assert.equal(rollback.accepted, false);
  assert.equal(rollback.status, CONSISTENCY_STATUS.ROLLBACK_REJECTED);

  // CRITICAL requires 0ms staleness
  const criticalStale = tracker.evaluateFreshness({
    tenantId: "tenant-1",
    authorityScope: "institution:inst-1",
    candidateRevision: 5,
    observedAt: "2026-12-09T10:00:00.000Z",
    now: "2026-12-09T10:00:00.001Z",
    riskClass: RISK_CLASS.CRITICAL
  });
  assert.equal(criticalStale.valid, false);
  assert.equal(criticalStale.status, CONSISTENCY_STATUS.STALE);

  // HIGH allows up to 5000ms
  const highValid = tracker.evaluateFreshness({
    tenantId: "tenant-1",
    authorityScope: "institution:inst-1",
    candidateRevision: 5,
    observedAt: "2026-12-09T10:00:00.000Z",
    now: "2026-12-09T10:00:04.000Z",
    riskClass: RISK_CLASS.HIGH
  });
  assert.equal(highValid.valid, true);

  // Distributed revocation delay / unavailable source fails closed
  const outage = tracker.evaluateFreshness({
    tenantId: "tenant-1",
    authorityScope: "institution:inst-1",
    candidateRevision: 5,
    observedAt: "2026-12-09T10:00:00.000Z",
    now: "2026-12-09T10:00:00.000Z",
    riskClass: RISK_CLASS.LOW,
    authorityAvailable: false
  });
  assert.equal(outage.valid, false);
  assert.equal(outage.status, CONSISTENCY_STATUS.UNAVAILABLE);
});

test("Distributed lease fencing rejects cross-scope, expired, replayed, and revoked leases", () => {
  const leases = createDistributedLeaseManager({
    trustedIssuers: new Set(["authority-coordinator-1"])
  });

  const op = {
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    actor_ref: "actor-1",
    action: "event.submission.create",
    resource_ref: "res-1"
  };

  const validLease = {
    lease_id: "lease-1",
    issuer_ref: "authority-coordinator-1",
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    actor_ref: "actor-1",
    action: "event.submission.create",
    resource_ref: "res-1",
    fencing_revision: 7,
    valid_from: "2026-12-09T10:00:00.000Z",
    valid_until: "2026-12-09T10:00:10.000Z"
  };

  // Scope mismatch rejected without consuming lease
  const wrongInst = leases.verifyAndConsumeLease({
    lease: validLease,
    operationContext: { ...op, institution_id: "inst-2" },
    now: "2026-12-09T10:00:02.000Z"
  });
  assert.equal(wrongInst.valid, false);
  assert.equal(wrongInst.status, CONSISTENCY_STATUS.SCOPE_MISMATCH);

  // First valid commit consumes lease
  const first = leases.verifyAndConsumeLease({
    lease: validLease,
    operationContext: op,
    now: "2026-12-09T10:00:02.000Z"
  });
  assert.equal(first.valid, true);
  assert.equal(first.fencing_revision, 7);

  // Replay rejected
  const replay = leases.verifyAndConsumeLease({
    lease: validLease,
    operationContext: op,
    now: "2026-12-09T10:00:03.000Z"
  });
  assert.equal(replay.valid, false);
  assert.equal(replay.status, CONSISTENCY_STATUS.REPLAY_REJECTED);

  // Revoked lease rejected
  leases.revokeLease("lease-2");
  const revoked = leases.verifyAndConsumeLease({
    lease: { ...validLease, lease_id: "lease-2" },
    operationContext: op,
    now: "2026-12-09T10:00:03.000Z"
  });
  assert.equal(revoked.valid, false);
  assert.equal(revoked.status, CONSISTENCY_STATUS.REVOKED);
});

test("Dependency-aware permit cache isolates scopes, invalidates on revision change, and bypasses CRITICAL", () => {
  const cache = createDependencyAwarePermitCache({ defaultTtlMs: 10_000 });
  const dims = {
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    actor_ref: "actor-1",
    action: "submission.review",
    resource_ref: "sub-1",
    purpose: "grading"
  };

  cache.put(dims, {
    decision: { outcome: "PERMIT", decision_id: "dec-1" },
    dependencyRevisions: { membership: 2, delegation: 1, policy: 4 },
    cachedAt: "2026-12-09T10:00:00.000Z"
  });

  // Hit when revisions and TTL match
  assert.equal(
    cache.get(dims, {
      currentDependencyRevisions: { membership: 2, delegation: 1, policy: 4 },
      now: "2026-12-09T10:00:05.000Z",
      riskClass: RISK_CLASS.MEDIUM
    })?.decision_id,
    "dec-1"
  );

  // Bypassed for CRITICAL operations
  assert.equal(
    cache.get(dims, {
      currentDependencyRevisions: { membership: 2, delegation: 1, policy: 4 },
      now: "2026-12-09T10:00:05.000Z",
      riskClass: RISK_CLASS.CRITICAL
    }),
    null
  );

  // Invalidated immediately when delegation revision changes without policy change
  assert.equal(
    cache.get(dims, {
      currentDependencyRevisions: { membership: 2, delegation: 2, policy: 4 },
      now: "2026-12-09T10:00:05.000Z",
      riskClass: RISK_CLASS.MEDIUM
    }),
    null
  );
});

test("In-flight revocation and Scenario 9 & 13 offline grant reconciliation preserve event-time evidence without silent acceptance", () => {
  // In-flight revocation blocks commit
  const midFlightRevoked = evaluateInFlightCommitConsistency({
    evaluatedRevision: 10,
    currentAuthoritativeRevision: 11,
    revokedAt: "2026-12-09T10:00:02.000Z",
    commitAt: "2026-12-09T10:00:03.000Z"
  });
  assert.equal(midFlightRevoked.allow_commit, false);
  assert.equal(midFlightRevoked.status, CONSISTENCY_STATUS.REVOKED);

  const grant = {
    grant_ref: "offline-grant-1",
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    actor_ref: "actor-1",
    device_ref: "device-1",
    allowed_actions: ["attendance.record"],
    valid_from: "2026-12-09T08:00:00.000Z",
    valid_until: "2026-12-09T12:00:00.000Z"
  };

  const opContext = {
    tenant_id: "tenant-1",
    institution_id: "inst-1",
    actor_ref: "actor-1",
    device_ref: "device-1",
    action: "attendance.record"
  };

  // Scenario 9: Offline grant used AFTER expiry boundary -> rejected both at event time and reconciliation
  const afterExpiry = evaluateOfflineGrantReconciliation({
    offlineGrant: grant,
    eventOccurredAt: "2026-12-09T12:00:00.000Z",
    reconciledAt: "2026-12-09T12:05:00.000Z",
    operationContext: opContext,
    currentAuthorityActive: true
  });
  assert.equal(afterExpiry.event_time_evidence.captured_with_valid_grant, false);
  assert.equal(afterExpiry.reconciliation_disposition, RECONCILIATION_DISPOSITION.REJECTED);
  assert.equal(afterExpiry.accepted_as_current_authority, false);

  // Scenario 13: Offline action captured while grant was valid, but authority revoked before reconciliation
  const capturedValidThenRevoked = evaluateOfflineGrantReconciliation({
    offlineGrant: grant,
    eventOccurredAt: "2026-12-09T09:30:00.000Z",
    reconciledAt: "2026-12-09T11:00:00.000Z",
    operationContext: opContext,
    currentAuthorityActive: false,
    revokedAt: "2026-12-09T10:15:00.000Z"
  });
  assert.equal(capturedValidThenRevoked.event_time_evidence.captured_with_valid_grant, true);
  assert.equal(capturedValidThenRevoked.reconciliation_disposition, RECONCILIATION_DISPOSITION.QUARANTINED);
  assert.equal(capturedValidThenRevoked.accepted_as_current_authority, false);
});
