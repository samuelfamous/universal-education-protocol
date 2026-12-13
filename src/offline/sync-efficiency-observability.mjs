import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { assertLocalActionScope } from "./local-action-journal-repository.mjs";
import { LOCAL_ACTION_STATE } from "./local-action-lifecycle.mjs";
import { isSafeguardingAction } from "./synchronization-conflict-assurance.mjs";

export const SYNC_HEALTH_STATUS = Object.freeze({
  HEALTHY: "HEALTHY",
  DEGRADED_BACKLOG: "DEGRADED_BACKLOG",
  AUTHORITY_EXPIRING: "AUTHORITY_EXPIRING",
  OFFLINE_STALLED: "OFFLINE_STALLED"
});

const SENSITIVE_DIAGNOSTIC_KEYS = new Set([
  "learner_ref",
  "student_id",
  "actor_ref",
  "email",
  "name",
  "full_name",
  "payload",
  "token",
  "secret",
  "authorization"
]);

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireValidIso(value, fieldName) {
  const iso = requireNonEmpty(value, fieldName);
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new TypeError(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return { iso, ms };
}

export function sanitizeSyncDiagnosticSnapshot(input) {
  if (input === null || typeof input !== "object") return input;
  if (Array.isArray(input)) {
    return Object.freeze(input.map((v) => sanitizeSyncDiagnosticSnapshot(v)));
  }
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_DIAGNOSTIC_KEYS.has(k.toLowerCase())) continue;
    out[k] = sanitizeSyncDiagnosticSnapshot(v);
  }
  return Object.freeze(out);
}

export function buildIncrementalSyncBatch({
  localScope,
  actions,
  lastSyncedSequence = 0,
  createdAt = new Date().toISOString()
}) {
  const scope = assertLocalActionScope(localScope);
  if (!Array.isArray(actions)) throw new TypeError("actions must be an array.");
  const { iso } = requireValidIso(createdAt, "createdAt");

  const incremental = actions
    .filter((a) => Number(a.device_sequence ?? 0) > lastSyncedSequence)
    .sort((a, b) => Number(a.device_sequence ?? 0) - Number(b.device_sequence ?? 0));

  const deltaItems = incremental.map((a) => ({
    action_id: a.action_id,
    event_id: a.event_id,
    idempotency_key: a.idempotency_key,
    device_sequence: a.device_sequence,
    domain: a.domain,
    operation_type: a.operation_type,
    event_type: a.event_type,
    captured_at: a.captured_at,
    authority_revision: a.authority_revision,
    authority_expires_at: a.authority_expires_at,
    payload_digest: a.payload_digest,
    payload: a.payload
  }));

  const canonicalDeltaJson = JSON.stringify(deltaItems);
  const uncompressedBytes = Buffer.byteLength(canonicalDeltaJson, "utf8");
  const compressedBuf = gzipSync(Buffer.from(canonicalDeltaJson, "utf8"), { level: 6 });
  const compressedBytes = compressedBuf.length;
  const batchDigest = createHash("sha256").update(canonicalDeltaJson).digest("hex");
  const highestSequence =
    incremental.length > 0 ? incremental[incremental.length - 1].device_sequence : lastSyncedSequence;

  return Object.freeze({
    batch_format: "omnied-delta-gzip-v1",
    tenant_id: scope.tenant_id,
    institution_id: scope.institution_id,
    device_id: scope.device_id,
    created_at: iso,
    base_sequence: lastSyncedSequence,
    highest_sequence: highestSequence,
    item_count: deltaItems.length,
    action_ids: Object.freeze(deltaItems.map((d) => d.action_id)),
    uncompressed_bytes: uncompressedBytes,
    compressed_bytes: compressedBytes,
    compression_ratio: uncompressedBytes > 0 ? Number((compressedBytes / uncompressedBytes).toFixed(4)) : 1,
    batch_digest: batchDigest,
    compressed_payload_base64: compressedBuf.toString("base64")
  });
}

