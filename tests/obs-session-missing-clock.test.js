'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');

const NOW = 100000000;
const began = NOW - 900000;
const DateNow = class extends Date { static now() { return NOW; } };
const noop = () => {};
const ticks = () => new Promise(setImmediate);

function setup(active = true) {
  const session = { startedAt: active ? began : null, active, source: active ? 'twitch' : null, songs: active ? [{ title: '唱過', offset: 120000 }] : [] };
  const playState = { playlist: [{ id: 'song' }], playedEntryIds: new Set(active ? ['song'] : []), lastPlayedEntryId: active ? 'song' : null };
  const actions = new Map(), streamReports = [], serverEvents = [];
  const address = { clientType: 'controller', handshake: { address: '127.0.0.1' }, on(name, fn) { actions.set(name, fn); } };
  let persisted = 0;
  const filename = require.resolve('../server/routes/handlers/setlist');
  const fromFile = createRequire(filename);
  const module = { exports: {} };
  vm.compileFunction(fs.readFileSync(filename, 'utf8'), ['module', 'require', 'Date'], { filename })(
    module, (name) => {
      if (name === '../../utils/logger') return { createLogger: () => ({ info: noop, warn: noop }) };
      if (name === '../../state/app-state') return {};
      if (name === '../../utils/pin-setup-policy') return { isLoopbackAddress: () => true };
      return fromFile(name);
    }, DateNow,
  );
  module.exports({ emit: (event) => serverEvents.push(event) }, address, {
    session, playState, liveSafety: { observeSession: (arg) => streamReports.push(arg), reportOffline: noop, reportUnknown: noop },
    persistState() { persisted++; }, emitSetlist: noop, broadcastState: noop, recordSessionSong: noop,
  });
  let socket;
  class FakeWebSocket {
    constructor() { socket = this; this.outgoing = []; }
    send(message) { this.outgoing.push(JSON.parse(message)); }
    receive(op, d) { this.onmessage({ data: JSON.stringify({ op, d }) }); }
  }
  const button = { addEventListener: noop, classList: { toggle: noop } };
  const message = { ...button };
  const sent = [];
  const ui = vm.createContext({
    window: {}, WebSocket: FakeWebSocket, localStorage: { getItem: () => null }, Date: DateNow,
    document: { getElementById: (id) => id === 'obs-ws-msg' ? message : button },
    SocketClient: { send: (name, data) => { sent.push({ name, data: data && JSON.parse(JSON.stringify(data)) }); actions.get(name)?.(data); } },
    setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop,
  });
  vm.runInContext(fs.readFileSync(require.resolve('../public/js/obs-websocket'), 'utf8'), ui);
  async function connect() {
    const ready = vm.runInContext('ObsWs.connect()', ui);
    socket.receive(0, {});
    socket.receive(2, {});
    await ready;
  }
  async function respond(output, result = true) {
    const message = socket.outgoing.filter(x => x.op === 6 && x.d.requestType === 'GetStreamStatus').at(-1);
    assert.ok(message);
    socket.receive(7, { requestId: message.d.requestId, requestStatus: { result }, responseData: output });
    await ticks();
  }
  return { session, playState, actions, sent, connect, respond, streamReports, serverEvents, message,
    observedCount: () => persisted,
    activeEvent: () => socket.receive(5, { eventType: 'StreamStateChanged', eventData: { outputActive: true } }),
  };
}

for (const sample of [
  { name: 'GetStreamStatus 未帶時間', status: { outputActive: true } },
  { name: 'OBS 仍推流但回報全零時間', status: { outputActive: true, outputTimecode: '00:00:00.000', outputDuration: 0 } },
  { name: '狀態查詢失敗，退回 OBS 推流事件', status: {}, eventFallback: true },
]) {
  test(`${sample.name}：保留已唱歌單與真實開台時間`, async () => {
    const f = setup();
    await f.connect();
    if (sample.eventFallback) {
      await f.respond({}, false);
      f.activeEvent();
    }
    await f.respond(sample.status, !sample.eventFallback);
    assert.equal(f.session.startedAt, began);
    assert.equal(f.session.active, true);
    assert.equal(f.session.source, 'twitch');
    assert.equal(f.session.songs.length, 1);
    assert.equal(f.session.songs[0].offset, 120000);
    assert.deepEqual([...f.playState.playedEntryIds], ['song']);
    assert.equal(f.observedCount(), 0);
    assert.ok(!f.serverEvents.includes('session:new-start'));
    assert.ok(f.streamReports.some(record => record.source === 'obs' && record.active));
    assert.equal(f.sent.findLast(entry => entry.name === 'session:start').data.startedAt, null);
    f.actions.get('session:reset')();
    assert.equal(f.session.songs.length, 0, '使用者仍可明確重設');
    assert.equal(f.playState.playedEntryIds.size, 0);
  });
}

test('OBS 可用毫秒時長辨認同場；有可確認的新開始時間仍可開新場', async () => {
  const f = setup();
  await f.connect();
  await f.respond({ outputActive: true, outputDuration: 900000 });
  assert.equal(f.sent.findLast(entry => entry.name === 'session:start').data.startedAt, began);
  assert.equal(f.session.songs.length, 1);
  f.activeEvent();
  await f.respond({ outputActive: true, outputTimecode: '00:01:10.000', outputDuration: 65000 });
  assert.equal(f.session.startedAt, NOW - 70000);
  assert.equal(f.session.songs.length, 0);
  assert.ok(f.serverEvents.includes('session:new-start'));
});

test('空白工作階段第一次收到 OBS 推流時，仍可先建立開台紀錄', async () => {
  const f = setup(false);
  await f.connect();
  await f.respond({ outputActive: true });
  assert.equal(f.session.active, true);
  assert.equal(f.session.startedAt, NOW);
  assert.equal(f.session.source, 'obs');
});

test('直播中重設：開台時間照舊，之後唱的歌在 OBS 重連後仍保留', async () => {
  for (const keepLive of [true, false]) {
    const f = setup();
    const replies = [];
    f.actions.get('session:reset')({ keepLive }, (reply) => replies.push(reply));
    assert.equal(replies[0].ok, true);
    assert.equal(f.session.songs.length, 0);
    assert.equal(f.playState.playedEntryIds.size, 0);
    assert.equal(f.session.active, keepLive);
    assert.equal(f.session.startedAt, keepLive ? began : null);
    f.session.songs.push({ title: '重設後唱的', offset: 900000 });
    await f.connect();
    await f.respond({ outputActive: true, outputDuration: 900000 });
    assert.equal(f.session.active, true);
    assert.equal(f.session.startedAt, began);
    // 沒有保留開台時間時，重連會被當成新的一場而清空並跳詢問；這正是要避免的情況。
    assert.equal(f.session.songs.length, keepLive ? 1 : 0);
    assert.equal(f.serverEvents.includes('session:new-start'), !keepLive);
  }
});

test('沒有進行中的場次時，保留直播的要求不會憑空開台', () => {
  const f = setup(false);
  f.actions.get('session:reset')({ keepLive: true });
  assert.deepEqual({ ...f.session }, { active: false, startedAt: null, source: null, songs: [] });
});
