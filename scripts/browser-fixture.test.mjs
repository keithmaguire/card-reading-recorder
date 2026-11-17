import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import {
  Browser, createOwnedServerStop, fixtureDecks, removeFixtureDirectory, stopOwnedProcess, waitForBuild, withFixtureCleanup,
} from './browser-fixture.mjs';

function child(onKill = () => {}) {
  const process = new EventEmitter();
  Object.assign(process, { pid: 12345, exitCode: null, signalCode: null, signals: [] });
  process.kill = (signal) => {
    process.signals.push(signal);
    onKill(process, signal);
    return true;
  };
  return process;
}
const shortWait = { graceMs: 5, killMs: 5 };
const exit = (process, signal) => {
  process.signalCode = signal;
  process.emit('exit', null, signal);
};

test('import exposes reusable decks without acquiring fixture resources', () => {
  assert.deepEqual(fixtureDecks.map(({ cards }) => cards.length), [8, 8]);
});

test('owned process graceful exit is confirmed and listeners are removed', async () => {
  const process = child((process, signal) => queueMicrotask(() => exit(process, signal)));
  await stopOwnedProcess(process, shortWait);
  assert.deepEqual(process.signals, ['SIGTERM']);
  assert.equal(process.listenerCount('exit'), 0);
});

test('owned process escalates and confirms SIGKILL exit', async () => {
  const process = child((process, signal) => {
    if (signal === 'SIGKILL') queueMicrotask(() => exit(process, signal));
  });
  await stopOwnedProcess(process, shortWait);
  assert.deepEqual(process.signals, ['SIGTERM', 'SIGKILL']);
  assert.equal(process.listenerCount('exit'), 0);
});

test('unconfirmed exit fails even when kill returns true', async () => {
  const process = child();
  await assert.rejects(stopOwnedProcess(process, shortWait), /12345 did not exit/);
  assert.deepEqual(process.signals, ['SIGTERM', 'SIGKILL']);
  assert.equal(process.listenerCount('exit'), 0);
});

test('synchronous exit during signal delivery is observed', async () => {
  const process = child(exit);
  await stopOwnedProcess(process, shortWait);
  assert.deepEqual(process.signals, ['SIGTERM']);
});

test('absent, failed-spawn and already-exited children require no signal', async () => {
  await stopOwnedProcess(undefined, shortWait);
  for (const state of [{ pid: undefined }, { exitCode: 0 }, { signalCode: 'SIGTERM' }]) {
    const process = Object.assign(child(), state);
    await stopOwnedProcess(process, shortWait);
    assert.deepEqual(process.signals, []);
  }
});

test('signal exceptions fail cleanup without retaining listeners', async () => {
  const failure = new Error('kill failed');
  const process = child(() => { throw failure; });
  await assert.rejects(stopOwnedProcess(process, shortWait), (error) => error === failure);
  assert.equal(process.listenerCount('exit'), 0);
});

for (const code of ['ENOTEMPTY', 'EBUSY', 'EPERM', 'EMFILE', 'ENFILE']) {
  test(`private directory retries transient ${code} and recovers`, async () => {
    let attempts = 0;
    const waits = [];
    await removeFixtureDirectory('/tmp/unit-owned-fixture', {
      remove: async (path, options) => {
        assert.equal(path, '/tmp/unit-owned-fixture');
        assert.deepEqual(options, { recursive: true, force: true });
        if (++attempts < 3) throw Object.assign(new Error('busy'), { code });
      },
      retries: 2, delayMs: 1, wait: async (ms) => { waits.push(ms); },
    });
    assert.equal(attempts, 3);
    assert.deepEqual(waits, [1, 2]);
  });
}

test('private directory retry exhaustion preserves last failure', async () => {
  const failure = Object.assign(new Error('still busy'), { code: 'ENOTEMPTY' });
  let attempts = 0;
  await assert.rejects(removeFixtureDirectory('/tmp/unit-owned-fixture', {
    remove: async () => { attempts++; throw failure; },
    retries: 2, wait: async () => {},
  }), (error) => error === failure);
  assert.equal(attempts, 3);
});

