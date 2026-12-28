'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'public/js/app-settings-backup.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const plan = { sourceAppVersion: '1.3.4' };
const tick = () => new Promise(setImmediate);
const panelId = 'backup-pending-box';
const cancelId = 'backup-cancel-pending-btn';
const restartId = 'backup-restart-btn';

function fixture({ desktop = true } = {}) {
  const nodes = new Map(), requests = [], restarts = [], notices = [];
  const node = (id) => {
    if (!nodes.has(id)) {
      const tag = html.match(new RegExp('<[^>]*\\bid="' + id + '"[^>]*>'))?.[0];
      assert.ok(tag, id);
      nodes.set(id, {
        tag, hidden: /\shidden\b/.test(tag), disabled: /\sdisabled\b/.test(tag),
        textContent: '', classList: { add() {}, remove() {}, toggle() {} },
        events: new Map(),
        addEventListener(type, callback) { this.events.set(type, callback); },
      });
    }
    return nodes.get(id);
  };
  const activate = (id, interaction = 'pointer') => {
    const el = node(id);
    assert.match(el.tag, /^<button\b[^>]+\btype="button"/);
    assert.ok(['pointer', 'Enter', 'Space'].includes(interaction));
    // Model native button activation: hidden/disabled buttons cannot produce a click.
    if (!node(panelId).hidden && !el.hidden && !el.disabled) return el.events.get('click')();
  };
  const deferred = (queue, values) => new Promise((resolve, reject) => queue.push({ ...values, resolve, reject }));
  let reauth;
  vm.runInNewContext(source, {
    document: { getElementById: node, readyState: 'complete' },
    window: {
      AppShared: { showToast: (text, tone) => notices.push({ text, tone }) },
      ElitesandShell: desktop ? { restartAfterMediaMigration: () => deferred(restarts, {}) } : undefined,
    },
    SocketClient: { on(event, cb) { if (event === 'auth:ok') reauth = cb; } },
    fetch(url, options) {
      const route = url.replace('/api/backup/', '');
      return deferred(requests, { route, options });
    },
  });
  function take(route) {
    const index = requests.findIndex((request) => request.route === route);
    assert.notEqual(index, -1, 'no pending ' + route);
    return requests.splice(index, 1)[0];
  }
  return {
    node, activate, notices, requests, restarts, reauth,
    oldRestart: node(restartId).events.get('click'),
    reply(route, body, ok = true) { take(route).resolve({ ok, json: async () => ({ ok: true, ...body }) }); },
    reject(route) { take(route).reject(new Error('offline fixture')); },
  };
}

async function assertNoRestart(f, count = 0) {
  const callback = f.oldRestart();
  assert.equal(f.restarts.length, count);
  await callback;
}

test('during cancellation the backup restart button cannot invoke the desktop bridge through pointer, keyboard or an old callback', async () => {
  const f = fixture();
  f.reply('status', { pendingRestore: plan });
  await tick();
  assert.equal(f.node(restartId).hidden, false);
  const cancelled = f.activate(cancelId, 'Enter');
  assert.equal(f.requests[0].route, 'cancel-restore');
  assert.equal(f.requests[0].options.method, 'POST');
  assert.equal(f.node(cancelId).disabled, true);
  assert.equal(f.node(restartId).disabled, true);
  f.activate(restartId);
  f.activate(restartId, 'Space');
  await assertNoRestart(f, f.restarts.length);
  f.activate(cancelId, 'Space');
  assert.equal(f.restarts.length, 0);
  assert.equal(f.requests.length, 1);
  const repainted = f.reauth();
  f.reply('status', { pendingRestore: plan });
  await repainted;
  assert.equal(f.node(restartId).disabled, true);
  f.reply('cancel-restore', { cancelled: true });
  await tick();
  assert.equal(f.node(panelId).hidden, true);
  await assertNoRestart(f, f.restarts.length);
  f.reply('status', { pendingRestore: null });
  await cancelled;
  assert.equal(f.node(cancelId).disabled, false);
  f.activate(restartId, 'Enter');
  await assertNoRestart(f, f.restarts.length);
  assert.equal(f.restarts.length, 0);
  assert.deepEqual(f.notices.map(x => x.tone), ['info']);
});

test('reload with an authoritative pending plan permits one deliberate restart; with no plan it permits none', async () => {
  const empty = fixture();
  await assertNoRestart(empty);
  empty.reply('status', { pendingRestore: null });
  await tick();
  await assertNoRestart(empty);
  assert.equal(empty.restarts.length, 0);
  const confirmed = fixture();
  confirmed.reply('status', { pendingRestore: plan });
  await tick();
  const restart = confirmed.activate(restartId, 'Space');
  assert.equal(confirmed.restarts.length, 1);
  await assertNoRestart(confirmed, 1);
  assert.equal(confirmed.restarts.length, 1);
  confirmed.restarts[0].resolve(false);
  await restart;
  assert.equal(confirmed.node(restartId).disabled, false);
  assert.equal(confirmed.notices.at(-1).tone, 'warning');
});

test('the confirmed cannot-cancel warning still hides restart while letting the user retry', async () => {
  const f = fixture();
  f.reply('status', { pendingRestore: plan });
  await tick();
  const failed = f.activate(cancelId);
  f.reply('cancel-restore', { ok: false, code: 'BACKUP_CANCEL_FAILED' }, false);
  await failed;
  assert.match(f.notices.at(-1).text, /目前無法確認已取消/);
  assert.equal(f.node(restartId).hidden, true);
  assert.equal(f.node(cancelId).disabled, false);
  await assertNoRestart(f, f.restarts.length);
  assert.equal(f.restarts.length, 0);
  const retry = f.activate(cancelId);
  f.reply('cancel-restore', { cancelled: true });
  await tick();
  f.reply('status', { pendingRestore: null });
  await retry;
  assert.equal(f.node(panelId).hidden, true);
});

test('unconfirmed transport preserves existing message and releases the existing controls, including no desktop bridge', async () => {
  for (const desktop of [true, false]) {
    const f = fixture({ desktop });
    f.reply('status', { pendingRestore: plan });
    await tick();
    const cancelled = f.activate(cancelId);
    f.reject('cancel-restore');
    await cancelled;
    assert.deepEqual(f.notices.at(-1), { text: 'offline fixture', tone: 'error' });
    assert.equal(f.node(cancelId).disabled, false);
    assert.equal(f.node(restartId).disabled, false);
    assert.equal(f.node(restartId).hidden, !desktop);
    assert.equal(f.restarts.length, 0);
    if (!desktop) await assertNoRestart(f, f.restarts.length);
    assert.equal(f.restarts.length, 0);
  }
});

test('a restart bridge failure does not unlock the button while a later cancel is still in flight', async () => {
  const f = fixture();
  f.reply('status', { pendingRestore: plan });
  await tick();
  const original = f.activate(restartId);
  const cancelled = f.activate(cancelId);
  f.restarts[0].reject(new Error('fixture restart failed'));
  await original;
  assert.equal(f.node(restartId).disabled, true);
  await assertNoRestart(f, f.restarts.length);
  assert.equal(f.restarts.length, 1);
  f.reply('cancel-restore', { ok: false, error: 'fixture known rejection' }, false);
  await cancelled;
  assert.equal(f.node(restartId).disabled, false);
  assert.deepEqual(f.notices.at(-1), { text: 'fixture known rejection', tone: 'error' });
});
