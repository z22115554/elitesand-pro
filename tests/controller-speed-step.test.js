'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const PlaylistState = require('../public/js/playlist-state');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const remoteSource = read('public/js/controller.js');
const serverSource = read('server/routes/handlers/playback.js');
const html = read('public/controller.html');

function loadHarness({ delayed = true } = {}) {
  const nodes = {};
  const required = ['btn-prev', 'btn-play', 'btn-next', 'btn-emergency', 'playlist-toggle', 'progress-track',
    'playlist', 'track-title', 'track-artist', 'play-icon', 'album-art', 'time-current', 'time-total',
    'connection-status', 'connection-text', 'ctrl-speed-slider', 'ctrl-speed-reset', 'ctrl-speed-up',
    'ctrl-speed-down', 'ctrl-speed-value'];
  for (const id of required) {
    const tag = html.split('\n').find(line => line.includes('id="' + id + '"'));
    assert.ok(tag, id);
    const listeners = {};
    nodes[id] = {
      style: {}, classList: { toggle() {}, add() {}, remove() {} },
      addEventListener(type, fn) { listeners[type] = fn; },
      dispatchEvent(event) { listeners[event.type]?.(event); },
    };
    if (id === 'ctrl-speed-slider') {
      for (const attr of ['min', 'max', 'step', 'value']) {
        nodes[id][attr] = tag.match(new RegExp(attr + '="([^"]+)"'))[1];
      }
    }
  }

  const track = { id: 'song', entryId: 'row-a', title: 'Synthetic' };
  const playState = { currentTrack: track, playbackRate: 1, pitchShift: 0 };
  const client = new Map(), handlers = new Map(), writes = [], outbound = [], updates = [];
  const trackSpeed = new Map();
  const deliver = () => {
    const [name, data] = outbound.shift();
    client.get(name)(data);
  };
  const log = { info() {}, warn() {} };
  const stubs = {
    '../../utils/logger': { createLogger: () => log },
    '../../utils/socket-broadcast': {},
    '../../services/library-store': { updateMeta(id, values) { writes.push({ id, ...values }); } },
    '../../services/romanizer': {},
    '../../utils/track-schema': {},
    '../../services/usage-telemetry': {},
    '../../../public/js/lyric-template-defaults': {},
    '../emergency-hide':{setEmergencyHide(){}},'../../../public/js/playback-sequence': {},
  };
  const serverModule = { exports: {} };
  vm.runInNewContext(serverSource, { module: serverModule, require(name) {
    assert.ok(Object.hasOwn(stubs, name), name);
    return stubs[name];
  } });
  const socket = { clientType: 'remote', on: (name, cb) => handlers.set(name, cb) };
  let saves = 0;
  let connected = true;
  serverModule.exports({
    emit(name, data) {
      updates.push(data);
      outbound.push([name, data]);
      if (!delayed) deliver();
    },
  }, socket, { playState, trackSpeed, persistState() { saves++; } });

  const sent = [], lost = [];
  class Event { constructor(type) { this.type = type; } }
  vm.runInNewContext(remoteSource, {
    window: { addEventListener() {} },
    document: { getElementById: id => nodes[id] || null, querySelectorAll: () => [], dispatchEvent() {} },
    SharedUtils: { formatTime: () => '', escapeHtml: x => x, safeHttpUrl: () => null },
    SocketClient: {
      init(type) { assert.equal(type, 'remote'); },
      on: (name, cb) => client.set(name, cb),
      send(name, payload) {
        const args = [name, JSON.parse(JSON.stringify(payload))];
        if (!connected) { lost.push(args); return false; }
        sent.push(args);
        handlers.get(name)(args[1]);
        return true;
      },
    },
    Event, CustomEvent: Event, PlaylistState, LyricTemplateDefaults: {},
  });
  function snapshot() {
    client.get('state:sync')({ isPlaying: true, currentTrack: playState.currentTrack, playbackRate: playState.playbackRate });
  }
  snapshot();
  return {
    click: id => nodes['ctrl-speed-' + id].dispatchEvent(new Event('click')),
    input(value) {
      nodes['ctrl-speed-slider'].value = value;
      nodes['ctrl-speed-slider'].dispatchEvent(new Event('input'));
    },
    label: () => nodes['ctrl-speed-value'].textContent,
    deliver,
    flush() { while (outbound.length) deliver(); },
    receive: payload => handlers.get('speed:change')(payload),
    changeTrack(next) { playState.currentTrack = next; snapshot(); },
    connection(value) { connected = value; client.get('connection-change')(value); },
    snapshot, socket, playState, trackSpeed, updates, sent, lost, writes, saves: () => saves,
  };
}

