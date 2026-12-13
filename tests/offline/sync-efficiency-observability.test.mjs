import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  SYNC_HEALTH_STATUS,
  buildIncrementalSyncBatch,
  decodeIncrementalSyncBatch,
  createBandwidthBudgetTracker,
  evaluateQueueAgeDiagnostics,
  createSyncHealthMonitor,
  LOCAL_ACTION_STATE
} from "../../src/offline/index.mjs";

const scope = { tenant_id: "tenant-ng-01", institution_id: "inst-lagos-01", device_id: "device-lowbw-01" };

function sampleRow(seq, overrides = {}) {
  return {
    action_id: `act-bw-${seq}`,
    event_id: `evt-bw-${seq}`,
    idempotency_key: `idem-bw-${seq}`,
    ...scope,
    device_sequence: seq,
    actor_ref: "actor:teacher-secret-name",
    domain: "learning_and_curriculum",
    operation_type: "lesson.progress.record",
    event_type: "education.lesson.progress_recorded",
    captured_at: "2026-12-13T10:00:00Z",
    authority_revision: 6,
    authority_expires_at: "2026-12-13T11:30:00Z",
    lifecycle_state: LOCAL_ACTION_STATE.QUEUED,
    payload_digest: `sha256-row-${seq}`,
    payload: {
      learner_ref: "learner:child-pii-01",
      lesson_id: "math-unit-01",
      mastery_score: 92,
      notes: "Completed all exercises accurately"
    },
    ...overrides
  };
}

test("delta-compressed incremental batch filters prior sequences, compresses payload, and verifies SHA-256 digest", () => {
  const rows = [1, 2, 3, 4, 5].map((i) => sampleRow(i));
  const batch = buildIncrementalSyncBatch({
    localScope: scope,
    actions: rows,
    lastSyncedSequence: 2,
    createdAt: "2026-12-13T10:15:00Z"
  });

  assert.equal(batch.item_count, 3);
  assert.deepEqual(batch.action_ids, ["act-bw-3", "act-bw-4", "act-bw-5"]);
  assert.equal(batch.highest_sequence, 5);
  assert.equal(batch.compressed_bytes < batch.uncompressed_bytes, true);

  const decoded = decodeIncrementalSyncBatch(batch);
  assert.equal(decoded.length, 3);
  assert.equal(decoded[0].action_id, "act-bw-3");

  assert.throws(() => decodeIncrementalSyncBatch({ ...batch, batch_digest: "tampered" }), /digest mismatch/i);
});

test("bandwidth budget tracker prioritizes safeguarding records and defers overflow actions cleanly", () => {
  const rows = [
    sampleRow(1, { payload: { learner_ref: "learner:1", blob: randomBytes(350).toString("hex") } }),
    sampleRow(2, { payload: { learner_ref: "learner:2", blob: randomBytes(350).toString("hex") } }),
    sampleRow(3, {
      domain: "child_safeguarding",
      operation_type: "welfare.check.record",
      payload: { learner_ref: "learner:3", status: "check_in" }
    })
  ];

  const tracker = createBandwidthBudgetTracker({ maxBytesPerWindow: 2048, maxBytesPerBatch: 380 });
  const plan = tracker.planBudgetedBatch({ localScope: scope, actions: rows, nowIso: "2026-12-13T10:15:00Z" });

  assert.equal(plan.selected_action_ids[0], "act-bw-3");
  assert.equal(plan.deferred_action_ids.length >= 1, true);
  assert.equal(plan.batch.compressed_bytes <= 380, true);

  const after = tracker.recordTransmission({
    bytes: plan.batch.compressed_bytes,
    nowIso: "2026-12-13T10:15:05Z"
  });
  assert.equal(after.remaining_bytes, 2048 - plan.batch.compressed_bytes);
});

test("queue age diagnostics and sync health monitor redact PII while classifying authority expiry and stalls", () => {
  const rows = [
    sampleRow(1, { captured_at: "2026-12-13T09:00:00Z", authority_expires_at: "2026-12-13T10:45:00Z" }),
    sampleRow(2, { captured_at: "2026-12-13T10:00:00Z", authority_expires_at: "2026-12-13T14:00:00Z" })
  ];

  const monitor = createSyncHealthMonitor({ staleQueueThresholdMs: 2 * 60 * 60 * 1000 });
  const batch = buildIncrementalSyncBatch({
    localScope: scope,
    actions: rows,
    createdAt: "2026-12-13T10:30:00Z"
  });
  monitor.recordBatchMetrics({
    batch,
    outcomes: [{ status: "awaiting_disposition" }, { status: "retry_required" }]
  });

  const report = monitor.getHealthReport({
    localScope: scope,
    actions: rows,
    nowIso: "2026-12-13T10:30:00Z"
  });
  assert.equal(report.health_status, SYNC_HEALTH_STATUS.AUTHORITY_EXPIRING);
  assert.equal(report.queue_diagnostics.oldest_queued_age_ms, 90 * 60 * 1000);
  assert.equal(report.queue_diagnostics.expiring_authority_count, 1);
  assert.equal(report.counters.bytes_saved_by_compression > 0, true);

  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes("child-pii-01"), false);
  assert.equal(serialized.includes("teacher-secret-name"), false);
});
