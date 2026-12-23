'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createJsonStore } = require('../server/services/json-store');
const { parseYouTubeUrl } = require('../server/utils/youtube-url');
const i18n = require('../public/js/i18n');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const between = (source, first, last) => {
  const start = source.indexOf(first), end = source.indexOf(last, start + first.length);
  assert.ok(start >= 0 && end > start, first);
  return source.slice(start, end);
};
const serviceSource = read('server/services/player-mode.js');
const panelSource = read('public/js/player-mode.js');
const routeSource = read('server/routes/api/player-mode.js');
const serviceHelpers = serviceSource.split('\n').filter(line =>
  line.startsWith('  function setShuffle(') || line.startsWith('  function playlistSummary(')).join('\n');
const savedId = 'PLsynthetic_saved_0001', addedId = 'PLsynthetic_added_0002', anotherId = 'PLsynthetic_other_0003';
const url = id => 'https://www.youtube.com/playlist?list=' + id;
const alias = 'https://music.youtube.com/playlist?list=' + addedId + '&si=offline';
const wait = () => new Promise(setImmediate);
const names = result => result.playlists.map(item => item.playlistId);
const failed = { status: 400, body: { success: false, code: 'PLAYLIST_ADD_SAVE_FAILED' } };

function fixture(t, locale = 'zh-TW') {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'player-playlist-add-durable-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const dir = path.join(scratch, 'data');
  const saved = path.join(scratch, 'old-data');
  fs.mkdirSync(dir);
  const warnings = [];
  const options = { file: path.join(dir, 'player-mode.json'), logger: { warn: text => warnings.push(text) } };
  const store = createJsonStore(options);
  const existing = { id: 'existing', playlistId: savedId, url: url(savedId), title: 'Existing list', count: 1,
    entries: [{ videoId: 'offline0001', title: 'Existing track' }] };
  assert.equal(store.save({ mode: 'player', autoplay: true, playlists: [existing], queue: { shuffle: false } }), true);

  const timers = new Map(), reads = [], replies = new Map(), published = [], responses = [];
  let serial = 0, shuffle = false;
  const backend = vm.createContext({
    mode: 'player', requestMode: 'review', autoplay: true, playlists: store.load().playlists,
    memory: new Map(), saveTimer: null, saveDebounceMs: 400, playGen: 0, playlistAddsInFlight: new Map(), MAX_PLAYLISTS: 50,
    queue: { setShuffle: value => { shuffle = value; }, snapshot: () => ({ shuffle }) },
    store, parseYouTubeUrl, now: () => 123, crypto: { randomBytes: size => Buffer.alloc(size, ++serial) },
    readPlaylist(address) {
      const id = parseYouTubeUrl(address).playlistId;
      reads.push(id);
      return new Promise(resolve => replies.set(id, resolve));
    },
    emitState: () => published.push(Array.from(backend.playlists, item => item.playlistId)),
    setTimeout(fn) { const key = { unref() {} }; timers.set(key, fn); return key; },
    clearTimeout(key) { timers.delete(key); },
  });
  vm.runInContext(between(serviceSource, '  function snapshotForDisk()', '  /**')
    + between(serviceSource, '  async function addPlaylist(', '  // 同一份已存歌單')
    + serviceHelpers, backend);

  // Register only the route's business handler. No Express server, real auth,
  // provider, or network client is started; the renderer uses the same result shape.
  let route;
  const requirePin = () => assert.fail('no auth call in this fixture');
  vm.runInNewContext(between(routeSource, "router.post('/player/playlists',", "router.post('/player/playlists/:id/refresh'"), {
    router: { post(name, middleware, handler) {
      assert.equal(name, '/player/playlists');
      assert.equal(middleware, requirePin);
      route = handler;
    } },
    requirePin, service: () => backend, log: { warn: text => warnings.push(text) },
  });
  async function submit(address) {
    const reply = {
      statusCode: 200,
      status(value) { this.statusCode = value; return this; },
      json(body) { this.body = JSON.parse(JSON.stringify(body)); },
    };
    await route({ body: { url: address } }, reply);
    const result = { status: reply.statusCode, body: reply.body };
    responses.push(result);
    return result;
  }

  const element = () => ({ hidden: false, value: '', addEventListener(event, callback) { this[event] = callback; }, focus() {} });
  const els = { addLinkForm: element(), addLinkInput: element(), addLink: element() };
  els.addLinkForm.hidden = true;
  const notices = [], opened = [], draws = [];
  const panel = {
    mode: 'player', view: { kind: 'queue' }, els, document: { getElementById: () => null },
    PinAuth: { async fetchWithPin(endpoint, init) {
      assert.equal(endpoint, '/api/player/playlists');
      assert.equal(init.method, 'POST');
      const result = await submit(JSON.parse(init.body).url);
      return { ok: result.status === 200, status: result.status, json: async () => result.body };
    } },
    t: (key, vars) => (i18n.catalogs[locale][key] || key).replace(/\{(\w+)\}/g,
      (match, field) => vars?.[field] == null ? match : String(vars[field])),
    toast: (message, tone) => notices.push([message, tone]), openPlaylist: id => opened.push(id),
    showListMessage: () => draws.push('loading'), renderAll: () => draws.push('render'),
  };
  vm.runInNewContext(between(panelSource, '  let latestPlaylistAdd', '  async function refreshPlaylist')
    + between(panelSource, '  function closeAddLink()', '  let cacheClearPending'), panel);
  return {
    submit, notices, opened, draws, published, reads, responses, warnings, existing,
    enter(address) {
      if (els.addLinkForm.hidden) els.addLink.click();
      els.addLinkInput.value = address;
      els.addLinkForm.submit({ preventDefault() {} });
    },
    navigate() { panel.view = { kind: 'library' }; },
    block() { fs.renameSync(dir, saved); fs.writeFileSync(dir, 'not a directory'); },
    unblock() { fs.unlinkSync(dir); fs.renameSync(saved, dir); },
    finish(id = addedId) {
      assert.ok(replies.has(id), 'only complete an authorized synthetic read');
      replies.get(id)({ title: 'Imported list', entries: [{ videoId: 'offline0002', title: 'Imported track' }] });
    },
    setShuffle: backend.setShuffle,
    memory: () => JSON.parse(JSON.stringify(backend.playlists)),
    disk: () => createJsonStore(options).load(),
    pending: () => timers.size,
    tick() { for (const [id, fn] of timers) { timers.delete(id); fn(); } },
  };
}

