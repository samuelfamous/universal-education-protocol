import test from "node:test";
import assert from "node:assert/strict";

import {
  PROVENANCE_STATUS,
  assessEventProvenance
} from "../../src/events/event-provenance.mjs";

test("recognizes actor and device provenance claims", () => {
  const result = assessEventProvenance({
    actor_ref: "person-001",
    source_device_ref: "device-001"
  });

  assert.equal(
    result.status,
    PROVENANCE_STATUS.VERIFIABLE_CLAIMS_PRESENT
  );
  assert.deepEqual(result.missing, []);
});

test("recognizes an explicitly identified capture process as source provenance", () => {
  const result = assessEventProvenance({
    actor_ref: "person-001",
    provenance_metadata: {
      capture_method: "supervised_manual_capture"
    }
  });

  assert.equal(
    result.status,
    PROVENANCE_STATUS.VERIFIABLE_CLAIMS_PRESENT
  );
});

test("recognizes source application provenance", () => {
  const result = assessEventProvenance({
    actor_ref: "system-001",
    provenance_metadata: {
      source_application: "attendance-client"
    }
  });

  assert.equal(
    result.status,
    PROVENANCE_STATUS.VERIFIABLE_CLAIMS_PRESENT
  );
});

test("identifies missing actor provenance", () => {
  const result = assessEventProvenance({
    source_device_ref: "device-001"
  });

  assert.equal(result.status, PROVENANCE_STATUS.INCOMPLETE);
  assert.deepEqual(result.missing, ["actor_ref"]);
});

test("identifies missing source provenance", () => {
  const result = assessEventProvenance({
    actor_ref: "person-001"
  });

  assert.equal(result.status, PROVENANCE_STATUS.INCOMPLETE);
  assert.deepEqual(result.missing, ["source"]);
});

test("identifies missing actor and source provenance", () => {
  const result = assessEventProvenance({});

  assert.equal(result.status, PROVENANCE_STATUS.INCOMPLETE);
  assert.deepEqual(result.missing, ["actor_ref", "source"]);
});

test("does not treat explicitly unknown provenance as trustworthy", () => {
  const result = assessEventProvenance({
    actor_ref: "person-001",
    source_device_ref: "device-001",
    provenance_metadata: {
      verification_status: "unverifiable"
    }
  });

  assert.equal(result.status, PROVENANCE_STATUS.UNVERIFIABLE);
});

test("does not treat unknown source status as trustworthy", () => {
  const result = assessEventProvenance({
    actor_ref: "person-001",
    provenance_metadata: {
      source_status: "unknown"
    }
  });

  assert.equal(result.status, PROVENANCE_STATUS.UNVERIFIABLE);
});

test("rejects non-object event input", () => {
  const result = assessEventProvenance(null);

  assert.equal(result.status, PROVENANCE_STATUS.INVALID);
});

test("rejects malformed provenance metadata", () => {
  const result = assessEventProvenance({
    actor_ref: "person-001",
    provenance_metadata: "unknown"
  });

  assert.equal(result.status, PROVENANCE_STATUS.INVALID);
});

test("does not claim that present provenance has been authenticated", () => {
  const result = assessEventProvenance({
    actor_ref: "person-001",
    source_device_ref: "device-001"
  });

  assert.match(result.explanation, /Trusted authentication/);
});

test("returns immutable assessment results", () => {
  const result = assessEventProvenance({});

  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.missing), true);
});