for (const [direction, result] of [['up', '1.15x'], ['down', '0.85x']]) {
  test('three speed ' + direction + ' presses survive an earlier FIFO echo', () => {
    const remote = loadHarness();
    remote.click(direction);
    remote.click(direction);
    remote.deliver();
    remote.click(direction);
    remote.flush();
    assert.equal(remote.label(), result);
    assert.equal(remote.playState.playbackRate.toFixed(2) + 'x', result);
    assert.equal(remote.trackSpeed.get('song').toFixed(2) + 'x', result);
    assert.equal(remote.writes.length, 3);
    assert.equal(remote.saves(), 3);
  });
}

test('remote relative speed uses the server value, respecting another controller and both bounds', () => {
  const remote = loadHarness();
  remote.socket.clientType = 'controller';
  remote.receive({ value: 1.45, trackId: 'song', entryId: 'row-a' });
  remote.socket.clientType = 'remote';
  remote.click('up'); remote.click('up'); remote.click('down');
  assert.deepEqual(remote.updates, [1.45, 1.5, 1.5, 1.45]);
  remote.receive(0.55);
  remote.click('down'); remote.click('down'); remote.click('up');
  assert.deepEqual(remote.updates.slice(4), [0.55, 0.5, 0.5, 0.55]);
  remote.flush();
  assert.equal(remote.label(), '0.55x');
});

test('immediate echoes, reset, absolute input, and legacy slider fallback still work', () => {
  const remote = loadHarness({ delayed: false });
  remote.click('up'); remote.click('up'); remote.click('up');
  assert.equal(remote.label(), '1.15x');
  remote.click('reset');
  assert.equal(remote.label(), '1.00x');
  assert.equal(remote.trackSpeed.has('song'), false);
  remote.input('1.30');
  assert.equal(remote.label(), '1.30x');
  remote.receive(0.65);
  assert.equal(remote.label(), '0.65x');
  remote.changeTrack({ id: 'song', entryId: null });
  remote.click('down');
  assert.equal(remote.label(), '0.60x');
  const [name, payload] = remote.sent.at(-1);
  assert.equal(name, 'speed:change');
  assert.deepEqual({ ...payload, value: payload.value.toFixed(2) }, { value: '0.60', trackId: 'song', entryId: null });
});

test('only the current remote track and playlist occurrence can apply a step', () => {
  const remote = loadHarness();
  remote.click('up');
  const [, previous] = remote.sent[0];
  remote.changeTrack({ id: 'song', entryId: 'row-b' });
  remote.receive(previous);
  remote.receive({ step: 1, trackId: 'other-song', entryId: 'row-b' });
  remote.receive({ step: 1, trackId: 'song', entryId: null });
  remote.receive({ step: 2, trackId: 'song', entryId: 'row-b' });
  remote.socket.clientType = 'controller';
  remote.receive({ step: 1, trackId: 'song', entryId: 'row-b' });
  assert.equal(remote.writes.length, 1);
  remote.receive({ value: 1.25, trackId: 'song', entryId: 'row-b' });
  assert.equal(remote.playState.playbackRate, 1.25);
  remote.socket.clientType = 'remote';
  remote.click('down');
  assert.equal(remote.playState.playbackRate, 1.2);
  assert.equal(remote.writes.length, 3);
});

test('a press while disconnected is not sent on reconnect', () => {
  const remote = loadHarness();
  remote.connection(false);
  remote.click('up');
  assert.equal(remote.lost.length, 1);
  assert.equal(remote.sent.length, 0);
  assert.equal(remote.writes.length, 0);
  remote.connection(true);
  remote.snapshot();
  assert.equal(remote.sent.length, 0);
  remote.click('up');
  remote.flush();
  assert.equal(remote.sent.length, 1);
  assert.equal(remote.label(), '1.05x');
});
