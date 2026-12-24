'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('public/js/app-bgm.js');
const page = read('public/index.html');
const bgmView = page.slice(page.indexOf('data-view="bgm"'), page.indexOf('<!-- /view bgm -->'));

function fixture() {
  const buttons = new Map();
  const listeners = new Map();
  const timers = new Map();
  const reports = [];
  const requests = [];
  const mediaCalls = [];
  let timerId = 0;
  const ids = ['bgm-transport-play', 'bgm-transport-next', 'bgm-now-playing', 'bgm-track-list', 'bgm-status-chip'];
  const elements = new Map(ids.map(id => {
    assert.ok(bgmView.includes('id="' + id + '"'), id + ' must be in the installed BGM view');
    return [id, {
      dataset: {}, disabled: false, textContent: '', innerHTML: '',
      addEventListener(event, cb) { if (event === 'click') buttons.set(id, cb); },
    }];
  }));
  const el = id => elements.get(id);
  const audio = {
    src: '', style: {},
    addEventListener() {},
    play() {
      mediaCalls.push(['play', this.src]);
      return new Promise((resolve, reject) => { this.resolvePlay = resolve; this.rejectPlay = reject; });
    },
    pause() { mediaCalls.push(['pause', this.src]); },
  };
  const window = { I18n: { t: key => key }, addEventListener() {} };
  vm.runInNewContext(source, {
    window,
    document: {
      readyState: 'complete',
      createElement(tag) { assert.equal(tag, 'audio'); return audio; },
      getElementById: el, addEventListener() {}, body: { appendChild() {} },
    },
    SharedUtils: { escapeHtml: String },
    SocketClient: {
      on(event, cb) { listeners.set(event, cb); },
      send(event, payload) { reports.push([event, payload.playing]); },
      sendWithCallback(event, payload) { requests.push([event, payload]); },
    },
    setTimeout(cb, ms) { const id = ++timerId; timers.set(id, { cb, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });

  const tracks = ['A', 'B', 'C'].map(id => ({ id, title: 'Song ' + id, filename: id + '.wav' }));
  const receive = (list = tracks) => listeners.get('bgm:playlist')({ ok: true, tracks: list });
  listeners.get('bgm:settings:update')({ enabled: true });
  receive();
  const click = control => {
    const id = 'bgm-transport-' + control;
    if (!el(id).disabled) buttons.get(id)();
  };
  const selected = () => el('bgm-track-list').innerHTML.match(/bgm-track-item active" data-id="([^"]+)"/)?.[1] ?? null;
  const label = () => el('bgm-now-playing').textContent;
  const chip = () => el('bgm-status-chip').dataset.state;
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
  const finishPlay = async () => { audio.resolvePlay(); await flush(); };
  const initialPlay = async () => { click('play'); await finishPlay(); };
  const fade = () => {
    assert.equal(timers.size, 1);
    const [[id, pending]] = timers;
    assert.equal(pending.ms, 280);
    timers.delete(id);
    pending.cb();
  };
  return { el, window, audio, tracks, receive, click, selected, label, chip, mediaCalls, reports, requests, timers, flush, finishPlay, initialPlay, fade };
}

test('while manually paused, two Next clicks update the prepared title without starting playback', async () => {
  const f = fixture();
  await f.initialPlay();
  f.click('play');
  f.fade();
  assert.deepEqual([f.label(), f.selected(), f.chip()], ['Song A', 'A', 'muted']);
  const states = [];
  for (const id of ['B', 'C']) {
    f.click('next');
    assert.equal(f.selected(), id);
    assert.equal(f.audio.src, '/audio/' + id + '.wav');
    assert.equal(f.chip(), 'muted');
    assert.equal(f.el('bgm-transport-play').textContent, 'bgm.transportPlay');
    states.push(f.label());
  }
  assert.deepEqual(f.mediaCalls, [['play', '/audio/A.wav'], ['pause', '/audio/A.wav']]);
  assert.deepEqual(f.reports, [['bgm:status', true], ['bgm:status', false]]);
  assert.deepEqual(f.requests, [['bgm:list', null]]);
  assert.equal(f.timers.size, 0);
  assert.deepEqual(states, ['Song B', 'Song C']);
});

test('Next during the existing pause fade does not cancel the timer or play until the explicit Play click', async () => {
  const f = fixture();
  await f.initialPlay();
  f.click('play');
  const fadeHandle = [...f.timers.keys()];
  f.click('next');
  assert.deepEqual([...f.timers.keys()], fadeHandle);
  assert.equal(f.selected(), 'B');
  assert.equal(f.audio.src, '/audio/B.wav');
  const chosenLabel = f.label();
  f.fade();
  assert.deepEqual(f.mediaCalls, [['play', '/audio/A.wav'], ['pause', '/audio/B.wav']]);
  f.click('play');
  assert.deepEqual(f.mediaCalls.at(-1), ['play', '/audio/B.wav']);
  await f.finishPlay();
  assert.deepEqual([f.label(), f.selected(), f.chip()], ['Song B', 'B', 'on']);
  assert.deepEqual(f.reports, [['bgm:status', true], ['bgm:status', false], ['bgm:status', true]]);
  assert.deepEqual(f.requests, [['bgm:list', null]]);
  assert.equal(chosenLabel, 'Song B');
});

test('running Next and wrap keep the existing source and status transitions', async () => {
  const f = fixture();
  await f.initialPlay();
  for (const id of ['B', 'C', 'A']) {
    f.click('next');
    assert.deepEqual([f.label(), f.selected(), f.chip()], ['Song ' + id, id, 'on']);
    await f.finishPlay();
  }
  assert.deepEqual(f.mediaCalls, ['A', 'B', 'C', 'A'].map(id => ['play', '/audio/' + id + '.wav']));
  assert.deepEqual(f.reports, [['bgm:status', true]]);
  assert.deepEqual(f.requests, [['bgm:list', null]]);
});

test('a row without a source is not selected, and a normal rejected Play does not report success', async () => {
  const f = fixture();
  await f.initialPlay();
  f.click('play');
  f.fade();
  f.receive([f.tracks[0], { ...f.tracks[1], filename: '' }, f.tracks[2]]);
  f.click('next');
  assert.deepEqual([f.label(), f.selected(), f.audio.src], ['Song A', 'A', '/audio/A.wav']);
  assert.equal(f.mediaCalls.length, 2);
  f.click('play');
  f.audio.rejectPlay(new Error('synthetic media failure'));
  await f.flush();
  assert.deepEqual([f.label(), f.selected(), f.chip()], ['Song A', 'A', 'muted']);
  assert.deepEqual(f.reports, [['bgm:status', true], ['bgm:status', false]]);
  assert.deepEqual(f.requests, [['bgm:list', null]]);
});

test('an authoritative empty list prevents Next without playing or inserting anything', async () => {
  const f = fixture();
  await f.initialPlay();
  f.click('play');
  f.fade();
  f.receive([]);
  assert.equal(f.el('bgm-transport-next').disabled, true);
  f.click('next');
  assert.deepEqual([f.label(), f.selected(), f.chip()], ['bgm.nowPlayingEmpty', null, 'muted']);
  assert.equal(f.mediaCalls.length, 2);
  assert.deepEqual(f.reports, [['bgm:status', true], ['bgm:status', false]]);
  assert.deepEqual(f.requests, [['bgm:list', null]]);
});

test('the BGM Next control remains disabled while Live is playing', async () => {
  const f = fixture();
  await f.initialPlay();
  f.window.AppBgm.syncWithPlayback(true);
  f.fade();
  assert.equal(f.el('bgm-transport-next').disabled, true);
  f.click('next');
  assert.deepEqual([f.label(), f.selected(), f.audio.src, f.chip()], ['Song A', 'A', '/audio/A.wav', 'muted']);
  assert.deepEqual(f.mediaCalls, [['play', '/audio/A.wav'], ['pause', '/audio/A.wav']]);
  assert.deepEqual(f.reports, [['bgm:status', true], ['bgm:status', false]]);
  assert.deepEqual(f.requests, [['bgm:list', null]]);
});

test('an explicit quick resume still cancels the old pause fade', async () => {
  const f = fixture();
  await f.initialPlay();
  f.click('play');
  assert.equal(f.timers.size, 1);
  f.click('next');
  f.click('play');
  await f.finishPlay();
  assert.equal(f.timers.size, 0);
  assert.deepEqual([f.label(), f.selected(), f.chip()], ['Song B', 'B', 'on']);
  assert.deepEqual(f.mediaCalls, [['play', '/audio/A.wav'], ['play', '/audio/B.wav']]);
  assert.deepEqual(f.reports, [['bgm:status', true], ['bgm:status', false], ['bgm:status', true]]);
  assert.deepEqual(f.requests, [['bgm:list', null]]);
});
