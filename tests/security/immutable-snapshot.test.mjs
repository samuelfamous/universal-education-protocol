import test from "node:test";
import assert from "node:assert/strict";

import {
  createImmutableSnapshot
} from "../../src/security/immutable-snapshot.mjs";

test("creates an independent deeply frozen snapshot", () => {
  const original = {
    actor: {
      ref: "actor-1"
    },
    dependencies: [
      {
        ref: "dependency-1"
      }
    ]
  };

  const snapshot = createImmutableSnapshot(original);

  assert.equal(snapshot.actor.ref, "actor-1");
  assert.equal(snapshot.dependencies[0].ref, "dependency-1");
  assert.notStrictEqual(snapshot, original);
  assert.notStrictEqual(snapshot.actor, original.actor);
  assert.notStrictEqual(snapshot.dependencies, original.dependencies);
  assert.notStrictEqual(
    snapshot.dependencies[0],
    original.dependencies[0]
  );

  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.actor), true);
  assert.equal(Object.isFrozen(snapshot.dependencies), true);
  assert.equal(Object.isFrozen(snapshot.dependencies[0]), true);

  original.actor.ref = "changed";
  original.dependencies[0].ref = "changed";

  assert.equal(snapshot.actor.ref, "actor-1");
  assert.equal(snapshot.dependencies[0].ref, "dependency-1");
});

test("does not freeze the caller-owned input", () => {
  const original = {
    value: "original"
  };

  createImmutableSnapshot(original);

  assert.equal(Object.isFrozen(original), false);
  assert.equal(Object.isFrozen(original.value), true);
  assert.equal(original.value, "original");
});

test("supports null-prototype objects", () => {
  const original = Object.create(null);
  original.value = "valid";

  const snapshot = createImmutableSnapshot(original);

  assert.equal(snapshot.value, "valid");
  assert.equal(Object.getPrototypeOf(snapshot), null);
});

test("rejects undefined values", () => {
  assert.throws(
    () => createImmutableSnapshot({ value: undefined }),
    TypeError
  );
});

test("rejects non-finite numbers", () => {
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.throws(
      () => createImmutableSnapshot({ value }),
      TypeError
    );
  }
});

test("rejects functions and symbols", () => {
  assert.throws(
    () => createImmutableSnapshot({ value: () => true }),
    TypeError
  );

  assert.throws(
    () => createImmutableSnapshot({ value: Symbol("value") }),
    TypeError
  );
});

test("rejects cyclic references", () => {
  const original = {};
  original.self = original;

  assert.throws(
    () => createImmutableSnapshot(original),
    TypeError
  );
});

test("rejects sparse arrays", () => {
  const original = [];
  original.length = 2;
  original[1] = "value";

  assert.throws(
    () => createImmutableSnapshot(original),
    TypeError
  );
});

test("rejects dates and class instances", () => {
  class Example {
    constructor() {
      this.value = "value";
    }
  }

  assert.throws(
    () => createImmutableSnapshot({ value: new Date() }),
    TypeError
  );

  assert.throws(
    () => createImmutableSnapshot({ value: new Example() }),
    TypeError
  );
});

test("rejects accessor properties without invoking them", () => {
  let invoked = false;

  const original = {};

  Object.defineProperty(original, "value", {
    enumerable: true,
    get() {
      invoked = true;
      return "value";
    }
  });

  assert.throws(
    () => createImmutableSnapshot(original),
    TypeError
  );

  assert.equal(invoked, false);
});

test("rejects symbol-keyed properties", () => {
  const original = {
    value: "valid"
  };

  original[Symbol("hidden")] = "hidden";

  assert.throws(
    () => createImmutableSnapshot(original),
    TypeError
  );
});
