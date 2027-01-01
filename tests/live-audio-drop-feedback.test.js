'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I18n = require('../public/js/i18n');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const importer = read('public/js/app-youtube-import.js');
const slim = read('public/js/live-slim.js');
const html = read('public/index.html');
const supported = ['mp3', 'flac', 'wav', 'm4a', 'ogg', 'aac', 'wma'];
const formats = supported.map((extension) => '.' + extension).join(', ');
const cut = (source, from, to) => {
  const a = source.indexOf(from), b = source.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, from);
  return source.slice(a, b);
};
const actions = cut(importer, "  dom.browseBtn.addEventListener('click'", '  // ═')
  + cut(slim, "    const dropZone = byId('drop-zone');", '    // 本機檔案上傳要幾秒');
const tick = () => new Promise(setImmediate);

function fixture({ holdResponse = false } = {}) {
  const toasts = [], routes = [], notices = [], validated = [];
  let chooser = 0, finishUpload;
  const node = () => {
    const handlers = new Map(), classes = new Set();
    return {
      listeners: handlers, innerHTML: '', files: [], value: '',
      addEventListener: (type, callback) => handlers.set(type, callback),
      dispatchEvent: (e) => handlers.get(e.type)?.(e),
      classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name) },
      click() { chooser++; },
      contains(target) { return this === target; },
    };
  };
  const column = node(), dropZone = node(), fileInput = node(), browseBtn = node(), entry = node();
  const dom = { dropZone, fileInput, browseBtn };
  const dependencies = {
    dom, state: { currentTrackIndex: 0, playlist: [{ entryId: 'retained-live' }] },
    t: (key, vars) => I18n.t(key, vars),
    AppShared: {
      showToast: (message, level) => toasts.push([message, level]),
      getAudioUploadFailure: () => '',
      playTrack: () => assert.fail('no live playback in an already loaded view'),
    },
    document: {
      dispatchEvent: (event) => notices.push(event.type),
      getElementById: (id) => id === 'file-input' ? fileInput : browseBtn,
    },
    FormData: class {
      constructor() { this.parts = []; }
      append(key, value) { this.parts.push([key, value.name]); }
    },
    DragEvent: class {
      constructor(type, init) { this.type = type; Object.assign(this, init); }
      preventDefault() {}
    },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    PinAuth: {
      fetchWithPin: async (endpoint, options) => {
        routes.push([endpoint, options.body.parts]);
        if (holdResponse) await new Promise((resolve) => { finishUpload = resolve; });
        return { ok: true, json: async () => ({ success: true, tracks: [{ id: 'fixture-audio' }] }) };
      },
    },
    SocketClient: {
      sendWithCallback(event, data, callback) {
        routes.push([event, data]);
        callback({ ok: true, added: 1, tracks: [{ entryId: 'fixture-entry' }] });
      },
    },
    ErrorHandler: { validateAudioFile: (file) => { validated.push(file.name); return { valid: true }; } },
    card: { closest: (selector) => selector === '.live-queue' ? column : null },
    byId: (id) => id === 'drop-zone' ? dropZone : null,
  };
  new Function(...Object.keys(dependencies), actions)(...Object.values(dependencies));
  const files = (names) => names.map((name, index) => ({ name, size: index + 100, lastModified: index + 1 }));
  return {
    toasts, routes, notices, validated,
    finish: () => finishUpload(),
    chooser: () => chooser,
    busy: () => dropZone.innerHTML.includes(I18n.t('import.uploading')),
    choose(names) {
      fileInput.files = files(names);
      fileInput.dispatchEvent({ type: 'change' });
    },
    browse() { browseBtn.dispatchEvent({ type: 'click', stopPropagation() {} }); },
    drop(names, { direct = false, types = ['Files'] } = {}) {
      const target = direct ? dropZone : column, css = direct ? 'dragover' : 'lslim-drop';
      let consumed = false;
      const event = { dataTransfer: { types, files: files(names) }, target: direct ? dropZone : entry, preventDefault() { consumed = true; } };
      target.dispatchEvent({ ...event, type: 'dragover' });
      const marked = target.classList.contains(css);
      consumed = false;
      target.dispatchEvent({ ...event, type: 'drop' });
      return { marked, consumed, released: !target.classList.contains(css) };
    },
  };
}

