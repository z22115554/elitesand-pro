'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');

function panel() {
  const flags = { running: new Set(), cue: new Set() };
  const classes = set => ({ add: x => set.add(x), remove: x => set.delete(x) });
  const timers = new Map(), delayed = new Map(), seeks = [];
  const dom = {
    countdownAlignBox: { classList: classes(flags.running) },
    countdownNumber: { textContent: '' },
    offsetAlign: { classList: classes(flags.cue) },
  };
  const initial = { id: 'song-a', entryId: 'entry-a' };
  const state = { playlist: [initial], currentTrackIndex: 0 };
  let serial = 0;
  const ctx = {
    dom, state, currentOffsetMs: 2000, lastPlayTimeMs: 0, isPlaying: true,
    firstLineTimeMs: () => 30000, seekLoadedTrack: t => seeks.push(t),
    setInterval: fn => { timers.set(++serial, fn); return serial; },
    clearInterval: id => timers.delete(id),
    setTimeout: (fn, ms) => { delayed.set(++serial, { fn, ms }); return serial; },
    clearTimeout: id => delayed.delete(id),
  };
  const a = source.indexOf('  const COUNTDOWN_LEAD_S');
  const b = source.indexOf('  if (dom.countdownAlignBox) dom.countdownAlignBox.addEventListener', a);
  vm.runInNewContext(source.slice(a, b), ctx);
  return { dom, seeks, timers, delayed, running: () => flags.running.has('is-running'), cue: () => flags.cue.has('is-cue'),
    start: () => ctx.countdownAlign(), tick: time => { ctx.lastPlayTimeMs = time; timers.forEach(fn => fn()); },
    replace: track => { state.playlist = track ? [track] : []; },
    expire: ms => { for (const [id, timer] of delayed) if (timer.ms === ms) { delayed.delete(id); timer.fn(); } },
  };
}

test('new queue entry cancels old alignment even with the same track ID', () => {
  const p = panel();
  p.start();
  p.replace({ id: 'song-a', entryId: 'entry-b' });
  p.tick(30000);
  assert.equal(p.timers.size, 0);
  assert.equal(p.running(), false);
  assert.equal(p.cue(), false);
  assert.equal(p.delayed.size, 0);
});

test('removing the track cancels alignment instead of keeping a frozen timer', () => {
  const p = panel();
  p.start();
  p.replace(null);
  p.tick(1000);
  assert.equal(p.timers.size, 0);
  assert.equal(p.running(), false);
});

test('rerunning alignment cancels previous cue cleanup but preserves offset and same-entry reload', () => {
  const p = panel();
  p.start();
  assert.deepEqual(p.seeks, [18]);
  p.replace({ id: 'song-a', entryId: 'entry-a' });
  p.tick(28000);
  assert.equal(p.cue(), true);
  p.start();
  assert.equal(p.running(), true);
  assert.equal(p.delayed.size, 0);
  p.expire(800);
  assert.equal(p.running(), true);
  p.tick(28000);
  p.expire(800);
  assert.equal(p.running(), false);
  assert.equal(p.cue(), true);
  p.expire(6000);
  assert.equal(p.cue(), false);
});
