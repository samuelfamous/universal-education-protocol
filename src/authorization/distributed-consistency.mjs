export const RISK_CLASS = Object.freeze({
  CRITICAL: "critical",
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low"
});

export const DEFAULT_MAX_STALENESS_MS = Object.freeze({
  [RISK_CLASS.CRITICAL]: 0,
  [RISK_CLASS.HIGH]: 5_000,
  [RISK_CLASS.MEDIUM]: 30_000,
  [RISK_CLASS.LOW]: 300_000
});

export const CONSISTENCY_STATUS = Object.freeze({
  VALID: "valid",
  STALE: "stale",
  ROLLBACK_REJECTED: "rollback_rejected",
  UNAVAILABLE: "authority_unavailable",
  REVOKED: "revoked",
  EXPIRED: "expired",
  SCOPE_MISMATCH: "scope_mismatch",
  REPLAY_REJECTED: "replay_rejected"
});

export const RECONCILIATION_DISPOSITION = Object.freeze({
  PENDING: "PENDING",
  QUARANTINED: "QUARANTINED",
  REJECTED: "REJECTED"
});

function parseIsoMs(iso, label) {
  if (typeof iso !== "string" || iso.trim() === "") {
    throw new Error(`${label} must be a non-empty ISO-8601 string`);
  }
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    throw new Error(`${label} is not a valid ISO-8601 timestamp`);
  }
  return ms;
}

function assertPositiveInt(value, label) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }
}

function scopeKey(tenantId, authorityScope = "tenant") {
  if (typeof tenantId !== "string" || tenantId.trim() === "") {
    throw new Error("tenantId must be a non-empty string");
  }
  if (typeof authorityScope !== "string" || authorityScope.trim() === "") {
    throw new Error("authorityScope must be a non-empty string");
  }
  return `${tenantId}::${authorityScope}`;
}

/**
 * Tracks monotonic revisions across distributed nodes/replicas and enforces
 * risk-class staleness bounds with fail-closed behavior.
 */
export function createDistributedRevisionTracker({
  maxStalenessByRisk = DEFAULT_MAX_STALENESS_MS
} = {}) {
  const highWater = new Map();

  function observeAuthoritativeRevision({
    tenantId,
    authorityScope = "tenant",
    revision,
    observedAt
  }) {
    const key = scopeKey(tenantId, authorityScope);
    assertPositiveInt(revision, "revision");
    const observedMs = parseIsoMs(observedAt, "observedAt");

    const current = highWater.get(key);
    if (current && revision < current.revision) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.ROLLBACK_REJECTED,
        accepted: false,
        tenant_id: tenantId,
        authority_scope: authorityScope,
        observed_revision: revision,
        authoritative_revision: current.revision
      });
    }

    const record = Object.freeze({
      tenant_id: tenantId,
      authority_scope: authorityScope,
      revision,
      observed_at: observedAt,
      observed_ms: observedMs
    });
    highWater.set(key, record);
    return Object.freeze({
      status: CONSISTENCY_STATUS.VALID,
      accepted: true,
      ...record
    });
  }

  function evaluateFreshness({
    tenantId,
    authorityScope = "tenant",
    candidateRevision,
    observedAt,
    now,
    riskClass = RISK_CLASS.CRITICAL,
    authorityAvailable = true
  }) {
    if (!authorityAvailable) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.UNAVAILABLE,
        valid: false,
        reason: "Authoritative revision source unavailable (fail closed)"
      });
    }

    const key = scopeKey(tenantId, authorityScope);
    assertPositiveInt(candidateRevision, "candidateRevision");
    const observedMs = parseIsoMs(observedAt, "observedAt");
    const nowMs = parseIsoMs(now, "now");
    if (observedMs > nowMs) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.STALE,
        valid: false,
        reason: "Observation timestamp is in the future relative to enforcement clock"
      });
    }

    const maxStalenessMs = maxStalenessByRisk[riskClass];
    if (typeof maxStalenessMs !== "number" || maxStalenessMs < 0) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.UNAVAILABLE,
        valid: false,
        reason: `Unsupported riskClass: ${String(riskClass)}`
      });
    }

    const known = highWater.get(key);
    if (!known) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.UNAVAILABLE,
        valid: false,
        reason: "No authoritative revision baseline seeded for scope"
      });
    }

    if (candidateRevision < known.revision) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.STALE,
        valid: false,
        candidate_revision: candidateRevision,
        authoritative_revision: known.revision,
        reason: "Candidate revision lags behind authoritative high-water mark"
      });
    }

    const ageMs = nowMs - observedMs;
    if (ageMs > maxStalenessMs) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.STALE,
        valid: false,
        age_ms: ageMs,
        max_staleness_ms: maxStalenessMs,
        reason: "Authority observation exceeded maximum staleness bound"
      });
    }

    return Object.freeze({
      status: CONSISTENCY_STATUS.VALID,
      valid: true,
      tenant_id: tenantId,
      authority_scope: authorityScope,
      revision: candidateRevision,
      age_ms: ageMs,
      max_staleness_ms: maxStalenessMs
    });
  }

  return Object.freeze({
    observeAuthoritativeRevision,
    evaluateFreshness
  });
}

