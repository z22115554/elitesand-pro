'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-settings-backup.js'), 'utf8');
const turn = () => new Promise(setImmediate);
const reply = (body, ok = true) => ({ ok, json: async () => body });
const snapshot = (name) => reply({
  ok: true, isLoopback: true,
  pendingRestore: name ? { sourceAppVersion: name, stagedAt: '2026-12-20T00:00:00.000Z' } : null,
});

function fixture() {
  const nodes = new Map(), handlers = new Map();
  const statuses = [], stages = [], cancels = [], toasts = [], restarts = [];
  const subscriptions = new Map();
  let initialRead, paintedPlan = '';
  const node = (id) => {
    if (!nodes.has(id)) nodes.set(id, {
      hidden: true, disabled: false, textContent: '',
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(name, fn) { handlers.set(id + ':' + name, fn); },
    });
    return nodes.get(id);
  };
  const defer = (list, body) => new Promise((resolve, reject) => list.push({ body, resolve, reject }));
  const fetch = async (url, options) => {
    if (url.startsWith('/api/backup/status')) return defer(statuses);
    if (url.endsWith('/inspect')) {
      return reply({ ok: true, preview: { appVersion: options.body, counts: {} } });
    }
    if (url.endsWith('/stage-restore')) return defer(stages, options.body);
    if (url.endsWith('/cancel-restore')) return defer(cancels, options);
    throw new Error('unexpected request ' + url);
  };
  const api = (name, fn) => (...args) => {
    const item = handlers.get(name);
    assert.equal(typeof item, 'function', name);
    return fn ? fn(item, ...args) : item(...args);
  };
  vm.runInNewContext(source, {
    window: {
      addEventListener() {},
      AppShared: { showToast(message, tone) { toasts.push({ message, tone }); } },
      ElitesandShell: {
        async restartAfterMediaMigration() {
          restarts.push(paintedPlan);
          return true;
        },
      },
      DangerConfirm: { request: async () => true },
    },
    document: {
      readyState: 'loading', getElementById: node,
      addEventListener(name, fn) { if (name === 'DOMContentLoaded') initialRead = fn; },
    },
    SocketClient: { on(name, fn) { subscriptions.set(name, fn); } },
    PinAuth: { fetchWithPin: fetch },
  });
  return {
    node, toasts, statuses, stages, cancels, restarts,
    cancel: api('backup-cancel-pending-btn:click'),
    stage: api('backup-preview-stage-btn:click'),
    restart: api('backup-restart-btn:click'),
    refresh: () => subscriptions.get('auth:ok')(),
    async choose(name) {
      api('backup-restore-input:change')({ target: { files: [{ arrayBuffer: async () => name }] } });
      await turn();
    },
    async init(name) {
      const read = initialRead();
      assert.equal(statuses.length, 1);
      paintedPlan = name;
      statuses.shift().resolve(snapshot(name));
      await read;
    },
    completeStage(name) {
      const write = stages.shift();
      assert.equal(write.body, name);
      paintedPlan = name;
      write.resolve(reply({ ok: true, requiresRestart: true }));
    },
  };
}

test('keeps the stale pending restart blocked until the new requested plan has a confirmed status', async () => {
  const f = fixture();
  await f.init('old-A');
  await f.choose('new-B');
  const write = f.stage();
  await turn();
  assert.equal(f.stages[0]?.body, 'new-B');
  const restart = f.node('backup-restart-btn');
  assert.equal(restart.hidden, false);
  assert.match(f.node('backup-pending-text').textContent, /old-A/);
  assert.equal(restart.disabled, true);
  await f.restart();
  assert.deepEqual(f.restarts, []);

  const whileUploading = f.refresh();
  f.statuses.shift().resolve(snapshot('old-A'));
  await whileUploading;
  assert.equal(restart.disabled, true);

  f.completeStage('new-B');
  await turn();
  assert.equal(f.statuses.length, 1);
  await f.restart();
  assert.deepEqual(f.restarts, []);
  assert.match(f.node('backup-pending-text').textContent, /old-A/);
  f.statuses.shift().resolve(snapshot('new-B'));
  await write;
  assert.equal(restart.disabled, false);
  assert.match(f.node('backup-pending-text').textContent, /new-B/);
  await f.restart();
  assert.deepEqual(f.restarts, ['new-B']);
});

