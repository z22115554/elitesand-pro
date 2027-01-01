'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../public/js/missing-audio-core');

const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'public', 'js', name), 'utf8');
const recovery = read('missing-audio-recovery.js');
const playlist = read('app-playlist.js');
const library = read('media-library.js');
const prep = read('live-prep.js');

function slice(text, start, end) {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, 'source section: ' + start);
  return text.slice(a, b);
}

async function fixture(size, { reason = 'batch', inLive = false, currentOnly = false, unknownLive = false } = {}) {
  const item = { id: 'fixture-job', title: 'Example', audioMissing: true, audioRecovery: 'redownload' };
  const state = { currentTrackIndex: 0, playlist: Array.from({ length: size }, (_, i) => ({
    id: 'live-' + i, title: 'Fixture ' + i, artist: 'Fixture artist', duration: 210,
  })) };
  if (inLive) state.playlist[size - 1] = item;
  state.currentTrack = currentOnly ? item : state.playlist[0];
  const lists = state.playlist.map((track) => ({
    dataset: { trackKey: String(track.id) },
    querySelector() { counts.rowLookups++; return null; },
  }));
  const selectors = {
    badge: '[data-missing-audio-progress="fixture-job"]',
    row: '#library-list .lib-row[data-id="fixture-job"]',
  };
  let mounted = false;
  let badge = null;
  let clock = 0;
  let timers = [];
  let progress;
  let complete;
  let fail;
  let workerSignal;
  const notices = [];
  const eventHandlers = new Map();
  const emptyCounts = () => ({
    live: 0, rows: 0, rowLookups: 0, library: 0, batch: 0, full: 0, progress: 0, prepared: 0,
    direct: 0, rendered: 0, mountedCheck: 0,
  });
  let counts = emptyCounts();
  const doc = {
    querySelectorAll(selector) {
      assert.equal(selector, selectors.badge);
      return mounted && badge ? [badge] : [];
    },
    querySelector(selector) {
      assert.equal(selector, selectors.row);
      counts.mountedCheck++;
      return mounted ? { dataset: { id: item.id } } : null;
    },
    addEventListener(type, handler) { eventHandlers.set(type, [...(eventHandlers.get(type) || []), handler]); },
    dispatchEvent(event) {
      if (event.type === 'missing-audio:change') {
        if (event.detail?.progress) {
          assert.equal(event.detail.id, item.id);
          counts.progress++;
        } else counts.full++;
      }
      for (const fn of eventHandlers.get(event.type) || []) fn(event);
    },
  };

  const dom = { playlist: { children: lists, querySelector: () => null } };
  const render = new Function(
    'state', 'dom', 'normalizeFilterText', 'reconcileSelectedTracks', 'isTrackPlayed', 'getSelectionKey',
    'trackMatchesFilter', 'selectedTrackKeys', 'playlistExtrasMarkup', 'extrasSourceByRow', 't',
    'syncPlaylistTools', 'schedulePlaylistMarqueeUpdate', 'notifyPlaylistRendered', 'playlistFilterQuery', 'selectionMode', 'escapeHtml',
    'const marqueeObserver=null, visibleMarqueeRows=new Set(), paintRemainingTime = () => {}, playlistArtistText = track => track.artist || "";\n' + slice(playlist, '  let renderedPlaylist, renderedTrackIndex;', '  const pendingPlaylistRowRemovals') + 'return renderPlaylist;',
  )(state, dom, (x) => x, () => {}, () => false, (t) => t.id, () => true,
    new Set(), () => { counts.rows++; return ''; }, new WeakMap(), (k) => k,
    () => {}, () => {}, () => { counts.rendered++; }, '', false, (value) => value);

  new Function('document', 'filterMode', 'cache', 'scheduleVirtualRender', 'renderMissingBatch',
    slice(library, "  document.addEventListener('missing-audio:change'", '  // ─── 多選批次'),
  )(doc, 'missing-audio', [item], () => { counts.library++; }, () => { counts.batch++; });
  new Function('document', 'scheduleRender',
    prep.split('\n').find((line) => line.includes("document.addEventListener('missing-audio:change', scheduleRender)")),
  )(doc, () => { counts.prepared++; });
  const queueEnv = {
    runJob(_track, { signal, progress: onProgress }) {
      workerSignal = signal;
      progress = onProgress;
      return new Promise((resolve, reject) => { complete = resolve; fail = reject; });
    },
    now: () => clock,
  };
  const env = new Function(
    'state', 'AppShared', 'document', 'CustomEvent', 'CSS', 'setTimeout', 'markRestoredLocally',
    't', 'toast', 'failureText', 'Core', 'runJob', 'reattaching', 'esc',
    slice(recovery, '  let renderTimer = 0;', '  // ─── 按播放') +
    slice(recovery, '  function statusOf(', '  // ─── 批次') +
    '\nreturn { queue, statusOf };',
  )(
    state, { renderPlaylist() { counts.live++; render(); } }, doc,
    class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    { escape: (s) => s }, (fn, ms) => { timers.push({ fn, at: clock + ms }); return timers.length; },
    (id, track) => notices.push([id, track]), (key) => key, () => {}, (key) => key,
    { ...Core, createRecoveryQueue(opts) { return Core.createRecoveryQueue({ ...queueEnv, ...opts }); } },
    queueEnv.runJob, new Set(), (x) => x,
  );
  const { queue, statusOf } = env;
  const drawLibraryBadge = new Function('window', 'escapeHtml', 'tx',
    slice(library, '  function missingAudioHtml(', '  function removeButtonHtml(') + 'return missingAudioHtml;',
  )({ MissingAudio: { statusOf, get: queue.get } }, (value) => value, (key) => key);
  const flush = () => {
    const all = timers;
    timers = [];
    clock += 250;
    all.forEach(({ fn, at }) => { assert.ok(at <= clock); fn(); });
  };
  const result = queue.enqueue(item, { reason });
  await Promise.resolve();
  flush();
  if (unknownLive) state.playlist = null;
  return {
    item, state, result, notices, counts: () => ({ ...counts }),
    tick(percent) {
      progress(percent, 'fixture-progress');
      if (unknownLive) {
        // Restore the ready list before the scheduled structural repaint.
        state.playlist = lists.map((node) => ({ id: node.dataset.trackKey, duration: 59 }));
      }
      flush();
      if (unknownLive) state.playlist = null;
    },
    reset() { counts = emptyCounts(); },
    mount({ withBadge }) {
      mounted = true;
      if (!withBadge) return '';
      badge = { style: { setProperty(_key, percent) { counts.direct++; badge.percent = percent; } }, textContent: '' };
      return drawLibraryBadge(item);
    },
    hide() { mounted = false; badge = null; },
    badge: () => badge,
    async settle(status) {
      if (status === 'done') complete({ track: { id: item.id, filename: 'fixture.wav' } });
      else if (status === 'cancelled') {
        assert.equal(queue.cancel(item.id), true);
        assert.equal(workerSignal.aborted, true);
        fail(new Error('cancelled fixture'));
      } else fail(new Error('failed fixture'));
      assert.equal((await result).status, status);
      if (unknownLive) state.playlist = [];
      flush();
    },
  };
}

