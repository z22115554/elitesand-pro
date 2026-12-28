const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-public-requests.js'), 'utf8');
function panel() {
  const listeners = new Map(), socket = new Map(), sent = [];
  const list = { innerHTML: '', addEventListener: (type, fn) => listeners.set(type, fn) };
  const request = { requestId: 'req-1', note: '留言', title: '稻香' };
  vm.runInNewContext(source, {
    SharedUtils: { escapeHtml: String },
    document: { getElementById: id => id === 'public-request-pending-list' ? list : null },
    window: { addEventListener() {} },
    AppShared: { showToast() {} },
    SocketClient: {
      on: (name, callback) => socket.set(name, callback),
      connected: () => false,
      sendWithCallback: (name, payload, callback) => sent.push({ name, payload, callback }),
    },
  });
  const row = { dataset: { requestId: request.requestId } };
  const emit = (type, selector, data, requestId = request.requestId) => listeners.get(type)({
    target: { closest: query => query === '[data-request-id]'
      ? (requestId === request.requestId ? row : { dataset: { requestId } })
      : query === selector ? data : null },
  });
  const snapshot = requests => socket.get('public-request:list')(requests);
  snapshot([request]);
  return {
    request, snapshot, list, sent,
    check: () => emit('change', '[data-postcard-toggle]', { checked: true }),
    click: (action, requestId) => emit('click', '[data-action]', { dataset: { action } }, requestId),
    change: (checked, requestId) => emit('change', '[data-postcard-toggle]', { checked }, requestId),
    box(requestId = request.requestId) {
      const html = list.innerHTML.split('data-request-id="' + requestId + '"')[1]?.split('data-request-id="')[0] || '';
      return html.match(/<input[^>]+data-postcard-toggle[^>]*>/)?.[0] || '';
    },
    checked: () => /data-postcard-toggle checked/.test(list.innerHTML),
  };
}

test('failed public approval keeps the checked postcard on a restored request and on retry', () => {
  const p = panel();
  p.check();
  p.click('approve-next');
  assert.equal(p.sent[0].payload.postcard, true);
  assert.match(p.list.innerHTML, /disabled/);
  p.snapshot([]);
  p.snapshot([p.request]);
  p.sent[0].callback({ ok: false, error: 'Playlist full' });
  assert.equal(p.checked(), true);
  assert.doesNotMatch(p.list.innerHTML, /disabled/);
  p.click('approve-end');
  assert.equal(p.sent[1].payload.postcard, true);
  p.sent[1].callback({ ok: true });
  assert.equal(p.checked(), false);
});

test('a disconnected public approval releases the row and keeps the selection', () => {
  const p = panel();
  p.check();
  p.click('approve-next');
  p.sent[0].callback(null, { code: 'DISCONNECTED' });
  assert.equal(p.checked(), true);
  assert.doesNotMatch(p.list.innerHTML, /disabled/);
});

test('a request removed by another panel does not retain its postcard selection', () => {
  const p = panel();
  p.check();
  p.snapshot([]);
  p.snapshot([p.request]);
  assert.equal(p.checked(), false);
});

test('an approval in flight locks only its marked note checkbox and ignores a stale change', () => {
  const p = panel();
  const other = { requestId: 'req-2', note: 'unrelated fixture note', title: 'Second' };
  const noNote = { requestId: 'req-3', title: 'No note' };
  p.snapshot([p.request, other, noNote]);
  p.change(true);
  p.click('approve-next');
  assert.deepEqual({ ...p.sent[0].payload }, { requestId: p.request.requestId, placement: 'next', postcard: true });
  assert.match(p.box(), /\bchecked\b/);
  assert.match(p.box(), /\bdisabled\b/);
  assert.doesNotMatch(p.box(other.requestId), /\bdisabled\b/);
  assert.equal(p.box(noNote.requestId), '');
  assert.match(p.list.innerHTML, /<label[^>]*><input type="checkbox" data-postcard-toggle/);

  p.change(false); // synthetic residual event for the same busy row, not a native disabled click
  p.change(true, other.requestId);
  p.snapshot([p.request, other, noNote]); // normal pending push must render the same locked choice
  assert.match(p.box(), /\bchecked\b/);
  assert.match(p.box(), /\bdisabled\b/);
  assert.match(p.box(other.requestId), /\bchecked\b/);
  p.click('approve-end');
  assert.equal(p.sent.length, 1);

  p.snapshot([other, noNote]);
  p.sent[0].callback({ ok: true });
  assert.equal(p.sent[0].payload.postcard, true);
  assert.equal(p.box(), '');
  assert.match(p.box(other.requestId), /\bchecked\b/);
  assert.doesNotMatch(p.box(other.requestId), /\bdisabled\b/);
});

test('known refusal, timeout and definite offline release the same note checkbox for explicit retry', () => {
  for (const [result, transport] of [
    [{ ok: false, error: 'fixture refused' }, null],
    [null, { code: 'TIMEOUT' }],
    [null, { code: 'DISCONNECTED' }],
  ]) {
    const p = panel();
    p.change(true);
    p.click('approve-end');
    assert.match(p.box(), /\bdisabled\b/);
    p.sent[0].callback(result, transport);
    assert.equal(p.sent.length, 1);
    assert.match(p.box(), /\bchecked\b/);
    assert.doesNotMatch(p.box(), /\bdisabled\b/);

    p.change(false);
    p.click('approve-next');
    assert.equal(p.sent[1].payload.postcard, false);
    assert.match(p.box(), /\bdisabled\b/);
    assert.doesNotMatch(p.box(), /\bchecked\b/);
  }
});

