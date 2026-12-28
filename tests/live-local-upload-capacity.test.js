'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const read = (file) => readFileSync(join(__dirname, '..', file), 'utf8');
const api = read('server/routes/api.js');
const client = read('public/js/app-youtube-import.js');
const shared = read('public/js/app-shared.js');
const errors = read('public/js/error-handler.js');
const I18n = require('../public/js/i18n.js');
const maxFiles = Number(api.match(/const MAX_AUDIO_UPLOAD_FILES = (\d+);/)?.[1]);
const sizeLimit = Number(api.match(/const MAX_AUDIO_UPLOAD_FILE_MIB = (\d+);/)?.[1]) * 1024 * 1024;
const file = (name, size = 1024) => ({ name, size, lastModified: 7 });
const valid = (count, start = 0) => Array.from({ length: count }, (_, i) => file('fixture-' + (i + start) + '.wav'));
const cut = (text, start, end) => {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return text.slice(a, b);
};
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

function fixture({ hold = false, serverLimit = false } = {}) {
  const posts = [], packets = [], notices = [], progress = [], settles = [];
  let created = 0;
  const node = () => ({
    handlers: new Map(), value: '', files: [], classList: { add() {}, remove() {} },
    addEventListener(type, fn) { this.handlers.set(type, fn); },
  });
  const nodes = { 'browse-btn': node(), 'file-input': node(), 'drop-zone': node() };
  const state = { currentTrackIndex: 0, playlist: [{ id: 'already-playing' }] };
  const runtime = {
    window: { I18n }, SharedUtils: { escapeHtml: String },
    document: {
      getElementById(id) { return nodes[id] ?? null; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      dispatchEvent(event) { progress.push([event.type, event.detail.names]); },
    },
    FormData: class {
      constructor() { created++; this.names = []; }
      append(key, value) { assert.equal(key, 'files'); this.names.push(value.name); }
    },
    CustomEvent: class { constructor(type, { detail }) { this.type = type; this.detail = detail; } },
    PinAuth: { fetchWithPin(url, options) {
      assert.equal(url, '/api/upload');
      assert.equal(options.method, 'POST');
      const names = [...options.body.names];
      posts.push(names);
      const exceeds = names.length > maxFiles || serverLimit;
      const result = exceeds
        ? { ok: false, json: async () => ({ code: 'LOCAL_AUDIO_UPLOAD_TOO_MANY', limit: maxFiles }) }
        : { ok: true, json: async () => ({ success: true, tracks: names.map(name => ({ id: name })) }) };
      if (hold) return new Promise(resolve => settles.push(() => resolve(result)));
      return Promise.resolve(result);
    } },
    SocketClient: { sendWithCallback(type, tracks, resolve) {
      packets.push([type, tracks.map(x => x.id)]);
      resolve({ ok: true, added: tracks.length });
    } },
    state, t: I18n.t,
  };
  const run = (source) => new Function(...Object.keys(runtime), source)(...Object.values(runtime));
  run(shared);
  const { dom, getAudioUploadFailure } = runtime.window.AppShared;
  runtime.dom = dom;
  runtime.AppShared = {
    getAudioUploadFailure,
    showToast: (...args) => notices.push(args),
    playTrack: () => { throw new Error('must not interrupt a live track'); },
  };
  runtime.ErrorHandler = run(errors + '\nreturn ErrorHandler;');
  run(cut(client, "  dom.browseBtn.addEventListener('click'", '  // ═══════════════════════════════════════════\n  // YouTube 處理'));
  return {
    posts, packets, notices, progress, settles, created: () => created,
    async choose(route, files) {
      if (route === 'picker') {
        dom.fileInput.files = files;
        dom.fileInput.value = 'selection';
        dom.fileInput.handlers.get('change')();
        assert.equal(dom.fileInput.value, '');
      } else {
        dom.dropZone.handlers.get('drop')({ preventDefault() {}, dataTransfer: { files, types: ['Files'] } });
      }
      await tick();
    },
  };
}

const countMessage = () => [
  I18n.t('import.uploadFailed', { message: I18n.t('import.audioUploadTooMany', { limit: maxFiles }) }),
  'error',
];
for (const locale of I18n.LOCALES) {
  test(locale + ': a valid 21-file live selection explains the limit before upload or live progress', async () => {
    I18n.setLocale(locale, { persist: false });
    assert.equal(maxFiles, 20);
    for (const route of ['picker', 'drop']) {
      const f = fixture();
      await f.choose(route, valid(maxFiles + 1));
      assert.deepEqual(f.notices, [countMessage()]);
      assert.equal(f.created(), 0);
      assert.deepEqual(f.posts, []);
      assert.deepEqual(f.progress, []);
      assert.deepEqual(f.packets, []);
    }
  });
}

test('live picker and drop send exactly 20 eligible files in order; drop keeps its existing extension filter', async () => {
  I18n.setLocale('en', { persist: false });
  for (const route of ['picker', 'drop']) {
    const f = fixture();
    const files = [file('boundary.wav', sizeLimit), ...valid(maxFiles - 1)];
    const names = files.map(x => x.name);
    await f.choose(route, route === 'drop' ? [file('not-an-audio.tmp'), ...files] : files);
    assert.equal(f.created(), 1);
    assert.deepEqual(f.posts, [names]);
    assert.deepEqual(f.progress, [['upload:start', names], ['upload:end', names]]);
    assert.deepEqual(f.packets, [['playlist:add', names]]);
    assert.deepEqual(f.notices, []);
  }
});

test('count after de-duplicating a still-pending file; keep later retries and unrelated progress', async () => {
  I18n.setLocale('en', { persist: false });
  const f = fixture({ hold: true });
  const [pending] = valid(1);
  const other = valid(maxFiles, 1);
  await f.choose('picker', [pending]);
  await f.choose('drop', [pending]);
  assert.deepEqual(f.notices, [[I18n.t('import.alreadyUploading'), 'info']]);
  await f.choose('drop', [pending, ...other]);
  assert.deepEqual(f.posts, [[pending.name], other.map(x => x.name)]);
  assert.equal(f.created(), 2);
  assert.deepEqual(f.packets, []);
  f.settles.pop()();
  await tick();
  assert.deepEqual(f.packets, [['playlist:add', other.map(x => x.name)]]);
  f.settles.shift()();
  await tick();
  await f.choose('picker', [pending]);
  assert.deepEqual(f.posts[2], [pending.name]);
  f.settles.shift()();
  await tick();
  assert.equal(f.progress.length, 6);
});

test('zero, unsupported, and a sole oversized input do not start live upload work', async () => {
  I18n.setLocale('en', { persist: false });
  const f = fixture();
  for (const route of ['picker', 'drop']) {
    await f.choose(route, []);
    await f.choose(route, [file('unsupported.tmp')]);
    await f.choose(route, [file('oversize.wav', sizeLimit + 1)]);
  }
  assert.equal(f.created(), 0);
  assert.deepEqual(f.posts, []);
  assert.deepEqual(f.packets, []);
  assert.deepEqual(f.progress, []);
  assert.ok(!f.notices.some(([message]) => message === countMessage()[0]));
  assert.ok(f.notices.some(([message]) => /200/.test(message)));
});

test('server count rejection still reports the same existing message', async () => {
  I18n.setLocale('zh-TW', { persist: false });
  const f = fixture({ serverLimit: true });
  await f.choose('picker', valid(maxFiles));
  assert.equal(f.created(), 1);
  assert.equal(f.posts.length, 1);
  assert.deepEqual(f.notices, [countMessage()]);
  assert.deepEqual(f.packets, []);
});