for (const size of [100, 2000]) {
  test('offscreen library-only active progress does not redraw ' + size + ' Live rows', async () => {
    const f = await fixture(size);
    assert.equal(f.counts().live, 1, 'first queued/active transition still schedules a full paint');
    f.reset();
    for (let i = 1; i <= 60; i++) f.tick(i);
    const c = f.counts();
    assert.equal(c.live, 0);
    assert.equal(c.rows, 0);
    assert.equal(c.rowLookups, 0);
    assert.equal(c.library, 0);
    assert.equal(c.batch, 0);
    assert.equal(c.progress, 60);
    assert.equal(c.prepared, 60);
    f.reset();
    await f.settle('done');
    assert.equal(f.counts().live, 1);
    assert.equal(f.counts().library, 1);
    assert.equal(f.notices.length, 1);
  });
}

test('mount, unmount, and remount use live progress; mounted row without badge still gets a full paint', async () => {
  const f = await fixture(100);
  f.tick(25);
  const html = f.mount({ withBadge: true });
  assert.match(html, /missingAudio\.downloading 25%/);
  assert.match(html, /data-missing-audio-action="cancel"/);
  f.reset();
  f.tick(35);
  assert.equal(f.badge().percent, '35%');
  assert.equal(f.badge().textContent, 'missingAudio.downloading 35%');
  assert.equal(f.counts().live, 0);
  f.hide();
  f.tick(40);
  assert.match(f.mount({ withBadge: true }), /missingAudio\.downloading 40%/);
  f.hide();
  f.mount({ withBadge: false });
  f.reset();
  f.tick(41);
  assert.equal(f.counts().live, 1);
  assert.equal(f.counts().library, 1);
  await f.settle('done');
});

test('Live list, current track, manual/cue paths and unknown list keep the old fallback', async () => {
  for (const scenario of [{ inLive: true }, { currentOnly: true }, { reason: 'play' }, { reason: 'prefetch' }, { unknownLive: true }]) {
    const f = await fixture(100, scenario);
    f.reset();
    f.tick(50);
    assert.equal(f.counts().live, 1, JSON.stringify(scenario));
    assert.equal(f.counts().library, 1);
    assert.equal(f.counts().progress, 0);
    await f.settle('done');
  }
});

test('offscreen jobs still notify the structural failure or cancellation and do not claim restoration', async () => {
  for (const end of ['failed', 'cancelled']) {
    const f = await fixture(100);
    f.tick(23);
    f.reset();
    await f.settle(end);
    assert.equal(f.counts().live, 1);
    assert.equal(f.counts().library, 1);
    assert.equal(f.counts().full, 1);
    assert.equal(f.notices.length, 0);
  }
});
