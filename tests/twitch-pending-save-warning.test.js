'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-twitch-pending-save-'));
for (const name of ['DATA', 'DOWNLOADS', 'LOGS']) process.env['ELITESAND_' + name + '_DIR'] = path.join(dir, name);
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const audioPath = require.resolve('../server/services/audio-processor');
const previousAudio = require.cache[audioPath];
require.cache[audioPath] = { id: audioPath, filename: audioPath, loaded: true, exports: {} };
const { TwitchService } = require('../server/services/twitch-service');
if (previousAudio) require.cache[audioPath] = previousAudio;
else delete require.cache[audioPath];
const pendingStore = require('../server/services/twitch-request-store');
const broadcaster = require('../server/utils/socket-broadcast');
const source = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const server = source('server/index.js');
const toastsSource = source('public/js/app-toast-utils.js');
const dictionary = source('public/js/i18n.js');
const code = 'TWITCH_PENDING_SAVE_FAILED';

function scopedWarning() {
  const start = server.indexOf('  onPendingStorageFailure:', server.indexOf('const twitch = new TwitchService'));
  const end = server.indexOf('  onHistoryChanged:', server.indexOf('const twitch = new TwitchService'));
  const twitchEnd = server.indexOf('socketApi.setTwitchService(twitch);');
  const events = [];
  if (start < 0 || end < start || start > twitchEnd) return { events, callback: undefined };
  const opts = vm.runInNewContext('({' + server.slice(start, end) + '})', {
    require(name) { assert.equal(name, './utils/socket-broadcast'); return broadcaster; },
    io: {
      emit() { assert.fail('storage details must not be broadcast to all clients'); },
      to(room) { return { emit: (event, data) => events.push({ room, event, data: structuredClone(data) }) }; },
    },
  });
  return { events, callback: opts.onPendingStorageFailure };
}

function services(t, customStore = pendingStore) {
  let history = [];
  const warning = scopedWarning(), panel = [], replies = [], historyPushes = [];
  const inertStore = { load: () => null, save: () => true };
  function create() {
    const service = new TwitchService({
      config: {}, pendingStore: customStore, sessionStore: inertStore,
      historyStore: { load: () => structuredClone(history), save: value => { history = structuredClone(value); return true; } },
      authStore: { load: () => null }, refundStore: inertStore,
      onSongRequest: row => { panel.push(row.requestId); return true; },
      onPendingStorageFailure: warning.callback,
      onHistoryChanged: rows => historyPushes.push(rows),
      timers: { setTimeout: () => ({ unref() {} }), clearTimeout() {} },
    });
    service.helix = () => assert.fail('test must not reach Twitch');
    service.updateRewardRedemptionStatus = () => assert.fail('failure notice must not settle anything');
    service.rejectSongRequest = () => assert.fail('accepted delivery must not be rejected by the failure warning');
    service.sendConfiguredReply = async (_event, key) => { replies.push(key); };
    service.setRequestSettings({ ...service.requestSettings, enabled: true, duplicateScope: 'allow', liveOnly: false });
    t.after(() => service.stop());
    return service;
  }
  async function submit(service, n, { reward = false } = {}) {
    const videoId = 'V' + String(n).padStart(10, '0');
    const redemption = reward ? { id: 'inert-redemption', rewardId: 'inert-reward', cost: 50 } : null;
    return service.handleSongRequestInput({
      event: { chatter_user_id: 'inert-' + n }, requestId: 'request-' + n, url: 'https://youtu.be/' + videoId,
      source: reward ? 'channel-points' : 'chat', command: '!點歌', redemption,
    }, null, {
      title: 'Song ' + n, author: 'Inert Artist', channelId: 'UC_INERT', duration: 120,
      metadataAvailable: true, assessment: { warningTypes: [] },
    });
  }
  return { create, submit, panel, replies, historyPushes, events: warning.events, history: () => structuredClone(history) };
}

function rendererToast(data, lang) {
  const first = toastsSource.indexOf("  SocketClient.on('server:alert',");
  const last = toastsSource.indexOf('\n  });', first) + '\n  });'.length;
  assert.ok(first >= 0 && last > first);
  const dictionaryKeys = ["'twitch.pendingSaveFailed':", "'publicRequest.pendingSaveFailed':"];
  const lines = dictionary.split('\n').filter(line => dictionaryKeys.some(key => line.includes(key)));
  const translations = vm.runInNewContext('({' + lines.join('\n') + '})');
  const notices = [];
  vm.runInNewContext(toastsSource.slice(first, last), {
    SocketClient: { on(name, callback) { assert.equal(name, 'server:alert'); callback(data); } },
    showToast: (...args) => notices.push(args),
    t: key => translations[key]?.[lang] || key,
  });
  return { notices, translations };
}

