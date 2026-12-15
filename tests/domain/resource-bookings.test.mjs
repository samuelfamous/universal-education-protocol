import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createWave1SchoolOperationsSlice } from "../../src/domain/index.mjs";

// Stage 7.6 (item 23): rooms and equipment hold one confirmed booking at a time.

function buildSlice({ deny = new Set(), dbPath = ":memory:" } = {}) {
  const sharedServices = {
    authorization: {
      async authorizeOperation({ action }) {
        if (deny.has(action)) return { permitted: false, decision: "DENY", reason: `denied:${action}` };
        return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
      },
    },
  };
  return createWave1SchoolOperationsSlice({ dbPath, sharedServices, offlineBridge: { async captureOfflineCommand() { return { authoritative_acceptance: false }; } } });
}

const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "actor:ops-1" };
const base = {
  booking_id: "bk-1",
  resource_ref: "room:lab-a",
  facility_ref: "block-a",
  purpose: "Chemistry practical",
  starts_at: "2027-01-11T09:00:00Z",
  ends_at: "2027-01-11T10:00:00Z",
};

test("overlapping bookings of the same resource are refused", async () => {
  const slice = buildSlice();
  const first = await slice.bookResource({ context: ctx, booking: base });
  assert.equal(first.status, "CONFIRMED");
  assert.equal(first.evidence_ref, "ev-operations.book_resource");
  for (const [starts_at, ends_at] of [
    ["2027-01-11T09:30:00Z", "2027-01-11T10:30:00Z"],
    ["2027-01-11T08:30:00Z", "2027-01-11T09:01:00Z"],
    ["2027-01-11T09:15:00Z", "2027-01-11T09:45:00Z"],
    ["2027-01-11T08:00:00Z", "2027-01-11T11:00:00Z"],
    ["2027-01-11T10:30:00+01:00", "2027-01-11T11:30:00+01:00"],
  ]) {
    await assert.rejects(
      slice.bookResource({ context: ctx, booking: { ...base, booking_id: `bk-${starts_at}`, starts_at, ends_at } }),
      /RESOURCE_BOOKING_CONFLICT: room:lab-a is already booked by bk-1/,
      `${starts_at} to ${ends_at} overlaps`
    );
  }
});

test("adjacent slots, other resources and other institutions do not clash", async () => {
  const slice = buildSlice();
  await slice.bookResource({ context: ctx, booking: base });
  await slice.bookResource({ context: ctx, booking: { ...base, booking_id: "bk-2", starts_at: "2027-01-11T10:00:00Z", ends_at: "2027-01-11T11:00:00Z" } });
  await slice.bookResource({ context: ctx, booking: { ...base, booking_id: "bk-3", resource_ref: "room:lab-b" } });
  await slice.bookResource({ context: { ...ctx, institution_id: "i2" }, booking: base });
  const list = await slice.listResourceBookings({ context: ctx, resourceRef: "room:lab-a" });
  assert.deepEqual(list.map((b) => b.booking_id), ["bk-1", "bk-2"]);
});

test("the same booking replays, a reused id with different details is refused", async () => {
  const slice = buildSlice();
  await slice.bookResource({ context: ctx, booking: base });
  const replay = await slice.bookResource({ context: ctx, booking: base });
  assert.equal(replay.replayed, true);
  await assert.rejects(
    slice.bookResource({ context: ctx, booking: { ...base, purpose: "Exam" } }),
    /BOOKING_ID_CONFLICT/
  );
});

