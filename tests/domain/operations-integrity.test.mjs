import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createWave1SchoolOperationsSlice } from "../../src/domain/index.mjs";

// Stage 7.6 (item 22): operations tasks and inventory change only against a named
// revision, never from offline capture, and every version is kept.

function buildSlice({ deny = new Set(), dbPath = ":memory:" } = {}) {
  const offlineQueue = [];
  const sharedServices = {
    authorization: {
      async authorizeOperation({ action }) {
        if (deny.has(action)) return { permitted: false, decision: "DENY", reason: `denied:${action}` };
        return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
      },
    },
  };
  const offlineBridge = {
    async captureOfflineCommand(entry) {
      offlineQueue.push(entry);
      return { local_action_id: `local-${offlineQueue.length}`, authoritative_acceptance: false };
    },
  };
  return createWave1SchoolOperationsSlice({ dbPath, sharedServices, offlineBridge });
}

const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "actor:ops-1" };
const task = { task_id: "task-1", facility_ref: "lab-a", task_code: "POWER_CHECK", cycle_ref: "2026-W50", status_label: "OPEN" };
const asset = { asset_id: "asset-1", facility_ref: "lab-a", asset_category: "LAPTOP", quantity: 10, condition_status: "GOOD" };

test("a task change must name the revision it replaces", async () => {
  const slice = buildSlice();
  const first = await slice.recordOperationsTask({ context: ctx, task });
  assert.equal(first.revision, 1);
  await assert.rejects(
    slice.recordOperationsTask({ context: ctx, task: { ...task, status_label: "DONE" } }),
    /OPERATIONS_REVISION_CONFLICT/
  );
  await assert.rejects(
    slice.recordOperationsTask({ context: ctx, task: { ...task, status_label: "DONE", expected_revision: 7 } }),
    /OPERATIONS_REVISION_CONFLICT/
  );
  const second = await slice.recordOperationsTask({ context: ctx, task: { ...task, status_label: "DONE", expected_revision: 1 } });
  assert.equal(second.revision, 2);
  await assert.rejects(
    slice.recordOperationsTask({ context: ctx, task: { ...task, status_label: "REOPENED", expected_revision: 1 } }),
    /OPERATIONS_REVISION_CONFLICT/,
    "a stale revision loses instead of overwriting"
  );
});

test("offline capture cannot overwrite an existing task or asset", async () => {
  const slice = buildSlice();
  await slice.recordOperationsTask({ context: ctx, task });
  await slice.recordInventoryAsset({ context: ctx, asset });
  await assert.rejects(
    slice.recordOperationsTask({ context: ctx, task: { ...task, status_label: "DONE", expected_revision: 1 }, mode: "OFFLINE" }),
    /OFFLINE_OVERWRITE_FORBIDDEN/
  );
  await assert.rejects(
    slice.recordInventoryAsset({ context: ctx, asset: { ...asset, quantity: 9, expected_revision: 1 }, mode: "OFFLINE" }),
    /OFFLINE_OVERWRITE_FORBIDDEN/
  );
  const fresh = await slice.recordInventoryAsset({ context: ctx, asset: { ...asset, asset_id: "asset-2" }, mode: "OFFLINE" });
  assert.equal(fresh.sync_state, "PROVISIONAL_OFFLINE");
});

test("every version is kept and the history read is authorized", async () => {
  const slice = buildSlice();
  await slice.recordInventoryAsset({ context: ctx, asset });
  await slice.recordInventoryAsset({ context: ctx, asset: { ...asset, quantity: 8, condition_status: "WORN", expected_revision: 1 } });
  const history = await slice.listOperationsChangeHistory({ context: ctx, entityType: "inventory_asset", entityId: "asset-1" });
  assert.deepEqual(history.map((h) => h.revision), [1, 2]);
  assert.equal(history[0].previous, null);
  assert.equal(history[1].previous.quantity, 10);
  assert.equal(history[1].current.quantity, 8);
  assert.equal(history[1].changed_by, "actor:ops-1");
  assert.equal(history[1].evidence_ref, "ev-operations.record_inventory_asset");

  const other = await slice.listOperationsChangeHistory({ context: { ...ctx, institution_id: "i2" }, entityType: "inventory_asset", entityId: "asset-1" });
  assert.equal(other.length, 0, "history is institution-scoped");

  await assert.rejects(
    slice.listOperationsChangeHistory({ context: ctx, entityType: "budget", entityId: "asset-1" }),
    /INVALID_FIELD/
  );
  const denied = buildSlice({ deny: new Set(["operations.list_change_history"]) });
  await assert.rejects(
    denied.listOperationsChangeHistory({ context: ctx, entityType: "operations_task", entityId: "task-1" }),
    /UEP_AUTHORIZATION_DENIED/
  );
});

test("history rows cannot be edited or deleted", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-ops-"));
  const dbPath = path.join(dir, "ops.sqlite");
  const slice = buildSlice({ dbPath });
  await slice.recordOperationsTask({ context: ctx, task });
  const db = new DatabaseSync(dbPath);
  assert.throws(() => db.exec("UPDATE operations_change_history SET changed_by = 'x'"));
  assert.throws(() => db.exec("DELETE FROM operations_change_history"));
  db.close();
});

test("inventory quantity must be a non-negative whole number", async () => {
  const slice = buildSlice();
  for (const quantity of ["10", 2.5, -1, Number.NaN, 2 ** 60]) {
    await assert.rejects(
      slice.recordInventoryAsset({ context: ctx, asset: { ...asset, quantity } }),
      /INVALID_FIELD/,
      `quantity ${String(quantity)} must be refused`
    );
  }
});
