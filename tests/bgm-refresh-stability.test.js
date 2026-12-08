'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../public/js/app-bgm.js'), 'utf8');

function fixture() {
  let reply;
  const calls = [], track = { id: 'old' };
  const ctx = {
    tracks: [track], currentIndex: 0, localPlaying: true,
    SocketClient: { sendWithCallback: (event, data, fn) => { assert.equal(event, 'bgm:list'); reply = fn; } },
    loadTrack: (...args) => calls.push(args), pausePlayback: () => calls.push('pause'), renderTrackList() {}, renderTransportState() {},
  };
  vm.runInNewContext(src.slice(src.indexOf('  function applyPlaylist('), src.indexOf('  function pushSettings(')), ctx);
  return { ctx, calls, track, refresh: (...args) => { ctx.requestPlaylist(); reply(...args); } };
}

function withAlertChain() {
  let seq = 0;
  let resumes = 0;
  const timers = new Map();
  const ctx = {
    alertActive: '', pausedForAlert: false, alertSafetyTimer: null, alertResumeTimer: null,
    localPlaying: true, manualPause: false, songIsPlaying: false,
    alertTiming: { bgm: 'pause', bgmDuck: 25 },
    rampDuck() {},
    pausePlayback() { ctx.localPlaying = false; },
    startPlayback() { resumes++; ctx.localPlaying = true; },
    setTimeout(fn, ms) { timers.set(++seq, { fn, ms }); return seq; },
    clearTimeout(id) { timers.delete(id); },
  };
  vm.runInNewContext(src.slice(src.indexOf('  function onAlertStart('), src.indexOf('  function applyAlertTiming(')), ctx);
  function runResumeTimers() {
    for (const [id, timer] of [...timers]) {
      if (timer.ms !== 700) continue;
      timers.delete(id);
      timer.fn();
    }
  }
  return {
    ctx, resumes: () => resumes, runResumeTimers,
    start: (id) => ctx.onAlertStart({ kind: 'donation', id }), end: (id) => ctx.onAlertEnd({ id }),
    resumeTimers: () => [...timers].filter(([, timer]) => timer.ms === 700).map(([id]) => id),
  };
}

test('consecutive shows keep BGM paused until the last show ends, then resume once', () => {
  const f = withAlertChain();
  f.start('a'); f.end('a'); f.start('b');
  assert.equal(f.resumeTimers().length, 0, 'a fresh show cancels the previous resume timer');
  f.runResumeTimers();
  assert.equal(f.resumes(), 0);
  f.end('a');
  assert.equal(f.ctx.alertActive, 'b', 'the earlier show cannot end the new one');
  f.end('b');
  assert.equal(f.resumeTimers().length, 1);
  f.runResumeTimers();
  assert.equal(f.resumes(), 1);
  assert.equal(f.ctx.pausedForAlert, false);
});

test('when the next show ends quickly it gets its own grace window, not the old timer', () => {
  const f = withAlertChain();
  f.start('a'); f.end('a');
  const oldTimer = f.resumeTimers()[0];
  f.start('b'); f.end('b');
  assert.equal(f.resumeTimers().length, 1);
  assert.notEqual(f.resumeTimers()[0], oldTimer);
  f.runResumeTimers();
  assert.equal(f.resumes(), 1);
});

test('a manual pause, a playing song, and already-idle BGM still do not auto-resume', () => {
  for (const blocked of ['manualPause', 'songIsPlaying', 'idle']) {
    const f = withAlertChain();
    if (blocked === 'idle') f.ctx.localPlaying = false;
    f.start('a'); f.end('a'); f.start('b'); f.end('b');
    if (blocked !== 'idle') f.ctx[blocked] = true;
    f.runResumeTimers();
    assert.equal(f.resumes(), 0);
    assert.equal(f.ctx.pausedForAlert, false);
  }
});

