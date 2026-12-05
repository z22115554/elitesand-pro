const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');
const read = file => readFileSync(join(__dirname, '..', file), 'utf8');

const root = read('server/routes/socket-handler.js');
const domain = read('server/routes/handlers/setlist.js');
const state = read('server/state/app-state.js');
function slice(source, start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}

function fixture(readOnly) {
  const handlers = new Map(), emitted = [];
  let calls = 0;
  const socket = {
    readOnly,
    on(event, callback) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event).push(callback);
    },
    emit: (...args) => emitted.push(args),
  };
  const tracks = Array.from({ length: 2000 }, (_, index) => ({
    id: String(index), title: 'Song ' + index, artist: 'Performer ' + index, entryId: 'entry' + index,
  }));
  const context = createContext({
    socket,
    module: { exports: {} },
    require(id) {
      if (id.endsWith('/logger')) return { createLogger: () => ({}) };
      if (id.endsWith('/state/app-state')) return { SETLIST_LAYOUTS: ['classic'], SETLIST_IDLE_LAYOUTS: [] };
      return {};
    },
    io: { emit() {} },
    playState: { playlist: tracks, playedEntryIds: new Set(), setlistTemplateStyles: { classic: { classicShowDone: true } } },
    SETLIST_SCENE: [],
    effSetlistStore: () => ({ classicShowDone: true }),
    session: { active: false, songs: [] },
    libraryStore: { isJapaneseEntry: id => id === '1' },
    playlistEntryId: track => track.entryId,
  });
  runInContext(slice(state, '  function withJapanese(', '  function emitSetlist()'), context);
  const wrapped = (...args) => { calls++; return context.setlistPayload(...args); };
  // 唯讀端（OBS、預覽）走 getReadOnlySetlistPayload；播放模式沒開時它就是同一份資料，一樣只組一次。
  context.ctx = { setlistPayload: wrapped, getReadOnlySetlistPayload: wrapped };
  runInContext(domain, context);
  context.registerSetlistHandlers = context.module.exports;
  runInContext(slice(root, "    socket.on('setlist:get'", '    // ─── OBS 顯示頁面'), context);
  const registrations = slice(root, '    if (!socket.readOnly) {\n      registerPlaybackHandlers', '      registerObsLocaleHandlers');
  assert.match(registrations, /registerSetlistHandlers\(io, socket, ctx\);/);
  runInContext('if (!socket.readOnly) registerSetlistHandlers(io, socket, ctx);', context);

  return {
    emitted, calls: () => calls, listeners: () => handlers.get('setlist:get'),
    expected: () => context.setlistPayload(),
    get: (...args) => handlers.get('setlist:get').forEach(callback => callback(...args)),
  };
}

test('one non-ACK controller query produces one setlist:update and one payload build', () => {
  const f = fixture(false);
  f.get(null);
  assert.equal(f.calls(), 1);
  assert.equal(f.listeners().length, 1);
  assert.equal(f.emitted.length, 1);
  assert.equal(f.emitted[0][0], 'setlist:update');
  assert.deepEqual(f.emitted[0][1], f.expected());
  assert.equal(f.emitted[0][1].upcoming.length, 2000);
  assert.equal(f.emitted[0][1].upcoming[1].ja, true);
});

test('callback callers receive the same payload once and no extra setlist:update', () => {
  const f = fixture(false), replies = [];
  f.get(null, value => replies.push(value));
  assert.equal(f.calls(), 1);
  assert.equal(replies.length, 1);
  assert.deepEqual(replies[0], f.expected());
  assert.deepEqual(f.emitted, []);
});

test('the shared read-only query remains registered and allowed', () => {
  assert.match(slice(root, 'const READ_ONLY_EVENTS', 'const '), /'setlist:get'/);
  const f = fixture(true), replies = [];
  f.get(null, value => replies.push(value));
  f.get(null);
  assert.equal(f.calls(), 2);
  assert.equal(f.listeners().length, 1);
  assert.equal(replies.length, 1);
  assert.equal(f.emitted.length, 1);
  assert.deepEqual(replies[0], f.emitted[0][1]);
});
