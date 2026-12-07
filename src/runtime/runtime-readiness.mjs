const INITIAL_STATE = Object.freeze({
  live: true,
  persistence: false,
  application: false,
  authorization: false
});

function requireBoolean(value, name) {
  if (typeof value !== 'boolean') {
    throw new TypeError(`${name} must be a boolean`);
  }
}

function createSnapshot(state) {
  const live = state.live;
  const persistence = live && state.persistence;
  const application = persistence && state.application;
  const authorization = application && state.authorization;

  return Object.freeze({
    liveness: Object.freeze({
      status: live ? 'healthy' : 'stopped',
      ready: live
    }),
    persistence: Object.freeze({
      status: persistence ? 'ready' : 'unavailable',
      ready: persistence
    }),
    application: Object.freeze({
      status: application ? 'ready' : 'unavailable',
      ready: application
    }),
    authorization: Object.freeze({
      status: authorization ? 'ready' : 'unavailable',
      ready: authorization
    }),
    overall: Object.freeze({
      status: authorization ? 'ready' : 'not_ready',
      ready: authorization,
      http_status: authorization ? 200 : 503
    })
  });
}

export function createRuntimeReadiness() {
  const state = { ...INITIAL_STATE };

  function assertRunning() {
    if (!state.live) {
      throw new Error('Runtime is stopped');
    }
  }

  function setPersistenceReady(ready) {
    requireBoolean(ready, 'ready');
    assertRunning();
    state.persistence = ready;

    if (!ready) {
      state.application = false;
      state.authorization = false;
    }
  }

  function setApplicationReady(ready) {
    requireBoolean(ready, 'ready');
    assertRunning();

    if (ready && !state.persistence) {
      throw new Error(
        'Application cannot become ready before persistence'
      );
    }

    state.application = ready;

    if (!ready) {
      state.authorization = false;
    }
  }

  function setAuthorizationReady(ready) {
    requireBoolean(ready, 'ready');
    assertRunning();

    if (ready && !state.application) {
      throw new Error(
        'Authorization cannot become ready before application composition'
      );
    }

    state.authorization = ready;
  }

  function stop() {
    state.live = false;
    state.persistence = false;
    state.application = false;
    state.authorization = false;
  }

  return Object.freeze({
    setPersistenceReady,
    setApplicationReady,
    setAuthorizationReady,
    stop,
    getSnapshot() {
      return createSnapshot(state);
    }
  });
}