export function decodeIncrementalSyncBatch(batch) {
  if (!batch || batch.batch_format !== "omnied-delta-gzip-v1") {
    throw new TypeError("Unsupported incremental batch format.");
  }
  const rawBuf = gunzipSync(
    Buffer.from(requireNonEmpty(batch.compressed_payload_base64, "compressed_payload_base64"), "base64")
  );
  const json = rawBuf.toString("utf8");
  const digest = createHash("sha256").update(json).digest("hex");
  if (digest !== batch.batch_digest) {
    throw new Error("Incremental batch integrity failure: SHA-256 digest mismatch.");
  }
  const items = JSON.parse(json);
  return Object.freeze(
    items.map((item) =>
      Object.freeze({
        tenant_id: batch.tenant_id,
        institution_id: batch.institution_id,
        device_id: batch.device_id,
        ...item
      })
    )
  );
}

export const NETWORK_CONNECTION_PROFILE = Object.freeze({
UNMETERED: "UNMETERED",
METERED_STANDARD: "METERED_STANDARD",
METERED_CONSTRAINED: "METERED_CONSTRAINED",
OFFLINE: "OFFLINE"
});

export function createSqliteBandwidthBudgetStore(db, { scopeKey = "default-device" } = {}) {
if (!db || typeof db.exec !== "function" || typeof db.prepare !== "function") {
throw new TypeError("A valid SQLite database instance is required.");
}
db.exec(`
CREATE TABLE IF NOT EXISTS offline_bandwidth_transmissions (
id INTEGER PRIMARY KEY AUTOINCREMENT,
scope_key TEXT NOT NULL,
transmitted_at_ms INTEGER NOT NULL,
bytes INTEGER NOT NULL CHECK (bytes >= 0)
);
CREATE INDEX IF NOT EXISTS offline_bandwidth_transmissions_scope_ts_idx
ON offline_bandwidth_transmissions(scope_key, transmitted_at_ms);
`);
const selectRecent = db.prepare(
"SELECT transmitted_at_ms, bytes FROM offline_bandwidth_transmissions WHERE scope_key = ? AND transmitted_at_ms > ? ORDER BY transmitted_at_ms ASC"
);
const insertRow = db.prepare(
"INSERT INTO offline_bandwidth_transmissions (scope_key, transmitted_at_ms, bytes) VALUES (?, ?, ?)"
);
const pruneOld = db.prepare(
"DELETE FROM offline_bandwidth_transmissions WHERE scope_key = ? AND transmitted_at_ms <= ?"
);

return Object.freeze({
readWindow(cutoffMs) {
pruneOld.run(scopeKey, cutoffMs);
return selectRecent.all(scopeKey, cutoffMs).map((r) => ({
ts: Number(r.transmitted_at_ms),
bytes: Number(r.bytes)
}));
},
appendTransmission(tsMs, bytes) {
insertRow.run(scopeKey, tsMs, bytes);
}
});
}

