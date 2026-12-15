import test from "node:test";
import assert from "node:assert/strict";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createWave2AcademicFinanceCollabSlice,
} from "../../src/domain/index.mjs";

// Item 76: a re-sent fee receipt or collaboration note surfaced a raw SQLite
// UNIQUE error, and an identical re-send (an offline retry) could not be told
// apart from a conflicting one. Replays now return the stored record; conflicts
// are refused with a named error; existence is checked only after
// authorization.

const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });

async function build(decide = permit) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({ availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"], domainToOfflineTypeMap: catalog.offline_type_map, authorizeUepAction: decide });
  catalog.registerAllOnPlatform(platform);
  await platform.start();
  const sharedServices = createOmniEdSharedServices({ registry: platform.registry, dataBoundary: platform.dataBoundary, authorizeUepAction: decide, requireVerifiedIdentity: false });
  return createWave2AcademicFinanceCollabSlice({ sharedServices });
}

const ctx = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "actor:bursar-01" };
const receipt = { receipt_ref: "rcpt-1", learner_ref: "learner:ada", amount_minor: 500000, currency: "NGN" };
const note = { thread_id: "thr-1", note_seq: 1, contributor_ref: "actor:teacher-01", summary: "Agreed the lab rota." };

test("an identical fee receipt re-sent is a replay, not an error", async () => {
  const slice = await build();
  const first = await slice.recordFeeReceipt({ context: ctx, receipt });
  assert.equal(first.replayed, false);
  const again = await slice.recordFeeReceipt({ context: ctx, receipt });
  assert.equal(again.replayed, true);
  assert.equal(again.amount_minor, 500000);
  assert.equal(again.recorded_at, first.recorded_at);
});

test("a receipt with different figures under a used reference is refused by name", async () => {
  const slice = await build();
  await slice.recordFeeReceipt({ context: ctx, receipt });
  await assert.rejects(slice.recordFeeReceipt({ context: ctx, receipt: { ...receipt, amount_minor: 100 } }), /FINANCE_RECEIPT_REF_CONFLICT/);
  await assert.rejects(slice.recordFeeReceipt({ context: ctx, receipt: { ...receipt, learner_ref: "learner:bola" } }), /FINANCE_RECEIPT_REF_CONFLICT/);
});

test("two concurrent different receipts under one reference: one lands, one is refused", async () => {
  const slice = await build();
  const results = await Promise.allSettled([
    slice.recordFeeReceipt({ context: ctx, receipt }),
    slice.recordFeeReceipt({ context: ctx, receipt: { ...receipt, amount_minor: 100 } }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(String(results.find((r) => r.status === "rejected").reason), /FINANCE_RECEIPT_REF_CONFLICT/);
});

test("an identical collaboration note re-sent is a replay; a different note at the same position is refused", async () => {
  const slice = await build();
  const first = await slice.postCollaborationNote({ context: ctx, note });
  assert.equal(first.replayed, false);
  const again = await slice.postCollaborationNote({ context: ctx, note });
  assert.equal(again.replayed, true);
  await assert.rejects(slice.postCollaborationNote({ context: ctx, note: { ...note, summary: "Cancelled the lab rota." } }), /COLLABORATION_NOTE_SEQ_CONFLICT/);
  const notes = await slice.listThreadNotes({ context: ctx, threadId: "thr-1" });
  const list = Array.isArray(notes) ? notes : notes.notes;
  assert.equal(list.length, 1);
  assert.equal(list[0].summary, "Agreed the lab rota.");
});

test("an unauthorized caller learns nothing about existing receipts, notes or observations", async () => {
  let allow = true;
  const slice = await build(async (req) => (allow ? permit(req) : { permitted: false, decision: "DENY", reason: "not allowed" }));
  await slice.recordFeeReceipt({ context: ctx, receipt });
  await slice.postCollaborationNote({ context: ctx, note });
  const obs = { observation_id: "obs-1", lab_session_id: "lab-1", learner_ref: "learner:ada", safety_cleared: true, bench_competency_recorded: true };
  await slice.recordLabObservation({ context: ctx, observation: obs });
  allow = false;
  for (const attempt of [
    () => slice.recordFeeReceipt({ context: ctx, receipt }),
    () => slice.recordFeeReceipt({ context: ctx, receipt: { ...receipt, amount_minor: 100 } }),
    () => slice.postCollaborationNote({ context: ctx, note }),
    () => slice.recordLabObservation({ context: ctx, observation: obs }),
  ]) {
    await assert.rejects(attempt(), (err) => !/replayed|_CONFLICT/.test(String(err)));
  }
});
