'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const noteService = read('server/services/song-notes.js');
const noteHandler = read('server/routes/handlers/song-notes.js');
const serverIndex = read('server/index.js');
const prompter = read('public/js/prompter.js');
function cut(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
}

function fixture() {
  const timers = new Map(), events = new Map(), writes = [], pushes = [], replies = [], warnings = [], exits = [];
  let persisted = {}, allowSave = true, unblocksVault, closeHttp, ioClosed = false, httpClosed = false;
  const timerDeps = {
    setTimeout(callback, delay) {
      const timer = { unref() {} };
      timers.set(timer, { callback, delay });
      return timer;
    },
    clearTimeout(timer) { timers.delete(timer); },
  };
  const log = { info() {}, warn(message) { warnings.push(message); } };
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const evaluate = (source, requires) => {
    const module = { exports: {} };
    vm.runInNewContext(source, { module, ...timerDeps, require(id) {
      assert.ok(Object.hasOwn(requires, id), id);
      return requires[id];
    }});
    return module.exports;
  };
  const makeService = () => evaluate(noteService, {
    path,
    './json-store': { createJsonStore: () => ({
      load: () => clone(persisted),
      save(notes) {
        writes.push({ note: notes.SONG?.songNote, ioClosed, httpClosed, ok: allowSave });
        if (!allowSave) return false;
        persisted = clone(notes);
        return true;
      },
      peek: () => ({ state: 'ok' }),
    }) },
    '../utils/app-paths': { dataDir: '/synthetic-nosuchdir' },
    '../utils/logger': { createLogger: () => log },
  });
  const notes = makeService();
  const register = evaluate(noteHandler, {
    '../../services/song-notes': notes,
    '../../utils/socket-broadcast': { emitToControlClients(_io, name, event) { pushes.push([name, event.notes.songNote]); } },
  });
  register({}, { on(name, callback) { events.set(name, callback); } });
  const send = (value) => events.get('song-notes:set')({ trackId: 'SONG', songNote: value },
    (result) => replies.push([value, result.ok, result.notes?.songNote || result.error]));

  // Reuse the actual prompter's whole-song input, debounce, and save functions.
  const inputEvents = new Map(), input = { value: '', addEventListener: (name, callback) => inputEvents.set(name, callback) };
  vm.runInNewContext([
    "let notesTrackId = 'SONG', notesSongVisit = 1, notesWriteSeq = 0, songNoteTimer = null;",
    "let songNoteDirty = false, songNoteRead = '', notes = {};",
    cut(prompter, '  function sendNotes(partial) {', '  notesDom.orphanList'),
  ].join('\n'), {
    ...timerDeps, notesDom: { song: input }, setNotesStatus() {}, renderNotesPanel() {},
    SocketClient: { sendWithCallback(event, request, callback) {
      events.get(event)(request, (result) => {
        replies.push([request.songNote, result.ok, result.notes?.songNote || result.error]);
        callback(result);
      });
    } },
  });

  const noop = () => {};
  const services = {
    './services/session-marker': { markClean: noop },
    './services/ai-separation-bundle': { cancelBundle: noop },
    './services/ai-runtime-provider': { stopInstallSteps: noop },
    './services/audio-processor': { shutdownImports: noop },
    './services/state-store': { saveNow: noop },
    './services/library-store': { saveNow: noop },
    './services/saved-playlists': { saveNow: noop },
    './services/bgm-playlist': { saveNow: noop },
    './services/song-notes': notes,
    './services/practice-card-shows': { getCardShows: () => null },
    './services/credential-vault': { getCredentialVault: () => ({
      flush: () => new Promise((resolve) => { unblocksVault = resolve; }),
    }) },
  };
  const quit = vm.runInNewContext([
    cut(serverIndex, 'let shutdownPromise = null;', "app.set('gracefulShutdown', gracefulShutdown);"), 'gracefulShutdown;',
  ].join('\n'), {
    ...timerDeps, log, shutdownLogger: noop, finishProtectedShutdown: noop,
    songRequestRelay: { stop: noop }, practiceGuideService: { dispose: noop },
    christmasReward: { shutdown: noop }, cardTwitch: { shutdown: noop }, twitch: { shutdown: noop },
    io: { close(callback) { ioClosed = true; callback(); } },
    server: { listening: true, close(callback) { closeHttp = () => { httpClosed = true; callback(); }; } },
    socketApi: { playerMode: { flushPendingSave: () => true } }, // compatible with the separately scoped Player Mode flush
    process: { exit(code) { exits.push(code); } },
    require(id) { assert.ok(Object.hasOwn(services, id), id); return services[id]; },
  });
  function fire(delay) {
    const slot = [...timers].find(([, timer]) => timer.delay === delay);
    assert.ok(slot, 'expected timer at ' + delay);
    timers.delete(slot[0]);
    slot[1].callback();
  }
  const turn = () => new Promise((resolve) => setImmediate(resolve));
  return {
    quit, send, fire, notes, writes, pushes, replies, warnings, exits,
    edit(value) { input.value = value; inputEvents.get('input')(); },
    saveAllowed(value) { allowSave = value; },
    async untilVault() { await turn(); assert.equal(typeof unblocksVault, 'function'); },
    async untilHttpClose() { unblocksVault(); await turn(); assert.equal(typeof closeHttp, 'function'); },
    finishHttp() { closeHttp(); },
    afterRestart: () => makeService().get('SONG').songNote,
  };
}