test('failed local add and its normalized duplicate do not publish; prior pending save and manual retry remain usable', async (t) => {
  const f = fixture(t);
  f.setShuffle(true);
  assert.equal(f.pending(), 1);
  f.block();
  let peer;
  try {
    f.enter(url(addedId));
    peer = f.submit(alias);
    assert.deepEqual(f.reads, [addedId]);
    f.finish();
    await peer;
    await wait();
  } finally { f.unblock(); }
  assert.deepEqual(await peer, failed);
  assert.deepEqual(f.responses, [failed, failed]);
  assert.deepEqual(f.memory(), [f.existing]);
  assert.deepEqual(f.published, [[savedId]]);
  assert.deepEqual(f.opened, []);
  assert.deepEqual(f.notices, [[i18n.catalogs['zh-TW']['playerMode.playlist.addSaveFailed'], 'error']]);
  assert.deepEqual(f.draws, ['loading', 'render']);
  assert.equal(f.warnings.length, 1);
  assert.equal(f.pending(), 1);
  assert.deepEqual(names(f.disk()), [savedId]);
  assert.equal(f.disk().queue.shuffle, false);
  f.tick();
  assert.deepEqual(names(f.disk()), [savedId]);
  assert.equal(f.disk().queue.shuffle, true);

  f.enter(url(addedId));
  assert.deepEqual(f.reads, [addedId, addedId]);
  f.finish();
  await wait();
  assert.deepEqual(names(f.disk()), [savedId, addedId]);
  assert.deepEqual(f.disk().playlists[0], f.existing);
  assert.equal(f.opened[0], f.disk().playlists[1].id);
  assert.equal(f.responses.at(-1).body.existing, false);
});

test('healthy alias coalesces and a genuinely existing playlist does not read or save it again', async (t) => {
  const f = fixture(t);
  f.setShuffle(true);
  const one = f.submit(url(addedId)), two = f.submit(alias);
  assert.deepEqual(f.reads, [addedId]);
  f.finish();
  const [first, second] = await Promise.all([one, two]);
  assert.deepEqual([first.status, second.status], [200, 200]);
  assert.deepEqual([first.body.existing, second.body.existing], [false, true]);
  assert.equal(first.body.playlist.id, second.body.playlist.id);
  assert.equal(f.pending(), 0);
  assert.equal(f.disk().queue.shuffle, true);
  const added = f.disk().playlists[1];
  assert.deepEqual(await f.submit(alias), { status: 200, body: { ...first.body, existing: true } });
  assert.deepEqual(f.reads, [addedId]);
  assert.deepEqual(f.disk().playlists, [f.existing, added]);
});

test('one failed read completion does not replace an independently persisted link or the original playlist', async (t) => {
  const f = fixture(t);
  const one = f.submit(url(addedId)), other = f.submit(url(anotherId));
  assert.deepEqual(f.reads, [addedId, anotherId]);
  f.block();
  try { f.finish(addedId); assert.deepEqual(await one, failed); }
  finally { f.unblock(); }
  f.finish(anotherId);
  assert.equal((await other).body.success, true);
  assert.deepEqual(names(f.disk()), [savedId, anotherId]);
  assert.deepEqual(f.memory(), f.disk().playlists);
  assert.deepEqual(f.published, [[savedId, anotherId]]);
});

test('write failure is distinct in all five languages and a late reply does not redraw a different view', async (t) => {
  for (const locale of i18n.LOCALES) {
    const f = fixture(t, locale);
    f.enter(url(addedId));
    f.navigate();
    f.block();
    try { f.finish(); await wait(); }
    finally { f.unblock(); }
    const panelCopy = i18n.catalogs[locale]['playerMode.playlist.addSaveFailed'];
    assert.ok(panelCopy && !panelCopy.includes('PLAYLIST_ADD_SAVE_FAILED'), locale);
    assert.deepEqual(f.notices, [[panelCopy, 'error']], locale);
    assert.deepEqual(f.draws, ['loading'], locale);
    assert.deepEqual(f.opened, [], locale);
    assert.deepEqual(names(f.disk()), [savedId], locale);
  }
});

test('invalid playlist URL still gets the existing validation error without reading or changing disk', async (t) => {
  const f = fixture(t);
  f.enter('https://www.youtube.com/watch?v=offline0002');
  await wait();
  assert.deepEqual(f.responses, [{ status: 400, body: { success: false, code: 'INVALID_PLAYLIST_URL' } }]);
  assert.match(f.notices[0][0], /INVALID_PLAYLIST_URL/);
  assert.deepEqual(f.reads, []);
  assert.deepEqual(f.published, []);
  assert.deepEqual(names(f.disk()), [savedId]);
});
