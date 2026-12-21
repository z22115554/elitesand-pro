'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function slice(file, start, end) {
  const source = read(file);
  const a = source.indexOf(start);
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}

function panel() {
  const make = (extra = {}) => ({
    addEventListener(event, fn) { this[event] = fn; },
    dispatchEvent(event) { this[event.type]?.(); },
    ...extra,
  });
  const pitchSlider = make({ step: '1', min: '-12', max: '12', value: '0' });
  const pitchUp = make(), pitchDown = make(), pitchReset = make();
  const sent = [];
  const world = {
    dom: { pitchSlider, pitchUp, pitchDown, pitchReset },
    currentTrackId: 'fixture', currentEntryId: 'row-a', currentPitchShift: 0,
    Event: class { constructor(type) { this.type = type; } },
    SocketClient: { send(event, payload) { sent.push([event, JSON.parse(JSON.stringify(payload))]); } },
  };
  vm.runInNewContext(slice('public/js/controller.js', '  if (dom.pitchSlider) {', '  // Phase 7: 前奏倒數提示開關'), world);
  return { pitchSlider, pitchUp, pitchDown, pitchReset, world, sent };
}

function server() {
  const playState = { currentTrack: { id: 'fixture', entryId: 'row-a' }, pitchShift: 0 };
  const socket = { clientType: 'remote', on(_event, fn) { this.change = fn; } };
  const writes = [];
  vm.runInNewContext(slice('server/routes/handlers/playback.js', '  function transformValue(', '  // 每首記憶的音量'), {
    playState, socket, ctx: {},
    io: { emit(event, value) { writes.push([event, value]); } },
    log: { info() {}, warn() {} }, libraryStore: { updateMeta() {} }, trackPitch: new Map(), persistState() {},
  });
  return { playState, socket, writes };
}

test('手機調高／調低不從舊 slider 值組出指令；重設及已存在的絕對輸入不變', () => {
  const p = panel();
  p.pitchUp.click();
  p.pitchSlider.value = '1'; // A prior echo can arrive between trusted button clicks.
  p.pitchUp.click();
  p.pitchDown.click();
  p.pitchReset.click();
  p.pitchSlider.value = '7';
  p.pitchSlider.input();
  p.world.currentEntryId = null;
  p.pitchDown.click();
  assert.deepEqual(p.sent, [
    ['pitch:change', { step: 1, trackId: 'fixture', entryId: 'row-a' }],
    ['pitch:change', { step: 1, trackId: 'fixture', entryId: 'row-a' }],
    ['pitch:change', { step: -1, trackId: 'fixture', entryId: 'row-a' }],
    ['pitch:change', { value: 0, trackId: 'fixture', entryId: 'row-a' }],
    ['pitch:change', { value: 7, trackId: 'fixture', entryId: 'row-a' }],
    ['pitch:change', { value: 6, trackId: 'fixture', entryId: null }],
  ]);
});

test('相對變調以伺服器目前值累加，正負界線夾住，既有絕對值命令保持原狀', () => {
  const s = server();
  const step = (n) => s.socket.change({ step: n, trackId: 'fixture', entryId: 'row-a' });
  step(1); step(1); step(1); step(-1);
  assert.deepEqual(s.writes.map(([,value]) => value), [1, 2, 3, 2]);
  s.socket.change(12); step(1); step(-1);
  s.socket.change({ value: -12, trackId: 'fixture', entryId: 'row-a' }); step(-1); step(1);
  s.socket.change({ value: 0, trackId: 'fixture', entryId: 'row-a' }); step(1);
  assert.deepEqual(s.writes.slice(4).map(([,value]) => value), [12, 12, 11, -12, -12, -11, 0, 1]);
});

test('只允許已知播放清單列的手機步進；重複曲、換曲、缺識別、錯誤步幅及非手機不改狀態', () => {
  const s = server();
  s.playState.currentTrack.entryId = 'row-b';
  s.socket.change({ step: 1, trackId: 'fixture', entryId: 'row-a' });
  s.socket.change({ step: 1, trackId: 'old', entryId: 'row-b' });
  s.socket.change({ step: 2, trackId: 'fixture', entryId: 'row-b' });
  s.socket.change({ step: '1', trackId: 'fixture', entryId: 'row-b' });
  s.socket.change({ step: 1, trackId: 'fixture' });
  s.socket.clientType = 'controller';
  s.socket.change({ step: 1, trackId: 'fixture', entryId: 'row-b' });
  assert.equal(s.writes.length, 0);
  s.socket.change(2);
  assert.equal(s.playState.pitchShift, 2);
  s.socket.clientType = 'remote';
  s.socket.change({ step: -1, trackId: 'fixture', entryId: 'row-b' });
  assert.equal(s.playState.pitchShift, 1);
  s.playState.currentTrack = { id: 'fixture', entryId: null };
  s.socket.change({ step: -1, trackId: 'fixture', entryId: null });
  assert.equal(s.playState.pitchShift, 1);
});
