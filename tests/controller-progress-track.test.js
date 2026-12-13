'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/controller.js'), 'utf8');

function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}

const handle = () => {
  const events = new Map();
  return { style: {}, textContent: '', addEventListener(type, fn) { events.set(type, fn); },
    fire(type, data) { events.get(type)(data); }, getBoundingClientRect: () => ({ left: 0, width: 200 }) };
};
const a = { id: 'a', entryId: 'entry-a', title: 'A', duration: 200 };
const b = { id: 'b', entryId: 'entry-b', title: 'B', duration: 40 };

function fixture() {
  const dom = Object.fromEntries(['btnPrev', 'btnPlay', 'btnNext', 'progressTrack', 'progressFill', 'timeCurrent',
    'timeTotal', 'playIcon', 'trackTitle', 'trackArtist', 'albumArt'].map(id => [id, handle()]));
  const events = new Map(), seeks = [];
  const scope = vm.createContext({
    dom, currentTrackId: null, currentEntryId: null, currentTrackIndex: -1, lastDuration: 0, playlist: [],
    isPlaying: false, currentOffsetMs: 0,
    renderPlaylist() {}, renderNextTrack() {}, announceSongKeyTrack() {},
    safeHttpUrl: () => '', t: key => key, formatTime: seconds => String(Math.floor(seconds)),
    SocketClient: { on: (name, fn) => events.set(name, fn), send(name, payload) {
      if (name === 'play:seek') seeks.push(JSON.parse(JSON.stringify(payload)));
    } },
    PlaylistState: require('../public/js/playlist-state'),
  });
  vm.runInContext([
    section('  function reconcileCurrentTrackIndex(', '  const { TEMPLATE_IDS, templateDefaults'),
    section("  dom.btnPrev.addEventListener('click'", '  // Phase 5: 時間偏移控制'),
    section("  SocketClient.on('play:track'", '  // 風格切換同步'),
    section("  SocketClient.on('state:sync'", "  SocketClient.on('pitch:update'"),
  ].join('\n'), scope);
  return {
    seeks, dom, send: (name, payload) => events.get(name)(payload),
    tap: () => dom.progressTrack.fire('click', { clientX: 100 }),
  };
}

test('switching a paused remote to a shorter track uses the new duration immediately', () => {
  const f = fixture();
  f.send('play:track', a);
  f.send('lyrics:sync', { trackId: 'a', duration: 200, currentTime: 150 });
  f.send('play:track', { ...b, autoplay: false });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '0');
  f.tap();
  assert.deepEqual(f.seeks, [{ time: 20, trackId: 'b' }]);
  f.send('lyrics:sync', { trackId: 'a', duration: 200, currentTime: 150 });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '20');
});

test('an unknown duration or stopped track cannot reuse the previous track as a seek target', () => {
  const f = fixture();
  f.send('play:track', a);
  f.send('lyrics:sync', { trackId: 'a', duration: 200, currentTime: 123 });
  f.send('play:track', { ...b, duration: 0 });
  f.tap();
  assert.deepEqual(f.seeks, []);
  assert.equal(f.dom.timeTotal.textContent, '0');
  assert.equal(f.dom.progressFill.style.width, '0%');
  f.send('lyrics:sync', { trackId: 'b', duration: 40, currentTime: 2 });
  f.tap();
  f.send('play:stop');
  f.send('lyrics:sync', { trackId: 'b', duration: 40, currentTime: 39 });
  f.tap();
  assert.deepEqual(f.seeks, [{ time: 20, trackId: 'b' }]);
  assert.equal(f.dom.timeTotal.textContent, '0');
  assert.equal(f.dom.timeCurrent.textContent, '0');
});

test('the first state sync establishes progress and same-track snapshots preserve measured duration', () => {
  const f = fixture();
  f.send('state:sync', { playlist: [a, b], currentTrack: b, currentTime: 15, isPlaying: false });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '15');
  f.send('lyrics:sync', { trackId: 'b', duration: 42, currentTime: 17 });
  f.send('state:sync', { currentTrack: b, currentTime: 15, isPlaying: false });
  assert.equal(f.dom.timeTotal.textContent, '42');
  assert.equal(f.dom.timeCurrent.textContent, '17');
  f.tap();
  assert.deepEqual(f.seeks, [{ time: 21, trackId: 'b' }]);
  f.send('state:sync', { currentTrack: { ...b, entryId: 'repeat-b' }, currentTime: 0, isPlaying: false });
  assert.equal(f.dom.timeTotal.textContent, '40');
  assert.equal(f.dom.timeCurrent.textContent, '0');
  f.send('state:sync', { currentTrack: null });
  assert.equal(f.dom.timeTotal.textContent, '0');
  assert.equal(f.dom.timeCurrent.textContent, '0');
});