for (const faultAt of ['primary', 'last-good']) {
  test('real temp store: ' + faultAt + ' failure keeps current Twitch review, warns only controllers, and omits unsaved row on reopen', async t => {
    assert.equal(pendingStore.clear(), true);
    const f = services(t);
    const service = f.create();
    assert.equal(await f.submit(service, 1), true);
    assert.deepEqual(f.events, []);
    const initialFile = fs.readFileSync(pendingStore.STORE_FILE, 'utf8');
    const backup = pendingStore.STORE_FILE + '.last-good';
    const initialBackup = fs.readFileSync(backup, 'utf8');
    let fail = true, injected = 0;
    const rename = fs.renameSync;
    t.mock.method(fs, 'renameSync', (from, to) => {
      if (fail && to === (faultAt === 'primary' ? pendingStore.STORE_FILE : backup)) {
        injected++;
        throw Object.assign(new Error('inert private path marker'), { code: 'EIO' });
      }
      return rename(from, to);
    });
    assert.equal(await f.submit(service, 2), true, 'persistence trouble must not reject live review');
    assert.ok(injected > 0);
    assert.deepEqual([...service.pendingRequests.keys()], ['request-1', 'request-2']);
    assert.deepEqual(f.panel, ['request-1', 'request-2']);
    assert.deepEqual(f.replies, ['received', 'received']);
    assert.equal(f.history().filter(item => item.result === 'pending').length, 2);
    if (faultAt === 'primary') {
      assert.equal(fs.existsSync(pendingStore.STORE_FILE), false);
      assert.equal(fs.readFileSync(backup, 'utf8'), initialFile);
    } else {
      assert.equal(fs.readFileSync(pendingStore.STORE_FILE, 'utf8'), initialFile);
      assert.equal(fs.readFileSync(backup, 'utf8'), initialBackup);
    }
    service.persistPendingRequests();
    const repeatedFailureWarnings = f.events.length;

    fail = false;
    const reopened = f.create();
    assert.deepEqual([...reopened.pendingRequests.keys()], ['request-1'], 'history is not control authority and cannot reconstruct request 2');
    assert.equal(f.history().filter(item => item.result === 'pending').length, 2);
    assert.deepEqual(f.panel, ['request-1', 'request-2'], 'no re-admission on recovery');
    assert.deepEqual(f.replies, ['received', 'received'], 'no new Twitch-facing reply');

    service.persistPendingRequests();
    const recovered = f.create();
    assert.deepEqual([...recovered.pendingRequests.keys()], ['request-1', 'request-2']);
    const afterRecoveryWarnings = f.events.length;
    fail = true;
    service.persistPendingRequests();
    fail = false;

    assert.equal(repeatedFailureWarnings, 1, 'repeated failed writes produce only one warning');
    assert.equal(afterRecoveryWarnings, 1, 'successful write clears suppression but does not emit a notice');
    assert.equal(f.events.length, 2, 'a new failure after a confirmed write is reported');
    assert.deepEqual(f.events[0], {
      room: 'access:control', event: 'server:alert', data: { type: 'warning', code },
    });
    assert.ok(!JSON.stringify(f.events).includes('inert private path marker'));
  });
}

test('startup normalization and legacy undefined save do not falsely signal; thrown failures are sanitized and not blocking', async t => {
  let result = false;
  const f = services(t, {
    load: () => [],
    save() {
      if (result === 'throw') throw new Error('/inert-private/path.json');
      return result;
    },
  });
  const service = f.create();
  assert.equal(f.events.length, 0, 'rewriting the unchanged restored queue is not a new unsaved request');
  result = undefined;
  assert.equal(await f.submit(service, 10), true);
  assert.equal(f.events.length, 0, 'not an authoritative failed save');
  result = 'throw';
  const reviewRows = [];
  service.setRequestRouter(() => ({ lane: 'player', mode: 'review', accept(row) { reviewRows.push(row); return true; } }));
  assert.equal(await f.submit(service, 11, { reward: true }), true);
  service.persistPendingRequests();
  assert.equal(reviewRows.length, 1);
  assert.equal(reviewRows[0].rewardRedemption.id, 'inert-redemption');
  assert.equal(service.pendingRequests.get('request-11').lane, 'player');
  assert.deepEqual(f.replies, ['received', 'rewardReceived']);
  assert.equal(f.events.length, 1);
  assert.ok(!JSON.stringify(f.events).includes('/inert-private'));
});

test('the Twitch warning is explicitly localized in all five languages and leaves the relay warning distinct', () => {
  for (let lang = 0; lang < 5; lang++) {
    const t = rendererToast({ type: 'warning', code, message: 'private inert details' }, lang);
    const text = t.translations['twitch.pendingSaveFailed'];
    assert.equal(text.length, 5);
    assert.equal(new Set(text).size, 5);
    assert.match(text[lang], /Twitch/i);
    assert.deepEqual(t.notices, [[text[lang], 'warning']]);
    const r = rendererToast({ type: 'warning', code: 'PUBLIC_REQUEST_PENDING_SAVE_FAILED' }, lang);
    assert.deepEqual(r.notices, [[r.translations['publicRequest.pendingSaveFailed'][lang], 'warning']]);
    assert.notEqual(r.notices[0][0], t.notices[0][0]);
  }
});
