'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const prompter = read('public/js/prompter.js');
const socket = read('public/js/socket-client.js');

function slice(source, start, end) {
  const from = source.indexOf(start);
  const until = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && until > from);
  return source.slice(from, until);
}

function fixture() {
  return vm.runInNewContext([
    "const noop = () => {}, listeners = new Map(), timers = new Map(), requests = [];",
    "const onInput = new Map(), known = { A: { songNote: 'Saved A', lines: [] }, B: { songNote: 'Saved B', lines: [] } };",
    "const song = { value: '', addEventListener: (name, callback) => onInput.set(name, callback) };",
    "const notesDom = { song, status: { textContent: '' }, unsent: { hidden: true } };",
    "const document = { activeElement: null }, console = { warn: noop }, emit = noop, t = key => key;",
    "let currentTrackId = null, isConnected = true, response = 'ack', timerSeq = 0;",
    slice(prompter, "  let notes = { songNote: '', lines: [] };", '  let lineNoteEditor = null;'),
    "const setTimeout = (callback, delay) => (timers.set(++timerSeq, { callback, delay }), timerSeq);",
    "const clearTimeout = id => timers.delete(id), matchLineNotes = () => ({ orphans: [] }), updateLyricsHighlight = noop;",
    "const socket = { emit(event, data, callback) {",
    "  requests.push({ event, ...data });",
    "  const row = known[data.trackId], ack = () => callback({ ok: true, trackId: data.trackId, notes: row });",
    "  if (event === 'song-notes:get') return ack();",
    "  if (response === 'timeout') return;",
    "  if (response === 'error') return callback({ ok: false, error: 'NOTE_SAVE_FAILED', trackId: data.trackId });",
    "  if ('songNote' in data) row.songNote = data.songNote;",
    "  if ('lines' in data) row.lines = data.lines;",
    "  listeners.get('song-notes:updated')({ trackId: data.trackId, notes: row });",
    "  ack();",
    "} };",
    slice(socket, '  function sendWithCallback(', '\n  function on(event, callback)'),
    "const SocketClient = { sendWithCallback, on: (event, callback) => listeners.set(event, callback) };",
    "const renderLyricsSkeleton = () => renderNotesPanel([]);",
    slice(prompter, '  function setNotesStatus(', '\n  // 點「＋ 筆記」'),
    "const fire = (type, data) => listeners.get(type)(data);",
    "({",
    "  song, known, requests, notesDom, lines: () => notes.lines,",
    "  visit(id) { currentTrackId = id; ensureNotesFor(id); },",
    "  type(text) { document.activeElement = song; song.value = text; onInput.get('input')(); },",
    "  blur() { document.activeElement = null; onInput.get('blur')(); },",
    "  disconnect() { isConnected = false; fire('connection-change', false); },",
    "  reconnect() { isConnected = true; fire('connection-change', true); },",
    "  nextResponse(mode) { response = mode; },",
    "  fireTimers(delay) { for (const [id, timer] of timers) if (timer.delay === delay) { timers.delete(id); timer.callback(); } },",
    "  push(trackId) { fire('song-notes:updated', { trackId, notes: known[trackId] }); },",
    "  saveLines(lines) { sendNotes({ lines }); },",
    "});",
  ].join('\n'));
}
const writes = f => Array.from(f.requests.filter(x => x.event === 'song-notes:set'), x => ({
  trackId: x.trackId, songNote: x.songNote,
}));

test('a definitively offline whole-song note survives reconnect and incoming changes; nothing is resent', () => {
  const f = fixture();
  f.visit('A');
  f.disconnect();
  f.type('Local unsent A');
  f.blur();
  assert.equal(f.song.value, 'Local unsent A');
  assert.deepEqual(writes(f), []);
  assert.equal(f.notesDom.status.textContent, 'prompter.notes.failed');

  f.known.A.songNote = 'New authoritative A';
  f.known.A.lines = [{ time: 1200, text: 'Synthetic line', note: 'new line note' }];
  f.reconnect();
  assert.equal(f.requests.at(-1).event, 'song-notes:get');
  assert.equal(f.song.value, 'Local unsent A');
  assert.equal(f.notesDom.unsent.hidden, false);
  assert.equal(f.lines()[0].note, 'new line note');

  f.known.A.songNote = 'Second authoritative A';
  f.push('A');
  f.blur();
  f.fireTimers(800);
  assert.equal(f.song.value, 'Local unsent A');
  assert.equal(f.known.A.songNote, 'Second authoritative A');
  assert.deepEqual(writes(f), []);
});