export function createMeteredSyncPolicyController({
budgetTracker,
initialProfile = NETWORK_CONNECTION_PROFILE.UNMETERED,
constrainedMaxBatchBytes = 4 * 1024,
standardMeteredMaxBatchBytes = 32 * 1024
}) {
if (!budgetTracker || typeof budgetTracker.planBudgetedBatch !== "function") {
throw new TypeError("A valid budgetTracker is required.");
}
const allowedProfiles = new Set(Object.values(NETWORK_CONNECTION_PROFILE));
if (!allowedProfiles.has(initialProfile)) {
throw new TypeError(`Unsupported initialProfile: ${String(initialProfile)}`);
}
let currentProfile = initialProfile;

function setConnectionProfile(profile) {
if (!allowedProfiles.has(profile)) {
throw new TypeError(`Unsupported connection profile: ${String(profile)}`);
}
currentProfile = profile;
return currentProfile;
}

function planPolicyAwareSync({
localScope,
actions,
lastSyncedSequence = 0,
nowIso = new Date().toISOString()
}) {
const scope = assertLocalActionScope(localScope);
if (!Array.isArray(actions)) throw new TypeError("actions must be an array.");

if (currentProfile === NETWORK_CONNECTION_PROFILE.OFFLINE) {
const emptyBatch = buildIncrementalSyncBatch({
localScope: scope,
actions: [],
lastSyncedSequence,
createdAt: nowIso
});
return Object.freeze({
connection_profile: currentProfile,
batch: emptyBatch,
selected_action_ids: Object.freeze([]),
deferred_action_ids: Object.freeze(
actions.filter((a) => Number(a.device_sequence ?? 0) > lastSyncedSequence).map((a) => a.action_id)
),
deferred_due_to_metered_policy: Object.freeze([]),
effective_budget_cap_bytes: 0
});
}

const candidates = actions.filter((a) => Number(a.device_sequence ?? 0) > lastSyncedSequence);
const eligible = [];
const policyDeferredIds = [];

for (const item of candidates) {
if (currentProfile === NETWORK_CONNECTION_PROFILE.METERED_CONSTRAINED && !isSafeguardingAction(item)) {
policyDeferredIds.push(item.action_id);
} else {
eligible.push(item);
}
}

const rawPlan = budgetTracker.planBudgetedBatch({
localScope: scope,
actions: eligible,
lastSyncedSequence: 0,
nowIso
});

const profileCap =
currentProfile === NETWORK_CONNECTION_PROFILE.METERED_CONSTRAINED
? Math.min(rawPlan.effective_budget_cap_bytes, constrainedMaxBatchBytes)
: currentProfile === NETWORK_CONNECTION_PROFILE.METERED_STANDARD
? Math.min(rawPlan.effective_budget_cap_bytes, standardMeteredMaxBatchBytes)
: rawPlan.effective_budget_cap_bytes;

// Re-filter selected actions against the stricter profile cap
const selectedFinal = [];
const budgetDeferredFinal = [...rawPlan.deferred_action_ids];
for (const actionId of rawPlan.selected_action_ids) {
const item = eligible.find((a) => a.action_id === actionId);
if (!item) continue;
const trial = buildIncrementalSyncBatch({
localScope: scope,
actions: [...selectedFinal, item],
lastSyncedSequence: 0,
createdAt: nowIso
});
if (trial.compressed_bytes <= profileCap) {
selectedFinal.push(item);
} else {
budgetDeferredFinal.push(item.action_id);
}
}

const finalBatch = buildIncrementalSyncBatch({
localScope: scope,
actions: selectedFinal,
lastSyncedSequence: 0,
createdAt: nowIso
});

return Object.freeze({
connection_profile: currentProfile,
batch: finalBatch,
selected_action_ids: Object.freeze(selectedFinal.map((a) => a.action_id)),
deferred_action_ids: Object.freeze([...policyDeferredIds, ...budgetDeferredFinal]),
deferred_due_to_metered_policy: Object.freeze(policyDeferredIds),
effective_budget_cap_bytes: profileCap
});
}

return Object.freeze({
getConnectionProfile: () => currentProfile,
setConnectionProfile,
planPolicyAwareSync
});
}