test('failed and incomplete status reads cannot unlock a restart after staging', async () => {
  const f = fixture();
  await f.init('old-A');
  await f.choose('new-B');
  const write = f.stage();
  await turn();
  f.completeStage('new-B');
  await turn();
  f.statuses.shift().resolve(reply({ error: 'fixture' }, false));
  await write;
  await f.restart();
  assert.deepEqual(f.restarts, []);

  const incomplete = f.refresh();
  f.statuses.shift().resolve(reply({ ok: true }));
  await incomplete;
  assert.equal(f.node('backup-restart-btn').disabled, true);

  const refresh = f.refresh();
  f.statuses.shift().resolve(snapshot('new-B'));
  await refresh;
  assert.equal(f.node('backup-restart-btn').disabled, false);
  assert.match(f.node('backup-pending-text').textContent, /new-B/);
  await f.restart();
  assert.deepEqual(f.restarts, ['new-B']);
});

test('failed staging allows explicit retry but does not present the previous plan as ready without a fresh read', async () => {
  const f = fixture();
  await f.init('old-A');
  await f.choose('new-B');
  const failed = f.stage();
  await turn();
  f.stages.shift().reject(new Error('fixture lost reply'));
  await failed;
  assert.equal(f.node('backup-preview-stage-btn').disabled, false);
  assert.equal(f.node('backup-restart-btn').disabled, true);
  await f.restart();
  assert.deepEqual(f.restarts, []);
  assert.equal(f.toasts.length, 1);

  const stale = f.refresh();
  const staleRead = f.statuses.shift();
  const retry = f.stage();
  await turn();
  staleRead.resolve(snapshot('old-A'));
  await stale;
  await f.restart();
  assert.deepEqual(f.restarts, []);

  f.completeStage('new-B');
  await turn();
  f.statuses.shift().resolve(snapshot('new-B'));
  await retry;
  await f.restart();
  assert.deepEqual(f.restarts, ['new-B']);
});

test('a definitive stage refusal leaves the old plan unchanged and a later read makes it available', async () => {
  const f = fixture();
  await f.init('old-A');
  await f.choose('new-B');
  const write = f.stage();
  await turn();
  f.stages.shift().resolve(reply({ ok: false, code: 'stop_playback_first' }, false));
  await write;
  assert.equal(f.node('backup-preview-stage-btn').disabled, false);
  assert.equal(f.node('backup-restart-btn').disabled, true);
  assert.match(f.toasts[0].message, /目前正在播放歌曲/);
  await f.restart();
  assert.deepEqual(f.restarts, []);

  const read = f.refresh();
  f.statuses.shift().resolve(snapshot('old-A'));
  await read;
  await f.restart();
  assert.deepEqual(f.restarts, ['old-A']);
});

test('a pending stage does not suppress explicit cancellation of the previously stored plan', async () => {
  const f = fixture();
  await f.init('old-A');
  await f.choose('new-B');
  const write = f.stage();
  await turn();
  const cancel = f.cancel();
  assert.equal(f.cancels.length, 1);
  assert.equal(f.cancels[0].body.method, 'POST');
  f.cancels.shift().resolve(reply({ ok: true, cancelled: true }));
  await turn();
  f.statuses.shift().resolve(snapshot(null));
  await cancel;
  assert.equal(f.node('backup-restart-btn').disabled, true);
  assert.equal(f.node('backup-pending-box').hidden, true);
  await f.restart();
  assert.deepEqual(f.restarts, []);

  f.completeStage('new-B');
  await turn();
  f.statuses.shift().resolve(snapshot('new-B'));
  await write;
  assert.match(f.node('backup-pending-text').textContent, /new-B/);
  await f.restart();
  assert.deepEqual(f.restarts, ['new-B']);
});

test('no stage leaves an existing confirmed pending restart available, and one explicit click is enough', async () => {
  const f = fixture();
  await f.init('old-A');
  await f.choose('new-B');
  assert.equal(f.node('backup-restart-btn').disabled, false);
  await f.restart();
  assert.equal(f.node('backup-restart-btn').disabled, true);
  assert.deepEqual(f.restarts, ['old-A']);
  assert.equal(f.stages.length, 0);
});
