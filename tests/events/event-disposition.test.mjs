import test from "node:test";
import assert from "node:assert/strict";

import {
  EVENT_DISPOSITIONS,
  isEventDisposition,
  isAcceptedInstitutionalEvent,
  isNonAcceptedSubmission,
  requiresFurtherDispositionReview,
  isSupersededEvent
} from "../../src/events/event-disposition.mjs";

test("exposes the five architecture-defined event dispositions", () => {
  assert.deepEqual(Object.values(EVENT_DISPOSITIONS), [
    "PENDING",
    "ACCEPTED",
    "REJECTED",
    "QUARANTINED",
    "SUPERSEDED"
  ]);
});

test("recognizes only defined event dispositions", () => {
  for (const disposition of Object.values(EVENT_DISPOSITIONS)) {
    assert.equal(isEventDisposition(disposition), true);
  }

  assert.equal(isEventDisposition("UNKNOWN"), false);
  assert.equal(isEventDisposition("accepted"), false);
  assert.equal(isEventDisposition(null), false);
  assert.equal(isEventDisposition(undefined), false);
});

test("only ACCEPTED is classified as an accepted institutional event", () => {
  assert.equal(
    isAcceptedInstitutionalEvent(EVENT_DISPOSITIONS.ACCEPTED),
    true
  );

  for (const disposition of [
    EVENT_DISPOSITIONS.PENDING,
    EVENT_DISPOSITIONS.REJECTED,
    EVENT_DISPOSITIONS.QUARANTINED,
    EVENT_DISPOSITIONS.SUPERSEDED
  ]) {
    assert.equal(isAcceptedInstitutionalEvent(disposition), false);
  }
});

test("pending, rejected, and quarantined submissions are non-accepted", () => {
  for (const disposition of [
    EVENT_DISPOSITIONS.PENDING,
    EVENT_DISPOSITIONS.REJECTED,
    EVENT_DISPOSITIONS.QUARANTINED
  ]) {
    assert.equal(isNonAcceptedSubmission(disposition), true);
  }

  assert.equal(
    isNonAcceptedSubmission(EVENT_DISPOSITIONS.ACCEPTED),
    false
  );

  assert.equal(
    isNonAcceptedSubmission(EVENT_DISPOSITIONS.SUPERSEDED),
    false
  );
});

test("pending and quarantined dispositions require further review", () => {
  assert.equal(
    requiresFurtherDispositionReview(EVENT_DISPOSITIONS.PENDING),
    true
  );

  assert.equal(
    requiresFurtherDispositionReview(EVENT_DISPOSITIONS.QUARANTINED),
    true
  );

  assert.equal(
    requiresFurtherDispositionReview(EVENT_DISPOSITIONS.ACCEPTED),
    false
  );

  assert.equal(
    requiresFurtherDispositionReview(EVENT_DISPOSITIONS.REJECTED),
    false
  );
});

test("identifies superseded events without treating them as new accepted events", () => {
  assert.equal(
    isSupersededEvent(EVENT_DISPOSITIONS.SUPERSEDED),
    true
  );

  assert.equal(
    isAcceptedInstitutionalEvent(EVENT_DISPOSITIONS.SUPERSEDED),
    false
  );
});

test("disposition constants cannot be mutated", () => {
  assert.equal(Object.isFrozen(EVENT_DISPOSITIONS), true);
});
