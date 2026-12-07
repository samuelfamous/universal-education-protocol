import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createRuntimeReadiness
} from '../../src/runtime/runtime-readiness.mjs';

test('starts live but not persistence ready', () => {
  const readiness = createRuntimeReadiness();
  const state = readiness.getSnapshot();

  assert.equal(state.liveness.ready, true);
  assert.equal(state.persistence.ready, false);
  assert.equal(state.application.ready, false);
  assert.equal(state.authorization.ready, false);
  assert.equal(state.overall.ready, false);
  assert.equal(state.overall.http_status, 503);
});

test('application cannot become ready before persistence', () => {
  const readiness = createRuntimeReadiness();

  assert.throws(
    () => readiness.setApplicationReady(true),
    /before persistence/
  );
});

test('authorization cannot become ready before application', () => {
  const readiness = createRuntimeReadiness();

  readiness.setPersistenceReady(true);

  assert.throws(
    () => readiness.setAuthorizationReady(true),
    /before application composition/
  );
});

test('all readiness levels become ready in dependency order', () => {
  const readiness = createRuntimeReadiness();

  readiness.setPersistenceReady(true);
  readiness.setApplicationReady(true);
  readiness.setAuthorizationReady(true);

  const state = readiness.getSnapshot();

  assert.equal(state.persistence.ready, true);
  assert.equal(state.application.ready, true);
  assert.equal(state.authorization.ready, true);
  assert.equal(state.overall.ready, true);
  assert.equal(state.overall.http_status, 200);
});

test('persistence failure invalidates dependent readiness', () => {
  const readiness = createRuntimeReadiness();

  readiness.setPersistenceReady(true);
  readiness.setApplicationReady(true);
  readiness.setAuthorizationReady(true);

  readiness.setPersistenceReady(false);

  const state = readiness.getSnapshot();

  assert.equal(state.persistence.ready, false);
  assert.equal(state.application.ready, false);
  assert.equal(state.authorization.ready, false);
  assert.equal(state.overall.ready, false);
});

test('application failure invalidates authorization readiness', () => {
  const readiness = createRuntimeReadiness();

  readiness.setPersistenceReady(true);
  readiness.setApplicationReady(true);
  readiness.setAuthorizationReady(true);

  readiness.setApplicationReady(false);

  const state = readiness.getSnapshot();

  assert.equal(state.persistence.ready, true);
  assert.equal(state.application.ready, false);
  assert.equal(state.authorization.ready, false);
  assert.equal(state.overall.ready, false);
});

test('authorization can become unavailable without losing persistence', () => {
  const readiness = createRuntimeReadiness();

  readiness.setPersistenceReady(true);
  readiness.setApplicationReady(true);
  readiness.setAuthorizationReady(true);

  readiness.setAuthorizationReady(false);

  const state = readiness.getSnapshot();

  assert.equal(state.persistence.ready, true);
  assert.equal(state.application.ready, true);
  assert.equal(state.authorization.ready, false);
  assert.equal(state.overall.ready, false);
});

test('stopping invalidates every readiness level', () => {
  const readiness = createRuntimeReadiness();

  readiness.setPersistenceReady(true);
  readiness.setApplicationReady(true);
  readiness.setAuthorizationReady(true);

  readiness.stop();

  const state = readiness.getSnapshot();

  assert.equal(state.liveness.ready, false);
  assert.equal(state.persistence.ready, false);
  assert.equal(state.application.ready, false);
  assert.equal(state.authorization.ready, false);
  assert.equal(state.overall.ready, false);
});

test('stopped runtime cannot be made ready again', () => {
  const readiness = createRuntimeReadiness();

  readiness.stop();

  assert.throws(
    () => readiness.setPersistenceReady(true),
    /Runtime is stopped/
  );

  assert.throws(
    () => readiness.setApplicationReady(true),
    /Runtime is stopped/
  );

  assert.throws(
    () => readiness.setAuthorizationReady(true),
    /Runtime is stopped/
  );
});

test('readiness snapshots are immutable and independent', () => {
  const readiness = createRuntimeReadiness();

  const initial = readiness.getSnapshot();

  assert.ok(Object.isFrozen(initial));
  assert.ok(Object.isFrozen(initial.liveness));
  assert.ok(Object.isFrozen(initial.persistence));
  assert.ok(Object.isFrozen(initial.application));
  assert.ok(Object.isFrozen(initial.authorization));
  assert.ok(Object.isFrozen(initial.overall));

  readiness.setPersistenceReady(true);

  assert.equal(initial.persistence.ready, false);
  assert.equal(readiness.getSnapshot().persistence.ready, true);
});

test('rejects non-boolean readiness values', () => {
  const readiness = createRuntimeReadiness();

  assert.throws(
    () => readiness.setPersistenceReady(1),
    /must be a boolean/
  );

  assert.throws(
    () => readiness.setApplicationReady(null),
    /must be a boolean/
  );

  assert.throws(
    () => readiness.setAuthorizationReady('true'),
    /must be a boolean/
  );
});