/**
 * Enforces distributed lease / fencing tokens with explicit issuer, scope,
 * expiry, revocation, and single-commit replay protection.
 */
export function createDistributedLeaseManager({ trustedIssuers }) {
  if (!(trustedIssuers instanceof Set) || trustedIssuers.size === 0) {
    throw new Error("trustedIssuers must be a non-empty Set");
  }
  const revokedLeases = new Set();
  const consumedLeases = new Set();

  function revokeLease(leaseId) {
    if (typeof leaseId === "string" && leaseId.trim() !== "") {
      revokedLeases.add(leaseId);
    }
  }

  function verifyAndConsumeLease({ lease, operationContext, now }) {
    if (!lease || typeof lease !== "object") {
      return Object.freeze({ status: CONSISTENCY_STATUS.UNAVAILABLE, valid: false });
    }
    if (!trustedIssuers.has(lease.issuer_ref)) {
      return Object.freeze({ status: CONSISTENCY_STATUS.SCOPE_MISMATCH, valid: false });
    }
    if (revokedLeases.has(lease.lease_id)) {
      return Object.freeze({ status: CONSISTENCY_STATUS.REVOKED, valid: false });
    }
    if (consumedLeases.has(lease.lease_id)) {
      return Object.freeze({ status: CONSISTENCY_STATUS.REPLAY_REJECTED, valid: false });
    }

    const validFromMs = parseIsoMs(lease.valid_from, "lease.valid_from");
    const validUntilMs = parseIsoMs(lease.valid_until, "lease.valid_until");
    const nowMs = parseIsoMs(now, "now");
    if (validUntilMs <= validFromMs || nowMs < validFromMs || nowMs >= validUntilMs) {
      return Object.freeze({ status: CONSISTENCY_STATUS.EXPIRED, valid: false });
    }

    if (
      lease.tenant_id !== operationContext.tenant_id ||
      lease.actor_ref !== operationContext.actor_ref ||
      lease.action !== operationContext.action ||
      lease.resource_ref !== operationContext.resource_ref ||
      (lease.institution_id ?? null) !== (operationContext.institution_id ?? null) ||
      (lease.platform_system_scope ?? null) !== (operationContext.platform_system_scope ?? null)
    ) {
      return Object.freeze({ status: CONSISTENCY_STATUS.SCOPE_MISMATCH, valid: false });
    }

    consumedLeases.add(lease.lease_id);
    return Object.freeze({
      status: CONSISTENCY_STATUS.VALID,
      valid: true,
      lease_id: lease.lease_id,
      fencing_revision: lease.fencing_revision
    });
  }

  return Object.freeze({
    revokeLease,
    verifyAndConsumeLease
  });
}

/**
 * Dependency-aware permit cache preventing cross-scope reuse, stale dependency
 * reuse, or cache bypass on critical operations.
 */
export function createDependencyAwarePermitCache({ defaultTtlMs = 5_000 } = {}) {
  assertPositiveInt(defaultTtlMs, "defaultTtlMs");
  const entries = new Map();

  function buildCacheKey(dims) {
    return JSON.stringify([
      dims.tenant_id,
      dims.institution_id ?? null,
      dims.platform_system_scope ?? null,
      dims.actor_ref,
      dims.action,
      dims.resource_ref,
      dims.purpose ?? null
    ]);
  }

  function put(dims, { decision, dependencyRevisions, cachedAt, ttlMs = defaultTtlMs }) {
    const cachedMs = parseIsoMs(cachedAt, "cachedAt");
    assertPositiveInt(ttlMs, "ttlMs");
    const key = buildCacheKey(dims);
    entries.set(
      key,
      Object.freeze({
        decision: Object.freeze({ ...decision }),
        dependencyRevisions: Object.freeze({ ...dependencyRevisions }),
        expiresAtMs: cachedMs + ttlMs
      })
    );
  }

  function get(dims, { currentDependencyRevisions, now, riskClass = RISK_CLASS.MEDIUM }) {
    if (riskClass === RISK_CLASS.CRITICAL) {
      return null;
    }
    const nowMs = parseIsoMs(now, "now");
    const key = buildCacheKey(dims);
    const entry = entries.get(key);
    if (!entry) {
      return null;
    }
    if (nowMs >= entry.expiresAtMs) {
      entries.delete(key);
      return null;
    }
    for (const [depKey, expectedRev] of Object.entries(entry.dependencyRevisions)) {
      if (currentDependencyRevisions[depKey] !== expectedRev) {
        entries.delete(key);
        return null;
      }
    }
    return entry.decision;
  }

  function invalidateTenant(tenantId) {
    for (const key of entries.keys()) {
      const parsed = JSON.parse(key);
      if (parsed[0] === tenantId) {
        entries.delete(key);
      }
    }
  }

  return Object.freeze({ put, get, invalidateTenant });
}