test('the offline debounce also preserves text without reopening; a fresh edit follows normal save and acknowledgment', () => {
  const f = fixture();
  f.visit('A');
  f.disconnect();
  f.type('Unsent by timer');
  f.fireTimers(800);
  f.blur();
  f.reconnect();
  assert.equal(f.song.value, 'Unsent by timer');
  assert.equal(f.notesDom.unsent.hidden, false);
  assert.deepEqual(writes(f), []);

  f.type('Explicit revised note');
  f.blur();
  assert.deepEqual(writes(f), [{ trackId: 'A', songNote: 'Explicit revised note' }]);
  assert.equal(f.known.A.songNote, 'Explicit revised note');
  assert.equal(f.notesDom.unsent.hidden, true);
  assert.equal(f.notesDom.status.textContent, 'prompter.notes.saved');
});

test('an unsent empty edit is retained; the explicit draft does not cross a song visit or fresh renderer', () => {
  const f = fixture();
  f.visit('A');
  f.disconnect();
  f.type('');
  f.blur();
  f.reconnect();
  assert.equal(f.song.value, '');
  assert.equal(f.notesDom.unsent.hidden, false);
  assert.deepEqual(writes(f), []);

  f.visit('B');
  assert.equal(f.song.value, 'Saved B');
  assert.equal(f.notesDom.unsent.hidden, true);
  f.visit('A');
  assert.equal(f.song.value, 'Saved A');
  assert.deepEqual(writes(f), []);

  const reboot = fixture();
  reboot.visit('A');
  assert.equal(reboot.song.value, 'Saved A');
  assert.equal(reboot.notesDom.unsent.hidden, true);
  assert.deepEqual(writes(reboot), []);
});

test('ordinary line writes stay independent of a preserved whole-song draft', () => {
  const f = fixture();
  f.visit('A');
  f.disconnect();
  f.type('Keep unsent text');
  f.blur();
  f.reconnect();

  f.saveLines([{ time: 1200, text: 'Synthetic line', note: 'line only' }]);
  assert.deepEqual(writes(f), [{ trackId: 'A', songNote: undefined }]);
  assert.equal(f.known.A.songNote, 'Saved A');
  assert.equal(f.lines()[0].note, 'line only');
  assert.equal(f.song.value, 'Keep unsent text');
  assert.equal(f.notesDom.unsent.hidden, false);
  assert.equal(f.notesDom.status.textContent, 'prompter.notes.saved');
});

for (const result of ['timeout', 'error']) {
  test('a ' + result + ' after actual send does not claim the offline-draft guarantee', () => {
    const f = fixture();
    f.visit('A');
    f.nextResponse(result);
    f.type('Attempted text');
    f.blur();
    f.fireTimers(8000);
    assert.deepEqual(writes(f), [{ trackId: 'A', songNote: 'Attempted text' }]);
    assert.equal(f.notesDom.status.textContent, 'prompter.notes.failed');
    assert.equal(f.notesDom.unsent.hidden, true);
    f.reconnect();
    assert.equal(f.song.value, 'Saved A');
    assert.equal(f.notesDom.unsent.hidden, true);
    assert.equal(writes(f).length, 1);
  });
}

test('the copy-only warning is hidden initially and translated in all five locales', () => {
  const html = read('public/prompter.html');
  assert.match(html, /id="pt-notes-unsent"[^>]+role="status"[^>]+hidden[^>]+data-i18n="prompter\.notes\.unsentDraft"/);
  const row = read('public/js/i18n.js').match(/'prompter\.notes\.unsentDraft': (\[.*\]),/);
  assert.ok(row);
  const messages = vm.runInNewContext(row[1]);
  assert.equal(messages.length, 5);
  ['複製', 'copy', 'コピー', '복사', '复制'].forEach((word, i) => assert.ok(messages[i].includes(word)));
});