test("cancelling needs a reason, frees the slot and keeps the record", async () => {
  const slice = buildSlice();
  await slice.bookResource({ context: ctx, booking: base });
  await assert.rejects(slice.cancelResourceBooking({ context: ctx, bookingId: "bk-1", reason: " " }), /INVALID_FIELD/);
  const cancelled = await slice.cancelResourceBooking({ context: ctx, bookingId: "bk-1", reason: "Lab closed for repairs" });
  assert.equal(cancelled.status, "CANCELLED");
  await assert.rejects(slice.cancelResourceBooking({ context: ctx, bookingId: "bk-1", reason: "again" }), /BOOKING_NOT_ACTIVE/);
  await assert.rejects(slice.cancelResourceBooking({ context: ctx, bookingId: "bk-x", reason: "none" }), /BOOKING_NOT_FOUND/);
  await assert.rejects(slice.bookResource({ context: ctx, booking: base }), /BOOKING_ID_CONFLICT/, "a cancelled id is not reused");
  await slice.bookResource({ context: ctx, booking: { ...base, booking_id: "bk-2" } });
  const all = await slice.listResourceBookings({ context: ctx, resourceRef: "room:lab-a", includeCancelled: true });
  assert.deepEqual(all.map((b) => [b.booking_id, b.status]), [["bk-1", "CANCELLED"], ["bk-2", "CONFIRMED"]]);
  assert.equal(all[0].cancellation_reason, "Lab closed for repairs");
  assert.equal(all[0].cancelled_by, "actor:ops-1");
});

test("bookings cannot be deleted", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-bk-"));
  const dbPath = path.join(dir, "bk.sqlite");
  const slice = buildSlice({ dbPath });
  await slice.bookResource({ context: ctx, booking: base });
  const db = new DatabaseSync(dbPath);
  assert.throws(() => db.exec("DELETE FROM operations_resource_bookings"), /APPEND_ONLY_VIOLATION/);
  db.close();
});

test("times need an explicit offset and a positive length; offline booking is refused", async () => {
  const slice = buildSlice();
  await assert.rejects(slice.bookResource({ context: ctx, booking: { ...base, starts_at: "2027-01-11T09:00:00" } }), /INVALID_FIELD/);
  await assert.rejects(slice.bookResource({ context: ctx, booking: { ...base, starts_at: "next monday" } }), /INVALID_FIELD/);
  await assert.rejects(slice.bookResource({ context: ctx, booking: { ...base, ends_at: base.starts_at } }), /INVALID_FIELD/);
  await assert.rejects(slice.bookResource({ context: ctx, booking: base, mode: "OFFLINE" }), /OFFLINE_BOOKING_FORBIDDEN/);
  await assert.rejects(slice.cancelResourceBooking({ context: ctx, bookingId: "bk-1", reason: "r", mode: "OFFLINE" }), /OFFLINE_BOOKING_FORBIDDEN/);
});

test("booking, cancelling and listing are authorized and fail closed", async () => {
  const denyBook = buildSlice({ deny: new Set(["operations.book_resource"]) });
  await assert.rejects(denyBook.bookResource({ context: ctx, booking: base }), /UEP_AUTHORIZATION_DENIED/);
  const denyList = buildSlice({ deny: new Set(["operations.list_resource_bookings"]) });
  await assert.rejects(denyList.listResourceBookings({ context: ctx, resourceRef: "room:lab-a" }), /UEP_AUTHORIZATION_DENIED/);
  const denyCancel = buildSlice({ deny: new Set(["operations.cancel_resource_booking"]) });
  await denyCancel.bookResource({ context: ctx, booking: base });
  await assert.rejects(denyCancel.cancelResourceBooking({ context: ctx, bookingId: "bk-1", reason: "r" }), /UEP_AUTHORIZATION_DENIED/);
  const noAuth = createWave1SchoolOperationsSlice({});
  await assert.rejects(noAuth.bookResource({ context: ctx, booking: base }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
});

test("listing can be limited to a time window", async () => {
  const slice = buildSlice();
  await slice.bookResource({ context: ctx, booking: base });
  await slice.bookResource({ context: ctx, booking: { ...base, booking_id: "bk-2", starts_at: "2027-01-12T09:00:00Z", ends_at: "2027-01-12T10:00:00Z" } });
  const day2 = await slice.listResourceBookings({ context: ctx, resourceRef: "room:lab-a", from: "2027-01-12T00:00:00Z", to: "2027-01-13T00:00:00Z" });
  assert.deepEqual(day2.map((b) => b.booking_id), ["bk-2"]);
});