test('private directory non-transient removal errors are not retried', async () => {
  const failure = Object.assign(new Error('denied'), { code: 'EACCES' });
  let attempts = 0;
  await assert.rejects(removeFixtureDirectory('/tmp/unit-owned-fixture', {
    remove: async () => { attempts++; throw failure; },
    wait: async () => assert.fail('must not wait'),
  }), (error) => error === failure);
  assert.equal(attempts, 1);
});

function lifecycle(failures = new Set()) {
  const calls = [];
  const errors = {};
  const step = (label) => {
    calls.push(label);
    if (failures.has(label)) throw (errors[label] = new Error(label));
  };
  return {
    calls, errors,
    owned: {
      directory: '/tmp/unit-owned-fixture', logs: 'startup diagnostic',
      browser: { close: () => step('browser') }, chrome: 'chrome', server: 'server',
    },
    options: {
      stopProcess: async (process) => step(process),
      removeDirectory: async () => step('directory'),
      reportLogs: (logs) => { assert.equal(logs, 'startup diagnostic'); step('logs'); },
    },
  };
}

for (const fails of [false, true]) {
  test(`cleanup initiates server shutdown and preserves journey ${fails ? 'primary error' : 'result'}`, async () => {
    const state = lifecycle();
    const server = child((process, signal) => queueMicrotask(() => exit(process, signal)));
    state.owned.server = server;
    state.owned.stopServer = createOwnedServerStop(server, shortWait);
    const primary = Object.freeze(new Error('journey failed before early server stop'));
    const result = { completed: true };
    const cleanup = withFixtureCleanup(() => {
      assert.deepEqual(server.signals, []);
      if (fails) throw primary;
      return result;
    }, state.owned, state.options);
    if (fails) await assert.rejects(cleanup, (error) => error === primary);
    else assert.equal(await cleanup, result);
    assert.equal(server.signalCode, 'SIGTERM');
    assert.deepEqual(server.signals, ['SIGTERM']);
    assert.equal(server.listenerCount('exit'), 0);
    assert.deepEqual(state.calls, [...(fails ? ['logs'] : []), 'browser', 'chrome', 'directory']);
  });
}

test('early server stop shares concurrent/repeated calls and subsequent cleanup', async () => {
  const state = lifecycle();
  const server = child((process, signal) => queueMicrotask(() => exit(process, signal)));
  state.owned.server = server;
  const stop = state.owned.stopServer = createOwnedServerStop(server, shortWait);
  const first = stop();
  assert.equal(stop(), first);
  await Promise.all([first, stop()]);
  assert.equal(stop(), first);
  assert.equal(await withFixtureCleanup(() => 42, state.owned, state.options), 42);
  assert.deepEqual(server.signals, ['SIGTERM']);
  assert.deepEqual(state.calls, ['browser', 'chrome', 'directory']);
});

test('unconfirmed early stop remains observable and cleanup preserves primary diagnostics', async () => {
  const state = lifecycle(new Set(['logs', 'browser', 'chrome', 'directory']));
  const server = child();
  state.owned.server = server;
  const stop = state.owned.stopServer = createOwnedServerStop(server, shortWait);
  let primary;
  const first = stop();
  assert.equal(stop(), first);
  await assert.rejects(withFixtureCleanup(async () => {
    try { await first; } catch (error) { primary = error; throw error; }
  }, state.owned, state.options), (error) => {
    assert.match(primary.message, /12345 did not exit/);
    assert.equal(error.cause, primary);
    assert.equal(error.errors[0], primary);
    assert.deepEqual(error.errors.slice(1).map(({ message }) => message), [
      'Cleanup failed: browser connection', 'Cleanup failed: Chrome process',
      'Cleanup failed: fixture server', 'Cleanup failed: private fixture directory',
    ]);
    assert.equal(error.errors[3].cause, primary);
    return true;
  });
  await assert.rejects(stop(), (error) => error === primary);
  assert.deepEqual(server.signals, ['SIGTERM', 'SIGKILL']);
  assert.deepEqual(state.calls, ['logs', 'browser', 'chrome', 'directory']);
});