/**
 * Evaluates an in-flight operation immediately prior to commit when a revocation
 * or revision advance may have occurred mid-flight (ADR-019 §5.7 / §10.1 / §10.7).
 */
export function evaluateInFlightCommitConsistency({
  evaluatedRevision,
  currentAuthoritativeRevision,
  revokedAt = null,
  commitAt
}) {
  assertPositiveInt(evaluatedRevision, "evaluatedRevision");
  assertPositiveInt(currentAuthoritativeRevision, "currentAuthoritativeRevision");
  const commitMs = parseIsoMs(commitAt, "commitAt");

  if (revokedAt !== null) {
    const revokedMs = parseIsoMs(revokedAt, "revokedAt");
    if (revokedMs <= commitMs) {
      return Object.freeze({
        status: CONSISTENCY_STATUS.REVOKED,
        allow_commit: false,
        reason: "Authority revoked prior to commit boundary"
      });
    }
  }

  if (currentAuthoritativeRevision !== evaluatedRevision) {
    return Object.freeze({
      status: CONSISTENCY_STATUS.STALE,
      allow_commit: false,
      reason: "Authority revision changed while operation was in flight"
    });
  }

  return Object.freeze({
    status: CONSISTENCY_STATUS.VALID,
    allow_commit: true
  });
}

/**
 * Evaluates offline grant capture vs. reconciliation acceptance (ADR-019 §5.8 & §10.9, §10.13).
 * Preserves immutable event-time evidence while refusing to silently accept actions
 * whose grant expired or whose authority was revoked before reconciliation.
 */
export function evaluateOfflineGrantReconciliation({
  offlineGrant,
  eventOccurredAt,
  reconciledAt,
  operationContext,
  currentAuthorityActive,
  revokedAt = null
}) {
  const occurredMs = parseIsoMs(eventOccurredAt, "eventOccurredAt");
  const reconciledMs = parseIsoMs(reconciledAt, "reconciledAt");
  const grantFromMs = parseIsoMs(offlineGrant.valid_from, "offlineGrant.valid_from");
  const grantUntilMs = parseIsoMs(offlineGrant.valid_until, "offlineGrant.valid_until");

  const scopeMatches =
    offlineGrant.tenant_id === operationContext.tenant_id &&
    offlineGrant.actor_ref === operationContext.actor_ref &&
    (offlineGrant.device_ref ?? null) === (operationContext.device_ref ?? null) &&
    (offlineGrant.institution_id ?? null) === (operationContext.institution_id ?? null) &&
    Array.isArray(offlineGrant.allowed_actions) &&
    offlineGrant.allowed_actions.includes(operationContext.action);

  const validAtEventTime =
    scopeMatches &&
    grantUntilMs > grantFromMs &&
    occurredMs >= grantFromMs &&
    occurredMs < grantUntilMs &&
    (revokedAt === null || parseIsoMs(revokedAt, "revokedAt") > occurredMs);

  const eventTimeEvidence = Object.freeze({
    captured_with_valid_grant: validAtEventTime,
    grant_ref: offlineGrant.grant_ref,
    event_occurred_at: eventOccurredAt,
    grant_valid_from: offlineGrant.valid_from,
    grant_valid_until: offlineGrant.valid_until
  });

  if (!validAtEventTime) {
    return Object.freeze({
      event_time_evidence: eventTimeEvidence,
      reconciliation_disposition: RECONCILIATION_DISPOSITION.REJECTED,
      accepted_as_current_authority: false,
      reason: "Offline grant was expired, out-of-scope, or revoked at event time"
    });
  }

  const grantStillUnexpiredAtReconcile = reconciledMs < grantUntilMs;
  if (!currentAuthorityActive || revokedAt !== null || !grantStillUnexpiredAtReconcile) {
    return Object.freeze({
      event_time_evidence: eventTimeEvidence,
      reconciliation_disposition: RECONCILIATION_DISPOSITION.QUARANTINED,
      accepted_as_current_authority: false,
      reason:
        "Event-time evidence preserved, but offline grant expired or authority was revoked prior to reconciliation"
    });
  }

  return Object.freeze({
    event_time_evidence: eventTimeEvidence,
    reconciliation_disposition: RECONCILIATION_DISPOSITION.PENDING,
    accepted_as_current_authority: true,
    reason: "Offline grant valid at event time and current authority remains active for institutional review"
  });
}