const languages = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'];
for (const locale of languages) {
  test('fully unsupported Live column drop reports count and accepted formats once (' + locale + ')', async (t) => {
    t.after(() => I18n.setLocale('zh-TW', { persist: false, updateQuery: false }));
    I18n.setLocale(locale, { persist: false, updateQuery: false });
    const f = fixture();
    assert.match(html, /class="[^"]*\blive-queue\b/);
    assert.match(html, /id="drop-zone"/);
    assert.deepEqual(f.drop(['private-name.aiff', 'different-fixture.opus']), { marked: true, consumed: true, released: true });
    await tick();
    const expected = I18n.t('import.audioDropUnsupported', { count: 2, formats });
    assert.ok(expected.includes('2') && expected.includes(formats));
    assert.deepEqual(f.toasts, [[expected, 'warning']]);
    assert.doesNotMatch(f.toasts[0][0], /private-name|different-fixture/);
    assert.deepEqual([f.routes, f.notices, f.validated], [[], [], []]);
    assert.equal(f.chooser(), 0);
  });
}

test('legacy direct drop uses the same warning, while empty and non-file drops stay quiet', async () => {
  const f = fixture();
  f.drop([], { direct: true });
  f.drop([], { types: ['Files'] });
  assert.equal(f.drop(['not-a-real-drop.opus'], { types: ['text/plain'] }).marked, false);
  f.drop(['not-a-real-drop.opus'], { direct: true, types: ['text/plain'] });
  assert.equal(f.toasts.length, 0);
  f.drop(['direct.aiff'], { direct: true });
  await tick();
  assert.deepEqual(f.toasts, [[I18n.t('import.audioDropUnsupported', { count: 1, formats }), 'warning']]);
  assert.deepEqual([f.routes, f.notices], [[], []]);
});

test('mixed and all-supported batches keep the same accepted files and a chooser still invokes the existing picker', async () => {
  const f = fixture();
  f.browse();
  assert.equal(f.chooser(), 1);
  const accepted = supported.map((extension, index) => index + '.' + extension.toUpperCase());
  f.drop([accepted[0], 'unsupported.opus', ...accepted.slice(1)]);
  await tick();
  assert.deepEqual(f.routes, [
    ['/api/upload', accepted.map((file) => ['files', file])],
    ['playlist:add', [{ id: 'fixture-audio' }]],
  ]);
  assert.deepEqual(f.validated, accepted);
  assert.deepEqual(f.notices, ['upload:start', 'upload:end']);
  assert.equal(f.toasts.length, 0);
  f.choose(['from-picker.FlAc']);
  await tick();
  assert.deepEqual(f.routes[2], ['/api/upload', [['files', 'from-picker.FlAc']]]);
});

test('a fully skipped drop during an upload does not clear the first batch or start a second one', async () => {
  const f = fixture({ holdResponse: true });
  f.drop(['valid.wav']);
  assert.equal(f.busy(), true);
  f.drop(['unsupported.aiff']);
  assert.equal(f.busy(), true);
  assert.deepEqual(f.routes, [['/api/upload', [['files', 'valid.wav']]]]);
  assert.deepEqual(f.notices, ['upload:start']);
  assert.deepEqual(f.toasts, [[I18n.t('import.audioDropUnsupported', { count: 1, formats }), 'warning']]);
  f.finish();
  await tick();
  assert.deepEqual(f.notices, ['upload:start', 'upload:end']);
  assert.equal(f.busy(), false);
});