export function createBandwidthBudgetTracker({
  maxBytesPerWindow = 512 * 1024,
  windowDurationMs = 15 * 60 * 1000,
  maxBytesPerBatch = 64 * 1024,
  budgetStore = null
} = {}) {
  if (!Number.isInteger(maxBytesPerWindow) || maxBytesPerWindow < 256) {
    throw new TypeError("maxBytesPerWindow must be >= 256.");
  }
  if (!Number.isInteger(windowDurationMs) || windowDurationMs < 1000) {
    throw new TypeError("windowDurationMs must be >= 1000.");
  }
  if (!Number.isInteger(maxBytesPerBatch) || maxBytesPerBatch < 128) {
    throw new TypeError("maxBytesPerBatch must be >= 128.");
  }

  const transmissions = [];

function syncFromStore(nowMs) {
if (budgetStore && typeof budgetStore.readWindow === "function") {
const rows = budgetStore.readWindow(nowMs - windowDurationMs);
transmissions.length = 0;
for (const r of rows) transmissions.push(r);
}
}

function prune(nowMs) {
syncFromStore(nowMs);
const cutoff = nowMs - windowDurationMs;
while (transmissions.length > 0 && transmissions[0].ts <= cutoff) {
transmissions.shift();
}
}

  function getRemainingBudget(nowIso = new Date().toISOString()) {
    const { ms } = requireValidIso(nowIso, "nowIso");
    prune(ms);
    const usedBytes = transmissions.reduce((acc, t) => acc + t.bytes, 0);
    const remaining = Math.max(0, maxBytesPerWindow - usedBytes);
    const resetAt =
      transmissions.length > 0
        ? new Date(transmissions[0].ts + windowDurationMs).toISOString()
        : new Date(ms).toISOString();
    return Object.freeze({
      max_bytes_per_window: maxBytesPerWindow,
      max_bytes_per_batch: maxBytesPerBatch,
      used_bytes: usedBytes,
      remaining_bytes: remaining,
      budget_reset_at: resetAt
    });
  }

  function planBudgetedBatch({
    localScope,
    actions,
    lastSyncedSequence = 0,
    nowIso = new Date().toISOString()
  }) {
    const scope = assertLocalActionScope(localScope);
    const status = getRemainingBudget(nowIso);
    const effectiveCap = Math.min(status.remaining_bytes, maxBytesPerBatch);
    const sorted = [...actions]
      .filter((a) => Number(a.device_sequence ?? 0) > lastSyncedSequence)
      .sort((a, b) => {
        const sgA = isSafeguardingAction(a) ? 0 : 1;
        const sgB = isSafeguardingAction(b) ? 0 : 1;
        if (sgA !== sgB) return sgA - sgB;
        return Number(a.device_sequence ?? 0) - Number(b.device_sequence ?? 0);
      });

    const selected = [];
    const deferred = [];
    for (const candidate of sorted) {
      const trial = buildIncrementalSyncBatch({
        localScope: scope,
        actions: [...selected, candidate],
        lastSyncedSequence: 0,
        createdAt: nowIso
      });
      if (trial.compressed_bytes <= effectiveCap) {
        selected.push(candidate);
      } else {
        deferred.push(candidate.action_id);
      }
    }

    const batch = buildIncrementalSyncBatch({
      localScope: scope,
      actions: selected,
      lastSyncedSequence: 0,
      createdAt: nowIso
    });
    return Object.freeze({
      batch,
      selected_action_ids: Object.freeze(selected.map((a) => a.action_id)),
      deferred_action_ids: Object.freeze(deferred),
      effective_budget_cap_bytes: effectiveCap,
      remaining_window_bytes_before: status.remaining_bytes,
      budget_reset_at: status.budget_reset_at
    });
  }

  function recordTransmission({ bytes, nowIso = new Date().toISOString() }) {
    if (!Number.isInteger(bytes) || bytes < 0) {
      throw new TypeError("bytes must be a non-negative integer.");
    }
    const { ms } = requireValidIso(nowIso, "nowIso");
    prune(ms);
    transmissions.push({ ts: ms, bytes });
if (budgetStore && typeof budgetStore.appendTransmission === "function") {
budgetStore.appendTransmission(ms, bytes);
}
    return getRemainingBudget(nowIso);
  }

  return Object.freeze({ getRemainingBudget, planBudgetedBatch, recordTransmission });
}