test('a pending rejection uses the same row lock without deleting its choice on failure', () => {
  const p = panel();
  p.change(true);
  p.click('reject');
  assert.equal(p.sent[0].name, 'public-request:reject');
  assert.deepEqual({ ...p.sent[0].payload }, { requestId: p.request.requestId });
  assert.match(p.box(), /\bdisabled\b/);
  p.sent[0].callback({ ok: false });
  assert.match(p.box(), /\bchecked\b/);
  assert.doesNotMatch(p.box(), /\bdisabled\b/);
  p.click('approve-next');
  assert.equal(p.sent[1].payload.postcard, true);
});

function catalogPanel() {
  const listeners = new Map(), pushes = new Map(), sent = [], toasts = [], optionIds = [];
  const select = {
    get value() { return this.selected || ''; },
    set value(id) { this.selected = id; },
    set innerHTML(_) { optionIds.length = 0; },
    appendChild(option) { optionIds.push(option.value); },
    addEventListener(type, callback) { listeners.set('select:' + type, callback); },
  };
  const button = {
    disabled: false,
    addEventListener(type, callback) { listeners.set('create:' + type, callback); },
  };
  vm.runInNewContext(source, {
    SharedUtils: { escapeHtml: String },
    document: {
      getElementById: id => id === 'public-request-catalog-select' ? select
        : id === 'public-request-create-catalog' ? button : null,
      createElement: () => ({}),
    },
    window: {
      addEventListener() {},
      I18n: { t: key => key },
      VKState: { getPlaylistIds: () => ['sample-song'] },
    },
    AppShared: { showToast(key, tone) { toasts.push([key, tone]); } },
    SocketClient: {
      on: (name, callback) => pushes.set(name, callback),
      connected: () => false,
      sendWithCallback: (name, payload, callback) => sent.push({ name, payload, callback }),
    },
    console: { warn() {} },
  });
  const snapshots = [
    { id: 'older', name: 'Original', trackIds: ['sample-original'] },
    { id: 'existing', name: 'Existing', trackIds: ['sample-older'] },
  ];
  const saved = { id: 'new', name: 'New saved collection', trackIds: ['sample-song'] };
  const status = id => pushes.get('public-request:status')({ publishedPlaylistId: id });
  const catalogRequests = () => sent.filter(x => x.name === 'public-request:set-catalog');
  status('older');
  pushes.get('savedPlaylists:list')(snapshots);
  return {
    select, button, sent, toasts, saved, status, catalogRequests, optionIds,
    create: () => listeners.get('create:click')({ currentTarget: button }),
    choose: id => { select.value = id; listeners.get('select:change')({ target: select }); },
    created() {
      pushes.get('savedPlaylists:list')([...snapshots, saved]);
      sent.find(x => x.name === 'savedPlaylists:create').callback({ ok: true, playlist: saved });
    },
  };
}

test('explicit catalog selection during creation prevents publishing the earlier locally saved collection', () => {
  for (const choice of ['', 'existing', '__all-library__']) {
    const p = catalogPanel();
    p.create();
    p.choose(choice);
    p.created();
    assert.deepEqual(p.catalogRequests().map(x => x.payload.playlistId), [choice]);
    assert.ok(p.optionIds.includes(p.saved.id), 'the created collection remains available');
    assert.equal(p.button.disabled, false);
    assert.deepEqual(p.toasts, [['library.playlists.created', 'success']]);
    p.status(choice);
    p.catalogRequests()[0].callback({ ok: true, publishedPlaylistId: choice });
    assert.equal(p.select.value, choice);
  }
});

test('choosing away and back before the creation ACK is still a later explicit catalog choice', () => {
  const p = catalogPanel();
  p.create();
  p.choose('');
  p.status('');
  p.catalogRequests()[0].callback({ ok: true, publishedPlaylistId: '' });
  p.choose('older');
  p.status('older');
  p.catalogRequests()[1].callback({ ok: true, publishedPlaylistId: 'older' });
  p.created();
  assert.deepEqual(p.catalogRequests().map(x => x.payload.playlistId), ['', 'older']);
  assert.equal(p.select.value, 'older');
});

test('an ordinary creation still sends the authorized automatic selection after the saved ACK', () => {
  const p = catalogPanel();
  p.create();
  assert.equal(p.catalogRequests().length, 0);
  p.status('older'); // unchanged authoritative status and saved-list repaint are not user choices
  p.created();
  assert.deepEqual(p.catalogRequests().map(x => x.payload.playlistId), ['new']);
  p.status('new');
  p.catalogRequests()[0].callback({ ok: true, publishedPlaylistId: 'new' });
  assert.deepEqual(p.toasts, [['publicRequest.catalogCreated', 'success']]);
  assert.equal(p.select.value, 'new');
});

test('creation failure does not publish, and a selection after automatic publication does not resend or revoke it', () => {
  const p = catalogPanel();
  p.create();
  p.sent[0].callback({ ok: false, error: 'save_failed' });
  assert.deepEqual(p.catalogRequests(), []);
  assert.equal(p.button.disabled, false);

  const q = catalogPanel();
  q.create();
  q.created();
  q.choose('existing');
  assert.deepEqual(q.catalogRequests().map(x => x.payload.playlistId), ['new', 'existing']);
});
