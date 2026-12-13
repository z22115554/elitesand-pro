'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const src = fs.readFileSync(path.join(__dirname, '../public/js/prompter.js'), 'utf8');

function fixture({ playing = true, rate = 1 } = {}) {
  const events = new Map(), calls = [];
  let now = 0;
  const ctx = {
    syncTimeMs: 900, lastSyncTimestamp: 0, isPlaying: playing,
    currentPlaybackRate: rate, isScrubbing: false, lastDuration: 0,
    performance: { now: () => now },
    SocketClient: { on: (name, fn) => events.set(name, fn) },
    setProgressDisplay: (t) => calls.push(t), updateLyricsHighlight: () => calls.push('render'),
  };
  const block = (start, end) => src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start)));
  vm.runInNewContext(block('  function getCurrentTimeMs(', '  function findLineIndex(').split(/\r?\n  }/)[0] + '\n  }\n'
    + block("  SocketClient.on('play:seek'", '  // 簡轉繁設定'), ctx);
  return { calls, ctx, at: (ms) => { now = ms; }, fire: (key, payload) => events.get(key)(payload) };
}

test('ignoring slightly late playing updates keeps the prompter clock advancing', () => {
  for (const rate of [0.75, 1, 1.5]) {
    const f = fixture({ rate });
    f.at(200);
    const before = f.ctx.getCurrentTimeMs();
    f.fire('lyrics:sync', { currentTime: (before - 50) / 1000, duration: 30 });
    assert.equal(f.calls.at(-1), before / 1000);
    assert.equal(f.ctx.getCurrentTimeMs(), before);
    assert.equal(f.ctx.lastDuration, 30);
    f.at(250);
    assert.equal(f.ctx.getCurrentTimeMs(), before + 50 * rate);
  }
});

test('real seeks and paused synchronization still adopt the exact new time', () => {
  const f = fixture();
  f.at(200);
  f.fire('play:seek', 0.98); // explicit seeks can move even within the jitter threshold
  assert.equal(f.ctx.getCurrentTimeMs(), 980);
  f.fire('lyrics:sync', { currentTime: 0.2 }); // discontinuity
  assert.equal(f.ctx.getCurrentTimeMs(), 200);
  f.fire('lyrics:sync', { currentTime: 1.2 });
  assert.equal(f.ctx.getCurrentTimeMs(), 1200);
  const paused = fixture({ playing: false });
  paused.at(200);
  paused.fire('lyrics:sync', { currentTime: 0.85 });
  assert.equal(paused.ctx.getCurrentTimeMs(), 850);
  assert.equal(paused.calls.at(-1), 'render');
});