export function evaluateQueueAgeDiagnostics({
  actions,
  nowIso = new Date().toISOString(),
  authorityWarningWindowMs = 60 * 60 * 1000
}) {
  if (!Array.isArray(actions)) throw new TypeError("actions must be an array.");
  const { iso, ms: nowMs } = requireValidIso(nowIso, "nowIso");

  let queuedCount = 0;
  let retryCount = 0;
  let conflictedCount = 0;
  let expiringAuthorityCount = 0;
  let expiredAuthorityCount = 0;
  const agesMs = [];

  for (const a of actions) {
    const st = a.lifecycle_state;
    if (st === LOCAL_ACTION_STATE.QUEUED || st === LOCAL_ACTION_STATE.CAPTURED) queuedCount += 1;
    if (st === LOCAL_ACTION_STATE.RETRY_REQUIRED) retryCount += 1;
    if (st === LOCAL_ACTION_STATE.CONFLICTED || st === LOCAL_ACTION_STATE.QUARANTINED) conflictedCount += 1;

    if (st !== LOCAL_ACTION_STATE.ACCEPTED && st !== LOCAL_ACTION_STATE.REJECTED) {
      const capMs = Date.parse(a.captured_at);
      if (!Number.isNaN(capMs)) agesMs.push(Math.max(0, nowMs - capMs));
      if (a.authority_expires_at) {
        const expMs = Date.parse(a.authority_expires_at);
        if (!Number.isNaN(expMs)) {
          if (expMs <= nowMs) expiredAuthorityCount += 1;
          else if (expMs - nowMs <= authorityWarningWindowMs) expiringAuthorityCount += 1;
        }
      }
    }
  }

  agesMs.sort((x, y) => x - y);
  const oldestAgeMs = agesMs.length > 0 ? agesMs[agesMs.length - 1] : 0;
  const medianAgeMs = agesMs.length > 0 ? agesMs[Math.floor(agesMs.length / 2)] : 0;
  const p95AgeMs = agesMs.length > 0 ? agesMs[Math.min(agesMs.length - 1, Math.floor(agesMs.length * 0.95))] : 0;

  return sanitizeSyncDiagnosticSnapshot({
    evaluated_at: iso,
    queued_count: queuedCount,
    retry_required_count: retryCount,
    conflicted_or_quarantined_count: conflictedCount,
    oldest_queued_age_ms: oldestAgeMs,
    median_queued_age_ms: medianAgeMs,
    p95_queued_age_ms: p95AgeMs,
    expiring_authority_count: expiringAuthorityCount,
    expired_authority_count: expiredAuthorityCount
  });
}

export function createSyncHealthMonitor({ staleQueueThresholdMs = 4 * 60 * 60 * 1000 } = {}) {
  const counters = {
    batches_executed: 0,
    actions_attempted: 0,
    actions_awaiting_disposition: 0,
    actions_retried: 0,
    actions_conflicted: 0,
    safeguarding_holds: 0,
    uncompressed_bytes_total: 0,
    compressed_bytes_total: 0
  };

  function recordBatchMetrics({ batch = null, outcomes = [] } = {}) {
    counters.batches_executed += 1;
    if (batch) {
      counters.uncompressed_bytes_total += Number(batch.uncompressed_bytes ?? 0);
      counters.compressed_bytes_total += Number(batch.compressed_bytes ?? 0);
    }
    for (const o of outcomes) {
      counters.actions_attempted += 1;
      if (o.status === "awaiting_disposition") counters.actions_awaiting_disposition += 1;
      else if (o.status === "retry_required") counters.actions_retried += 1;
      else if (o.status === "conflicted" || o.status === "quarantined") counters.actions_conflicted += 1;
      else if (o.status === "blocked_safeguarding_hold") counters.safeguarding_holds += 1;
    }
  }

  function getHealthReport({ localScope, actions = [], nowIso = new Date().toISOString() }) {
    const scope = assertLocalActionScope(localScope);
    const queueDiag = evaluateQueueAgeDiagnostics({ actions, nowIso });
    let healthStatus = SYNC_HEALTH_STATUS.HEALTHY;
    if (queueDiag.expired_authority_count > 0 || queueDiag.oldest_queued_age_ms > staleQueueThresholdMs) {
      healthStatus = SYNC_HEALTH_STATUS.OFFLINE_STALLED;
    } else if (queueDiag.expiring_authority_count > 0) {
      healthStatus = SYNC_HEALTH_STATUS.AUTHORITY_EXPIRING;
    } else if (queueDiag.retry_required_count > 0 || queueDiag.conflicted_or_quarantined_count > 0) {
      healthStatus = SYNC_HEALTH_STATUS.DEGRADED_BACKLOG;
    }

    const bytesSaved = Math.max(0, counters.uncompressed_bytes_total - counters.compressed_bytes_total);
    return sanitizeSyncDiagnosticSnapshot({
      tenant_id: scope.tenant_id,
      institution_id: scope.institution_id,
      device_id: scope.device_id,
      health_status: healthStatus,
      queue_diagnostics: queueDiag,
      counters: { ...counters, bytes_saved_by_compression: bytesSaved }
    });
  }

  return Object.freeze({ recordBatchMetrics, getHealthReport });
}