test('actual fixture cleanup wiring attempts every owned resource and labels all failures', async () => {
  const state = lifecycle(new Set(['browser', 'chrome', 'server', 'directory']));
  const primary = Object.freeze(new Error('journey failed'));
  await assert.rejects(withFixtureCleanup(() => { throw primary; }, state.owned, state.options), (error) => {
    assert.ok(error instanceof AggregateError);
    assert.equal(error.cause, primary);
    assert.equal(error.errors[0], primary);
    assert.deepEqual(error.errors.slice(1).map(({ message }) => message), [
      'Cleanup failed: browser connection', 'Cleanup failed: Chrome process',
      'Cleanup failed: fixture server', 'Cleanup failed: private fixture directory',
    ]);
    assert.deepEqual(error.errors.slice(1).map(({ cause }) => cause),
      ['browser', 'chrome', 'server', 'directory'].map((label) => state.errors[label]));
    return true;
  });
  assert.deepEqual(state.calls, ['logs', 'browser', 'chrome', 'server', 'directory']);
  assert.equal(primary.message, 'journey failed');
});

test('primary identity survives successful cleanup and diagnostic reporter failure', async () => {
  for (const primary of [Object.freeze(new Error('startup failed')), 'primitive failure', null, undefined]) {
    const state = lifecycle(new Set(['logs']));
    await assert.rejects(withFixtureCleanup(() => { throw primary; }, state.owned, state.options),
      (error) => error === primary);
    assert.deepEqual(state.calls, ['logs', 'browser', 'chrome', 'server', 'directory']);
  }
});

test('successful fixture result survives cleanup and does not print logs', async () => {
  const state = lifecycle();
  assert.equal(await withFixtureCleanup(() => 42, state.owned, state.options), 42);
  assert.deepEqual(state.calls, ['browser', 'chrome', 'server', 'directory']);
});

test('cleanup-only failure is reported and later fixture steps still run', async () => {
  const state = lifecycle(new Set(['chrome']));
  await assert.rejects(withFixtureCleanup(() => {}, state.owned, state.options), (error) => {
    assert.equal(error.errors.length, 1);
    assert.equal(error.errors[0].cause, state.errors.chrome);
    return true;
  });
  assert.deepEqual(state.calls, ['browser', 'chrome', 'server', 'directory']);
});

test('build primary and labelled cleanup failure are both retained', async () => {
  const build = child();
  const primary = new Error('spawn failed');
  const cleanup = new Error('build stop failed');
  const promise = waitForBuild(build, { stopProcess: async (owned) => {
    assert.equal(owned, build);
    throw cleanup;
  } });
  build.emit('error', primary);
  await assert.rejects(promise, (error) => {
    assert.equal(error.errors[0], primary);
    assert.equal(error.errors[1].message, 'Cleanup failed: Go build process');
    assert.equal(error.errors[1].cause, cleanup);
    return true;
  });
});

test('build timeout keeps its primary error when cleanup succeeds', async () => {
  let stopped = false;
  await assert.rejects(waitForBuild(child(), { timeout: 5, stopProcess: async () => { stopped = true; } }),
    /Go build timeout/);
  assert.equal(stopped, true);
});

test('successful build always reaches its process cleanup boundary', async () => {
  const build = child();
  let stopped = false;
  const promise = waitForBuild(build, { stopProcess: async () => { stopped = true; } });
  build.emit('exit', 0);
  await promise;
  assert.equal(stopped, true);
});

test('CDP startup failure retains primary when socket cleanup also fails', async () => {
  const previous = globalThis.WebSocket;
  const primary = new Error('connection failed');
  const cleanup = new Error('socket close failed');
  globalThis.WebSocket = class extends EventEmitter {
    constructor() { super(); queueMicrotask(() => this.emit('error', primary)); }
    addEventListener(...args) { this.on(...args); }
    close() { throw cleanup; }
  };
  try {
    await assert.rejects(Browser.connect('ws://unit.invalid'), (error) => {
      assert.equal(error.errors[0], primary);
      assert.equal(error.errors[1].message, 'Cleanup failed: CDP connection');
      assert.equal(error.errors[1].cause, cleanup);
      return true;
    });
  } finally {
    globalThis.WebSocket = previous;
  }
});
