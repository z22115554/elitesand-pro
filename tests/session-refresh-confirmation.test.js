const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');
const read = file => readFileSync(join(__dirname, '../public/js', file), 'utf8');
const source = read('app-setlist-panel.js');
const tick = () => new Promise(resolve => setImmediate(resolve));

function panel(connected) {
  const sends = [], toasts = [], logs = [], changes = [], timers = [];
  let click, obsReply;
  const button = { disabled: false, addEventListener(_, handler) { click = handler; } };
  const context = createContext({
    document: { getElementById: () => button },
    window: { setTimeout: callback => timers.push(callback) },
    console: { warn: message => logs.push(message) },
    sessionState: { active: false, songs: [] },
    workspaceText: key => key,
    SocketClient: {
      send: (...args) => sends.push(args),
      sendWithCallback: (...args) => sends.push(args),
    },
    ObsWs: {
      isConnected: () => connected,
      refreshStreamStatus: () => new Promise((resolve, reject) => { obsReply = { resolve, reject }; }),
    },
    renderSetlistPanel: session => { changes.push(['panel', session]); context.sessionState = session; },
    AppShared: { showToast: (...args) => toasts.push(args) },
  });
  const start = source.indexOf('  let applySetlistRefreshControls');
  const fallback = source.indexOf('  const sessionRefresh');
  const end = source.indexOf('  if (dom.sessionReset)', fallback);
  assert.ok(fallback >= 0 && end > fallback);
  runInContext(source.slice(start >= 0 ? start : fallback, end), context);
  if (start >= 0) {
    context.recordControls = session => changes.push(['controls', session]);
    runInContext('applySetlistRefreshControls = recordControls;', context);
  }
  return {
    click: () => click(), sends, toasts, logs, changes, button, timers,
    checkAck: (data, transport) => { assert.equal(typeof sends[0][2], 'function'); sends[0][2](data, transport); },
    obs: data => obsReply.resolve(data),
    rejectObs: () => obsReply.reject(new Error('raw debug data')),
    push: session => { context.sessionState = session; },
  };
}

test('no OBS connection is disclosed, and a successful setlist requires its own reply', async () => {
  const h = panel(false);
  const pending = h.click();
  assert.equal(h.button.disabled, true);
  assert.deepEqual(h.toasts, []);
  const data = { active: false, songs: ['test song'] };
  h.checkAck(data);
  await pending;
  assert.deepEqual(h.changes, [['controls', data], ['panel', data]]);
  assert.deepEqual(h.toasts, [['home.session.refreshSongsReceived home.session.refreshObsDisconnected', 'warning']]);
  h.timers[0]();
  assert.equal(h.button.disabled, false);
});

test('OBS active:null and a missing setlist reply are both unconfirmed', async () => {
  const h = panel(true);
  const pending = h.click();
  await tick();
  await h.click();
  h.obs({ active: null });
  h.checkAck(null, { code: 'TIMEOUT' });
  await pending;
  assert.deepEqual(h.changes, []);
  assert.deepEqual(h.toasts, [['home.session.refreshSongsUnconfirmed home.session.refreshObsUnconfirmed', 'warning']]);
  assert.deepEqual(h.logs, ['[SessionRefresh] SETLIST_UNCONFIRMED', '[SessionRefresh] OBS_UNCONFIRMED']);
  assert.equal(h.sends.length, 1);
});

test('the confirmed OBS state does not imply setlist success and disconnected is distinct', async () => {
  const h = panel(true);
  const pending = h.click();
  await tick();
  h.checkAck(null, { code: 'DISCONNECTED' });
  h.obs({ active: true });
  await pending;
  assert.deepEqual(h.toasts, [['home.session.refreshSongsNotSent home.session.refreshObsActive', 'warning']]);
  assert.deepEqual(h.logs, ['[SessionRefresh] SETLIST_NOT_SENT']);
});

test('a late setlist ACK does not override the newer pushed state or source', async () => {
  const h = panel(true);
  const pending = h.click();
  await tick();
  h.checkAck({ active: false, songs: [] });
  h.push({ active: true, source: 'twitch', songs: ['next'] });
  h.obs({ active: false });
  await pending;
  assert.deepEqual(h.changes, []);
  assert.deepEqual(h.toasts, [['home.session.refreshSongsReceived home.session.refreshObsOffTwitch', 'info']]);
});

test('a rejected or malformed OBS reply does not expose raw results', async () => {
  const h = panel(true);
  const pending = h.click();
  await tick();
  h.checkAck({ songs: [] });
  h.rejectObs();
  await pending;
  assert.deepEqual(h.toasts, [['home.session.refreshSongsReceived home.session.refreshObsUnconfirmed', 'warning']]);
  assert.deepEqual(h.logs, ['[SessionRefresh] OBS_UNCONFIRMED']);
});

test('the two parts of the refresh notice are translated in all five languages', () => {
  const i18n = read('i18n.js');
  for (const k of ['refreshSongsReceived', 'refreshSongsNotSent', 'refreshSongsUnconfirmed', 'refreshObsDisconnected', 'refreshObsActive', 'refreshObsInactive', 'refreshObsOffTwitch', 'refreshObsUnconfirmed']) {
    const line = i18n.split('\n').find(entry => entry.includes("'home.session." + k + "':"));
    assert.ok(line);
    const arr = JSON.parse(line.slice(line.indexOf('['), line.lastIndexOf(']') + 1));
    assert.equal(arr.length, 5);
    assert.ok(arr.every(text => text.trim()));
  }
});


test('both replies can arrive first and a pushed session always wins during a refresh', async () => {
  for (const songsReady of [true, false]) {
    for (const active of [true, false, null]) {
      for (const ackFirst of [true, false]) {
        for (const pushed of [true, false]) {
          const view = panel(true);
          const operation = view.click();
          await tick();
          const data = { active: false, songs: ['fetched'] };
          const sendAck = () => view.checkAck(songsReady ? data : null);
          const reportObs = () => view.obs({ active });
          (ackFirst ? sendAck : reportObs)();
          if (pushed) view.push({ active: true, source: 'twitch', songs: ['newer'] });
          (ackFirst ? reportObs : sendAck)();
          await operation;
          assert.deepEqual(view.changes, songsReady && !pushed ? [['controls', data], ['panel', data]] : []);
          assert.deepEqual(view.toasts, [[
            'home.session.' + (songsReady ? 'refreshSongsReceived' : 'refreshSongsUnconfirmed') + ' home.session.' +
              (active === true ? 'refreshObsActive' : active === null ? 'refreshObsUnconfirmed' :
                pushed ? 'refreshObsOffTwitch' : 'refreshObsInactive'),
            songsReady && active !== null ? active ? 'success' : 'info' : 'warning',
          ]]);
        }
      }
    }
  }
});