test('BGM keeps playing the current track when a playlist query times out or returns invalid data', () => {
  const f = fixture();
  f.refresh(null, { code: 'TIMEOUT' });
  f.refresh({ ok: false, tracks: [] });
  assert.deepEqual(f.ctx.tracks, [f.track]);
  assert.equal(f.ctx.currentIndex, 0);
  assert.deepEqual(f.calls, []);
});

test('BGM still pauses for an authoritative empty list and switches when a song is removed', () => {
  const empty = fixture();
  empty.refresh({ ok: true, tracks: [] });
  assert.deepEqual(empty.calls, ['pause']);
  const changed = fixture();
  changed.refresh({ ok: true, tracks: [{ id: 'next' }] });
  assert.deepEqual(changed.calls, [[0, true]]);
});

test('BGM finalization requires the requested ID in the acknowledgement, not just ok', async () => {
  const events = [];
  let options;
  let reply;
  const ctx = {
    AppShared: { queueYouTubeImport: (url, opts) => { options = opts; return Promise.resolve(); } },
    SocketClient: { sendWithCallback: (event, data, cb) => { events.push([event, Array.from(data.trackIds)]); reply = cb; } },
    requestPlaylist: () => events.push('refresh'),
    t: (key) => key,
  };
  vm.runInNewContext(src.slice(src.indexOf('  function importYouTubeUrl('), src.indexOf('  async function uploadLocalFiles(')), ctx);
  ctx.importYouTubeUrl('fixture');
  assert.equal(options.skipPlaylistInsert, true);
  const add = () => options.onLibraryImported({ id: 'track' });
  const unconfirmed = add();
  reply(null);
  await assert.rejects(unconfirmed, /bgm.importAddUnconfirmed/);
  const notAdded = add();
  reply({ ok: true, added: 0, trackIds: ['other'] });
  await assert.rejects(notAdded, /bgm.importNotAdded/);
  const existing = add();
  reply({ ok: true, added: 0, trackIds: ['track'] });
  assert.equal(await existing, 'bgm.importAdded');
  assert.deepEqual(events, [
    ['bgm:addTracks', ['track']], ['bgm:addTracks', ['track']], ['bgm:addTracks', ['track']], 'refresh',
  ]);
});

test('library-only placement stays pending until confirmed and keeps downloaded audio for retry', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-youtube-import.js'), 'utf8');
  const start = source.indexOf('  async function finishLibraryOnlyImport(');
  const end = source.indexOf('  async function drainYtImportQueue(', start);
  assert.ok(start >= 0 && end > start);
  const changes = [];
  const ctx = { activeRequestIds: new Set(['request']), updateJob: (j, patch) => { Object.assign(j, patch); changes.push(patch.status); } };
  vm.runInNewContext(source.slice(start, end), ctx);
  const track = { id: 'track', title: 'Already downloaded' };
  let reply;
  let resolved;
  const place = (value) => new Promise((resolve, reject) => { assert.equal(value, track); reply = { resolve, reject }; });
  const job = { requestId: 'request', onLibraryImported: place, resolve: value => { resolved = value; } };
  const pending = ctx.finishLibraryOnlyImport(job, track);
  assert.equal(job.status, 'placing');
  assert.equal(job.libraryImportedTrack, track);
  assert.equal(ctx.activeRequestIds.has('request'), false);
  assert.equal(resolved, undefined);
  reply.reject(new Error('Unconfirmed'));
  await assert.rejects(pending, /Unconfirmed/);
  assert.equal(job.libraryImportedTrack, track);
  const retry = ctx.finishLibraryOnlyImport(job, job.libraryImportedTrack);
  reply.resolve('bgm.importAdded');
  await retry;
  assert.deepEqual(changes, ['placing', 'placing', 'completed']);
  assert.equal(job.completedPlacement, 'bgm.importAdded');
  assert.equal(job.libraryImportedTrack, null);
  assert.equal(resolved, track);
});