test('Quit saves the last song-note batch received from an already editing prompter', async () => {
  const f = fixture();
  f.send('first');
  f.edit('final'); // Input occurred before Quit; the actual UI sends it on its existing debounce.
  const quitting = f.quit();
  await f.untilVault();
  f.fire(800);
  await f.untilHttpClose();
  assert.deepEqual(f.writes.map(x => x.note), ['first']);
  assert.deepEqual(f.pushes, [['song-notes:updated', 'first'], ['song-notes:updated', 'final']]);
  assert.deepEqual(f.replies, [['first', true, 'first']]);
  f.finishHttp();
  await quitting;
  assert.deepEqual(f.writes.at(-1), { note: 'final', ioClosed: true, httpClosed: true, ok: true });
  assert.deepEqual(f.replies, [['first', true, 'first'], ['final', true, 'final']]);
  assert.equal(f.afterRestart(), 'final');
  assert.deepEqual(f.exits, [0]);
});

test('Quit does not repeat a successful pre-close or elapsed song-note save', async () => {
  for (const debounceElapsed of [false, true]) {
    const f = fixture();
    f.send('first');
    const quitting = f.quit();
    await f.untilVault();
    if (debounceElapsed) {
      f.send('final');
      f.fire(1000);
    }
    await f.untilHttpClose();
    f.finishHttp();
    await quitting;
    assert.deepEqual(f.writes.map(x => x.note), debounceElapsed ? ['first', 'final'] : ['first']);
    assert.equal(f.afterRestart(), debounceElapsed ? 'final' : 'first');
    assert.equal(f.warnings.length, 0);
  }
});

test('A failed final song-note write is never acknowledged as saved or automatically retried', async () => {
  const f = fixture();
  f.send('first');
  const quitting = f.quit();
  await f.untilVault();
  f.send('final');
  f.saveAllowed(false);
  await f.untilHttpClose();
  f.finishHttp();
  await quitting;
  assert.deepEqual(f.writes.map(x => [x.note, x.ok]), [['first', true], ['final', false]]);
  assert.deepEqual(f.replies, [['first', true, 'first'], ['final', false, 'NOTE_SAVE_FAILED']]);
  assert.deepEqual(f.warnings, ['[SONG_NOTES_SHUTDOWN_SAVE_FAILED] 歌曲筆記最後變更未存檔']);
  assert.equal(f.notes.get('SONG').songNote, 'final', 'preserve the live memory value on failed commit');
  assert.equal(f.afterRestart(), 'first', 'retain the last-good disk snapshot');
  assert.equal(f.notes.flushForBackup(), false, 'the failed final write does not clear existing backup dirty state');
});

test('Quit does not silently retry a song-note debounce that failed before the final check', async () => {
  const f = fixture();
  f.send('first');
  const quitting = f.quit();
  await f.untilVault();
  f.send('final');
  f.saveAllowed(false);
  f.fire(1000);
  f.saveAllowed(true);
  await f.untilHttpClose();
  f.finishHttp();
  await quitting;
  assert.deepEqual(f.writes.map(x => [x.note, x.ok]), [['first', true], ['final', false]]);
  assert.deepEqual(f.replies, [['first', true, 'first'], ['final', false, 'NOTE_SAVE_FAILED']]);
  assert.equal(f.afterRestart(), 'first');
  assert.deepEqual(f.warnings, []);
});

test('The hard-exit timer is unchanged and does not try a song-note flush during transport shutdown', async () => {
  const f = fixture();
  f.send('first');
  void f.quit();
  await f.untilVault();
  f.send('final');
  await f.untilHttpClose(); // HTTP callback stays deliberately unresolved.
  f.fire(8000);
  assert.deepEqual(f.exits, [0]);
  assert.deepEqual(f.writes.map(x => x.note), ['first']);
  assert.deepEqual(f.replies, [['first', true, 'first']]);
  assert.equal(f.afterRestart(), 'first');
});