export function runConstrainedLowDataSimulation({
  localScope,
  actions,
  maxBytesPerWindow = 2048,
  constrainedMaxBatchBytes = 512,
  nowIso = "2026-12-13T12:00:00Z"
}) {
  const scope = assertLocalActionScope(localScope);
  if (!Array.isArray(actions)) throw new TypeError("actions must be an array.");

  const tracker = createBandwidthBudgetTracker({
    maxBytesPerWindow,
    maxBytesPerBatch: constrainedMaxBatchBytes
  });
  const controller = createMeteredSyncPolicyController({
    budgetTracker: tracker,
    initialProfile: NETWORK_CONNECTION_PROFILE.METERED_CONSTRAINED,
    constrainedMaxBatchBytes
  });

  const firstPlan = controller.planPolicyAwareSync({
    localScope: scope,
    actions,
    lastSyncedSequence: 0,
    nowIso
  });

  // Simulate mid-transfer connectivity drop before recording full transmission
  controller.setConnectionProfile(NETWORK_CONNECTION_PROFILE.OFFLINE);
  const droppedPlan = controller.planPolicyAwareSync({
    localScope: scope,
    actions,
    lastSyncedSequence: 0,
    nowIso
  });

  // Restore constrained metered network and complete recorded bytes without duplicate upload
  controller.setConnectionProfile(NETWORK_CONNECTION_PROFILE.METERED_CONSTRAINED);
  const afterDropBudget = tracker.recordTransmission({
    bytes: firstPlan.batch.compressed_bytes,
    nowIso
  });
  const nextSeq = firstPlan.batch.highest_sequence;
  const resumePlan = controller.planPolicyAwareSync({
    localScope: scope,
    actions,
    lastSyncedSequence: nextSeq,
    nowIso
  });

  const nonSafeguardingDeferred = firstPlan.deferred_due_to_metered_policy.length > 0 ||
    actions.every((a) => isSafeguardingAction(a));

  return Object.freeze({
    initial_selected_ids: firstPlan.selected_action_ids,
    initial_compressed_bytes: firstPlan.batch.compressed_bytes,
    offline_drop_selected_count: droppedPlan.selected_action_ids.length,
    remaining_budget_after_transmit: afterDropBudget.remaining_bytes,
    resumed_from_sequence: nextSeq,
    resume_selected_ids: resumePlan.selected_action_ids,
    no_duplicate_on_resume: !resumePlan.selected_action_ids.some((id) => firstPlan.selected_action_ids.includes(id)),
    safeguarding_prioritized: nonSafeguardingDeferred
  });
}
